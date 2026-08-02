import type { Observation, SubnationalSpread } from '@/lib/domain/evidence'
import type { IndicatorDef } from '@/lib/evidence/catalogue'
import { fetchJson, nowIso, SourceFetchError } from '@/lib/evidence/http'

/**
 * The DHS Program — the only openly accessible source of SUBNATIONAL data, and
 * it needs no API key.
 *
 * Coverage is low- and middle-income countries only. High-income countries have
 * no DHS at all (Germany returns `TotalPages: 0`), so for them the subnational
 * analysis is structurally impossible and the report must say so rather than
 * implying it was performed.
 *
 * Three verified behaviours drive this module, each of which would otherwise
 * produce a confidently wrong answer instead of an error:
 *
 * 1. `/data` spans ALL surveys and returns them oldest-first. Kenya's household
 *    mobile-phone rate for Coast is 63.8% in the 2008 survey and 94.1% in 2022.
 *    Comparing areas across surveys would manufacture inequality that does not
 *    exist, so we resolve `/surveys` first and pin ONE surveyId.
 * 2. Results are HIERARCHICAL. Kenya 2022 returns 7 parent regions (Coast,
 *    Nyanza, …) alongside 47 child counties. `LevelRank` distinguishes them:
 *    parents have an empty rank, children have rank >= 1. Mixing the two ranks
 *    a region against its own constituent counties. The `..` label prefix is
 *    NOT a reliable signal — Nairobi is a rank-1 child with no prefix.
 * 3. `SurveyType` matters: 'DHS' and 'MIS' use different region taxonomies, so
 *    a DHS survey is preferred even when an MIS one is more recent.
 */

const BASE = 'https://api.dhsprogram.com/rest/dhs'

/** Subnational comparison needs at least this many areas to be meaningful. */
const MIN_AREAS = 3

type DhsSurvey = {
  SurveyId: string
  SurveyYear: string
  SurveyType: string
  CountryName?: string
  DHS_CountryCode?: string
  SurveyStatus?: string
}

type DhsSurveysResponse = {
  TotalPages: number
  Data: DhsSurvey[]
}

type DhsDataRow = {
  DataId: number
  Indicator: string
  IndicatorId: string
  Value: number
  CountryName: string
  DHS_CountryCode: string
  SurveyId: string
  SurveyYear: number
  CharacteristicCategory: string
  CharacteristicLabel: string
  /** Empty string for parent regions, >= 1 for child areas. */
  LevelRank: number | string
  RegionId?: string
  /** Empty string when the survey does not publish intervals. */
  CILow?: number | string
  CIHigh?: number | string
  DenominatorWeighted?: number
  DenominatorUnweighted?: number
}

type DhsDataResponse = {
  TotalPages: number
  Data: DhsDataRow[]
}

function isSurveysResponse(body: unknown): body is DhsSurveysResponse {
  if (typeof body !== 'object' || body === null) return false
  if (!('Data' in body) || !('TotalPages' in body)) return false
  const data = (body as { Data: unknown }).Data
  if (!Array.isArray(data)) return false
  return data.every(
    (r) => typeof r === 'object' && r !== null && 'SurveyId' in r && 'SurveyType' in r,
  )
}

function isDataResponse(body: unknown): body is DhsDataResponse {
  if (typeof body !== 'object' || body === null) return false
  if (!('Data' in body) || !('TotalPages' in body)) return false
  const data = (body as { Data: unknown }).Data
  if (!Array.isArray(data)) return false
  return data.every(
    (r) =>
      typeof r === 'object' &&
      r !== null &&
      'IndicatorId' in r &&
      'Value' in r &&
      'CharacteristicLabel' in r,
  )
}

/**
 * ISO3 to the two-letter DHS country code, or null when DHS does not cover the
 * country. Returning null rather than guessing matters: a truncated ISO3 would
 * silently query the wrong country for Botswana, El Salvador and others.
 */
function dhsCountryCode(iso3: string): string | null {
  return ISO3_TO_DHS[iso3.toUpperCase()] ?? null
}

