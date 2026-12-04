# SHI-CHILL (NTNU Scheduler Pro)

國立臺灣師範大學（NTNU）排課規劃與模擬選課系統，提供視覺化課表編排、學分地圖追蹤、通勤與壓力指標分析，以及多階段模擬選課與抽籤結算。

- **線上部署**：https://shi-chill.kr0912.workers.dev
- **管理後台**：`/admin`

---

## 主要功能

- **排課規劃**：15 節 × 6 天課表網格、拖放排課與暫存區（行動版可收合）、衝堂提示、25 步 Undo/Redo、PDF / JSON 匯出、課表手動雲端同步（含版本衝突偵測與 10 秒儲存冷卻）。
- **課程檢索與分析**：系所 / 關鍵字 / 星期 / 節次 / 分類篩選、校區館別與樓層解析（GIS）、跨堂移動通勤距離指數（Commute Index）、課業壓力分數（Stress Score）與課程評價。
- **學分追蹤**：依註冊系所鎖定主修，即時統計必修、選修、通識、共同、體育與外系學分，並支援課程地圖（Curriculum Map）檢視。
- **模擬選課與抽籤**：支援多階段選課狀態切換、志願序與即時名額查詢、抽籤結算及未選中/退選處理。
- **管理後台（`/admin`）**：選課階段控制、抽籤執行、模擬帳號產生與批次測試資料匯入。

---

## 技術架構

```
Browser (React 18 + Vite + Tailwind CSS + Zustand)
   │  HTTPS + Bearer Token / CSRF & Security Headers
   ▼
Cloudflare Worker (Hono)
   ├── /api/auth/*        ──► D1 `shichill-users` (帳號、學號、主修、Rate Limiter)
   ├── /api/courses/*     ──► D1 `shichill-courses` (課程與時段資料)
   ├── /api/curriculum/*  ──► D1 `shichill-courses` (課程地圖)
   ├── /api/credits/*     ──► D1 `shichill-users` / `shichill-courses`
   ├── /api/schedule/*    ──► Durable Object `UserDO` (每位使用者獨立 SQLite)
   ├── /api/enroll*       ──► Durable Object `EnrollmentDO` (選課狀態與名額結算)
   ├── /api/admin/*       ──► Admin API (`ADMIN_TOKEN` 驗證)
   └── /*, /admin         ──► Static Assets (`FRONTEND/dist`)
```

---

## 目錄結構

```text
SHI-CHILL/
├── FRONTEND/                 # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── admin/            # 管理後台頁面
│   │   ├── api/              # API 客戶端
│   │   ├── components/       # UI 元件（catalog, timetable, inspector, enroll, credits, modals, navbar）
│   │   ├── data/             # SQL 資料、校區座標與靜態設定
│   │   ├── domain/           # 排課、衝堂、學分、通勤、壓力分數等核心邏輯
│   │   ├── hooks/            # 自訂 React Hooks
│   │   └── stores/           # Zustand stores 與 syncEngine
│   └── tests/                # Vitest 單元測試
├── BACKEND/                  # Cloudflare Workers (Hono + D1 + Durable Objects)
│   ├── migrations/users/     # D1 users schema migrations
│   ├── scripts/              # 資料匯入、模擬帳號、壓測與 smoke scripts
│   ├── src/
│   │   ├── routes/           # auth, courses, schedule, curriculum, credits, enroll, admin
│   │   ├── UserDO.ts         # 使用者課表 Durable Object
│   │   └── EnrollmentDO.ts   # 選課與抽籤 Durable Object
│   └── wrangler.jsonc        # Worker、D1、DO 與 Rate Limit 設定
├── API.md                    # API 規格說明
├── BACKEND_ARCHITECTURE.md   # 後端架構設計文件
├── CLIENT_FEATURES.md        # 前端功能規格書
├── CLIENT_LAYOUT.md          # 前端版面與設計規範
└── TEST_GUIDE.md             # 測試指南
```

---

## 本機開發

### 環境需求

- Node.js（支援 `tsx` 與 `vite`）
- Cloudflare Wrangler CLI（包含在 `BACKEND/devDependencies`）

### 1. 安裝相依套件

```bash
npm --prefix FRONTEND install
npm --prefix BACKEND install
```

### 2. 前端獨立開發（Mock / API 模式）

```bash
# Mock 資料模式（不需啟動後端）
npm --prefix FRONTEND run dev:mock

# 連接後端 API 模式
npm --prefix FRONTEND run dev:api
```

### 3. 後端與全端本機開發（Wrangler）

1. 設定環境變數：複製 `BACKEND/.dev.vars.example` 為 `BACKEND/.dev.vars` 並填入 `ADMIN_TOKEN`。
2. 套用本機 D1 migration 與匯入資料：

```bash
npm --prefix BACKEND run db:users:local
npm --prefix BACKEND run import-courses
npm --prefix BACKEND run import-curriculum
```

3. Build 前端並啟動 Wrangler 本機伺服器：

```bash
npm --prefix BACKEND run dev
```

---

## 測試與部署

### 測試與型別檢查

```bash
# 前端單元測試
npm --prefix FRONTEND test

# 後端型別檢查與測試
npm --prefix BACKEND run typecheck
npm --prefix BACKEND test

# Smoke test
npm --prefix BACKEND run smoke
```

### 部署至 Cloudflare Workers

正式環境需設定 Worker secret：

```bash
npx --prefix BACKEND wrangler secret put ADMIN_TOKEN
```

Build 前端並部署 Worker（包含靜態資源）：

```bash
npm --prefix BACKEND run deploy
```

---

## 相關文件

- [API.md](./API.md) — 後端 API 端點與資料格式
- [BACKEND_ARCHITECTURE.md](./BACKEND_ARCHITECTURE.md) — Cloudflare Workers / D1 / DO 架構設計
- [CLIENT_FEATURES.md](./CLIENT_FEATURES.md) — 前端元件與狀態設計
- [CLIENT_LAYOUT.md](./CLIENT_LAYOUT.md) — 版面與視覺規範
- [TEST_GUIDE.md](./TEST_GUIDE.md) — 測試說明
