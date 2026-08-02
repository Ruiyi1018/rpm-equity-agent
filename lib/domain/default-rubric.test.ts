import { describe, expect, it } from 'vitest'
import { DEFAULT_RUBRIC, validateRubric } from '@/lib/domain/default-rubric'
import { activeParameters, parametersForStage } from '@/lib/domain/rubric'
import { isKnownIndicator } from '@/lib/evidence/catalogue'

/**
 * These tests guard the transcription of Table 1 from the source paper. If a
 * benchmark is edited carelessly, the arithmetic checks here fail — the numbers
 * are the tool's evidentiary claim and cannot be allowed to drift.
 */
describe('default rubric — paper Table 1 transcription', () => {
  it('parses and includes all 11 paper parameters', () => {
    const numbered = DEFAULT_RUBRIC.parameters
      .filter((p) => p.paperNumber !== null)
      .map((p) => p.paperNumber)
      .sort((a, b) => (a ?? 0) - (b ?? 0))
    expect(numbered).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('benchmark counts sum to the stated denominator', () => {
    for (const p of DEFAULT_RUBRIC.parameters) {
      if (!p.benchmark) continue
      const { n, yesCount, noCount, unknownCount } = p.benchmark
      expect(
        yesCount + noCount + unknownCount,
        `${p.id}: ${yesCount}+${noCount}+${unknownCount} should equal n=${n}`,
      ).toBe(n)
    }
  })

  it('benchmark percentages match their counts within rounding', () => {
    for (const p of DEFAULT_RUBRIC.parameters) {
      if (!p.benchmark) continue
      const { n, yesCount, yesPct, noCount, noPct, unknownCount, unknownPct } = p.benchmark
      for (const [count, pct, label] of [
        [yesCount, yesPct, 'yes'],
        [noCount, noPct, 'no'],
        [unknownCount, unknownPct, 'unknown'],
      ] as const) {
        const computed = (count / n) * 100
        expect(
          Math.abs(computed - pct),
          `${p.id} ${label}: ${count}/${n} = ${computed.toFixed(1)}%, table says ${pct}%`,
        ).toBeLessThan(1
        )
      }
    }
  })

  it('uses the per-parameter denominators from the Table 1 footnote', () => {
    // "geographical region had a total count of 128 and inclusive of older
    // adults had a total count of 187"
    const byId = new Map(DEFAULT_RUBRIC.parameters.map((p) => [p.id, p]))
    expect(byId.get('geographic_region')?.benchmark?.n).toBe(128)
    expect(byId.get('older_adults')?.benchmark?.n).toBe(187)

    // The other nine paper parameters use n = 119.
    const others = DEFAULT_RUBRIC.parameters.filter(
      (p) =>
        p.paperNumber !== null &&
        p.id !== 'geographic_region' &&
        p.id !== 'older_adults',
    )
    expect(others).toHaveLength(9)
    for (const p of others) {
      expect(p.benchmark?.n, `${p.id} should use n=119`).toBe(119)
    }
  })

  it('reproduces the headline figures the paper emphasises', () => {
    const byId = new Map(DEFAULT_RUBRIC.parameters.map((p) => [p.id, p]))
    // "less than 10% of papers reported being inclusive of persons with varying
    // levels of digital literacy (7%), or people with physical/mental
    // disabilities (4%)"
    expect(byId.get('digital_literacy')?.benchmark?.yesPct).toBe(7)
    expect(byId.get('disability')?.benchmark?.yesPct).toBe(4)
    // "only 30% provided users access to their own health data"
    expect(byId.get('personal_data_access')?.benchmark?.yesPct).toBe(30)
    // "most articles included provision of hardware (75%)"
    expect(byId.get('technology_provision')?.benchmark?.yesPct).toBe(75)
  })

  it('leaves locally added parameters without a published benchmark', () => {
    const extensions = DEFAULT_RUBRIC.parameters.filter((p) => p.paperNumber === null)
    expect(extensions.length).toBeGreaterThan(0)
    for (const p of extensions) {
      expect(p.benchmark, `${p.id} must not claim a published benchmark`).toBeNull()
      expect(p.paperWording).toBeNull()
    }
  })

  it('reproduces the average completeness reported in Table 1', () => {
    // Table 1 bottom row: average 28% yes / 24% no / 48% unknown.
    const withBench = DEFAULT_RUBRIC.parameters.filter((p) => p.benchmark)
    const avg = (pick: (b: NonNullable<typeof withBench[0]['benchmark']>) => number) =>
      withBench.reduce((s, p) => s + pick(p.benchmark!), 0) / withBench.length
    expect(Math.round(avg((b) => b.yesPct))).toBe(28)
    expect(Math.round(avg((b) => b.noPct))).toBe(24)
    expect(Math.round(avg((b) => b.unknownPct))).toBe(48)
  })
})

describe('rubric integrity', () => {
  it('every evidence need resolves against the indicator catalogue', () => {
    for (const p of DEFAULT_RUBRIC.parameters) {
      for (const need of p.evidenceNeeds) {
        expect(
          isKnownIndicator(need.indicatorKey),
          `${p.id} references unknown indicator "${need.indicatorKey}"`,
        ).toBe(true)
      }
    }
  })

  it('passes full validation including catalogue cross-checks', () => {
    const result = validateRubric(DEFAULT_RUBRIC)
    expect(result.ok, result.ok ? '' : JSON.stringify(result.issues)).toBe(true)
  })

  it('rejects a rubric referencing an unknown indicator', () => {
    const broken = structuredClone(DEFAULT_RUBRIC) as typeof DEFAULT_RUBRIC
    broken.parameters[0].evidenceNeeds = [
      { indicatorKey: 'does_not_exist', rationale: 'x', required: false },
    ]
    const result = validateRubric(broken)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0].message).toContain('does_not_exist')
    }
  })

  it('rejects duplicate parameter ids', () => {
    const broken = structuredClone(DEFAULT_RUBRIC) as typeof DEFAULT_RUBRIC
    broken.parameters.push(structuredClone(broken.parameters[0]))
    const result = validateRubric(broken)
    expect(result.ok).toBe(false)
  })

  it('marks framework mappings unverified pending a human read of Fig. 2', () => {
    // Fig. 2 is a raster image; the per-parameter DDoH / PROGRESS-Plus
    // assignment could not be extracted from the PDF text layer.
    for (const p of DEFAULT_RUBRIC.parameters) {
      expect(p.mapping.verificationStatus).toBe('unverified')
    }
  })

  it('scopes parameters by project stage without ever returning an empty set', () => {
    for (const stage of ['design', 'pilot', 'running', 'scaling'] as const) {
      const params = parametersForStage(DEFAULT_RUBRIC, stage)
      expect(params.length, `stage ${stage} yielded no parameters`).toBeGreaterThan(0)
    }
  })

  it('treats every parameter as enabled by default', () => {
    expect(activeParameters(DEFAULT_RUBRIC)).toHaveLength(DEFAULT_RUBRIC.parameters.length)
  })
})
