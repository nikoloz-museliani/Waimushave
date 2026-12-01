import './PublicProfile.css'
import { usePreferences } from '../context/usePreferences'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import type { PublicUser } from '../types'
export default function PublicProfile() {
  const { id } = useParams()
  return <ProfileContent key={id} id={id} />
}
function ProfileContent({ id }: { id: string | undefined }) {
  const { t } = usePreferences()
  const [person, setPerson] = useState<PublicUser | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<{ user: PublicUser }>(`/users/${id}`)
      .then((data) => {
        if (active) setPerson(data.user)
      })
      .catch(() => {
        if (active) setError('This profile is unavailable.')
      })
    return () => {
      active = false
    }
  }, [id])
  return (
    <div className="public-profile">
      <Link className="back-link" to="/my-jobs">
        {t('← My jobs')}
      </Link>
      {error && <p role="alert">{t(error)}</p>}
      {person ? (
        <section className="panel">
          <span className="avatar">{person.name.slice(0, 1).toUpperCase()}</span>
          <h1>{person.name}</h1>
          <p className="muted">{person.city || t('City not added')}</p>
          <p>{person.headline}</p>
          <h2>{t('About me')}</h2>
          <p className="description">{person.bio || t('This person hasn’t added a bio yet.')}</p>
          {!!person.skills?.length && (
            <section className="resume-section">
              <h2>{t('Skills')}</h2>
              <ul className="resume-skills">
                {person.skills.map((skill) => (
                  <li key={skill}>{skill}</li>
                ))}
              </ul>
            </section>
          )}
          {(['experience', 'education'] as const).map(
            (kind) =>
              !!person[kind]?.length && (
                <section className="resume-section" key={kind}>
                  <h2>{t(kind === 'experience' ? 'Experience' : 'Education')}</h2>
                  {person[kind]!.map((entry, index) => (
                    <article className="resume-entry" key={index}>
                      <h3>{entry.title}</h3>
                      <p>{entry.organization}</p>
                      {entry.startDate && (
                        <p className="muted">
                          <time dateTime={entry.startDate}>{entry.startDate}</time> –{' '}
                          {entry.endDate ? (
                            <time dateTime={entry.endDate}>{entry.endDate}</time>
                          ) : (
                            t('Present')
                          )}
                        </p>
                      )}
                      <p className="description">{entry.description}</p>
                    </article>
                  ))}
                </section>
              ),
          )}
          {person.languages && (
            <section className="resume-section">
              <h2>{t('Languages')}</h2>
              <p>{person.languages}</p>
            </section>
          )}
          {person.website && /^https?:\/\//i.test(person.website) && (
            <p>
              <a href={person.website} target="_blank" rel="noopener noreferrer">
                {t('Portfolio / website')} ↗
              </a>
            </p>
          )}
          <p className="muted">
            {t('This is a self-reported profile, not an identity verification.')}
          </p>
        </section>
      ) : (
        !error && <p>{t('Loading profile…')}</p>
      )}
    </div>
  )
}
