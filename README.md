# RPM Equity Intelligence Agent

远程患者监测公平性情境评估 Agent

A web tool that assesses digital health / remote patient monitoring (RPM) programmes
for health-equity risk. It does not only review what you submit — it retrieves
contextual evidence about the implementation setting from official statistical
sources, then evaluates the programme design against the conditions people
actually live in.

## Why this exists

Abejirinde et al., *An equity analysis of remote patient monitoring programs
unveils assumptions on digital health equity*, **npj Digital Medicine 8, 320
(2025)**, [doi:10.1038/s41746-025-01731-x](https://doi.org/10.1038/s41746-025-01731-x)
reviewed 119 RPM studies against 11 equity parameters and found that equity is
generally *assumed* rather than demonstrated — what the authors call **equity
techno-solutionism**. On average only 28% of studies reported a given parameter,
24% explicitly did not address it, and **48% did not report at all**.

The paper closes by calling for a tool:

> a validated, contextually relevant equity tool is needed... Such a tool may
> leverage the 11-equity parameters we have used here derived from PROGRESS-PLUS
> and DDoH.

This project is an attempt to build that tool.

## Two design rules

**1. "Not reported" is a finding, not a blank.** The paper's central result is
that silence is where unexamined assumptions live. A parameter with no
information recorded surfaces an explicit assumption ("the programme assumes
participants have smartphone access"), never a neutral gap.

**2. Every number must be traceable.** Contextual figures come only from
official structured APIs, each carrying a reference year and a source URL. The
language model may *cite* that evidence; it may never generate a number. This is
enforced in code, not requested in a prompt.

## What it retrieves

All sources are free and require no API key.

| Source | Coverage | Notes |
|---|---|---|
| [World Bank WDI](https://data.worldbank.org) | National | Connectivity, demography, health spending, workforce |
| [WHO Global Health Observatory](https://www.who.int/data/gho) | National | NCD burden, UHC index, workforce, and the `GOE_*` eHealth **policy** series |
| [The DHS Program](https://dhsprogram.com) | **Subnational** | Province/county figures for 91 low- and middle-income countries |

The DHS integration is what makes contextual assessment possible. For Kenya it
reveals that household electricity ranges from **16.3% in Turkana to 94.5% in
Nairobi** — a 5.8× spread that the 77% national average completely conceals. A
programme assuming participants can keep a device charged is safe in one county
and unworkable in another.

Known limitations, surfaced in every report rather than buried:

- DHS covers LMICs only. For high-income countries there is **no** subnational
  data, and the report says so instead of implying the analysis was performed.
- WHO's eHealth policy series is **2015 only**, and many countries recorded "No
  response".
- Some indicators are unavoidably proxies (adult literacy for digital literacy;
  electricity access for the ability to charge a device). Staleness and proxy
  substitution are computed in code and stated explicitly.

## Status

**Working end to end**: intake form → contextual evidence → per-parameter assessment →
eight-section report → human revision with audit trail → self-contained HTML export.
About 90 seconds and ~4,600 output tokens per run.

See **[HANDOVER.md](HANDOVER.md)** for what remains and how to pick it up.

| Milestone | State |
|---|---|
| M1 Domain model, rubric, i18n | ✅ |
| M2 Evidence layer — 3 sources, quality assessment, context page | ✅ |
| M3 Intake form & project parsing | ✅ |
| M4 LLM provider, JSON repair, numeric guard | ✅ |
| M5 Document upload (qwen-long) | ✅ |
| M6 Pipeline & progress reporting | ✅ |
| M7 Parameter assessment & benchmarks | ✅ |
| M8 Report assembly | ✅ |
| M9 Human revision & HTML export | ✅ |
| M10 Supabase persistence | ⬜ in-memory for now, behind an interface |
| M11 Rubric admin UI | ⬜ validation done, editor pending |
| M12 Access control & rate limiting | ⬜ **required before deploying** |

The country context page remains **model-free**, so it is verifiable on its own.

## Running locally

```bash
npm install
npm run dev            # http://localhost:3000/context
```

```bash
npm test               # unit + upstream-shape regression tests
npm run typecheck
npm run build
```

Probe the evidence layer against the live APIs without the web UI:

```bash
# No tokens spent — data sources only
npx tsx scripts/probe-evidence.mts KEN rural_area
npx tsx scripts/probe-evidence.mts DEU national   # high-income: no DHS coverage

# These call the model, so they cost tokens
npx tsx --env-file=.env.local scripts/probe-pipeline.mts
npx tsx --env-file=.env.local scripts/probe-report.mts
```

## Architecture

Dependencies point one way: `app/` → `lib/`. Nothing in `lib/` imports Next.js,
so the domain logic stays portable and testable.

```
lib/
  domain/      Types and rules, zero IO. Zod schemas are the source of truth.
    rubric.ts          Equity parameters, verdicts, framework mappings
    default-rubric.ts  The paper's 11 parameters, Table 1 transcribed verbatim
    evidence.ts        Observation union (numeric | categorical | missing)
    assessment.ts      Verdicts, risk, recommendations, revision trail
    run.ts             Intake form, pipeline steps, run state
  evidence/    External data retrieval and normalisation
    catalogue.ts       Indicator registry — rubric references these by key
    sources/           worldbank.ts · who-gho.ts · dhs.ts
    quality.ts         Staleness, proxy and coverage assessment (in code)
    collect.ts         Concurrent orchestration across sources
    examples.ts        Three worked examples covering different code paths
  llm/
    prompts/           ALL prompt text lives here — see its README
    provider.ts        The only file importing the OpenAI SDK
    json.ts            Zod validation + three-rung repair ladder
    numeric-guard.ts   Enforces that figures trace to retrieved evidence
    documents.ts       qwen-long Files API ingest
  pipeline/
    parse-project.ts   Material → structured profile
    assess-parameters.ts  Batched per-parameter verdicts
    synthesise.ts      Cross-cutting findings + recommendations
    run.ts             Orchestration with progress events
  report/
    build.ts           Eight sections assembled, no model involved
    html.ts            Self-contained HTML export
  repo/runs.ts         Run store behind an interface (in-memory today)
  i18n/        zh/en UI dictionary (report prose is single-language)
app/           Route handlers and pages — thin HTTP and rendering layer
components/    Presentational React components
```

### Why so few dependencies

`zod` and `vitest` are the only additions to the Next.js scaffold. Notably absent:

- **No PDF parser** — `qwen-long` accepts PDF/DOCX directly through its Files API.
- **No i18n framework** — two locales and ~300 flat keys; a typed `Record`
  makes a missing translation a compile error.
- **No charting library** — the one chart needed is a horizontal bar list, so
  it is CSS. Any charting library would bloat or break the self-contained HTML
  export.
- **No ORM, no Redis** — Postgres will serve as the job queue directly.
- **No SSE/WebSocket** — a 90-second run emits ~12 events; polling every 1.5s avoids
  reconnection and heartbeat handling for no perceptible loss.

### Upstream behaviours that are actively guarded

Each of these returns a plausible wrong answer rather than an error, so each has
a regression test built from a real captured payload:

- World Bank signals errors with **HTTP 200** and an error body; multi-indicator
  queries silently require `source=2`; single-indicator responses carry a
  **UTF-8 BOM**; `mrv=1` may return `null` for the newest year.
- WHO GHO uses `SEX_BTSX`, not `BTSX` — a wrong code returns `[]`, not an error.
  The `GOE_*` series is categorical with `NumericValue: null`. Rows are not
  ordered by year.
- DHS returns results **oldest-first across all surveys**, so a spread must be
  pinned to one `surveyId` (Coast was 63.8% in 2008 and 94.1% in 2022 —
  comparing across surveys manufactures inequality). Results are **hierarchical**:
  `LevelRank` separates parent regions from child counties, and the `..` label
  prefix is not reliable (Nairobi is a child with no prefix). DHS country codes
  frequently differ from ISO-2 (Botswana `BT`, El Salvador `ES`, India `IA`).

Indicators also carry a **polarity** (`higher_is_better` / `higher_is_worse` /
`neutral`), without which a chart would shade Turkana's 57.6% no-education rate
as favourable.

## Licence & attribution

The equity framework is derived from Abejirinde et al. (2025), published open
access under CC BY 4.0. Table 1 values are transcribed verbatim and verified by
automated arithmetic tests.

Fig. 2 of the paper maps each parameter onto DDoH levels and PROGRESS-Plus
characteristics, but it is a raster image with no text layer, so those mappings
ship marked `unverified` pending human confirmation. Reports will not present an
unverified mapping as sourced from the paper.
