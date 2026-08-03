import type { IntakeForm } from '@/lib/domain/run'
import type { RubricConfig } from '@/lib/domain/rubric'
import { activeParameters } from '@/lib/domain/rubric'

/**
 * Prompts for reading submitted material into a structured profile.
 *
 * The distinction this prompt has to get right is EXCLUSION versus SILENCE.
 * "Pregnant women are excluded" is a stated decision; never mentioning pregnancy
 * is an unexamined assumption. Collapsing the two would destroy the assessment's
 * central finding, so the instruction is emphatic about it.
 */

export const PARSE_SHAPE = `{
  "summary": "string",
  "monitoringDescription": "string",
  "targetPopulation": "string",
  "explicitExclusions": ["string"],
  "participantRequirements": ["string"],
  "providedSupports": ["string"],
  "parametersAddressed": ["parameter_id"],
  "unsupportedClaims": ["string"],
  "suggestedIndicatorKeys": ["indicator_key"]
}`

/**
 * Stable prefix: identical for every run with the same rubric, so it is
 * cacheable. Do not interpolate programme-specific text here.
 */
export function parseSystemPrompt(
  rubric: RubricConfig,
  availableIndicatorKeys: string[],
): string {
  const parameters = activeParameters(rubric)
    .map((p) => `- ${p.id}: ${p.question.en}`)
    .join('\n')

  return `You read digital health programme documentation and extract what it does and does not say.

Rules that matter more than completeness:

1. Report only what the material states. Do not infer and do not be generous. A
   programme mentioning a single training session has addressed digital literacy
   only in the weakest sense — include it, and let the assessment stage judge
   sufficiency.

2. Distinguish EXCLUSION from SILENCE. "Pregnant women are excluded" belongs in
   explicitExclusions. Never mentioning pregnancy is silence: omit it from
   parametersAddressed and do NOT record it as an exclusion. Confusing these two
   is the worst error you can make here.

3. Never invent a figure. If the material gives no number, supply none.

4. Put promotional claims made without support into unsupportedClaims — for
   example "improves access for underserved populations" with nothing behind it.

Equity parameters, referenced by id:
${parameters}

Contextual indicators available for retrieval (use these keys only):
${availableIndicatorKeys.join(', ')}

Reply with JSON only.`
}

/** The structured form rendered as prose, so the model reads one description. */
export function describeForm(form: IntakeForm): string {
  const yesNo = (value: boolean) => (value ? 'yes' : 'no')
  const lines = [
    `Programme name: ${form.projectName}`,
    `Country: ${form.iso3}${form.regionName ? ` — ${form.regionName}` : ''}`,
    `Geographic scope: ${form.geoScope}`,
    `Conditions monitored: ${form.diseaseFocus.join(', ')}`,
    `Monitoring scenario: ${form.monitoringScenario}`,
    `Target population: ${form.targetPopulation}`,
    `Includes adults 65+: ${yesNo(form.targetsOlderAdults)}`,
    `Includes rural residents: ${yesNo(form.targetsRuralPopulation)}`,
    `Includes low-income households: ${yesNo(form.targetsLowIncomePopulation)}`,
    form.expectedCoverage ? `Expected coverage: ${form.expectedCoverage}` : null,
    form.devicesRequired.length > 0
      ? `Devices required: ${form.devicesRequired.join(', ')}`
      : null,
    `Requires a smartphone: ${yesNo(form.requiresSmartphone)}`,
    `Requires home internet: ${yesNo(form.requiresHomeInternet)}`,
    `Works offline: ${yesNo(form.offlineCapable)}`,
    `Devices provided free: ${yesNo(form.devicesProvided)}`,
    `Training provided: ${yesNo(form.trainingProvided)}`,
    `Ongoing technical support: ${yesNo(form.technicalSupportProvided)}`,
    form.dataUploadWorkflow ? `Data upload workflow: ${form.dataUploadWorkflow}` : null,
    form.clinicalResponseWorkflow
      ? `Clinical response workflow: ${form.clinicalResponseWorkflow}`
      : null,
    form.participantsCanAccessOwnData === null
      ? 'Participant access to own data: not stated'
      : `Participant access to own data: ${yesNo(form.participantsCanAccessOwnData)}`,
    form.languagesSupported.length > 0
      ? `Languages supported: ${form.languagesSupported.join(', ')}`
      : 'Languages supported: not stated',
    `Project stage: ${form.stage}`,
  ]
  return lines.filter((line): line is string => line !== null).join('\n')
}

/** Variable content: goes in the user message, after the cacheable prefix. */
export function parseUserPrompt(sections: string[]): string {
  return sections.join('\n\n')
}

/** Used when documents are attached and read by the long-context model. */
export function parseDocumentUserPrompt(sections: string[]): string {
  return (
    `${sections.join('\n\n')}\n\n` +
    `The attached document(s) are the primary source. Where they conflict with ` +
    `the form, prefer the document and note the discrepancy in unsupportedClaims.\n\n` +
    `Return JSON matching:\n${PARSE_SHAPE}`
  )
}
