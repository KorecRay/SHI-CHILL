# NTNU Scheduler Pro 重構架構與分工規格書

> **注意**：已完全移除 Matter.js 物理爆炸彩蛋與其相依。架構純化為現代前後端分離結構。

---

## 一、職責分工總覽 (Architecture Division)

```
┌────────────────────────────────────────────────────────┐
│                   前端 (Frontend SPA)                   │
│   React / Vue 3 + Tailwind CSS + State Stores (Pinia/Zustand)│
│   - 課表網格 15x6 渲染與跨節合併                          │
│   - HTML5 拖放排課與衝堂偵測演算法                       │
│   - 暫存抽屜 (Holding Area)                              │
│   - 本地 Undo/Redo (25 步快照)                            │
│   - 即時學分分類引擎 (依主修判定)                          │
│   - PDF 匯出 (html2canvas + jsPDF) & 專案備份            │
│   - 自動同動引擎 (Debounced API Sync)                     │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS (REST API + JWT Bearer)
                            ▼
┌────────────────────────────────────────────────────────┐
│               API 層 (Cloudflare Workers)               │
│   Hono Framework + JWT Auth Middleware                 │
│   - POST /api/auth/register, login, me                 │
│   - GET  /api/courses (D1 查課檢索)                     │
│   - GET  /api/courses/depts (系所選單)                 │
│   - GET  /api/schedule (轉發至對應用戶的 DO)             │
│   - PUT  /api/schedule (轉發至對應用戶的 DO)             │
└───────────────┬────────────────────────┬───────────────┘
                │                        │
                ▼                        ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│       Cloudflare D1 (SQL)     │  │   Durable Objects (DO)       │
│ - users (帳號密碼/主修)       │  │ UserScheduleDO (單用戶實體)   │
│ - courses (全校開課快照資料)  │  │ - 記憶體暫存最新排課草稿     │
│ - schedules (歸檔排課持久化)  │  │ - 吸收高頻儲存請求           │
│                              │  │ - Alarm 5s 防抖非同步刷回 D1  │
└──────────────────────────────┘  └──────────────────────────────┘
```

---

## 二、前端工程 (Frontend)

### 1. 元件架構 (Component Tree)
```
App
├── Navbar
│   ├── SemesterSelector (學期切換)
│   ├── MajorDeptSelector (主修系所切換，連動學分計算)
│   ├── SyncIndicator (同步狀態：已儲存 / 儲存中...)
│   ├── UndoRedoButtons (Ctrl+Z / Ctrl+Y)
│   ├── ThemeToggle (明暗模式)
│   └── UserProfileButton (登入/註冊/個人帳號)
├── MainLayout (三欄式或響應式抽屜)
│   ├── Sidebar (CourseCatalog)
│   │   ├── SearchFilterBar (關鍵字、系所、星期、節次、向度)
│   │   └── VirtualCourseList (虛擬列表，展示 CourseCard)
│   │       └── CourseCard (支援 DragStart、已排課/已暫存狀態)
│   ├── TimetableArea
│   │   ├── TimetableToolbar (縮放重設、檢視/編輯模式切換、節次時間顯示開關)
│   │   ├── TimetableGrid (15 節 x 6 天網格，Drop Targets)
│   │   │   └── ScheduleBlock (跨節次合併渲染、顏色樣式、點擊詳情)
│   │   └── HoldingAreaDrawer (暫存抽屜，支援拖入/拖出/一鍵清空)
│   └── StatsDashboard
│       ├── TotalCreditsCard (即時累積學分)
│       └── CategoryBreakdown (主修必修/選修、通識、共同、體育、外系)
└── Modals
    ├── CourseDetailModal (完整原始欄位、快捷排課/暫存/刪除按鈕)
    ├── ConflictModal (衝堂警告，顯示衝突課程，提供「覆蓋」與「取消」)
    ├── AuthModal (登入 / 註冊切換視窗)
    └── ExportModal (PDF 預覽匯出、JSON 備份)
```

### 2. 狀態管理 (Store Design)
- **`AuthStore`**：管理 `token`、`user`（ID、Email、姓名、主修系所）。未登入時降級使用本地訪客模式。
- **`CatalogStore`**：
  - 搜尋過濾條件 `{ q, dept, day, period, type, semester }`。
  - 快取已從 API 載入的課程分頁資料。
- **`ScheduleStore`**：
  - 核心狀態：`scheduledIds: string[]`、`holdingIds: string[]`。
  - **衝堂判定演算法 (純函式)**：
    ```typescript
    function checkConflict(newCourse: Course, scheduledCourses: Course[]): Course | null {
      for (const slot of newCourse.timeSlots) {
        const conflict = scheduledCourses.find(sc =>
          sc.timeSlots.some(s => s.day === slot.day && s.period === slot.period)
        );
        if (conflict) return conflict;
      }
      return null;
    }
    ```
  - **學分統計演算法 (純函式)**：依使用者選定的 `majorDept` 遍歷 `scheduledCourses` 動態劃分必/選/通識/體育/外系學分。
  - **本地 Undo/Redo**：內部維護 `history: string[][]` (排課 ID 清單快照，上限 25 步)。
- **`SyncEngine`**：
  - 監聽 `ScheduleStore` 的變更。
  - 設定 1.5 秒 Debounce，自動打 `PUT /api/schedule`。

---

## 三、API 介面規格 (API Contract)

所有受保護路由 Header 需帶：`Authorization: Bearer <JWT_TOKEN>`

