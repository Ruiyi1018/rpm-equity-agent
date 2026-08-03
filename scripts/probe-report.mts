/**
 * Full end-to-end run: live APIs, live model, assembled report.
 *
 *   npx tsx --env-file=.env.local scripts/probe-report.mts
 *
 * Spends tokens. Not part of `npm test`.
 */
import { SAMPLE_FORM, SAMPLE_PASTED_TEXT } from '../lib/llm/prompts/fixtures'
import { runAssessment } from '../lib/pipeline/run'
import { isMissing } from '../lib/domain/evidence'

const outcome = await runAssessment(
  { form: SAMPLE_FORM, language: 'en', pastedText: SAMPLE_PASTED_TEXT },
  (event) => {
    const mark = event.status === 'done' ? '✓' : event.status === 'failed' ? '✗' : '·'
    const detail = event.detail ? ` — ${event.detail}` : ''
    if (event.status !== 'started' || event.detail) {
      console.log(`  ${mark} ${event.message}${detail}`)
    }
  },
)

const { report } = outcome
const rule = '─'.repeat(76)

console.log(`\n${rule}`)
console.log(`${report.form.projectName} — ${report.countryName}`)
console.log(rule)

console.log(`\nHEADLINE\n  ${report.summary.headline}`)

console.log(`\n1. PROJECT DESIGN SUMMARY`)
console.log(`  ${report.summary.projectSummary}`)
if (report.summary.explicitExclusions.length > 0) {
  console.log(`  Explicitly excluded: ${report.summary.explicitExclusions.join('; ')}`)
}
if (report.summary.unsupportedClaims.length > 0) {
  console.log(`  Unsupported claims: ${report.summary.unsupportedClaims.join(' | ')}`)
}

console.log(`\n2. LOCAL POPULATION & DIGITAL ENVIRONMENT (${report.context.records.length} indicators)`)
for (const spread of report.context.spreads) {
  const values = spread.areas.map((a) => a.value)
  console.log(
    `  ${spread.indicatorName}: ${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)} ` +
      `across ${spread.areas.length} areas (${spread.surveyId})`,
  )
}

console.log(`\n3. HEALTH SYSTEM & POLICY (${report.healthSystem.records.length} indicators, ${report.healthSystem.policyRecords.length} policy records)`)
for (const record of report.healthSystem.policyRecords) {
  const o = record.observation
  if (isMissing(o)) {
    console.log(`  ${record.indicatorKey}: not available`)
  } else if (o.kind === 'categorical') {
    console.log(`  ${record.indicatorKey}: "${o.value}" (${o.provenance.year})`)
  }
}

console.log(`\n4. EQUITY RISK ANALYSIS`)
console.log(`  risk profile: ${JSON.stringify(report.riskAnalysis.riskCounts)}`)
console.log(`  highest: ${report.riskAnalysis.highestRisk}`)
console.log(`\n  Cross-cutting findings:`)
for (const finding of report.riskAnalysis.crossCuttingFindings) {
  console.log(`  • ${finding.finding}`)
  if (finding.relatedParameterIds.length > 0) {
    console.log(`      spans: ${finding.relatedParameterIds.join(', ')}`)
  }
}
console.log(`\n  Assumptions surfaced (${report.riskAnalysis.surfacedAssumptions.length}):`)
for (const item of report.riskAnalysis.surfacedAssumptions.slice(0, 4)) {
  console.log(`  • ${item.parameterId}: ${item.assumption.slice(0, 130)}`)
}

console.log(`\n5. PARAMETER RESULTS`)
console.log(`  verdicts: ${JSON.stringify(report.parameters.verdictCounts)}`)
const rc = report.parameters.reportingCompleteness
console.log(
  `  reporting completeness: ${rc.reportedPct}% (${rc.reported}/${rc.assessed}) ` +
    `vs ${rc.fieldReportedPct}% average in the reviewed literature`,
)
console.log(`\n  Benchmark comparisons:`)
for (const item of report.parameters.assessed.slice(0, 4)) {
  console.log(`  ${item.label.en} — ${item.assessment.verdict}`)
  if (item.benchmarkNote) console.log(`      ${item.benchmarkNote}`)
}

console.log(`\n6. EVIDENCE SOURCES`)
for (const source of report.evidence.sources) {
  console.log(`  ${source.source}: ${source.count} indicators`)
}
console.log(`  missing: ${report.evidence.missing.length}`)

console.log(`\n7. PRIORITISED RECOMMENDATIONS (${report.recommendations.length})`)
const priorities = [
  'immediate',
  'before_launch',
  'monitor_during_implementation',
  'later_optimisation',
] as const
for (const priority of priorities) {
  const items = report.recommendations.filter((r) => r.priority === priority)
  if (items.length === 0) continue
  console.log(`\n  ${priority.replace(/_/g, ' ').toUpperCase()} (${items.length})`)
  for (const rec of items) {
    console.log(`  • ${rec.measure}`)
    console.log(`      risk: ${rec.risk}`)
    console.log(`      affects: ${rec.affectedGroups.join(', ')}`)
    if (rec.informationNeeded) console.log(`      needs: ${rec.informationNeeded}`)
  }
}

console.log(`\n8. UNCERTAINTY & LIMITATIONS`)
for (const statement of report.uncertainty.statements) {
  console.log(`  • ${statement}`)
}
if (report.uncertainty.failedParameterIds.length > 0) {
  console.log(`  ! needs manual review: ${report.uncertainty.failedParameterIds.join(', ')}`)
}
if (report.uncertainty.unsupportedFigures.length > 0) {
  console.log(`  ! untraceable figures:`)
  for (const figure of report.uncertainty.unsupportedFigures) {
    console.log(`      ${figure.literal} in ${figure.where}: "${figure.context.slice(0, 70)}"`)
  }
} else {
  console.log(`  ✓ every cited figure traces to retrieved evidence`)
}
console.log(`\n  AI boundaries:`)
for (const boundary of report.uncertainty.aiBoundaries) {
  console.log(`  • ${boundary}`)
}

console.log(`\n${rule}`)
console.log(
  `tokens: ${outcome.inputTokens} in / ${outcome.outputTokens} out · ` +
    `${(outcome.elapsedMs / 1000).toFixed(1)}s`,
)
