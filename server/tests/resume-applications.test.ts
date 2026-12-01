import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import jwt from 'jsonwebtoken'
import { Types } from 'mongoose'
import { parseProfile } from '../src/resume'
import { User, toPublicUser, toResume } from '../src/models/User'
import { Job } from '../src/models/Job'
import jobRoutes from '../src/routes/jobRoutes'
import userRoutes from '../src/routes/userRoutes'

const owner = '507f1f77bcf86cd799439011'
const alice = '507f1f77bcf86cd799439012'
const bob = '507f1f77bcf86cd799439013'
const outsider = '507f1f77bcf86cd799439014'
const jobId = '507f1f77bcf86cd799439015'
const entry = {
  title: 'Developer',
  organization: 'Example',
  startDate: '2024-09',
  endDate: '',
  description: 'Built websites',
}

test('resume round-trip preserves entries and hides private account fields', async () => {
  const fields = parseProfile({
    name: ' Alice ',
    headline: 'Developer',
    skills: ['React', ' React ', 'TypeScript'],
    experience: [entry],
    education: [{ ...entry, title: 'Computer Science' }],
    languages: 'Georgian, English',
    website: 'https://example.com',
    bio: 'About me',
    passwordHash: 'attack',
    email: 'attack@example.com',
    _id: owner,
  })
  assert.equal(fields.name, 'Alice')
  assert.deepEqual(fields.skills, ['React', 'TypeScript'])
  assert.equal(fields.passwordHash, undefined)
  assert.equal(fields.email, undefined)
  assert.equal(fields._id, undefined)
  const user = new User({
    ...fields,
    email: 'private@example.com',
    phone: '555',
    passwordHash: 'private',
  })
  await user.validate()
  const publicProfile = JSON.parse(JSON.stringify(toResume(user)))
  assert.equal(publicProfile.experience[0].organization, 'Example')
  assert.equal(publicProfile.education[0].title, 'Computer Science')
  for (const field of ['email', 'phone', 'passwordHash'])
    assert.equal(publicProfile[field], undefined)
  assert.equal(toPublicUser(user).email, 'private@example.com')
  assert.deepEqual(toResume(new User({ name: 'Old account' })).experience, [])
  assert.deepEqual(parseProfile({ experience: [], education: [], skills: [], website: '' }), {
    experience: [],
    education: [],
    skills: [],
    website: '',
  })
})

for (const [label, input] of Object.entries({
  'missing name': { name: ' ' },
  'unsafe link': { website: 'javascript:alert(1)' },
  'embedded credentials': { website: 'https://user:password@example.com' },
  'oversized skills': { skills: Array(31).fill('JS') },
  'non-string skill': { skills: [{}] },
  'oversized entry list': { experience: Array(16).fill(entry) },
  'invalid month': { education: [{ ...entry, startDate: '2024-13' }] },
  'backwards dates': { experience: [{ ...entry, endDate: '2020-01' }] },
  'end without start': { experience: [{ ...entry, startDate: '', endDate: '2024-01' }] },
  'missing organization': { education: [{ ...entry, organization: '' }] },
  'non-array experience': { experience: {} },
  'non-string bio': { bio: { $set: 'bad' } },
}))
  test(`profile rejects ${label}`, () => assert.throws(() => parseProfile(input)))

