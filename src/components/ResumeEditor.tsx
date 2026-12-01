import type { ResumeEntry } from '../types'
import { usePreferences } from '../context/usePreferences'
import './ResumeEditor.css'

export default function ResumeEditor({
  kind,
  entries,
  onChange,
}: {
  kind: 'Experience' | 'Education'
  entries: ResumeEntry[]
  onChange: (entries: ResumeEntry[]) => void
}) {
  const { t } = usePreferences()
  function change(index: number, field: keyof ResumeEntry, value: string) {
    onChange(entries.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)))
  }
  return (
    <section className="resume-editor" aria-label={t(kind)}>
      <h2>{t(kind)}</h2>
      {entries.map((entry, index) => (
        <fieldset key={index}>
          <legend>
            {t(kind)} {index + 1}
          </legend>
          <label>
            {t(kind === 'Experience' ? 'Job title' : 'Degree / qualification')}
            <input
              required
              maxLength={120}
              value={entry.title}
              onChange={(e) => change(index, 'title', e.target.value)}
            />
          </label>
          <label>
            {t(kind === 'Experience' ? 'Company / organization' : 'School / university')}
            <input
              required
              maxLength={120}
              value={entry.organization}
              onChange={(e) => change(index, 'organization', e.target.value)}
            />
          </label>
          <div className="resume-dates">
            <label>
              {t('Start month')}
              <input
                type="month"
                min="1000-01"
                max="9999-12"
                required={!!entry.endDate}
                value={entry.startDate}
                onChange={(e) => change(index, 'startDate', e.target.value)}
              />
            </label>
            <label>
              {t('End month (leave empty if ongoing)')}
              <input
                type="month"
                min={entry.startDate || '1000-01'}
                max="9999-12"
                value={entry.endDate}
                onChange={(e) => change(index, 'endDate', e.target.value)}
              />
            </label>
          </div>
          <label>
            {t('Responsibilities / achievements')}
            <textarea
              rows={3}
              maxLength={1500}
              value={entry.description}
              onChange={(e) => change(index, 'description', e.target.value)}
            />
          </label>
          <button type="button" onClick={() => onChange(entries.filter((_, i) => i !== index))}>
            {t('Remove entry')}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={entries.length >= 15}
        onClick={() =>
          onChange([
            ...entries,
            { title: '', organization: '', startDate: '', endDate: '', description: '' },
          ])
        }
      >
        {t(kind === 'Experience' ? 'Add experience' : 'Add education')}
      </button>
    </section>
  )
}