### 1. 認證模組 (Auth)
- **`POST /api/auth/register`**
  - Request:
    ```json
    { "email": "student@ntnu.edu.tw", "password": "...", "name": "王小明", "majorDept": "資訊工程學系" }
    ```
  - Response (201):
    ```json
    { "token": "jwt_token", "user": { "id": "u_123", "email": "...", "name": "王小明", "majorDept": "資訊工程學系" } }
    ```
- **`POST /api/auth/login`**
  - Request: `{ "email": "student@ntnu.edu.tw", "password": "..." }`
  - Response (200): `{ "token": "jwt_token", "user": { ... } }`
- **`GET /api/auth/me`**
  - Response (200): `{ "user": { ... } }`

### 2. 開課查詢模組 (Courses)
- **`GET /api/courses`**
  - Query:
    - `semester` (必填，如 `113-2`)
    - `q` (課名/教師模糊查詢)
    - `dept` (系所名稱)
    - `day` (1~6)
    - `period` (0~D)
    - `type` (必修/選修/通識)
    - `page` (預設 1), `pageSize` (預設 50)
  - Response (200):
    ```json
    {
      "items": [
        {
          "id": "1132_CSI2001",
          "code": "CSI2001",
          "name": "資料結構",
          "dept": "資訊工程學系",
          "teacher": "張教授",
          "credits": 3,
          "type": "必修",
          "timeSlots": [
            { "day": 2, "period": "2", "location": "資工101" },
            { "day": 2, "period": "3", "location": "資工101" }
          ]
        }
      ],
      "total": 150,
      "page": 1,
      "pageSize": 50
    }
    ```
- **`GET /api/courses/depts?semester=113-2`**
  - Response (200): `["資訊工程學系", "電機工程學系", "國文學系", ...]`

### 3. 排課紀錄模組 (Schedule)
- **`GET /api/schedule?semester=113-2`**
  - Response (200):
    ```json
    {
      "semester": "113-2",
      "majorDept": "資訊工程學系",
      "scheduledCourseIds": ["1132_CSI2001"],
      "holdingCourseIds": ["1132_GEN1002"],
      "settings": { "colorMode": 0, "showPeriodTime": true },
      "updatedAt": 1731198000000
    }
    ```
- **`PUT /api/schedule`**
  - Request:
    ```json
    {
      "semester": "113-2",
      "majorDept": "資訊工程學系",
      "scheduledCourseIds": ["1132_CSI2001"],
      "holdingCourseIds": ["1132_GEN1002"],
      "settings": { "colorMode": 0, "showPeriodTime": true }
    }
    ```
  - Response (200): `{ "success": true, "updatedAt": 1731198050000 }`

---

## 四、後端工程 (Backend)

### 1. Cloudflare D1 資料庫結構 (SQLite DDL)

```sql
-- 使用者帳號表
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  major_dept TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- 全校開課清單表
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,            -- e.g. '1132_CSI2001'
  semester TEXT NOT NULL,         -- e.g. '113-2'
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  dept TEXT NOT NULL,
  teacher TEXT,
  credits REAL NOT NULL,
  type TEXT NOT NULL,             -- 必修 / 選修 / 通識...
  time_slots TEXT NOT NULL,       -- JSON: [{"day":2,"period":"2","location":"101"}]
  raw_metadata TEXT               -- JSON 其他選課限制、英文授課等
);
CREATE INDEX IF NOT EXISTS idx_courses_search ON courses(semester, dept, type);
CREATE INDEX IF NOT EXISTS idx_courses_name ON courses(semester, name);

-- 課表持久化存檔
CREATE TABLE IF NOT EXISTS schedules (
  user_id TEXT NOT NULL,
  semester TEXT NOT NULL,
  major_dept TEXT NOT NULL,
  scheduled_ids TEXT NOT NULL,    -- JSON Array: ["1132_CSI2001", ...]
  holding_ids TEXT NOT NULL,      -- JSON Array: ["1132_GEN1002"]
  settings TEXT NOT NULL,         -- JSON: { colorMode: 0, ... }
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, semester),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

### 2. Cloudflare Durable Objects (`UserScheduleDO`)

- **定位**：每一位使用者對應一個 Durable Object (`env.USER_SCHEDULE.idFromName(userId)`)。
- **職責**：
  1. **高速記憶體草稿 (In-Memory Draft)**：排課變更秒級更新與返回，不直接打死 D1。
  2. **自動定時刷盤 (Debounce Flush via DO Alarm)**：
     - 每次收到 `PUT /api/schedule`，更新 DO 記憶體狀態。
     - 若尚未設置 Alarm，設定 5 秒後觸發：`this.ctx.storage.setAlarm(Date.now() + 5000)`。
     - 當 `alarm()` 觸發時，將最新草稿批次寫入 D1 `schedules` 資料表。
  3. **多裝置即時同步 (可選擴充)**：原生支援 WebSocket 連線，手機與電腦同時開課表即時同步更新。

### 3. Cloudflare Workers (Hono Router)
- **目錄架構建議**：
  ```
  src/
  ├── index.ts                // Worker 入口，掛載路由與 CORS
  ├── middleware/
  │   └── auth.ts             // JWT 驗證，提取 c.get('userId')
  ├── routes/
  │   ├── auth.ts             // /api/auth/*
  │   ├── courses.ts          // /api/courses/*
  │   └── schedule.ts         // /api/schedule/* (轉發給 DO)
  ├── objects/
  │   └── UserScheduleDO.ts   // Durable Object 實作
  └── db/
      └── schema.sql          // D1 Migration
  ```
