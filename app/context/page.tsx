import Link from 'next/link'
import { COUNTRIES, getCountry } from '@/lib/domain/countries'
import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import { isMissing, spreadStats } from '@/lib/domain/evidence'
import type { GeoScope } from '@/lib/domain/run'
import { GEO_SCOPES } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'
import { collectEvidence } from '@/lib/evidence/collect'
import { EvidenceTable } from '@/components/evidence-table'
import { SpreadChart } from '@/components/spread-chart'
import { QualityBanner } from '@/components/quality-banner'

/**
 * Country context profile.
 *
 * Deliberately model-free: every figure here comes from World Bank, WHO GHO or
 * DHS with a year and a source link. This page is the foundation the assessment
 * later cites, so it must be verifiable on its own.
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

  const country = getCountry(iso3)

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-slate-500">
          RPM Equity Intelligence Agent
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          Local population &amp; digital environment
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Contextual evidence retrieved from official sources only. No language model
          is involved on this page — every value carries its reference year and a link
          to the source.
        </p>
      </header>

      <form className="mb-8 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-600">Country</span>
          <select
            name="iso3"
            defaultValue={iso3}
            className="w-72 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {COUNTRIES.map((c) => (
              <option key={c.iso3} value={c.iso3}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-600">Target scope</span>
          <select
            name="scope"
            defaultValue={scope}
            className="w-56 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="national">Nationwide</option>
            <option value="subnational">Province / state / region</option>
            <option value="city">City</option>
            <option value="rural_area">Rural area</option>
          </select>
        </label>

        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
        >
          Retrieve evidence
        </button>

        {country ? (
          <p className="ml-auto text-xs text-slate-500">
            {country.region.trim()} · {country.income}
          </p>
        ) : null}
      </form>

      <EvidenceSection iso3={iso3} scope={scope} />
    </main>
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
        <h2 className="text-xl font-semibold">{bundle.countryName}</h2>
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
          <p className="mb-4 max-w-3xl text-sm text-slate-600">
            Subnational figures from a single DHS survey. Where the spread is wide, a
            national average is not a safe basis for judging whether a programme
            reaches its target population.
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
          <p className="mb-3 max-w-3xl text-sm text-slate-600">
            Recorded explicitly rather than omitted, so the limitations section can
            enumerate what the assessment could not rest on.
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

      <p className="border-t border-slate-200 pt-4 text-xs text-slate-500">
        Rubric {DEFAULT_RUBRIC.version} · framework from{' '}
        <Link
          href={`https://doi.org/${DEFAULT_RUBRIC.source.doi}`}
          className="underline hover:text-slate-700"
        >
          {DEFAULT_RUBRIC.source.doi}
        </Link>
      </p>
    </div>
  )
}
