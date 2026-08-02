/**
 * Live check of the LLM layer against the real DashScope endpoint.
 *
 *   npx tsx scripts/probe-llm.mts
 *
 * Not part of `npm test`: it spends tokens and needs network access.
 */
import { z } from 'zod'
import { completeJson, JsonExtractionError } from '../lib/llm/json'
import { complete, isConfigured, modelFor, providerRegion } from '../lib/llm/provider'
import { guardObject } from '../lib/llm/numeric-guard'

if (!isConfigured()) {
  console.error('DASHSCOPE_API_KEY is not set — add it to .env.local')
  process.exit(1)
}

console.log(`region=${providerRegion()} default=${modelFor('default')} repair=${modelFor('repair')}\n`)

let totalOut = 0

/* 1. Plain completion. */
{
  const result = await complete([{ role: 'user', content: 'Reply with exactly: ready' }])
  console.log(`1 plain completion   → ${JSON.stringify(result.text.trim())} (${result.outputTokens} out)`)
  totalOut += result.outputTokens
}

/* 2. Schema-validated JSON on the happy path. */
const AssessmentSchema = z.object({
  verdict: z.enum(['adequate', 'partial', 'inadequate', 'not_reported']),
  riskLevel: z.enum(['low', 'moderate', 'high', 'critical']),
  rationale: z.string().min(10),
  assumptionSurfaced: z.string().nullable(),
})

{
  const result = await completeJson(
    [
      {
        role: 'system',
        content:
          'You assess remote patient monitoring programmes for equity risk. ' +
          'Cite only figures given to you. Never invent a number.',
      },
      {
        role: 'user',
        content:
          'Programme: Bluetooth blood-pressure monitoring for rural elderly ' +
          'hypertensive patients in Turkana County, Kenya. Participants must use ' +
          'their own smartphone. The proposal does not mention digital literacy.\n\n' +
          'Evidence: household electricity in Turkana is 16.3% (DHS 2022) against ' +
          '94.5% in Nairobi. Internet use nationally is 34.98% (World Bank 2024).\n\n' +
          'Assess the "digital literacy" parameter.',
      },
    ],
    AssessmentSchema,
    {
      shapeHint:
        '{"verdict":"adequate|partial|inadequate|not_reported",' +
        '"riskLevel":"low|moderate|high|critical","rationale":"string",' +
        '"assumptionSurfaced":"string or null"}',
    },
  )
  totalOut += result.outputTokens
  console.log(
    `2 schema JSON        → verdict=${result.data.verdict} risk=${result.data.riskLevel} ` +
      `rungs=[${result.attempts.map((a) => `${a.rung}:${a.ok ? 'ok' : 'fail'}`).join(', ')}] ` +
      `(${result.outputTokens} out)`,
  )
  console.log(`  rationale: ${result.data.rationale.slice(0, 150)}…`)
  if (result.data.assumptionSurfaced) {
    console.log(`  assumption: ${result.data.assumptionSurfaced.slice(0, 130)}`)
  }

  /* 3. Numeric guard on real model output. */
  const allowed = [16.3, 94.5, 34.98, 34.97622513]
  const guard = guardObject(result.data, allowed)
  console.log(
    `3 numeric guard      → ${guard.ok ? 'PASS' : 'FLAGGED'} ` +
      `(${guard.checked} figures checked, ${guard.unsupported.length} unsupported)`,
  )
  for (const finding of guard.unsupported) {
    console.log(`  ! ${finding.literal} in "${finding.context.slice(0, 90)}"`)
  }
}

/* 4. Repair ladder: demand a shape the model will not produce first time. */
{
  const StrictSchema = z.object({
    parameterId: z.literal('digital_literacy'),
    verdict: z.enum(['adequate', 'partial', 'inadequate', 'not_reported']),
    affectedGroups: z.array(z.string()).min(2),
    confidenceScore: z.number().int().min(1).max(5),
  })
  try {
    const result = await completeJson(
      [
        {
          role: 'user',
          content:
            'Summarise the digital literacy gap for a Kenyan RPM programme. ' +
            'Reply in prose, not JSON.',
        },
      ],
      StrictSchema,
      { shapeHint: '{"parameterId":"digital_literacy","verdict":"...","affectedGroups":["..."],"confidenceScore":1-5}' },
    )
    totalOut += result.outputTokens
    console.log(
      `4 repair ladder      → recovered via [${result.attempts
        .map((a) => `${a.rung}:${a.ok ? 'ok' : 'fail'}`)
        .join(', ')}] (${result.outputTokens} out)`,
    )
  } catch (error) {
    if (error instanceof JsonExtractionError) {
      console.log(`4 repair ladder      → exhausted all rungs, reported honestly:`)
      for (const attempt of error.attempts) {
        console.log(`  ${attempt.rung}: ${attempt.problem?.slice(0, 100)}`)
      }
    } else throw error
  }
}

console.log(`\ntotal output tokens: ${totalOut}`)
