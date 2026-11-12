# 測試引導

這份文件說明如何在本機測試 SHI-CHILL，以及部署之後怎麼確認正式環境。所有指令都在 `BACKEND/` 或 `FRONTEND/` 目錄下執行，每段開頭會寫明是哪一個。

| 要測什麼 | 怎麼測 | 需要後端嗎 |
|---|---|---|
| 整個網站 (前端 + API) | `npx wrangler dev`，開 http://localhost:8787 | 要 |
| 前端純邏輯 | `FRONTEND/` 跑 `npm test` | 不用 |
| 型別 | `BACKEND/` 跑 `npm run typecheck`；`FRONTEND/` 跑 `npm run build` | 不用 |
| 後端 API 規則 | `BACKEND/` 跑 `npm run smoke` | 要 |
| 改前端時即時預覽 | `FRONTEND/` 跑 `npm run dev:api` 或 `npm run dev:mock` | 看模式 |
| 正式環境 | `API_BASE=https://shi-chill.kr0912.workers.dev npm run smoke` | 正式 Worker |

## 一、本機測試整個網站

這是最常用的方式。Worker 本身就會送出前端頁面 (`wrangler.jsonc` 的 `assets` 指向 `../FRONTEND/dist`)，`/api/*` 則交給後端處理。所以只要開一個 server，前端和 API 都在同一個網址，跟正式環境一樣是同源的。

### 第一次使用 (只需要做一次)

```bash
cd FRONTEND
npm install
npm run build          # 產生 FRONTEND/dist，Worker 會送出這個資料夾
```

```bash
cd BACKEND
npm install
npm run db:users:local                                                       # 建立本機使用者資料表
npm run import-courses -- 115-1 ../FRONTEND/src/data/sql/courses.sql --local # 匯入 115-1 課程
```

本機資料庫存在 `BACKEND/.wrangler/state/`，重開 server 之後還在，所以這兩行不用每次跑。

### 每次測試

```bash
cd BACKEND
npx wrangler dev
```

看到 `Ready on http://localhost:8787` 之後，用瀏覽器打開 **http://localhost:8787** 就可以直接操作：查課、註冊、登入、排課、存檔都會打到本機後端。

要結束時，在終端機按 `x` 或 `Ctrl+C`。

### 改了前端之後

`npx wrangler dev` 送出的是已經建置好的 `FRONTEND/dist`，不會自動重新建置。改了前端程式碼之後，選一種做法：

- 在 `BACKEND/` 改用 `npm run dev`。它會先建置前端，再啟動 `wrangler dev`。
- 或者先在 `FRONTEND/` 跑 `npm run build`，再重新整理瀏覽器。

後端程式碼 (`BACKEND/src/`) 改了會自動重新載入，不用重開。

### 快速確認 server 正常

```bash
curl "http://localhost:8787/api/courses?semester=115-1&pageSize=1"   # 回傳一筆課程 JSON
curl -i "http://localhost:8787/api/courses?semester=999-9"           # 不在白名單的學期，回 400
```

如果第一行回傳空的 `items`，代表課程還沒匯入，回去跑「第一次使用」的 `import-courses`。

## 二、前端單元測試

```bash
cd FRONTEND
npm test
```

用 vitest 測 `src/domain/` 的純邏輯，包括衝堂判斷、學分計算、課表格子排版、復原紀錄、`time_location` 與節次解析。不需要開後端。

## 三、型別檢查

```bash
cd BACKEND
npm run typecheck      # 檢查 src/ 和 scripts/
```

```bash
cd FRONTEND
npm run build          # 先跑 tsc -b，型別有錯就不會建置
```

`BACKEND/` 的匯入腳本和 smoke 測試直接 import `FRONTEND/src/domain/timeLocation.ts`。所以改了這支檔案，兩邊都要檢查。

## 四、後端端到端檢查 (smoke)

先照第一節開好 `npx wrangler dev`，再開另一個終端機：

```bash
cd BACKEND
npm run smoke
```

它會對 `http://localhost:8787` 註冊一個新的測試帳號 (`smoke_<時間戳>@ntnu.edu.tw`)，然後逐項檢查：

- 認證。重複 email 回 409，密碼太短回 400，密碼錯誤回 401，登出只撤銷那一個 session。
- 課程查詢。系所、關鍵字、星期節次篩選的筆數，和直接用 SQLite 查 `courses.sql` 的結果一致。
- 課表。存檔、讀回，以及舊版本存檔回 409 並附上最新內容。
- 安全性。其他網域拿不到 CORS 授權，跨站表單 POST 回 403，API 回應帶 `no-store` 和 `nosniff`。

全部通過會印出 `smoke OK`。任何一項失敗都會停下來，並印出失敗的那一條檢查。

### 檢查資料在重啟後還在

1. 跑完一次 `npm run smoke`，它會把測試帳號存到 `BACKEND/.generated/smoke-user.json`。
2. 在 `wrangler dev` 的終端機按 `Ctrl+C`，再重新 `npx wrangler dev`。
3. 執行：

```bash
npm run smoke -- --check-persisted
```

印出 `persisted schedule OK` 代表帳號和課表都有寫進本機資料庫，不是只存在記憶體裡。

### 注意：登入有頻率限制

`/api/auth/*` 每個 IP 每 60 秒最多 10 次 (`wrangler.jsonc` 的 `AUTH_RATE_LIMITER`)。一次 smoke 就會打好幾次登入和註冊，短時間內連續跑可能會收到 429。等一分鐘再跑就好。

## 五、改前端時即時預覽

需要邊改邊看 (熱更新) 時，用 Vite 開發伺服器，網址是 http://localhost:5173。

```bash
cd FRONTEND
npm run dev:api        # /api 轉給本機 wrangler dev (要先開第一節的 server)
```

```bash
cd FRONTEND
npm run dev:mock       # 不用後端，API 由 FRONTEND/mock/ 模擬
```

Mock 的帳號和課表只存在記憶體，重啟就清空。它的驗證也比真的後端寬鬆，例如註冊不檢查密碼長度、課表不檢查學期。要測驗證規則，請用 `dev:api` 或第一節的方式。

## 六、部署後確認正式環境

```bash
cd BACKEND
npm run deploy                                                # 先建置前端，再部署 Worker
API_BASE=https://shi-chill.kr0912.workers.dev npm run smoke
```

正式環境的 smoke 會在正式資料庫裡留下一個 `smoke_<時間戳>@ntnu.edu.tw` 測試帳號。PowerShell 不支援 `API_BASE=... 指令` 的寫法，請改成：

```powershell
$env:API_BASE = "https://shi-chill.kr0912.workers.dev"; npm run smoke
```

## 常見問題

- **`Address already in use` 或 8787 被佔用。** 已經有另一個 `wrangler dev` 在跑。直接用那一個，或者先把它關掉。
- **`wrangler dev` 說找不到 assets 目錄，或打開 8787 沒有畫面。** `FRONTEND/dist` 還沒建置，先在 `FRONTEND/` 跑 `npm run build`。
- **查課沒有結果。** 本機課程資料庫是空的，重跑 `import-courses`。
- **註冊時出現「找不到資料表」之類的錯誤。** 本機使用者資料表還沒建立，跑 `npm run db:users:local`。
- **想從乾淨的資料庫重來。** 關掉 `wrangler dev`，刪除 `BACKEND/.wrangler/state/`，再重做「第一次使用」的兩個資料庫指令。這會清掉所有本機帳號和課表。
