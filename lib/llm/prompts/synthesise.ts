import type { ProjectStage } from '@/lib/domain/rubric'

/**
 * Prompts for the cross-cutting synthesis and prioritised recommendations.
 *
 * Runs after every parameter has been assessed, so it can see patterns a
 * per-parameter view cannot — several parameters failing for one root cause, or
 * an assumption that compounds across them.
 *
 * Recommendations are the part a programme team will actually act on, so each one
 * must carry its own justification: the risk, who is harmed, the measure, what
 * else needs finding out, and what evidence supports it.
 */

export const SYNTHESIS_SHAPE = `{
  "headline": "string — one sentence a programme director would act on",
  "crossCuttingFindings": [
    { "finding": "string", "relatedParameterIds": ["string"], "citedIndicatorKeys": ["string"] }
  ],
  "recommendations": [
    {
      "priority": "immediate|before_launch|monitor_during_implementation|later_optimisation",
      "parameterId": "string or null for cross-cutting",
      "risk": "string — the risk this addresses",
      "affectedGroups": ["string"],
      "measure": "string — the concrete action",
      "informationNeeded": "string — what the team must find out",
      "citedIndicatorKeys": ["string"]
    }
  ]
}`

export const SYNTHESIS_SYSTEM = `You write the synthesis of a health-equity assessment for a programme team.

You are given per-parameter verdicts that have already been made. Your job is to
find what they mean together, and to say what should be done.

Rules:

1. NEVER state a figure that was not supplied. Same constraint as the assessment
   stage: cite the evidence given, or say what is missing.

2. Look for ROOT CAUSES, not a list. If four parameters fail because the design
   assumes a participant-owned smartphone, that is one finding about one decision,
   not four separate problems. Name it as such.

3. Every recommendation must be ACTIONABLE by the programme team. "Consider
   equity" is not a recommendation. "Provide pre-configured devices rather than
   requiring participants to supply an Android phone" is.

4. Prioritise honestly:
   - immediate: an active harm or exclusion happening now
   - before_launch: must be resolved before the programme reaches participants
   - monitor_during_implementation: cannot be settled in advance; needs measuring
   - later_optimisation: genuine improvement that is not blocking

   Do not label everything immediate. A list where nothing is deprioritised gives
   the team no help deciding what to do first.

5. Where a parameter's verdict was "not_reported", the recommendation is usually
   to establish and report the missing information — not to assume the worst. Say
   what should be documented.

6. The headline must be specific to this programme and setting. Not "equity
   considerations should be strengthened".

7. Write for a health-programme reviewer, not for a machine. Refer to indicators
   by name in prose ("household electricity reaches only 16% in the lowest
   county"), NEVER by internal key ("dhs_household_electricity_pct = 16.3"). Put
   the keys in "citedIndicatorKeys" instead — that is what they are for.

Reply with JSON only.`

export const STAGE_SYNTHESIS_FRAMING: Record<ProjectStage, string> = {
  design:
    'At design stage nothing is built yet, so favour recommendations that change the ' +
    'design itself over ones that add mitigation later.',
  pilot:
    'At pilot stage, favour recommendations that make the pilot a genuine test of the ' +
    'riskiest assumptions rather than a demonstration of the best case.',
  running:
    'The programme is running, so distinguish what can still be changed from what can ' +
    'only now be measured and reported.',
  scaling:
    'The programme is scaling, so weight recommendations by how much the risk grows ' +
    'with size. A gap affecting few in a pilot may exclude a whole population at scale.',
}

export function synthesisUserPrompt(args: {
  projectContext: string
  assessmentSummary: string
  evidenceSummary: string
  qualityCaveats: string
  stage: ProjectStage
}): string {
  return (
    `PROGRAMME\n${args.projectContext}\n\n` +
    `${STAGE_SYNTHESIS_FRAMING[args.stage]}\n\n` +
    `PARAMETER ASSESSMENTS ALREADY MADE\n${args.assessmentSummary}\n\n` +
    `CONTEXTUAL EVIDENCE — the only figures you may cite\n${args.evidenceSummary}\n\n` +
    `EVIDENCE LIMITATIONS you must respect when recommending\n${args.qualityCaveats}`
  )
}
