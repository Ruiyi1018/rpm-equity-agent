import { z } from 'zod'
import type { EvidenceBundle } from '@/lib/domain/evidence'
import { isMissing } from '@/lib/domain/evidence'
import type { ProjectStage, RubricConfig } from '@/lib/domain/rubric'
import type { Language } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'
import type { QualitySummary } from '@/lib/evidence/quality'
import { completeJson } from '@/lib/llm/json'
import { buildAllowedValues, guardObject, type NumericFinding } from '@/lib/llm/numeric-guard'
import { formatValue } from '@/lib/llm/prompts/assess'
import { withOutputLanguage } from '@/lib/llm/prompts/language'
import {
  SYNTHESIS_SHAPE,
  SYNTHESIS_SYSTEM,
  synthesisUserPrompt,
} from '@/lib/llm/prompts/synthesise'
import type { SingleAssessment } from './assess-parameters'

/**
 * Cross-cutting synthesis and prioritised recommendations.
 *
 * Runs once, after every parameter has a verdict, so it can see what a
 * per-parameter view cannot: several parameters failing for one root cause, or an
 * assumption whose effect compounds. Prompt text lives in
 * lib/llm/prompts/synthesise.ts.
 */

const SynthesisSchema = z.object({
  headline: z.string().min(20),
  crossCuttingFindings: z
    .array(
      z.object({
        finding: z.string().min(20),
        relatedParameterIds: z.array(z.string()),
        citedIndicatorKeys: z.array(z.string()),
      }),
    )
    .min(1),
  recommendations: z
    .array(
      z.object({
        priority: z.enum([
          'immediate',
          'before_launch',
          'monitor_during_implementation',
          'later_optimisation',
        ]),
        parameterId: z.string().nullable(),
        risk: z.string().min(10),
        affectedGroups: z.array(z.string()),
        measure: z.string().min(10),
        informationNeeded: z.string(),
        citedIndicatorKeys: z.array(z.string()),
      }),
    )
    .min(1),
})
export type Synthesis = z.infer<typeof SynthesisSchema>

export type SynthesisResult = {
  synthesis: Synthesis
  numericFindings: NumericFinding[]
  inputTokens: number
  outputTokens: number
}

/** Verdicts rendered compactly — enough to reason over without re-reading all prose. */
function renderAssessments(
  assessments: SingleAssessment[],
  rubric: RubricConfig,
): string {
  const byId = new Map(rubric.parameters.map((p) => [p.id, p]))
  const order = { critical: 0, high: 1, moderate: 2, low: 3 } as const

  return [...assessments]
    .sort((a, b) => order[a.riskLevel] - order[b.riskLevel])
    .map((a) => {
      const parameter = byId.get(a.parameterId)
      const benchmark = parameter?.benchmark
        ? ` (in the published literature ${parameter.benchmark.yesPct}% of ${parameter.benchmark.n} studies reported this)`
        : ''
      const assumption = a.assumptionSurfaced
        ? `\n    unexamined assumption: ${a.assumptionSurfaced}`
        : ''
      return (
        `- ${a.parameterId}: ${a.verdict}, ${a.riskLevel} risk, ${a.confidence} confidence${benchmark}` +
        `\n    ${a.rationale}${assumption}` +
        (a.affectedGroups.length > 0 ? `\n    affects: ${a.affectedGroups.join(', ')}` : '')
      )
    })
    .join('\n')
}

/** All retrieved evidence, since synthesis is not scoped to one parameter. */
function renderAllEvidence(bundle: EvidenceBundle): string {
  const lines: string[] = []

  for (const record of bundle.records) {
    const observation = record.observation
    const indicator = getIndicator(record.indicatorKey)
    const name = indicator?.label.en ?? record.indicatorKey
    if (isMissing(observation)) continue

    if (observation.kind === 'categorical') {
      lines.push(
        `- ${name}: "${observation.value}" (${observation.provenance.year})` +
          `\n    cite as: ${record.indicatorKey}`,
      )
      continue
    }
    lines.push(
      `- ${name}: ${formatValue(observation.value)} ${observation.unit} ` +
        `(${observation.provenance.year}, ${observation.provenance.geoLevel})` +
        `\n    cite as: ${record.indicatorKey}`,
    )
  }

  for (const spread of bundle.spreads) {
    const values = spread.areas.map((a) => a.value)
    const min = Math.min(...values)
    const max = Math.max(...values)
    const lowest = spread.areas.find((a) => a.value === min)
    const highest = spread.areas.find((a) => a.value === max)
    lines.push(
      `- ${spread.indicatorName} across ${spread.areas.length} sub-national areas: ` +
        `lowest ${lowest?.areaName} ${formatValue(min)}, highest ${highest?.areaName} ${formatValue(max)}` +
        `\n    cite as: ${spread.indicatorKey}`,
    )
  }

  return lines.join('\n')
}

/**
 * Evidence limitations stated to the model, so recommendations do not rest on
 * data that cannot bear them. Computed, not inferred.
 */
export function renderQualityCaveats(
  summary: QualitySummary,
  bundle: EvidenceBundle,
): string {
  const caveats: string[] = []

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    caveats.push(
      `${bundle.subnationalUnavailableReason} Do not recommend anything that presumes ` +
        `sub-national data was analysed.`,
    )
  }
  if (summary.nationalProxies > 0) {
    caveats.push(
      `${summary.nationalProxies} of ${summary.total} indicators are national averages ` +
        `applied to a sub-national target area.`,
    )
  }
  if (summary.stale > 0 && summary.oldestYear !== null) {
    caveats.push(
      `${summary.stale} indicators are dated, the oldest from ${summary.oldestYear}.`,
    )
  }
  if (summary.proxies > 0) {
    caveats.push(
      `${summary.proxies} indicators are proxies — digital literacy, affordability and ` +
        `charging access are not measured directly by any open source.`,
    )
  }
  if (summary.missingRequired.length > 0) {
    caveats.push(
      `Required indicators that could not be retrieved: ${summary.missingRequired.join(', ')}.`,
    )
  }

  return caveats.length > 0
    ? caveats.map((c) => `- ${c}`).join('\n')
    : '- No material limitations in the retrieved evidence.'
}

export async function synthesise(
  rubric: RubricConfig,
  stage: ProjectStage,
  projectContext: string,
  assessments: SingleAssessment[],
  bundle: EvidenceBundle,
  summary: QualitySummary,
  language: Language,
): Promise<SynthesisResult> {
  const result = await completeJson(
    [
      { role: 'system', content: withOutputLanguage(SYNTHESIS_SYSTEM, language) },
      {
        role: 'user',
        content: synthesisUserPrompt({
          projectContext,
          assessmentSummary: renderAssessments(assessments, rubric),
          evidenceSummary: renderAllEvidence(bundle),
          qualityCaveats: renderQualityCaveats(summary, bundle),
          stage,
        }),
      },
    ],
    SynthesisSchema,
    { shapeHint: SYNTHESIS_SHAPE },
  )

  const guard = guardObject(result.data, buildAllowedValues(bundle))

  return {
    synthesis: result.data,
    numericFindings: guard.unsupported,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  }
}
