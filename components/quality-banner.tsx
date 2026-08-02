import type { EvidenceBundle } from '@/lib/domain/evidence'
import type { QualitySummary } from '@/lib/evidence/quality'

/**
 * Up-front statement of what the evidence can and cannot support.
 *
 * Every claim here is computed, not generated. The paper's finding is that
 * assumptions go unexamined because limitations go unstated, so these caveats
 * appear above the data rather than in a footnote below it.
 */
export function QualityBanner({
  summary,
  bundle,
}: {
  summary: QualitySummary
  bundle: EvidenceBundle
}) {
  const caveats: string[] = []

  if (bundle.subnationalUnavailable && bundle.subnationalUnavailableReason) {
    caveats.push(
      `${bundle.subnationalUnavailableReason} All findings therefore rest on national averages.`,
    )
  }

  if (summary.nationalProxies > 0) {
    caveats.push(
      `${summary.nationalProxies} of ${summary.total} indicators are national averages ` +
        `applied to a sub-national target area.`,
    )
  }

  if (summary.stale > 0 && summary.oldestYear !== null) {
    caveats.push(
      `${summary.stale} indicators are dated, the oldest from ${summary.oldestYear}. ` +
        `Using them to judge a programme starting now is a real limitation, not a rounding error.`,
    )
  }

  if (summary.proxies > 0) {
    caveats.push(
      `${summary.proxies} indicators are proxies — no openly available source measures ` +
        `digital literacy, device affordability or charging access directly.`,
    )
  }

  if (summary.missingRequired.length > 0) {
    caveats.push(
      `${summary.missingRequired.length} indicator(s) marked as required by the rubric ` +
        `could not be retrieved: ${summary.missingRequired.join(', ')}.`,
    )
  }

  if (summary.nonResponses > 0) {
    caveats.push(
      `${summary.nonResponses} source record(s) are a non-response, which cannot be read ` +
        `as either the presence or the absence of policy.`,
    )
  }

  if (caveats.length === 0) return null

  return (
    <aside className="rounded-lg border border-slate-300 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-800">
        What this evidence can and cannot support
      </h3>
      <ul className="mt-2 space-y-1.5">
        {caveats.map((caveat) => (
          <li key={caveat} className="flex gap-2 text-sm leading-relaxed text-slate-700">
            <span aria-hidden className="mt-0.5 text-slate-400">
              •
            </span>
            <span>{caveat}</span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
