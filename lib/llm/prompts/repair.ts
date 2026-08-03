/**
 * Prompts for recovering from malformed JSON.
 *
 * Needed because Qwen offers `json_object` mode but not OpenAI's strict
 * `json_schema`, so a Zod schema is the only contract and something has to close
 * the gap when output does not satisfy it.
 *
 * The instruction is deliberately narrow: fix structure, never touch values. A
 * repair step that "helpfully" fills in a missing field would fabricate an
 * assessment, which is the one failure mode this whole system exists to prevent.
 */

export function retryWithErrorsPrompt(problem: string): string {
  return (
    `That response did not match the required shape:\n${problem}\n\n` +
    `Return the corrected JSON object only. Do not add commentary, and do not ` +
    `invent values to fill gaps — use null or an empty array where you genuinely ` +
    `have nothing.`
  )
}

export const REPAIR_SYSTEM =
  'You fix malformed JSON. Return only the corrected JSON object. ' +
  'Preserve every value exactly as given — never add, remove or alter data. ' +
  'Fix only structure, syntax and field names.'

export function repairUserPrompt(args: {
  shapeHint?: string
  problem: string
  malformed: string
}): string {
  return (
    `${args.shapeHint ? `Required shape:\n${args.shapeHint}\n\n` : ''}` +
    `Problem:\n${args.problem}\n\nMalformed JSON:\n${args.malformed}`
  )
}

/** Appended when a caller supplies a shape hint. */
export function shapeSuffix(shapeHint: string): string {
  return `\nReturn JSON matching this shape:\n${shapeHint}`
}

/** Satisfies DashScope's requirement that "JSON" appear in the messages. */
export const JSON_SENTINEL = 'Respond with a single valid JSON object and nothing else.'
