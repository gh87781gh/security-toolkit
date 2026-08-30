import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Repo root = 兩層上（apps/api/src → repo）。skills 從此 cwd 載入。 */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const DATA_DIR = path.join(REPO_ROOT, 'data', 'scans')
export const SKILLS_DIR = path.join(REPO_ROOT, '.claude', 'skills')
