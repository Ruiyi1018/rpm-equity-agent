import { z } from 'zod'
import type { EvidenceBundle } from '@/lib/domain/evidence'
import { isMissing, spreadStats } from '@/lib/domain/evidence'
import type { EquityParameter, ProjectStage, RubricConfig } from '@/lib/domain/rubric'
import { parametersForStage } from '@/lib/domain/rubric'
import { getIndicator } from '@/lib/evidence/catalogue'
import { completeJson } from '@/lib/llm/json'
import { buildAllowedValues, guardObject, type NumericFinding } from '@/lib/llm/numeric-guard'
import type { ParsedProject } from './parse-project'

/**
 * Assesses each equity parameter against the programme design and the retrieved
 * contextual evidence.
 *
 * Batched deliberately. Output length cannot be capped — setting `max_tokens`
 * with JSON mode risks truncating mid-object, and truncation is only detectable
 * after billing. Assessing all parameters in one call would routinely overflow,
 * so parameters are grouped into small batches and only the evidence each batch
 * needs is injected. That also keeps prompts cheap.
 */

/** Parameters per request. Small enough that output cannot plausibly truncate. */
const BATCH_SIZE = 3

const SingleAssessmentSchema = z.object({
  parameterId: z.string().min(1),
  verdict: z.enum(['adequate', 'partial', 'inadequate', 'not_reported']),
  riskLevel: z.enum(['low', 'moderate', 'high', 'critical']),
  confidence: z.enum(['high', 'moderate', 'low']),
  rationale: z.string().min(20),
  /** Required when the verdict is not_reported: the assumption made by silence. */
  assumptionSurfaced: z.string().nullable(),
  affectedGroups: z.array(z.string()),
  /** Indicator keys actually relied on, so citations can be rendered. */
  citedIndicatorKeys: z.array(z.string()),
  informationNeeded: z.string(),
})
export type SingleAssessment = z.infer<typeof SingleAssessmentSchema>

const BatchSchema = z.object({
  assessments: z.array(SingleAssessmentSchema).min(1),
})

const SHAPE_HINT = `{"assessments":[{
  "parameterId": "string (must match the id given)",
  "verdict": "adequate|partial|inadequate|not_reported",
  "riskLevel": "low|moderate|high|critical",
  "confidence": "high|moderate|low",
  "rationale": "string citing only supplied figures",
  "assumptionSurfaced": "string when verdict is not_reported, else null",
  "affectedGroups": ["string"],
  "citedIndicatorKeys": ["indicator_key"],
  "informationNeeded": "string"
}]}`

const SYSTEM = `You assess whether a remote patient monitoring programme is positioned to reach the people it intends to, given the conditions where it will run.

Non-negotiable rules:

1. NEVER state a figure that was not supplied to you. No estimates, no
   plausible-sounding percentages, no recalled statistics. If you need a number
   that is absent, say what is missing in "informationNeeded" instead.

2. "not_reported" is a FINDING, not a blank. Use it when the material simply does
   not address the parameter. Then "assumptionSurfaced" must name the specific
   unexamined assumption — e.g. "assumes participants own a smartphone and can
   operate a pairing flow unaided" — not a restatement that information is
   missing. This is the single most important output of the assessment.

3. Judge against the CONTEXT, not against good intentions. A programme requiring
   a smartphone is not adequate merely because it says it supports users; if the
   supplied data shows ownership or electricity access is low where it will
   operate, that is inadequate regardless of intent.

4. Risk reflects consequences for the excluded, not project inconvenience. If a
   design gap means the most affected people cannot participate, that is high or
   critical even if few are affected.

5. Confidence reflects the EVIDENCE, not your certainty of reasoning. National
   figures used for a sub-national target, dated data, or proxy indicators all
   lower confidence. Say so in the rationale.

6. Write for a health-programme reviewer, not for a machine. Refer to indicators
   by name in the prose ("rural population is 68%"), never by their internal key
   ("rural_population_pct = 67.7878807128255"). Round as the evidence is shown to
   you. Put the keys in "citedIndicatorKeys" instead.

Reply with JSON only.`

