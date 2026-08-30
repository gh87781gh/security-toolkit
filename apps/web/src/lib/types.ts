export type SkillId = 'threat-modeling' | 'security-threat-model'
export type ScanStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'

export type LogEvent =
  | { t: number; kind: 'text'; text: string }
  | { t: number; kind: 'tool'; name: string; input: string }
  | { t: number; kind: 'sys'; text: string }
  | { t: number; kind: 'status'; status: ScanStatus }

export type Report = { name: string; rel: string; size: number; mtime: number }

export type ScanMeta = {
  id: string
  name: string
  skill: SkillId
  lang: string
  source: 'upload' | 'local'
  projectDir: string
  fileCount: number
  status: ScanStatus
  createdAt: number
  startedAt?: number
  finishedAt?: number
  exitCode?: number | null
  error?: string
  costUsd?: number
  turns?: number
}
export type ScanListItem = ScanMeta & { reportCount: number }
export type ScanDetail = ScanMeta & { reports: Report[] }
export type SkillInfo = { id: SkillId; title: string; summary: string }
