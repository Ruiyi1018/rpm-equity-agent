'use client'

import { useState } from 'react'

/**
 * Login page. A single password field — there are no user accounts. On success
 * the browser is sent to the `next` query param (only if it is a local path, to
 * avoid an open redirect), otherwise to the assessment form.
 */
export default function LoginPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (!response.ok) {
        setError(response.status === 401 ? '密码错误 / Incorrect password' : '登录失败，请重试')
        setSubmitting(false)
        return
      }
      const next = new URLSearchParams(window.location.search).get('next')
      const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/assess'
      window.location.href = safe
    } catch {
      setError('网络错误，请重试 / Network error')
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 px-6 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-sm font-semibold tracking-tight text-slate-900">
            RPM Equity Intelligence
          </p>
          <p className="text-xs text-slate-500">远程患者监测公平性情境评估</p>
        </div>

        <form
          onSubmit={onSubmit}
          className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
        >
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            访问密码 / Access password
          </label>
          <input
            id="password"
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-500 focus:ring-1 focus:ring-slate-500"
          />

          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

          <button
            type="submit"
            disabled={submitting || password.length === 0}
            className="mt-4 w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? '登录中…' : '登录 / Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}
