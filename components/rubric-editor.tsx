'use client'

import { useState } from 'react'

type Issue = { path: string; message: string }

/**
 * JSON editor for the rubric. Parses locally before sending so obvious syntax
 * errors are caught instantly; the server is the authority on validity and
 * returns issue paths that are shown against the text.
 */
export function RubricEditor({ initial }: { initial: string }) {
  const [text, setText] = useState(initial)
  const [issues, setIssues] = useState<Issue[]>([])
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    setIssues([])
    setMessage(null)

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      setMessage({ kind: 'error', text: `无法解析 JSON / Invalid JSON: ${(error as Error).message}` })
      setSaving(false)
      return
    }

    try {
      const response = await fetch('/api/admin/rubric', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed),
      })
      const data = (await response.json()) as { version?: string; issues?: Issue[]; error?: string }

      if (response.ok) {
        setMessage({ kind: 'ok', text: `已发布版本 / Published version: ${data.version}` })
      } else if (data.issues) {
        setIssues(data.issues)
        setMessage({ kind: 'error', text: '校验失败，请修正以下问题 / Validation failed' })
      } else {
        setMessage({ kind: 'error', text: data.error ?? '保存失败 / Save failed' })
      }
    } catch {
      setMessage({ kind: 'error', text: '网络错误 / Network error' })
    }
    setSaving(false)
  }

  return (
    <div className="space-y-4">
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        className="h-[28rem] w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 outline-none focus:border-slate-500 focus:ring-1 focus:ring-slate-500"
      />

      <div className="flex items-center gap-4">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? '发布中…' : '发布 / Publish'}
        </button>
        {message ? (
          <span className={message.kind === 'ok' ? 'text-sm text-emerald-700' : 'text-sm text-red-600'}>
            {message.text}
          </span>
        ) : null}
      </div>

      {issues.length > 0 ? (
        <ul className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {issues.map((issue, index) => (
            <li key={index}>
              <span className="font-mono text-xs text-red-500">{issue.path}</span> — {issue.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
