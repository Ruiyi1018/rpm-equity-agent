import { AppShell } from '@/components/app-shell'
import { RunProgress } from '@/components/run-progress'

export const dynamic = 'force-dynamic'

export default async function RunPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return (
    <AppShell active="/assess">
      <RunProgress runId={id} />
    </AppShell>
  )
}
