import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell, Section } from '../components/AppShell'
import { api, STATUS_LABEL, fmtDur, fmtTime } from '../lib/api'
import type { ScanListItem } from '../lib/types'

export function Home() {
  const [scans, setScans] = useState<ScanListItem[] | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = () => api.scans().then(setScans).catch((e: Error) => setErr(e.message))
  useEffect(() => {
    load()
    const id = setInterval(load, 5000)
    return () => clearInterval(id)
  }, [])

  const remove = async (s: ScanListItem) => {
    if (!window.confirm(`刪除掃描「${s.name}」？${s.source === 'upload' ? '上傳副本與報告一併刪除。' : '僅刪除紀錄，本機路徑不動。'}`)) return
    await api.remove(s.id).catch((e: Error) => setErr(e.message))
    load()
  }

  const running = scans?.filter((s) => s.status === 'running').length ?? 0

  return (
    <AppShell>
      <header className="st-hero">
        <p className="st-eyebrow">Security Toolkit · 本機資安弱掃</p>
        <h1 className="st-hero-title">掃描列表</h1>
        <p className="st-hero-lede">
          上傳本機資料夾或指定路徑，交給 <code>threat-modeling</code>／<code>security-threat-model</code> skill
          分析，結果以報告形式呈現於此。
        </p>
        <p className="st-row" style={{ marginTop: 22 }}>
          <Link to="/new" className="st-btn">
            ＋ 新掃描
          </Link>
          {running ? <em className="st-pill info">{running} 個掃描進行中</em> : null}
        </p>
      </header>

      <Section index="01" title="歷次掃描" lede={scans ? `${scans.length} 筆` : undefined}>
        {err ? <p className="st-error">{err}</p> : null}
        <div className="st-cards" data-testid="scan-cards">
          {scans?.map((s) => {
            const st = STATUS_LABEL[s.status] ?? { text: s.status, cls: 'muted' }
            return (
              <Link key={s.id} to={`/scans/${s.id}`} className="st-card" data-testid="scan-card">
                <span className="st-card-feature">{s.skill}</span>
                <h2 className="st-card-title">{s.name}</h2>
                <p className="st-card-desc">
                  {s.source === 'upload' ? '上傳' : '本機路徑'} · {s.fileCount} 個檔案
                  {s.error ? ` · ${s.error}` : ''}
                </p>
                <p className="st-card-tags">
                  <em className={`st-pill ${st.cls}`}>{st.text}</em>
                  <em className="st-pill">{s.reportCount} 份報告</em>
                  {s.startedAt ? <em className="st-pill muted">{fmtDur(s.startedAt, s.finishedAt)}</em> : null}
                  {typeof s.costUsd === 'number' ? <em className="st-pill muted">${s.costUsd.toFixed(2)}</em> : null}
                </p>
                <p className="st-card-meta">
                  建立 {fmtTime(s.createdAt)} · id {s.id}
                  {s.status !== 'running' ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="st-btn danger"
                        style={{ padding: '2px 10px', fontSize: '0.72rem' }}
                        onClick={(e) => {
                          e.preventDefault()
                          remove(s)
                        }}
                      >
                        刪除
                      </button>
                    </>
                  ) : null}
                </p>
              </Link>
            )
          })}
          <Link to="/new" className="st-card st-card-empty">
            <span className="st-card-feature">{scans?.length ? '下一次' : '尚無掃描'}</span>
            <h2 className="st-card-title">建立新掃描</h2>
            <p className="st-card-desc">選取本機資料夾上傳，或直接輸入本機絕對路徑。</p>
          </Link>
        </div>
      </Section>
    </AppShell>
  )
}
