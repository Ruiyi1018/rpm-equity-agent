import { z } from 'zod'
import { ProjectStageSchema } from './rubric'

/** The intake form, the run state machine, and the report shape. */

export const LanguageSchema = z.enum(['zh', 'en'])
export type Language = z.infer<typeof LanguageSchema>

export const GEO_SCOPES = ['national', 'subnational', 'city', 'rural_area'] as const
export const GeoScopeSchema = z.enum(GEO_SCOPES)
export type GeoScope = z.infer<typeof GeoScopeSchema>

/**
 * The structured form. Mirrors the user's spec: country/region, disease and
 * monitoring scenario, target population, expected scale, device and network
 * requirements, whether devices/training/support are provided, data upload and
 * clinical response workflow, and project stage.
 */
export const IntakeFormSchema = z.object({
  projectName: z.string().min(1),

  /** ISO 3166-1 alpha-3. Drives every external lookup. */
  iso3: z.string().length(3).regex(/^[A-Z]{3}$/),
  /** Free-text region/city as the user wrote it, e.g. "Kisumu County". */
  regionName: z.string(),
  geoScope: GeoScopeSchema,

  diseaseFocus: z.array(z.string()).min(1),
  monitoringScenario: z.string().min(1),

  targetPopulation: z.string().min(1),
  /** Optional structured hints; the model also infers from free text. */
  targetsOlderAdults: z.boolean(),
  targetsRuralPopulation: z.boolean(),
  targetsLowIncomePopulation: z.boolean(),

  expectedCoverage: z.string(),

  /** Device and connectivity requirements imposed on the participant. */
  devicesRequired: z.array(z.string()),
  requiresSmartphone: z.boolean(),
  requiresHomeInternet: z.boolean(),
  offlineCapable: z.boolean(),

  devicesProvided: z.boolean(),
  trainingProvided: z.boolean(),
  technicalSupportProvided: z.boolean(),

  dataUploadWorkflow: z.string(),
  clinicalResponseWorkflow: z.string(),

  /** Participants' access to their own data — paper parameter 9 (30%). */
  participantsCanAccessOwnData: z.boolean().nullable(),

  languagesSupported: z.array(z.string()),

  stage: ProjectStageSchema,
})
export type IntakeForm = z.infer<typeof IntakeFormSchema>

export const INPUT_KINDS = ['form', 'pasted_text', 'document'] as const
export const InputKindSchema = z.enum(INPUT_KINDS)
export type InputKind = z.infer<typeof InputKindSchema>

export const RunInputSchema = z.object({
  id: z.string().min(1),
  kind: InputKindSchema,
  /** Original filename for documents; null otherwise. */
  filename: z.string().nullable(),
  /** Supabase Storage path for documents; null otherwise. */
  storagePath: z.string().nullable(),
  /** DashScope file id once uploaded, referenced as fileid://{id}. */
  providerFileId: z.string().nullable(),
  /** Inline content for pasted text. */
  text: z.string().nullable(),
  byteSize: z.number().int().nonnegative().nullable(),
  createdAt: z.string().datetime(),
})
export type RunInput = z.infer<typeof RunInputSchema>

/**
 * Pipeline steps, in dependency order. Persisted as rows so a run survives a
 * process restart or a serverless timeout, and so a completed step is never
 * re-executed (which would double-bill the LLM).
 */
export const STEP_KEYS = [
  /** Read documents and pasted text into a normalised project description. */
  'ingest_inputs',
  /** LLM: parse project design and target population. */
  'parse_project',
  /** LLM: derive the external-data requirement list for THIS project. */
  'plan_evidence',
  /** No LLM: fetch from World Bank / WHO GHO / DHS. */
  'fetch_evidence',
  /** No LLM: staleness, proxy and coverage assessment. */
  'assess_evidence_quality',
  /** LLM, batched: verdict + risk per equity parameter. */
  'assess_parameters',
  /** LLM: cross-cutting synthesis and prioritised recommendations. */
  'synthesise',
  /** No LLM: assemble the seven report sections. */
  'assemble_report',
] as const
export const StepKeySchema = z.enum(STEP_KEYS)
export type StepKey = z.infer<typeof StepKeySchema>