// Exercise actual Express handlers/auth with an in-memory database adapter.
// This checks HTTP behavior and atomic query constraints; it is not a MongoDB integration test.
test('applications remain pending, duplicate safely, restrict review and select only one worker', async (context) => {
  process.env.JWT_SECRET = 'test-only-resume-applications-secret'
  const state = {
    _id: jobId,
    postedBy: owner,
    acceptedBy: null as string | null,
    applicants: [] as string[],
    status: 'open',
  }
  const matches = (filter: Record<string, unknown>) => {
    assert.equal(String(filter._id), jobId)
    if (filter.status && filter.status !== state.status) return false
    if (typeof filter.postedBy === 'string' && filter.postedBy !== state.postedBy) return false
    if (
      filter.postedBy &&
      typeof filter.postedBy === 'object' &&
      '$ne' in filter.postedBy &&
      filter.postedBy.$ne === state.postedBy
    )
      return false
    if (filter.applicants && !state.applicants.includes(String(filter.applicants))) return false
    if (
      filter.$or &&
      !(filter.$or as Record<string, string>[]).some(
        (f) => f.postedBy === state.postedBy || f.acceptedBy === state.acceptedBy,
      )
    )
      return false
    return true
  }
  function query(value: unknown) {
    return {
      populate(path: string, fields: string) {
        // Applicant summaries must not accidentally select contact/password fields.
        if (path === 'applicants') assert.equal(fields, 'name headline city skills')
        return this
      },
      select() {
        return this
      },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        return Promise.resolve(value).then(resolve, reject)
      },
    }
  }
  context.mock.method(
    Job,
    'findOneAndUpdate',
    (
      filter: Record<string, unknown>,
      update: {
        $addToSet?: { applicants: string }
        $set?: { status: string; acceptedBy: string }
        status?: string
      },
    ) => {
      if (update.$set) {
        assert.ok(filter.postedBy, 'selection requires poster ownership')
        assert.ok(filter.applicants, 'selection requires an application')
        assert.equal(filter.status, 'open', 'selection checks open status atomically')
      }
      if (!matches(filter)) return query(null)
      if (update.$addToSet && !state.applicants.includes(update.$addToSet.applicants))
        state.applicants.push(update.$addToSet.applicants)
      if (update.$set) Object.assign(state, update.$set)
      if (update.status) state.status = update.status
      return query(Job.hydrate({ ...state, applicants: [...state.applicants] }))
    },
  )
  context.mock.method(Job, 'findOne', (filter: Record<string, unknown>) => {
    assert.ok(filter.postedBy, 'list requires poster ownership')
    return query(matches(filter) ? Job.hydrate(state) : null)
  })
  context.mock.method(User, 'findById', () =>
    Promise.resolve(
      new User({
        _id: alice,
        name: 'Alice',
        email: 'private@example.com',
        phone: '555',
        passwordHash: 'secret',
        experience: [entry],
      }),
    ),
  )
  context.mock.method(User, 'findByIdAndUpdate', (id: string, update: Record<string, unknown>) => {
    assert.equal(id, alice, 'profile editing uses signed identity')
    assert.equal(update.passwordHash, undefined)
    return Promise.resolve(
      new User({
        _id: id,
        name: 'Alice',
        email: 'private@example.com',
        passwordHash: 'secret',
        ...update,
      }),
    )
  })
  const app = express()
  app.use(express.json())
  app.use('/jobs', jobRoutes)
  app.use('/users', userRoutes)
  app.use(
    (
      error: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(error.status ?? 500).json({ error: error.message }),
  )
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.on('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  async function request(path: string, user?: string, method = 'POST', body?: unknown) {
    return fetch(
      `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}${path}`,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(user
            ? { Authorization: `Bearer ${jwt.sign({ userId: user }, process.env.JWT_SECRET!)}` }
            : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      },
    )
  }
  const base = `/jobs/${jobId}`
  try {
    for (const endpoint of ['/apply', '/select'])
      assert.equal((await request(base + endpoint)).status, 401)
    assert.equal((await request(base + '/applicants', undefined, 'GET')).status, 401)
    assert.equal((await request(base + '/apply', owner)).status, 409)
    const first = await request(base + '/apply', alice)
    assert.equal(first.status, 200)
    const firstJob = (await first.json()).job
    assert.equal(firstJob.status, 'open')
    assert.equal(firstJob.hasApplied, true)
    assert.equal(firstJob.applicants, undefined)
    assert.equal(firstJob.applicantCount, undefined)
    await Promise.all([
      request(base + '/apply', alice),
      request(base + '/accept', alice),
      request(base + '/apply', bob),
    ])
    assert.deepEqual(state.applicants, [alice, bob])
    assert.equal((await request(base + '/applicants', bob, 'GET')).status, 404)
    const review = await request(base + '/applicants', owner, 'GET')
    assert.equal(review.status, 200)
    assert.equal((await review.json()).applicants.length, 2)
    assert.equal((await request(base + '/select', bob, 'POST', { applicantId: bob })).status, 409)
    assert.equal(
      (await request(base + '/select', owner, 'POST', { applicantId: outsider })).status,
      409,
    )
    assert.equal(
      (await request(base + '/select', owner, 'POST', { applicantId: 'invalid' })).status,
      400,
    )
    const selections = await Promise.all([
      request(base + '/select', owner, 'POST', { applicantId: alice }),
      request(base + '/select', owner, 'POST', { applicantId: bob }),
    ])
    assert.deepEqual(selections.map((r) => r.status).sort(), [200, 409])
    assert.equal(state.status, 'in_progress')
    assert.equal((await request(base + '/apply', outsider)).status, 409)
    const loser = state.acceptedBy === alice ? bob : alice
    assert.equal((await request(base + '/complete', loser)).status, 404)
    assert.equal((await request(base + '/complete', state.acceptedBy!)).status, 200)
    assert.equal(state.status, 'done')
    const publicProfile = (await (await request(`/users/${alice}`, undefined, 'GET')).json()).user
    assert.equal(publicProfile.experience[0].title, 'Developer')
    for (const field of ['email', 'phone', 'passwordHash'])
      assert.equal(publicProfile[field], undefined)
    const saved = await request('/users/me', alice, 'PUT', {
      headline: 'Builder',
      experience: [entry],
      _id: owner,
      passwordHash: 'attack',
    })
    assert.equal(saved.status, 200)
    assert.equal((await saved.json()).user.headline, 'Builder')
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
})

test('legacy assigned jobs need no application array migration', () => {
  const job = Job.hydrate({ _id: jobId, postedBy: owner, acceptedBy: alice, status: 'in_progress' })
  assert.equal(String(job.acceptedBy), alice)
  assert.deepEqual(job.applicants, [])
  assert.equal(Job.schema.path('applicants').options.select, false)
  assert.ok(new Types.ObjectId(alice).equals(job.acceptedBy!))
})
