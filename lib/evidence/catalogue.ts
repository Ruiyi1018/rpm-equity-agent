import type { GeoLevel, Source } from '@/lib/domain/evidence'

/**
 * Registry of every external indicator the app knows how to fetch.
 *
 * Rubric parameters reference these by `key`. A rubric version cannot be saved
 * if it references a key that is absent here — that check is what stops the
 * admin UI from producing a config that fails at fetch time.
 *
 * Every code below was verified against the live API before being listed. See
 * the notes for per-source gotchas that produce wrong answers rather than
 * errors.
 */

export type IndicatorDef = {
  key: string
  source: Source
  /** Upstream code, e.g. IT.NET.USER.ZS / BP_04 / HC_HEFF_H_MPH. */
  code: string
  label: { en: string; zh: string }
  unit: string
  geoLevel: GeoLevel
  /**
   * The indicator this stands in for, when it is not a direct measure. Drives
   * the `proxy` quality flag. E.g. electricity access proxies for the ability
   * to keep a monitoring device charged.
   */
  proxyFor: string | null
  /**
   * Direction of benefit for the population being assessed. Internet use higher
   * is better; share with no education higher is worse.
   *
   * This is not cosmetic. Without it, a chart shading "high" as favourable would
   * paint Turkana's 57.6% no-education rate green — the exact opposite of the
   * finding. `neutral` is for descriptive indicators like rural population share
   * where neither direction is inherently good or bad.
   */
  polarity: 'higher_is_better' | 'higher_is_worse' | 'neutral'
  /** Years after which the value is flagged `stale` for this indicator. */
  staleAfterYears: number
  /** WHO GHO only: sex dimension filter. Code is SEX_BTSX, not BTSX. */
  ghoSexDim?: 'SEX_BTSX' | 'SEX_MLE' | 'SEX_FMLE'
  /** WHO GHO only: true for the categorical GOE_* policy series. */
  categorical?: boolean
}

/**
 * World Bank. Multiple indicators can be fetched in ONE request, separated by
 * semicolons.
 *
 * Gotcha: `mrv=1` can return `value: null` for the newest year (Kenya's
 * internet-use figure for 2025 is null). Always request several years and take
 * the most recent non-null, carrying that year through as provenance.
 *
 * Gotcha: SH.UHC.SRVS.CV.XD does NOT resolve here — UHC comes from WHO instead.
 */
const WORLD_BANK: IndicatorDef[] = [
  {
    key: 'internet_use_pct',
    source: 'world_bank',
    code: 'IT.NET.USER.ZS',
    label: { en: 'Individuals using the Internet', zh: '互联网使用人口比例' },
    unit: '% of population',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_better',
    staleAfterYears: 3,
  },
  {
    key: 'mobile_subscriptions_per_100',
    source: 'world_bank',
    code: 'IT.CEL.SETS.P2',
    label: { en: 'Mobile cellular subscriptions', zh: '移动电话订阅数' },
    unit: 'per 100 people',
    geoLevel: 'national',
    /** Subscriptions exceed 100 where people hold multiple SIMs, so this
     *  overstates individual ownership — never read it as a device rate. */
    proxyFor: 'individual mobile phone ownership',
    polarity: 'higher_is_better',
    staleAfterYears: 3,
  },
  {
    key: 'fixed_broadband_per_100',
    source: 'world_bank',
    code: 'IT.NET.BBND.P2',
    label: { en: 'Fixed broadband subscriptions', zh: '固定宽带订阅数' },
    unit: 'per 100 people',
    geoLevel: 'national',
    proxyFor: 'home internet availability',
    polarity: 'higher_is_better',
    staleAfterYears: 3,
  },
  {
    key: 'rural_population_pct',
    source: 'world_bank',
    code: 'SP.RUR.TOTL.ZS',
    label: { en: 'Rural population', zh: '农村人口比例' },
    unit: '% of total population',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 3,
  },
  {
    key: 'population_65plus_pct',
    source: 'world_bank',
    code: 'SP.POP.65UP.TO.ZS',
    label: { en: 'Population ages 65 and above', zh: '65岁以上人口比例' },
    unit: '% of total population',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 3,
  },
  {
    key: 'adult_literacy_pct',
    source: 'world_bank',
    code: 'SE.ADT.LITR.ZS',
    label: { en: 'Adult literacy rate', zh: '成人识字率' },
    unit: '% of people ages 15+',
    geoLevel: 'national',
    /** Literacy is the closest open proxy for digital literacy, which no
     *  keyless global source measures. The gap is a real limitation and is
     *  stated as such in the report. */
    proxyFor: 'digital literacy',
    polarity: 'higher_is_better',
    /** Frequently a decade or more old — Kenya's latest is 2000. A short
     *  threshold here is deliberate: it makes the staleness visible. */
    staleAfterYears: 8,
  },
  {
    key: 'health_expenditure_pct_gdp',
    source: 'world_bank',
    code: 'SH.XPD.CHEX.GD.ZS',
    label: { en: 'Current health expenditure', zh: '经常性卫生支出' },
    unit: '% of GDP',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_better',
    staleAfterYears: 4,
  },
  {
    key: 'physicians_per_1000',
    source: 'world_bank',
    code: 'SH.MED.PHYS.ZS',
    label: { en: 'Physicians', zh: '医生密度' },
    unit: 'per 1,000 people',
    geoLevel: 'national',
    proxyFor: 'capacity to act on monitoring alerts',
    polarity: 'higher_is_better',
    staleAfterYears: 5,
  },
  {
    key: 'gni_per_capita_usd',
    source: 'world_bank',
    code: 'NY.GNP.PCAP.CD',
    label: { en: 'GNI per capita, Atlas method', zh: '人均国民总收入' },
    unit: 'current US$',
    geoLevel: 'national',
    proxyFor: 'affordability of data and devices',
    polarity: 'higher_is_better',
    staleAfterYears: 3,
  },
  {
    key: 'electricity_access_pct',
    source: 'world_bank',
    code: 'EG.ELC.ACCS.ZS',
    label: { en: 'Access to electricity', zh: '通电率' },
    unit: '% of population',
    geoLevel: 'national',
    proxyFor: 'ability to charge monitoring devices',
    polarity: 'higher_is_better',
    staleAfterYears: 3,
  },
  {
    key: 'urban_population_pct',
    source: 'world_bank',
    code: 'SP.URB.TOTL.IN.ZS',
    label: { en: 'Urban population', zh: '城镇人口比例' },
    unit: '% of total population',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 3,
  },
]

