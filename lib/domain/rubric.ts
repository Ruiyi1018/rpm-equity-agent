import { z } from 'zod'

/**
 * The evaluation rubric.
 *
 * Backbone = the 11 equity parameters from Abejirinde et al., npj Digital
 * Medicine 8:320 (2025), DOI 10.1038/s41746-025-01731-x, Table 1. That paper
 * analysed 119 RPM publications and called for exactly this tool:
 *
 *   "a validated, contextually relevant equity tool is needed... Such a tool
 *   may leverage the 11-equity parameters we have used here derived from
 *   PROGRESS-PLUS and DDoH."
 *
 * Everything downstream (evidence needs, assessments, report sections) derives
 * from this file.
 */

/** Verdict for a single parameter. Four levels, deliberately not a 0-5 score. */
export const VERDICTS = ['adequate', 'partial', 'inadequate', 'not_reported'] as const
export const VerdictSchema = z.enum(VERDICTS)
export type Verdict = z.infer<typeof VerdictSchema>

/**
 * `not_reported` is a FINDING, not a missing value. The paper's central result
 * is that 48% of datapoints were unknown — silence is where the unexamined
 * assumptions live. Never render this as a neutral blank.
 */
export const VERDICT_IS_FINDING: Record<Verdict, boolean> = {
  adequate: false,
  partial: false,
  inadequate: true,
  not_reported: true,
}

export const RISK_LEVELS = ['low', 'moderate', 'high', 'critical'] as const
export const RiskLevelSchema = z.enum(RISK_LEVELS)
export type RiskLevel = z.infer<typeof RiskLevelSchema>

/** How much the assessment itself can be trusted, given evidence quality. */
export const CONFIDENCE_LEVELS = ['high', 'moderate', 'low'] as const
export const ConfidenceSchema = z.enum(CONFIDENCE_LEVELS)
export type Confidence = z.infer<typeof ConfidenceSchema>

/**
 * PROGRESS-Plus (Cochrane) characteristics — the first of the paper's two
 * guiding frameworks.
 */
export const PROGRESS_PLUS = [
  'place_of_residence',
  'race_ethnicity_culture_language',
  'occupation',
  'gender_sex',
  'religion',
  'education',
  'socioeconomic_status',
  'social_capital',
  'plus_personal_characteristics',
  'plus_relationship_features',
  'plus_time_dependent',
] as const
export const ProgressPlusSchema = z.enum(PROGRESS_PLUS)

/**
 * Levels of influence in the Digital Determinants of Health framework
 * (Richardson et al.), the paper's second guiding framework. Mirrors the
 * socioecological model.
 */
export const DDOH_LEVELS = ['individual', 'interpersonal', 'community', 'societal'] as const
export const DdohLevelSchema = z.enum(DDOH_LEVELS)

/**
 * Fig. 2 of the paper maps each parameter onto DDoH levels and PROGRESS-Plus
 * characteristics — but Fig. 2 is a raster image, so the per-parameter
 * assignment cannot be extracted from the PDF text layer.
 *
 * We therefore ship these mappings as `unverified` and expose them in the admin
 * UI for a human to confirm against the figure. The report must not present an
 * unverified mapping as though it were sourced from the paper.
 */
export const MappingVerificationSchema = z.enum(['verified', 'unverified'])

export const FrameworkMappingSchema = z.object({
  progressPlus: z.array(ProgressPlusSchema),
  ddohLevels: z.array(DdohLevelSchema),
  /** Paper Fig. 2: 5 of 11 sit in the digital environment, 6 are cross-cutting. */
  ddohEnvironment: z.enum(['digital', 'sociocultural', 'cross_cutting']),
  verificationStatus: MappingVerificationSchema,
})
export type FrameworkMapping = z.infer<typeof FrameworkMappingSchema>

/**
 * Published benchmark from Table 1 — what share of the 119 reviewed papers
 * reported this parameter.
 *
 * `n` differs per parameter (119 for 9 of 11; geographic region = 128; older
 * adults = 187) because some studies contributed multiple datapoints. Hardcoding
 * a single n=119 would misstate two of eleven benchmarks, which is unacceptable
 * in a tool whose entire value proposition is citational discipline.
 */
export const BenchmarkSchema = z.object({
  n: z.number().int().positive(),
  yesCount: z.number().int().nonnegative(),
  yesPct: z.number().min(0).max(100),
  noCount: z.number().int().nonnegative(),
  noPct: z.number().min(0).max(100),
  unknownCount: z.number().int().nonnegative(),
  unknownPct: z.number().min(0).max(100),
})
export type Benchmark = z.infer<typeof BenchmarkSchema>