/**
 * Rounds a value to the precision it actually supports.
 *
 * Sources return full float precision — World Bank reports rural population as
 * 67.7878807128255. Injecting that verbatim leads the model to quote it verbatim,
 * producing prose like "rural_population_pct = 67.7878807128255 %" which implies
 * an accuracy the estimate does not have and reads badly in a report.
 *
 * The numeric guard tolerates rounding, so a model citing 67.8 against a stored
 * 67.7878 still validates.
 */
function formatValue(value: number): string {
  if (Number.isInteger(value)) return String(value)
  if (Math.abs(value) >= 1000) return value.toFixed(0)
  if (Math.abs(value) >= 10) return value.toFixed(1)
  return value.toFixed(2)
}

/** Evidence rendered for a batch, values shown exactly as retrieved. */
function renderEvidence(bundle: EvidenceBundle, indicatorKeys: string[]): string {
  const wanted = new Set(indicatorKeys)
  const lines: string[] = []

  for (const record of bundle.records) {
    if (!wanted.has(record.indicatorKey)) continue
    const indicator = getIndicator(record.indicatorKey)
    const name = indicator?.label.en ?? record.indicatorKey
    const observation = record.observation

    if (isMissing(observation)) {
      lines.push(`- ${name}: NOT AVAILABLE — ${observation.detail}`)
      continue
    }

    const flags =
      record.quality.flags.length > 0 ? ` [${record.quality.flags.join(', ')}]` : ''
    const caveat = record.quality.applicabilityNote
      ? `\n    caveat: ${record.quality.applicabilityNote}`
      : ''

    if (observation.kind === 'categorical') {
      lines.push(
        `- ${name}: "${observation.value}" ` +
          `(${observation.provenance.year}, ${observation.provenance.source})${flags}${caveat}` +
          `\n    cite as: ${record.indicatorKey}`,
      )
      continue
    }

    const interval =
      observation.low !== null && observation.high !== null
        ? ` (range ${formatValue(observation.low)}–${formatValue(observation.high)})`
        : ''
    lines.push(
      `- ${name}: ${formatValue(observation.value)} ${observation.unit}${interval} ` +
        `— ${observation.provenance.year}, ${observation.provenance.source}, ` +
        `${observation.provenance.geoLevel}${flags}${caveat}` +
        `\n    cite as: ${record.indicatorKey}`,
    )
  }

  for (const spread of bundle.spreads) {
    if (!wanted.has(spread.indicatorKey)) continue
    const stats = spreadStats(spread)
    lines.push(
      `- ${spread.indicatorName} ACROSS ${spread.areas.length} SUB-NATIONAL AREAS ` +
        `(${spread.surveyId}): lowest ${stats.min.areaName} ${formatValue(stats.min.value)}, ` +
        `highest ${stats.max.areaName} ${formatValue(stats.max.value)}, ` +
        `median ${formatValue(stats.median)}` +
        (stats.ratio !== null ? `, a ${stats.ratio.toFixed(1)}-fold spread` : '') +
        `\n    cite as: ${spread.indicatorKey}`,
    )
  }

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    lines.push(`- NOTE: ${bundle.subnationalUnavailableReason}`)
  }

  return lines.length > 0 ? lines.join('\n') : '(no contextual indicators for these parameters)'
}

function renderParameters(parameters: EquityParameter[], addressed: Set<string>): string {
  return parameters
    .map((parameter) => {
      const criteria = [
        `    adequate: ${parameter.criteria.adequate}`,
        `    partial: ${parameter.criteria.partial}`,
        `    inadequate: ${parameter.criteria.inadequate}`,
        `    not_reported: ${parameter.criteria.not_reported}`,
      ].join('\n')
      const silence = addressed.has(parameter.id)
        ? 'The submitted material addresses this in some form — judge whether adequately.'
        : 'The submitted material does NOT address this. Unless the context makes it ' +
          'irrelevant, the verdict is not_reported and you must name the assumption.'
      return `PARAMETER ${parameter.id}\n  Question: ${parameter.question.en}\n  ${silence}\n  Criteria:\n${criteria}`
    })
    .join('\n\n')
}

