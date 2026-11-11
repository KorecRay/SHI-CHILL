# 後端架構設計 (Cloudflare Workers + D1 + Durable Objects)

## 目標

讓登入的使用者把每學期的排課草稿 (`ScheduleDoc`) 存在雲端，換裝置也能接著排；課程目錄可以查詢。前端的 API 合約 (`FRONTEND/src/api/*.ts`、`CLIENT_FEATURES.md` 第三節) 不變。

## 先檢查前提：這裡有「多人搶同一份資料」嗎？

原本的想法是用 Durable Object 做一個原子隊列，處理多人同時選課，避免塞爆 D1。這個想法成立的前提是：**多個使用者會寫同一份可變資料**。

對照現有的資料形狀，這個前提不成立：

- 寫入的資料只有 `ScheduleDoc`，主鍵是 `(userId, semester)`。A 同學排課永遠不會改到 B 同學的課表。
- 這是排課規劃工具，不是學校的正式選課系統。`limit_count`、`enrolled_count` 是從學校抓下來的快照，本系統不扣名額。
- 所以沒有共享的寫入目標，也就不需要全域隊列。

反過來說，**一個全域的「選課隊列 DO」會變成新的瓶頸**。單一 DO 是單執行緒，所有人的請求都排在同一個實例上，吞吐量的上限比 D1 還低。正確做法是把共享消除掉：每個使用者一個 DO，各寫各的，彼此天然平行。

> 如果之後真的要做「搶名額」(本系統自己管理限修人數)，共享才是真的。那時候也不是一個全域隊列，而是**每門課一個 DO** (`CourseSeatDO`，`idFromName(serial_no)`)，熱門課彼此獨立。這是產品決定，目前不做。

## 總覽

```
Browser (React SPA)
   │  HTTPS, session token (Bearer)
   ▼
Worker (Hono)
   ├─ /api/auth/*      ──► D1 `shichill-users`   (users 表，email UNIQUE)
   ├─ /api/courses/*   ──► D1 `shichill-courses` (唯讀，可開 read replication)
   └─ /api/schedule    ──► UserDO (每位使用者一個，內建 SQLite 存課表)
```

| 儲存 | 放什麼 | 誰寫 | 為什麼放這裡 |
|---|---|---|---|
| D1 `shichill-courses` | 每學期一組 `courses_<學期>`、`course_slots_<學期>` | 只有匯入腳本 | 匯入會 `DROP TABLE`，和使用者資料分開才不會誤刪；唯讀可開讀取副本 |
| D1 `shichill-users` | `users` | 註冊、改主修 | email 唯一性是真正的全域約束，需要單一資料庫保證；註冊頻率很低 |
| UserDO 內建 SQLite | 該使用者所有學期的 `ScheduleDoc` | 只有本人 | 寫入量最大的資料，按使用者天然分片，完全不碰 D1 |

## 兩個 D1，保留

這個切分是對的，理由是兩邊的生命週期不同：

- 課程資料每學期整批重灌 (`courses.sql` 開頭就是 `DROP TABLE IF EXISTS courses`)。放在同一個 DB，一次手滑就連 `users` 一起處理掉。
- 課程 DB 只讀，可以開 D1 read replication，讓查課的讀取分散到各區。

## 課表不寫 D1，寫在 UserDO 自己的 SQLite

`CLIENT_FEATURES.md` 目前的設計是「DO 記憶體暫存，Alarm 5 秒後刷回 D1 `schedules` 表」。建議改掉，原因有兩個：

1. **記憶體不是持久的。** DO 被驅逐或重啟時，那 5 秒內的修改就消失了，但前端已經顯示「已儲存」。
2. **兩份資料要對齊。** DO 一份、D1 一份，就得處理誰是最新版。

改成：DO 使用 SQLite 儲存後端 (`new_sqlite_classes`)，`PUT` 直接寫進 DO 的 `ctx.storage.sql`，回應前就已經持久化。D1 裡**不建** `schedules` 表。

前端已經有 1.5 秒 debounce (`stores/syncEngine.ts`)，每個使用者打進來的頻率本來就低，DO 這端不需要再 debounce 一次。

如果之後需要跨使用者的統計 (例如「這門課有多少人排進課表」)，在 DO 寫入後非同步送一筆事件到 Cloudflare Queue，再由 consumer 批次寫進統計表。統計允許延遲，課表本身不允許遺失，兩者分開。

### UserDO 內部 schema

```sql
CREATE TABLE IF NOT EXISTS schedules (
  semester       TEXT PRIMARY KEY,
  major_dept     TEXT NOT NULL,
  scheduled_ids  TEXT NOT NULL,   -- JSON array of serial_no
  holding_ids    TEXT NOT NULL,   -- JSON array of serial_no
  settings       TEXT NOT NULL,   -- JSON
  version        INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
```

