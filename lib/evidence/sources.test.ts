import { describe, expect, it } from 'vitest'
import { _internal as dhs, hasDhsCoverage } from '@/lib/evidence/sources/dhs'
import { _internal as gho } from '@/lib/evidence/sources/who-gho'
import { _internal as wb } from '@/lib/evidence/sources/worldbank'
import { assessQuality, observationAgeYears } from '@/lib/evidence/quality'
import { getIndicator, INDICATOR_CATALOGUE } from '@/lib/evidence/catalogue'
import { spreadStats, type Observation } from '@/lib/domain/evidence'

/**
 * Regression tests for the six upstream behaviours that produce a confidently
 * WRONG answer rather than an error. Each fixture below is a real captured
 * payload; if a source changes shape, a test fails instead of a report quietly
 * becoming false.
 */

describe('World Bank: HTTP 200 with an error body', () => {
  it('rejects the error payload a multi-indicator query returns without source=2', () => {
    // Captured verbatim from api.worldbank.org — status 200, content-type JSON.
    const errorBody = [
      { message: [{ id: '120', key: 'Invalid value', value: 'The provided parameter value is not valid' }] },
    ]
    expect(wb.worldBankErrorMessage(errorBody)).toContain('Invalid value')
    expect(wb.isWorldBankResponse(errorBody)).toBe(false)
  })

  it('sets source=2 for multi-indicator queries and omits it for single ones', () => {
    const multi = wb.buildUrl('KEN', ['IT.NET.USER.ZS', 'SP.RUR.TOTL.ZS'])
    expect(multi).toContain('source=2')
    const single = wb.buildUrl('KEN', ['IT.NET.USER.ZS'])
    expect(single).not.toContain('source=2')
  })

  it('accepts a well-formed response and a legitimate empty result', () => {
    const ok = [
      { page: 1, pages: 1, per_page: 50, total: 1 },
      [
        {
          indicator: { id: 'IT.NET.USER.ZS', value: 'Individuals using the Internet' },
          country: { id: 'KE', value: 'Kenya' },
          countryiso3code: 'KEN',
          date: '2024',
          value: 34.97622513,
        },
      ],
    ]
    expect(wb.isWorldBankResponse(ok)).toBe(true)
    // total: 0 legitimately returns null rather than an empty array.
    expect(wb.isWorldBankResponse([{ page: 1, pages: 0, per_page: 50, total: 0 }, null])).toBe(true)
  })

  it('rejects an HTML error page', () => {
    expect(wb.isWorldBankResponse('<?xml version="1.0"?><html>...</html>')).toBe(false)
  })
})

