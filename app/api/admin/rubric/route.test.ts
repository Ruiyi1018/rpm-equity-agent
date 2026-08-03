import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import type { RubricConfig } from '@/lib/domain/rubric'
import { POST } from './route'

/**
 * The publish route enforces the reproducibility guards that make a rubric edit
 * safe: it must pass full validation, bump the version, and never drop a
 * parameter id (historical runs pin themselves to a version and reference
 * parameters by id). These are the crux of the admin editor, so they are pinned
 * here rather than left to manual testing.
 *
 * With no Supabase env configured, the rubric repository is the in-memory store
 * keyed on globalThis; reset it between cases so ordering does not leak state.
 */

const store = globalThis as unknown as { __rpmRubricPublished?: RubricConfig | null }

beforeEach(() => {
  store.__rpmRubricPublished = null
})

function clone(): RubricConfig {
  return JSON.parse(JSON.stringify(DEFAULT_RUBRIC)) as RubricConfig
}

function post(body: unknown): Promise<Response> {
  return POST(
    new Request('http://test/api/admin/rubric', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

describe('POST /api/admin/rubric', () => {
  it('publishes a validated rubric with a bumped version', async () => {
    const next = clone()
    next.version = 'paper-11-v2'

    const response = await post(next)
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data).toMatchObject({ ok: true, version: 'paper-11-v2' })
    expect(store.__rpmRubricPublished?.version).toBe('paper-11-v2')
  })

  it('rejects malformed JSON with 400', async () => {
    const response = await post('{ not json')
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('INVALID_JSON')
  })

  it('rejects a rubric that fails validation with 422 and issue paths', async () => {
    const next = clone()
    next.version = 'paper-11-v2'
    next.parameters[0].evidenceNeeds.push({
      indicatorKey: 'not_a_real_indicator',
      required: false,
      rationale: 'x',
    })

    const response = await post(next)
    expect(response.status).toBe(422)
    const data = await response.json()
    expect(data.error).toBe('INVALID_RUBRIC')
    expect(data.issues.some((i: { message: string }) => i.message.includes('not_a_real_indicator'))).toBe(true)
  })

  it('rejects an unchanged version so history stays addressable', async () => {
    const next = clone() // version still 'paper-11-v1', same as the default active rubric

    const response = await post(next)
    expect(response.status).toBe(422)
    const data = await response.json()
    expect(data.error).toBe('VERSION_UNCHANGED')
    expect(data.issues[0].path).toBe('version')
  })

  it('rejects removing or renaming a parameter id', async () => {
    const next = clone()
    next.version = 'paper-11-v2'
    const removed = next.parameters[0].id
    next.parameters.splice(0, 1) // drop a parameter an existing run may reference

    const response = await post(next)
    expect(response.status).toBe(422)
    const data = await response.json()
    expect(data.error).toBe('PARAMETER_ID_REMOVED')
    expect(data.issues.some((i: { message: string }) => i.message.includes(removed))).toBe(true)
    expect(store.__rpmRubricPublished).toBeNull()
  })
})
