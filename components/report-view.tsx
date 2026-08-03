'use client'

import { useState } from 'react'
import { isMissing, spreadStats, SOURCE_LABELS } from '@/lib/domain/evidence'
import type { Language } from '@/lib/domain/run'
import type { RiskLevel, Verdict } from '@/lib/domain/rubric'
import type { AssessedParameter, Report } from '@/lib/report/build'
import { getIndicator } from '@/lib/evidence/catalogue'
import { type MessageKey, translate } from '@/lib/i18n/messages'
import { SpreadChart } from '@/components/spread-chart'
import { EvidenceTable } from '@/components/evidence-table'
import { AssessmentEditor } from '@/components/assessment-editor'

/**
 * The report.
 *
 * Eight sections in a fixed order. Two presentation decisions carry the report's
 * argument rather than being stylistic:
 *
 * - "Not reported" is rendered as a finding with its surfaced assumption, in the
 *   same visual weight as an adverse verdict — never as an empty cell.
 * - Each verdict sits beside what the published literature reported, so a reader
 *   can see whether a gap is exceptional or the norm.
 *
 * All fixed strings resolve in `report.language`; the model-authored prose is
 * already in that language.
 */

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Colours by verdict; independent of language, so kept as a plain map. */
const VERDICT_STYLE: Record<Verdict, string> = {
  adequate: 'bg-emerald-100 text-emerald-900',
  partial: 'bg-amber-100 text-amber-900',
  inadequate: 'bg-red-100 text-red-900',
  /** Slate, not grey-as-absent: this is a finding, not a blank. */
  not_reported: 'bg-slate-800 text-white',
}

const RISK_STYLE: Record<RiskLevel, string> = {
  low: 'text-slate-600',
  moderate: 'text-amber-700',
  high: 'text-orange-700',
  critical: 'text-red-700',
}

const VERDICT_ORDER: Verdict[] = ['adequate', 'partial', 'inadequate', 'not_reported']

const PRIORITY_ORDER = [
  'immediate',
  'before_launch',
  'monitor_during_implementation',
  'later_optimisation',
] as const

