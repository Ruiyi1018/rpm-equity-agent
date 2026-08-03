import type { EvidenceBundle } from '@/lib/domain/evidence'
import { isMissing, spreadStats } from '@/lib/domain/evidence'
import type { EquityParameter, ProjectStage } from '@/lib/domain/rubric'
import type { Language } from '@/lib/domain/run'
import { getIndicator } from '@/lib/evidence/catalogue'

/**
 * Prompts for assessing each equity parameter.
 *
 * The most consequential prompt in the system. Two things it must do that a
 * generic "review this programme" instruction would not:
 *
 * 1. Treat silence as a finding and name the specific assumption behind it.
 * 2. Judge against the retrieved local context rather than against stated intent
 *    — a programme requiring a smartphone is not adequate because it means well.
 */

export const ASSESS_SHAPE = `{"assessments":[{
  "parameterId": "string (must match the id given)",
  "verdict": "adequate|partial|inadequate|not_reported",
  "riskLevel": "low|moderate|high|critical",
  "confidence": "high|moderate|low",
  "rationale": "string citing only supplied figures",
  "assumptionSurfaced": "string when verdict is not_reported, else null",
  "affectedGroups": ["string"],
  "citedIndicatorKeys": ["indicator_key"],
  "informationNeeded": "string"
}]}`

/**
 * Stable prefix — identical across every batch and every run, so this is the
 * part Qwen's automatic prefix cache can reuse. Keep programme- and
 * country-specific text out of it.
 */
export const ASSESS_SYSTEM = `You assess whether a remote patient monitoring programme is positioned to reach the people it intends to, given the conditions where it will actually run.

Non-negotiable rules:

1. NEVER state a figure that was not supplied to you. No estimates, no
   plausible-sounding percentages, no statistics recalled from training. If you
   need a number that is absent, name what is missing in "informationNeeded".

2. "not_reported" is a FINDING, not a blank. Use it when the material does not
   address the parameter at all. Then "assumptionSurfaced" must name the specific
   unexamined assumption — for example "assumes participants own a smartphone and
   can complete a Bluetooth pairing flow unaided" — NOT a restatement that
   information is missing. This is the single most important output you produce.

3. Judge against the CONTEXT, not against good intentions. A programme requiring
   a smartphone is not adequate merely because it says it supports users. If the
   supplied data shows ownership, electricity access or literacy is low where it
   will operate, that is inadequate regardless of intent.

4. Risk reflects consequences for the excluded, not inconvenience to the project.
   If a design gap means the people most affected by the condition cannot take
   part, that is high or critical even when the absolute numbers are small.

5. Confidence reflects the EVIDENCE, not your certainty of reasoning. National
   figures standing in for a sub-national target, dated data and proxy indicators
   all lower confidence. Say which limitation applies, in the rationale.

6. Write for a health-programme reviewer, not for a machine. Refer to indicators
   by name in prose ("rural population is 68%"), never by internal key
   ("rural_population_pct = 67.7878807128255"). Round as the evidence is shown to
   you. Put keys in "citedIndicatorKeys" instead.

Reply with JSON only.`

/**
 * Rounds to the precision the estimate supports.
 *
 * Sources return full float precision — World Bank reports rural population as
 * 67.7878807128255. Injected verbatim, the model quotes it back verbatim,
 * implying an accuracy the estimate does not have. The numeric guard tolerates
 * rounding, so a model citing 67.8 against a stored 67.7878 still validates.
 */
export function formatValue(value: number): string {
  if (Number.isInteger(value)) return String(value)
  if (Math.abs(value) >= 1000) return value.toFixed(0)
  if (Math.abs(value) >= 10) return value.toFixed(1)
  return value.toFixed(2)
}

