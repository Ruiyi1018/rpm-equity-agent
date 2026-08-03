import { describe, expect, it } from 'vitest'
import { DEFAULT_RUBRIC } from '@/lib/domain/default-rubric'
import { ASSESS_SHAPE, ASSESS_SYSTEM, renderParameters, STAGE_FRAMING, formatValue } from '@/lib/llm/prompts/assess'
import { PARSE_SHAPE, describeForm, parseSystemPrompt } from '@/lib/llm/prompts/parse'
import { JSON_SENTINEL, REPAIR_SYSTEM, retryWithErrorsPrompt } from '@/lib/llm/prompts/repair'
import { SYNTHESIS_SHAPE, SYNTHESIS_SYSTEM } from '@/lib/llm/prompts/synthesise'
import { PROJECT_STAGES_FOR_TEST, SAMPLE_FORM } from './fixtures'

/**
 * Invariants that must hold regardless of how the prompts are worded.
 *
 * These do not judge prompt quality — only a human reading real output can do
 * that (see lib/llm/prompts/README.md). They catch the failure modes that would
 * silently degrade every assessment: a missing JSON sentinel, a lost
 * no-fabrication instruction, or criteria that never reach the model.
 */

const ALL_SYSTEM_PROMPTS = [
  ['assess', ASSESS_SYSTEM],
  ['synthesise', SYNTHESIS_SYSTEM],
  ['parse', parseSystemPrompt(DEFAULT_RUBRIC, ['internet_use_pct'])],
] as const

describe('every prompt satisfies the DashScope JSON requirement', () => {
  it('mentions JSON, without which a json_object request is rejected', () => {
    for (const [name, prompt] of ALL_SYSTEM_PROMPTS) {
      expect(/json/i.test(prompt), `${name} prompt must mention JSON`).toBe(true)
    }
    expect(/json/i.test(REPAIR_SYSTEM)).toBe(true)
    expect(/json/i.test(JSON_SENTINEL)).toBe(true)
  })
})

describe('no-fabrication instruction survives editing', () => {
  it('forbids inventing figures in every prompt that produces prose', () => {
    // The numeric guard catches fabrications afterwards, but a prompt that
    // invites an estimate wastes a call producing output the guard then rejects.
    for (const [name, prompt] of [
      ['assess', ASSESS_SYSTEM],
      ['synthesise', SYNTHESIS_SYSTEM],
    ] as const) {
      expect(
        /never state a figure that was not supplied/i.test(prompt),
        `${name} prompt must forbid unsupplied figures`,
      ).toBe(true)
    }
    expect(/never invent a figure/i.test(parseSystemPrompt(DEFAULT_RUBRIC, []))).toBe(true)
  })

  it('tells the model to report what is missing instead of estimating', () => {
    expect(/informationNeeded/.test(ASSESS_SYSTEM)).toBe(true)
  })

  it('instructs the repair model not to alter values', () => {
    // A repair step that "helpfully" fills a missing field would fabricate an
    // assessment — the failure this whole system exists to prevent.
    expect(/never add, remove or alter data/i.test(REPAIR_SYSTEM)).toBe(true)
    expect(/do not.*invent values/i.test(retryWithErrorsPrompt('x'))).toBe(true)
  })
})

describe('silence is treated as a finding', () => {
  it('instructs the model that not_reported is a finding, not a blank', () => {
    expect(/not_reported[\s\S]*is a FINDING/i.test(ASSESS_SYSTEM)).toBe(true)
    expect(/assumptionSurfaced/.test(ASSESS_SYSTEM)).toBe(true)
  })

  it('requires a named assumption rather than a restatement', () => {
    expect(/NOT a restatement that[\s\S]*information is missing/i.test(ASSESS_SYSTEM)).toBe(true)
  })

  it('separates exclusion from silence when parsing material', () => {
    const prompt = parseSystemPrompt(DEFAULT_RUBRIC, [])
    expect(/EXCLUSION from SILENCE/i.test(prompt)).toBe(true)
    expect(/explicitExclusions/.test(prompt)).toBe(true)
  })
})

