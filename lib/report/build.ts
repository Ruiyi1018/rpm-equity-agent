import type { EvidenceBundle, EvidenceRecord } from '@/lib/domain/evidence'
import { isMissing, spreadStats } from '@/lib/domain/evidence'
import type { IntakeForm, Language } from '@/lib/domain/run'
import type { Benchmark, RiskLevel, RubricConfig, Verdict } from '@/lib/domain/rubric'
import type { QualitySummary } from '@/lib/evidence/quality'
import type { NumericFinding } from '@/lib/llm/numeric-guard'
import type { SingleAssessment } from '@/lib/pipeline/assess-parameters'
import type { Synthesis } from '@/lib/pipeline/synthesise'
import type { ParsedProject } from '@/lib/pipeline/parse-project'

/**
 * Assembles the finished report.
 *
 * No model involvement. Everything here is derived from data already produced, so
 * the report cannot contain a claim that no earlier stage made. In particular the
 * uncertainty section is COMPUTED — counted from the evidence and the run's own
 * failures — because a model cannot be trusted to volunteer what it got wrong.
 */

export type ReportSectionId =
  | 'summary'
  | 'context'
  | 'healthSystem'
  | 'riskAnalysis'
  | 'parameters'
  | 'evidence'
  | 'recommendations'
  | 'uncertainty'

/** One edit to a machine-produced judgement. */
export type Revision = {
  revisedAt: string
  /** Free text: there are no user accounts, so this is an attribution, not an id. */
  revisedBy: string
  /** Required. An edit with no stated reason is not auditable. */
  note: string
  changes: Array<{ field: string; before: string; after: string }>
}

export type AssessedParameter = {
  assessment: SingleAssessment
  parameterId: string
  label: { en: string; zh: string }
  paperWording: string | null
  group: string
  benchmark: Benchmark | null
  /** How this verdict compares with the published state of the field. */
  benchmarkNote: string | null
  citations: EvidenceRecord[]
  /** Figures in this assessment that could not be traced to evidence. */
  numericFindings: NumericFinding[]
  /**
   * Human edits, newest last. Present but empty until someone edits, so the
   * report can always show whether a verdict is machine-authored or reviewed.
   */
  revisions: Revision[]
  /** Preserved so a reader can see what the machine originally said. */
  originalVerdict: SingleAssessment['verdict']
}

export type Report = {
  generatedAt: string
  language: Language
  rubricVersion: string
  form: IntakeForm
  countryName: string

  /** 1. Project design summary. */
  summary: {
    headline: string
    projectSummary: string
    monitoring: string
    targetPopulation: string
    explicitExclusions: string[]
    participantRequirements: string[]
    providedSupports: string[]
    unsupportedClaims: string[]
  }

  /** 2. Local population and digital environment. */
  context: {
    records: EvidenceRecord[]
    spreads: EvidenceBundle['spreads']
    subnationalUnavailableReason: string | null
  }

  /** 3. Health system and policy environment. */
  healthSystem: {
    records: EvidenceRecord[]
    policyRecords: EvidenceRecord[]
  }

  /** 4. Equity risk analysis. */
  riskAnalysis: {
    crossCuttingFindings: Synthesis['crossCuttingFindings']
    riskCounts: Record<RiskLevel, number>
    highestRisk: RiskLevel | null
    surfacedAssumptions: Array<{ parameterId: string; assumption: string }>
  }

  /** 5. Parameter-by-parameter results. */
  parameters: {
    assessed: AssessedParameter[]
    verdictCounts: Record<Verdict, number>
    reportingCompleteness: {
      assessed: number
      reported: number
      notReported: number
      reportedPct: number
      /** Field average from the source review, for comparison. */
      fieldReportedPct: number
    }
  }

  /** 6. Evidence sources and data quality. */
  evidence: {
    records: EvidenceRecord[]
    missing: EvidenceRecord[]
    summary: QualitySummary
    sources: Array<{ source: string; count: number }>
  }

  /** 7. Prioritised recommendations. */
  recommendations: Synthesis['recommendations']

  /** 8. Uncertainty and limitations — computed, never model-authored. */
  uncertainty: {
    statements: string[]
    failedParameterIds: string[]
    unsupportedFigures: Array<{ where: string; literal: string; context: string }>
    aiBoundaries: string[]
  }
}