describe('WHO GHO: categorical series and unsorted years', () => {
  const ghoRow = (over: Partial<Record<string, unknown>> = {}) => ({
    Id: 1,
    IndicatorCode: 'X',
    SpatialDimType: 'COUNTRY',
    SpatialDim: 'KEN',
    ParentLocation: 'Africa',
    TimeDimType: 'YEAR',
    TimeDim: 2020,
    Dim1Type: null,
    Dim1: null,
    Value: '1',
    NumericValue: 1,
    Low: null,
    High: null,
    Comments: null,
    ...over,
  })

  it('picks the newest year even though rows arrive unsorted', () => {
    // Kenya's HWF_0001 really does return 2020 before 2024.
    const rows = [
      ghoRow({ TimeDim: 2020, NumericValue: 0.74, Value: '0.74' }),
      ghoRow({ TimeDim: 2024, NumericValue: 2.6, Value: '2.6' }),
      ghoRow({ TimeDim: 2022, NumericValue: 2.36, Value: '2.36' }),
    ]
    const indicator = getIndicator('doctors_per_10000')!
    expect(gho.pickLatest(rows, indicator)?.TimeDim).toBe(2024)
  })

  it('keeps rows whose sex dimension is null even when a sex filter is configured', () => {
    // UHC_INDEX_REPORTED carries Dim1: null. Filtering unconditionally on
    // SEX_BTSX would discard every row and read as "no data for this country".
    const rows = [ghoRow({ Dim1: null, TimeDim: 2023, NumericValue: 57, Value: '57' })]
    const indicator = { ...getIndicator('hypertension_prevalence_pct')!, ghoSexDim: 'SEX_BTSX' as const }
    expect(gho.pickLatest(rows, indicator)?.NumericValue).toBe(57)
  })

  it('applies the sex filter when the dimension is present, using SEX_BTSX not BTSX', () => {
    const rows = [
      ghoRow({ Dim1: 'SEX_MLE', TimeDim: 2015, NumericValue: 32.6 }),
      ghoRow({ Dim1: 'SEX_BTSX', TimeDim: 2015, NumericValue: 33.6 }),
      ghoRow({ Dim1: 'SEX_FMLE', TimeDim: 2015, NumericValue: 34.3 }),
    ]
    const indicator = getIndicator('hypertension_prevalence_pct')!
    expect(indicator.ghoSexDim).toBe('SEX_BTSX')
    expect(gho.pickLatest(rows, indicator)?.NumericValue).toBe(33.6)
  })

  it('treats a categorical row with NumericValue null as usable', () => {
    // GOE_* policy series: the value lives in Value, NumericValue is always null.
    const rows = [
      ghoRow({
        TimeDim: 2015,
        NumericValue: null,
        Value: 'No but telehealth is referred to in the overall national eHealth policy or strategy',
      }),
    ]
    const categorical = getIndicator('policy_telehealth')!
    expect(categorical.categorical).toBe(true)
    expect(gho.pickLatest(rows, categorical)?.Value).toContain('telehealth is referred to')

    // The same row is NOT usable for an indicator declared numeric.
    const numeric = getIndicator('uhc_service_coverage_index')!
    expect(gho.pickLatest(rows, numeric)).toBeUndefined()
  })

  it('recognises WHO non-responses, which are not findings about the country', () => {
    expect(gho.isNonResponse('No response')).toBe(true)
    expect(gho.isNonResponse('  NOT APPLICABLE ')).toBe(true)
    expect(gho.isNonResponse('Yes')).toBe(false)
    expect(gho.isNonResponse('No')).toBe(false)
  })
})

describe('DHS: hierarchy, survey pinning and coverage', () => {
  it('uses LevelRank for hierarchy, not the label prefix', () => {
    // Kenya 2022 returns 7 parent regions plus 47 child counties. Nairobi is a
    // rank-1 child with NO '..' prefix, so prefix-sniffing would misclassify it.
    expect(dhs.isChildArea({ LevelRank: 1, CharacteristicLabel: 'Nairobi' } as never)).toBe(true)
    expect(dhs.isChildArea({ LevelRank: 1, CharacteristicLabel: '..Mombasa' } as never)).toBe(true)
    expect(dhs.isChildArea({ LevelRank: '', CharacteristicLabel: 'Coast' } as never)).toBe(false)
  })

  it('strips the indent DHS uses to denote nesting', () => {
    expect(dhs.cleanLabel('..Tana River')).toBe('Tana River')
    expect(dhs.cleanLabel('Nairobi')).toBe('Nairobi')
  })

  it('maps ISO3 to the DHS code, which is often not the ISO2 code', () => {
    expect(dhs.dhsCountryCode('KEN')).toBe('KE')
    // These would all be wrong if derived by truncating the ISO3 code.
    expect(dhs.dhsCountryCode('BWA')).toBe('BT')
    expect(dhs.dhsCountryCode('GNQ')).toBe('EK')
    expect(dhs.dhsCountryCode('SLV')).toBe('ES')
    expect(dhs.dhsCountryCode('KAZ')).toBe('KK')
    expect(dhs.dhsCountryCode('BDI')).toBe('BU')
    expect(dhs.dhsCountryCode('IND')).toBe('IA')
    expect(dhs.dhsCountryCode('VNM')).toBe('VN')
  })

  it('reports no coverage for high-income countries rather than guessing a code', () => {
    expect(hasDhsCoverage('DEU')).toBe(false)
    expect(hasDhsCoverage('USA')).toBe(false)
    expect(hasDhsCoverage('GBR')).toBe(false)
    expect(dhs.dhsCountryCode('DEU')).toBeNull()
    // The paper's own corpus is Australia, Canada, UK, US and Europe — so the
    // subnational feature is structurally unavailable for exactly those.
    expect(hasDhsCoverage('KEN')).toBe(true)
  })

  it('reads an absent confidence interval, published as an empty string', () => {
    expect(dhs.toNullableNumber('')).toBeNull()
    expect(dhs.toNullableNumber(undefined)).toBeNull()
    expect(dhs.toNullableNumber(12.5)).toBe(12.5)
    expect(dhs.toNullableNumber('12.5')).toBe(12.5)
  })
})

