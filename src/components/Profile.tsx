import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { useAuth } from '../context/useAuth'
import { usePreferences } from '../context/usePreferences'
import { Link } from 'react-router-dom'
import ResumeEditor from './ResumeEditor'
import type { User } from '../types'
import ToggleSwitch from './ToggleSwitch'
import './Profile.css'

// Profile owns account, resume fields and display preferences. Job management lives
// in JobsPage so editing a name never reloads two unrelated lists of jobs.
export default function Profile() {
  const { user, setUser, logout } = useAuth()
  const { t, theme, setTheme } = usePreferences()
  const [form, setForm] = useState({
    name: user?.name ?? '',
    phone: user?.phone ?? '',
    city: user?.city ?? '',
    bio: user?.bio ?? '',
    headline: user?.headline ?? '',
    skills: (user?.skills ?? []).join(', '),
    languages: user?.languages ?? '',
    website: user?.website ?? '',
    experience: user?.experience ?? [],
    education: user?.education ?? [],
  })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      // The backend gets the account id from the signed token, never from a
      // user-editable form field. This prevents editing somebody else's profile.
      const data = await api<{ user: User }>('/users/me', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          skills: form.skills
            .split(',')
            .map((skill) => skill.trim())
            .filter(Boolean),
        }),
      })
      setUser(data.user)
      setNotice('Profile saved.')
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Could not save profile. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  if (!user) return null
  return (
    <div className="profile-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{t('YOUR ACCOUNT')}</p>
          <h1>{t('Profile')}</h1>
          <p className="muted">{user.email}</p>
        </div>
        <button onClick={logout}>{t('Log out')}</button>
      </div>
      <section className="panel appearance-panel">
        <div>
          <h2>{t('Appearance')}</h2>
          <p className="muted">{t('Saved on this device.')}</p>
        </div>
        <ToggleSwitch
          label={t('Dark mode')}
          left={t('Light')}
          right={t('Dark')}
          checked={theme === 'dark'}
          onChange={(dark) => setTheme(dark ? 'dark' : 'light')}
        />
      </section>
      <form className="panel" onSubmit={save}>
        <fieldset className="profile-editor" disabled={busy}>
          <h2>{t('Your details')}</h2>
          <p className="muted">
            {t('Your resume is public. Your account email and phone are private.')}
          </p>
          <Link to={`/people/${user._id}`}>{t('View public resume →')}</Link>
          <label>
            {t('Professional headline')}
            <input
              maxLength={120}
              value={form.headline}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
            />
          </label>
          <label>
            {t('Name')}
            <input
              required
              maxLength={80}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoComplete="name"
            />
          </label>
          <label>
            {t('Phone')}
            <input
              type="tel"
              maxLength={40}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              autoComplete="tel"
            />
          </label>
          <label>
            {t('City')}
            <input
              maxLength={80}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              autoComplete="address-level2"
            />
          </label>
          <label>
            {t('About me')}
            <textarea
              rows={4}
              maxLength={1000}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </label>
          <label>
            {t('Skills (separate with commas, up to 30)')}
            <textarea
              rows={2}
              maxLength={1858}
              value={form.skills}
              onChange={(e) => setForm({ ...form, skills: e.target.value })}
            />
          </label>
          <label>
            {t('Languages')}
            <input
              maxLength={300}
              value={form.languages}
              onChange={(e) => setForm({ ...form, languages: e.target.value })}
            />
          </label>
          <label>
            {t('Portfolio / website')}
            <input
              type="url"
              placeholder="https://"
              maxLength={300}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
          </label>
          <ResumeEditor
            kind="Experience"
            entries={form.experience}
            onChange={(experience) => setForm({ ...form, experience })}
          />
          <ResumeEditor
            kind="Education"
            entries={form.education}
            onChange={(education) => setForm({ ...form, education })}
          />
          {notice && (
            <p className="notice" role="status">
              {t(notice)}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {t(busy ? 'Saving…' : 'Save changes')}
          </button>
        </fieldset>
      </form>
    </div>
  )
}
