import { randomUUID } from 'node:crypto'
import { getCountry } from '@/lib/domain/countries'
import { IntakeFormSchema, LanguageSchema } from '@/lib/domain/run'
import { isConfigured } from '@/lib/llm/provider'
import { runAssessment } from '@/lib/pipeline/run'
import { memoryRepository } from '@/lib/repo/runs'
import { z } from 'zod'

/**
 * Starts an assessment.
 *
 * Returns a run id immediately and executes the pipeline in the background,
 * because a full run takes 60-90 seconds — well past what a browser request
 * should hold open. Progress is polled from /api/runs/[id].
 */

export const runtime = 'nodejs'
/** Longer than a typical run, for when this is deployed behind a function timeout. */
export const maxDuration = 300

const BodySchema = z.object({
  form: IntakeFormSchema,
  language: LanguageSchema,
  pastedText: z.string().optional(),
  documentFileIds: z.array(z.string()).optional(),
  documentUploadConsent: z.boolean().optional(),
})

export async function POST(request: Request) {
  if (!isConfigured()) {
    return Response.json(
      {
        error: 'NOT_CONFIGURED',
        message:
          'DASHSCOPE_API_KEY is not set. Add it to .env.local and restart the server.',
      },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'INVALID_JSON' }, { status: 400 })
  }

  const parsed = BodySchema.safeParse(body)
  if (!parsed.success) {
    return Response.json(
      {
        error: 'INVALID_BODY',
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
      { status: 400 },
    )
  }

  const { form, language, pastedText, documentFileIds = [] } = parsed.data

  /**
   * Consent is checked here rather than trusted from the client alone: documents
   * are sent to a third-party provider, so the server must not proceed without
   * it.
   */
  if (documentFileIds.length > 0 && !parsed.data.documentUploadConsent) {
    return Response.json(
      {
        error: 'CONSENT_REQUIRED',
        message: 'Document processing consent is required when documents are attached.',
      },
      { status: 400 },
    )
  }

  const id = randomUUID()
  const country = getCountry(form.iso3)

  memoryRepository.create({
    id,
    status: 'queued',
    projectName: form.projectName,
    iso3: form.iso3,
    countryName: country?.name ?? form.iso3,
    stage: form.stage,
    createdAt: new Date().toISOString(),
    report: null,
    error: null,
    inputTokens: 0,
    outputTokens: 0,
    elapsedMs: 0,
  })

  /**
   * Fire and forget. The promise is intentionally not awaited so the response
   * returns at once; failures are recorded on the run rather than thrown into a
   * request nobody is listening to.
   */
  void runAssessment({ form, language, pastedText, documentFileIds }, (event) => {
    memoryRepository.appendEvent(id, {
      step: event.step,
      status: event.status,
      message: event.message,
      detail: event.detail,
    })
  })
    .then((outcome) => memoryRepository.complete(id, outcome))
    .catch((error: unknown) => {
      memoryRepository.fail(
        id,
        error instanceof Error ? error.message : 'Assessment failed for an unknown reason',
      )
    })

  return Response.json({ runId: id }, { status: 202 })
}

export async function GET() {
  const runs = memoryRepository.list(20).map((run) => ({
    id: run.id,
    status: run.status,
    projectName: run.projectName,
    countryName: run.countryName,
    stage: run.stage,
    createdAt: run.createdAt,
    reportedPct: run.report?.parameters.reportingCompleteness.reportedPct ?? null,
    highestRisk: run.report?.riskAnalysis.highestRisk ?? null,
  }))
  return Response.json({ runs })
}