/** Field average across the reviewed literature: 28% reported. */
const FIELD_REPORTED_PCT = 28

const POLICY_KEY_PREFIX = 'policy_'

/** Indicators that describe the population and its digital environment. */
const CONTEXT_KEYS = new Set([
  'internet_use_pct',
  'mobile_subscriptions_per_100',
  'fixed_broadband_per_100',
  'rural_population_pct',
  'urban_population_pct',
  'population_65plus_pct',
  'adult_literacy_pct',
  'electricity_access_pct',
  'gni_per_capita_usd',
  'dhs_household_mobile_phone_pct',
  'dhs_household_electricity_pct',
  'dhs_no_education_pct',
  'dhs_women_no_education_pct',
])

/** Indicators that describe the health system. */
const HEALTH_SYSTEM_KEYS = new Set([
  'hypertension_prevalence_pct',
  'ncd_mortality_30_70_pct',
  'uhc_service_coverage_index',
  'physicians_per_1000',
  'doctors_per_10000',
  'life_expectancy_years',
  'health_expenditure_pct_gdp',
])

export type BuildReportInput = {
  rubric: RubricConfig
  form: IntakeForm
  language: Language
  parsed: ParsedProject
  bundle: EvidenceBundle
  qualitySummary: QualitySummary
  assessments: SingleAssessment[]
  failedParameterIds: string[]
  numericFindings: Map<string, NumericFinding[]>
  synthesis: Synthesis
  synthesisNumericFindings: NumericFinding[]
  usedDocuments: boolean
  generatedAt: string
}

