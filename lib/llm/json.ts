import type { z } from 'zod'
import { complete, LlmError, type Message } from './provider'

/**
 * Schema-validated JSON from a model that offers no schema guarantee.
 *
 * Qwen supports only `response_format: {type:'json_object'}` — never OpenAI's
 * strict `json_schema` — so a Zod schema is the ONLY contract. Getting valid,
 * correctly-shaped output is this module's job, via three escalating rungs:
 *
 *   1. Retry with the validation errors fed back, so the model can self-correct.
 *   2. Hand the malformed text to a cheap fast model whose only task is to
 *      reshape it. This fixes formatting faults without re-running expensive
 *      reasoning.
 *   3. Give up and report failure. Never fabricate a plausible object — a
 *      silently invented assessment is worse than an admitted gap.
 */

export class JsonExtractionError extends Error {
  constructor(
    message: string,
    readonly attempts: Attempt[],
  ) {
    super(message)
    this.name = 'JsonExtractionError'
  }
}

export type Attempt = {
  rung: 'initial' | 'retry_with_errors' | 'repair_model'
  ok: boolean
  problem?: string
  outputTokens: number
}

export type JsonResult<T> = {
  data: T
  attempts: Attempt[]
  inputTokens: number
  outputTokens: number
}

/**
 * Models wrap JSON in prose or fences even when told not to. Rather than failing
 * on a cosmetic problem, pull out the outermost balanced object.
 *
 * Brace counting is string-aware: a `}` inside a quoted value must not close the
 * object, and a naive `lastIndexOf('}')` would mis-slice any payload containing
 * braces in its prose — which assessment rationales routinely do.
 */
export function extractJsonObject(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const source = fenced ? fenced[1] : text

  const start = source.indexOf('{')
  if (start === -1) return null

  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < source.length; i++) {
    const char = source[i]

    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }

    if (char === '"') inString = true
    else if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) return source.slice(start, i + 1)
    }
  }

  return null
}

function parse(text: string): { ok: true; value: unknown } | { ok: false; problem: string } {
  const extracted = extractJsonObject(text)
  if (!extracted) {
    return { ok: false, problem: 'no JSON object found in the response' }
  }
  try {
    return { ok: true, value: JSON.parse(extracted) }
  } catch (error) {
    return {
      ok: false,
      problem: `JSON.parse failed: ${error instanceof Error ? error.message : 'unknown'}`,
    }
  }
}

/** Zod issues rendered compactly enough to hand back to a model. */
function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 12)
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)'
      return `- ${path}: ${issue.message}`
    })
    .join('\n')
}

export type CompleteJsonOptions = {
  role?: 'default' | 'document'
  temperature?: number
  signal?: AbortSignal
  /** Rendered shape hint appended to the prompt; see promptShape(). */
  shapeHint?: string
}

/**
 * Requests JSON and validates it against `schema`, escalating through the repair
 * ladder on failure.
 */