/**
 * ISO3 to the two-letter DHS country code.
 *
 * DHS uses its own scheme which frequently diverges from ISO 3166-1 alpha-2:
 * Botswana is BT, Equatorial Guinea EK, El Salvador ES, Kazakhstan KK, Burundi
 * BU. Deriving the code by truncating the ISO3 would therefore be wrong for a
 * dozen countries, so this table is transcribed from the live
 * `/rest/dhs/countries` endpoint (91 countries with an ISO3 code).
 *
 * Kept explicit rather than fetched at runtime so that a country outside DHS
 * coverage is reported as `coverage_excluded` — a real finding about data
 * availability — instead of surfacing as a failed lookup.
 */
const ISO3_TO_DHS: Record<string, string> = {
  AFG: 'AF', AGO: 'AO', ALB: 'AL', ARM: 'AM', AZE: 'AZ', BDI: 'BU',
  BEN: 'BJ', BFA: 'BF', BGD: 'BD', BOL: 'BO', BRA: 'BR', BWA: 'BT',
  CAF: 'CF', CIV: 'CI', CMR: 'CM', COD: 'CD', COG: 'CG', COL: 'CO',
  COM: 'KM', CPV: 'CV', DOM: 'DR', ECU: 'EC', EGY: 'EG', ERI: 'ER',
  ETH: 'ET', GAB: 'GA', GHA: 'GH', GIN: 'GN', GMB: 'GM', GNQ: 'EK',
  GTM: 'GU', GUY: 'GY', HND: 'HN', HTI: 'HT', IDN: 'ID', IND: 'IA',
  JOR: 'JO', KAZ: 'KK', KEN: 'KE', KGZ: 'KY', KHM: 'KH', LAO: 'LA',
  LBR: 'LB', LKA: 'LK', LSO: 'LS', MAR: 'MA', MDA: 'MB', MDG: 'MD',
  MDV: 'MV', MEX: 'MX', MLI: 'ML', MMR: 'MM', MOZ: 'MZ', MRT: 'MR',
  MWI: 'MW', NAM: 'NM', NER: 'NI', NGA: 'NG', NIC: 'NC', NPL: 'NP',
  PAK: 'PK', PER: 'PE', PHL: 'PH', PNG: 'PG', PRY: 'PY', RWA: 'RW',
  SDN: 'SD', SEN: 'SN', SLE: 'SL', SLV: 'ES', STP: 'ST', SWZ: 'SZ',
  TCD: 'TD', TGO: 'TG', THA: 'TH', TJK: 'TJ', TKM: 'TM', TLS: 'TL',
  TTO: 'TT', TUN: 'TN', TUR: 'TR', TZA: 'TZ', UGA: 'UG', UKR: 'UA',
  UZB: 'UZ', VNM: 'VN', WSM: 'WS', YEM: 'YE', ZAF: 'ZA', ZMB: 'ZM',
  ZWE: 'ZW',
}

export function hasDhsCoverage(iso3: string): boolean {
  return iso3.toUpperCase() in ISO3_TO_DHS
}

function sourceUrlFor(indicatorCode: string, surveyId: string): string {
  return `https://api.dhsprogram.com/rest/dhs/data?surveyIds=${surveyId}&indicatorIds=${indicatorCode}&breakdown=subnational&f=json`
}

export type SurveyChoice = {
  surveyId: string
  surveyYear: number
  surveyType: string
  countryName: string
}

/**
 * Picks the survey to pin all subnational lookups to: the most recent standard
 * DHS, falling back to the most recent survey of any type only if no DHS exists.
 */
export async function resolveSurvey(iso3: string): Promise<SurveyChoice | null> {
  const code = dhsCountryCode(iso3)
  if (!code) return null
  const url = `${BASE}/surveys?countryIds=${code}&f=json`

  const body = await fetchJson(url, isSurveysResponse, { label: 'DHS surveys' })
  const completed = body.Data.filter(
    (s) => !s.SurveyStatus || s.SurveyStatus === 'Completed',
  )
  if (completed.length === 0) return null

  const byYearDesc = [...completed].sort(
    (a, b) => Number(b.SurveyYear) - Number(a.SurveyYear),
  )
  /** Prefer a standard DHS: MIS surveys use a different region taxonomy. */
  const preferred = byYearDesc.find((s) => s.SurveyType === 'DHS') ?? byYearDesc[0]

  return {
    surveyId: preferred.SurveyId,
    surveyYear: Number(preferred.SurveyYear),
    surveyType: preferred.SurveyType,
    countryName: preferred.CountryName ?? iso3,
  }
}

