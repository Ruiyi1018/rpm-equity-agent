import { z } from 'zod'
import type { IntakeForm, Language } from '@/lib/domain/run'
import type { RubricConfig } from '@/lib/domain/rubric'
import { activeParameters } from '@/lib/domain/rubric'
import { completeJson, extractJsonObject } from '@/lib/llm/json'
import { qwenLongIngestor } from '@/lib/llm/documents'
import { withOutputLanguage } from '@/lib/llm/prompts/language'
import {
  PARSE_SHAPE,
  describeForm,
  parseDocumentUserPrompt,
  parseSystemPrompt,
  parseUserPrompt,
} from '@/lib/llm/prompts/parse'

/**
 * Reads the submitted material into a structured profile of the programme.
 *
 * Runs before any evidence is fetched, because what the programme *is* determines
 * which contextual indicators matter. It also produces the first equity-relevant
 * observation: which parameters the material says nothing about.
 *
 * Prompt text lives in lib/llm/prompts/parse.ts.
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
   * than silence, so it is kept separate from it.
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

export { describeForm }

export async function parseProject(
  rubric: RubricConfig,
  availableIndicatorKeys: string[],
  input: ParseInput,
  language: Language,
): Promise<ParseResult> {
  const { form, pastedText, documentFileIds = [] } = input
  const system = withOutputLanguage(parseSystemPrompt(rubric, availableIndicatorKeys), language)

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
      parseDocumentUserPrompt(sections),
    )

    /**
     * Validated the same way as any other call: the long-context model has no
     * stronger schema guarantee than the others.
     */
    const extracted = extractJsonObject(raw)
    if (extracted) {
      try {
        const candidate = ParsedProjectSchema.safeParse(JSON.parse(extracted))
        if (candidate.success) {
          return {
            parsed: candidate.data,
            inputTokens: 0,
            outputTokens: 0,
            usedDocuments: true,
          }
        }
      } catch {
        /** Malformed JSON falls through to the repair path below. */
      }
    }
    /** Hand the raw extract to the standard path, which repairs and revalidates. */
    sections.push(`DOCUMENT EXTRACT (unvalidated)\n${raw.slice(0, 8000)}`)
  }

  const result = await completeJson(
    [
      { role: 'system', content: system },
      { role: 'user', content: parseUserPrompt(sections) },
    ],
    ParsedProjectSchema,
    { shapeHint: PARSE_SHAPE },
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
 * exists to surface, so they are computed from the parse rather than left for the
 * assessment stage to notice.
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