/**
 * WHO Global Health Observatory (OData).
 *
 * Gotcha: the sex dimension code is `SEX_BTSX`, not `BTSX`. A wrong code
 * returns an empty array rather than an error, so it reads as "no data".
 *
 * Gotcha: hypertension estimates stop at 2015 and the GOE_* eHealth series is
 * 2015-only, with many countries returning the literal string "No response".
 * That is why Observation is a discriminated union with a categorical arm.
 */
const WHO_GHO: IndicatorDef[] = [
  {
    key: 'hypertension_prevalence_pct',
    source: 'who_gho',
    code: 'BP_04',
    label: {
      en: 'Raised blood pressure (age-standardised)',
      zh: '高血压患病率（年龄标准化）',
    },
    unit: '% of adults',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_worse',
    /** Series ends 2015, so this will always flag stale. That is the point. */
    staleAfterYears: 6,
    ghoSexDim: 'SEX_BTSX',
  },
  {
    key: 'ncd_mortality_30_70_pct',
    source: 'who_gho',
    code: 'NCDMORT3070',
    label: {
      en: 'Probability of dying from a major NCD between 30 and 70',
      zh: '30-70岁主要非传染性疾病死亡概率',
    },
    unit: '%',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_worse',
    staleAfterYears: 5,
    ghoSexDim: 'SEX_BTSX',
  },
  {
    key: 'uhc_service_coverage_index',
    source: 'who_gho',
    code: 'UHC_INDEX_REPORTED',
    label: { en: 'UHC service coverage index', zh: '全民健康覆盖服务指数' },
    unit: 'index 0-100',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_better',
    staleAfterYears: 5,
  },
  {
    key: 'doctors_per_10000',
    source: 'who_gho',
    code: 'HWF_0001',
    label: { en: 'Medical doctors', zh: '医生数量' },
    unit: 'per 10,000 population',
    geoLevel: 'national',
    proxyFor: 'capacity to act on monitoring alerts',
    polarity: 'higher_is_better',
    staleAfterYears: 5,
  },
  {
    key: 'life_expectancy_years',
    source: 'who_gho',
    code: 'WHOSIS_000001',
    label: { en: 'Life expectancy at birth', zh: '出生时预期寿命' },
    unit: 'years',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'higher_is_better',
    staleAfterYears: 5,
    ghoSexDim: 'SEX_BTSX',
  },

  /* WHO Global Observatory for eHealth — the policy environment. All 2015. */
  {
    key: 'policy_telehealth',
    source: 'who_gho',
    code: 'GOE_Q069',
    label: {
      en: 'Country has a telehealth policy or strategy',
      zh: '国家是否有远程医疗政策或战略',
    },
    unit: 'categorical',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 5,
    categorical: true,
  },
  {
    key: 'policy_ehealth_strategy',
    source: 'who_gho',
    code: 'GOE_Q003',
    label: { en: 'National eHealth strategy', zh: '国家电子健康战略' },
    unit: 'categorical',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 5,
    categorical: true,
  },
  {
    key: 'policy_health_data_privacy',
    source: 'who_gho',
    code: 'GOE_Q171',
    label: {
      en: 'Legislation protecting privacy of electronic health data',
      zh: '保护电子健康数据隐私的立法',
    },
    unit: 'categorical',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 5,
    categorical: true,
  },
  {
    key: 'policy_ehr_legislation',
    source: 'who_gho',
    code: 'GOE_Q146',
    label: {
      en: 'Legislation governing use of a national EHR system',
      zh: '规范国家电子健康档案系统的立法',
    },
    unit: 'categorical',
    geoLevel: 'national',
    proxyFor: null,
    polarity: 'neutral',
    staleAfterYears: 5,
    categorical: true,
  },
  {
    key: 'policy_ehealth_funding',
    source: 'who_gho',
    code: 'GOE_Q011',
    label: {
      en: 'Funding available for eHealth strategy implementation',
      zh: '电子健康战略实施资金',
    },
    unit: 'categorical',
    geoLevel: 'national',
    proxyFor: 'sustainability of digital health financing',
    polarity: 'neutral',
    staleAfterYears: 5,
    categorical: true,
  },
]

