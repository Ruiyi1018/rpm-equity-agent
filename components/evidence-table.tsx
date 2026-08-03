import type { EvidenceRecord } from '@/lib/domain/evidence'
import { SOURCE_LABELS } from '@/lib/domain/evidence'
import type { Language } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'
import { type MessageKey, translate } from '@/lib/i18n/messages'

/**
 * The evidence table: indicator, value, source, year, geographic level,
 * applicability and limitations, with a link to the raw source.
 *
 * Plain markup with no charting or table library, so the standalone HTML export
 * stays a single self-contained file. Fixed strings resolve in `language`
 * (defaults to English for callers outside a language-scoped report).
 */

function formatValue(record: EvidenceRecord): string {
  const observation = record.observation
  if (observation.kind === 'missing') return '—'
  if (observation.kind === 'categorical') return observation.value

  /**
   * Round to the precision the figure actually supports. World Bank returns
   * values like 34.97622513, and printing all of it implies a false accuracy.
   */
  const { value } = observation
  const rounded = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1)
  return `${rounded} ${observation.unit}`
}

export function EvidenceTable({
  records,
  language = 'en',
}: {
  records: EvidenceRecord[]
  language?: Language
}) {
  const t = (key: MessageKey, vars?: Record<string, string | number>) =>
    translate(language, key, vars)

  if (records.length === 0) {
    return (
      <p className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-600">
        {t('report.evidence.noneRetrieved')}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left">
            <th className="px-3 py-2 font-medium text-slate-700">{t('evidence.indicator')}</th>
            <th className="px-3 py-2 font-medium text-slate-700">{t('evidence.value')}</th>
            <th className="px-3 py-2 font-medium text-slate-700">{t('common.year')}</th>
            <th className="px-3 py-2 font-medium text-slate-700">{t('evidence.level')}</th>
            <th className="px-3 py-2 font-medium text-slate-700">{t('common.source')}</th>
            <th className="px-3 py-2 font-medium text-slate-700">{t('evidence.applicability')}</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const indicator = getIndicator(record.indicatorKey)
            const observation = record.observation
            if (observation.kind === 'missing') return null
            const { provenance } = observation

            return (
              <tr key={record.id} className="border-b border-slate-100 align-top last:border-0">
                <td className="px-3 py-2">
                  <span className="font-medium text-slate-800">
                    {indicator?.label[language] ?? record.indicatorKey}
                  </span>
                  <span className="ml-2 font-mono text-xs text-slate-400">
                    {provenance.indicatorCode}
                  </span>
                </td>

                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-slate-900">
                  {formatValue(record)}
                  {observation.kind === 'numeric' &&
                  observation.low !== null &&
                  observation.high !== null ? (
                    <span className="ml-1 text-xs text-slate-500">
                      [{observation.low.toFixed(1)}–{observation.high.toFixed(1)}]
                    </span>
                  ) : null}
                </td>

                <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                  {provenance.year ?? '—'}
                  {record.quality.ageYears !== null && record.quality.ageYears > 0 ? (
                    <span className="ml-1 text-xs text-slate-400">
                      ({record.quality.ageYears}y)
                    </span>
                  ) : null}
                </td>

                <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                  {provenance.geoLevel === 'subnational' ? (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-800">
                      {t('geoLevel.subnational')}
                    </span>
                  ) : (
                    <span className="text-xs">
                      {t(`geoLevel.${provenance.geoLevel}` as MessageKey)}
                    </span>
                  )}
                </td>

                <td className="px-3 py-2">
                  <a
                    href={provenance.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-slate-600 underline hover:text-slate-900"
                    title={SOURCE_LABELS[provenance.source]}
                  >
                    {provenance.source === 'world_bank'
                      ? 'World Bank'
                      : provenance.source === 'who_gho'
                        ? 'WHO GHO'
                        : provenance.source === 'dhs'
                          ? `DHS ${provenance.surveyId ?? ''}`.trim()
                          : 'UN SDG'}
                  </a>
                </td>

                <td className="max-w-md px-3 py-2">
                  {record.quality.flags.length > 0 ? (
                    <div className="mb-1 flex flex-wrap gap-1">
                      {record.quality.flags.map((flag) => (
                        <span
                          key={flag}
                          className={
                            flag === 'stale' || flag === 'non_response'
                              ? 'rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800'
                              : 'rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700'
                          }
                        >
                          {t(`quality.${flag}` as MessageKey)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <p className="text-xs leading-relaxed text-slate-600">
                    {record.quality.applicabilityNote || t('report.evidence.directMeasure')}
                  </p>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
