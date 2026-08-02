/**
 * Live smoke test for the evidence layer. Hits the real World Bank, WHO GHO and
 * DHS APIs — no model involved.
 *
 *   npx tsx scripts/probe-evidence.ts KEN rural_area
 */
import { DEFAULT_RUBRIC } from '../lib/domain/default-rubric'
import { isMissing, spreadStats } from '../lib/domain/evidence'
import type { GeoScope } from '../lib/domain/run'
import { collectEvidence } from '../lib/evidence/collect'
import { getIndicator } from '../lib/evidence/catalogue'

const iso3 = (process.argv[2] ?? 'KEN').toUpperCase()
const geoScope = (process.argv[3] ?? 'rural_area') as GeoScope

const started = Date.now()
const { bundle, summary } = await collectEvidence(DEFAULT_RUBRIC, { iso3, geoScope })
const elapsed = ((Date.now() - started) / 1000).toFixed(1)

console.log(`\n${bundle.countryName} (${bundle.iso3}) — scope: ${geoScope} — ${elapsed}s\n`)

console.log('INDICATORS')
for (const record of bundle.records) {
  const indicator = getIndicator(record.indicatorKey)
  const name = (indicator?.label.en ?? record.indicatorKey).slice(0, 44).padEnd(44)
  const flags = record.quality.flags.length ? ` [${record.quality.flags.join(',')}]` : ''

  if (isMissing(record.observation)) {
    console.log(`  ${name} MISSING (${record.observation.reason})${flags}`)
    continue
  }
  if (record.observation.kind === 'categorical') {
    const year = record.observation.provenance.year
    console.log(`  ${name} "${record.observation.value.slice(0, 40)}" (${year})${flags}`)
    continue
  }
  const { value, unit, provenance } = record.observation
  console.log(
    `  ${name} ${String(value).padStart(9)} ${unit.slice(0, 18).padEnd(18)} (${provenance.year})${flags}`,
  )
}

console.log('\nSUBNATIONAL SPREADS')
if (bundle.spreads.length === 0) {
  console.log(`  none — ${bundle.subnationalUnavailableReason ?? 'no data'}`)
} else {
  for (const spread of bundle.spreads) {
    const stats = spreadStats(spread)
    console.log(`\n  ${spread.indicatorName} (${spread.surveyId}, ${spread.areas.length} areas)`)
    console.log(
      `    lowest  ${stats.min.areaName}: ${stats.min.value}${spread.unit.startsWith('%') ? '%' : ''}`,
    )
    console.log(`    highest ${stats.max.areaName}: ${stats.max.value}`)
    console.log(`    median  ${stats.median}`)
    if (stats.ratio !== null) console.log(`    ratio   ${stats.ratio.toFixed(2)}x`)
  }
}

console.log('\nQUALITY SUMMARY')
console.log(`  usable ${summary.usable}/${summary.total}, missing ${summary.missing}`)
console.log(`  stale ${summary.stale}, proxies ${summary.proxies}`)
console.log(`  national-for-subnational ${summary.nationalProxies}`)
console.log(`  non-responses ${summary.nonResponses}, imprecise ${summary.imprecise}`)
console.log(`  oldest reference year: ${summary.oldestYear}`)
if (summary.missingRequired.length > 0) {
  console.log(`  MISSING REQUIRED: ${summary.missingRequired.join(', ')}`)
}
console.log()
