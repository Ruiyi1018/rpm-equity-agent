import type { Language } from '@/lib/domain/run'

/**
 * Output-language control for the assessment prompts.
 *
 * The rules in each system prompt stay in English — they instruct the model and
 * must not drift in translation. What this controls is the language of the PROSE
 * the model writes into the report (rationales, surfaced assumptions,
 * recommendations). Structural values — parameter ids, verdict/risk/confidence
 * enums, indicator keys — are never translated, or the numeric guard and the
 * report assembler would fail to match them.
 *
 * The directive is a short suffix appended after the long, identical English
 * prefix, so Qwen's automatic prefix cache still applies; only two variants exist.
 */
const ZH_DIRECTIVE = `

OUTPUT LANGUAGE: Write every prose field — summaries, rationale, assumptionSurfaced, informationNeeded, affectedGroups, findings and recommendations — in Simplified Chinese (简体中文), for a Chinese-speaking health-programme reviewer. Do NOT translate structural values: parameterId, verdict, riskLevel, confidence and every key in citedIndicatorKeys / suggestedIndicatorKeys must stay exactly as the English enum values and indicator keys given. Quote figures in Chinese prose but leave the numbers themselves unchanged. Reply with JSON only.`

/** Appends the output-language instruction to a system prompt. */
export function withOutputLanguage(systemPrompt: string, language: Language): string {
  return language === 'zh' ? systemPrompt + ZH_DIRECTIVE : systemPrompt
}
