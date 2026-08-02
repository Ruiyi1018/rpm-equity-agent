import type {
  DataQuality,
  DataQualityFlag,
  Observation,
} from '@/lib/domain/evidence'
import { isMissing, isNumeric } from '@/lib/domain/evidence'
import type { GeoScope } from '@/lib/domain/run'
import type { IndicatorDef } from '@/lib/evidence/catalogue'

/**
 * Data quality assessment — computed in code, never inferred by the model.
 *
 * The source paper's own limitation is that a categorical yes/no/unknown coding
 * could not capture data quality. Here staleness, proxy substitution and
 * geographic mismatch are all derived deterministically, because a model cannot
 * be relied upon to notice that a literacy figure is 26 years old, and a report
 * that quietly uses such a figure is worse than one that says it cannot tell.
 */

/** Age in whole years between a reference year and the assessment date. */
export function observationAgeYears(year: number | null, asOf: Date = new Date()): number | null {
  if (year === null) return null
  return Math.max(0, asOf.getUTCFullYear() - year)
}

/**
 * A subnational target described only by national data is the single most
 * common way a report like this misleads, so it is flagged explicitly rather
 * than left for the reader to infer.
 */
function isGeographicMismatch(observation: Observation, geoScope: GeoScope): boolean {
  if (geoScope === 'national') return false
  if (isMissing(observation)) return false
  return observation.provenance.geoLevel === 'national'
}

/** Confidence interval wider than half the estimate is not decision-grade. */
function isImprecise(observation: Observation): boolean {
  if (!isNumeric(observation)) return false
  const { value, low, high } = observation
  if (low === null || high === null) return false
  if (value === 0) return high - low > 0
  return (high - low) / Math.abs(value) > 0.5
}

export function assessQuality(
  observation: Observation,
  indicator: IndicatorDef,
  geoScope: GeoScope,
  asOf: Date = new Date(),
): DataQuality {
  const flags: DataQualityFlag[] = []
  const notes: string[] = []

  const year = isMissing(observation) ? null : observation.provenance.year
  const ageYears = observationAgeYears(year, asOf)

  if (ageYears !== null && ageYears > indicator.staleAfterYears) {
    flags.push('stale')
    notes.push(
      `The most recent available figure is from ${year} (${ageYears} years old); ` +
        `conditions may have changed materially since.`,
    )
  }

  if (indicator.proxyFor) {
    flags.push('proxy')
    notes.push(
      `Used as a proxy for ${indicator.proxyFor}, which is not directly measured ` +
        `by any openly available source.`,
    )
  }

  if (isGeographicMismatch(observation, geoScope)) {
    flags.push('national_proxy_for_subnational')
    notes.push(
      'This is a national average applied to a sub-national target area; ' +
        'local conditions may differ substantially from it.',
    )
  }

  if (observation.kind === 'categorical' && observation.isNonResponse) {
    flags.push('non_response')
    notes.push(
      'The source records no response from this country, which is not the same ' +
        'as an absence of policy — it cannot be read either way.',
    )
  }

  if (isImprecise(observation)) {
    flags.push('imprecise')
    notes.push(
      'The published uncertainty interval is wide relative to the estimate, so ' +
        'the point value should not be treated as precise.',
    )
  }

  return {
    flags,
    ageYears,
    applicabilityNote: notes.join(' '),
  }
}

/**
 * Aggregate view of evidence quality for the Uncertainty section. Every count
 * here becomes a sentence in the report — the section is assembled from
 * computed facts, not from a model's impression of them.
 */
export type QualitySummary = {
  total: number
  usable: number
  missing: number
  stale: number
  proxies: number
  nationalProxies: number
  nonResponses: number
  imprecise: number
  /** Oldest reference year among usable observations. */
  oldestYear: number | null
  /** Indicator keys that a rubric parameter marked required but which are absent. */
  missingRequired: string[]
}

export function summariseQuality(
  entries: Array<{
    indicatorKey: string
    observation: Observation
    quality: DataQuality
    required: boolean
  }>,
): QualitySummary {
  let usable = 0
  let missing = 0
  let stale = 0
  let proxies = 0
  let nationalProxies = 0
  let nonResponses = 0
  let imprecise = 0
  let oldestYear: number | null = null
  const missingRequired: string[] = []

  for (const entry of entries) {
    if (isMissing(entry.observation)) {
      missing += 1
      if (entry.required) missingRequired.push(entry.indicatorKey)
    } else {
      usable += 1
      const year = entry.observation.provenance.year
      if (year !== null && (oldestYear === null || year < oldestYear)) oldestYear = year
    }

    if (entry.quality.flags.includes('stale')) stale += 1
    if (entry.quality.flags.includes('proxy')) proxies += 1
    if (entry.quality.flags.includes('national_proxy_for_subnational')) nationalProxies += 1
    if (entry.quality.flags.includes('non_response')) nonResponses += 1
    if (entry.quality.flags.includes('imprecise')) imprecise += 1
  }

  return {
    total: entries.length,
    usable,
    missing,
    stale,
    proxies,
    nationalProxies,
    nonResponses,
    imprecise,
    oldestYear,
    missingRequired,
  }
}
