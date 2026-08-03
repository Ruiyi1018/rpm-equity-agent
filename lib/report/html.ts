import { isMissing, SOURCE_LABELS, spreadStats } from '@/lib/domain/evidence'
import type { Verdict } from '@/lib/domain/rubric'
import { getIndicator } from '@/lib/evidence/catalogue'
import type { Report } from './build'

/**
 * Renders the report as a single self-contained HTML file.
 *
 * No external CSS, fonts, scripts or images — the file works offline, can be
 * emailed, and prints. This is the constraint that ruled out a charting library:
 * the one chart needed is a bar list, which is plain CSS and survives export
 * intact.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const VERDICT_LABEL: Record<Verdict, string> = {
  adequate: 'Adequate',
  partial: 'Partial',
  inadequate: 'Inadequate',
  not_reported: 'Not reported',
}

const PRIORITY_LABEL = {
  immediate: 'Immediate',
  before_launch: 'Before launch',
  monitor_during_implementation: 'Monitor during implementation',
  later_optimisation: 'Later optimisation',
} as const

const PRIORITY_ORDER = [
  'immediate',
  'before_launch',
  'monitor_during_implementation',
  'later_optimisation',
] as const

const STYLES = `
:root { --ink:#0f172a; --muted:#64748b; --line:#e2e8f0; --bg:#f8fafc; }
* { box-sizing:border-box; }
body { margin:0; padding:0; background:var(--bg); color:var(--ink);
  font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
.page { max-width:52rem; margin:0 auto; padding:3rem 1.5rem 5rem; }
h1 { font-size:1.6rem; margin:0 0 .25rem; letter-spacing:-.01em; }
h2 { font-size:1.05rem; margin:2.75rem 0 1rem; padding-bottom:.4rem;
  border-bottom:1px solid var(--line); letter-spacing:-.01em; }
h2 .n { color:#94a3b8; font-size:.75rem; font-weight:500; margin-right:.5rem; }
h3 { font-size:.9rem; margin:1.5rem 0 .6rem; }
p { margin:0 0 .75rem; }
.sub { color:var(--muted); font-size:.85rem; margin-bottom:1.5rem; }
.headline { border-left:3px solid var(--ink); padding-left:1rem; margin:1.5rem 0 0;
  font-size:1rem; }
.stats { display:flex; flex-wrap:wrap; gap:1rem; margin:2rem 0 0; }
.stat { flex:1 1 12rem; background:#fff; border:1px solid var(--line);
  border-radius:.5rem; padding:.9rem 1rem; }
.stat .label { font-size:.7rem; text-transform:uppercase; letter-spacing:.05em;
  color:var(--muted); font-weight:600; }
.stat .value { font-size:1.5rem; font-weight:600; letter-spacing:-.02em; margin:.2rem 0; }
.stat .detail { font-size:.72rem; color:var(--muted); line-height:1.45; }
.card { background:#fff; border:1px solid var(--line); border-radius:.5rem;
  padding:1rem; margin-bottom:.9rem; }
.tags { display:flex; flex-wrap:wrap; gap:.4rem; align-items:baseline; margin-bottom:.4rem; }
.tag { font-size:.72rem; font-weight:600; padding:.15rem .45rem; border-radius:.25rem; }
.v-adequate { background:#d1fae5; color:#065f46; }
.v-partial { background:#fef3c7; color:#78350f; }
.v-inadequate { background:#fee2e2; color:#7f1d1d; }
.v-not_reported { background:#0f172a; color:#fff; }
.risk { font-size:.75rem; font-weight:600; }
.r-low { color:#64748b; } .r-moderate { color:#a16207; }
.r-high { color:#c2410c; } .r-critical { color:#b91c1c; }
.conf { font-size:.72rem; color:#94a3b8; }
.paper-wording { font-size:.75rem; font-style:italic; color:var(--muted); margin:.2rem 0 .5rem; }
.assumption { border-left:3px solid var(--ink); background:var(--bg);
  padding:.55rem .8rem; margin:.7rem 0; border-radius:0 .25rem .25rem 0; }
.assumption .k { font-size:.68rem; text-transform:uppercase; letter-spacing:.05em;
  font-weight:600; color:var(--muted); }
dl { margin:.7rem 0 0; font-size:.78rem; }
dl div { display:flex; gap:.4rem; margin-bottom:.2rem; flex-wrap:wrap; }
dt { color:var(--muted); flex-shrink:0; font-weight:500; }
dd { margin:0; }
.bench { font-size:.72rem; color:var(--muted); border-top:1px solid #f1f5f9;
  margin-top:.7rem; padding-top:.5rem; }
table { width:100%; border-collapse:collapse; font-size:.78rem; background:#fff;
  border:1px solid var(--line); border-radius:.5rem; overflow:hidden; }
th { text-align:left; background:var(--bg); font-weight:600; padding:.45rem .6rem;
  border-bottom:1px solid var(--line); }
td { padding:.45rem .6rem; border-bottom:1px solid #f1f5f9; vertical-align:top; }
tr:last-child td { border-bottom:none; }
.flag { display:inline-block; font-size:.66rem; font-weight:600; padding:.1rem .3rem;
  border-radius:.2rem; background:#f1f5f9; color:#475569; margin-right:.25rem; }
.flag-warn { background:#fef3c7; color:#78350f; }
.note { font-size:.72rem; color:var(--muted); line-height:1.45; }
.spread { background:#fff; border:1px solid var(--line); border-radius:.5rem;
  padding:.9rem; margin-bottom:.9rem; }
.spread h4 { font-size:.82rem; margin:0 0 .15rem; }
.spread .meta { font-size:.7rem; color:var(--muted); margin-bottom:.6rem; }
.bar-row { display:flex; align-items:center; gap:.5rem; font-size:.72rem;
  margin-bottom:.28rem; }
.bar-label { width:7rem; flex-shrink:0; color:#475569; overflow:hidden;
  text-overflow:ellipsis; white-space:nowrap; }
.bar-track { flex:1; height:.85rem; background:#f1f5f9; border-radius:.2rem;
  overflow:hidden; }
.bar-fill { height:100%; border-radius:.2rem; }
.bar-bad { background:#f59e0b; } .bar-good { background:#10b981; }
.bar-neutral { background:#94a3b8; }
.bar-value { width:3.5rem; flex-shrink:0; text-align:right;
  font-variant-numeric:tabular-nums; }
.ellipsis { text-align:center; font-size:.7rem; color:#94a3b8; padding:.25rem 0; }
.callout { border-radius:.4rem; padding:.7rem .9rem; margin:1rem 0; font-size:.82rem; }
.callout-warn { background:#fffbeb; border:1px solid #fde68a; color:#78350f; }
.callout-bad { background:#fef2f2; border:1px solid #fecaca; color:#7f1d1d; }
.callout-ok { background:#ecfdf5; border:1px solid #a7f3d0; color:#065f46; }
.callout-dark { background:#0f172a; color:#e2e8f0; }
.callout-dark .k { font-size:.68rem; text-transform:uppercase; letter-spacing:.05em;
  font-weight:600; color:#94a3b8; }
.callout-dark li { margin-bottom:.6rem; }
.callout-dark .pid { font-family:ui-monospace,monospace; font-size:.68rem; color:#94a3b8; }
ul.plain { list-style:none; padding:0; margin:0; }
ul.plain li { margin-bottom:.55rem; padding-left:1rem; position:relative; }
ul.plain li::before { content:"•"; position:absolute; left:0; color:#94a3b8; }
.finding { border-left:2px solid #cbd5e1; padding-left:1rem; margin-bottom:1rem; }
.finding .spans { font-size:.72rem; color:var(--muted); margin-top:.2rem; }
footer { margin-top:3rem; padding-top:1rem; border-top:1px solid var(--line);
  font-size:.72rem; color:var(--muted); }
a { color:#475569; }
@media print {
  body { background:#fff; }
  .page { padding:0; max-width:none; }
  .card,.stat,.spread,table { break-inside:avoid; }
  h2 { break-after:avoid; }
}
`

export function renderReportHtml(report: Report): string {
  const rc = report.parameters.reportingCompleteness
  const generated = new Date(report.generatedAt)

  return `<!doctype html>
<html lang="${report.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(report.form.projectName)} — equity assessment</title>
<style>${STYLES}</style>
</head>
<body>
<div class="page">

<h1>${escapeHtml(report.form.projectName)}</h1>
<p class="sub">
  ${escapeHtml(report.countryName)}${
    report.form.regionName ? ` · ${escapeHtml(report.form.regionName)}` : ''
  } · ${escapeHtml(report.form.stage)} stage · assessed ${generated.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}
</p>

<p class="headline">${escapeHtml(report.summary.headline)}</p>

<div class="stats">
  <div class="stat">
    <div class="label">Reporting completeness</div>
    <div class="value">${rc.reportedPct}%</div>
    <div class="detail">${rc.reported} of ${rc.assessed} parameters addressed. Across the
      reviewed literature the average was ${rc.fieldReportedPct}%.</div>
  </div>
  <div class="stat">
    <div class="label">Highest risk</div>
    <div class="value">${report.riskAnalysis.highestRisk ?? '—'}</div>
    <div class="detail">${Object.entries(report.riskAnalysis.riskCounts)
      .filter(([, count]) => count > 0)
      .map(([level, count]) => `${count} ${level}`)
      .join(', ')}</div>
  </div>
  <div class="stat">
    <div class="label">Assumptions surfaced</div>
    <div class="value">${report.riskAnalysis.surfacedAssumptions.length}</div>
    <div class="detail">Design decisions the material leaves unexamined.</div>
  </div>
</div>

<h2><span class="n">1</span>Project design summary</h2>
<p>${escapeHtml(report.summary.projectSummary)}</p>
<dl>
  ${definition('Monitoring', report.summary.monitoring)}
  ${definition('Target population', report.summary.targetPopulation)}
  ${
    report.summary.explicitExclusions.length > 0
      ? definition('Explicitly excluded', report.summary.explicitExclusions.join('; '))
      : ''
  }
  ${
    report.summary.participantRequirements.length > 0
      ? definition('Required of participants', report.summary.participantRequirements.join('; '))
      : ''
  }
  ${
    report.summary.providedSupports.length > 0
      ? definition('Provided by the programme', report.summary.providedSupports.join('; '))
      : ''
  }
</dl>
${
  report.summary.unsupportedClaims.length > 0
    ? `<div class="callout callout-warn">
        <strong>Claims made without supporting evidence</strong>
        <ul class="plain" style="margin-top:.4rem">${report.summary.unsupportedClaims
          .map((claim) => `<li>${escapeHtml(claim)}</li>`)
          .join('')}</ul>
      </div>`
    : ''
}

<h2><span class="n">2</span>Local population and digital environment</h2>
${
  report.context.spreads.length > 0
    ? report.context.spreads.map(renderSpread).join('')
    : report.context.subnationalUnavailableReason
      ? `<p class="callout callout-warn">${escapeHtml(
          report.context.subnationalUnavailableReason,
        )} All findings below rest on national averages.</p>`
      : ''
}
${renderEvidenceTable(report.context.records)}

<h2><span class="n">3</span>Health system and policy environment</h2>
${renderEvidenceTable(report.healthSystem.records)}
${
  report.healthSystem.policyRecords.length > 0
    ? `<h3>Digital health policy</h3>
       <ul class="plain">${report.healthSystem.policyRecords
         .map((record) => {
           const name = getIndicator(record.indicatorKey)?.label.en ?? record.indicatorKey
           const observation = record.observation
           if (isMissing(observation)) {
             return `<li>${escapeHtml(name)}: <span class="note">no record for this country</span></li>`
           }
           if (observation.kind === 'categorical') {
             return `<li>${escapeHtml(name)}: <strong>${escapeHtml(observation.value)}</strong>
               <span class="note">(${observation.provenance.year})</span></li>`
           }
           return ''
         })
         .join('')}</ul>`
    : ''
}

<h2><span class="n">4</span>Equity risk analysis</h2>
${report.riskAnalysis.crossCuttingFindings
  .map(
    (finding) => `<div class="finding">
      <p style="margin:0">${escapeHtml(finding.finding)}</p>
      ${
        finding.relatedParameterIds.length > 0
          ? `<p class="spans">Spans: ${escapeHtml(finding.relatedParameterIds.join(', '))}</p>`
          : ''
      }
    </div>`,
  )
  .join('')}
${
  report.riskAnalysis.surfacedAssumptions.length > 0
    ? `<div class="callout callout-dark">
        <div class="k">Unexamined assumptions</div>
        <p class="note" style="color:#94a3b8;margin:.3rem 0 .6rem">Where the material says
          nothing, it assumes something. These are the assumptions this programme makes
          without stating them.</p>
        <ul class="plain">${report.riskAnalysis.surfacedAssumptions
          .map(
            (item) =>
              `<li><span class="pid">${escapeHtml(item.parameterId)}</span><br>${escapeHtml(
                item.assumption,
              )}</li>`,
          )
          .join('')}</ul>
      </div>`
    : ''
}

<h2><span class="n">5</span>Parameter-by-parameter assessment</h2>
<div class="tags" style="margin-bottom:.9rem">
${(Object.keys(VERDICT_LABEL) as Verdict[])
  .filter((verdict) => report.parameters.verdictCounts[verdict] > 0)
  .map(
    (verdict) =>
      `<span class="tag v-${verdict}">${report.parameters.verdictCounts[verdict]} ${VERDICT_LABEL[
        verdict
      ].toLowerCase()}</span>`,
  )
  .join('')}
</div>
${report.parameters.assessed
  .map((item) => {
    const a = item.assessment
    return `<div class="card">
      <div class="tags">
        <strong>${escapeHtml(item.label.en)}</strong>
        <span class="tag v-${a.verdict}">${VERDICT_LABEL[a.verdict]}</span>
        <span class="risk r-${a.riskLevel}">${a.riskLevel} risk</span>
        <span class="conf">${a.confidence} confidence</span>
      </div>
      ${item.paperWording ? `<p class="paper-wording">${escapeHtml(item.paperWording)}</p>` : ''}
      <p>${escapeHtml(a.rationale)}</p>
      ${
        a.assumptionSurfaced
          ? `<div class="assumption"><div class="k">Assumption</div>${escapeHtml(
              a.assumptionSurfaced,
            )}</div>`
          : ''
      }
      <dl>
        ${a.affectedGroups.length > 0 ? definition('Affects', a.affectedGroups.join(', ')) : ''}
        ${a.informationNeeded ? definition('Information needed', a.informationNeeded) : ''}
        ${
          item.citations.length > 0
            ? definition(
                'Cites',
                item.citations
                  .map((r) => getIndicator(r.indicatorKey)?.label.en ?? r.indicatorKey)
                  .join(', '),
              )
            : ''
        }
      </dl>
      ${item.benchmarkNote ? `<p class="bench">${escapeHtml(item.benchmarkNote)}</p>` : ''}
      ${
        item.numericFindings.length > 0
          ? `<p class="callout callout-bad" style="margin:.6rem 0 0">Untraceable figures:
             ${escapeHtml(item.numericFindings.map((f) => f.literal).join(', '))}</p>`
          : ''
      }
    </div>`
  })
  .join('')}

<h2><span class="n">6</span>Evidence sources and data quality</h2>
<p class="note">${report.evidence.records.length} indicators retrieved from ${escapeHtml(
    report.evidence.sources
      .map(
        (s) =>
          `${SOURCE_LABELS[s.source as keyof typeof SOURCE_LABELS] ?? s.source} (${s.count})`,
      )
      .join(', '),
  )}.</p>
${renderEvidenceTable(report.evidence.records)}
${
  report.evidence.missing.length > 0
    ? `<h3>Could not be established</h3>
       <ul class="plain">${report.evidence.missing
         .map((record) => {
           const observation = record.observation
           if (!isMissing(observation)) return ''
           const name = getIndicator(record.indicatorKey)?.label.en ?? record.indicatorKey
           return `<li><strong>${escapeHtml(name)}</strong> — ${escapeHtml(observation.detail)}</li>`
         })
         .join('')}</ul>`
    : ''
}

<h2><span class="n">7</span>Prioritised recommendations</h2>
${PRIORITY_ORDER.map((priority) => {
  const items = report.recommendations.filter((r) => r.priority === priority)
  if (items.length === 0) return ''
  return `<h3>${PRIORITY_LABEL[priority]} <span class="note">(${items.length})</span></h3>
  ${items
    .map(
      (rec) => `<div class="card">
      <p style="font-weight:500;margin:0">${escapeHtml(rec.measure)}</p>
      <dl>
        ${definition('Risk addressed', rec.risk)}
        ${
          rec.affectedGroups.length > 0
            ? definition('Affected groups', rec.affectedGroups.join(', '))
            : ''
        }
        ${rec.informationNeeded ? definition('Information needed', rec.informationNeeded) : ''}
        ${
          rec.citedIndicatorKeys.length > 0
            ? definition(
                'Evidence basis',
                rec.citedIndicatorKeys
                  .map((key) => getIndicator(key)?.label.en ?? key)
                  .join(', '),
              )
            : ''
        }
      </dl>
    </div>`,
    )
    .join('')}`
}).join('')}

<h2><span class="n">8</span>Uncertainty and limitations</h2>
<ul class="plain">${report.uncertainty.statements
    .map((statement) => `<li>${escapeHtml(statement)}</li>`)
    .join('')}</ul>
${
  report.uncertainty.failedParameterIds.length > 0
    ? `<p class="callout callout-warn"><strong>Needs manual review:</strong>
       ${escapeHtml(report.uncertainty.failedParameterIds.join(', '))} could not be assessed
       automatically and were not given a substituted verdict.</p>`
    : ''
}
${
  report.uncertainty.unsupportedFigures.length > 0
    ? `<div class="callout callout-bad">
        <strong>Figures that could not be traced to a source</strong>
        <ul class="plain" style="margin-top:.4rem">${report.uncertainty.unsupportedFigures
          .map(
            (figure) =>
              `<li><strong>${escapeHtml(figure.literal)}</strong> in ${escapeHtml(
                figure.where,
              )}: “${escapeHtml(figure.context)}”</li>`,
          )
          .join('')}</ul>
      </div>`
    : `<p class="callout callout-ok">Every figure cited in this report was checked against
       the source it came from.</p>`
}
<h3>Boundaries of this analysis</h3>
<ul class="plain">${report.uncertainty.aiBoundaries
    .map((boundary) => `<li>${escapeHtml(boundary)}</li>`)
    .join('')}</ul>

<footer>
  Rubric ${escapeHtml(report.rubricVersion)} · generated ${generated.toISOString()}<br>
  Contextual indicators from the World Bank, the WHO Global Health Observatory and
  The DHS Program. The equity framework adapts the 11 parameters of Abejirinde et al.,
  npj Digital Medicine 8:320 (2025), derived from PROGRESS-Plus and the digital
  determinants of health.
</footer>

</div>
</body>
</html>`
}

function definition(label: string, value: string): string {
  return `<div><dt>${escapeHtml(label)}:</dt><dd>${escapeHtml(value)}</dd></div>`
}

function renderSpread(spread: Report['context']['spreads'][number]): string {
  const stats = spreadStats(spread)
  const indicator = getIndicator(spread.indicatorKey)
  const polarity = indicator?.polarity ?? 'neutral'
  const sorted = [...spread.areas].sort((a, b) => a.value - b.value)
  const max = Math.max(...sorted.map((a) => a.value))
  const isPercent = spread.unit.trimStart().startsWith('%')
  const format = (value: number) => `${value.toFixed(1)}${isPercent ? '%' : ''}`

  const toneFor = (position: 'lowest' | 'highest') => {
    if (polarity === 'neutral') return 'neutral'
    const lowIsBad = polarity === 'higher_is_better'
    if (position === 'lowest') return lowIsBad ? 'bad' : 'good'
    return lowIsBad ? 'good' : 'bad'
  }

  const bar = (
    area: { areaName: string; value: number },
    tone: string,
  ) => `<div class="bar-row">
    <span class="bar-label">${escapeHtml(area.areaName)}</span>
    <span class="bar-track"><span class="bar-fill bar-${tone}" style="width:${Math.max(
      2,
      (area.value / max) * 100,
    ).toFixed(1)}%"></span></span>
    <span class="bar-value">${format(area.value)}</span>
  </div>`

  const lowest = sorted.slice(0, 3)
  const highest = sorted.slice(-3)
  const hidden = sorted.length - lowest.length - highest.length

  const worst = polarity === 'higher_is_worse' ? stats.max : stats.min
  const best = polarity === 'higher_is_worse' ? stats.min : stats.max

  return `<div class="spread">
    <h4>${escapeHtml(spread.indicatorName)}</h4>
    <p class="meta">${escapeHtml(spread.surveyId)} · ${spread.areas.length} areas · ${escapeHtml(
      spread.unit,
    )}</p>
    ${lowest.map((area) => bar(area, toneFor('lowest'))).join('')}
    ${
      hidden > 0
        ? `<p class="ellipsis">… ${hidden} more areas (median ${format(stats.median)}) …</p>`
        : ''
    }
    ${highest.map((area) => bar(area, toneFor('highest'))).join('')}
    ${
      stats.ratio !== null && stats.ratio >= 1.3
        ? `<p class="note" style="border-top:1px solid #f1f5f9;margin-top:.6rem;padding-top:.5rem">
           <strong>${stats.ratio.toFixed(1)}× spread</strong> across areas.${
             polarity === 'neutral'
               ? ' A national average would conceal this.'
               : ` ${escapeHtml(worst.areaName)} is worst placed at ${format(
                   worst.value,
                 )} against ${format(best.value)} in ${escapeHtml(
                   best.areaName,
                 )} — a national average would conceal this.`
           }</p>`
        : ''
    }
  </div>`
}

function renderEvidenceTable(records: Report['evidence']['records']): string {
  if (records.length === 0) return '<p class="note">No indicators retrieved.</p>'

  return `<table>
    <thead><tr>
      <th>Indicator</th><th>Value</th><th>Year</th><th>Level</th>
      <th>Source</th><th>Applicability</th>
    </tr></thead>
    <tbody>${records
      .map((record) => {
        const observation = record.observation
        if (isMissing(observation)) return ''
        const indicator = getIndicator(record.indicatorKey)
        const { provenance } = observation

        const value =
          observation.kind === 'categorical'
            ? escapeHtml(observation.value)
            : `${
                Math.abs(observation.value) >= 100
                  ? observation.value.toFixed(0)
                  : observation.value.toFixed(1)
              } ${escapeHtml(observation.unit)}`

        const flags = record.quality.flags
          .map(
            (flag) =>
              `<span class="flag${
                flag === 'stale' || flag === 'non_response' ? ' flag-warn' : ''
              }">${escapeHtml(flag.replace(/_/g, ' '))}</span>`,
          )
          .join('')

        return `<tr>
          <td>${escapeHtml(indicator?.label.en ?? record.indicatorKey)}</td>
          <td>${value}</td>
          <td>${provenance.year ?? '—'}</td>
          <td>${escapeHtml(provenance.geoLevel)}</td>
          <td><a href="${escapeHtml(provenance.sourceUrl)}">${escapeHtml(
            provenance.source.replace(/_/g, ' '),
          )}</a></td>
          <td>${flags}<span class="note">${escapeHtml(
            record.quality.applicabilityNote || 'Direct measure, current.',
          )}</span></td>
        </tr>`
      })
      .join('')}</tbody>
  </table>`
}
