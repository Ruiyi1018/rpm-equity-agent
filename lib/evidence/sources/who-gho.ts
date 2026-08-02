import type { Observation } from '@/lib/domain/evidence'
import type { IndicatorDef } from '@/lib/evidence/catalogue'
import { fetchJson, mapWithConcurrency, nowIso, SourceFetchError } from '@/lib/evidence/http'

/**
 * WHO Global Health Observatory (OData v4).
 *
 * Verified behaviours this module is built around:
 *
 * 1. Some series are CATEGORICAL. The `GOE_*` eHealth-policy indicators return
 *    a descriptive string in `Value` with `NumericValue: null` — e.g. Kenya's
 *    telehealth-policy answer is "No but telehealth is referred to in the
 *    overall national eHealth policy or strategy". Coercing that to a number
 *    would drop the entire policy-environment section.
 * 2. Rows are NOT ordered by year. Kenya's HWF_0001 returns 2020 before 2024,
 *    so the latest value must be selected explicitly.
 * 3. The sex dimension code is `SEX_BTSX`, not `BTSX`. A wrong code returns an
 *    empty array rather than an error, which reads as "no data for this
 *    country". Indicators that carry no sex dimension have `Dim1: null`, so the
 *    filter is applied in-process rather than in the query.
 * 4. One indicator per request — OData has no multi-entity-set query here.
 */

const BASE = 'https://ghoapi.azureedge.net/api'

/** Concurrency cap, to stay polite to a free public endpoint. */
const CONCURRENCY = 4

type GhoRow = {
  Id: number
  IndicatorCode: string
  SpatialDimType: string | null
  SpatialDim: string | null
  ParentLocation: string | null
  TimeDimType: string | null
  TimeDim: number | null
  Dim1Type: string | null
  Dim1: string | null
  Value: string | null
  NumericValue: number | null
  Low: number | null
  High: number | null
  Comments: string | null
}

type GhoResponse = { value: GhoRow[] }

function isGhoResponse(body: unknown): body is GhoResponse {
  if (typeof body !== 'object' || body === null) return false
  if (!('value' in body)) return false
  const value = (body as { value: unknown }).value
  if (!Array.isArray(value)) return false
  return value.every(
    (r) => typeof r === 'object' && r !== null && 'IndicatorCode' in r && 'Value' in r,
  )
}

function buildUrl(code: string, iso3: string): string {
  /** OData $filter needs single quotes around the literal, URL-encoded. */
  const filter = encodeURIComponent(`SpatialDim eq '${iso3}'`)
  return `${BASE}/${code}?$filter=${filter}`
}

function sourceUrlFor(code: string): string {
  return `https://www.who.int/data/gho/data/indicators/indicator-details/GHO/${code}`
}

/**
 * WHO records non-answers as data. These strings mean "the country did not
 * answer", which is different from "we have no record" and must not be
 * presented as a finding about the country's policy.
 */
const NON_RESPONSE_VALUES = new Set([
  'no response',
  'not applicable',
  'not known',
  'unknown',
  'no data',
])

function isNonResponse(value: string): boolean {
  return NON_RESPONSE_VALUES.has(value.trim().toLowerCase())
}

/**
 * Picks the most recent usable row.
 *
 * `wantNumeric` decides which rows count: for a numeric indicator a row with
 * `NumericValue: null` is unusable, whereas for a categorical one that is
 * exactly what is expected.
 */
function pickLatest(
  rows: GhoRow[],
  indicator: IndicatorDef,
): GhoRow | undefined {
  const wantNumeric = !indicator.categorical

  const candidates = rows.filter((r) => {
    /**
     * Apply the sex filter only when the series actually has that dimension.
     * Numeric series like UHC_INDEX_REPORTED carry Dim1: null, so filtering on
     * SEX_BTSX unconditionally would discard everything.
     */
    if (indicator.ghoSexDim && r.Dim1 !== null && r.Dim1 !== indicator.ghoSexDim) {
      return false
    }
    return wantNumeric ? r.NumericValue !== null : r.Value !== null
  })

  return candidates.sort((a, b) => (b.TimeDim ?? 0) - (a.TimeDim ?? 0))[0]
}

async function fetchOne(
  iso3: string,
  indicator: IndicatorDef,
  fetchedAt: string,
): Promise<Observation> {
  const url = buildUrl(indicator.code, iso3)

  const missing = (
    reason: 'no_data_for_country' | 'all_years_null' | 'fetch_failed',
    detail: string,
  ): Observation => ({
    kind: 'missing',
    reason,
    detail,
    provenance: {
      source: 'who_gho',
      indicatorCode: indicator.code,
      indicatorName: indicator.label.en,
      iso3,
      countryName: iso3,
      geoLevel: 'national',
      areaName: null,
      year: null,
      surveyId: null,
      sourceUrl: sourceUrlFor(indicator.code),
      fetchedAt,
    },
  })

  let rows: GhoRow[]
  try {
    const body = await fetchJson(url, isGhoResponse, { label: `WHO GHO ${indicator.code}` })
    rows = body.value
  } catch (error) {
    return missing(
      'fetch_failed',
      error instanceof SourceFetchError ? error.message : 'WHO GHO request failed',
    )
  }

  if (rows.length === 0) {
    return missing(
      'no_data_for_country',
      `WHO GHO has no ${indicator.code} rows for ${iso3}.`,
    )
  }

  const latest = pickLatest(rows, indicator)
  if (!latest) {
    return missing(
      'all_years_null',
      `WHO GHO returned ${rows.length} ${indicator.code} rows for ${iso3}, none usable` +
        (indicator.ghoSexDim ? ` for dimension ${indicator.ghoSexDim}.` : '.'),
    )
  }

  const provenance = {
    source: 'who_gho' as const,
    indicatorCode: indicator.code,
    indicatorName: indicator.label.en,
    iso3,
    countryName: latest.SpatialDim ?? iso3,
    geoLevel: 'national' as const,
    areaName: null,
    year: latest.TimeDim,
    surveyId: null,
    sourceUrl: sourceUrlFor(indicator.code),
    fetchedAt,
  }

  if (indicator.categorical) {
    const value = (latest.Value ?? '').trim()
    if (value === '') {
      return missing('all_years_null', `WHO GHO ${indicator.code} value was empty for ${iso3}.`)
    }
    return {
      kind: 'categorical',
      value,
      isNonResponse: isNonResponse(value),
      provenance,
    }
  }

  return {
    kind: 'numeric',
    value: latest.NumericValue as number,
    unit: indicator.unit,
    /** WHO publishes uncertainty bounds for modelled estimates. */
    low: latest.Low,
    high: latest.High,
    provenance,
  }
}

export async function fetchWhoGho(
  iso3: string,
  indicators: IndicatorDef[],
): Promise<Map<string, Observation>> {
  const fetchedAt = nowIso()
  const observations = await mapWithConcurrency(indicators, CONCURRENCY, (indicator) =>
    fetchOne(iso3, indicator, fetchedAt),
  )

  const result = new Map<string, Observation>()
  indicators.forEach((indicator, i) => result.set(indicator.key, observations[i]))
  return result
}

export const _internal = { isGhoResponse, buildUrl, sourceUrlFor, pickLatest, isNonResponse }