export function buildReport(input: BuildReportInput): Report {
  const {
    rubric,
    form,
    language,
    parsed,
    bundle,
    qualitySummary,
    assessments,
    failedParameterIds,
    numericFindings,
    synthesis,
    synthesisNumericFindings,
    usedDocuments,
    generatedAt,
  } = input

  const byParameterId = new Map(rubric.parameters.map((p) => [p.id, p]))
  const recordsByKey = new Map(bundle.records.map((r) => [r.indicatorKey, r]))

  const usable = bundle.records.filter((r) => !isMissing(r.observation))
  const missing = bundle.records.filter((r) => isMissing(r.observation))

  /* --- 5. Parameters --- */
  const assessed: AssessedParameter[] = assessments.map((assessment) => {
    const parameter = byParameterId.get(assessment.parameterId)
    const benchmark = parameter?.benchmark ?? null
    return {
      assessment,
      parameterId: assessment.parameterId,
      label: parameter?.label ?? { en: assessment.parameterId, zh: assessment.parameterId },
      paperWording: parameter?.paperWording ?? null,
      group: parameter?.group ?? 'other',
      benchmark,
      benchmarkNote: describeBenchmark(assessment.verdict, benchmark, language),
      citations: assessment.citedIndicatorKeys
        .map((key) => recordsByKey.get(key))
        .filter((r): r is EvidenceRecord => r !== undefined),
      numericFindings: numericFindings.get(assessment.parameterId) ?? [],
      revisions: [],
      originalVerdict: assessment.verdict,
    }
  })

  const verdictCounts: Record<Verdict, number> = {
    adequate: 0,
    partial: 0,
    inadequate: 0,
    not_reported: 0,
  }
  for (const item of assessed) verdictCounts[item.assessment.verdict] += 1

  const notReported = verdictCounts.not_reported
  const reported = assessed.length - notReported

  /* --- 4. Risk analysis --- */
  const riskCounts: Record<RiskLevel, number> = {
    low: 0,
    moderate: 0,
    high: 0,
    critical: 0,
  }
  for (const item of assessed) riskCounts[item.assessment.riskLevel] += 1

  const RISK_ORDER: RiskLevel[] = ['critical', 'high', 'moderate', 'low']
  const highestRisk = RISK_ORDER.find((level) => riskCounts[level] > 0) ?? null

  const surfacedAssumptions = assessed
    .filter((item) => item.assessment.assumptionSurfaced !== null)
    .map((item) => ({
      parameterId: item.parameterId,
      assumption: item.assessment.assumptionSurfaced as string,
    }))

  /* --- 6. Evidence --- */
  const sourceCounts = new Map<string, number>()
  for (const record of usable) {
    const source = record.observation.provenance.source
    sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1)
  }

  /* --- 8. Uncertainty, computed from what actually happened --- */
  const unsupportedFigures: Report['uncertainty']['unsupportedFigures'] = []
  for (const [parameterId, findings] of numericFindings) {
    for (const finding of findings) {
      unsupportedFigures.push({
        where:
          language === 'zh' ? `${parameterId} 的评估` : `assessment of ${parameterId}`,
        literal: finding.literal,
        context: finding.context,
      })
    }
  }
  for (const finding of synthesisNumericFindings) {
    unsupportedFigures.push({
      where: language === 'zh' ? '综合分析' : 'synthesis',
      literal: finding.literal,
      context: finding.context,
    })
  }

  return {
    generatedAt,
    language,
    rubricVersion: rubric.version,
    form,
    countryName: bundle.countryName,

    summary: {
      headline: synthesis.headline,
      projectSummary: parsed.summary,
      monitoring: parsed.monitoringDescription,
      targetPopulation: parsed.targetPopulation,
      explicitExclusions: parsed.explicitExclusions,
      participantRequirements: parsed.participantRequirements,
      providedSupports: parsed.providedSupports,
      unsupportedClaims: parsed.unsupportedClaims,
    },

    context: {
      records: usable.filter((r) => CONTEXT_KEYS.has(r.indicatorKey)),
      spreads: bundle.spreads,
      subnationalUnavailableReason: bundle.subnationalUnavailableReason,
    },

    healthSystem: {
      records: usable.filter((r) => HEALTH_SYSTEM_KEYS.has(r.indicatorKey)),
      policyRecords: bundle.records.filter((r) =>
        r.indicatorKey.startsWith(POLICY_KEY_PREFIX),
      ),
    },

    riskAnalysis: {
      crossCuttingFindings: synthesis.crossCuttingFindings,
      riskCounts,
      highestRisk,
      surfacedAssumptions,
    },

    parameters: {
      assessed,
      verdictCounts,
      reportingCompleteness: {
        assessed: assessed.length,
        reported,
        notReported,
        reportedPct: assessed.length === 0 ? 0 : Math.round((reported / assessed.length) * 100),
        fieldReportedPct: FIELD_REPORTED_PCT,
      },
    },

    evidence: {
      records: usable,
      missing,
      summary: qualitySummary,
      sources: [...sourceCounts.entries()].map(([source, count]) => ({ source, count })),
    },

    recommendations: synthesis.recommendations,

    uncertainty: {
      statements: buildUncertaintyStatements(bundle, qualitySummary, missing, language),
      failedParameterIds,
      unsupportedFigures,
      aiBoundaries: buildAiBoundaries(usedDocuments, assessed.length, language),
    },
  }
}

/**
 * Places a verdict against the published state of the field.
 *
 * Worth reporting in both directions: a programme that documents something only
 * 7% of published studies documented deserves the credit, and one falling short
 * of a 75% norm deserves the comparison.
 */
function describeBenchmark(
  verdict: Verdict,
  benchmark: Benchmark | null,
  language: Language,
): string | null {
  if (!benchmark) return null

  if (language === 'zh') {
    const field = `在 ${benchmark.n} 项已评审研究中有 ${benchmark.yesPct}% 报告了此项`
    if (verdict === 'not_reported') {
      return (
        `此处未报告。作为对比，${field}——另有 ${benchmark.unknownPct}% 同样未报告，` +
        `因此这一缺口普遍存在，并非例外。`
      )
    }
    if (verdict === 'adequate' || verdict === 'partial') {
      return `此处已述及。作为对比，${field}。`
    }
    return `此处已述及但不充分。作为对比，${field}。`
  }

  const field = `${benchmark.yesPct}% of ${benchmark.n} reviewed studies reported this`
  if (verdict === 'not_reported') {
    return (
      `Not reported here. For comparison, ${field} — and ${benchmark.unknownPct}% did not ` +
      `report it either, so this gap is common rather than exceptional.`
    )
  }
  if (verdict === 'adequate' || verdict === 'partial') {
    return `Addressed here. For comparison, ${field}.`
  }
  return `Addressed but inadequate here. For comparison, ${field}.`
}