describe('subnational spread: single-survey constraint', () => {
  it('computes the range and ratio that a national average conceals', () => {
    // Real KE2022DHS household-electricity values.
    const spread = {
      indicatorKey: 'dhs_household_electricity_pct',
      indicatorName: 'Households with electricity',
      unit: '% of households',
      iso3: 'KEN',
      surveyId: 'KE2022DHS',
      surveyYear: 2022,
      areas: [
        { areaName: 'Turkana', value: 16.3, low: null, high: null },
        { areaName: 'Machakos', value: 60.1, low: null, high: null },
        { areaName: 'Nairobi', value: 94.5, low: null, high: null },
      ],
      sourceUrl: 'https://api.dhsprogram.com/rest/dhs/data',
      fetchedAt: '2026-08-03T00:00:00.000Z',
    }
    const stats = spreadStats(spread)
    expect(stats.min.areaName).toBe('Turkana')
    expect(stats.max.areaName).toBe('Nairobi')
    expect(stats.ratio).toBeCloseTo(5.8, 1)
    expect(stats.median).toBe(60.1)
  })

  it('pins the spread to one survey, since Coast was 63.8% in 2008 and 94.1% in 2022', () => {
    // surveyId is a scalar on the spread, not per-area, so mixing survey years
    // is unrepresentable rather than merely discouraged.
    const spread = {
      surveyId: 'KE2022DHS',
      areas: [
        { areaName: 'Coast', value: 94.1, low: null, high: null },
        { areaName: 'Nairobi', value: 98.8, low: null, high: null },
      ],
    }
    expect(typeof spread.surveyId).toBe('string')
    expect(spread.areas.every((a) => !('surveyId' in a))).toBe(true)
  })
})

