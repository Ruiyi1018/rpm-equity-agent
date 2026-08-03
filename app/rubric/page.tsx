import Link from 'next/link'
import { AppShell, PageHeading } from '@/components/app-shell'
import { getActiveRubric } from '@/lib/repo/rubric'
import { getIndicator } from '@/lib/evidence/catalogue'

/**
 * The evaluation framework, shown so a reader can see exactly what is being
 * assessed and where each criterion comes from before trusting a verdict.
 *
 * Shows the *active* rubric — the version an admin published, or the paper's
 * default if none — so this page always matches what an assessment actually
 * runs against. Dynamic, not static, because the active rubric can change.
 */

export const dynamic = 'force-dynamic'

export default async function RubricPage() {
  const rubric = await getActiveRubric()
  const groups = [...rubric.groups].sort((a, b) => a.order - b.order)

  return (
    <AppShell active="/rubric">
      <PageHeading
        title="Evaluation framework"
        subtitle="The parameters each assessment works through, the criteria for each verdict,
          and the contextual data each parameter draws on. Benchmarks show what share of
          published studies reported the same parameter."
      />

      <p className="mb-6 text-sm">
        <Link href="/admin/rubric" className="text-slate-600 underline hover:text-slate-900">
          Edit framework / 编辑框架 →
        </Link>
      </p>

      <div className="mb-8 rounded-lg border border-slate-200 bg-white p-4">
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="font-medium text-slate-600">Version</dt>
          <dd className="font-mono text-xs text-slate-800">{rubric.version}</dd>
          <dt className="font-medium text-slate-600">Parameters</dt>
          <dd className="text-slate-800">
            {rubric.parameters.length} ({
              rubric.parameters.filter((p) => p.paperNumber !== null).length
            }{' '}
            from the source framework, {
              rubric.parameters.filter((p) => p.paperNumber === null).length
            }{' '}
            added locally)
          </dd>
          <dt className="font-medium text-slate-600">Verdicts</dt>
          <dd className="text-slate-800">
            Adequate · Partial · Inadequate · Not reported
          </dd>
          <dt className="font-medium text-slate-600">Source</dt>
          <dd className="text-slate-700">
            Adapted from the 11 equity parameters of{' '}
            <a
              href={`https://doi.org/${rubric.source.doi}`}
              className="underline hover:text-slate-950"
              target="_blank"
              rel="noreferrer"
            >
              Abejirinde et al., npj Digital Medicine 8:320 (2025)
            </a>
            , derived from PROGRESS-Plus and the digital determinants of health, and based
            on a review of {rubric.source.studiesReviewed} studies.
          </dd>
        </dl>
      </div>

      <div className="mb-8 rounded-lg border border-slate-800 bg-slate-900 p-4 text-sm text-slate-200">
        <p className="font-medium">Why &ldquo;not reported&rdquo; is a verdict, not a blank</p>
        <p className="mt-1.5 leading-relaxed text-slate-300">
          Across the reviewed studies, an average of 48% of parameters were not reported at
          all, against 28% reported and 24% explicitly not addressed. A programme that never
          mentions digital literacy has still made an assumption about it. This framework
          records that assumption rather than leaving a gap.
        </p>
      </div>

      <div className="space-y-10">
        {groups.map((group) => {
          const parameters = rubric.parameters.filter((p) => p.group === group.id)
          if (parameters.length === 0) return null

          return (
            <section key={group.id}>
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
                {group.label.en}
              </h3>
              <p className="mb-4 text-xs text-slate-500">{group.label.zh}</p>

              <div className="space-y-4">
                {parameters.map((parameter) => (
                  <div
                    key={parameter.id}
                    className="rounded-lg border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h4 className="text-sm font-semibold text-slate-900">
                        {parameter.label.en}
                      </h4>
                      <span className="text-xs text-slate-500">{parameter.label.zh}</span>
                      {parameter.paperNumber !== null ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                          source parameter {parameter.paperNumber}
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                          local addition
                        </span>
                      )}
                      {parameter.mapping.progressPlusClass ? (
                        <span className="text-xs text-slate-400">
                          {parameter.mapping.progressPlusClass}
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-1.5 text-sm text-slate-700">{parameter.question.en}</p>

                    {parameter.benchmark ? (
                      <div className="mt-3">
                        <p className="mb-1 text-xs text-slate-500">
                          Reported by {parameter.benchmark.yesPct}% of{' '}
                          {parameter.benchmark.n} reviewed studies · not addressed by{' '}
                          {parameter.benchmark.noPct}% · unreported by{' '}
                          {parameter.benchmark.unknownPct}%
                        </p>
                        <div className="flex h-2 overflow-hidden rounded">
                          <span
                            className="bg-emerald-500"
                            style={{ width: `${parameter.benchmark.yesPct}%` }}
                          />
                          <span
                            className="bg-red-400"
                            style={{ width: `${parameter.benchmark.noPct}%` }}
                          />
                          <span
                            className="bg-slate-300"
                            style={{ width: `${parameter.benchmark.unknownPct}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500">
                        No published benchmark — added for this tool.
                      </p>
                    )}

                    <details className="mt-3">
                      <summary className="cursor-pointer text-xs font-medium text-slate-600 hover:text-slate-900">
                        Verdict criteria
                      </summary>
                      <dl className="mt-2 space-y-1.5 text-xs">
                        {(
                          [
                            ['Adequate', parameter.criteria.adequate],
                            ['Partial', parameter.criteria.partial],
                            ['Inadequate', parameter.criteria.inadequate],
                            ['Not reported', parameter.criteria.not_reported],
                          ] as const
                        ).map(([label, text]) => (
                          <div key={label}>
                            <dt className="font-medium text-slate-700">{label}</dt>
                            <dd className="text-slate-600">{text}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>

                    {parameter.evidenceNeeds.length > 0 ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-medium text-slate-600 hover:text-slate-900">
                          Contextual data used ({parameter.evidenceNeeds.length})
                        </summary>
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {parameter.evidenceNeeds.map((need) => {
                            const indicator = getIndicator(need.indicatorKey)
                            return (
                              <li key={need.indicatorKey}>
                                <span className="font-medium text-slate-700">
                                  {indicator?.label.en ?? need.indicatorKey}
                                </span>
                                {need.required ? (
                                  <span className="ml-1.5 rounded bg-slate-200 px-1 text-xs text-slate-700">
                                    required
                                  </span>
                                ) : null}
                                <span className="block text-slate-600">{need.rationale}</span>
                              </li>
                            )
                          })}
                        </ul>
                      </details>
                    ) : null}

                    <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                      Prioritised at: {parameter.priorityStages.join(', ')} ·{' '}
                      {parameter.mapping.ddohEnvironment === 'digital'
                        ? 'digital environment'
                        : 'cross-cutting'}{' '}
                      ({parameter.mapping.ddohLevels.join(', ')})
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </AppShell>
  )
}
