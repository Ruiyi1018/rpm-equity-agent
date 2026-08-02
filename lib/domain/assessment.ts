import { z } from 'zod'
import { ConfidenceSchema, RiskLevelSchema, VerdictSchema } from './rubric'

/**
 * The output of evaluating one equity parameter, plus the human revision trail.
 *
 * Every AI judgement here is editable by a person, and every edit is recorded
 * with a required reason. A revision record without a reason is archaeology,
 * not provenance.
 */

/** A pointer from a claim back to the evidence that licenses it. */
export const CitationSchema = z.object({
  /** Catalogue key of the cited indicator, or the spread's indicator key. */
  indicatorKey: z.string().min(1),
  /** Which evidence record, so the report can deep-link the exact row. */
  evidenceId: z.string().nullable(),
})
export type Citation = z.infer<typeof CitationSchema>

export const RECOMMENDATION_PRIORITIES = [
  'immediate',
  'before_launch',
  'monitor_during_implementation',
  'later_optimisation',
] as const
export const RecommendationPrioritySchema = z.enum(RECOMMENDATION_PRIORITIES)
export type RecommendationPriority = z.infer<typeof RecommendationPrioritySchema>

export const RecommendationSchema = z.object({
  id: z.string().min(1),
  priority: RecommendationPrioritySchema,
  /** Parameter this arises from. Null for cross-cutting recommendations. */
  parameterId: z.string().nullable(),
  /** The risk being addressed. */
  risk: z.string().min(1),
  /** Who is harmed if it is not addressed. */
  affectedGroups: z.array(z.string()),
  /** The proposed measure. */
  measure: z.string().min(1),
  /** What the team would need to find out to act on this. */
  informationNeeded: z.string(),
  /** Evidence basis. Empty is allowed but must be visibly flagged. */
  citations: z.array(CitationSchema),
})
export type Recommendation = z.infer<typeof RecommendationSchema>

/** One edit to an AI judgement. */
export const RevisionSchema = z.object({
  id: z.string().min(1),
  revisedAt: z.string().datetime(),
  /** No user accounts, so this is a free-text attribution. */
  revisedBy: z.string().min(1),
  /** Required. An edit without a stated reason is not auditable. */
  note: z.string().min(1),
  /** Field-level before/after, JSON-encoded for heterogeneous values. */
  changes: z.array(
    z.object({
      field: z.string().min(1),
      before: z.string(),
      after: z.string(),
    }),
  ),
})
export type Revision = z.infer<typeof RevisionSchema>

export const ParameterAssessmentSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  parameterId: z.string().min(1),

  verdict: VerdictSchema,
  riskLevel: RiskLevelSchema,
  confidence: ConfidenceSchema,

  /** Why this verdict, in prose, citing only injected evidence. */
  rationale: z.string().min(1),

  /**
   * The unexamined assumption this parameter's silence implies — the paper's
   * core contribution. Populated when the verdict is `not_reported`:
   * "the project assumes participants have smartphone access".
   */
  assumptionSurfaced: z.string().nullable(),

  affectedGroups: z.array(z.string()),
  citations: z.array(CitationSchema),

  /** What the project team would need to supply to resolve a `not_reported`. */
  informationNeeded: z.string(),

  /** True once a human has edited any field. Shown as a badge in the report. */
  humanEdited: z.boolean().default(false),
  /** Optimistic-concurrency token; blind overwrites are rejected. */
  version: z.number().int().nonnegative().default(0),
  revisions: z.array(RevisionSchema).default([]),

  generatedAt: z.string().datetime(),
})
export type ParameterAssessment = z.infer<typeof ParameterAssessmentSchema>

/** Fields a human may edit. Everything else is machine-owned. */
export const AssessmentEditSchema = z.object({
  verdict: VerdictSchema.optional(),
  riskLevel: RiskLevelSchema.optional(),
  confidence: ConfidenceSchema.optional(),
  rationale: z.string().min(1).optional(),
  assumptionSurfaced: z.string().nullable().optional(),
  affectedGroups: z.array(z.string()).optional(),
  informationNeeded: z.string().optional(),
  /** Required: the reason for the edit. */
  note: z.string().min(1),
})
export type AssessmentEdit = z.infer<typeof AssessmentEditSchema>

/** Ordering for display and for picking the headline risk. */
const RISK_RANK = { low: 0, moderate: 1, high: 2, critical: 3 } as const

export function highestRisk(
  assessments: ParameterAssessment[],
): ParameterAssessment | undefined {
  return assessments.reduce<ParameterAssessment | undefined>((worst, a) => {
    if (!worst) return a
    return RISK_RANK[a.riskLevel] > RISK_RANK[worst.riskLevel] ? a : worst
  }, undefined)
}

/**
 * Share of assessed parameters where the project actually reported something.
 *
 * This is the project's analogue of the paper's completeness measure: across
 * 119 studies the average was 28% yes / 24% no / 48% unknown. Reported as a
 * percentage because it is a count, not a quality score — deliberately the only
 * quantitative headline in the report.
 */
export function reportingCompleteness(assessments: ParameterAssessment[]): {
  assessed: number
  reported: number
  notReported: number
  reportedPct: number
} {
  const assessed = assessments.length
  const notReported = assessments.filter((a) => a.verdict === 'not_reported').length
  const reported = assessed - notReported
  return {
    assessed,
    reported,
    notReported,
    reportedPct: assessed === 0 ? 0 : Math.round((reported / assessed) * 100),
  }
}

export function countByVerdict(
  assessments: ParameterAssessment[],
): Record<'adequate' | 'partial' | 'inadequate' | 'not_reported', number> {
  const counts = { adequate: 0, partial: 0, inadequate: 0, not_reported: 0 }
  for (const a of assessments) counts[a.verdict] += 1
  return counts
}

/** Recommendations grouped in the order the report presents them. */
export function groupRecommendations(
  recs: Recommendation[],
): Array<{ priority: RecommendationPriority; items: Recommendation[] }> {
  return RECOMMENDATION_PRIORITIES.map((priority) => ({
    priority,
    items: recs.filter((r) => r.priority === priority),
  })).filter((g) => g.items.length > 0)
}