/** Pluralises a count so statements read as prose, not as log output. */
function plural(count: number, singular: string, plural_ = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural_}`
}

/**
 * Limitation statements derived from counts, not from a model's impression of its
 * own reliability.
 */
function buildUncertaintyStatements(
  bundle: EvidenceBundle,
  summary: QualitySummary,
  missing: EvidenceRecord[],
  language: Language,
): string[] {
  return language === 'zh'
    ? buildUncertaintyStatementsZh(bundle, summary, missing)
    : buildUncertaintyStatementsEn(bundle, summary, missing)
}

function buildUncertaintyStatementsEn(
  bundle: EvidenceBundle,
  summary: QualitySummary,
  missing: EvidenceRecord[],
): string[] {
  const statements: string[] = []

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    statements.push(
      `${bundle.subnationalUnavailableReason} Every conclusion in this report therefore ` +
        `rests on national averages, which can conceal substantial local variation.`,
    )
  } else if (bundle.spreads.length > 0) {
    const widest = bundle.spreads
      .map((spread) => ({ spread, stats: spreadStats(spread) }))
      .filter((item) => item.stats.ratio !== null)
      .sort((a, b) => (b.stats.ratio ?? 0) - (a.stats.ratio ?? 0))[0]
    if (widest) {
      statements.push(
        `Sub-national figures come from a single survey (${widest.spread.surveyId}). ` +
          `The widest variation observed was ${widest.stats.ratio?.toFixed(1)}-fold, between ` +
          `${widest.stats.min.areaName} and ${widest.stats.max.areaName}, so the specific ` +
          `implementation area matters more than the national figure.`,
      )
    }
  }

  if (summary.nationalProxies > 0) {
    statements.push(
      `${summary.nationalProxies} of ${summary.total} indicators are national averages ` +
        `applied to a sub-national target area. Conclusions drawn from them describe the ` +
        `country, not necessarily the implementation site.`,
    )
  }

  if (summary.stale > 0 && summary.oldestYear !== null) {
    statements.push(
      `${plural(summary.stale, 'indicator')} ${summary.stale === 1 ? 'is' : 'are'} dated, ` +
        `the oldest from ${summary.oldestYear}. Using them to judge a programme starting ` +
        `now is a genuine limitation, not a rounding error.`,
    )
  }

  if (summary.proxies > 0) {
    statements.push(
      `${plural(summary.proxies, 'indicator')} ` +
        `${summary.proxies === 1 ? 'is a proxy' : 'are proxies'}. No openly available global source ` +
        `measures digital literacy, device affordability or the ability to keep a device ` +
        `charged, so adjacent measures stand in for them and the substitution is stated ` +
        `in the evidence table.`,
    )
  }

  if (missing.length > 0) {
    const required = summary.missingRequired
    statements.push(
      `${plural(missing.length, 'indicator')} could not be retrieved` +
        (required.length > 0
          ? `, including ${required.length} the framework marks as required ` +
            `(${required.join(', ')})`
          : '') +
        `. Parameters depending on them are assessed with lower confidence.`,
    )
  }

  if (summary.nonResponses > 0) {
    statements.push(
      `${plural(summary.nonResponses, 'source record')} ` +
        `${summary.nonResponses === 1 ? 'is' : 'are'} a non-response rather than a value. ` +
        `A non-response cannot be read as either the presence or the absence of policy.`,
    )
  }

  statements.push(
    'Findings that depend on local practice — how recruitment happens, which languages ' +
      'are actually spoken by participants, whether staff can absorb alert volume — cannot ' +
      'be established from statistical sources and need local interviews or site visits ' +
      'to confirm.',
  )

  return statements
}

function buildUncertaintyStatementsZh(
  bundle: EvidenceBundle,
  summary: QualitySummary,
  missing: EvidenceRecord[],
): string[] {
  const statements: string[] = []

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    statements.push(
      `${bundle.subnationalUnavailableReason} 因此本报告的每一项结论都基于全国平均值，` +
        `而全国平均值可能掩盖显著的地区差异。`,
    )
  } else if (bundle.spreads.length > 0) {
    const widest = bundle.spreads
      .map((spread) => ({ spread, stats: spreadStats(spread) }))
      .filter((item) => item.stats.ratio !== null)
      .sort((a, b) => (b.stats.ratio ?? 0) - (a.stats.ratio ?? 0))[0]
    if (widest) {
      statements.push(
        `次国家级数据来自单一调查（${widest.spread.surveyId}）。观察到的最大差异为 ` +
          `${widest.stats.ratio?.toFixed(1)} 倍，出现在 ${widest.stats.min.areaName} 与 ` +
          `${widest.stats.max.areaName} 之间，因此具体实施地区比全国数字更重要。`,
      )
    }
  }

  if (summary.nationalProxies > 0) {
    statements.push(
      `${summary.total} 项指标中有 ${summary.nationalProxies} 项是套用到次国家级目标区域的` +
        `全国平均值。据此得出的结论描述的是国家整体，未必是实施地。`,
    )
  }

  if (summary.stale > 0 && summary.oldestYear !== null) {
    statements.push(
      `${summary.stale} 项指标数据陈旧，最早的来自 ${summary.oldestYear} 年。用它们评判一个` +
        `当下启动的项目是实实在在的局限，而非舍入误差。`,
    )
  }

  if (summary.proxies > 0) {
    statements.push(
      `${summary.proxies} 项指标为代理指标。目前没有可公开获取的全球数据源直接测量数字素养、` +
        `设备可负担性或持续为设备充电的能力，因此以相邻指标替代，替代关系已在证据表中标明。`,
    )
  }

  if (missing.length > 0) {
    const required = summary.missingRequired
    statements.push(
      `${missing.length} 项指标无法获取` +
        (required.length > 0
          ? `（其中 ${required.length} 项被框架列为必需：${required.join('、')}）`
          : '') +
        `。依赖这些指标的参数以较低置信度评估。`,
    )
  }

  if (summary.nonResponses > 0) {
    statements.push(
      `${summary.nonResponses} 条来源记录是「无应答」而非数值。无应答既不能解读为存在相关政策，` +
        `也不能解读为不存在。`,
    )
  }

  statements.push(
    '依赖当地实践的结论——如何招募、参与者实际使用哪些语言、工作人员能否承受警报量——' +
      '无法从统计数据中得出，需要通过当地访谈或实地走访来确认。',
  )

  return statements
}

function buildAiBoundaries(
  usedDocuments: boolean,
  parameterCount: number,
  language: Language,
): string[] {
  if (language === 'zh') {
    const boundaries = [
      `本评估由语言模型对照 ${parameterCount} 项公平性参数阅读所提交的材料后生成。` +
        `它反映的是材料所述内容，而非项目的实际实施情况。`,
      '所引用的每一个数字都取自官方统计来源，并已通过程序与该来源核对。模型不得自行提供' +
        '数字；任何无法追溯的数字都会列于上方，而非被悄然删除。',
      '判定是判断而非测量。它们旨在为熟悉当地情况的人提供复核起点，且每一项都可在此编辑并留痕。',
    ]
    if (usedDocuments) {
      boundaries.push(
        '上传的文档由第三方模型服务商进行文本提取处理。仅应提交已获授权用于此目的的材料。',
      )
    }
    return boundaries
  }

  const boundaries = [
    `This assessment was produced by a language model reading the submitted material ` +
      `against ${parameterCount} equity parameters. It reflects what the material says, ` +
      `not the programme as actually implemented.`,
    'Every figure cited was retrieved from an official statistical source and checked ' +
      'programmatically against that source. The model was not permitted to supply ' +
      'numbers of its own; any figure it produced that could not be traced is listed ' +
      'above rather than silently removed.',
    'Verdicts are judgements, not measurements. They are intended as a starting point ' +
      'for review by people who know the setting, and every one of them can be edited ' +
      'here with the change recorded.',
  ]

  if (usedDocuments) {
    boundaries.push(
      'Uploaded documents were processed by a third-party model provider for text ' +
        'extraction. Only material cleared for that purpose should be submitted.',
    )
  }

  return boundaries
}
