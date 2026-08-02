'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { COUNTRIES } from '@/lib/domain/countries'
import { GEO_SCOPES, type GeoScope } from '@/lib/domain/run'

/**
 * Country and scope selector.
 *
 * Reads its state from the URL via `useSearchParams` rather than holding it in
 * component state with `defaultValue`. That matters: `defaultValue` is only
 * applied on mount, so after a back/forward navigation React would keep showing
 * the previously selected country while the page below rendered a different one
 * — the dropdown said Kenya while the data was Korea's, which reads as "the
 * charts disappeared".
 */

const SCOPE_LABELS: Record<GeoScope, string> = {
  national: 'Nationwide',
  subnational: 'Province / state / region',
  city: 'City',
  rural_area: 'Rural area',
}

export function ContextSelector() {
  const router = useRouter()
  const params = useSearchParams()
  const [isPending, startTransition] = useTransition()

  const iso3 = params.get('iso3')?.toUpperCase() ?? 'KEN'
  const scopeParam = params.get('scope')
  const scope: GeoScope = GEO_SCOPES.includes(scopeParam as GeoScope)
    ? (scopeParam as GeoScope)
    : 'rural_area'

  const navigate = (next: { iso3?: string; scope?: string }) => {
    const search = new URLSearchParams(params.toString())
    if (next.iso3) search.set('iso3', next.iso3)
    if (next.scope) search.set('scope', next.scope)
    startTransition(() => router.push(`/context?${search}`))
  }

  const country = COUNTRIES.find((c) => c.iso3 === iso3)

  return (
    <div className="flex flex-wrap items-end gap-4 rounded-lg border border-slate-200 bg-white p-4">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-slate-600">Country</span>
        <select
          value={iso3}
          onChange={(event) => navigate({ iso3: event.target.value })}
          disabled={isPending}
          className="w-72 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60"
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
          value={scope}
          onChange={(event) => navigate({ scope: event.target.value })}
          disabled={isPending}
          className="w-56 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60"
        >
          {GEO_SCOPES.map((value) => (
            <option key={value} value={value}>
              {SCOPE_LABELS[value]}
            </option>
          ))}
        </select>
      </label>

      <div className="ml-auto text-right">
        {isPending ? (
          <p className="text-xs font-medium text-slate-500">Retrieving…</p>
        ) : country ? (
          <p className="text-xs text-slate-500">
            {country.region.trim()} · {country.income}
          </p>
        ) : null}
      </div>
    </div>
  )
}
