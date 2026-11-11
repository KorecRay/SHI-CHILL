# NTNU Scheduler Pro 前端

Vite + React 18 + TypeScript (strict) + Tailwind CSS v3 + Zustand 的單頁應用。規格見上層目錄的 `CLIENT_FEATURES.md` 與 `CLIENT_LAYOUT.md`。

## 快速開始

```bash
# 1. 安裝依賴
npm install

# 2. 先在 BACKEND/ 啟動後端（http://127.0.0.1:8787），再啟動前端
npm run dev

# 不開後端時改用內建 mock API
npm run dev:mock
```

開啟瀏覽器前往 http://localhost:5173 即可使用！

- **接後端（預設）**：`npm run dev` 讀 `.env.development`，前端直接呼叫 `http://127.0.0.1:8787`，請求會經過後端 CORS 檢查，行為與正式部署相同。後端 CORS 只允許 `http://localhost:5173`，所以開發伺服器固定在 5173，被佔用時直接報錯。Cloudflare 部署後，把 `.env.development`（開發）與 `.env.production`（建置）的 `VITE_API_BASE` 換成正式網址即可。
- **Mock 模式**：`npm run dev:mock`。`mock/` 在 Vite 開發伺服器內實作整套 API。課程路由用 Node 內建 SQLite 執行 `src/data/sql/courses.sql`，行為與 `BACKEND/src/routes/courses.ts` 相同；帳號與課表存在記憶體，重啟即清空。
- **同源代理**：`npm run dev:api` 由 Vite 把 `/api` 轉給 `http://127.0.0.1:8787`，不經過 CORS，適合排除 CORS 問題時對照。API 規格見上層的 `API.md`。

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 啟動開發伺服器，直接呼叫本機後端 `http://127.0.0.1:8787`（`.env.development`） |
| `npm run dev:mock` | 開發伺服器 + 明確以 mock 模式啟動 |
| `npm run dev:api` | 開發伺服器，`/api` 經 Vite 代理轉給本機後端（`.env.api`） |
| `npm run build` | `tsc -b` 型別檢查後建置生產環境包（輸出至 `dist/`） |
| `npm run preview` | 預覽生產建置結果 |
| `npm test` | 執行 vitest 單元測試 |

## 環境變數

`VITE_API_BASE` 為 API 基底網址（空字串代表同源）。`VITE_MOCK=0` 關閉 mock，其他值或未設定都會在開發伺服器啟用 mock，正式建置不會包含 mock。`VITE_API_PROXY` 讓開發伺服器把 `/api` 轉給指定網址。正式建置使用 `.env.production`。

## 資料夾

```
mock/                 開發用 mock 後端（Vite 外掛）：plugin.ts 處理登入與課表，courses.ts 處理課程查詢
src/data/             學期白名單 semesters.ts；sql/courses.sql 是 mock 與 BACKEND/scripts/smoke.ts 共用的課程資料
src/domain/           純邏輯，不依賴 React：型別、節次表、衝堂、學分、課表方塊合併、復原歷史
src/api/              fetch 封裝與回應解析（外部資料只在這一層驗證）
src/stores/           Zustand：auth、catalog、schedule、syncEngine，另有 ui（暫態介面狀態）
src/hooks/            快捷鍵、主題、拖放 payload
src/features/export/  PDF 與 JSON 備份匯出入
src/components/       依功能分資料夾：navbar、catalog、timetable、inspector、modals、ui
```

## 設計重點

- 課表只存課程 ID（即 `serial_no` 開課序號），課程內容由 `catalogStore.courseById` 快取提供；快取缺漏時以 `GET /api/courses/by-ids` 補查。
- `src/data/sql/courses.sql` 沒有學期欄位，目前視為 115-1（見 `src/data/semesters.ts`）。
- `domain/timeLocation.ts` 解析 `time_location`。後端（`BACKEND/src/routes/courses.ts` 與匯入腳本）直接 import 這支檔案，搬移或改名前要一起改後端。
- 課程分類顏色全部來自 `domain/categories.ts` 的登錄表，元件內沒有顏色判斷分支。
- 同步狀態是單一狀態機：`local | saved | pending | saving | error`。登入後變更經 1.5 秒防抖送出 `PUT /api/schedule`，帶上一次回傳的 `version` 當 `baseVersion`；收到 409 時以伺服器版本為準；未登入時存入 localStorage（依學期分開）。載入伺服器資料不會觸發儲存。
- 拖放：目錄到課表為排課，目錄或課表到暫存區為暫存，暫存區到課表為排課，課表或暫存區拖回左側課程庫為移除。
- 快捷鍵：Ctrl+Z 復原，Ctrl+Y 或 Ctrl+Shift+Z 重做，歷史上限 25 步。
