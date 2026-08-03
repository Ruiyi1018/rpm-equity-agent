import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import type { RubricConfig } from '@/lib/domain/rubric'

/**
 * Store for the published rubric.
 *
 * The default rubric (the paper's 11 parameters) is the baseline; an admin can
 * publish a new version through /admin/rubric. Versions are kept so a historical
 * run — which records the version it used in Run.rubricVersion — stays
 * reproducible. Supabase-backed when configured, in-memory otherwise (in which
 * case a published rubric is lost on restart, like runs).
 */

export type RubricRepository = {
  /** The active published rubric, or null if none has been published. */
  getPublished(): Promise<RubricConfig | null>
  /** Publishes a rubric as the new active version. */
  publish(config: RubricConfig): Promise<void>
}

const memoryStore = globalThis as unknown as { __rpmRubricPublished?: RubricConfig | null }

const memoryRubricRepository: RubricRepository = {
  async getPublished() {
    return memoryStore.__rpmRubricPublished ?? null
  },
  async publish(config) {
    memoryStore.__rpmRubricPublished = config
  },
}

function createSupabaseRubricRepository(url: string, serviceRoleKey: string): RubricRepository {
  const db: SupabaseClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  })
  return {
    async getPublished() {
      const { data, error } = await db
        .from('rubric_versions')
        .select('config')
        .eq('is_active', true)
        .maybeSingle()
      if (error) throw new Error(`supabase getPublished: ${error.message}`)
      return (data?.config as RubricConfig) ?? null
    },
    async publish(config) {
      const { error: clearError } = await db
        .from('rubric_versions')
        .update({ is_active: false })
        .eq('is_active', true)
      if (clearError) throw new Error(`supabase deactivate rubric: ${clearError.message}`)

      const { error } = await db.from('rubric_versions').insert({
        version: config.version,
        config,
        published_at: new Date().toISOString(),
        is_active: true,
      })
      if (error) throw new Error(`supabase publish rubric: ${error.message}`)
    },
  }
}

let cached: RubricRepository | null = null

export function getRubricRepository(): RubricRepository {
  if (cached) return cached
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  cached = url && key ? createSupabaseRubricRepository(url, key) : memoryRubricRepository
  return cached
}

/** The rubric an assessment should run against: published if any, else default. */
export async function getActiveRubric(): Promise<RubricConfig> {
  return (await getRubricRepository().getPublished()) ?? DEFAULT_RUBRIC
}
