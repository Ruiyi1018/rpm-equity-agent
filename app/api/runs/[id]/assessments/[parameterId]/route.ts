import { z } from 'zod'
import { getRepository } from '@/lib/repo'

/**
 * Edits one parameter assessment.
 *
 * Every AI judgement is editable, and every edit requires a stated reason: a
 * revision record without a reason is archaeology, not provenance. The original
 * machine verdict is preserved alongside the edit so a reader can see what
 * changed and why.
 */

export const runtime = 'nodejs'

const EditSchema = z.object({
  verdict: z.enum(['adequate', 'partial', 'inadequate', 'not_reported']).optional(),
  riskLevel: z.enum(['low', 'moderate', 'high', 'critical']).optional(),
  confidence: z.enum(['high', 'moderate', 'low']).optional(),
  rationale: z.string().min(10).optional(),
  assumptionSurfaced: z.string().nullable().optional(),
  /** Required. An edit with no stated reason is not auditable. */
  note: z.string().min(3),
  revisedBy: z.string().min(1).default('Reviewer'),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; parameterId: string }> },
) {
  const { id, parameterId } = await context.params
  const run = await getRepository().get(id)

  if (!run) return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (!run.report) return Response.json({ error: 'NOT_COMPLETE' }, { status: 409 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'INVALID_JSON' }, { status: 400 })
  }

  const parsed = EditSchema.safeParse(body)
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

  const { note, revisedBy, ...edits } = parsed.data
  const report = run.report
  const target = report.parameters.assessed.find((item) => item.parameterId === parameterId)

  if (!target) {
    return Response.json({ error: 'PARAMETER_NOT_FOUND' }, { status: 404 })
  }

  /** Record what actually changed, field by field, before mutating. */
  const changes: Array<{ field: string; before: string; after: string }> = []
  for (const [field, after] of Object.entries(edits)) {
    if (after === undefined) continue
    const before = target.assessment[field as keyof typeof target.assessment]
    const beforeText = before === null ? '(none)' : String(before)
    const afterText = after === null ? '(none)' : String(after)
    if (beforeText !== afterText) {
      changes.push({ field, before: beforeText, after: afterText })
    }
  }

  if (changes.length === 0) {
    return Response.json({ error: 'NO_CHANGES' }, { status: 400 })
  }

  Object.assign(target.assessment, edits)

  target.revisions.push({
    revisedAt: new Date().toISOString(),
    revisedBy,
    note,
    changes,
  })

  /**
   * Recompute the derived figures the edit affects. Leaving a stale verdict count
   * beside an edited verdict would make the report contradict itself.
   */
  const counts = { adequate: 0, partial: 0, inadequate: 0, not_reported: 0 }
  const risks = { low: 0, moderate: 0, high: 0, critical: 0 }
  for (const item of report.parameters.assessed) {
    counts[item.assessment.verdict] += 1
    risks[item.assessment.riskLevel] += 1
  }
  report.parameters.verdictCounts = counts
  report.riskAnalysis.riskCounts = risks
  report.riskAnalysis.highestRisk =
    (['critical', 'high', 'moderate', 'low'] as const).find((level) => risks[level] > 0) ?? null

  const assessedCount = report.parameters.assessed.length
  const notReported = counts.not_reported
  report.parameters.reportingCompleteness = {
    ...report.parameters.reportingCompleteness,
    assessed: assessedCount,
    reported: assessedCount - notReported,
    notReported,
    reportedPct:
      assessedCount === 0 ? 0 : Math.round(((assessedCount - notReported) / assessedCount) * 100),
  }

  report.riskAnalysis.surfacedAssumptions = report.parameters.assessed
    .filter((item) => item.assessment.assumptionSurfaced)
    .map((item) => ({
      parameterId: item.parameterId,
      assumption: item.assessment.assumptionSurfaced as string,
    }))

  await getRepository().updateReport(id, report)

  return Response.json({ parameterId, changes, revisions: target.revisions })
}