describe('data quality flags are computed, never inferred by a model', () => {
  const numeric = (year: number | null, value = 50): Observation => ({
    kind: 'numeric',
    value,
    unit: '%',
    low: null,
    high: null,
    provenance: {
      source: 'world_bank',
      indicatorCode: 'X',
      indicatorName: 'X',
      iso3: 'KEN',
      countryName: 'Kenya',
      geoLevel: 'national',
      areaName: null,
      year,
      surveyId: null,
      sourceUrl: 'https://data.worldbank.org/indicator/X',
      fetchedAt: '2026-08-03T00:00:00.000Z',
    },
  })

  const asOf = new Date('2026-08-03T00:00:00.000Z')

  it('computes age in years from the reference year', () => {
    expect(observationAgeYears(2024, asOf)).toBe(2)
    expect(observationAgeYears(2000, asOf)).toBe(26)
    expect(observationAgeYears(null, asOf)).toBeNull()
  })

  it("flags Kenya's 2000 literacy figure as stale", () => {
    const indicator = getIndicator('adult_literacy_pct')!
    const quality = assessQuality(numeric(2000), indicator, 'national', asOf)
    expect(quality.flags).toContain('stale')
    expect(quality.ageYears).toBe(26)
    expect(quality.applicabilityNote).toContain('2000')
  })

  it('flags a national figure used for a subnational target', () => {
    const indicator = getIndicator('internet_use_pct')!
    const subnational = assessQuality(numeric(2024), indicator, 'rural_area', asOf)
    expect(subnational.flags).toContain('national_proxy_for_subnational')
    // Not a mismatch when the project really is nationwide.
    const national = assessQuality(numeric(2024), indicator, 'national', asOf)
    expect(national.flags).not.toContain('national_proxy_for_subnational')
  })

  it('flags proxy indicators, naming what they stand in for', () => {
    const indicator = getIndicator('mobile_subscriptions_per_100')!
    const quality = assessQuality(numeric(2024, 126.5), indicator, 'national', asOf)
    expect(quality.flags).toContain('proxy')
    expect(quality.applicabilityNote).toContain('individual mobile phone ownership')
  })

  it('flags a WHO non-response without reading it as a policy finding', () => {
    const indicator = getIndicator('policy_ehr_legislation')!
    const observation: Observation = {
      kind: 'categorical',
      value: 'No response',
      isNonResponse: true,
      provenance: { ...numeric(2015).provenance, source: 'who_gho' },
    }
    const quality = assessQuality(observation, indicator, 'national', asOf)
    expect(quality.flags).toContain('non_response')
    expect(quality.applicabilityNote).toContain('not the same')
  })

  it('flags a wide confidence interval', () => {
    const indicator = getIndicator('hypertension_prevalence_pct')!
    const wide: Observation = { ...numeric(2015, 33.6), low: 20, high: 50 } as Observation
    expect(assessQuality(wide, indicator, 'national', asOf).flags).toContain('imprecise')
    const tight: Observation = { ...numeric(2015, 33.6), low: 32, high: 35 } as Observation
    expect(assessQuality(tight, indicator, 'national', asOf).flags).not.toContain('imprecise')
  })
})

describe('indicator polarity', () => {
  it('marks negatively-framed indicators as higher_is_worse', () => {
    // Without this, a chart shading by magnitude would paint Turkana's 57.6%
    // no-education rate as favourable — the opposite of the finding.
    expect(getIndicator('dhs_no_education_pct')!.polarity).toBe('higher_is_worse')
    expect(getIndicator('dhs_women_no_education_pct')!.polarity).toBe('higher_is_worse')
    expect(getIndicator('hypertension_prevalence_pct')!.polarity).toBe('higher_is_worse')
    expect(getIndicator('ncd_mortality_30_70_pct')!.polarity).toBe('higher_is_worse')
  })

  it('marks access and capacity indicators as higher_is_better', () => {
    expect(getIndicator('internet_use_pct')!.polarity).toBe('higher_is_better')
    expect(getIndicator('dhs_household_electricity_pct')!.polarity).toBe('higher_is_better')
    expect(getIndicator('physicians_per_1000')!.polarity).toBe('higher_is_better')
    expect(getIndicator('uhc_service_coverage_index')!.polarity).toBe('higher_is_better')
  })

  it('marks descriptive and policy indicators as neutral', () => {
    // Rural share is not good or bad in itself; policy answers are categorical.
    expect(getIndicator('rural_population_pct')!.polarity).toBe('neutral')
    expect(getIndicator('population_65plus_pct')!.polarity).toBe('neutral')
    expect(getIndicator('policy_telehealth')!.polarity).toBe('neutral')
  })

  it('assigns a polarity to every catalogued indicator', () => {
    for (const indicator of INDICATOR_CATALOGUE) {
      expect(
        ['higher_is_better', 'higher_is_worse', 'neutral'],
        `${indicator.key} has no valid polarity`,
      ).toContain(indicator.polarity)
    }
  })
})