/**
 * DHS Program — the ONLY free source of subnational data, and no API key is
 * required.
 *
 * Coverage is LMICs only. High-income countries have no DHS at all, so the
 * subnational analysis is structurally unavailable for them and the report must
 * say so rather than implying it was performed.
 *
 * Gotcha: /data returns results oldest-first across all surveys. Resolve
 * /surveys first and pin a single surveyId — mixing survey years within one
 * subnational comparison fabricates inequality that does not exist. Prefer
 * SurveyType 'DHS' over 'MIS', whose region taxonomy differs.
 */
const DHS: IndicatorDef[] = [
  {
    key: 'dhs_household_mobile_phone_pct',
    source: 'dhs',
    code: 'HC_HEFF_H_MPH',
    label: {
      en: 'Households possessing a mobile telephone',
      zh: '拥有移动电话的家庭比例',
    },
    unit: '% of households',
    geoLevel: 'subnational',
    proxyFor: 'individual smartphone access',
    polarity: 'higher_is_better',
    staleAfterYears: 6,
  },
  {
    key: 'dhs_household_electricity_pct',
    source: 'dhs',
    code: 'HC_ELEC_H_ELC',
    label: { en: 'Households with electricity', zh: '通电家庭比例' },
    unit: '% of households',
    geoLevel: 'subnational',
    proxyFor: 'ability to charge monitoring devices',
    polarity: 'higher_is_better',
    staleAfterYears: 6,
  },
  {
    key: 'dhs_no_education_pct',
    source: 'dhs',
    code: 'ED_EDAT_B_NED',
    label: {
      en: 'Population age 6 and over with no education',
      zh: '6岁以上无受教育经历人口比例',
    },
    unit: '% of population age 6+',
    geoLevel: 'subnational',
    proxyFor: 'digital literacy',
    polarity: 'higher_is_worse',
    staleAfterYears: 6,
  },
  {
    /** Kept alongside the both-sexes figure: where the two diverge sharply,
     *  that gap is itself an equity finding for a project recruiting women. */
    key: 'dhs_women_no_education_pct',
    source: 'dhs',
    code: 'ED_EDAT_W_NED',
    label: {
      en: 'Female population age 6 and over with no education',
      zh: '6岁以上无受教育经历女性比例',
    },
    unit: '% of females age 6+',
    geoLevel: 'subnational',
    proxyFor: 'digital literacy among women',
    polarity: 'higher_is_worse',
    staleAfterYears: 6,
  },
]

export const INDICATOR_CATALOGUE: IndicatorDef[] = [...WORLD_BANK, ...WHO_GHO, ...DHS]

const BY_KEY = new Map(INDICATOR_CATALOGUE.map((d) => [d.key, d]))

export function getIndicator(key: string): IndicatorDef | undefined {
  return BY_KEY.get(key)
}

/** Used by rubric validation to reject unknown indicator references. */
export function isKnownIndicator(key: string): boolean {
  return BY_KEY.has(key)
}

export function indicatorsBySource(source: Source): IndicatorDef[] {
  return INDICATOR_CATALOGUE.filter((d) => d.source === source)
}

export function subnationalIndicators(): IndicatorDef[] {
  return INDICATOR_CATALOGUE.filter((d) => d.geoLevel === 'subnational')
}