/**
 * An external indicator this parameter wants in order to be assessed in
 * context. `indicatorKey` must resolve against lib/evidence/catalogue.ts —
 * enforced when a rubric version is saved, not at read time.
 */
export const EvidenceNeedSchema = z.object({
  indicatorKey: z.string().min(1),
  /** Why this parameter needs this number — shown in the evidence table. */
  rationale: z.string().min(1),
  /** If absent, the parameter can still be assessed but confidence drops. */
  required: z.boolean().default(false),
})
export type EvidenceNeed = z.infer<typeof EvidenceNeedSchema>

/** Human-readable criteria for each of the four verdicts. */
export const VerdictCriteriaSchema = z.object({
  adequate: z.string().min(1),
  partial: z.string().min(1),
  inadequate: z.string().min(1),
  not_reported: z.string().min(1),
})

export const ProjectStageSchema = z.enum(['design', 'pilot', 'running', 'scaling'])
export type ProjectStage = z.infer<typeof ProjectStageSchema>

export const EquityParameterSchema = z.object({
  /** Stable slug. Referenced by assessments; changing it breaks history. */
  id: z.string().regex(/^[a-z0-9_]+$/),
  /** 1-11 for the paper's parameters; null for locally added extensions. */
  paperNumber: z.number().int().min(1).max(11).nullable(),
  label: z.object({ en: z.string().min(1), zh: z.string().min(1) }),
  /** Verbatim wording from Table 1 where applicable — do not paraphrase. */
  paperWording: z.string().nullable(),
  question: z.object({ en: z.string().min(1), zh: z.string().min(1) }),
  group: z.string().min(1),
  mapping: FrameworkMappingSchema,
  benchmark: BenchmarkSchema.nullable(),
  evidenceNeeds: z.array(EvidenceNeedSchema),
  criteria: VerdictCriteriaSchema,
  /**
   * Stages where this parameter is a priority. The paper explicitly warns that
   * requiring all 11 of every project is unrealistic: "studies that are
   * intentionally scoped to be narrow in nature by design do not need to
   * address all 11 parameters before being considered equity-promoting."
   */
  priorityStages: z.array(ProjectStageSchema),
  enabled: z.boolean().default(true),
})
export type EquityParameter = z.infer<typeof EquityParameterSchema>

export const ParameterGroupSchema = z.object({
  id: z.string().min(1),
  label: z.object({ en: z.string().min(1), zh: z.string().min(1) }),
  order: z.number().int(),
})
export type ParameterGroup = z.infer<typeof ParameterGroupSchema>

export const RubricConfigSchema = z
  .object({
    /** Bumped by the admin UI on each save; history is kept in rubric_versions. */
    version: z.string().min(1),
    source: z.object({
      citation: z.string().min(1),
      doi: z.string().min(1),
      studiesReviewed: z.number().int().positive(),
    }),
    groups: z.array(ParameterGroupSchema).min(1),
    parameters: z.array(EquityParameterSchema).min(1),
  })
  .superRefine((cfg, ctx) => {
    const ids = new Set<string>()
    for (const [i, p] of cfg.parameters.entries()) {
      if (ids.has(p.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['parameters', i, 'id'],
          message: `duplicate parameter id "${p.id}"`,
        })
      }
      ids.add(p.id)
    }

    const groupIds = new Set(cfg.groups.map((g) => g.id))
    for (const [i, p] of cfg.parameters.entries()) {
      if (!groupIds.has(p.group)) {
        ctx.addIssue({
          code: 'custom',
          path: ['parameters', i, 'group'],
          message: `unknown group "${p.group}"`,
        })
      }
    }
  })
export type RubricConfig = z.infer<typeof RubricConfigSchema>

export function activeParameters(cfg: RubricConfig): EquityParameter[] {
  return cfg.parameters.filter((p) => p.enabled)
}

/**
 * Parameters to foreground for a given stage. Falls back to all enabled
 * parameters so a stage with no explicit priorities still gets a full
 * assessment rather than an empty report.
 */
export function parametersForStage(cfg: RubricConfig, stage: ProjectStage): EquityParameter[] {
  const active = activeParameters(cfg)
  const prioritised = active.filter((p) => p.priorityStages.includes(stage))
  return prioritised.length > 0 ? prioritised : active
}

/** Compares a verdict against the published state of the field. */
export function benchmarkComparison(
  verdict: Verdict,
  benchmark: Benchmark | null,
): { betterThanField: boolean; fieldYesPct: number } | null {
  if (!benchmark) return null
  const projectSaysYes = verdict === 'adequate' || verdict === 'partial'
  return {
    betterThanField: projectSaysYes,
    fieldYesPct: benchmark.yesPct,
  }
}
