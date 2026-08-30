import { useEffect, useRef } from 'react'
import type { LogEvent } from '../lib/types'

const hhmmss = (t: number) => new Date(t).toLocaleTimeString('zh-TW', { hour12: false })

export function LogView({ events, live }: { events: LogEvent[]; live: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && live) el.scrollTop = el.scrollHeight
  }, [events.length, live])
  return (
    <div className="st-log" ref={ref} data-testid="scan-log">
      {events.length === 0 ? <p className="st-log-empty">等待 claude 啟動…</p> : null}
      {events.map((e, i) => (
        <div className="st-log-line" key={i}>
          <span className="st-log-time">{hhmmss(e.t)}</span>
          {e.kind === 'tool' ? (
            <span className="st-log-tool">
              <b>{e.name}</b>
              {e.input}
            </span>
          ) : e.kind === 'sys' ? (
            <span className="st-log-sys">{e.text}</span>
          ) : e.kind === 'status' ? (
            <span className="st-log-status">status → {e.status}</span>
          ) : (
            <span className="st-log-text">{e.text}</span>
          )}
        </div>
      ))}
      {live ? (
        <div className="st-log-line">
          <span className="st-log-time" />
          <span>
            <span className="st-spin" />
          </span>
        </div>
      ) : null}
    </div>
  )
}
