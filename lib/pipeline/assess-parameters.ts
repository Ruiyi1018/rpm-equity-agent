import { z } from 'zod'
import type { EvidenceBundle } from '@/lib/domain/evidence'
import type { EquityParameter, ProjectStage, RubricConfig } from '@/lib/domain/rubric'
import { parametersForStage } from '@/lib/domain/rubric'
import type { Language } from '@/lib/domain/run'
import { completeJson } from '@/lib/llm/json'
import { buildAllowedValues, guardObject, type NumericFinding } from '@/lib/llm/numeric-guard'
import {
  ASSESS_SHAPE,
  ASSESS_SYSTEM,
  assessUserPrompt,
  renderEvidence,
  renderParameters,
  STAGE_FRAMING,
} from '@/lib/llm/prompts/assess'
import { withOutputLanguage } from '@/lib/llm/prompts/language'
import type { ParsedProject } from './parse-project'

/**
 * Assesses each equity parameter against the programme design and the retrieved
 * contextual evidence.
 *
 * Batched deliberately. Output length cannot be capped — setting `max_tokens`
 * with JSON mode risks truncating mid-object, and truncation is only detectable
 * after billing. Assessing every parameter in one call would routinely overflow,
 * so parameters are grouped into small batches with only the evidence each batch
 * needs. Prompt text lives in lib/llm/prompts/assess.ts.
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

export type AssessmentBatchResult = {
  assessments: SingleAssessment[]
  /** Batches whose output could not be validated — reported, not hidden. */
  failedParameterIds: string[]
  /** Figures with no evidentiary basis, per parameter. */
  numericFindings: Map<string, NumericFinding[]>
  inputTokens: number
  outputTokens: number
}

/** Programme description shared by every batch. */
export function buildProjectContext(
  parsed: ParsedProject,
  bundle: EvidenceBundle,
  stage: ProjectStage,
): string {
  return [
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
}

export async function assessParameters(
  rubric: RubricConfig,
  stage: ProjectStage,
  parsed: ParsedProject,
  bundle: EvidenceBundle,
  language: Language,
  onProgress?: (done: number, total: number) => void,
): Promise<AssessmentBatchResult> {
  const parameters = parametersForStage(rubric, stage)
  const addressed = new Set(parsed.parametersAddressed)
  const projectContext = buildProjectContext(parsed, bundle, stage)
  const allowed = buildAllowedValues(bundle)
  const system = withOutputLanguage(ASSESS_SYSTEM, language)

  const batches: EquityParameter[][] = []
  for (let i = 0; i < parameters.length; i += BATCH_SIZE) {
    batches.push(parameters.slice(i, i + BATCH_SIZE))
  }

  /** One batch's contribution to the merged result. */
  type BatchOutcome = {
    assessments: SingleAssessment[]
    failedParameterIds: string[]
    numericFindings: [string, NumericFinding[]][]
    inputTokens: number
    outputTokens: number
  }

  /**
   * Batches are independent, so they run concurrently rather than one after
   * another — the assessment step dominates wall-clock, and serialising it is
   * the difference between fitting a serverless timeout and not. Each batch
   * returns its own outcome; results are merged in batch order afterwards so the
   * assessment ordering stays deterministic regardless of completion order.
   */
  let completed = 0
  const runBatch = async (batch: EquityParameter[]): Promise<BatchOutcome> => {
    const indicatorKeys = [
      ...new Set(batch.flatMap((p) => p.evidenceNeeds.map((need) => need.indicatorKey))),
    ]
    const outcome: BatchOutcome = {
      assessments: [],
      failedParameterIds: [],
      numericFindings: [],
      inputTokens: 0,
      outputTokens: 0,
    }

    try {
      const result = await completeJson(
        [
          { role: 'system', content: system },
          {
            role: 'user',
            content: assessUserPrompt({
              projectContext,
              evidence: renderEvidence(bundle, indicatorKeys),
              parameters: renderParameters(batch, addressed, language),
              batchSize: batch.length,
            }),
          },
        ],
        BatchSchema,
        { shapeHint: ASSESS_SHAPE },
      )
      outcome.inputTokens = result.inputTokens
      outcome.outputTokens = result.outputTokens

      /** Keep only ids we asked for: models occasionally invent an extra one. */
      const expected = new Set(batch.map((p) => p.id))
      for (const assessment of result.data.assessments) {
        if (!expected.has(assessment.parameterId)) continue

        const guard = guardObject(assessment, allowed)
        if (!guard.ok) outcome.numericFindings.push([assessment.parameterId, guard.unsupported])

        outcome.assessments.push(assessment)
        expected.delete(assessment.parameterId)
      }
      /** Anything the model skipped is a failure, not a silent omission. */
      outcome.failedParameterIds.push(...expected)
    } catch {
      /**
       * A failed batch is recorded so the limitations section can list which
       * parameters need manual review. Never substitute a fabricated verdict.
       */
      outcome.failedParameterIds.push(...batch.map((p) => p.id))
    }

    onProgress?.(++completed, batches.length)
    return outcome
  }

  const outcomes = await Promise.all(batches.map(runBatch))

  /* Merge in batch order so assessment ordering does not depend on timing. */
  const assessments: SingleAssessment[] = []
  const failedParameterIds: string[] = []
  const numericFindings = new Map<string, NumericFinding[]>()
  let inputTokens = 0
  let outputTokens = 0
  for (const outcome of outcomes) {
    assessments.push(...outcome.assessments)
    failedParameterIds.push(...outcome.failedParameterIds)
    for (const [id, findings] of outcome.numericFindings) numericFindings.set(id, findings)
    inputTokens += outcome.inputTokens
    outputTokens += outcome.outputTokens
  }

  return { assessments, failedParameterIds, numericFindings, inputTokens, outputTokens }
}
