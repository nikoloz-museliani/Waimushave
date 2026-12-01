import { Schema, model } from 'mongoose'
import type { HydratedDocument } from 'mongoose'
import type { Resume } from '../resume'

export interface IUser extends Resume {
  name: string
  email: string
  passwordHash: string
  phone?: string
  city?: string
  bio?: string
}

const resumeEntry = new Schema(
  {
    title: { type: String, required: true, maxlength: 120 },
    organization: { type: String, required: true, maxlength: 120 },
    startDate: String,
    endDate: String,
    description: { type: String, maxlength: 1500 },
  },
  { _id: false },
)

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    phone: { type: String, trim: true, maxlength: 40 },
    city: { type: String, trim: true, maxlength: 80 },
    bio: { type: String, trim: true, maxlength: 1000 },
    headline: { type: String, maxlength: 120 },
    skills: { type: [String], default: [] },
    experience: { type: [resumeEntry], default: [] },
    education: { type: [resumeEntry], default: [] },
    languages: { type: String, maxlength: 300 },
    website: { type: String, maxlength: 300 },
  },
  { timestamps: true },
)

export const User = model<IUser>('User', userSchema)

// What we send to the browser (never the password hash)
export function toPublicUser(u: HydratedDocument<IUser>) {
  return {
    ...toResume(u),
    name: u.name,
    email: u.email,
    phone: u.phone,
    city: u.city,
    bio: u.bio,
  }
}

export function toResume(u: HydratedDocument<IUser>) {
  return {
    _id: u.id as string,
    name: u.name,
    city: u.city,
    bio: u.bio,
    headline: u.headline,
    skills: u.skills ?? [],
    experience: u.experience ?? [],
    education: u.education ?? [],
    languages: u.languages,
    website: u.website,
  }
}
