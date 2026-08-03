import { AppShell, PageHeading } from '@/components/app-shell'
import { getActiveRubric } from '@/lib/repo/rubric'
import { RubricEditor } from '@/components/rubric-editor'

/**
 * Rubric editor.
 *
 * Protected by the same session as the rest of the app (the proxy already
 * gates every page; there is no separate admin role — kept simple).
 *
 * The rubric is a deeply nested object; a field-by-field form would be large and
 * still could not express the cross-references validateRubric() checks. So this
 * is a validated JSON editor: edit the whole config, and the save path enforces
 * schema, indicator resolution, version bump, and id stability — returning
 * precise issue paths on failure.
 */

export const dynamic = 'force-dynamic'

export default async function AdminRubricPage() {
  const rubric = await getActiveRubric()

  return (
    <AppShell active="/rubric">
      <PageHeading
        title="Edit framework"
        subtitle="Publish a new rubric version. On save it is validated against the schema and
          the indicator catalogue; the version must change so historical assessments stay
          reproducible, and parameter ids cannot be removed or renamed (disable a parameter
          with enabled:false instead)."
      />
      <RubricEditor initial={JSON.stringify(rubric, null, 2)} />
    </AppShell>
  )
}