DO 本身就代表某一位使用者，所以表裡不需要 `user_id`。

### 同一使用者多分頁 / 多裝置

這是唯一真正的並發情境：同一個人在手機和電腦同時改。DO 對同一個 id 是單執行緒，請求不會交錯，但仍有「舊分頁蓋掉新資料」的問題。

- `GET` 回傳 `version`。
- `PUT` 帶上 `baseVersion`。DO 比對目前版本，不一致就回 `409` 和最新的文件，前端重新 hydrate。一致就寫入並 `version + 1`。
- `PUT` 是整份文件取代，重送同一份內容結果相同，網路重試是安全的。

這需要前端 `ScheduleDoc` 多一個 `version` 欄位，以及 `syncEngine` 處理 409。這是目前合約唯一需要調整的地方。

## 課程 D1 的 schema 調整

**每個學期一組獨立的表。** 學期 `115-1` 對應 `courses_115_1`、`course_slots_115_1`、`course_view_115_1`。`serial_no` 只在單一學期內唯一，分表後每張表的主鍵仍是 `serial_no`，現有的 `courses.sql` 欄位不用改。重灌某一學期只會 `DROP` 那一學期的表，其他學期不受影響。

SQL 不能把表名當參數綁定，所以表名要由程式組出來。這裡唯一的防線是白名單：

```ts
const SEMESTERS = ['115-1'] as const;            // 與 FRONTEND/src/data/semesters.ts 相同
type Semester = (typeof SEMESTERS)[number];

function parseSemester(v: string | undefined): Semester | null {
  return SEMESTERS.find((s) => s === v) ?? null;  // 不在名單內就回 400
}
const coursesTable = (s: Semester) => `courses_${s.replace('-', '_')}`;
```

只有通過 `parseSemester` 的值才能組表名，使用者輸入不會直接進到 SQL 字串裡。新增學期 = 跑一次匯入腳本 + 在名單加一筆。

`courses.sql` 匯入時要處理兩件事：

1. **表名改寫。** 原始檔裡寫死 `courses`。匯入腳本先用 `node:sqlite` 把原始檔載進記憶體，再依學期產生新的建表與 INSERT，原始檔不用動，也不靠字串取代。
2. **`course_slots` 和 `course_view` 在匯入時建好。** 匯入腳本為每個學期產生 `course_slots_<學期>` 與 `course_view_<學期>`，不在每次查詢時才解析 `time_location`。解析邏輯沿用 `FRONTEND/src/domain/timeLocation.ts`，匯入腳本 import 同一個函式，前後端不會各寫一份。(這兩張表原本是前端在瀏覽器裡算的，那支 `data/courseDb.ts` 已經刪除。)
另外，**`idx_courses_time ON courses(time_location)` 沒用。** 時間篩選走 `course_slots(day, period)`，這個索引可以刪。

課程查詢 SQL 在 `BACKEND/src/routes/courses.ts`，是從前端原本的瀏覽器內查詢搬過來的，兩邊都是 SQLite，語法不用改。前端已經不在瀏覽器裡查課，sql.js 相依也已移除，所有課程查詢都走 `/api/courses`。

課表裡存的 course id 就是 `serial_no`，因為 `ScheduleDoc` 本身已經帶 `semester`，查詢時用 `semester` 決定去哪張表找，不需要把學期編進 id。

## 認證

- 密碼雜湊用 WebCrypto 的 PBKDF2 (Workers 沒有原生 bcrypt)，每個使用者一組隨機 salt，存 `iterations` 以便日後調高。
- 不用 JWT，改用伺服器端 session，才能隨時撤銷登入。登入時產生 32 bytes 的隨機 token 回給前端，`sessions` 表只存它的 SHA-256 雜湊、所屬使用者和過期時間 (1 天)。
- Worker middleware 用 token 的雜湊查 `sessions` 取得 userId，再用 `env.USER_DO.getByName(userId)` 取 DO stub。DO 只信任 Worker 傳進來的 userId，不自己解析 token。
- `POST /api/auth/logout` 刪掉該 session。每次登入時順便清掉同一使用者已過期的 session，所以表不會無限長大。

```sql
-- shichill-users
CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  password_iter  INTEGER NOT NULL,
  name           TEXT NOT NULL,
  major_dept     TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
```

註冊撞到 email 時，靠 `UNIQUE` 約束回 `409`，不要先 `SELECT` 再 `INSERT` (兩個請求會同時通過檢查)。

## 路由

