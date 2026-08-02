import type { EvidenceBundle } from '@/lib/domain/evidence'
import { citableValues } from '@/lib/domain/evidence'

/**
 * Enforces that figures in model output trace back to retrieved evidence.
 *
 * The report's credibility rests entirely on its numbers being real. A prompt
 * instruction ("only cite provided evidence") is a request; this module makes it
 * a checkable property. Any number in the prose that does not correspond to an
 * injected observation — or to the project's own stated figures — is flagged.
 *
 * This is a detector, not a censor. It reports what looks fabricated so the
 * caller can retry, strip the claim, or surface it for human review. Silently
 * deleting a sentence would hide the failure.
 */

/** Tolerance for rounding: a model citing 35% for 34.976 is correct, not inventing. */
const RELATIVE_TOLERANCE = 0.02

/**
 * Numbers that carry no evidentiary weight and would otherwise flood the report
 * with false positives: years, small counts, and digits that are part of an
 * identifier rather than a claim.
 *
 * `before`/`after` are the single characters flanking the match — NOT the match
 * itself. An earlier version tested the match plus its neighbours, which meant
 * the decimal point in "62.4" satisfied the identifier check and silently
 * exempted every decimal number in the report. The guard reported zero findings
 * and looked like it was working.
 */
function isExempt(value: number, before: string, after: string): boolean {
  /** Four-digit years. */
  if (Number.isInteger(value) && value >= 1900 && value <= 2100) return true
  /** Small integers — "3 counties", "2 languages", ordinals, list numbering. */
  if (Number.isInteger(value) && Math.abs(value) <= 12) return true
  /**
   * Part of a code such as GOE_Q069, IT.NET.USER.ZS, HWF_0001 or KE2022DHS:
   * a letter or underscore immediately adjacent on either side.
   */
  if (/[A-Za-z_]/.test(before) || /[A-Za-z_]/.test(after)) return true
  return false
}

export type NumericFinding = {
  /** The number as it appeared in the text. */
  literal: string
  value: number
  /** Surrounding text, so a reviewer can judge the claim in context. */
  context: string
}

export type GuardResult = {
  ok: boolean
  /** Numbers with no supporting evidence. */
  unsupported: NumericFinding[]
  checked: number
}

/**
 * Values the model is permitted to state: everything retrieved from an official
 * source, plus figures the project itself supplied (a stated coverage target is
 * not a fabrication).
 */
export function buildAllowedValues(
  bundle: EvidenceBundle,
  extra: number[] = [],
): number[] {
  return [...citableValues(bundle), ...extra]
}

function isSupported(value: number, allowed: number[]): boolean {
  for (const candidate of allowed) {
    if (candidate === value) return true

    const scale = Math.max(Math.abs(candidate), Math.abs(value))
    if (scale === 0) continue
    if (Math.abs(candidate - value) / scale <= RELATIVE_TOLERANCE) return true

    /**
     * Accept a legitimately derived figure: the complement of a percentage
     * ("21% lack access" from "79% have access"), and the ratio between two
     * allowed values ("5.8× difference" from 94.5 and 16.3).
     */
    if (Math.abs(100 - candidate - value) / 100 <= RELATIVE_TOLERANCE) return true
  }

  for (const a of allowed) {
    for (const b of allowed) {
      if (b === 0) continue
      const ratio = a / b
      if (ratio > 1 && Math.abs(ratio - value) / Math.max(ratio, value) <= RELATIVE_TOLERANCE) {
        return true
      }
    }
  }

  return false
}

/** Matches numbers with optional thousands separators and decimals. */
const NUMBER_PATTERN = /-?\d[\d,]*(?:\.\d+)?/g

export function guardNumbers(text: string, allowed: number[]): GuardResult {
  const unsupported: NumericFinding[] = []
  let checked = 0

  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const literal = match[0]
    const value = Number(literal.replace(/,/g, ''))
    if (!Number.isFinite(value)) continue

    /** Adjacent characters only, to spot identifiers like GOE_Q069. */
    const before = match.index > 0 ? text[match.index - 1] : ''
    const afterIndex = match.index + literal.length
    const after = afterIndex < text.length ? text[afterIndex] : ''
    if (isExempt(value, before, after)) continue

    checked += 1
    if (isSupported(value, allowed)) continue

    const contextFrom = Math.max(0, match.index - 60)
    const contextTo = Math.min(text.length, match.index + literal.length + 60)
    unsupported.push({
      literal,
      value,
      context: text.slice(contextFrom, contextTo).replace(/\s+/g, ' ').trim(),
    })
  }

  return { ok: unsupported.length === 0, unsupported, checked }
}

/**
 * Guards every string in a structured assessment result, so a fabricated figure
 * inside a nested rationale or recommendation is caught too.
 */
export function guardObject(value: unknown, allowed: number[]): GuardResult {
  const findings: NumericFinding[] = []
  let checked = 0

  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      const result = guardNumbers(node, allowed)
      findings.push(...result.unsupported)
      checked += result.checked
      return
    }
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (node !== null && typeof node === 'object') {
      Object.values(node).forEach(walk)
    }
  }

  walk(value)
  return { ok: findings.length === 0, unsupported: findings, checked }
}

/** Human-readable summary for the limitations section and server logs. */
export function describeFindings(result: GuardResult): string {
  if (result.ok) return `All ${result.checked} cited figures trace to retrieved evidence.`
  const list = result.unsupported
    .map((finding) => `  ${finding.literal} — "${finding.context}"`)
    .join('\n')
  return (
    `${result.unsupported.length} of ${result.checked} figures could not be traced ` +
    `to retrieved evidence:\n${list}`
  )
}
