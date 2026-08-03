import type { SpreadStats, SubnationalSpread } from '@/lib/domain/evidence'
import type { Language } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'
import { translate } from '@/lib/i18n/messages'

/**
 * Subnational spread as a horizontal bar list.
 *
 * CSS only — no charting library. That is a deliberate constraint: the report
 * must export as a single self-contained HTML file, and any charting library
 * would either bloat that file or break it by requiring JavaScript.
 */

/** Areas to show individually before collapsing the middle of the distribution. */
const VISIBLE_AREAS = 6

export function SpreadChart({
  spread,
  stats,
  language = 'en',
}: {
  spread: SubnationalSpread
  stats: SpreadStats
  language?: Language
}) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
    translate(language, key, vars)
  const sorted = [...spread.areas].sort((a, b) => a.value - b.value)
  const max = Math.max(...sorted.map((a) => a.value))

  /**
   * Shading follows the indicator's polarity, not its magnitude. For a
   * "no education" rate the highest areas are the worst off, so colouring by
   * value alone would paint Turkana's 57.6% as favourable.
   */
  const polarity = getIndicator(spread.indicatorKey)?.polarity ?? 'neutral'
  const toneFor = (position: 'lowest' | 'highest'): 'bad' | 'good' | 'neutral' => {
    if (polarity === 'neutral') return 'neutral'
    const lowIsBad = polarity === 'higher_is_better'
    if (position === 'lowest') return lowIsBad ? 'bad' : 'good'
    return lowIsBad ? 'good' : 'bad'
  }

  /**
   * Show the extremes rather than an arbitrary head of the list: the worst-off
   * areas are where a programme fails, and the contrast is the finding.
   */
  const lowest = sorted.slice(0, Math.ceil(VISIBLE_AREAS / 2))
  const highest = sorted.slice(-Math.floor(VISIBLE_AREAS / 2))
  const hiddenCount = sorted.length - lowest.length - highest.length

  const isPercent = spread.unit.trimStart().startsWith('%')
  const format = (value: number) => `${value.toFixed(1)}${isPercent ? '%' : ''}`

  /** The area a programme should worry about, whichever end that is. */
  const worst = polarity === 'higher_is_worse' ? stats.max : stats.min
  const best = polarity === 'higher_is_worse' ? stats.min : stats.max

  return (
    <figure className="rounded-lg border border-slate-200 bg-white p-4">
      <figcaption className="mb-3">
        <h4 className="text-sm font-medium leading-snug text-slate-800">
          {spread.indicatorName}
        </h4>
        <p className="mt-0.5 text-xs text-slate-500">
          {spread.surveyId} · {t('report.spread.areasCount', { count: spread.areas.length })} ·{' '}
          {spread.unit}
        </p>
      </figcaption>

      <div className="space-y-1.5">
        {lowest.map((area) => (
          <Bar
            key={area.areaName}
            label={area.areaName}
            value={area.value}
            max={max}
            format={format}
            tone={toneFor('lowest')}
          />
        ))}

        {hiddenCount > 0 ? (
          <p className="py-1 text-center text-xs text-slate-400">
            {t('report.spread.moreAreas', {
              count: hiddenCount,
              median: format(stats.median),
            })}
          </p>
        ) : null}

        {highest.map((area) => (
          <Bar
            key={area.areaName}
            label={area.areaName}
            value={area.value}
            max={max}
            format={format}
            tone={toneFor('highest')}
          />
        ))}
      </div>

      {stats.ratio !== null && stats.ratio >= 1.3 ? (
        <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-700">
          <strong className="font-semibold">
            {t('report.spread.ratioValue', { ratio: stats.ratio.toFixed(1) })}
          </strong>
          {polarity === 'neutral'
            ? t('report.spread.restNeutral')
            : t('report.spread.restWorst', {
                worst: worst.areaName,
                worstVal: format(worst.value),
                bestVal: format(best.value),
                best: best.areaName,
              })}
        </p>
      ) : null}
    </figure>
  )
}

function Bar({
  label,
  value,
  max,
  format,
  tone,
}: {
  label: string
  value: number
  max: number
  format: (value: number) => string
  tone: 'bad' | 'good' | 'neutral'
}) {
  const width = max === 0 ? 0 : Math.max(2, (value / max) * 100)
  const fill =
    tone === 'bad' ? 'bg-amber-500' : tone === 'good' ? 'bg-emerald-500' : 'bg-slate-400'
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 truncate text-slate-600" title={label}>
        {label}
      </span>
      <span className="h-4 flex-1 overflow-hidden rounded bg-slate-100">
        <span className={`block h-full rounded ${fill}`} style={{ width: `${width}%` }} />
      </span>
      <span className="w-14 shrink-0 text-right tabular-nums text-slate-700">
        {format(value)}
      </span>
    </div>
  )
}
