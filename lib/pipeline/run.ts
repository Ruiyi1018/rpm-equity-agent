import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import type { IntakeForm, Language, StepKey } from '@/lib/domain/run'
import type { RubricConfig } from '@/lib/domain/rubric'
import { collectEvidence, indicatorNeeds } from '@/lib/evidence/collect'
import { assessParameters, buildProjectContext } from './assess-parameters'
import { parseProject } from './parse-project'
import { synthesise } from './synthesise'
import { buildReport, type Report } from '@/lib/report/build'

/**
 * Runs the whole assessment.
 *
 * Sequential by necessity — each step consumes the previous step's output — and
 * reports progress so the UI can show where it is rather than a spinner. Step
 * boundaries match `StepKey` so a persisted run can later resume mid-pipeline
 * without re-billing completed model calls.
 */

export type ProgressEvent = {
  step: StepKey
  status: 'started' | 'done' | 'failed'
  message: string
  /** Fraction complete within the step, when known. */
  detail?: string
}

export type RunInput = {
  form: IntakeForm
  language: Language
  pastedText?: string
  documentFileIds?: string[]
  rubric?: RubricConfig
}

export type RunOutcome = {
  report: Report
  inputTokens: number
  outputTokens: number
  elapsedMs: number
}

export async function runAssessment(
  input: RunInput,
  onProgress: (event: ProgressEvent) => void = () => {},
): Promise<RunOutcome> {
  const started = Date.now()
  const rubric = input.rubric ?? DEFAULT_RUBRIC
  const { form, language, pastedText, documentFileIds = [] } = input

  let inputTokens = 0
  let outputTokens = 0

  const emit = (
    step: StepKey,
    status: ProgressEvent['status'],
    message: string,
    detail?: string,
  ) => onProgress({ step, status, message, detail })

  /* --- Ingest --- */
  emit('ingest_inputs', 'started', 'Reading submitted material')
  const inputCount =
    1 + (pastedText?.trim() ? 1 : 0) + documentFileIds.length
  emit(
    'ingest_inputs',
    'done',
    `Read ${inputCount} input${inputCount === 1 ? '' : 's'}`,
    documentFileIds.length > 0
      ? `${documentFileIds.length} document(s) sent for text extraction`
      : undefined,
  )

  /* --- Parse --- */
  emit('parse_project', 'started', 'Interpreting the programme design')
  const availableKeys = [...indicatorNeeds(rubric).keys()]
  const parseResult = await parseProject(rubric, availableKeys, {
    form,
    pastedText,
    documentFileIds,
  }, language)
  inputTokens += parseResult.inputTokens
  outputTokens += parseResult.outputTokens
  const addressedCount = parseResult.parsed.parametersAddressed.length
  emit(
    'parse_project',
    'done',
    'Programme interpreted',
    `${addressedCount} of ${rubric.parameters.length} parameters addressed by the material`,
  )

  /* --- Plan which evidence to retrieve --- */
  emit('plan_evidence', 'started', 'Determining what contextual data is needed')
  /**
   * The rubric's needs are the floor; the parse may suggest more that are
   * relevant to this specific programme. Unknown keys are dropped rather than
   * attempted, so a hallucinated indicator name cannot break the fetch.
   */
  const suggested = parseResult.parsed.suggestedIndicatorKeys.filter((key) =>
    availableKeys.includes(key),
  )
  const indicatorKeys = [...new Set([...availableKeys, ...suggested])]
  emit('plan_evidence', 'done', `${indicatorKeys.length} indicators required`)

  /* --- Fetch evidence (no model) --- */
  emit('fetch_evidence', 'started', 'Retrieving data from official sources')
  const { bundle, summary } = await collectEvidence(rubric, {
    iso3: form.iso3,
    geoScope: form.geoScope,
    indicatorKeys,
  })
  emit(
    'fetch_evidence',
    'done',
    `Retrieved ${summary.usable} of ${summary.total} indicators`,
    bundle.spreads.length > 0
      ? `${bundle.spreads.length} sub-national comparisons available`
      : (bundle.subnationalUnavailableReason ?? undefined),
  )

  /* --- Assess data quality (no model) --- */
  emit('assess_evidence_quality', 'started', 'Checking data currency and applicability')
  const qualityNotes = [
    summary.stale > 0 ? `${summary.stale} dated` : null,
    summary.proxies > 0 ? `${summary.proxies} proxies` : null,
    summary.nationalProxies > 0 ? `${summary.nationalProxies} national-for-local` : null,
  ].filter((note): note is string => note !== null)
  emit(
    'assess_evidence_quality',
    'done',
    'Data quality assessed',
    qualityNotes.length > 0 ? qualityNotes.join(', ') : 'no material limitations',
  )

  /* --- Assess parameters --- */
  emit('assess_parameters', 'started', 'Assessing equity parameters')
  const assessment = await assessParameters(
    rubric,
    form.stage,
    parseResult.parsed,
    bundle,
    language,
    (done, total) =>
      emit('assess_parameters', 'started', 'Assessing equity parameters', `batch ${done}/${total}`),
  )
  inputTokens += assessment.inputTokens
  outputTokens += assessment.outputTokens

  if (assessment.assessments.length === 0) {
    emit('assess_parameters', 'failed', 'No parameters could be assessed')
    throw new Error(
      'No parameters could be assessed. This usually means the model provider is ' +
        'unreachable or the API key is invalid.',
    )
  }
  emit(
    'assess_parameters',
    'done',
    `${assessment.assessments.length} parameters assessed`,
    assessment.failedParameterIds.length > 0
      ? `${assessment.failedParameterIds.length} need manual review`
      : undefined,
  )

  /* --- Synthesise --- */
  emit('synthesise', 'started', 'Synthesising findings and recommendations')
  const projectContext = buildProjectContext(parseResult.parsed, bundle, form.stage)
  const synthesisResult = await synthesise(
    rubric,
    form.stage,
    projectContext,
    assessment.assessments,
    bundle,
    summary,
    language,
  )
  inputTokens += synthesisResult.inputTokens
  outputTokens += synthesisResult.outputTokens
  emit(
    'synthesise',
    'done',
    `${synthesisResult.synthesis.recommendations.length} recommendations produced`,
  )

  /* --- Assemble (no model) --- */
  emit('assemble_report', 'started', 'Assembling the report')
  const report = buildReport({
    rubric,
    form,
    language,
    parsed: parseResult.parsed,
    bundle,
    qualitySummary: summary,
    assessments: assessment.assessments,
    failedParameterIds: assessment.failedParameterIds,
    numericFindings: assessment.numericFindings,
    synthesis: synthesisResult.synthesis,
    synthesisNumericFindings: synthesisResult.numericFindings,
    usedDocuments: parseResult.usedDocuments,
    generatedAt: new Date().toISOString(),
  })
  emit('assemble_report', 'done', 'Report ready')

  return {
    report,
    inputTokens,
    outputTokens,
    elapsedMs: Date.now() - started,
  }
}
