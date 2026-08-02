/**
 * Shared HTTP behaviour for external data sources.
 *
 * All three sources are public, keyless and occasionally flaky. The failure mode
 * that matters is not a thrown error — it is a 200 response whose body is not
 * what we expect (World Bank intermittently serves an HTML error page with a
 * 200-ish shape). So every fetch validates the payload's shape before the caller
 * sees it.
 */

export class SourceFetchError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly cause?: unknown,
  ) {
    super(message)
    this.name = 'SourceFetchError'
  }
}

const DEFAULT_TIMEOUT_MS = 20_000
const DEFAULT_ATTEMPTS = 3

function backoffMs(attempt: number): number {
  /** Exponential with jitter, so concurrent fetches don't retry in lockstep. */
  const base = 300 * 2 ** (attempt - 1)
  return base + Math.floor(Math.random() * 250)
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Fetches JSON, retrying transient failures, and validates the parsed body with
 * `isValid` before returning it.
 *
 * `isValid` is not optional by oversight — it is the guard against a source
 * returning HTML or an error object with a success status. A caller that cannot
 * describe the shape it expects should not be using this function.
 */
export async function fetchJson<T>(
  url: string,
  isValid: (body: unknown) => body is T,
  opts: { timeoutMs?: number; attempts?: number; label?: string } = {},
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, attempts = DEFAULT_ATTEMPTS, label = url } = opts
  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json' },
        /** These are slow-moving statistics; let the platform cache them. */
        cache: 'force-cache',
      })

      if (!response.ok) {
        /** 4xx is our mistake — a bad code or country — so don't retry it. */
        if (response.status >= 400 && response.status < 500) {
          throw new SourceFetchError(
            `${label}: HTTP ${response.status} ${response.statusText}`,
            url,
          )
        }
        lastError = new SourceFetchError(
          `${label}: HTTP ${response.status} ${response.statusText}`,
          url,
        )
        if (attempt < attempts) {
          await sleep(backoffMs(attempt))
          continue
        }
        throw lastError
      }

      /**
       * Content-type check first: World Bank has been observed returning an
       * XHTML error page with HTTP 200, which would otherwise blow up in
       * .json() with an unhelpful parse error.
       */
      const contentType = response.headers.get('content-type') ?? ''
      const text = await response.text()

      if (!contentType.includes('json') && text.trimStart().startsWith('<')) {
        lastError = new SourceFetchError(
          `${label}: expected JSON but received ${contentType || 'markup'}`,
          url,
        )
        if (attempt < attempts) {
          await sleep(backoffMs(attempt))
          continue
        }
        throw lastError
      }

      let body: unknown
      try {
        /**
         * Strip a UTF-8 BOM before parsing. The World Bank API emits one on
         * single-indicator responses, which makes JSON.parse throw with an
         * opaque "Unexpected token" that reads like a network fault.
         */
        body = JSON.parse(text.replace(/^﻿/, ''))
      } catch (cause) {
        lastError = new SourceFetchError(`${label}: response was not valid JSON`, url, cause)
        if (attempt < attempts) {
          await sleep(backoffMs(attempt))
          continue
        }
        throw lastError
      }

      if (!isValid(body)) {
        /**
         * Shape mismatch is not transient — retrying an upstream schema change
         * just wastes time. Fail loudly so the fixture tests catch it.
         */
        throw new SourceFetchError(
          `${label}: response shape did not match expectations`,
          url,
        )
      }

      return body
    } catch (error) {
      if (error instanceof SourceFetchError && !isRetryable(error)) throw error
      lastError = error
      if (attempt < attempts) {
        await sleep(backoffMs(attempt))
        continue
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new SourceFetchError(`${label}: request failed`, url, lastError)
}

function isRetryable(error: SourceFetchError): boolean {
  return !(
    error.message.includes('shape did not match') ||
    /HTTP 4\d\d/.test(error.message)
  )
}

/** Runs tasks with bounded concurrency, preserving input order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await fn(items[index], index)
    }
  })

  await Promise.all(workers)
  return results
}

export function nowIso(): string {
  return new Date().toISOString()
}
