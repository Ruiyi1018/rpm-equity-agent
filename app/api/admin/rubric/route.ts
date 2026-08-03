import { getActiveRubric, getRubricRepository } from '@/lib/repo/rubric'
import { validateRubric } from '@/lib/domain/default-rubric'

/**
 * Publishes an edited rubric.
 *
 * Guards, in order:
 *  1. validateRubric() — schema + every evidenceNeed resolving to a real
 *     indicator. Failure returns 422 with the issue list.
 *  2. Version must differ from the active one, so history stays addressable.
 *  3. Parameter ids are a STABLE reference (Run.rubricVersion links a historical
 *     assessment to its rubric). Removing an id that the active rubric had is
 *     rejected — renaming would silently sever that link.
 */
export const runtime = 'nodejs'

export async function GET() {
  // The current editable rubric, for the editor to load.
  return Response.json({ rubric: await getActiveRubric() })
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'INVALID_JSON' }, { status: 400 })
  }

  const result = validateRubric(body)
  if (!result.ok) {
    return Response.json({ error: 'INVALID_RUBRIC', issues: result.issues }, { status: 422 })
  }
  const next = result.config

  const active = await getActiveRubric()
  if (next.version === active.version) {
    return Response.json(
      {
        error: 'VERSION_UNCHANGED',
        issues: [
          {
            path: 'version',
            message: `version "${next.version}" is already published — bump it so historical runs stay reproducible`,
          },
        ],
      },
      { status: 422 },
    )
  }

  const nextIds = new Set(next.parameters.map((p) => p.id))
  const dropped = active.parameters.map((p) => p.id).filter((id) => !nextIds.has(id))
  if (dropped.length > 0) {
    return Response.json(
      {
        error: 'PARAMETER_ID_REMOVED',
        issues: dropped.map((id) => ({
          path: 'parameters',
          message: `parameter id "${id}" was removed or renamed — ids are stable references. Set enabled:false to retire it instead.`,
        })),
      },
      { status: 422 },
    )
  }

  await getRubricRepository().publish(next)
  return Response.json({ ok: true, version: next.version })
}
