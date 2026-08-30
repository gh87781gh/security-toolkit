import express from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DATA_DIR } from './paths'
import { SKILLS } from './skills'
import {
  bus,
  cancelJob,
  listMetas,
  listReports,
  readLog,
  readMeta,
  readReport,
  reconcileOnBoot,
  startJob,
  writeMeta,
} from './jobs'
import type { ScanMeta, SkillId } from './types'

const PORT = 7062
const app = express()
app.use(express.json())

const IGNORED = /(^|\/)(node_modules|\.git|dist|build|\.next|\.turbo|coverage|\.cache|__pycache__|\.venv|venv)(\/|$)/

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 20000 },
})

const isSkill = (s: unknown): s is SkillId => typeof s === 'string' && s in SKILLS
const sanitizeRel = (p: string) => {
  const norm = path.posix.normalize(p.replace(/\\/g, '/')).replace(/^(\.\.\/)+/, '')
  if (norm.startsWith('/') || norm.includes('..')) return null
  return norm
}

app.get('/api/skills', (_req, res) => {
  res.json(Object.values(SKILLS).map(({ id, title, summary }) => ({ id, title, summary })))
})

app.get('/api/scans', (_req, res) => {
  res.json(listMetas().map((m) => ({ ...m, reportCount: listReports(m).length })))
})

/** 上傳資料夾建立掃描 */
app.post('/api/scans', upload.array('files'), (req, res) => {
  const { skill, lang = 'zh', name } = req.body as Record<string, string>
  if (!isSkill(skill)) return res.status(400).json({ error: 'unknown skill' })
  const files = (req.files as Express.Multer.File[] | undefined) ?? []
  const rels: string[] = (() => {
    try {
      return JSON.parse(req.body.paths ?? '[]')
    } catch {
      return []
    }
  })()
  if (!files.length || rels.length !== files.length) return res.status(400).json({ error: 'no files / paths mismatch' })

  const id = randomUUID().slice(0, 8)
  const projectDir = path.join(DATA_DIR, id, 'project')
  let count = 0
  files.forEach((f, i) => {
    const rel = sanitizeRel(rels[i] ?? '')
    if (!rel || IGNORED.test(rel)) return
    const dest = path.join(projectDir, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, f.buffer)
    count++
  })
  if (!count) return res.status(400).json({ error: '過濾後無檔案（node_modules／.git 等已排除）' })

  const top = rels[0]?.split('/')[0] || 'project'
  const meta: ScanMeta = {
    id,
    name: (name || top).trim(),
    skill,
    lang,
    source: 'upload',
    projectDir,
    fileCount: count,
    status: 'queued',
    createdAt: Date.now(),
  }
  writeMeta(meta)
  startJob(meta)
  res.status(201).json(meta)
})

/** 直接指定本機路徑（不複製） */
app.post('/api/scans/local', (req, res) => {
  const { skill, lang = 'zh', localPath } = req.body as Record<string, string>
  if (!isSkill(skill)) return res.status(400).json({ error: 'unknown skill' })
  const dir = path.resolve(String(localPath ?? ''))
  if (!localPath || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
    return res.status(400).json({ error: '路徑不存在或不是資料夾' })
  let count = 0
  const walk = (d: string, depth: number) => {
    if (depth > 12) return
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const rel = path.relative(dir, path.join(d, e.name))
      if (IGNORED.test(rel)) continue
      if (e.isDirectory()) walk(path.join(d, e.name), depth + 1)
      else count++
    }
  }
  walk(dir, 0)
  const id = randomUUID().slice(0, 8)
  const meta: ScanMeta = {
    id,
    name: path.basename(dir),
    skill,
    lang,
    source: 'local',
    projectDir: dir,
    fileCount: count,
    status: 'queued',
    createdAt: Date.now(),
  }
  writeMeta(meta)
  startJob(meta)
  res.status(201).json(meta)
})

app.get('/api/scans/:id', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).json({ error: 'not found' })
  res.json({ ...m, reports: listReports(m) })
})

app.get('/api/scans/:id/log', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).json({ error: 'not found' })
  res.json(readLog(m.id))
})

app.get('/api/scans/:id/events', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).end()
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  const send = (ev: unknown) => res.write(`data: ${JSON.stringify(ev)}\n\n`)
  const since = Number(req.query.since ?? 0)
  for (const ev of readLog(m.id)) if (ev.t > since) send(ev)
  const onLog = (ev: unknown) => send(ev)
  bus.on(`log:${m.id}`, onLog)
  const ping = setInterval(() => res.write(': ping\n\n'), 15000)
  req.on('close', () => {
    clearInterval(ping)
    bus.off(`log:${m.id}`, onLog)
  })
})

app.get('/api/scans/:id/reports/*rel', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).json({ error: 'not found' })
  const relParam = req.params.rel
  const rel = Array.isArray(relParam) ? relParam.join('/') : String(relParam)
  const body = readReport(m, rel)
  if (body === null) return res.status(404).json({ error: 'report not found' })
  res.type('text/markdown').send(body)
})

app.post('/api/scans/:id/cancel', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).json({ error: 'not found' })
  res.json({ ok: cancelJob(m) })
})

app.delete('/api/scans/:id', (req, res) => {
  const m = readMeta(String(req.params.id))
  if (!m) return res.status(404).json({ error: 'not found' })
  if (m.status === 'running') return res.status(409).json({ error: 'running；先取消' })
  fs.rmSync(path.join(DATA_DIR, m.id), { recursive: true, force: true })
  res.json({ ok: true })
})

fs.mkdirSync(DATA_DIR, { recursive: true })
reconcileOnBoot()
app.listen(PORT, '127.0.0.1', () => console.log(`api http://127.0.0.1:${PORT}`))
