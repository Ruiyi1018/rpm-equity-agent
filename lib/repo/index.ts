import { createSupabaseRepository } from './supabase-runs'
import { memoryRepository } from './runs'
import type { RunRepository } from './runs'

/**
 * Chooses the run store: Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * are set, otherwise the in-memory store. Everything else — routes, pipeline —
 * depends only on the RunRepository interface, so persistence is a config
 * decision, not a code change.
 *
 * With no Supabase env the site behaves exactly as before: runs live for the
 * server process and the history page says so.
 */

let cached: RunRepository | null = null

export function getRepository(): RunRepository {
  if (cached) return cached

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  cached = url && key ? createSupabaseRepository(url, key) : memoryRepository
  return cached
}
