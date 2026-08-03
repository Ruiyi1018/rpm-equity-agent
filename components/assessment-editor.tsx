'use client'

import { useState } from 'react'
import type { RiskLevel, Verdict } from '@/lib/domain/rubric'
import type { AssessedParameter } from '@/lib/report/build'

/**
 * Inline editor for one assessment.
 *
 * The reason field is required and the save button stays disabled without it —
 * the constraint is enforced in the UI as well as the API, because an edit whose
 * reason is unknown cannot be defended later to anyone reading the report.
 */

const VERDICTS: Verdict[] = ['adequate', 'partial', 'inadequate', 'not_reported']
const RISKS: RiskLevel[] = ['low', 'moderate', 'high', 'critical']

export function AssessmentEditor({
  runId,
  item,
  onSaved,
}: {
  runId: string
  item: AssessedParameter
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [verdict, setVerdict] = useState(item.assessment.verdict)
  const [riskLevel, setRiskLevel] = useState(item.assessment.riskLevel)
  const [rationale, setRationale] = useState(item.assessment.rationale)
  const [note, setNote] = useState('')
  const [revisedBy, setRevisedBy] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty =
    verdict !== item.assessment.verdict ||
    riskLevel !== item.assessment.riskLevel ||
    rationale !== item.assessment.rationale

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/runs/${runId}/assessments/${item.parameterId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          verdict,
          riskLevel,
          rationale,
          note,
          revisedBy: revisedBy.trim() === '' ? 'Reviewer' : revisedBy,
        }),
      })
      if (!response.ok) {
        const data = await response.json()
        setError(data.message ?? data.error ?? 'Could not save the change.')
        return
      }
      setNote('')
      setOpen(false)
      onSaved()
    } catch {
      setError('Could not reach the server.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs text-slate-500 underline hover:text-slate-800"
        >
          Edit this judgement
        </button>
        {item.revisions.length > 0 ? (
          <RevisionTrail item={item} />
        ) : null}
      </div>
    )
  }

  return (
    <div className="mt-3 rounded-md border border-slate-300 bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Verdict</span>
          <select
            value={verdict}
            onChange={(e) => setVerdict(e.target.value as Verdict)}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            {VERDICTS.map((v) => (
              <option key={v} value={v}>
                {v.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Risk level</span>
          <select
            value={riskLevel}
            onChange={(e) => setRiskLevel(e.target.value as RiskLevel)}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            {RISKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-medium text-slate-600">Rationale</span>
        <textarea
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
          rows={4}
          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
        />
      </label>

      <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Reason for this change <span className="text-red-600">*</span>
          </span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Local team confirmed Turkana-language materials exist"
            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Your name</span>
          <input
            value={revisedBy}
            onChange={(e) => setRevisedBy(e.target.value)}
            placeholder="Reviewer"
            className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
          />
        </label>
      </div>

      <p className="mt-1.5 text-xs text-slate-500">
        A reason is required so the change can be traced by whoever reads the report next.
      </p>

      {error ? <p className="mt-2 text-xs text-red-700">{error}</p> : null}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={saving || note.trim().length < 3 || !dirty}
          className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save change'}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setVerdict(item.assessment.verdict)
            setRiskLevel(item.assessment.riskLevel)
            setRationale(item.assessment.rationale)
            setNote('')
            setError(null)
          }}
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
        >
          Cancel
        </button>
        {!dirty ? (
          <span className="text-xs text-slate-500">Change something to save.</span>
        ) : null}
      </div>
    </div>
  )
}

export function RevisionTrail({ item }: { item: AssessedParameter }) {
  const [open, setOpen] = useState(false)
  if (item.revisions.length === 0) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-xs font-medium text-slate-700 underline"
      >
        {item.revisions.length} revision{item.revisions.length === 1 ? '' : 's'}
      </button>
      {open ? (
        <ul className="mt-2 w-full space-y-2">
          {item.revisions.map((revision, index) => (
            <li key={index} className="rounded bg-white px-2 py-1.5 text-xs">
              <p className="text-slate-700">
                <span className="font-medium">{revision.revisedBy}</span>
                {' · '}
                {new Date(revision.revisedAt).toLocaleString('en-GB')}
              </p>
              <p className="mt-0.5 text-slate-600">{revision.note}</p>
              <ul className="mt-1 space-y-0.5">
                {revision.changes.map((change) => (
                  <li key={change.field} className="text-slate-500">
                    <span className="font-mono">{change.field}</span>:{' '}
                    <span className="line-through">{truncate(change.before)}</span> →{' '}
                    <span className="text-slate-800">{truncate(change.after)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

function truncate(value: string, limit = 60): string {
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}
