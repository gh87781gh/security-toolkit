import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'

export type TocItem = { id: string; label: string; sub?: string }

type Props = {
  toc?: TocItem[]
  tocTitle?: string
  activeId?: string | null
  onToc?: (id: string) => void
  children: ReactNode
}

/** 文件站外殼：sticky top bar ＋ 側欄 ＋ 內容 ＋ 頁尾（沿用 vops specs 版型）。 */
export function AppShell({ toc = [], tocTitle = '報告目錄', activeId, onToc, children }: Props) {
  return (
    <div className="st-doc">
      <header className="st-top">
        <div className="page-container st-top-in">
          <Link to="/" className="st-brand">
            <span className="st-brand-mark" aria-hidden="true" />
            Security Toolkit · 弱掃
          </Link>
          <nav className="st-top-nav" aria-label="站內導覽">
            <NavLink to="/" end>
              掃描列表
            </NavLink>
            <NavLink to="/new">新掃描</NavLink>
          </nav>
        </div>
      </header>

      <div className={toc.length ? 'page-container st-grid' : 'page-container st-grid st-grid-solo'}>
        {toc.length ? (
          <aside className="st-toc" aria-label={tocTitle}>
            <p className="st-toc-title">{tocTitle}</p>
            <ol className="st-toc-list">
              {toc.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className={activeId === t.id ? 'st-toc-link active' : 'st-toc-link'}
                    onClick={() => onToc?.(t.id)}
                  >
                    {t.label}
                    {t.sub ? <span className="st-toc-sub">{t.sub}</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        ) : null}
        <main className="st-main">{children}</main>
      </div>

      <footer className="st-foot">
        <div className="page-container">
          <p>
            掃描由本機 <code>claude -p</code> 執行 <code>.claude/skills/</code> 內的 skill；報告落在{' '}
            <code>data/scans/&lt;id&gt;/project/</code> 或指定的本機路徑。
          </p>
        </div>
      </footer>
    </div>
  )
}

export function Section({
  id,
  index,
  title,
  lede,
  children,
}: {
  id?: string
  index: string
  title: string
  lede?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} className="st-sec">
      <header className="st-sec-head">
        <span className="st-sec-index">{index}</span>
        <h2 className="st-sec-title">{title}</h2>
        {lede ? <p className="st-sec-lede">{lede}</p> : null}
      </header>
      {children}
    </section>
  )
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="st-stat">
      <p className="st-stat-label">{label}</p>
      <p className="st-stat-n">{value}</p>
    </div>
  )
}
