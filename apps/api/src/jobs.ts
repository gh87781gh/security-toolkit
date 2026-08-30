import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, REPO_ROOT } from './paths'
import { SKILLS } from './skills'
import type { LogEvent, Report, ScanMeta, ScanStatus } from './types'

const procs = new Map<string, ChildProcess>()
/** 執行中的 meta 物件（與 close handler 共用同一實例） */
const live = new Map<string, ScanMeta>()
const logs = new Map<string, LogEvent[]>()
export const bus = new EventEmitter()
bus.setMaxListeners(200)

const scanDir = (id: string) => path.join(DATA_DIR, id)
const metaPath = (id: string) => path.join(scanDir(id), 'meta.json')
const logPath = (id: string) => path.join(scanDir(id), 'log.jsonl')

export function readMeta(id: string): ScanMeta | null {
  try {
    return JSON.parse(fs.readFileSync(metaPath(id), 'utf8')) as ScanMeta
  } catch {
    return null
  }
}
export function writeMeta(m: ScanMeta) {
  fs.mkdirSync(scanDir(m.id), { recursive: true })
  fs.writeFileSync(metaPath(m.id), JSON.stringify(m, null, 2))
}
export function listMetas(): ScanMeta[] {
  if (!fs.existsSync(DATA_DIR)) return []
  return fs
    .readdirSync(DATA_DIR)
    .map(readMeta)
    .filter((m): m is ScanMeta => Boolean(m))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export function readLog(id: string): LogEvent[] {
  const mem = logs.get(id)
  if (mem) return mem
  try {
    const arr = fs
      .readFileSync(logPath(id), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as LogEvent)
    return arr
  } catch {
    return []
  }
}

function emit(id: string, ev: LogEvent) {
  const arr = logs.get(id) ?? []
  arr.push(ev)
  logs.set(id, arr)
  fs.appendFileSync(logPath(id), JSON.stringify(ev) + '\n')
  bus.emit(`log:${id}`, ev)
}

function setStatus(m: ScanMeta, status: ScanStatus, patch: Partial<ScanMeta> = {}) {
  Object.assign(m, patch, { status })
  writeMeta(m)
  emit(m.id, { t: Date.now(), kind: 'status', status })
}

const clip = (s: string, n = 400) => (s.length > n ? s.slice(0, n) + '…' : s)

/** 把 claude stream-json 事件壓成前端可讀的 log */
function handleStreamLine(m: ScanMeta, line: string) {
  let ev: any
  try {
    ev = JSON.parse(line)
  } catch {
    emit(m.id, { t: Date.now(), kind: 'sys', text: clip(line) })
    return
  }
  if (ev.type === 'system' && ev.subtype === 'init') {
    emit(m.id, { t: Date.now(), kind: 'sys', text: `session ${ev.session_id ?? ''} · model ${ev.model ?? ''}` })
    return
  }
  if (ev.type === 'assistant') {
    for (const block of ev.message?.content ?? []) {
      if (block.type === 'text' && block.text?.trim()) emit(m.id, { t: Date.now(), kind: 'text', text: block.text })
      else if (block.type === 'tool_use') {
        const input = block.input ?? {}
        const brief =
          input.command ?? input.file_path ?? input.path ?? input.pattern ?? input.description ?? JSON.stringify(input)
        emit(m.id, { t: Date.now(), kind: 'tool', name: block.name, input: clip(String(brief)) })
      }
    }
    return
  }
  if (ev.type === 'result') {
    m.costUsd = ev.total_cost_usd
    m.turns = ev.num_turns
    if (ev.result) emit(m.id, { t: Date.now(), kind: 'text', text: String(ev.result) })
    if (ev.is_error) emit(m.id, { t: Date.now(), kind: 'sys', text: `result error: ${clip(String(ev.result ?? ev.subtype))}` })
  }
}

export function startJob(m: ScanMeta) {
  const skill = SKILLS[m.skill]
  const prompt = skill.prompt(m.projectDir, m.lang)
  setStatus(m, 'running', { startedAt: Date.now() })
  emit(m.id, { t: Date.now(), kind: 'sys', text: `spawn claude · skill=${m.skill} · cwd=${REPO_ROOT}` })

  const args = [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--dangerously-skip-permissions',
    '--add-dir',
    m.projectDir,
  ]
  // 從 Claude Code 內啟動時會帶 CLAUDECODE，巢狀執行需移除
  const env = { ...process.env }
  delete env.CLAUDECODE
  delete env.CLAUDE_CODE_ENTRYPOINT
  const child = spawn('claude', args, {
    cwd: REPO_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  procs.set(m.id, child)
  live.set(m.id, m)

  let buf = ''
  child.stdout.on('data', (d: Buffer) => {
    buf += d.toString()
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const l of lines) if (l.trim()) handleStreamLine(m, l)
  })
  child.stderr.on('data', (d: Buffer) => {
    const s = d.toString().trim()
    if (s) emit(m.id, { t: Date.now(), kind: 'sys', text: clip(`stderr: ${s}`) })
  })
  child.on('error', (err) => {
    setStatus(m, 'failed', { finishedAt: Date.now(), error: err.message })
    procs.delete(m.id)
    live.delete(m.id)
  })
  child.on('close', (code) => {
    if (buf.trim()) handleStreamLine(m, buf)
    procs.delete(m.id)
    live.delete(m.id)
    if (m.status === 'cancelled') return
    const reports = listReports(m)
    if (code === 0 && reports.length) setStatus(m, 'done', { finishedAt: Date.now(), exitCode: code })
    else
      setStatus(m, 'failed', {
        finishedAt: Date.now(),
        exitCode: code,
        error: code === 0 ? '流程結束但未找到任何報告檔' : `claude exit code ${code}`,
      })
  })
}

export function cancelJob(meta: ScanMeta) {
  const p = procs.get(meta.id)
  const m = live.get(meta.id)
  if (!p || !m) return false
  setStatus(m, 'cancelled', { finishedAt: Date.now() })
  p.kill('SIGTERM')
  return true
}

export function isRunning(id: string) {
  return procs.has(id)
}

function walkMd(root: string, base: string, out: Report[]) {
  if (!fs.existsSync(root)) return
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue
    const full = path.join(root, ent.name)
    if (ent.isDirectory()) walkMd(full, base, out)
    else if (/\.md$/i.test(ent.name)) {
      const st = fs.statSync(full)
      out.push({ name: ent.name, rel: path.relative(base, full), size: st.size, mtime: st.mtimeMs })
    }
  }
}

export function listReports(m: ScanMeta): Report[] {
  const out: Report[] = []
  for (const d of SKILLS[m.skill].outDirs) walkMd(path.join(m.projectDir, d), m.projectDir, out)
  return out.sort((a, b) => a.rel.localeCompare(b.rel))
}

export function readReport(m: ScanMeta, rel: string): string | null {
  const full = path.resolve(m.projectDir, rel)
  const allowed = SKILLS[m.skill].outDirs.some((d) => full.startsWith(path.join(m.projectDir, d) + path.sep))
  if (!allowed || !fs.existsSync(full)) return null
  return fs.readFileSync(full, 'utf8')
}

/** server 重啟後把殘留 running 標成 failed */
export function reconcileOnBoot() {
  for (const m of listMetas()) {
    if (m.status === 'running' || m.status === 'queued') {
      m.status = 'failed'
      m.error = 'server 重啟，工作中斷'
      m.finishedAt = Date.now()
      writeMeta(m)
    }
  }
}