/** True for a child area row; false for a parent region. */
function isChildArea(row: DhsDataRow): boolean {
  const rank = typeof row.LevelRank === 'number' ? row.LevelRank : Number(row.LevelRank)
  return Number.isFinite(rank) && rank >= 1
}

/** Strips the `..` indent DHS uses to denote nesting in labels. */
function cleanLabel(label: string): string {
  return label.replace(/^\.+/, '').trim()
}

function toNullableNumber(value: number | string | undefined): number | null {
  if (value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

export type DhsFetchResult = {
  /** National-level roll-up per indicator key, for the evidence table. */
  observations: Map<string, Observation>
  /** Subnational spreads, one per indicator that yielded enough areas. */
  spreads: SubnationalSpread[]
  /** Null when the country has DHS coverage. */
  unavailableReason: string | null
}

/**
 * Fetches subnational data for the given indicators, all pinned to a single
 * survey.
 */
export async function fetchDhs(
  iso3: string,
  indicators: IndicatorDef[],
): Promise<DhsFetchResult> {
  const fetchedAt = nowIso()
  const observations = new Map<string, Observation>()
  const spreads: SubnationalSpread[] = []

  const excluded = (reason: string, detail: string): DhsFetchResult => {
    for (const indicator of indicators) {
      observations.set(indicator.key, {
        kind: 'missing',
        reason: 'coverage_excluded',
        detail,
        provenance: {
          source: 'dhs',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: iso3,
          geoLevel: 'subnational',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: `https://dhsprogram.com/data/available-datasets.cfm`,
          fetchedAt,
        },
      })
    }
    return { observations, spreads, unavailableReason: reason }
  }

  if (indicators.length === 0) {
    return { observations, spreads, unavailableReason: null }
  }

  if (!hasDhsCoverage(iso3)) {
    return excluded(
      `The DHS Program does not run surveys in ${iso3}, so no subnational data is available.`,
      `${iso3} is outside DHS coverage (DHS surveys low- and middle-income countries).`,
    )
  }

  let survey: SurveyChoice | null
  try {
    survey = await resolveSurvey(iso3)
  } catch (error) {
    const detail =
      error instanceof SourceFetchError ? error.message : 'DHS survey lookup failed'
    for (const indicator of indicators) {
      observations.set(indicator.key, {
        kind: 'missing',
        reason: 'fetch_failed',
        detail,
        provenance: {
          source: 'dhs',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: iso3,
          geoLevel: 'subnational',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: `https://dhsprogram.com/data/available-datasets.cfm`,
          fetchedAt,
        },
      })
    }
    return { observations, spreads, unavailableReason: detail }
  }

  if (!survey) {
    return excluded(
      `No completed DHS survey is available for ${iso3}.`,
      `DHS lists no completed survey for ${iso3}.`,
    )
  }

  /** One request for all indicators, pinned to the chosen survey. */
  const codes = indicators.map((i) => i.code).join(',')
  const url =
    `${BASE}/data?surveyIds=${survey.surveyId}&indicatorIds=${codes}` +
    `&breakdown=subnational&f=json&perpage=1000`

  let rows: DhsDataRow[]
  try {
    const body = await fetchJson(url, isDataResponse, { label: 'DHS data' })
    rows = body.Data
  } catch (error) {
    const detail = error instanceof SourceFetchError ? error.message : 'DHS data request failed'
    for (const indicator of indicators) {
      observations.set(indicator.key, {
        kind: 'missing',
        reason: 'fetch_failed',
        detail,
        provenance: {
          source: 'dhs',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: survey.countryName,
          geoLevel: 'subnational',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: sourceUrlFor(indicator.code, survey.surveyId),
          fetchedAt,
        },
      })
    }
    return { observations, spreads, unavailableReason: detail }
  }

  for (const indicator of indicators) {
    const indicatorRows = rows.filter((r) => r.IndicatorId === indicator.code)

    if (indicatorRows.length === 0) {
      observations.set(indicator.key, {
        kind: 'missing',
        reason: 'no_data_for_country',
        detail: `${survey.surveyId} does not report ${indicator.code}.`,
        provenance: {
          source: 'dhs',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: survey.countryName,
          geoLevel: 'subnational',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: sourceUrlFor(indicator.code, survey.surveyId),
          fetchedAt,
        },
      })
      continue
    }

    /**
     * Use the finest granularity available, never both levels at once. Child
     * areas are preferred; if the survey publishes only parent regions, those
     * are used instead.
     */
    const children = indicatorRows.filter(isChildArea)
    const parents = indicatorRows.filter((r) => !isChildArea(r))
    const chosen = children.length >= MIN_AREAS ? children : parents

    const areas = chosen.map((r) => ({
      areaName: cleanLabel(r.CharacteristicLabel),
      value: r.Value,
      low: toNullableNumber(r.CILow),
      high: toNullableNumber(r.CIHigh),
    }))

    /** Deduplicate defensively — the spread schema rejects repeated names. */
    const seen = new Set<string>()
    const uniqueAreas = areas.filter((a) => {
      if (seen.has(a.areaName)) return false
      seen.add(a.areaName)
      return true
    })

    if (uniqueAreas.length >= MIN_AREAS) {
      spreads.push({
        indicatorKey: indicator.key,
        indicatorName: indicatorRows[0].Indicator,
        unit: indicator.unit,
        iso3,
        surveyId: survey.surveyId,
        surveyYear: survey.surveyYear,
        areas: uniqueAreas,
        sourceUrl: sourceUrlFor(indicator.code, survey.surveyId),
        fetchedAt,
      })
    }

    /**
     * Headline figure: the median across areas, not a mean. A mean would be
     * biased by unequal area populations, which DHS does not weight for here.
     */
    const sortedValues = uniqueAreas.map((a) => a.value).sort((a, b) => a - b)
    const mid = Math.floor(sortedValues.length / 2)
    const median =
      sortedValues.length === 0
        ? null
        : sortedValues.length % 2 === 0
          ? (sortedValues[mid - 1] + sortedValues[mid]) / 2
          : sortedValues[mid]

    if (median === null) {
      observations.set(indicator.key, {
        kind: 'missing',
        reason: 'all_years_null',
        detail: `${survey.surveyId} returned no usable areas for ${indicator.code}.`,
        provenance: {
          source: 'dhs',
          indicatorCode: indicator.code,
          indicatorName: indicator.label.en,
          iso3,
          countryName: survey.countryName,
          geoLevel: 'subnational',
          areaName: null,
          year: null,
          surveyId: null,
          sourceUrl: sourceUrlFor(indicator.code, survey.surveyId),
          fetchedAt,
        },
      })
      continue
    }

    observations.set(indicator.key, {
      kind: 'numeric',
      value: median,
      unit: indicator.unit,
      low: Math.min(...uniqueAreas.map((a) => a.value)),
      high: Math.max(...uniqueAreas.map((a) => a.value)),
      provenance: {
        source: 'dhs',
        indicatorCode: indicator.code,
        indicatorName: indicatorRows[0].Indicator,
        iso3,
        countryName: survey.countryName,
        geoLevel: 'subnational',
        /** Median across areas, so no single area name applies. */
        areaName: null,
        year: survey.surveyYear,
        surveyId: survey.surveyId,
        sourceUrl: sourceUrlFor(indicator.code, survey.surveyId),
        fetchedAt,
      },
    })
  }

  return { observations, spreads, unavailableReason: null }
}

export const _internal = {
  isSurveysResponse,
  isDataResponse,
  isChildArea,
  cleanLabel,
  dhsCountryCode,
  toNullableNumber,
  MIN_AREAS,
}