export async function completeJson<T>(
  messages: Message[],
  schema: z.ZodType<T>,
  options: CompleteJsonOptions = {},
): Promise<JsonResult<T>> {
  const { role = 'default', temperature, signal, shapeHint } = options
  const attempts: Attempt[] = []
  let inputTokens = 0
  let outputTokens = 0

  const prompt = shapeHint
    ? appendToLastUser(messages, `\nReturn JSON matching this shape:\n${shapeHint}`)
    : messages

  /* --- Rung 1: the plain request. --- */
  let lastText = ''
  let lastProblem = 'unknown'

  try {
    const first = await complete(prompt, { role, json: true, temperature, signal })
    inputTokens += first.inputTokens
    outputTokens += first.outputTokens
    lastText = first.text

    const parsed = parse(first.text)
    if (parsed.ok) {
      const validated = schema.safeParse(parsed.value)
      if (validated.success) {
        attempts.push({ rung: 'initial', ok: true, outputTokens: first.outputTokens })
        return { data: validated.data, attempts, inputTokens, outputTokens }
      }
      lastProblem = describeIssues(validated.error)
    } else {
      lastProblem = parsed.problem
    }
    attempts.push({
      rung: 'initial',
      ok: false,
      problem: lastProblem,
      outputTokens: first.outputTokens,
    })
  } catch (error) {
    /**
     * Truncation cannot be repaired — the remainder was never generated. Fail
     * immediately so the caller splits the request instead of paying twice.
     */
    if (error instanceof LlmError && error.kind === 'truncated') throw error
    attempts.push({
      rung: 'initial',
      ok: false,
      problem: error instanceof Error ? error.message : 'request failed',
      outputTokens: 0,
    })
    lastProblem = error instanceof Error ? error.message : 'request failed'
  }

  /* --- Rung 2: retry with the errors made explicit. --- */
  try {
    const retry = await complete(
      [
        ...prompt,
        { role: 'assistant', content: lastText || '(no output)' },
        {
          role: 'user',
          content:
            `That response did not match the required shape:\n${lastProblem}\n\n` +
            `Return the corrected JSON object only. Do not add commentary or ` +
            `invent values to fill gaps — use null or an empty array where you ` +
            `genuinely have nothing.`,
        },
      ],
      { role, json: true, temperature, signal },
    )
    inputTokens += retry.inputTokens
    outputTokens += retry.outputTokens

    const parsed = parse(retry.text)
    if (parsed.ok) {
      const validated = schema.safeParse(parsed.value)
      if (validated.success) {
        attempts.push({
          rung: 'retry_with_errors',
          ok: true,
          outputTokens: retry.outputTokens,
        })
        return { data: validated.data, attempts, inputTokens, outputTokens }
      }
      lastProblem = describeIssues(validated.error)
    } else {
      lastProblem = parsed.problem
    }
    lastText = retry.text
    attempts.push({
      rung: 'retry_with_errors',
      ok: false,
      problem: lastProblem,
      outputTokens: retry.outputTokens,
    })
  } catch (error) {
    if (error instanceof LlmError && error.kind === 'truncated') throw error
    attempts.push({
      rung: 'retry_with_errors',
      ok: false,
      problem: error instanceof Error ? error.message : 'request failed',
      outputTokens: 0,
    })
  }

  /* --- Rung 3: a cheap model reshapes the text, no reasoning re-run. --- */
  if (lastText.trim() !== '') {
    try {
      const repaired = await complete(
        [
          {
            role: 'system',
            content:
              'You fix malformed JSON. Return only the corrected JSON object. ' +
              'Preserve every value exactly as given — never add, remove or alter ' +
              'data. Fix only structure, syntax and field names.',
          },
          {
            role: 'user',
            content:
              `${shapeHint ? `Required shape:\n${shapeHint}\n\n` : ''}` +
              `Problem:\n${lastProblem}\n\nMalformed JSON:\n${lastText}`,
          },
        ],
        { role: 'repair', json: true, signal },
      )
      inputTokens += repaired.inputTokens
      outputTokens += repaired.outputTokens

      const parsed = parse(repaired.text)
      if (parsed.ok) {
        const validated = schema.safeParse(parsed.value)
        if (validated.success) {
          attempts.push({
            rung: 'repair_model',
            ok: true,
            outputTokens: repaired.outputTokens,
          })
          return { data: validated.data, attempts, inputTokens, outputTokens }
        }
        lastProblem = describeIssues(validated.error)
      } else {
        lastProblem = parsed.problem
      }
      attempts.push({
        rung: 'repair_model',
        ok: false,
        problem: lastProblem,
        outputTokens: repaired.outputTokens,
      })
    } catch (error) {
      attempts.push({
        rung: 'repair_model',
        ok: false,
        problem: error instanceof Error ? error.message : 'request failed',
        outputTokens: 0,
      })
    }
  }

  throw new JsonExtractionError(
    `Could not obtain valid JSON after ${attempts.length} attempts. Last problem: ${lastProblem}`,
    attempts,
  )
}

function appendToLastUser(messages: Message[], suffix: string): Message[] {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user')
  if (lastUser === -1) return [...messages, { role: 'user', content: suffix.trim() }]
  return messages.map((message, index) =>
    index === lastUser ? { ...message, content: message.content + suffix } : message,
  )
}