export const STEP_DEPENDENCIES: Record<StepKey, readonly StepKey[]> = {
  ingest_inputs: [],
  parse_project: ['ingest_inputs'],
  plan_evidence: ['parse_project'],
  fetch_evidence: ['plan_evidence'],
  assess_evidence_quality: ['fetch_evidence'],
  assess_parameters: ['assess_evidence_quality'],
  synthesise: ['assess_parameters'],
  assemble_report: ['synthesise'],
}

/** Steps that spend tokens — used for budgeting and for cost display. */
export const LLM_STEPS: ReadonlySet<StepKey> = new Set<StepKey>([
  'parse_project',
  'plan_evidence',
  'assess_parameters',
  'synthesise',
])

export const STEP_STATUSES = ['pending', 'leased', 'done', 'failed', 'skipped'] as const
export const StepStatusSchema = z.enum(STEP_STATUSES)
export type StepStatus = z.infer<typeof StepStatusSchema>

export const RunStepSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  stepKey: StepKeySchema,
  status: StepStatusSchema,
  /** Monotonic per run; the SSE cursor so a reconnect resumes cleanly. */
  seq: z.number().int().nonnegative(),
  attempt: z.number().int().nonnegative(),
  /** Lease expiry; a step past this can be reclaimed by another worker. */
  leaseExpiresAt: z.string().datetime().nullable(),
  startedAt: z.string().datetime().nullable(),
  finishedAt: z.string().datetime().nullable(),
  /** User-facing progress line, already localised by the caller. */
  message: z.string().nullable(),
  error: z.string().nullable(),
  /** Output tokens attributed to this step, for budget accounting. */
  outputTokens: z.number().int().nonnegative().nullable(),
})
export type RunStep = z.infer<typeof RunStepSchema>

export const RUN_STATUSES = ['queued', 'running', 'complete', 'failed', 'cancelled'] as const
export const RunStatusSchema = z.enum(RUN_STATUSES)
export type RunStatus = z.infer<typeof RunStatusSchema>

export const RunSchema = z.object({
  id: z.string().min(1),
  status: RunStatusSchema,
  form: IntakeFormSchema,
  /** Report prose language. UI chrome is bilingual; the body is not. */
  reportLanguage: LanguageSchema,
  /** Rubric version used, so a historical run stays reproducible. */
  rubricVersion: z.string().min(1),
  /** Consent for sending uploaded documents to the model provider. */
  documentUploadConsent: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  error: z.string().nullable(),
})
export type Run = z.infer<typeof RunSchema>

export const RunSummarySchema = RunSchema.pick({
  id: true,
  status: true,
  reportLanguage: true,
  createdAt: true,
}).extend({
  projectName: z.string(),
  iso3: z.string(),
  countryName: z.string(),
  stage: ProjectStageSchema,
  reportedPct: z.number().nullable(),
  highestRisk: z.string().nullable(),
})
export type RunSummary = z.infer<typeof RunSummarySchema>

/**
 * Pure step selection. Returns every step whose dependencies are satisfied and
 * which is not yet done — callers may execute them concurrently.
 */
export function nextSteps(steps: RunStep[]): StepKey[] {
  const byKey = new Map(steps.map((s) => [s.stepKey, s]))
  const ready: StepKey[] = []

  for (const key of STEP_KEYS) {
    const step = byKey.get(key)
    if (!step || step.status === 'done' || step.status === 'skipped') continue
    if (step.status === 'leased' || step.status === 'failed') continue

    const depsMet = STEP_DEPENDENCIES[key].every((dep) => {
      const d = byKey.get(dep)
      return d?.status === 'done' || d?.status === 'skipped'
    })
    if (depsMet) ready.push(key)
  }
  return ready
}

export function runStatusFrom(steps: RunStep[]): RunStatus {
  if (steps.some((s) => s.status === 'failed')) return 'failed'
  if (steps.every((s) => s.status === 'done' || s.status === 'skipped')) return 'complete'
  if (steps.some((s) => s.status === 'leased' || s.status === 'done')) return 'running'
  return 'queued'
}

export function progressPct(steps: RunStep[]): number {
  if (steps.length === 0) return 0
  const done = steps.filter((s) => s.status === 'done' || s.status === 'skipped').length
  return Math.round((done / steps.length) * 100)
}
