import { z } from 'zod'

/**
 * External evidence: what we fetched, from where, for when, and how much it can
 * be trusted.
 *
 * Design rule: the LLM may only ever CITE an Observation. It must never produce
 * a number itself. Every figure in the final report traces back to a record
 * here, with a year and a URL. See lib/llm/numeric-guard.ts for enforcement.
 */

export const SOURCES = ['world_bank', 'who_gho', 'dhs', 'un_sdg'] as const
export const SourceSchema = z.enum(SOURCES)
export type Source = z.infer<typeof SourceSchema>

export const SOURCE_LABELS: Record<Source, string> = {
  world_bank: 'World Bank World Development Indicators',
  who_gho: 'WHO Global Health Observatory',
  dhs: 'The DHS Program',
  un_sdg: 'UN Statistics Division SDG Database',
}

/**
 * Geographic level of the value. `national` used as a stand-in for a
 * subnational target is the single most common way this kind of report
 * misleads, so the level travels with every value and is surfaced in the
 * report rather than being flattened away.
 */
export const GEO_LEVELS = ['national', 'subnational', 'regional', 'global'] as const
export const GeoLevelSchema = z.enum(GEO_LEVELS)
export type GeoLevel = z.infer<typeof GeoLevelSchema>

export const ProvenanceSchema = z.object({
  source: SourceSchema,
  /** Upstream indicator code, e.g. IT.NET.USER.ZS, BP_04, HC_HEFF_H_MPH. */
  indicatorCode: z.string().min(1),
  indicatorName: z.string().min(1),
  iso3: z.string().length(3),
  countryName: z.string().min(1),
  geoLevel: GeoLevelSchema,
  /** Subnational area name, e.g. "Coast". Null at national level. */
  areaName: z.string().nullable(),
  /** Reference year of the observation, NOT the fetch date. */
  year: z.number().int().nullable(),
  /** DHS survey id, e.g. KE2022DHS. Pins a subnational comparison. */
  surveyId: z.string().nullable(),
  /** Deep link a reader can click to check the number themselves. */
  sourceUrl: z.string().url(),
  fetchedAt: z.string().datetime(),
})
export type Provenance = z.infer<typeof ProvenanceSchema>

const NumericObservationSchema = z.object({
  kind: z.literal('numeric'),
  value: z.number(),
  unit: z.string().min(1),
  /** Confidence bounds where the source publishes them (WHO GHO, DHS). */
  low: z.number().nullable(),
  high: z.number().nullable(),
  provenance: ProvenanceSchema,
})

/**
 * Categorical values. Required because the WHO `GOE_*` eHealth-policy series
 * returns strings ("Yes", "No response") with NumericValue: null. Modelling
 * these as numbers would silently drop the entire policy-environment section.
 */
const CategoricalObservationSchema = z.object({
  kind: z.literal('categorical'),
  value: z.string().min(1),
  /** True when the source explicitly declined, e.g. "No response". */
  isNonResponse: z.boolean(),
  provenance: ProvenanceSchema,
})

/**
 * Absence is data. A missing observation is recorded explicitly so the
 * Uncertainty section can enumerate what could not be established, instead of
 * that fact vanishing between a fetch and a prompt.
 */
export const MISSING_REASONS = [
  /** Source has no data for this country at all. */
  'no_data_for_country',
  /** Source structurally excludes this country, e.g. DHS and high-income states. */
  'coverage_excluded',
  /** Indicator exists but every returned year was null. */
  'all_years_null',
  'fetch_failed',
] as const
export const MissingReasonSchema = z.enum(MISSING_REASONS)
export type MissingReason = z.infer<typeof MissingReasonSchema>

const MissingObservationSchema = z.object({
  kind: z.literal('missing'),
  reason: MissingReasonSchema,
  detail: z.string(),
  /** Partial: there is no value, year, or CI to report. */
  provenance: ProvenanceSchema.omit({ year: true, areaName: true, surveyId: true }).extend({
    year: z.null(),
    areaName: z.null(),
    surveyId: z.null(),
  }),
})

export const ObservationSchema = z.discriminatedUnion('kind', [
  NumericObservationSchema,
  CategoricalObservationSchema,
  MissingObservationSchema,
])
export type Observation = z.infer<typeof ObservationSchema>
export type NumericObservation = z.infer<typeof NumericObservationSchema>
export type CategoricalObservation = z.infer<typeof CategoricalObservationSchema>
export type MissingObservation = z.infer<typeof MissingObservationSchema>

export function isNumeric(o: Observation): o is NumericObservation {
  return o.kind === 'numeric'
}
export function isMissing(o: Observation): o is MissingObservation {
  return o.kind === 'missing'
}