/** Evidence for one batch: only the indicators those parameters asked for. */
export function renderEvidence(bundle: EvidenceBundle, indicatorKeys: string[]): string {
  const wanted = new Set(indicatorKeys)
  const lines: string[] = []

  for (const record of bundle.records) {
    if (!wanted.has(record.indicatorKey)) continue
    const indicator = getIndicator(record.indicatorKey)
    const name = indicator?.label.en ?? record.indicatorKey
    const observation = record.observation

    if (isMissing(observation)) {
      lines.push(`- ${name}: NOT AVAILABLE — ${observation.detail}`)
      continue
    }

    const flags =
      record.quality.flags.length > 0 ? ` [${record.quality.flags.join(', ')}]` : ''
    const caveat = record.quality.applicabilityNote
      ? `\n    caveat: ${record.quality.applicabilityNote}`
      : ''

    if (observation.kind === 'categorical') {
      lines.push(
        `- ${name}: "${observation.value}" ` +
          `(${observation.provenance.year}, ${observation.provenance.source})${flags}${caveat}` +
          `\n    cite as: ${record.indicatorKey}`,
      )
      continue
    }

    const interval =
      observation.low !== null && observation.high !== null
        ? ` (range ${formatValue(observation.low)}–${formatValue(observation.high)})`
        : ''
    lines.push(
      `- ${name}: ${formatValue(observation.value)} ${observation.unit}${interval} ` +
        `— ${observation.provenance.year}, ${observation.provenance.source}, ` +
        `${observation.provenance.geoLevel}${flags}${caveat}` +
        `\n    cite as: ${record.indicatorKey}`,
    )
  }

  for (const spread of bundle.spreads) {
    if (!wanted.has(spread.indicatorKey)) continue
    const stats = spreadStats(spread)
    lines.push(
      `- ${spread.indicatorName} ACROSS ${spread.areas.length} SUB-NATIONAL AREAS ` +
        `(${spread.surveyId}): lowest ${stats.min.areaName} ${formatValue(stats.min.value)}, ` +
        `highest ${stats.max.areaName} ${formatValue(stats.max.value)}, ` +
        `median ${formatValue(stats.median)}` +
        (stats.ratio !== null ? `, a ${stats.ratio.toFixed(1)}-fold spread` : '') +
        `\n    cite as: ${spread.indicatorKey}`,
    )
  }

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    lines.push(`- NOTE: ${bundle.subnationalUnavailableReason}`)
  }

  return lines.length > 0 ? lines.join('\n') : '(no contextual indicators for these parameters)'
}

/**
 * Whether the material addressed a parameter is stated per-parameter, because it
 * decides between judging adequacy and surfacing an assumption.
 */
export function renderParameters(
  parameters: EquityParameter[],
  addressed: Set<string>,
  language: Language = 'en',
): string {
  return parameters
    .map((parameter) => {
      const criteria = [
        `    adequate: ${parameter.criteria.adequate}`,
        `    partial: ${parameter.criteria.partial}`,
        `    inadequate: ${parameter.criteria.inadequate}`,
        `    not_reported: ${parameter.criteria.not_reported}`,
      ].join('\n')
      const silence = addressed.has(parameter.id)
        ? 'The submitted material addresses this in some form — judge whether adequately.'
        : 'The submitted material does NOT address this. Unless the context makes it ' +
          'genuinely irrelevant, the verdict is not_reported and you must name the ' +
          'assumption this silence implies.'
      return `PARAMETER ${parameter.id}\n  Question: ${parameter.question[language]}\n  ${silence}\n  Criteria:\n${criteria}`
    })
    .join('\n\n')
}

/**
 * How the project's stage changes what a recommendation should aim at. The paper
 * this rubric derives from is explicit that requiring all parameters of every
 * project is unrealistic, and that priorities shift across the lifecycle.
 */
export const STAGE_FRAMING: Record<ProjectStage, string> = {
  design:
    'The programme is at DESIGN stage, so recommendations can still change the design. ' +
    'Prioritise choices that are cheap to change now and expensive later.',
  pilot:
    'The programme is at PILOT stage. Focus on what the pilot should measure in order ' +
    'to test these assumptions before any wider rollout.',
  running:
    'The programme is RUNNING. Focus on who may already be excluded, and what should be ' +
    'monitored to detect it.',
  scaling:
    'The programme is SCALING UP. Focus on equity risks that grow with scale — a gap ' +
    'tolerable in a pilot may systematically exclude a population at scale.',
}

/** Variable content: the programme, its evidence, and the batch to assess. */
export function assessUserPrompt(args: {
  projectContext: string
  evidence: string
  parameters: string
  batchSize: number
}): string {
  return (
    `PROGRAMME\n${args.projectContext}\n\n` +
    `CONTEXTUAL EVIDENCE — the only figures you may cite\n${args.evidence}\n\n` +
    `ASSESS THESE ${args.batchSize} PARAMETERS\n\n${args.parameters}`
  )
}
