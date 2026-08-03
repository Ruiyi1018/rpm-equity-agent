import { AppShell, PageHeading } from '@/components/app-shell'
import { IntakeFormView } from '@/components/intake-form'
import { isConfigured } from '@/lib/llm/provider'

export default function AssessPage() {
  const configured = isConfigured()

  return (
    <AppShell active="/assess">
      <PageHeading
        title="New assessment"
        subtitle="Describe a remote patient monitoring programme. The assessment retrieves
          population, connectivity, health-system and policy data for the implementation
          setting, then evaluates the design against those conditions rather than against
          its stated intent."
      />

      {configured ? (
        <IntakeFormView />
      ) : (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">Model provider not configured.</p>
          <p className="mt-1">
            Set <code className="font-mono text-xs">DASHSCOPE_API_KEY</code> in{' '}
            <code className="font-mono text-xs">.env.local</code> and restart the server.
            The country context page works without it.
          </p>
        </div>
      )}
    </AppShell>
  )
}
