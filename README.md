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

## How it works

You describe a programme — its setting, target population, technology, and care
model — and optionally upload supporting documents. The tool then:

1. **Retrieves contextual evidence** about the implementation setting from
   official statistical APIs (connectivity, demography, health system, policy),
   down to the subnational level where available.
2. **Assesses each of the 11 equity parameters** against that evidence, surfacing
   where the design's assumptions collide with local conditions.
3. **Assembles an eight-section report** with per-parameter verdicts, a risk
   profile, and graded recommendations — which you can then revise, with every
   edit kept in an audit trail, and export as a self-contained HTML file.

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

## Running locally

```bash
npm install
npm run dev            # http://localhost:3000
```

Copy `.env.example` to `.env.local` and fill in your credentials. The app needs
an [Alibaba Cloud Model Studio](https://www.alibabacloud.com/en/product/modelstudio)
(DashScope) API key for the language model; Supabase and an access password are
required for a real deployment (see `.env.example` for details).

```bash
npm test               # unit + upstream-shape regression tests
npm run typecheck
npm run build
```

The country context page is **model-free**, so it is verifiable on its own.

## Architecture

Dependencies point one way: `app/` → `lib/`. Nothing in `lib/` imports Next.js,
so the domain logic stays portable and testable.

```
lib/
  domain/      Types and rules, zero IO. Zod schemas are the source of truth.
  evidence/    External data retrieval and normalisation (World Bank · WHO · DHS)
  llm/         Provider, JSON repair, numeric guard, document ingest, prompts
  pipeline/    Parse → assess parameters → synthesise, with progress events
  report/      Eight sections assembled (no model), self-contained HTML export
  repo/        Run store behind an interface
  i18n/        zh/en UI dictionary
app/           Route handlers and pages — thin HTTP and rendering layer
components/    Presentational React components
```

## Licence & attribution

The equity framework is derived from Abejirinde et al. (2025), published open
access under CC BY 4.0. Table 1 values are transcribed verbatim and verified by
automated arithmetic tests.

Fig. 2 of the paper maps each parameter onto DDoH levels and PROGRESS-Plus
characteristics, but it is a raster image with no text layer, so those mappings
ship marked `unverified` pending human confirmation. Reports will not present an
unverified mapping as sourced from the paper.
