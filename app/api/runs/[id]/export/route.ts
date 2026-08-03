import { memoryRepository } from '@/lib/repo/runs'
import { renderReportHtml } from '@/lib/report/html'

/** Exports a completed report as a single self-contained HTML file. */

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const run = memoryRepository.get(id)

  if (!run) return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (!run.report) {
    return Response.json({ error: 'NOT_COMPLETE' }, { status: 409 })
  }

  const filename = `equity-assessment-${run.projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.html`

  return new Response(renderReportHtml(run.report), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
    },
  })
}
