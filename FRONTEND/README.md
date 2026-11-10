# NTNU Scheduler Pro 前端

Vite + React 18 + TypeScript (strict) + Tailwind CSS v3 + Zustand 的單頁應用。規格見上層目錄的 `CLIENT_FEATURES.md` 與 `CLIENT_LAYOUT.md`。

## 快速開始

```bash
# 1. 安裝依賴
npm install

# 2. 啟動開發伺服器（預設啟用內建 mock API，包含登入、註冊、課表儲存）
npm run dev
```

開啟瀏覽器前往 http://localhost:5173 即可使用！

- **零後端依賴**：課程資料直接內建於前端（`src/data/sql/`），瀏覽器以 SQLite WebAssembly（sql.js）執行真實 SQL 查詢與篩選。
- **內建 Mock API**：預設啟用記憶體內 mock 後端，支援帳號註冊、登入與雲端課表儲存，不需要另外架設後端伺服器。

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 啟動開發伺服器（預設含 mock 後端） |
| `npm run dev:mock` | 開發伺服器 + 明確以 mock 模式啟動 |
| `npm run build` | `tsc -b` 型別檢查後建置生產環境包（輸出至 `dist/`） |
| `npm run preview` | 預覽生產建置結果 |
| `npm test` | 執行 vitest 單元測試 |

## 環境變數

見 `.env.example`。`VITE_API_BASE` 為 API 基底網址（預設空字串，同源）。`VITE_MOCK=1` 只在開發伺服器啟用 mock，正式建置不會包含 mock。

## 資料夾

```
mock/                 開發用 mock 後端（Vite 外掛），只處理登入註冊與課表存檔
src/data/             瀏覽器內 SQLite：載入 sql/courses.sql、建立 course_slots 表與 course_view 檢視
src/domain/           純邏輯，不依賴 React：型別、節次表、衝堂、學分、課表方塊合併、復原歷史
src/api/              fetch 封裝與回應解析（外部資料只在這一層驗證）
src/stores/           Zustand：auth、catalog、schedule、syncEngine，另有 ui（暫態介面狀態）
src/hooks/            快捷鍵、主題、拖放 payload
src/features/export/  PDF 與 JSON 備份匯出入
src/components/       依功能分資料夾：navbar、catalog、timetable、inspector、modals、ui
```

## 設計重點

- 課表只存課程 ID（即 `serial_no` 開課序號），課程內容由 `catalogStore.courseById` 快取提供；快取缺漏時以 ID 向 SQLite 補查。
- `src/data/sql/courses.sql` 沒有學期欄位，目前視為 115-1（見 `src/data/semesters.ts`）。
- `time_location` 由 `domain/timeLocation.ts` 解析，展開成 `course_slots(serial_no, day, period, location)`，星期與節次篩選以 SQL `EXISTS` 查詢這張表。
- 課程分類由 `course_view` 推導：普通體育為體育、共同科為共同，其餘依必／選／通。
- 課程分類顏色全部來自 `domain/categories.ts` 的登錄表，元件內沒有顏色判斷分支。
- 同步狀態是單一狀態機：`local | saved | pending | saving | error`。登入後變更經 1.5 秒防抖送出 `PUT /api/schedule`；未登入時存入 localStorage（依學期分開）。載入伺服器資料不會觸發儲存。
- 拖放：目錄到課表為排課，目錄或課表到暫存區為暫存，暫存區到課表為排課，課表或暫存區拖回左側課程庫為移除。
- 快捷鍵：Ctrl+Z 復原，Ctrl+Y 或 Ctrl+Shift+Z 重做，歷史上限 25 步。
