import type { SkillId } from './types'

export type SkillDef = {
  id: SkillId
  title: string
  summary: string
  /** 報告輸出目錄（相對 projectDir） */
  outDirs: string[]
  prompt: (projectDir: string, lang: string) => string
}

const NON_INTERACTIVE = [
  'This is a fully non-interactive headless run: there is NO user available to answer questions.',
  'Never pause, never ask for confirmation, never wait for input. Where the skill says to ask the user,',
  'instead state your assumptions explicitly in the report and proceed to completion.',
].join(' ')

export const SKILLS: Record<SkillId, SkillDef> = {
  'threat-modeling': {
    id: 'threat-modeling',
    title: 'Threat Modeling（STRIDE 8 階段）',
    summary: '完整 STRIDE 流程：專案理解 → DFD → 信任邊界 → 設計審查 → 威脅 → 驗證 → 緩解 → 報告；產出 11 份 Markdown。',
    outDirs: ['Risk_Assessment_Report'],
    prompt: (dir, lang) =>
      [
        `Invoke the "threat-modeling" skill and run the full 8-phase STRIDE assessment on the project located at: ${dir}`,
        `Treat ${dir} as PROJECT_ROOT. Flags: --lang=${lang}.`,
        `All outputs (including .phase_working/ and Risk_Assessment_Report/) MUST be written under ${dir}, never elsewhere.`,
        `Python is available as \`python3\`; if a script fails because a module is missing, report it in the log and continue with the best possible manual validation.`,
        NON_INTERACTIVE,
        'When finished, print a one-paragraph summary of the highest risks found.',
      ].join('\n'),
  },
  'security-threat-model': {
    id: 'security-threat-model',
    title: 'Security Threat Model（AppSec 精簡版）',
    summary: '以 repo 證據列舉信任邊界、資產、攻擊者能力、濫用路徑與緩解；產出單份精簡威脅模型。',
    outDirs: ['threat-model'],
    prompt: (dir, lang) =>
      [
        `Invoke the "security-threat-model" skill to threat model the repository at: ${dir}`,
        `Write the final Markdown to ${dir}/threat-model/<repo-name>-threat-model.md (create the directory).`,
        `Write the report in language "${lang}" (zh = 繁體中文).`,
        `Skip workflow step 6 (user validation): ${NON_INTERACTIVE}`,
        'Ground every claim in file paths from the repository.',
      ].join('\n'),
  },
}
