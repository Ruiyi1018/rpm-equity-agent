import type { Report } from '@/lib/report/build'

/**
 * In-memory run store.
 *
 * Deliberately behind a narrow interface so the Supabase implementation can
 * replace it without touching the routes or the pipeline. Until then, runs live
 * for the lifetime of the server process — which is enough to use the tool, and
 * honest about it: nothing here pretends to be durable.
 */

export type RunStatus = 'queued' | 'running' | 'complete' | 'failed'

export type StoredEvent = {
  seq: number
  step: string
  status: 'started' | 'done' | 'failed'
  message: string
  detail?: string
  at: string
}

export type StoredRun = {
  id: string
  status: RunStatus
  projectName: string
  iso3: string
  countryName: string
  stage: string
  createdAt: string
  events: StoredEvent[]
  report: Report | null
  error: string | null
  inputTokens: number
  outputTokens: number
  elapsedMs: number
}

export type RunRepository = {
  create(run: Omit<StoredRun, 'events'>): Promise<StoredRun>
  get(id: string): Promise<StoredRun | undefined>
  list(limit?: number): Promise<StoredRun[]>
  appendEvent(id: string, event: Omit<StoredEvent, 'seq' | 'at'>): Promise<void>
  complete(
    id: string,
    outcome: { report: Report; inputTokens: number; outputTokens: number; elapsedMs: number },
  ): Promise<void>
  fail(id: string, error: string): Promise<void>
  /** Replaces a report after a human edit, preserving the revision trail. */
  updateReport(id: string, report: Report): Promise<void>
}

/**
 * Module-level state. In development Next re-evaluates modules on change, so the
 * store is stashed on globalThis to survive hot reloads — otherwise an in-flight
 * run would vanish mid-request.
 */
const globalStore = globalThis as unknown as { __rpmRuns?: Map<string, StoredRun> }
const runs: Map<string, StoredRun> = (globalStore.__rpmRuns ??= new Map())

/** Bounded so a long-lived dev server does not grow without limit. */
const MAX_RUNS = 50

export const memoryRepository: RunRepository = {
  async create(run) {
    const stored: StoredRun = { ...run, events: [] }
    runs.set(stored.id, stored)

    if (runs.size > MAX_RUNS) {
      const oldest = [...runs.values()]
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .slice(0, runs.size - MAX_RUNS)
      for (const run_ of oldest) runs.delete(run_.id)
    }
    return stored
  },

  async get(id) {
    return runs.get(id)
  },

  async list(limit = 20) {
    return [...runs.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  },

  async appendEvent(id, event) {
    const run = runs.get(id)
    if (!run) return
    run.events.push({
      ...event,
      seq: run.events.length,
      at: new Date().toISOString(),
    })
    if (run.status === 'queued') run.status = 'running'
  },

  async complete(id, outcome) {
    const run = runs.get(id)
    if (!run) return
    run.status = 'complete'
    run.report = outcome.report
    run.inputTokens = outcome.inputTokens
    run.outputTokens = outcome.outputTokens
    run.elapsedMs = outcome.elapsedMs
    run.countryName = outcome.report.countryName
  },

  async fail(id, error) {
    const run = runs.get(id)
    if (!run) return
    run.status = 'failed'
    run.error = error
  },

  async updateReport(id, report) {
    const run = runs.get(id)
    if (!run) return
    run.report = report
  },
}
