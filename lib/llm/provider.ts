import OpenAI from 'openai'
import { JSON_SENTINEL } from './prompts/repair'

/**
 * The only module that imports the OpenAI SDK.
 *
 * Everything else in the codebase talks to `complete()` / `completeJson()`, so
 * swapping Qwen for another provider means editing this file alone.
 *
 * Qwen is reached through DashScope's OpenAI-compatible endpoint. Two verified
 * constraints shape the whole design:
 *
 * 1. **No strict schema.** Qwen supports `response_format: {type:'json_object'}`
 *    but NOT OpenAI's `json_schema` strict mode. Structural correctness is
 *    therefore our responsibility — see lib/llm/json.ts.
 * 2. **No `max_tokens`.** Setting it with JSON mode risks truncating output
 *    mid-object, and truncation is only detectable after the fact via
 *    `finish_reason === 'length'` — after the tokens are billed.
 *
 * API keys are region-scoped: a mainland-China key returns `invalid_api_key`
 * against the Singapore host and vice versa, so the base URL is configuration,
 * never a constant.
 */

export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: 'config' | 'transport' | 'refusal' | 'truncated' | 'empty',
    readonly cause?: unknown,
  ) {
    super(message)
    this.name = 'LlmError'
  }
}

export type ModelRole = 'default' | 'repair' | 'document'

type Config = {
  apiKey: string
  baseUrl: string
  models: Record<ModelRole, string>
}

let cached: Config | null = null

function readConfig(): Config {
  if (cached) return cached

  const apiKey = process.env.DASHSCOPE_API_KEY
  if (!apiKey) {
    throw new LlmError(
      'DASHSCOPE_API_KEY is not set. Copy .env.example to .env.local and add your key.',
      'config',
    )
  }

  const baseUrl =
    process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1'

  cached = {
    apiKey,
    baseUrl,
    models: {
      /**
       * qwen-plus is a non-reasoning model. A trivial JSON request costs ~23
       * tokens against ~584 for qwen3.7-plus, which emits a thinking trace. The
       * cheap model is the default; reasoning models are opt-in per deployment.
       */
      default: process.env.QWEN_MODEL ?? 'qwen-plus',
      /** Repairing malformed JSON needs speed, not reasoning. */
      repair: process.env.QWEN_REPAIR_MODEL ?? 'qwen-flash',
      /** 10M-token context, and reads PDF/DOCX via the Files API. */
      document: process.env.QWEN_DOCUMENT_MODEL ?? 'qwen-long',
    },
  }
  return cached
}

/** Test seam: forces a re-read of the environment. */
export function resetConfigCache(): void {
  cached = null
  client = null
}

let client: OpenAI | null = null

function getClient(): OpenAI {
  if (client) return client
  const config = readConfig()
  client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
    /** Retries are handled at our layer, where we can classify the failure. */
    maxRetries: 0,
    timeout: 180_000,
  })
  return client
}

export function modelFor(role: ModelRole): string {
  return readConfig().models[role]
}

export function isConfigured(): boolean {
  return Boolean(process.env.DASHSCOPE_API_KEY)
}

/** Which host is in use, for the document-upload consent notice. */
export function providerRegion(): 'china' | 'singapore' | 'unknown' {
  const baseUrl = process.env.DASHSCOPE_BASE_URL ?? ''
  if (baseUrl.includes('-intl') || baseUrl.includes('ap-southeast')) return 'singapore'
  if (baseUrl.includes('dashscope.aliyuncs.com') || baseUrl.includes('cn-beijing')) {
    return 'china'
  }
  return 'unknown'
}

export type Message = { role: 'system' | 'user' | 'assistant'; content: string }

export type CompletionResult = {
  text: string
  model: string
  inputTokens: number
  outputTokens: number
}

export type CompleteOptions = {
  role?: ModelRole
  /** Requests `json_object`. See the JSON-sentinel note below. */
  json?: boolean
  temperature?: number
  signal?: AbortSignal
}

/**
 * One chat completion.
 *
 * Deliberately not exposing `max_tokens`: with JSON mode it invites truncation
 * mid-object, so output length is bounded by decomposing work into smaller
 * calls instead (see lib/llm/json.ts and the assessment batching).
 */
export async function complete(
  messages: Message[],
  options: CompleteOptions = {},
): Promise<CompletionResult> {
  const { role = 'default', json = false, temperature, signal } = options
  const model = modelFor(role)

  const prepared = json ? ensureJsonSentinel(messages) : messages

  let response: OpenAI.Chat.Completions.ChatCompletion
  try {
    response = await getClient().chat.completions.create(
      {
        model,
        messages: prepared,
        ...(json ? { response_format: { type: 'json_object' as const } } : {}),
        ...(temperature === undefined ? {} : { temperature }),
      },
      { signal },
    )
  } catch (error) {
    if (error instanceof OpenAI.APIError && error.status === 401) {
      throw new LlmError(
        `Authentication failed. DashScope keys are region-scoped — this key may belong ` +
          `to a different region than ${readConfig().baseUrl}.`,
        'config',
        error,
      )
    }
    throw new LlmError(
      error instanceof Error ? error.message : 'Model request failed',
      'transport',
      error,
    )
  }

  const choice = response.choices[0]
  if (!choice) throw new LlmError('Model returned no choices', 'empty')

  /**
   * Truncation is only observable here, after billing. It is its own error kind
   * because the remedy is to split the request, not to retry it unchanged.
   */
  if (choice.finish_reason === 'length') {
    throw new LlmError(
      `Output was truncated by the model's length limit (model ${model}). ` +
        `The request needs splitting into smaller parts.`,
      'truncated',
    )
  }

  const text = choice.message?.content ?? ''
  if (text.trim() === '') throw new LlmError('Model returned empty content', 'empty')

  return {
    text,
    model,
    inputTokens: response.usage?.prompt_tokens ?? 0,
    outputTokens: response.usage?.completion_tokens ?? 0,
  }
}

/**
 * DashScope rejects a JSON-mode request unless the word "JSON" appears in the
 * system or user content. Rather than making every call site remember, the
 * requirement is satisfied here — appended to the system message if one exists,
 * otherwise prepended as a new one.
 */
function ensureJsonSentinel(messages: Message[]): Message[] {
  const hasSentinel = messages.some((m) => /json/i.test(m.content))
  if (hasSentinel) return messages

  const systemIndex = messages.findIndex((m) => m.role === 'system')
  const note = JSON_SENTINEL

  if (systemIndex === -1) {
    return [{ role: 'system', content: note }, ...messages]
  }
  return messages.map((message, index) =>
    index === systemIndex ? { ...message, content: `${message.content}\n\n${note}` } : message,
  )
}

export const _internal = { ensureJsonSentinel, readConfig }
