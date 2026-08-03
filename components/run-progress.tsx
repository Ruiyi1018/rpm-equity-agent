'use client'

import { useEffect, useRef, useState } from 'react'
import type { Report } from '@/lib/report/build'
import { ReportView } from '@/components/report-view'

/**
 * Live run progress, then the report.
 *
 * Polls rather than streaming. A run takes 60-90 seconds and produces about a
 * dozen events, so polling every 1.5s is well within budget and avoids an SSE
 * connection that would need reconnection handling and heartbeats to survive a
 * proxy. The tradeoff is a bounded delay in showing each step, which is not
 * noticeable at this cadence.
 */

type RunEvent = {
  seq: number
  step: string
  status: 'started' | 'done' | 'failed'
  message: string
  detail?: string
  at: string
}

type RunState = {
  id: string
  status: 'queued' | 'running' | 'complete' | 'failed'
  projectName: string
  countryName: string
  events: RunEvent[]
  progressPct: number
  error: string | null
  inputTokens: number
  outputTokens: number
  elapsedMs: number
  report: Report | null
}

const POLL_INTERVAL_MS = 1500

export function RunProgress({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunState | null>(null)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let cancelled = false

    const poll = async () => {
      try {
        const response = await fetch(`/api/runs/${runId}`, { cache: 'no-store' })
        if (!response.ok) {
          setFetchError(
            response.status === 404
              ? 'This run is no longer available. Runs are held in memory and do not survive a server restart.'
              : 'Could not load the run.',
          )
          return
        }
        const data: RunState = await response.json()
        if (cancelled) return
        setRun(data)
        setFetchError(null)

        /** Stop polling once the run reaches a terminal state. */
        if (data.status === 'running' || data.status === 'queued') {
          timer.current = setTimeout(poll, POLL_INTERVAL_MS)
        }
      } catch {
        if (!cancelled) setFetchError('Could not reach the server.')
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timer.current) clearTimeout(timer.current)
    }
  }, [runId, refreshKey])

  if (fetchError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        {fetchError}
      </div>
    )
  }

  if (!run) {
    return <p className="text-sm text-slate-500">Loading…</p>
  }

  if (run.status === 'complete' && run.report) {
    return (
      <ReportView
        report={run.report}
        runId={run.id}
        meta={{
          inputTokens: run.inputTokens,
          outputTokens: run.outputTokens,
          elapsedMs: run.elapsedMs,
        }}
        onRefresh={() => setRefreshKey((k) => k + 1)}
      />
    )
  }

  /** Latest event per step, so a step reporting sub-progress does not repeat. */
  const latestByStep = new Map<string, RunEvent>()
  for (const event of run.events) latestByStep.set(event.step, event)
  const steps = [...latestByStep.values()]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">{run.projectName}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {run.status === 'failed'
            ? 'The assessment failed.'
            : 'Retrieving contextual data and assessing each equity parameter. This takes 60–90 seconds.'}
        </p>
      </div>

      {run.status !== 'failed' ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-slate-800 transition-all duration-500"
            style={{ width: `${Math.max(4, run.progressPct)}%` }}
          />
        </div>
      ) : null}

      <ol className="space-y-2">
        {steps.map((event) => (
          <li key={event.step} className="flex items-start gap-3 text-sm">
            <span
              aria-hidden
              className={
                event.status === 'done'
                  ? 'mt-0.5 text-emerald-600'
                  : event.status === 'failed'
                    ? 'mt-0.5 text-red-600'
                    : 'mt-0.5 animate-pulse text-slate-400'
              }
            >
              {event.status === 'done' ? '✓' : event.status === 'failed' ? '✗' : '○'}
            </span>
            <span>
              <span
                className={
                  event.status === 'done' ? 'text-slate-700' : 'font-medium text-slate-900'
                }
              >
                {event.message}
              </span>
              {event.detail ? (
                <span className="ml-2 text-slate-500">{event.detail}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>

      {run.status === 'failed' && run.error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-medium">Assessment failed</p>
          <p className="mt-1 font-mono text-xs">{run.error}</p>
        </div>
      ) : null}
    </div>
  )
}
