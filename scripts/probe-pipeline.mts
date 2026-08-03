/**
 * End-to-end pipeline check against live APIs and the live model.
 *
 *   npx tsx --env-file=.env.local scripts/probe-pipeline.mts
 *
 * Spends tokens. Not part of `npm test`.
 */
import { DEFAULT_RUBRIC } from '../lib/domain/default-rubric'
import type { IntakeForm } from '../lib/domain/run'
import { collectEvidence, indicatorNeeds } from '../lib/evidence/collect'
import { assessParameters } from '../lib/pipeline/assess-parameters'
import { parseProject, unaddressedParameters } from '../lib/pipeline/parse-project'

const form: IntakeForm = {
  projectName: 'Turkana Remote Hypertension Monitoring Pilot',
  iso3: 'KEN',
  regionName: 'Turkana County',
  geoScope: 'rural_area',
  diseaseFocus: ['Hypertension'],
  monitoringScenario:
    'Bluetooth blood-pressure cuff, twice-daily readings synced to a clinic dashboard.',
  targetPopulation: 'Adults aged 50 and over with diagnosed stage 1 or 2 hypertension.',
  targetsOlderAdults: true,
  targetsRuralPopulation: true,
  targetsLowIncomePopulation: true,
  expectedCoverage: '400 participants over 12 months',
  devicesRequired: ['Omron Bluetooth cuff', 'participant-owned Android smartphone'],
  requiresSmartphone: true,
  requiresHomeInternet: false,
  offlineCapable: false,
  devicesProvided: true,
  trainingProvided: true,
  technicalSupportProvided: true,
  dataUploadWorkflow:
    'Readings sync over mobile data; the app needs a live connection to submit.',
  clinicalResponseWorkflow:
    'Readings above 160/100 alert the duty nurse, who calls the patient within 48 hours.',
  participantsCanAccessOwnData: false,
  languagesSupported: ['English', 'Swahili'],
  stage: 'design',
}

const pastedText = `Pregnant women are excluded from the pilot. Patients with more than
two comorbid conditions are excluded to simplify the clinical protocol. A single
30-minute onboarding session is delivered at enrolment. A telephone helpline
operates weekdays 9am-5pm. This programme will improve access to care for
underserved rural populations.`

const started = Date.now()

console.log('1 fetching contextual evidence…')
const { bundle, summary } = await collectEvidence(DEFAULT_RUBRIC, {
  iso3: form.iso3,
  geoScope: form.geoScope,
})
console.log(
  `  ${summary.usable}/${summary.total} indicators, ${bundle.spreads.length} sub-national spreads`,
)

console.log('2 parsing the programme…')
const availableKeys = [...indicatorNeeds(DEFAULT_RUBRIC).keys()]
const { parsed, outputTokens: parseTokens } = await parseProject(
  DEFAULT_RUBRIC,
  availableKeys,
  { form, pastedText },
  'en',
)
console.log(`  summary: ${parsed.summary.slice(0, 160)}…`)
console.log(`  explicit exclusions: ${parsed.explicitExclusions.join('; ') || '(none)'}`)
console.log(`  addressed: ${parsed.parametersAddressed.join(', ') || '(none)'}`)
const unaddressed = unaddressedParameters(DEFAULT_RUBRIC, parsed)
console.log(`  UNADDRESSED (assumptions): ${unaddressed.join(', ')}`)
if (parsed.unsupportedClaims.length > 0) {
  console.log(`  unsupported claims: ${parsed.unsupportedClaims.join(' | ')}`)
}

console.log('3 assessing parameters…')
const result = await assessParameters(DEFAULT_RUBRIC, form.stage, parsed, bundle, 'en')

const order = { critical: 0, high: 1, moderate: 2, low: 3 } as const
const sorted = [...result.assessments].sort(
  (a, b) => order[a.riskLevel] - order[b.riskLevel],
)

console.log(`\n${'='.repeat(78)}\nASSESSMENT — ${form.projectName}\n${'='.repeat(78)}`)
for (const a of sorted) {
  const benchmark = DEFAULT_RUBRIC.parameters.find((p) => p.id === a.parameterId)?.benchmark
  const field = benchmark ? ` | field: ${benchmark.yesPct}% of n=${benchmark.n}` : ''
  console.log(
    `\n${a.riskLevel.toUpperCase()} · ${a.verdict} · ${a.confidence} confidence — ${a.parameterId}${field}`,
  )
  console.log(`  ${a.rationale}`)
  if (a.assumptionSurfaced) console.log(`  ASSUMPTION: ${a.assumptionSurfaced}`)
  if (a.affectedGroups.length > 0) console.log(`  affects: ${a.affectedGroups.join(', ')}`)
  if (a.citedIndicatorKeys.length > 0) console.log(`  cites: ${a.citedIndicatorKeys.join(', ')}`)
}

console.log(`\n${'='.repeat(78)}`)
const counts = sorted.reduce<Record<string, number>>((acc, a) => {
  acc[a.verdict] = (acc[a.verdict] ?? 0) + 1
  return acc
}, {})
console.log('verdicts:', counts)
console.log(
  `reporting completeness: ${Math.round(
    ((sorted.length - (counts.not_reported ?? 0)) / sorted.length) * 100,
  )}% (field average was 28%)`,
)
if (result.failedParameterIds.length > 0) {
  console.log(`FAILED (need manual review): ${result.failedParameterIds.join(', ')}`)
}
if (result.numericFindings.size > 0) {
  console.log('\nNUMERIC GUARD FLAGGED:')
  for (const [id, findings] of result.numericFindings) {
    for (const f of findings) console.log(`  ${id}: ${f.literal} — "${f.context.slice(0, 80)}"`)
  }
} else {
  console.log('numeric guard: all cited figures trace to retrieved evidence')
}
console.log(
  `\ntokens out: ${parseTokens + result.outputTokens} · elapsed ${(
    (Date.now() - started) / 1000
  ).toFixed(1)}s`,
)
