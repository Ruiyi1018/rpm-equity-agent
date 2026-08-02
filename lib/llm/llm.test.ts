import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { extractJsonObject } from '@/lib/llm/json'
import { _internal, providerRegion } from '@/lib/llm/provider'
import { guardNumbers, guardObject } from '@/lib/llm/numeric-guard'

describe('JSON extraction from model output', () => {
  it('reads a bare object', () => {
    expect(extractJsonObject('{"a":1}')).toBe('{"a":1}')
  })

  it('unwraps a fenced code block', () => {
    expect(extractJsonObject('```json\n{"a":1}\n```')).toBe('{"a":1}')
    expect(extractJsonObject('```\n{"a":1}\n```')).toBe('{"a":1}')
  })

  it('ignores prose around the object', () => {
    const text = 'Here is the assessment:\n{"verdict":"partial"}\nHope that helps.'
    expect(extractJsonObject(text)).toBe('{"verdict":"partial"}')
  })

  it('does not truncate at a brace inside a string value', () => {
    // A naive lastIndexOf('}') would mis-slice this. Assessment rationales
    // routinely contain braces and quotes.
    const json = '{"note":"use {placeholder} carefully","n":2}'
    expect(extractJsonObject(`prefix ${json} suffix`)).toBe(json)
  })

  it('handles escaped quotes inside strings', () => {
    const json = '{"quote":"he said \\"yes\\" firmly"}'
    expect(extractJsonObject(json)).toBe(json)
    expect(JSON.parse(extractJsonObject(json)!).quote).toBe('he said "yes" firmly')
  })

  it('keeps nested objects intact', () => {
    const json = '{"outer":{"inner":{"deep":1}},"after":2}'
    expect(extractJsonObject(json)).toBe(json)
  })

  it('returns null when there is no object at all', () => {
    expect(extractJsonObject('no json here')).toBeNull()
    expect(extractJsonObject('')).toBeNull()
  })

  it('returns null for an unbalanced object rather than a partial slice', () => {
    // Truncated output must fail loudly, not parse into something half-right.
    expect(extractJsonObject('{"a":1,"b":')).toBeNull()
  })
})

describe('JSON sentinel', () => {
  it('adds the word JSON, which DashScope requires in json_object mode', () => {
    const result = _internal.ensureJsonSentinel([{ role: 'user', content: 'Assess this.' }])
    expect(result.some((m) => /json/i.test(m.content))).toBe(true)
  })

  it('appends to an existing system message rather than adding another', () => {
    const result = _internal.ensureJsonSentinel([
      { role: 'system', content: 'You are an analyst.' },
      { role: 'user', content: 'Assess this.' },
    ])
    expect(result.filter((m) => m.role === 'system')).toHaveLength(1)
    expect(result[0].content).toContain('You are an analyst.')
    expect(/json/i.test(result[0].content)).toBe(true)
  })

  it('leaves messages untouched when JSON is already mentioned', () => {
    const messages = [{ role: 'user' as const, content: 'Return JSON please.' }]
    expect(_internal.ensureJsonSentinel(messages)).toEqual(messages)
  })
})

describe('provider region detection', () => {
  it('identifies the region from the base URL, for the upload consent notice', () => {
    const original = process.env.DASHSCOPE_BASE_URL
    process.env.DASHSCOPE_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
    expect(providerRegion()).toBe('china')
    process.env.DASHSCOPE_BASE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'
    expect(providerRegion()).toBe('singapore')
    process.env.DASHSCOPE_BASE_URL = 'https://ws.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'
    expect(providerRegion()).toBe('singapore')
    process.env.DASHSCOPE_BASE_URL = original
  })
})

describe('numeric guard: the model may cite evidence, never invent it', () => {
  // Real retrieved values for Kenya.
  const allowed = [34.97622513, 67.7878807128255, 3.02095116077232, 0.289, 77, 16.3, 94.5, 92.8]

  it('accepts a figure that matches retrieved evidence', () => {
    expect(guardNumbers('Internet use is 34.98% of the population.', allowed).ok).toBe(true)
  })

  it('accepts a sensibly rounded citation', () => {
    // 35.0 for 34.976 is correct reporting, not fabrication.
    expect(guardNumbers('Around 35% of people use the internet.', allowed).ok).toBe(true)
  })

  it('rejects a figure with no evidentiary basis', () => {
    const result = guardNumbers('Some 62.4% of participants own a smartphone.', allowed)
    expect(result.ok).toBe(false)
    expect(result.unsupported[0].literal).toBe('62.4')
    expect(result.unsupported[0].context).toContain('smartphone')
  })

  it('accepts the complement of a retrieved percentage', () => {
    // 23% lacking electricity follows from 77% having it.
    expect(guardNumbers('23% of the population lacks electricity.', allowed).ok).toBe(true)
  })

  it('accepts a ratio derived from two retrieved values', () => {
    // 94.5 / 16.3 = 5.8
    expect(guardNumbers('Electricity access differs 5.8-fold across counties.', allowed).ok).toBe(
      true,
    )
  })

  it('exempts years, small counts and identifiers', () => {
    const text =
      'The 2015 WHO GOE_Q069 record covers 3 regions and 2 languages across 47 counties.'
    const result = guardNumbers(text, allowed)
    // 47 is not exempt as a small count, but it must not crash; years,
    // identifiers and counts under 12 are skipped.
    expect(result.unsupported.map((f) => f.literal)).not.toContain('2015')
    expect(result.unsupported.map((f) => f.literal)).not.toContain('3')
  })

  it('walks nested structures, so a buried fabrication is still caught', () => {
    const assessment = {
      verdict: 'partial',
      rationale: 'Internet use is 34.98%, which is low.',
      recommendations: [
        { measure: 'Provide devices to the 88.1% who lack them.' },
        { measure: 'Note that 77% have electricity.' },
      ],
    }
    const result = guardObject(assessment, allowed)
    expect(result.ok).toBe(false)
    expect(result.unsupported).toHaveLength(1)
    expect(result.unsupported[0].literal).toBe('88.1')
  })

  it('passes a fully evidence-based assessment', () => {
    const assessment = {
      verdict: 'inadequate',
      rationale:
        'Only 34.98% of the population uses the internet, and household electricity ' +
        'ranges from 16.3% to 94.5% across counties.',
      citations: ['internet_use_pct', 'dhs_household_electricity_pct'],
    }
    expect(guardObject(assessment, allowed).ok).toBe(true)
  })
})

describe('schema validation is the only contract', () => {
  it('rejects output that parses but does not match the schema', () => {
    // Qwen has no strict json_schema mode, so this is the sole guarantee.
    const schema = z.object({
      verdict: z.enum(['adequate', 'partial', 'inadequate', 'not_reported']),
      riskLevel: z.enum(['low', 'moderate', 'high', 'critical']),
    })
    const plausibleButWrong = JSON.parse(
      extractJsonObject('{"verdict":"pretty good","riskLevel":"medium"}')!,
    )
    const result = schema.safeParse(plausibleButWrong)
    expect(result.success).toBe(false)
  })
})
