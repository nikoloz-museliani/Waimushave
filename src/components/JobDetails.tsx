import './JobDetails.css'
import { usePreferences } from '../context/usePreferences'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../context/useAuth'
import type { Job } from '../types'
import JobCard from './JobCard'
export default function JobDetails() {
  const { t } = usePreferences()
  const { id } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (loading) return
    let active = true
    api<{ job: Job }>(`/jobs/${id}`)
      .then((data) => {
        if (active) setJob(data.job)
      })
      .catch(() => {
        if (active) setError('This job could not be loaded. It may have been removed.')
      })
    return () => {
      active = false
    }
  }, [id, user?._id, loading])
  async function accept() {
    if (!user) {
      navigate('/login', { state: { from: `/jobs/${id}` } })
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await api<{ job: Job }>(`/jobs/${id}/apply`, { method: 'POST' })
      setJob(data.job)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply for this job')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="detail-page">
      <Link className="back-link" to="/">
        {t('← Browse jobs')}
      </Link>
      {error && (
        <p className="notice" role="alert">
          {t(error)}
        </p>
      )}
      {job ? (
        <JobCard job={job}>
          {job.status === 'open' &&
            (user?._id === job.postedBy?._id ? (
              <Link className="button" to="/my-jobs">
                {t('Manage in My jobs')}
              </Link>
            ) : (
              <>
                <p className="muted">
                  {t(
                    job.hasApplied
                      ? 'Application sent. Waiting for the poster to choose a worker.'
                      : 'Apply to share your public resume with the poster. They will choose a worker.',
                  )}
                </p>
                <button className="primary" onClick={accept} disabled={busy || job.hasApplied}>
                  {t(job.hasApplied ? 'Applied' : busy ? 'Applying…' : 'Apply for this job')}
                </button>
              </>
            ))}
          {user && job.acceptedBy?._id === user._id && (
            <p role="status">
              {t('The poster selected you for this job.')}
              <Link to="/accepted-jobs">{t('Open My jobs →')}</Link>
            </p>
          )}
          {user && job.hasApplied && job.status !== 'open' && job.acceptedBy?._id !== user._id && (
            <p role="status">{t('Another worker was selected.')}</p>
          )}
        </JobCard>
      ) : (
        !error && <p role="status">{t('Loading job…')}</p>
      )}
    </div>
  )
}
