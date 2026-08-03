import { memoryRepository } from '@/lib/repo/runs'
import { STEP_KEYS } from '@/lib/domain/run'

/** Run status and progress. Polled by the client while a run is in flight. */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const run = memoryRepository.get(id)

  if (!run) {
    return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
  }

  const doneSteps = new Set(
    run.events.filter((e) => e.status === 'done').map((e) => e.step),
  )

  return Response.json({
    id: run.id,
    status: run.status,
    projectName: run.projectName,
    countryName: run.countryName,
    createdAt: run.createdAt,
    events: run.events,
    /** Fraction of pipeline steps finished, for the progress indicator. */
    progressPct: Math.round((doneSteps.size / STEP_KEYS.length) * 100),
    error: run.error,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    elapsedMs: run.elapsedMs,
    report: run.report,
  })
}
