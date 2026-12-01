import { parseJob, InputError } from '../validation'
import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import mongoose from 'mongoose'
import { Job } from '../models/Job'
import type { HydratedDocument, InferSchemaType } from 'mongoose'
import { requireAuth, optionalAuth } from '../middleware/requireAuth'
import { upload, UPLOAD_DIR, saveImages } from '../upload'

// index.ts mounts this router at /api/jobs. Therefore "/mine/posted" below
// means GET /api/jobs/mine/posted, not a React page URL.
const router = Router()

// reject malformed ids before they reach the database
router.param('id', (_req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ error: 'Invalid job id' })
    return
  }
  next()
})

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function presentJob(job: HydratedDocument<InferSchemaType<typeof Job.schema>>, userId?: string) {
  const { applicants = [], ...safe } = job.toObject()
  return {
    ...safe,
    hasApplied: !!userId && applicants.some((id) => String(id) === userId),
    ...(String(job.postedBy?._id) === userId ? { applicantCount: applicants.length } : {}),
  }
}

function removeFiles(urls: string[]) {
  urls.forEach((url) => fs.unlink(path.join(UPLOAD_DIR, path.basename(url)), () => {}))
}

// GET /api/jobs?city=&category=&q=   -> open jobs for the "looking for a job" list
router.get('/', optionalAuth, async (req, res) => {
  const city = str(req.query.city)
  const category = str(req.query.category)
  const q = str(req.query.q)
  if (city.length > 80 || q.length > 200 || category.length > 40)
    throw new InputError('Search is too long')
  const pageText = req.query.page ?? '1'
  if (typeof pageText !== 'string' || !/^[1-9]\d{0,5}$/.test(pageText))
    throw new InputError('Invalid page')
  const page = Number(pageText)
  const pageSize = 50

  const filter: Record<string, unknown> = { status: 'open' }
  if (city) filter.city = new RegExp(escapeRegex(city), 'i')
  if (category) filter.category = category
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i')
    filter.$or = [{ title: rx }, { description: rx }]
  }

  const query = Job.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize + 1)
    .populate('postedBy', 'name')
    .select('+applicants')
  // contact details are only for logged-in users
  if (!req.userId) query.select('-phone -email')

  const jobs = await query
  res.json({
    jobs: jobs.slice(0, pageSize).map((job) => presentJob(job, req.userId)),
    page,
    hasMore: jobs.length > pageSize,
  })
})

// GET /api/jobs/mine/posted
// Identity comes from requireAuth. Filtering in the database prevents a user
// from requesting someone else’s dashboard by changing frontend state.
router.get('/mine/posted', requireAuth, async (req, res) => {
  const jobs = await Job.find({ postedBy: req.userId })
    .sort({ createdAt: -1 })
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')
  res.json({ jobs: jobs.map((job) => presentJob(job, req.userId)) })
})

// GET /api/jobs/mine/accepted
router.get('/mine/accepted', requireAuth, async (req, res) => {
  const jobs = await Job.find({ $or: [{ acceptedBy: req.userId }, { applicants: req.userId }] })
    .sort({ updatedAt: -1 })
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')
  res.json({ jobs: jobs.map((job) => presentJob(job, req.userId)) })
})

// GET /api/jobs/:id
// Fixed routes appear before /:id so words such as 'mine' are never read as ids.
// populate replaces stored user ids with only the requested public name fields.
router.get('/:id', optionalAuth, async (req, res) => {
  const query = Job.findById(req.params.id)
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')
  if (!req.userId) query.select('-phone -email')
  const job = await query
  if (!job) {
    res.status(404).json({ error: 'Job not found' })
    return
  }
  res.json({ job: presentJob(job, req.userId) })
})

// POST /api/jobs  (multipart form: fields + up to 6 "images")
// Authentication runs before file processing, and input validation runs before
// writing files/database records. Clean up files if database creation fails.
router.post('/', requireAuth, upload.array('images', 6), async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? []
  const fields = parseJob(req.body ?? {})
  const images = await saveImages(files)
  try {
    const job = await Job.create({ ...fields, images, postedBy: req.userId })
    res.status(201).json({ job: presentJob(job, req.userId) })
  } catch (err) {
    removeFiles(images)
    throw err
  }
})

// Keep /accept as a compatibility alias; it now submits an application.
router.post(['/:id/apply', '/:id/accept'], requireAuth, async (req, res) => {
  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, status: 'open', postedBy: { $ne: req.userId } },
    { $addToSet: { applicants: req.userId } },
    { new: true },
  )
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')
  if (!job) {
    res.status(409).json({ error: 'This job is no longer available (or it is your own job)' })
    return
  }
  res.json({ job: presentJob(job, req.userId) })
})

// Only the poster may see who applied. Contact details are never populated.
router.get('/:id/applicants', requireAuth, async (req, res) => {
  const job = await Job.findOne({ _id: req.params.id, postedBy: req.userId })
    .select('applicants acceptedBy status')
    .populate('applicants', 'name headline city skills')
  if (!job) {
    res.status(404).json({ error: 'Job not found' })
    return
  }
  res.json({ applicants: job.applicants, status: job.status, acceptedBy: job.acceptedBy })
})

router.post('/:id/select', requireAuth, async (req, res) => {
  const applicantId = req.body?.applicantId
  if (typeof applicantId !== 'string' || !mongoose.isValidObjectId(applicantId)) {
    throw new InputError('Invalid applicant id')
  }
  // Ownership, membership and open status are checked in one atomic write.
  // Two simultaneous selections cannot assign two workers or replace a winner.
  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, postedBy: req.userId, status: 'open', applicants: applicantId },
    { $set: { status: 'in_progress', acceptedBy: applicantId } },
    { new: true },
  )
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')
  if (!job) {
    res.status(409).json({ error: 'Cannot select this applicant. Refresh the job and try again.' })
    return
  }
  res.json({ job: presentJob(job, req.userId) })
})

// POST /api/jobs/:id/complete  (poster or the person who accepted it)
// Existing product rule: either participant may complete an in-progress job.
// Keep this explicit; employer approval would require another state transition.
router.post('/:id/complete', requireAuth, async (req, res) => {
  const job = await Job.findOneAndUpdate(
    {
      _id: req.params.id,
      status: 'in_progress',
      $or: [{ postedBy: req.userId }, { acceptedBy: req.userId }],
    },
    { status: 'done', completedAt: new Date() },
    { new: true },
  )
    .populate('postedBy acceptedBy', 'name')
    .select('+applicants')

  if (!job) {
    res.status(404).json({ error: 'Job not found or not in progress' })
    return
  }
  res.json({ job: presentJob(job, req.userId) })
})

// DELETE /api/jobs/:id  (poster only, only while still open)
// Ownership and status are part of the delete query, not merely button visibility.
router.delete('/:id', requireAuth, async (req, res) => {
  const job = await Job.findOneAndDelete({
    _id: req.params.id,
    postedBy: req.userId,
    status: 'open',
  })
  if (!job) {
    res.status(404).json({ error: 'Job not found, or it was already accepted' })
    return
  }
  removeFiles(job.images)
  res.json({ ok: true })
})

export default router