/**
 * Assessed fitness of an observation for the question being asked. Computed in
 * code — never inferred by the model, which cannot be relied on to notice that
 * a literacy figure is 26 years old.
 */
export const DataQualityFlagSchema = z.enum([
  /** Reference year is far enough back to weaken the inference. */
  'stale',
  /** Standing in for the indicator actually wanted. */
  'proxy',
  /** National figure used where the project targets a subnational area. */
  'national_proxy_for_subnational',
  /** Source published a non-response rather than a value. */
  'non_response',
  /** Wide confidence interval relative to the estimate. */
  'imprecise',
])
export type DataQualityFlag = z.infer<typeof DataQualityFlagSchema>

export const DataQualitySchema = z.object({
  flags: z.array(DataQualityFlagSchema),
  /** Years between the observation's reference year and the assessment date. */
  ageYears: z.number().int().nonnegative().nullable(),
  /** Plain-language limitation, rendered verbatim in the evidence table. */
  applicabilityNote: z.string(),
})
export type DataQuality = z.infer<typeof DataQualitySchema>

/** An observation plus its assessed quality — the unit the report consumes. */
export const EvidenceRecordSchema = z.object({
  id: z.string().min(1),
  /** Catalogue key, e.g. `internet_use_pct`. Links back to EvidenceNeed. */
  indicatorKey: z.string().min(1),
  observation: ObservationSchema,
  quality: DataQualitySchema,
})
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>

/**
 * Spread of one indicator across subnational areas from a SINGLE survey.
 *
 * The single-survey constraint is load-bearing: DHS returns results
 * oldest-first across all surveys, so naively collecting areas would compare a
 * 2008 province against a 2022 one and manufacture an inequality that does not
 * exist. `surveyId` is therefore a scalar here, not per-area.
 */
export const SubnationalSpreadSchema = z
  .object({
    indicatorKey: z.string().min(1),
    indicatorName: z.string().min(1),
    unit: z.string().min(1),
    iso3: z.string().length(3),
    surveyId: z.string().min(1),
    surveyYear: z.number().int(),
    areas: z
      .array(
        z.object({
          areaName: z.string().min(1),
          value: z.number(),
          low: z.number().nullable(),
          high: z.number().nullable(),
        }),
      )
      .min(2),
    sourceUrl: z.string().url(),
    fetchedAt: z.string().datetime(),
  })
  .refine(
    (s) => new Set(s.areas.map((a) => a.areaName)).size === s.areas.length,
    { message: 'duplicate area names in subnational spread' },
  )
export type SubnationalSpread = z.infer<typeof SubnationalSpreadSchema>

export type SpreadStats = {
  min: { areaName: string; value: number }
  max: { areaName: string; value: number }
  /** max / min. Undefined when min is 0. */
  ratio: number | null
  median: number
}

export function spreadStats(spread: SubnationalSpread): SpreadStats {
  const sorted = [...spread.areas].sort((a, b) => a.value - b.value)
  const min = sorted[0]
  const max = sorted[sorted.length - 1]
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1].value + sorted[mid].value) / 2 : sorted[mid].value

  return {
    min: { areaName: min.areaName, value: min.value },
    max: { areaName: max.areaName, value: max.value },
    ratio: min.value === 0 ? null : max.value / min.value,
    median,
  }
}

/**
 * The full evidence bundle for one run. This is what gets injected into
 * assessment prompts — the model's entire factual universe.
 */
export const EvidenceBundleSchema = z.object({
  iso3: z.string().length(3),
  countryName: z.string().min(1),
  records: z.array(EvidenceRecordSchema),
  spreads: z.array(SubnationalSpreadSchema),
  /** True when DHS has no survey for this country, so no spread is possible. */
  subnationalUnavailable: z.boolean(),
  subnationalUnavailableReason: z.string().nullable(),
})
export type EvidenceBundle = z.infer<typeof EvidenceBundleSchema>

export function findRecord(bundle: EvidenceBundle, indicatorKey: string): EvidenceRecord | undefined {
  return bundle.records.find((r) => r.indicatorKey === indicatorKey)
}

/** Every figure the model is permitted to cite, for numeric-guard enforcement. */
export function citableValues(bundle: EvidenceBundle): number[] {
  const values: number[] = []
  for (const r of bundle.records) {
    if (isNumeric(r.observation)) {
      values.push(r.observation.value)
      if (r.observation.low !== null) values.push(r.observation.low)
      if (r.observation.high !== null) values.push(r.observation.high)
    }
  }
  for (const s of bundle.spreads) {
    for (const a of s.areas) {
      values.push(a.value)
      if (a.low !== null) values.push(a.low)
      if (a.high !== null) values.push(a.high)
    }
  }
  return values
}
