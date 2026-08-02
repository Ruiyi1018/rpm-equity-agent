import { z } from 'zod'
import type { IntakeForm } from '@/lib/domain/run'
import type { RubricConfig } from '@/lib/domain/rubric'
import { activeParameters } from '@/lib/domain/rubric'
import { completeJson } from '@/lib/llm/json'
import { qwenLongIngestor } from '@/lib/llm/documents'

/**
 * Reads the submitted material into a structured profile of the programme.
 *
 * Runs before any evidence is fetched, because what the programme *is*
 * determines which contextual indicators matter. It also produces the first
 * equity-relevant observation: which parameters the material says nothing about.
 *
 * Silence is recorded here rather than inferred later. If a proposal never
 * mentions disability, that absence is captured as a fact about the document,
 * so the assessment can name the assumption instead of quietly scoring a gap.
 */

export const ParsedProjectSchema = z.object({
  /** Two or three sentences a reviewer could check against the source. */
  summary: z.string().min(20),
  /** What is measured, how often, with what device. */
  monitoringDescription: z.string(),
  /** Who the programme is for, as the material describes them. */
  targetPopulation: z.string(),
  /**
   * Groups the material explicitly excludes. Exclusion is a stronger finding
   * than silence and is kept separate from it.
   */
  explicitExclusions: z.array(z.string()),
  /** Requirements the programme places on a participant. */
  participantRequirements: z.array(z.string()),
  /** What the programme provides: devices, data, training, support. */
  providedSupports: z.array(z.string()),
  /**
   * Parameter ids the material addresses in some way. Everything else is
   * unaddressed, which the assessment treats as an assumption.
   */
  parametersAddressed: z.array(z.string()),
  /** Claims the material makes without evidence — flagged, not accepted. */
  unsupportedClaims: z.array(z.string()),
  /** Extra contextual indicators worth retrieving for this specific programme. */
  suggestedIndicatorKeys: z.array(z.string()),
})
export type ParsedProject = z.infer<typeof ParsedProjectSchema>

const SHAPE_HINT = `{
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

function systemPrompt(rubric: RubricConfig, availableIndicatorKeys: string[]): string {
  const parameters = activeParameters(rubric)
    .map((p) => `- ${p.id}: ${p.question.en}`)
    .join('\n')

  return `You read digital health programme documentation and extract what it does and does not say.

Rules that matter more than completeness:

1. Report only what the material states. If it does not address something, leave
   it out of "parametersAddressed" — do not infer, and do not be generous. A
   programme that mentions a single training session has addressed digital
   literacy only in the weakest sense; include it, and the assessment stage will
   judge sufficiency.
2. Distinguish EXCLUSION from SILENCE. "Pregnant women are excluded" belongs in
   explicitExclusions. Never mentioning pregnancy is silence: omit it from
   parametersAddressed and do not add it to exclusions.
3. Never invent a figure. If the material gives no number, do not supply one.
4. Put promotional claims made without support into "unsupportedClaims" — for
   example "improves access for underserved populations" with nothing behind it.

Equity parameters, referenced by id:
${parameters}

Contextual indicators available for retrieval (use these keys only):
${availableIndicatorKeys.join(', ')}

Reply with JSON only.`
}

export type ParseInput = {
  form: IntakeForm
  pastedText?: string
  documentFileIds?: string[]
}

export type ParseResult = {
  parsed: ParsedProject
  inputTokens: number
  outputTokens: number
  /** True when documents were read, for the provenance note in the report. */
  usedDocuments: boolean
}

/** The form rendered as prose, so the model sees one coherent description. */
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

export async function parseProject(
  rubric: RubricConfig,
  availableIndicatorKeys: string[],
  input: ParseInput,
): Promise<ParseResult> {
  const { form, pastedText, documentFileIds = [] } = input
  const system = systemPrompt(rubric, availableIndicatorKeys)

  const sections = [`STRUCTURED FORM\n${describeForm(form)}`]
  if (pastedText && pastedText.trim() !== '') {
    sections.push(`PASTED TEXT\n${pastedText.trim()}`)
  }

  /**
   * With documents, the long-context model reads them alongside the form so it
   * can reconcile the two — a proposal often contradicts what was typed in.
   */
  if (documentFileIds.length > 0) {
    const raw = await qwenLongIngestor.ask(
      documentFileIds,
      system,
      `${sections.join('\n\n')}\n\nThe attached document(s) are the primary source; ` +
        `where they conflict with the form, prefer the document and note the ` +
        `discrepancy in unsupportedClaims.\n\nReturn JSON matching:\n${SHAPE_HINT}`,
    )

    /**
     * Validated through the same repair ladder as any other call: the long
     * model has no stronger schema guarantee than the others.
     */
    const { extractJsonObject } = await import('@/lib/llm/json')
    const extracted = extractJsonObject(raw)
    if (extracted) {
      const candidate = ParsedProjectSchema.safeParse(JSON.parse(extracted))
      if (candidate.success) {
        return {
          parsed: candidate.data,
          inputTokens: 0,
          outputTokens: 0,
          usedDocuments: true,
        }
      }
    }
    /** Fall through to the standard path, which repairs and revalidates. */
    sections.push(`DOCUMENT EXTRACT (unvalidated)\n${raw.slice(0, 8000)}`)
  }

  const result = await completeJson(
    [
      { role: 'system', content: system },
      { role: 'user', content: sections.join('\n\n') },
    ],
    ParsedProjectSchema,
    { shapeHint: SHAPE_HINT },
  )

  return {
    parsed: result.data,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    usedDocuments: documentFileIds.length > 0,
  }
}

/**
 * Parameters the material never addressed. These are the assumptions the report
 * exists to surface, so they are computed from the parse rather than left for
 * the assessment stage to notice.
 */
export function unaddressedParameters(
  rubric: RubricConfig,
  parsed: ParsedProject,
): string[] {
  const addressed = new Set(parsed.parametersAddressed)
  return activeParameters(rubric)
    .map((p) => p.id)
    .filter((id) => !addressed.has(id))
}
