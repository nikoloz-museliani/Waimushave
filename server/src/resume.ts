import { InputError } from './validation'

export interface ResumeEntry {
  title: string
  organization: string
  startDate: string
  endDate: string
  description: string
}
export interface Resume {
  headline?: string
  skills?: string[]
  experience?: ResumeEntry[]
  education?: ResumeEntry[]
  languages?: string
  website?: string
}

// Parse a whitelist rather than copying request objects into MongoDB.
export function parseProfile(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new InputError('Invalid profile')
  const input = body as Record<string, unknown>
  const update: Record<string, unknown> = {}
  function text(value: unknown, limit: number, field: string) {
    if (typeof value !== 'string' || value.trim().length > limit)
      throw new InputError(`Invalid ${field}`)
    return value.trim()
  }
  for (const [field, limit] of Object.entries({
    name: 80,
    phone: 40,
    city: 80,
    bio: 1000,
    headline: 120,
    languages: 300,
    website: 300,
  })) {
    if (input[field] !== undefined) update[field] = text(input[field], limit, field)
  }
  if (update.name === '') throw new InputError('Name is required')
  if (update.website) {
    try {
      const url = new URL(update.website as string)
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
        throw new Error()
    } catch {
      throw new InputError('Website must be an http or https URL')
    }
  }
  if (input.skills !== undefined) {
    if (!Array.isArray(input.skills) || input.skills.length > 30)
      throw new InputError('Add up to 30 skills')
    update.skills = [...new Set(input.skills.map((v) => text(v, 60, 'skill')).filter(Boolean))]
  }
  for (const field of ['experience', 'education']) {
    if (input[field] === undefined) continue
    const entries = input[field]
    if (!Array.isArray(entries) || entries.length > 15)
      throw new InputError(`Add up to 15 ${field} entries`)
    update[field] = entries.map((value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new InputError(`Invalid ${field}`)
      const item = value as Record<string, unknown>
      const entry: ResumeEntry = {
        title: text(item.title, 120, 'title'),
        organization: text(item.organization, 120, 'organization'),
        startDate: text(item.startDate ?? '', 7, 'start date'),
        endDate: text(item.endDate ?? '', 7, 'end date'),
        description: text(item.description ?? '', 1500, 'description'),
      }
      if (!entry.title || !entry.organization)
        throw new InputError('Title and organization are required')
      for (const date of [entry.startDate, entry.endDate]) {
        if (date && !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(date))
          throw new InputError('Use YYYY-MM for dates')
      }
      if (entry.endDate && (!entry.startDate || entry.endDate < entry.startDate))
        throw new InputError('End date must follow start date')
      return entry
    })
  }
  return update
}
