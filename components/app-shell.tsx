import Link from 'next/link'
import { isAuthConfigured } from '@/lib/auth'
import { LogoutButton } from '@/components/logout-button'

/**
 * Application shell: header, primary navigation, footer.
 *
 * Kept plain and typographic — the output is meant to read like an analytical
 * report, not a dashboard.
 */

const NAV = [
  { href: '/assess', label: 'New assessment' },
  { href: '/history', label: 'History' },
  { href: '/context', label: 'Country context' },
  { href: '/rubric', label: 'Framework' },
]

export function AppShell({
  children,
  active,
}: {
  children: React.ReactNode
  active: string
}) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4">
          <Link href="/assess" className="group">
            <p className="text-sm font-semibold tracking-tight text-slate-900">
              RPM Equity Intelligence
            </p>
            <p className="text-xs text-slate-500">
              远程患者监测公平性情境评估
            </p>
          </Link>

          <nav className="flex items-center gap-1 text-sm">
            {NAV.map((item) => {
              const isActive = active === item.href
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    isActive
                      ? 'rounded-md bg-slate-100 px-3 py-1.5 font-medium text-slate-900'
                      : 'rounded-md px-3 py-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>

          {isAuthConfigured() ? (
            <div className="ml-auto text-sm">
              <LogoutButton />
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-5 text-xs leading-relaxed text-slate-500">
          <p>
            Contextual indicators are retrieved from the World Bank, the WHO Global
            Health Observatory and The DHS Program. Every figure carries its reference
            year and a link to its source.
          </p>
          <p className="mt-1.5">
            The equity framework adapts the 11 parameters of Abejirinde et al.,{' '}
            <em>npj Digital Medicine</em> 8:320 (2025), derived from PROGRESS-Plus and
            the digital determinants of health.
          </p>
        </div>
      </footer>
    </div>
  )
}

/** Section heading used across pages. */
export function PageHeading({
  title,
  subtitle,
}: {
  title: string
  subtitle?: string
}) {
  return (
    <header className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {subtitle ? (
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{subtitle}</p>
      ) : null}
    </header>
  )
}