const STAGE_FRAMING: Record<ProjectStage, string> = {
  design:
    'The programme is at DESIGN stage, so recommendations can still change the design. ' +
    'Prioritise choices that are cheap to change now and expensive later.',
  pilot:
    'The programme is at PILOT stage. Focus on what the pilot should measure to test ' +
    'these assumptions before wider rollout.',
  running:
    'The programme is RUNNING. Focus on who may already be excluded and what should ' +
    'be monitored to detect it.',
  scaling:
    'The programme is SCALING UP. Focus on equity risks that grow with scale — a gap ' +
    'tolerable in a pilot may systematically exclude a population at scale.',
}

export type AssessmentBatchResult = {
  assessments: SingleAssessment[]
  /** Batches whose output could not be validated, reported not hidden. */
  failedParameterIds: string[]
  /** Figures with no evidentiary basis, per parameter. */
  numericFindings: Map<string, NumericFinding[]>
  inputTokens: number
  outputTokens: number
}

export async function assessParameters(
  rubric: RubricConfig,
  stage: ProjectStage,
  parsed: ParsedProject,
  bundle: EvidenceBundle,
): Promise<AssessmentBatchResult> {
  const parameters = parametersForStage(rubric, stage)
  const addressed = new Set(parsed.parametersAddressed)

  const assessments: SingleAssessment[] = []
  const failedParameterIds: string[] = []
  const numericFindings = new Map<string, NumericFinding[]>()
  let inputTokens = 0
  let outputTokens = 0

  const projectContext = [
    `Summary: ${parsed.summary}`,
    `Monitoring: ${parsed.monitoringDescription}`,
    `Target population: ${parsed.targetPopulation}`,
    parsed.explicitExclusions.length > 0
      ? `Explicitly excluded: ${parsed.explicitExclusions.join('; ')}`
      : 'Explicitly excluded: nothing stated',
    parsed.participantRequirements.length > 0
      ? `Required of participants: ${parsed.participantRequirements.join('; ')}`
      : null,
    parsed.providedSupports.length > 0
      ? `Provided by the programme: ${parsed.providedSupports.join('; ')}`
      : null,
    `Setting: ${bundle.countryName}`,
    STAGE_FRAMING[stage],
  ]
    .filter((line): line is string => line !== null)
    .join('\n')

  for (let i = 0; i < parameters.length; i += BATCH_SIZE) {
    const batch = parameters.slice(i, i + BATCH_SIZE)
    const indicatorKeys = [
      ...new Set(batch.flatMap((p) => p.evidenceNeeds.map((need) => need.indicatorKey))),
    ]

    const allowed = buildAllowedValues(bundle)

    try {
      const result = await completeJson(
        [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content:
              `PROGRAMME\n${projectContext}\n\n` +
              `CONTEXTUAL EVIDENCE — the only figures you may cite\n` +
              `${renderEvidence(bundle, indicatorKeys)}\n\n` +
              `ASSESS THESE ${batch.length} PARAMETERS\n\n` +
              `${renderParameters(batch, addressed)}`,
          },
        ],
        BatchSchema,
        { shapeHint: SHAPE_HINT },
      )
      inputTokens += result.inputTokens
      outputTokens += result.outputTokens

      /** Keep only ids we asked for: models occasionally invent an extra one. */
      const expected = new Set(batch.map((p) => p.id))
      for (const assessment of result.data.assessments) {
        if (!expected.has(assessment.parameterId)) continue

        const guard = guardObject(assessment, allowed)
        if (!guard.ok) numericFindings.set(assessment.parameterId, guard.unsupported)

        assessments.push(assessment)
        expected.delete(assessment.parameterId)
      }
      /** Anything the model skipped is a failure, not a silent omission. */
      failedParameterIds.push(...expected)
    } catch {
      /**
       * A failed batch is recorded so the limitations section can list which
       * parameters need manual review. Never substitute a fabricated verdict.
       */
      failedParameterIds.push(...batch.map((p) => p.id))
    }
  }

  return { assessments, failedParameterIds, numericFindings, inputTokens, outputTokens }
}
