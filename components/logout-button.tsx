'use client'

/** Posts to /api/logout and returns to the login page. */
export function LogoutButton() {
  async function logout() {
    await fetch('/api/logout', { method: 'POST' })
    window.location.href = '/login'
  }
  return (
    <button
      onClick={logout}
      className="rounded-md px-3 py-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
    >
      登出 / Sign out
    </button>
  )
}
