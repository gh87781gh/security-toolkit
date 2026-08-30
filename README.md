# Security Toolkit — 本機資安弱掃 App

Vite ＋ React ＋ TSX ＋ SCSS 前端，Node（Express）後端；後端以 `claude -p` 呼叫 `.claude/skills/` 內的兩個 skill 對指定資料夾做威脅建模，結果以報告頁呈現。版型沿用 `vops-v2/apps/specs`。

## 架構

```
apps/web   Vite React 前端（port 7061，/api 反向代理到 7062）
apps/api   Express（port 7062）：上傳、spawn claude、SSE 進度、報告讀取
data/scans/<id>/         每次掃描：meta.json、log.jsonl、project/（上傳副本）
.claude/skills/          threat-modeling、security-threat-model（claude 以 repo root 為 cwd 載入）
```

流程：選資料夾 → `POST /api/scans`（multipart）→ 存到 `data/scans/<id>/project/` → `claude -p "<skill prompt>" --output-format stream-json --dangerously-skip-permissions --add-dir <projectDir>` → stdout 逐行解析成 log 事件（SSE 推送）→ 結束後掃 `Risk_Assessment_Report/`／`threat-model/` 下的 `.md` 當報告。

## 啟動

```bash
pnpm install
pnpm dev          # 同時起 web + api（predev 會先殺舊 port）
open http://localhost:7061
```

前置：`claude` CLI 已登入；`python3` 可 `import yaml`（threat-modeling skill 的 `phase_data.py` 需要；缺則 `python3 -m pip install --user pyyaml`）。

## 兩種來源

| 模式 | 行為 | 適用 |
|---|---|---|
| 上傳資料夾 | 瀏覽器 `webkitdirectory` 選取／拖曳；`node_modules`、`.git`、`dist` 等自動排除；單檔上限 8 MB；複製到 `data/scans/<id>/project/` | 一般 |
| 本機路徑 | 直接掃該目錄，不複製；報告寫入該目錄 | 大型 repo |

## Skill 對應

| skill | 輸出目錄（相對專案） | 說明 |
|---|---|---|
| `threat-modeling` | `Risk_Assessment_Report/` | STRIDE 8 階段，11 份 md；耗時長（30 分鐘以上）、費用高 |
| `security-threat-model` | `threat-model/<repo>-threat-model.md` | 精簡 AppSec 威脅模型，數分鐘 |

prompt 定義在 `apps/api/src/skills.ts`；兩者皆注入「headless、不得暫停問使用者」指令。

## API

- `GET /api/skills`
- `GET /api/scans` ／ `GET /api/scans/:id` ／ `DELETE /api/scans/:id`
- `POST /api/scans`（multipart：`files[]`、`paths` JSON、`skill`、`lang`、`name`）
- `POST /api/scans/local`（JSON：`localPath`、`skill`、`lang`）
- `GET /api/scans/:id/events`（SSE，含歷史 replay）／ `GET /api/scans/:id/log`
- `GET /api/scans/:id/reports/<rel>`（僅允許 skill 輸出目錄內的 `.md`）
- `POST /api/scans/:id/cancel`

## 已知限制

- `claude -p` 使用 `--dangerously-skip-permissions`，skill 會在目標目錄寫檔；只掃你信任的資料夾。
- 後端與 claude 為父子程序：`pnpm dev` 的 `tsx watch` 重啟（改到 `apps/api/src`）會中斷進行中的掃描，狀態標為失敗。
- server 重啟後殘留 `running` 一律標 `failed`。
- 僅綁 `127.0.0.1`，無認證；勿對外開放。