export function ReportView({
  report,
  runId,
  meta,
  onRefresh,
}: {
  report: Report
  runId: string
  meta: { inputTokens: number; outputTokens: number; elapsedMs: number }
  /** Re-fetches the run after an edit, so derived counts stay consistent. */
  onRefresh?: () => void
}) {
  const [exporting, setExporting] = useState(false)
  const lang = report.language
  const t: Translate = (key, vars) => translate(lang, key, vars)

  const exportHtml = async () => {
    setExporting(true)
    try {
      const response = await fetch(`/api/runs/${runId}/export`)
      if (!response.ok) return
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `equity-assessment-${report.form.projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}.html`
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  const rc = report.parameters.reportingCompleteness
  const assessedDate = new Date(report.generatedAt).toLocaleDateString(
    lang === 'zh' ? 'zh-CN' : 'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric' },
  )

  return (
    <article className="space-y-12">
      {/* Header and headline */}
      <header>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {report.form.projectName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {report.countryName}
              {report.form.regionName ? ` · ${report.form.regionName}` : ''} ·{' '}
              {t('report.projectStage', {
                stage: t(`form.stage.${report.form.stage}` as MessageKey),
              })}{' '}
              · {t('report.assessedOn', { date: assessedDate })}
            </p>
          </div>
          <button
            type="button"
            onClick={exportHtml}
            disabled={exporting}
            className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {exporting ? t('report.exporting') : t('report.export')}
          </button>
        </div>

        <p className="mt-5 border-l-2 border-slate-800 pl-4 text-base leading-relaxed text-slate-900">
          {report.summary.headline}
        </p>
      </header>

      {/* At-a-glance figures */}
      <section className="grid gap-4 sm:grid-cols-3">
        <Statistic
          label={t('benchmark.completeness')}
          value={`${rc.reportedPct}%`}
          detail={t('report.stat.completenessDetail', {
            reported: rc.reported,
            assessed: rc.assessed,
            field: rc.fieldReportedPct,
          })}
        />
        <Statistic
          label={t('report.stat.highestRisk')}
          value={
            report.riskAnalysis.highestRisk
              ? t(`risk.${report.riskAnalysis.highestRisk}` as MessageKey)
              : '—'
          }
          detail={Object.entries(report.riskAnalysis.riskCounts)
            .filter(([, count]) => count > 0)
            .map(([level, count]) => `${count} ${t(`risk.${level}` as MessageKey)}`)
            .join(lang === 'zh' ? '、' : ', ')}
        />
        <Statistic
          label={t('report.stat.assumptions')}
          value={String(report.riskAnalysis.surfacedAssumptions.length)}
          detail={t('report.stat.assumptionsDetail')}
        />
      </section>

      <Section n={1} title={t('report.section.summary')}>
        <p className="text-sm leading-relaxed text-slate-700">{report.summary.projectSummary}</p>
        <dl className="mt-4 space-y-3 text-sm">
          <DefinitionRow label={t('report.def.monitoring')} value={report.summary.monitoring} />
          <DefinitionRow
            label={t('report.def.targetPopulation')}
            value={report.summary.targetPopulation}
          />
          {report.summary.explicitExclusions.length > 0 ? (
            <DefinitionRow
              label={t('report.def.explicitlyExcluded')}
              value={report.summary.explicitExclusions.join('; ')}
              emphasis
            />
          ) : null}
          {report.summary.participantRequirements.length > 0 ? (
            <DefinitionRow
              label={t('report.def.requiredOfParticipants')}
              value={report.summary.participantRequirements.join('; ')}
            />
          ) : null}
          {report.summary.providedSupports.length > 0 ? (
            <DefinitionRow
              label={t('report.def.providedByProgramme')}
              value={report.summary.providedSupports.join('; ')}
            />
          ) : null}
        </dl>

        {report.summary.unsupportedClaims.length > 0 ? (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
              {t('report.unsupportedClaims')}
            </p>
            <ul className="mt-1.5 space-y-1">
              {report.summary.unsupportedClaims.map((claim) => (
                <li key={claim} className="text-sm text-amber-900">
                  {claim}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section n={2} title={t('report.section.context')}>
        {report.context.spreads.length > 0 ? (
          <>
            <p className="mb-4 text-sm leading-relaxed text-slate-600">
              {t('report.context.intro')}
            </p>
            <div className="mb-6 grid gap-6 lg:grid-cols-3">
              {report.context.spreads.map((spread) => (
                <SpreadChart
                  key={spread.indicatorKey}
                  spread={spread}
                  stats={spreadStats(spread)}
                  language={lang}
                />
              ))}
            </div>
          </>
        ) : report.context.subnationalUnavailableReason ? (
          <p className="mb-4 rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
            {report.context.subnationalUnavailableReason} {t('report.context.restOnNational')}
          </p>
        ) : null}

        <EvidenceTable records={report.context.records} language={lang} />
      </Section>

      <Section n={3} title={t('report.section.healthSystem')}>
        <EvidenceTable records={report.healthSystem.records} language={lang} />

        {report.healthSystem.policyRecords.length > 0 ? (
          <div className="mt-5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {t('report.healthSystem.policy')}
            </h4>
            <ul className="space-y-1.5">
              {report.healthSystem.policyRecords.map((record) => {
                const indicator = getIndicator(record.indicatorKey)
                const observation = record.observation
                return (
                  <li key={record.id} className="flex flex-wrap gap-x-2 text-sm">
                    <span className="text-slate-600">
                      {indicator?.label[lang] ?? record.indicatorKey}:
                    </span>
                    {isMissing(observation) ? (
                      <span className="text-slate-400">{t('report.healthSystem.noRecord')}</span>
                    ) : observation.kind === 'categorical' ? (
                      <>
                        <span
                          className={
                            observation.isNonResponse
                              ? 'italic text-slate-500'
                              : 'font-medium text-slate-900'
                          }
                        >
                          {observation.value}
                        </span>
                        <span className="text-xs text-slate-400">
                          ({observation.provenance.year})
                        </span>
                      </>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section n={4} title={t('report.section.riskAnalysis')}>
        <div className="space-y-4">
          {report.riskAnalysis.crossCuttingFindings.map((finding, index) => (
            <div key={index} className="border-l-2 border-slate-300 pl-4">
              <p className="text-sm leading-relaxed text-slate-800">{finding.finding}</p>
              {finding.relatedParameterIds.length > 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  {t('report.risk.spans')}: {finding.relatedParameterIds.join(', ')}
                </p>
              ) : null}
            </div>
          ))}
        </div>

        {report.riskAnalysis.surfacedAssumptions.length > 0 ? (
          <div className="mt-6 rounded-lg border border-slate-800 bg-slate-900 p-4 text-slate-100">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              {t('report.risk.unexaminedHeading')}
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {t('report.risk.unexaminedIntro')}
            </p>
            <ul className="mt-3 space-y-2.5">
              {report.riskAnalysis.surfacedAssumptions.map((item) => (
                <li key={item.parameterId} className="text-sm leading-relaxed">
                  <span className="font-mono text-xs text-slate-400">
                    {item.parameterId}
                  </span>
                  <br />
                  {item.assumption}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section n={5} title={t('report.section.parameters')}>
        <div className="mb-4 flex flex-wrap gap-2">
          {VERDICT_ORDER.map((verdict) => {
            const count = report.parameters.verdictCounts[verdict]
            if (count === 0) return null
            return (
              <span
                key={verdict}
                className={`rounded px-2 py-1 text-xs font-medium ${VERDICT_STYLE[verdict]}`}
              >
                {count} {t(`verdict.${verdict}` as MessageKey)}
              </span>
            )
          })}
        </div>

        <div className="space-y-4">
          {report.parameters.assessed.map((item) => (
            <ParameterCard
              key={item.parameterId}
              item={item}
              runId={runId}
              lang={lang}
              t={t}
              onSaved={onRefresh}
            />
          ))}
        </div>
      </Section>

      <Section n={6} title={t('report.section.evidence')}>
        <p className="mb-3 text-sm text-slate-600">
          {t('report.evidence.retrievedFrom', {
            count: report.evidence.records.length,
            sources: report.evidence.sources
              .map(
                (s) =>
                  `${SOURCE_LABELS[s.source as keyof typeof SOURCE_LABELS] ?? s.source} (${s.count})`,
              )
              .join(lang === 'zh' ? '、' : ', '),
          })}
        </p>
        <EvidenceTable records={report.evidence.records} language={lang} />

        {report.evidence.missing.length > 0 ? (
          <div className="mt-5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {t('report.evidence.couldNotEstablish')}
            </h4>
            <ul className="space-y-1.5">
              {report.evidence.missing.map((record) => {
                const observation = record.observation
                if (!isMissing(observation)) return null
                const indicator = getIndicator(record.indicatorKey)
                return (
                  <li key={record.id} className="text-sm text-slate-600">
                    <span className="font-medium text-slate-800">
                      {indicator?.label[lang] ?? record.indicatorKey}
                    </span>{' '}
                    — {observation.detail}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section n={7} title={t('report.section.recommendations')}>
        <div className="space-y-8">
          {PRIORITY_ORDER.map((priority) => {
            const items = report.recommendations.filter((r) => r.priority === priority)
            if (items.length === 0) return null
            return (
              <div key={priority}>
                <h4 className="mb-3 text-sm font-semibold text-slate-900">
                  {t(`rec.priority.${priority}` as MessageKey)}
                  <span className="ml-2 font-normal text-slate-500">({items.length})</span>
                </h4>
                <ol className="space-y-4">
                  {items.map((rec, index) => (
                    <li
                      key={index}
                      className="rounded-lg border border-slate-200 bg-white p-4"
                    >
                      <p className="text-sm font-medium leading-relaxed text-slate-900">
                        {rec.measure}
                      </p>
                      <dl className="mt-3 space-y-1.5 text-xs">
                        <DefinitionRow label={t('rec.risk')} value={rec.risk} small />
                        {rec.affectedGroups.length > 0 ? (
                          <DefinitionRow
                            label={t('rec.affectedGroups')}
                            value={rec.affectedGroups.join(', ')}
                            small
                          />
                        ) : null}
                        {rec.informationNeeded ? (
                          <DefinitionRow
                            label={t('rec.informationNeeded')}
                            value={rec.informationNeeded}
                            small
                          />
                        ) : null}
                        {rec.citedIndicatorKeys.length > 0 ? (
                          <DefinitionRow
                            label={t('rec.evidenceBasis')}
                            value={rec.citedIndicatorKeys
                              .map((key) => getIndicator(key)?.label[lang] ?? key)
                              .join(', ')}
                            small
                          />
                        ) : null}
                      </dl>
                    </li>
                  ))}
                </ol>
              </div>
            )
          })}
        </div>
      </Section>

      <Section n={8} title={t('report.section.uncertainty')}>
        <ul className="space-y-2.5">
          {report.uncertainty.statements.map((statement) => (
            <li key={statement} className="flex gap-2 text-sm leading-relaxed text-slate-700">
              <span aria-hidden className="mt-0.5 shrink-0 text-slate-400">
                •
              </span>
              <span>{statement}</span>
            </li>
          ))}
        </ul>

        {report.uncertainty.failedParameterIds.length > 0 ? (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <strong className="font-semibold">{t('report.uncertainty.needsReview')}</strong>{' '}
            {t('report.uncertainty.needsReviewDetail', {
              ids: report.uncertainty.failedParameterIds.join(', '),
            })}
          </p>
        ) : null}

        {report.uncertainty.unsupportedFigures.length > 0 ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3">
            <p className="text-sm font-semibold text-red-900">
              {t('report.uncertainty.untraceableHeading')}
            </p>
            <ul className="mt-1.5 space-y-1">
              {report.uncertainty.unsupportedFigures.map((figure, index) => (
                <li key={index} className="text-xs text-red-800">
                  <span className="font-mono font-semibold">{figure.literal}</span>{' '}
                  {t('report.uncertainty.inLocation', { where: figure.where })}: “{figure.context}”
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {t('report.uncertainty.allChecked')}
          </p>
        )}

        <div className="mt-6">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            {t('report.uncertainty.boundaries')}
          </h4>
          <ul className="space-y-2">
            {report.uncertainty.aiBoundaries.map((boundary) => (
              <li key={boundary} className="text-sm leading-relaxed text-slate-600">
                {boundary}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500">
        {t('report.footer.rubric', { version: report.rubricVersion })} ·{' '}
        {t('report.footer.tokens', {
          input: meta.inputTokens.toLocaleString(),
          output: meta.outputTokens.toLocaleString(),
        })}{' '}
        · {(meta.elapsedMs / 1000).toFixed(0)}s
      </footer>
    </article>
  )
}

function ParameterCard({
  item,
  runId,
  lang,
  t,
  onSaved,
}: {
  item: AssessedParameter
  runId: string
  lang: Language
  t: Translate
  onSaved?: () => void
}) {
  const { assessment } = item
  const isFinding = assessment.verdict === 'not_reported' || assessment.verdict === 'inadequate'
  const edited = item.revisions.length > 0

  return (
    <div
      className={`rounded-lg border bg-white p-4 ${
        isFinding ? 'border-slate-300' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="text-sm font-semibold text-slate-900">{item.label[lang]}</h4>
        <span
          className={`rounded px-1.5 py-0.5 text-xs font-medium ${VERDICT_STYLE[assessment.verdict]}`}
        >
          {t(`verdict.${assessment.verdict}` as MessageKey)}
        </span>
        <span className={`text-xs font-medium ${RISK_STYLE[assessment.riskLevel]}`}>
          {t(`risk.${assessment.riskLevel}` as MessageKey)}
        </span>
        <span className="text-xs text-slate-400">
          {t(`confidence.${assessment.confidence}` as MessageKey)}
        </span>
        {edited ? (
          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-700">
            {t('report.param.reviewed')}
          </span>
        ) : null}
      </div>

      {item.paperWording ? (
        <p className="mt-1 text-xs italic text-slate-500">{item.paperWording}</p>
      ) : null}

      <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{assessment.rationale}</p>

      {assessment.assumptionSurfaced ? (
        <div className="mt-3 rounded border-l-2 border-slate-800 bg-slate-50 px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {t('report.param.assumption')}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-slate-800">
            {assessment.assumptionSurfaced}
          </p>
        </div>
      ) : null}

      <dl className="mt-3 space-y-1 text-xs">
        {assessment.affectedGroups.length > 0 ? (
          <DefinitionRow
            label={t('report.param.affects')}
            value={assessment.affectedGroups.join(', ')}
            small
          />
        ) : null}
        {assessment.informationNeeded ? (
          <DefinitionRow
            label={t('rec.informationNeeded')}
            value={assessment.informationNeeded}
            small
          />
        ) : null}
        {item.citations.length > 0 ? (
          <DefinitionRow
            label={t('report.param.cites')}
            value={item.citations
              .map((record) => getIndicator(record.indicatorKey)?.label[lang] ?? record.indicatorKey)
              .join(', ')}
            small
          />
        ) : null}
      </dl>

      {item.benchmarkNote ? (
        <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
          {item.benchmarkNote}
        </p>
      ) : null}

      {item.numericFindings.length > 0 ? (
        <p className="mt-2 rounded bg-red-50 px-2 py-1 text-xs text-red-800">
          {t('report.param.untraceable', {
            figures: item.numericFindings.map((f) => f.literal).join(', '),
          })}
        </p>
      ) : null}

      {edited && item.originalVerdict !== assessment.verdict ? (
        <p className="mt-2 text-xs text-slate-500">
          {t('report.param.originally', {
            verdict: t(`verdict.${item.originalVerdict}` as MessageKey),
          })}
        </p>
      ) : null}

      <AssessmentEditor runId={runId} item={item} onSaved={onSaved ?? (() => {})} />
    </div>
  )
}

function Section({
  n,
  title,
  children,
}: {
  n: number
  title: string
  children: React.ReactNode
}) {
  return (
    <section>
      <h3 className="mb-4 flex items-baseline gap-2 border-b border-slate-200 pb-2">
        <span className="text-xs font-medium text-slate-400">{n}</span>
        <span className="text-base font-semibold tracking-tight text-slate-900">{title}</span>
      </h3>
      {children}
    </section>
  )
}

function DefinitionRow({
  label,
  value,
  emphasis,
  small,
}: {
  label: string
  value: string
  emphasis?: boolean
  small?: boolean
}) {
  return (
    <div className={small ? 'flex flex-wrap gap-x-2' : 'flex flex-wrap gap-x-2'}>
      <dt className={`shrink-0 font-medium ${small ? 'text-slate-500' : 'text-slate-500'}`}>
        {label}:
      </dt>
      <dd className={emphasis ? 'font-medium text-slate-900' : 'text-slate-700'}>{value}</dd>
    </div>
  )
}

function Statistic({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">{detail}</p>
    </div>
  )
}
