# Prompts

Every instruction sent to the model lives in this directory. Nothing outside it
should contain prompt text — if you are editing behaviour, edit here.

## Files

| File | Used by | What it controls |
|---|---|---|
| `parse.ts` | `lib/pipeline/parse-project.ts` | Reading submitted material into a structured profile. Decides what counts as "addressed" vs silence. |
| `assess.ts` | `lib/pipeline/assess-parameters.ts` | The verdict, risk level and surfaced assumption for each equity parameter. The most consequential prompt in the system. |
| `synthesise.ts` | `lib/pipeline/synthesise.ts` | Cross-cutting narrative and prioritised recommendations. |
| `repair.ts` | `lib/llm/json.ts` | Recovering from malformed JSON. Rarely needs changing. |

## Two rules that are load-bearing

**1. The word "JSON" must appear.** DashScope rejects a `json_object` request
whose messages never mention JSON. `lib/llm/provider.ts` injects a sentence if
you forget, but it is better to be explicit.

**2. Never invite the model to supply a number.** Every prompt states that
figures must come from injected evidence. `lib/llm/numeric-guard.ts` enforces it
afterwards, but a prompt that asks for "an estimate" will produce fabrications
that the guard then has to reject — wasting a call. Ask for
`informationNeeded` instead.

## Prompt caching

Qwen caches repeated prompt prefixes automatically — measured at 896 of 1013
tokens on a warm call, billed at a reduced rate. There is no explicit
cache-control parameter; the only lever is ordering.

So each prompt is built as **stable prefix first, variable content last**:

```
[ system: fixed rules and rubric criteria ]   ← identical across batches, cacheable
[ user:   this programme, this evidence   ]   ← varies, never cached
```

Putting the programme description into the system message, or interpolating a
country name into the fixed rules, would break the prefix and forfeit the
discount. Hit rate is not guaranteed — treat it as a saving, not a dependency.

## Editing safely

- Prompts are plain functions returning strings, so `npm run typecheck` catches
  a broken reference but **not** a semantically worse prompt.
- After changing `assess.ts`, re-run the end-to-end probe and read the output:

  ```bash
  npx tsx --env-file=.env.local scripts/probe-pipeline.mts
  ```

  Check specifically that (a) `assumptionSurfaced` names a concrete assumption
  rather than restating that information is missing, (b) rationales cite
  indicators by name rather than by internal key, and (c) the numeric guard still
  reports zero unsupported figures.
- `lib/llm/prompts/prompts.test.ts` asserts the invariants that must hold
  regardless of wording — the JSON sentinel, the no-fabrication instruction, and
  that criteria for all four verdicts reach the model.
