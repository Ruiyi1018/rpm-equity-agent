import { Suspense } from 'react'
import { getCountry } from '@/lib/domain/countries'
import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import { isMissing, spreadStats } from '@/lib/domain/evidence'
import { GEO_SCOPES, type GeoScope } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'
import { collectEvidence } from '@/lib/evidence/collect'
import { AppShell, PageHeading } from '@/components/app-shell'
import { ContextSelector } from '@/components/context-selector'
import { EvidenceTable } from '@/components/evidence-table'
import { SpreadChart } from '@/components/spread-chart'
import { QualityBanner } from '@/components/quality-banner'

/**
 * Country context profile.
 *
 * Deliberately model-free: every figure comes from an official API with a
 * reference year and a source link, so this page is verifiable on its own. It is
 * also the evidence base that a later assessment may cite — and only cite.
 */

export const dynamic = 'force-dynamic'

type SearchParams = { iso3?: string; scope?: string }

export default async function ContextPage(props: {
  searchParams: Promise<SearchParams>
}) {
  const searchParams = await props.searchParams
  const iso3 = (searchParams.iso3 ?? 'KEN').toUpperCase()
  const scope: GeoScope = GEO_SCOPES.includes(searchParams.scope as GeoScope)
    ? (searchParams.scope as GeoScope)
    : 'rural_area'

  return (
    <AppShell active="/context">
      <PageHeading
        title="Country context"
        subtitle="Population, connectivity, health-system and policy indicators for the
          implementation setting. Retrieved from official statistical sources only —
          no language model is involved on this page."
      />

      <div className="mb-8">
        <Suspense fallback={<SelectorSkeleton />}>
          <ContextSelector />
        </Suspense>
      </div>

      {/* Keyed so switching country resets the boundary and shows the skeleton
          again, rather than holding the previous country's data on screen. */}
      <Suspense key={`${iso3}:${scope}`} fallback={<EvidenceSkeleton iso3={iso3} />}>
        <EvidenceSection iso3={iso3} scope={scope} />
      </Suspense>
    </AppShell>
  )
}

function SelectorSkeleton() {
  return <div className="h-[86px] animate-pulse rounded-lg border border-slate-200 bg-white" />
}

function EvidenceSkeleton({ iso3 }: { iso3: string }) {
  const country = getCountry(iso3)
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Retrieving indicators for {country?.name ?? iso3} from the World Bank, WHO and
        DHS…
      </p>
      <div className="grid gap-6 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-56 animate-pulse rounded-lg border border-slate-200 bg-white"
          />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white" />
    </div>
  )
}

async function EvidenceSection({ iso3, scope }: { iso3: string; scope: GeoScope }) {
  let result: Awaited<ReturnType<typeof collectEvidence>>
  try {
    result = await collectEvidence(DEFAULT_RUBRIC, { iso3, geoScope: scope })
  } catch (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <p className="font-medium">Evidence retrieval failed.</p>
        <p className="mt-1 font-mono text-xs">
          {error instanceof Error ? error.message : String(error)}
        </p>
      </div>
    )
  }

  const { bundle, summary } = result
  const usableRecords = bundle.records.filter((r) => !isMissing(r.observation))
  const missingRecords = bundle.records.filter((r) => isMissing(r.observation))

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-semibold tracking-tight">{bundle.countryName}</h2>
        <span className="text-sm text-slate-500">
          {summary.usable} of {summary.total} indicators retrieved
        </span>
      </div>

      <QualityBanner summary={summary} bundle={bundle} />

      {bundle.spreads.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
            Variation within {bundle.countryName}
          </h3>
          <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-600">
            Sub-national figures from a single survey. Where the spread is wide, a
            national average is not a safe basis for judging whether a programme
            reaches the people it intends to.
          </p>
          <div className="grid gap-6 lg:grid-cols-3">
            {bundle.spreads.map((spread) => (
              <SpreadChart
                key={spread.indicatorKey}
                spread={spread}
                stats={spreadStats(spread)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Evidence table
        </h3>
        <EvidenceTable records={usableRecords} />
      </section>

      {missingRecords.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
            Data that could not be established
          </h3>
          <p className="mb-3 max-w-3xl text-sm leading-relaxed text-slate-600">
            Recorded explicitly rather than omitted, so an assessment can state what it
            was unable to rest on.
          </p>
          <ul className="space-y-2">
            {missingRecords.map((record) => {
              const observation = record.observation
              if (!isMissing(observation)) return null
              const indicator = getIndicator(record.indicatorKey)
              const required = summary.missingRequired.includes(record.indicatorKey)
              return (
                <li
                  key={record.id}
                  className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-slate-800">
                    {indicator?.label.en ?? record.indicatorKey}
                  </span>
                  {required ? (
                    <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      required
                    </span>
                  ) : null}
                  <span className="ml-2 font-mono text-xs text-amber-700">
                    {observation.reason}
                  </span>
                  <p className="mt-0.5 text-xs text-slate-600">{observation.detail}</p>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
