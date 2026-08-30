import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AppShell, Section, Stat, type TocItem } from '../components/AppShell'
import { LogView } from '../components/LogView'
import { Markdown } from '../components/Markdown'
import { api, STATUS_LABEL, fmtDur, fmtTime } from '../lib/api'
import type { LogEvent, ScanDetail } from '../lib/types'

const LOG_ID = '__log__'

/** 報告排序：主報告優先 */
const rank = (name: string) => {
  const n = name.toUpperCase()
  if (n.includes('RISK-ASSESSMENT-REPORT')) return 0
  if (n.includes('RISK-INVENTORY')) return 1
  if (n.includes('MITIGATION-MEASURES')) return 2
  if (n.includes('PENETRATION-TEST-PLAN')) return 3
  if (n.includes('THREAT-MODEL')) return 0
  if (/^P\d/.test(n)) return 10 + Number(n[1])
  return 50
}

export function ScanPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const [scan, setScan] = useState<ScanDetail | null>(null)
  const [events, setEvents] = useState<LogEvent[]>([])
  const [body, setBody] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [, tick] = useState(0)
  const esRef = useRef<EventSource | null>(null)

  const reload = useCallback(() => api.scan(id).then(setScan).catch((e: Error) => setErr(e.message)), [id])

  useEffect(() => {
    reload()
  }, [reload])

  // SSE：任何狀態都連（replay 歷史），完成後關閉
  useEffect(() => {
    const es = new EventSource(`/api/scans/${id}/events`)
    esRef.current = es
    es.onmessage = (m) => {
      const ev = JSON.parse(m.data) as LogEvent
      setEvents((prev) => [...prev, ev])
      if (ev.kind === 'status' && ev.status !== 'running' && ev.status !== 'queued') {
        reload()
        es.close()
      }
    }
    es.onerror = () => {
      /* 瀏覽器會自動重連 */
    }
    return () => es.close()
  }, [id, reload])

  const live = scan?.status === 'running' || scan?.status === 'queued'
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => {
      tick((n) => n + 1)
      reload()
    }, 10000)
    return () => clearInterval(t)
  }, [live, reload])

  const reports = useMemo(
    () => [...(scan?.reports ?? [])].sort((a, b) => rank(a.name) - rank(b.name) || a.rel.localeCompare(b.rel)),
    [scan],
  )
  const selected = sp.get('r') ?? (live || !reports.length ? LOG_ID : reports[0]?.rel ?? LOG_ID)

  useEffect(() => {
    if (selected === LOG_ID) {
      setBody(null)
      return
    }
    let alive = true
    api
      .report(id, selected)
      .then((t) => alive && setBody(t))
      .catch((e: Error) => alive && setErr(e.message))
    return () => {
      alive = false
    }
  }, [id, selected])

  const toc: TocItem[] = [
    { id: LOG_ID, label: live ? '執行進度（即時）' : '執行紀錄', sub: `${events.length} 行` },
    ...reports.map((r) => ({ id: r.rel, label: r.name.replace(/\.md$/i, ''), sub: `${(r.size / 1024).toFixed(1)} KB` })),
  ]
  const choose = (rel: string) => setSp(rel === LOG_ID ? {} : { r: rel })

  const st = scan ? (STATUS_LABEL[scan.status] ?? { text: scan.status, cls: 'muted' }) : null
  const cur = reports.find((r) => r.rel === selected)

  return (
    <AppShell toc={toc} activeId={selected} onToc={choose}>
      {scan ? (
        <>
          <header className="st-hero">
            <p className="st-eyebrow">{scan.skill}</p>
            <h1 className="st-hero-title" data-testid="scan-title">
              {scan.name}
            </h1>
            <p className="st-hero-lede">
              <code>{scan.projectDir}</code>
            </p>
            <dl className="st-stats">
              <Stat
                label="狀態"
                value={
                  <span className={`st-pill ${st?.cls}`} data-testid="scan-status">
                    {live ? <span className="st-spin" style={{ marginRight: 6 }} /> : null}
                    {st?.text}
                  </span>
                }
              />
              <Stat label="檔案數" value={scan.fileCount} />
              <Stat label="耗時" value={fmtDur(scan.startedAt, scan.finishedAt)} />
              <Stat label="報告" value={`${reports.length} 份`} />
            </dl>
            <p className="st-row" style={{ marginTop: 16, fontSize: '0.8rem', color: 'var(--theme-muted)' }}>
              建立 {fmtTime(scan.createdAt)}
              {typeof scan.costUsd === 'number' ? ` · 費用 $${scan.costUsd.toFixed(3)} · ${scan.turns ?? 0} turns` : ''}
              {scan.error ? <span className="st-error"> · {scan.error}</span> : null}
              {live ? (
                <button type="button" className="st-btn danger" style={{ padding: '4px 12px' }} onClick={() => api.cancel(id).then(reload)}>
                  取消掃描
                </button>
              ) : (
                <button
                  type="button"
                  className="st-btn ghost"
                  style={{ padding: '4px 12px' }}
                  onClick={() =>
                    window.confirm('刪除此掃描？') && api.remove(id).then(() => nav('/')).catch((e: Error) => setErr(e.message))
                  }
                >
                  刪除
                </button>
              )}
            </p>
          </header>

          <div className="st-report-nav-mobile">
            <select className="st-input" value={selected} onChange={(e) => choose(e.target.value)}>
              {toc.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {err ? <p className="st-error">{err}</p> : null}

          {selected === LOG_ID ? (
            <Section index="LOG" title={live ? '執行進度' : '執行紀錄'} lede="claude 的思考、工具呼叫與系統訊息。">
              <LogView events={events} live={Boolean(live)} />
            </Section>
          ) : (
            <article className="st-report" data-testid="report">
              <div className="st-report-head">
                <span className="st-report-path">{cur?.rel}</span>
                <span className="st-pill muted">{cur ? fmtTime(cur.mtime) : ''}</span>
              </div>
              {body === null ? <p>載入中…</p> : <Markdown text={body} />}
            </article>
          )}
        </>
      ) : err ? (
        <p className="st-error">{err}</p>
      ) : (
        <p>載入中…</p>
      )}
    </AppShell>
  )
}
