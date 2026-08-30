import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

let mermaidReady: Promise<typeof import('mermaid').default> | null = null
function loadMermaid() {
  mermaidReady ??= import('mermaid').then((m) => {
    m.default.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' })
    return m.default
  })
  return mermaidReady
}

function Mermaid({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  useEffect(() => {
    let alive = true
    loadMermaid()
      .then((m) => m.render(`mmd-${id}`, code))
      .then(({ svg }) => {
        if (alive && ref.current) ref.current.innerHTML = svg
      })
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [code, id])
  return (
    <div className="mermaid-box">
      <div ref={ref} />
      {err ? (
        <>
          <p className="mermaid-err">mermaid 渲染失敗：{err}</p>
          <pre>
            <code>{code}</code>
          </pre>
        </>
      ) : null}
    </div>
  )
}

const SEV = /^(critical|high|medium|low|嚴重|高|中|低)$/i
const sevCls = (s: string) => {
  const k = s.toLowerCase()
  if (k === 'critical' || k === '嚴重') return 'sev sev-critical'
  if (k === 'high' || k === '高') return 'sev sev-high'
  if (k === 'medium' || k === '中') return 'sev sev-medium'
  return 'sev sev-low'
}

/** 表格 cell 若整格是嚴重度字串 → 上色 */
function Td({ children, ...rest }: { children?: ReactNode }) {
  const txt = Array.isArray(children) && children.length === 1 ? children[0] : children
  if (typeof txt === 'string' && SEV.test(txt.trim()))
    return (
      <td {...rest}>
        <span className={sevCls(txt.trim())}>{txt.trim()}</span>
      </td>
    )
  return <td {...rest}>{children}</td>
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
          td: Td,
          code: ({ className, children, ...rest }) => {
            const lang = /language-(\w+)/.exec(className ?? '')?.[1]
            const body = String(children).replace(/\n$/, '')
            if (lang === 'mermaid') return <Mermaid code={body} />
            return (
              <code className={className} {...rest}>
                {children}
              </code>
            )
          },
          pre: ({ children }) => {
            // mermaid 已自帶容器，不再包 pre
            const c = children as { props?: { className?: string } } | undefined
            if (c?.props?.className?.includes('language-mermaid')) return <>{children}</>
            return <pre>{children}</pre>
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
