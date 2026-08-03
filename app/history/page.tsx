import Link from 'next/link'
import { AppShell, PageHeading } from '@/components/app-shell'
import { getRepository } from '@/lib/repo'

/**
 * Past assessments.
 *
 * States plainly that runs are held in memory. A history page that silently loses
 * entries on restart would be worse than one that says so.
 */

export const dynamic = 'force-dynamic'

const RISK_STYLE: Record<string, string> = {
  low: 'text-slate-600',
  moderate: 'text-amber-700',
  high: 'text-orange-700',
  critical: 'text-red-700',
}

export default async function HistoryPage() {
  const runs = await getRepository().list(30)

  return (
    <AppShell active="/history">
      <PageHeading
        title="Past assessments"
        subtitle="Assessments from this server session. Runs are held in memory and are lost
          when the server restarts — export any report you want to keep."
      />

      {runs.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No assessments yet.{' '}
          <Link href="/assess" className="underline hover:text-slate-900">
            Run one
          </Link>
          .
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left">
                <th className="px-3 py-2 font-medium text-slate-700">Programme</th>
                <th className="px-3 py-2 font-medium text-slate-700">Setting</th>
                <th className="px-3 py-2 font-medium text-slate-700">Stage</th>
                <th className="px-3 py-2 font-medium text-slate-700">Completeness</th>
                <th className="px-3 py-2 font-medium text-slate-700">Highest risk</th>
                <th className="px-3 py-2 font-medium text-slate-700">Run</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2">
                    <Link
                      href={`/runs/${run.id}`}
                      className="font-medium text-slate-800 underline hover:text-slate-950"
                    >
                      {run.projectName}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{run.countryName}</td>
                  <td className="px-3 py-2 text-slate-600">{run.stage}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-700">
                    {run.report
                      ? `${run.report.parameters.reportingCompleteness.reportedPct}%`
                      : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {run.report?.riskAnalysis.highestRisk ? (
                      <span
                        className={`font-medium ${
                          RISK_STYLE[run.report.riskAnalysis.highestRisk] ?? 'text-slate-600'
                        }`}
                      >
                        {run.report.riskAnalysis.highestRisk}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-500">
                    {run.status === 'complete' ? (
                      new Date(run.createdAt).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    ) : (
                      <span
                        className={
                          run.status === 'failed' ? 'text-red-700' : 'text-slate-600'
                        }
                      >
                        {run.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {runs.filter((r) => r.report).length >= 2 ? (
        <section className="mt-10">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-700">
            Comparison
          </h3>
          <p className="mb-4 max-w-3xl text-sm text-slate-600">
            Reporting completeness across assessments, against the 28% average in the
            reviewed literature.
          </p>
          <div className="space-y-2">
            {runs
              .filter((r) => r.report)
              .map((run) => {
                const pct = run.report!.parameters.reportingCompleteness.reportedPct
                return (
                  <div key={run.id} className="flex items-center gap-3 text-sm">
                    <span className="w-56 shrink-0 truncate text-slate-700">
                      {run.projectName}
                    </span>
                    <span className="relative h-5 flex-1 overflow-hidden rounded bg-slate-100">
                      <span
                        className="block h-full rounded bg-slate-700"
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                      {/* Field average marker */}
                      <span
                        className="absolute top-0 h-full border-l-2 border-dashed border-slate-500"
                        style={{ left: '28%' }}
                        title="28% — average across the reviewed literature"
                      />
                    </span>
                    <span className="w-10 shrink-0 text-right tabular-nums text-slate-700">
                      {pct}%
                    </span>
                  </div>
                )
              })}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Dashed line marks the 28% field average.
          </p>
        </section>
      ) : null}
    </AppShell>
  )
}
