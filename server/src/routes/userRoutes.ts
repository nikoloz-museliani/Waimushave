import { Router } from 'express'
import mongoose from 'mongoose'
import { parseProfile } from '../resume'
import { User, toPublicUser, toResume } from '../models/User'
import { requireAuth } from '../middleware/requireAuth'

const router = Router()

// PUT /api/users/me  - edit my profile
// /me always refers to the verified caller. Whitelist editable fields so a
// client cannot overwrite passwordHash, email, or account identity.
router.put('/me', requireAuth, async (req, res) => {
  const update = parseProfile(req.body)

  const user = await User.findByIdAndUpdate(req.userId, update, { new: true, runValidators: true })
  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }
  res.json({ user: toPublicUser(user) })
})

// GET /api/users/:id  - public profile of someone else (no email/phone)
// Public profiles intentionally omit contact details and password hashes.
router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400).json({ error: 'Invalid user id' })
    return
  }
  const user = await User.findById(req.params.id)
  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }
  res.json({ user: toResume(user) })
})

export default router
