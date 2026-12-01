import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { Job, PublicUser } from '../types'
import { usePreferences } from '../context/usePreferences'
import './JobApplicants.css'

export default function JobApplicants({
  job,
  onSelected,
  onBusyChange,
}: {
  job: Job
  onSelected: (job: Job) => void
  onBusyChange: (busy: boolean) => void
}) {
  const { t } = usePreferences()
  const [open, setOpen] = useState(false)
  const [applicants, setApplicants] = useState<PublicUser[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!open) return
    let active = true
    api<{ applicants: PublicUser[] }>(`/jobs/${job._id}/applicants`)
      .then((data) => {
        if (active) {
          setApplicants(data.applicants)
          setError('')
        }
      })
      .catch(() => {
        if (active) setError('Could not load applicants. Please try again.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, job._id, job.applicantCount, refresh])
  async function select(person: PublicUser) {
    if (!confirm(`${t('Choose this worker?')} ${person.name}`)) return
    setBusy(true)
    onBusyChange(true)
    setError('')
    try {
      const data = await api<{ job: Job }>(`/jobs/${job._id}/select`, {
        method: 'POST',
        body: JSON.stringify({ applicantId: person._id }),
      })
      onSelected(data.job)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update job. Please try again.')
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }
  return (
    <section className="job-applicants">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) setLoading(true)
          setOpen(!open)
        }}
      >
        {t('Applicants')} ({job.applicantCount ?? 0})
      </button>
      {open && (
        <>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => {
              setLoading(true)
              setRefresh(refresh + 1)
            }}
          >
            {t('Refresh applicants')}
          </button>
          {error && <p role="alert">{t(error)}</p>}
          {loading ? (
            <p role="status">{t('Loading…')}</p>
          ) : applicants.length ? (
            <ul>
              {applicants.map((person) => (
                <li key={person._id}>
                  <strong>{person.name}</strong>
                  <p className="muted">
                    {[person.headline, person.city].filter(Boolean).join(' · ')}
                  </p>
                  {!!person.skills?.length && <p>{person.skills.join(', ')}</p>}
                  <Link to={`/people/${person._id}`}>{t('Review resume →')}</Link>
                  {job.status === 'open' ? (
                    <button className="primary" disabled={busy} onClick={() => select(person)}>
                      {t('Choose worker')}
                    </button>
                  ) : (
                    job.acceptedBy?._id === person._id && (
                      <span className="status">{t('Selected worker')}</span>
                    )
                  )}
                </li>
              ))}
            </ul>
          ) : (
            !error && <p>{t('No applicants yet.')}</p>
          )}
        </>
      )}
    </section>
  )
}
