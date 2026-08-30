import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppShell, Section } from '../components/AppShell'
import { api, IGNORED } from '../lib/api'
import type { SkillId, SkillInfo } from '../lib/types'

type Picked = { file: File; rel: string }

/** 用 File System API 遞迴讀 drop 進來的資料夾 */
async function readEntry(entry: FileSystemEntry, prefix: string, out: Picked[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
    out.push({ file, rel: prefix + entry.name })
    return
  }
  if (entry.isDirectory) {
    const rel = prefix + entry.name + '/'
    if (IGNORED.test(rel)) return
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
      if (!batch.length) break
      for (const e of batch) await readEntry(e, rel, out)
    }
  }
}

export function NewScan() {
  const nav = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [skills, setSkills] = useState<SkillInfo[]>([])
  const [skill, setSkill] = useState<SkillId>('security-threat-model')
  const [lang, setLang] = useState('zh')
  const [mode, setMode] = useState<'upload' | 'local'>('upload')
  const [picked, setPicked] = useState<Picked[]>([])
  const [localPath, setLocalPath] = useState('')
  const [name, setName] = useState('')
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    api.skills().then(setSkills).catch((e: Error) => setErr(e.message))
    const el = inputRef.current
    if (el) {
      el.setAttribute('webkitdirectory', '')
      el.setAttribute('directory', '')
    }
  }, [])

  const filtered = useMemo(() => picked.filter((p) => !IGNORED.test(p.rel)), [picked])
  const totalBytes = useMemo(() => filtered.reduce((n, p) => n + p.file.size, 0), [filtered])
  const topName = filtered[0]?.rel.split('/')[0] ?? ''

  const onFiles = (list: FileList | null) => {
    if (!list) return
    const arr: Picked[] = []
    for (const f of Array.from(list)) arr.push({ file: f, rel: f.webkitRelativePath || f.name })
    setPicked(arr)
    setErr(null)
  }

  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const items = Array.from(e.dataTransfer.items)
    const out: Picked[] = []
    for (const it of items) {
      const entry = it.webkitGetAsEntry?.()
      if (entry) await readEntry(entry, '', out)
    }
    if (out.length) {
      setPicked(out)
      setErr(null)
    } else setErr('請拖入資料夾')
  }

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const meta =
        mode === 'upload'
          ? await api.createUpload(
              filtered.map((p) => p.file),
              filtered.map((p) => p.rel),
              skill,
              lang,
              name || topName,
            )
          : await api.createLocal(localPath, skill, lang)
      nav(`/scans/${meta.id}`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  const canSubmit = mode === 'upload' ? filtered.length > 0 : localPath.trim().length > 0

  return (
    <AppShell>
      <header className="st-hero">
        <p className="st-eyebrow">新掃描</p>
        <h1 className="st-hero-title">選取資料夾</h1>
        <p className="st-hero-lede">
          瀏覽器只能讀取你主動選取的資料夾；<code>node_modules</code>、<code>.git</code>、<code>dist</code>{' '}
          等目錄自動排除，不會上傳。
        </p>
      </header>

      <Section index="01" title="來源">
        <div className="st-tabs" role="tablist">
          <button type="button" className={mode === 'upload' ? 'on' : ''} onClick={() => setMode('upload')}>
            上傳資料夾
          </button>
          <button type="button" className={mode === 'local' ? 'on' : ''} onClick={() => setMode('local')}>
            本機路徑
          </button>
        </div>

        {mode === 'upload' ? (
          <div style={{ marginTop: 16 }}>
            <label
              className={over ? 'st-drop over' : 'st-drop'}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(true)
              }}
              onDragLeave={() => setOver(false)}
              onDrop={onDrop}
              data-testid="dropzone"
            >
              <input ref={inputRef} type="file" multiple onChange={(e) => onFiles(e.target.files)} />
              <p className="st-drop-title">{filtered.length ? `已選取：${topName}` : '點擊選取資料夾，或拖曳資料夾到此'}</p>
              <p className="st-drop-sub">
                {filtered.length
                  ? `${filtered.length} 個檔案 · ${(totalBytes / 1024 / 1024).toFixed(1)} MB（已排除 ${picked.length - filtered.length} 個）`
                  : '單檔上限 8 MB'}
              </p>
            </label>
            {filtered.length ? (
              <ul className="st-file-list">
                {filtered.slice(0, 200).map((p) => (
                  <li key={p.rel}>{p.rel}</li>
                ))}
                {filtered.length > 200 ? <li>… 另 {filtered.length - 200} 個</li> : null}
              </ul>
            ) : null}
          </div>
        ) : (
          <div style={{ marginTop: 16 }}>
            <label className="st-field-label" htmlFor="localPath">
              本機絕對路徑（不複製，報告直接寫入該目錄）
            </label>
            <input
              id="localPath"
              className="st-input"
              placeholder="/Users/you/project"
              value={localPath}
              onChange={(e) => setLocalPath(e.target.value)}
            />
          </div>
        )}
      </Section>

      <Section index="02" title="Skill">
        <div className="st-radios">
          {skills.map((s) => (
            <label key={s.id} className={skill === s.id ? 'st-radio on' : 'st-radio'}>
              <input type="radio" name="skill" checked={skill === s.id} onChange={() => setSkill(s.id)} />
              <strong>{s.title}</strong>
              <p>{s.summary}</p>
            </label>
          ))}
        </div>
      </Section>

      <Section index="03" title="選項">
        <div className="st-form">
          <div className="st-row">
            <div>
              <span className="st-field-label">輸出語言</span>
              <select className="st-input" value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="zh">中文</option>
                <option value="en">English</option>
                <option value="ja">日本語</option>
              </select>
            </div>
            {mode === 'upload' ? (
              <div style={{ flex: 1, minWidth: 220 }}>
                <span className="st-field-label">掃描名稱（選填）</span>
                <input className="st-input" value={name} placeholder={topName} onChange={(e) => setName(e.target.value)} />
              </div>
            ) : null}
          </div>
          {err ? <p className="st-error">{err}</p> : null}
          <div className="st-row">
            <button type="button" className="st-btn" disabled={!canSubmit || busy} onClick={submit} data-testid="start-scan">
              {busy ? '上傳中…' : '開始掃描'}
            </button>
            <span style={{ fontSize: '0.8rem', color: 'var(--theme-muted)' }}>
              threat-modeling 完整 8 階段可能需 30 分鐘以上；掃描在背景進行，可隨時回列表查看。
            </span>
          </div>
        </div>
      </Section>
    </AppShell>
  )
}
