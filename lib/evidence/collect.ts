import type { EvidenceBundle, EvidenceRecord } from '@/lib/domain/evidence'
import { EvidenceBundleSchema } from '@/lib/domain/evidence'
import type { GeoScope } from '@/lib/domain/run'
import type { RubricConfig } from '@/lib/domain/rubric'
import { activeParameters } from '@/lib/domain/rubric'
import { getIndicator, type IndicatorDef } from '@/lib/evidence/catalogue'
import { assessQuality, summariseQuality, type QualitySummary } from '@/lib/evidence/quality'
import { fetchDhs } from '@/lib/evidence/sources/dhs'
import { fetchWhoGho } from '@/lib/evidence/sources/who-gho'
import { fetchWorldBank } from '@/lib/evidence/sources/worldbank'

/**
 * Collects all external evidence for a run.
 *
 * No model is involved. Everything here is a deterministic fetch from an
 * official API, so the numbers in the final report cannot have been invented —
 * they either came from a source with a year and a URL, or they are recorded as
 * missing.
 */

export type CollectOptions = {
  iso3: string
  geoScope: GeoScope
  /** Restricts the fetch to these indicator keys. Defaults to the rubric's needs. */
  indicatorKeys?: string[]
  asOf?: Date
}

export type CollectResult = {
  bundle: EvidenceBundle
  summary: QualitySummary
}

/** Indicator keys the rubric needs, with whether any parameter marks one required. */
export function indicatorNeeds(rubric: RubricConfig): Map<string, boolean> {
  const needs = new Map<string, boolean>()
  for (const parameter of activeParameters(rubric)) {
    for (const need of parameter.evidenceNeeds) {
      needs.set(need.indicatorKey, (needs.get(need.indicatorKey) ?? false) || need.required)
    }
  }
  return needs
}

export async function collectEvidence(
  rubric: RubricConfig,
  options: CollectOptions,
): Promise<CollectResult> {
  const { iso3, geoScope, asOf = new Date() } = options

  const needs = indicatorNeeds(rubric)
  const keys = options.indicatorKeys ?? [...needs.keys()]

  const indicators = keys
    .map((key) => getIndicator(key))
    .filter((d): d is IndicatorDef => d !== undefined)

  const bySource = {
    world_bank: indicators.filter((i) => i.source === 'world_bank'),
    who_gho: indicators.filter((i) => i.source === 'who_gho'),
    dhs: indicators.filter((i) => i.source === 'dhs'),
  }

  /**
   * The three sources are independent, so fetch them concurrently. Each returns
   * `missing` observations rather than throwing, so one source being down
   * degrades the report instead of failing the run.
   */
  const [worldBank, whoGho, dhs] = await Promise.all([
    fetchWorldBank(iso3, bySource.world_bank),
    fetchWhoGho(iso3, bySource.who_gho),
    fetchDhs(iso3, bySource.dhs),
  ])

  const observations = new Map([...worldBank, ...whoGho, ...dhs.observations])

  const records: EvidenceRecord[] = []
  const qualityEntries: Array<{
    indicatorKey: string
    observation: (typeof records)[number]['observation']
    quality: (typeof records)[number]['quality']
    required: boolean
  }> = []

  for (const indicator of indicators) {
    const observation = observations.get(indicator.key)
    if (!observation) continue

    const quality = assessQuality(observation, indicator, geoScope, asOf)
    records.push({
      id: `${indicator.source}:${indicator.code}`,
      indicatorKey: indicator.key,
      observation,
      quality,
    })
    qualityEntries.push({
      indicatorKey: indicator.key,
      observation,
      quality,
      required: needs.get(indicator.key) ?? false,
    })
  }

  const countryName = resolveCountryName(records, iso3)

  const bundle = EvidenceBundleSchema.parse({
    iso3,
    countryName,
    records,
    spreads: dhs.spreads,
    subnationalUnavailable: dhs.spreads.length === 0,
    subnationalUnavailableReason: dhs.unavailableReason,
  })

  return { bundle, summary: summariseQuality(qualityEntries) }
}

/**
 * Prefers a real country name from any successful fetch, since a `missing`
 * observation only carries the ISO3 code as a placeholder.
 */
function resolveCountryName(records: EvidenceRecord[], iso3: string): string {
  for (const record of records) {
    const name = record.observation.provenance.countryName
    if (name && name !== iso3) return name
  }
  return iso3
}