describe('rubric criteria reach the model', () => {
  it('sends all four verdict criteria for each parameter', () => {
    const parameters = DEFAULT_RUBRIC.parameters.slice(0, 3)
    const rendered = renderParameters(parameters, new Set())
    for (const verdict of ['adequate', 'partial', 'inadequate', 'not_reported']) {
      expect(rendered).toContain(`${verdict}:`)
    }
    for (const parameter of parameters) {
      expect(rendered).toContain(parameter.id)
      expect(rendered).toContain(parameter.criteria.adequate)
    }
  })

  it('tells the model whether the material addressed each parameter', () => {
    const [first, second] = DEFAULT_RUBRIC.parameters
    const rendered = renderParameters([first, second], new Set([first.id]))
    // Addressed → judge adequacy. Unaddressed → surface the assumption.
    expect(rendered).toMatch(/addresses this in some form/)
    expect(rendered).toMatch(/does NOT address this/)
  })
})

describe('stage framing', () => {
  it('covers every project stage', () => {
    for (const stage of PROJECT_STAGES_FOR_TEST) {
      expect(STAGE_FRAMING[stage], `no framing for stage ${stage}`).toBeTruthy()
      expect(STAGE_FRAMING[stage].length).toBeGreaterThan(40)
    }
  })

  it('distinguishes design from scaling, since advice differs', () => {
    expect(STAGE_FRAMING.design).not.toBe(STAGE_FRAMING.scaling)
    expect(/design/i.test(STAGE_FRAMING.design)).toBe(true)
    expect(/scale/i.test(STAGE_FRAMING.scaling)).toBe(true)
  })
})

describe('shape hints are valid JSON skeletons', () => {
  it('parses after placeholder text is stripped', () => {
    // A malformed hint teaches the model a malformed shape.
    for (const [name, hint] of [
      ['assess', ASSESS_SHAPE],
      ['parse', PARSE_SHAPE],
      ['synthesis', SYNTHESIS_SHAPE],
    ] as const) {
      expect(() => JSON.parse(hint), `${name} shape hint must be valid JSON`).not.toThrow()
    }
  })

  it('names every field the schema requires for an assessment', () => {
    const hint = JSON.parse(ASSESS_SHAPE) as { assessments: Array<Record<string, unknown>> }
    const fields = Object.keys(hint.assessments[0])
    for (const required of [
      'parameterId',
      'verdict',
      'riskLevel',
      'confidence',
      'rationale',
      'assumptionSurfaced',
      'citedIndicatorKeys',
    ]) {
      expect(fields, `assess shape hint missing ${required}`).toContain(required)
    }
  })
})

describe('value formatting keeps false precision out of the prose', () => {
  it('rounds to the precision the estimate supports', () => {
    // World Bank returns rural population as 67.7878807128255; injected verbatim
    // the model quotes it back verbatim.
    expect(formatValue(67.7878807128255)).toBe('67.8')
    expect(formatValue(34.97622513)).toBe('35.0')
    expect(formatValue(0.289)).toBe('0.29')
    expect(formatValue(2200)).toBe('2200')
    expect(formatValue(77)).toBe('77')
  })

  it('stays within the numeric guard tolerance after rounding', () => {
    const original = 67.7878807128255
    const rounded = Number(formatValue(original))
    expect(Math.abs(rounded - original) / original).toBeLessThan(0.02)
  })
})

describe('form rendering', () => {
  it('states unstated fields explicitly rather than omitting them', () => {
    // An omitted field reads as "no such requirement"; the report needs the
    // difference between "no" and "not stated".
    const described = describeForm({ ...SAMPLE_FORM, participantsCanAccessOwnData: null })
    expect(described).toContain('Participant access to own data: not stated')
    const withNoLanguages = describeForm({ ...SAMPLE_FORM, languagesSupported: [] })
    expect(withNoLanguages).toContain('Languages supported: not stated')
  })

  it('includes the fields the equity parameters depend on', () => {
    const described = describeForm(SAMPLE_FORM)
    for (const fragment of [
      'Requires a smartphone',
      'Works offline',
      'Devices provided free',
      'Training provided',
      'Project stage',
    ]) {
      expect(described).toContain(fragment)
    }
  })
})
