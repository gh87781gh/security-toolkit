import type { ScanDetail, ScanListItem, ScanMeta, SkillInfo, SkillId, LogEvent } from './types'

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `${r.status}`
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg
    } catch {
      /* noop */
    }
    throw new Error(msg)
  }
  return r.json() as Promise<T>
}

export const api = {
  skills: () => fetch('/api/skills').then((r) => j<SkillInfo[]>(r)),
  scans: () => fetch('/api/scans').then((r) => j<ScanListItem[]>(r)),
  scan: (id: string) => fetch(`/api/scans/${id}`).then((r) => j<ScanDetail>(r)),
  log: (id: string) => fetch(`/api/scans/${id}/log`).then((r) => j<LogEvent[]>(r)),
  report: async (id: string, rel: string) => {
    const r = await fetch(`/api/scans/${id}/reports/${rel.split('/').map(encodeURIComponent).join('/')}`)
    if (!r.ok) throw new Error(`${r.status}`)
    return r.text()
  },
  cancel: (id: string) => fetch(`/api/scans/${id}/cancel`, { method: 'POST' }).then((r) => j<{ ok: boolean }>(r)),
  remove: (id: string) => fetch(`/api/scans/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: boolean }>(r)),
  createUpload: (files: File[], paths: string[], skill: SkillId, lang: string, name: string) => {
    const fd = new FormData()
    fd.append('skill', skill)
    fd.append('lang', lang)
    fd.append('name', name)
    fd.append('paths', JSON.stringify(paths))
    for (const f of files) fd.append('files', f, f.name)
    return fetch('/api/scans', { method: 'POST', body: fd }).then((r) => j<ScanMeta>(r))
  },
  createLocal: (localPath: string, skill: SkillId, lang: string) =>
    fetch('/api/scans/local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localPath, skill, lang }),
    }).then((r) => j<ScanMeta>(r)),
}

export const IGNORED = /(^|\/)(node_modules|\.git|dist|build|\.next|\.turbo|coverage|\.cache|__pycache__|\.venv|venv|\.DS_Store)(\/|$)/

export const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  queued: { text: '排隊中', cls: 'muted' },
  running: { text: '掃描中', cls: 'info' },
  done: { text: '完成', cls: 'ok' },
  failed: { text: '失敗', cls: 'bad' },
  cancelled: { text: '已取消', cls: 'warn' },
}

export const fmtTime = (t?: number) => (t ? new Date(t).toLocaleString('zh-TW', { hour12: false }) : '—')
export const fmtDur = (a?: number, b?: number) => {
  if (!a) return '—'
  const s = Math.round(((b ?? Date.now()) - a) / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60}s`
}
