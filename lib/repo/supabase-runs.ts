import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Report } from '@/lib/report/build'
import type { RunRepository, StoredEvent, StoredRun } from './runs'

/**
 * Supabase-backed run store — the durable counterpart to memoryRepository,
 * behind the same interface. Selected by getRepository() when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are set.
 *
 * Uses the service-role key, so this must only ever run server-side. RLS is off
 * (there are no per-user rows); the shared password and the service-role key
 * are the trust boundary. The report is stored as a JSONB snapshot on the run —
 * it is self-contained, so nothing needs normalising.
 */

type RunRow = {
  id: string
  status: string
  project_name: string
  iso3: string
  country_name: string
  stage: string
  created_at: string
  error: string | null
  input_tokens: number
  output_tokens: number
  elapsed_ms: number
  report: Report | null
}

type EventRow = {
  seq: number
  step: string
  status: string
  message: string
  detail: string | null
  at: string
}

function toStoredRun(row: RunRow, events: StoredEvent[]): StoredRun {
  return {
    id: row.id,
    status: row.status as StoredRun['status'],
    projectName: row.project_name,
    iso3: row.iso3,
    countryName: row.country_name,
    stage: row.stage,
    createdAt: row.created_at,
    events,
    report: row.report,
    error: row.error,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    elapsedMs: row.elapsed_ms,
  }
}

export function createSupabaseRepository(url: string, serviceRoleKey: string): RunRepository {
  const db: SupabaseClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  })

  return {
    async create(run) {
      const { error } = await db.from('runs').insert({
        id: run.id,
        status: run.status,
        project_name: run.projectName,
        iso3: run.iso3,
        country_name: run.countryName,
        stage: run.stage,
        created_at: run.createdAt,
        error: run.error,
        input_tokens: run.inputTokens,
        output_tokens: run.outputTokens,
        elapsed_ms: run.elapsedMs,
        report: run.report,
      })
      if (error) throw new Error(`supabase create: ${error.message}`)
      return { ...run, events: [] }
    },

    async get(id) {
      const { data: row, error } = await db.from('runs').select('*').eq('id', id).maybeSingle()
      if (error) throw new Error(`supabase get: ${error.message}`)
      if (!row) return undefined

      const { data: events, error: eventsError } = await db
        .from('run_events')
        .select('seq, step, status, message, detail, at')
        .eq('run_id', id)
        .order('seq', { ascending: true })
      if (eventsError) throw new Error(`supabase get events: ${eventsError.message}`)

      return toStoredRun(
        row as RunRow,
        (events as EventRow[]).map((event) => ({
          seq: event.seq,
          step: event.step,
          status: event.status as StoredEvent['status'],
          message: event.message,
          detail: event.detail ?? undefined,
          at: event.at,
        })),
      )
    },

    async list(limit = 20) {
      // Events are not needed by the summary/history views, so they are not
      // fetched here — a run's events are only read on its detail page via get().
      const { data, error } = await db
        .from('runs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) throw new Error(`supabase list: ${error.message}`)
      return (data as RunRow[]).map((row) => toStoredRun(row, []))
    },

    async appendEvent(id, event) {
      // seq is the current event count. The route serialises event writes for a
      // single run, so this read-then-insert is not racy in practice, and the
      // (run_id, seq) unique constraint would catch it if it ever were.
      const { count, error: countError } = await db
        .from('run_events')
        .select('*', { count: 'exact', head: true })
        .eq('run_id', id)
      if (countError) throw new Error(`supabase count events: ${countError.message}`)

      const { error } = await db.from('run_events').insert({
        run_id: id,
        seq: count ?? 0,
        step: event.step,
        status: event.status,
        message: event.message,
        detail: event.detail ?? null,
        at: new Date().toISOString(),
      })
      if (error) throw new Error(`supabase appendEvent: ${error.message}`)

      // Mirror the memory store: the first event moves a run from queued to running.
      await db.from('runs').update({ status: 'running' }).eq('id', id).eq('status', 'queued')
    },

    async complete(id, outcome) {
      const { error } = await db
        .from('runs')
        .update({
          status: 'complete',
          report: outcome.report,
          input_tokens: outcome.inputTokens,
          output_tokens: outcome.outputTokens,
          elapsed_ms: outcome.elapsedMs,
          country_name: outcome.report.countryName,
        })
        .eq('id', id)
      if (error) throw new Error(`supabase complete: ${error.message}`)
    },

    async fail(id, message) {
      const { error } = await db
        .from('runs')
        .update({ status: 'failed', error: message })
        .eq('id', id)
      if (error) throw new Error(`supabase fail: ${error.message}`)
    },

    async updateReport(id, report) {
      const { error } = await db.from('runs').update({ report }).eq('id', id)
      if (error) throw new Error(`supabase updateReport: ${error.message}`)
    },
  }
}