| Method | Path | 處理 |
|---|---|---|
| POST | `/api/auth/register` | D1 users `INSERT`，建立 session，回 token |
| POST | `/api/auth/login` | D1 users 查 email，驗密碼，建立 session，回 token |
| POST | `/api/auth/logout` | D1 sessions 刪除這個 token 的 session |
| GET | `/api/auth/me` | D1 users 查 id |
| GET | `/api/courses` | D1 courses 查詢，分頁 |
| GET | `/api/courses/depts` | D1 courses `DISTINCT department` |
| GET | `/api/courses/by-ids?semester=&ids=` | D1 courses 用 id 批次取課，每 100 個 id 一個查詢 |
| GET | `/api/schedule?semester=` | UserDO `get(semester)` |
| PUT | `/api/schedule` | UserDO `put(doc, baseVersion)` |

Worker 呼叫 DO 用 RPC (`stub.getSchedule(semester)`)，不用自己拼 fetch request。

## 專案結構

後端與前端並列，位於 `SHI-CHILL/BACKEND/`。部署到已建立的 Worker `shi-chill`，網址為 `https://shi-chill.kr0912.workers.dev`。

```
SHI-CHILL/
├── FRONTEND/
└── BACKEND/
    ├── wrangler.jsonc
    ├── migrations/
    │   └── users/0001_init.sql, 0002_sessions.sql
    ├── scripts/
    │   ├── import-courses.ts     // 讀原始 courses.sql，產生 courses_<學期> 與 course_slots_<學期>，寫進 courses D1
    │   └── smoke.ts              // 對執行中的 Worker 跑端到端檢查
    └── src/
        ├── index.ts              // Hono app、CORS、export UserDO
        ├── auth.ts               // PBKDF2、session、middleware
        ├── env.ts                // Worker bindings 型別
        ├── semesters.ts          // 學期白名單與表名
        ├── routes/courses.ts
        ├── routes/schedule.ts
        └── UserDO.ts
```

課程 D1 不走 migrations，因為它的表是每學期由匯入腳本整組重建的。

```jsonc
// wrangler.jsonc (節錄)
{
  "name": "shi-chill",
  "main": "src/index.ts",
  "compatibility_date": "2026-10-01",
  "d1_databases": [
    { "binding": "USERS_DB",   "database_name": "shichill-users",   "database_id": "..." },
    { "binding": "COURSES_DB", "database_name": "shichill-courses", "database_id": "..." }
  ],
  "durable_objects": {
    "bindings": [{ "name": "USER_DO", "class_name": "UserDO" }]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["UserDO"] }]
}
```

## 實作順序

每一步都能單獨驗證：

1. 課程 D1 匯入腳本 + `/api/courses`。驗證：`import-courses 115-1` 後，同一組篩選條件，D1 回傳和原本前端瀏覽器內查詢的筆數一致；不在白名單的學期回 400。
2. users D1 + auth 三支 API。驗證：重複 email 註冊回 409；錯誤密碼回 401。
3. UserDO + `/api/schedule`。驗證：`PUT` 後重啟 `wrangler dev`，`GET` 仍拿得到；舊 `baseVersion` 回 409。
4. 前端 `.env.production` 設 `VITE_API_BASE=https://shi-chill.kr0912.workers.dev`，`syncEngine` 加上 409 處理。前端與 Worker 不同源，Worker 的 CORS 要允許前端部署的網域與 `Authorization` header。

## 本機開發

```bash
cd BACKEND
npm install
npm run db:users:local
npm run import-courses -- 115-1 ../FRONTEND/src/data/sql/courses.sql --local
npm run dev            # http://localhost:8787
npm run smoke          # 另開終端機，對 8787 跑端到端檢查
```

前端用 `npm run dev:api` (在 `FRONTEND/`) 連本機 Worker。這個模式由 Vite 把 `/api` 轉給 `localhost:8787`，同源所以開發時不需要 CORS。`npm run dev:mock` 仍然可以用，mock 也支援 `version` 與 409。


## 部署到 shi-chill.kr0912.workers.dev

```bash
npx wrangler d1 create shichill-users      # 把回傳的 database_id 填進 wrangler.jsonc
npx wrangler d1 create shichill-courses    # 同上
npm run db:users:remote
npm run import-courses -- 115-1 ../FRONTEND/src/data/sql/courses.sql --remote
npm run deploy
API_BASE=https://shi-chill.kr0912.workers.dev npm run smoke
```

`wrangler.jsonc` 的 `ALLOWED_ORIGINS` 目前只有 `http://localhost:5173`。前端部署的網域確定後要加進去 (逗號分隔)，否則瀏覽器會擋下跨域請求。
