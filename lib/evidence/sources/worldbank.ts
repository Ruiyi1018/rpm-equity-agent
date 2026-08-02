import type { Observation } from '@/lib/domain/evidence'
import type { IndicatorDef } from '@/lib/evidence/catalogue'
import { fetchJson, nowIso, SourceFetchError } from '@/lib/evidence/http'

/**
 * World Bank World Development Indicators.
 *
 * Two behaviours drive this module's shape:
 *
 * 1. Several indicators can be requested in ONE call by joining codes with
 *    semicolons, so a whole bundle costs a single round trip.
 * 2. The most recent year is frequently `null`. Kenya's internet-use series
 *    returns 2025 = null with the real latest value at 2024. Requesting `mrv=1`
 *    would therefore silently yield "no data" for a country that has data. We
 *    request a window and reduce to the most recent non-null value, carrying its
 *    year through as provenance.
 */

const BASE = 'https://api.worldbank.org/v2'

/** Years of history to request. Wide enough to survive sparse series like literacy. */
const MRV = 12

type WorldBankRow = {
  indicator: { id: string; value: string }
  country: { id: string; value: string }
  countryiso3code: string
  date: string
  value: number | null
  unit?: string
  obs_status?: string
  decimal?: number
}

type WorldBankPage = {
  page: number
  pages: number
  per_page: number
  total: number
}

type WorldBankResponse = [WorldBankPage, WorldBankRow[]]

/**
 * The API signals errors with HTTP 200 and a body of
 * `[{"message":[{"id":"120","key":"Invalid value", ...}]}]`. Detecting this
 * shape explicitly turns an otherwise silent "no data" into a loud failure.
 */
function worldBankErrorMessage(body: unknown): string | null {
  if (!Array.isArray(body) || body.length === 0) return null
  const first: unknown = body[0]
  if (typeof first !== 'object' || first === null || !('message' in first)) return null
  const message = (first as { message: unknown }).message
  if (!Array.isArray(message)) return 'World Bank returned an unspecified error'
  const parts = message
    .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
    .map((m) => [m.key, m.value].filter(Boolean).join(': '))
    .filter(Boolean)
  return parts.length > 0 ? parts.join('; ') : 'World Bank returned an unspecified error'
}

function isWorldBankResponse(body: unknown): body is WorldBankResponse {
  if (worldBankErrorMessage(body) !== null) return false
  if (!Array.isArray(body) || body.length < 2) return false
  const [meta, rows] = body
  if (typeof meta !== 'object' || meta === null) return false
  if (!('total' in meta)) return false
  /** `total: 0` legitimately yields a null second element. */
  if (rows === null) return true
  if (!Array.isArray(rows)) return false
  return rows.every(
    (r) =>
      typeof r === 'object' &&
      r !== null &&
      'indicator' in r &&
      'date' in r &&
      'value' in r,
  )
}

function buildUrl(iso3: string, codes: string[]): string {
  const joined = codes.join(';')
  const params = new URLSearchParams({
    format: 'json',
    mrv: String(MRV),
    per_page: String(Math.max(100, codes.length * MRV * 2)),
  })
  /**
   * Multi-indicator queries REQUIRE an explicit source, otherwise the API
   * returns HTTP 200 with `[{"message":[{"id":"120","key":"Invalid value"}]}]`
   * — a success status carrying an error body. Source 2 is World Development
   * Indicators, which is where every code in the catalogue lives.
   */
  if (codes.length > 1) params.set('source', '2')
  return `${BASE}/country/${iso3}/indicator/${joined}?${params}`
}

/** Human-facing page for an indicator, so a reader can verify the figure. */
function sourceUrlFor(iso3: string, code: string): string {
  return `https://data.worldbank.org/indicator/${code}?locations=${iso3}`
}

/**
 * Fetches every requested indicator in one request.
 *
 * Returns an Observation per indicator — `missing` where the country has no
 * data, or where every year in the window was null. Absence is recorded rather
 * than omitted so the Uncertainty section can enumerate it.
 */
export async function fetchWorldBank(
  iso3: string,
  indicators: IndicatorDef[],
): Promise<Map<string, Observation>> {
  const result = new Map<string, Observation>()
  if (indicators.length === 0) return result

  const codes = indicators.map((i) => i.code)
  const url = buildUrl(iso3, codes)
  const fetchedAt = nowIso()

  let rows: WorldBankRow[]
  try {
    const body = await fetchJson(url, isWorldBankResponse, { label: 'World Bank' })
    rows = body[1] ?? []
  } catch (error) {
    const detail =
      error instanceof SourceFetchError ? error.message : 'World Bank request failed'
    for (const indicator of indicators) {
      result.set(indicator.key, {
        kind: 'missing',
        reason: 'fetch_failed',
        detail,
        provenance: {
          source: 'world_bank',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: iso3,
          geoLevel: 'national',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: sourceUrlFor(iso3, indicator.code),
          fetchedAt,
        },
      })
    }
    return result
  }

  const byCode = new Map<string, WorldBankRow[]>()
  for (const row of rows) {
    const code = row.indicator.id
    const list = byCode.get(code)
    if (list) list.push(row)
    else byCode.set(code, [row])
  }

  for (const indicator of indicators) {
    const indicatorRows = byCode.get(indicator.code) ?? []
    const countryName = indicatorRows[0]?.country.value ?? iso3

    /**
     * Most recent non-null. Sorting rather than trusting the API's order keeps
     * this correct if that order ever changes.
     */
    const usable = indicatorRows
      .filter((r): r is WorldBankRow & { value: number } => r.value !== null)
      .sort((a, b) => Number(b.date) - Number(a.date))

    const latest = usable[0]

    if (!latest) {
      result.set(indicator.key, {
        kind: 'missing',
        reason: indicatorRows.length === 0 ? 'no_data_for_country' : 'all_years_null',
        detail:
          indicatorRows.length === 0
            ? `World Bank returned no rows for ${indicator.code} in ${iso3}.`
            : `World Bank returned ${indicatorRows.length} years for ${indicator.code} in ${iso3}, all null.`,
        provenance: {
          source: 'world_bank',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName,
          geoLevel: 'national',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: sourceUrlFor(iso3, indicator.code),
          fetchedAt,
        },
      })
      continue
    }

    result.set(indicator.key, {
      kind: 'numeric',
      value: latest.value,
      unit: indicator.unit,
      /** World Bank publishes point estimates without intervals. */
      low: null,
      high: null,
      provenance: {
        source: 'world_bank',
        indicatorCode: indicator.code,
        indicatorName: latest.indicator.value || indicator.label.en,
        iso3,
        countryName,
        geoLevel: 'national',
        areaName: null,
        year: Number(latest.date),
        surveyId: null,
        sourceUrl: sourceUrlFor(iso3, indicator.code),
        fetchedAt,
      },
    })
  }

  return result
}

/** Exported for fixture-based tests without network access. */
export const _internal = {
  isWorldBankResponse,
  worldBankErrorMessage,
  buildUrl,
  sourceUrlFor,
  MRV,
}
