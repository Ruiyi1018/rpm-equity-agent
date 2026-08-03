/**
 * Live round-trip against a real Supabase project. Proves the schema is applied
 * and the RunRepository read/write path works end to end, before trusting it in
 * a deployment.
 *
 *   npx tsx --env-file=.env.local scripts/probe-supabase.mts
 *
 * No LLM tokens are spent — this only exercises the database. It creates one
 * throwaway run, writes a couple of events, reads them back, and deletes the row
 * on the way out (run_events cascade), so it leaves nothing behind.
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseRepository } from '../lib/repo/supabase-runs'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error(
    'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.\n' +
      'Add them to .env.local and run with: npx tsx --env-file=.env.local scripts/probe-supabase.mts',
  )
  process.exit(1)
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const repo = createSupabaseRepository(url, key)
const admin = createClient(url, key, { auth: { persistSession: false } })
const id = randomUUID()

let created = false
try {
  console.log(`1 create run ${id}…`)
  await repo.create({
    id,
    status: 'queued',
    projectName: 'probe-supabase (safe to delete)',
    iso3: 'KEN',
    countryName: 'Kenya',
    stage: 'design',
    createdAt: new Date().toISOString(),
    report: null,
    error: null,
    inputTokens: 0,
    outputTokens: 0,
    elapsedMs: 0,
  })
  created = true
  console.log('  ✓ inserted')

  console.log('2 append two events…')
  await repo.appendEvent(id, { step: 'ingest_inputs', status: 'started', message: 'reading inputs' })
  await repo.appendEvent(id, { step: 'ingest_inputs', status: 'done', message: 'inputs read' })
  console.log('  ✓ appended')

  console.log('3 read it back with get()…')
  const run = await repo.get(id)
  assert(run, 'get() returned undefined for a run that was just created')
  assert(run.status === 'running', `expected status "running" after first event, got "${run.status}"`)
  assert(run.events.length === 2, `expected 2 events, got ${run.events.length}`)
  assert(
    run.events[0].seq === 0 && run.events[1].seq === 1,
    `events not sequenced 0,1 — got ${run.events.map((e) => e.seq).join(',')}`,
  )
  console.log(`  ✓ status=${run.status}, ${run.events.length} events, seq ordered`)

  console.log('4 confirm it appears in list()…')
  const listed = await repo.list(50)
  assert(listed.some((r) => r.id === id), 'the new run did not appear in list()')
  console.log(`  ✓ found among ${listed.length} listed runs`)

  console.log('5 mark it failed…')
  await repo.fail(id, 'probe: expected failure, ignore')
  const failed = await repo.get(id)
  assert(failed?.status === 'failed', `expected status "failed", got "${failed?.status}"`)
  assert(failed?.error === 'probe: expected failure, ignore', 'error message did not round-trip')
  console.log('  ✓ status=failed, error persisted')

  console.log('\n✅ Supabase round-trip OK — schema applied and read/write path works.')
} catch (error) {
  console.error('\n❌ Supabase probe FAILED:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  if (created) {
    const { error } = await admin.from('runs').delete().eq('id', id)
    if (error) console.error(`  ⚠ cleanup failed, delete run ${id} manually: ${error.message}`)
    else console.log(`  cleaned up test run ${id}`)
  }
}
