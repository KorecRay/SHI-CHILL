# SHI-CHILL 後端 API

前端整合用的介面規格。內容以 `BACKEND/src/` 的實作為準，範例回應取自本機 `wrangler dev` 的實際輸出。

## 基本資訊

| 環境 | Base URL | 前端設定 |
|---|---|---|
| 正式 | `https://shi-chill.kr0912.workers.dev` | `FRONTEND/.env.production` 的 `VITE_API_BASE` |
| 本機 Worker | `http://localhost:8787` | 先在 `BACKEND/` 跑 `npm run dev`，再在 `FRONTEND/` 跑 `npm run dev:api`。Vite 把 `/api` 轉給 Worker，`VITE_API_BASE` 留空 |
| Mock | 同源 | `FRONTEND/` 的 `npm run dev` 或 `npm run dev:mock`，不需要 Worker，見 [Mock 後端](#mock-後端) |

- 所有路徑都以 `/api` 開頭。
- Request 與 response 都是 JSON (`Content-Type: application/json`)，字元編碼 UTF-8。
- 需要登入的路由帶 `Authorization: Bearer <token>`。
- 時間欄位 (`updatedAt`) 是 Unix 毫秒。

### 錯誤格式

所有錯誤都回同一種形狀，`error` 是可以直接顯示給使用者的中文訊息：

```json
{ "error": "尚未登入" }
```

`409` 的課表衝突會多一個 `current` 欄位，見 [PUT /api/schedule](#put-apischedule)。

| 狀態碼 | 意思 |
|---|---|
| 400 | 參數或 body 格式錯誤、不支援的學期、選課時課表是空的 |
| 401 | 沒帶 token、token 無效或過期、帳號密碼錯誤、管理權杖錯誤 |
| 404 | 路由不存在 (`找不到路由`)；伺服器沒設定 `ADMIN_TOKEN` 時的管理路由 |
| 409 | Email 已被註冊；課表版本衝突 |
| 500 | 伺服器錯誤 (`伺服器錯誤`)，細節只記在 Worker log |
| 503 | 選課緩衝區遺失 (`請重新送出`)，原樣重送即可 |

### CORS

Worker 只對 `ALLOWED_ORIGINS` (`BACKEND/wrangler.jsonc`) 列出的來源回 CORS header，目前只有 `http://localhost:5173`。允許的 method 是 `GET, POST, PUT, OPTIONS`，允許的 header 是 `Authorization, Content-Type`。前端部署的網域確定後要加進去，用逗號分隔。本機用 `dev:api` 是同源，不受影響。

### 學期

所有帶 `semester` 的路由只接受白名單內的值 (`BACKEND/src/semesters.ts`)，目前只有 `115-1`。其他值一律回 `400 不支援的學期`。新增學期時，後端白名單和 `FRONTEND/src/data/semesters.ts` 要一起改。

## 型別

```ts
type Day = 1 | 2 | 3 | 4 | 5 | 6;                 // 週一到週六
type Period = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'A' | 'B' | 'C' | 'D';

interface User {
  id: string;          // "u_<uuid>"
  email: string;       // 一律小寫
  name: string;
  majorDept: string;
}

interface TimeSlot {
  day: Day;
  period: Period;
  location: string;    // 例 "和平 教404"
}

interface Course {
  id: string;          // 開課序號 serial_no，例 "1005"。只在同一學期內唯一
  code: string;        // 開課代碼，例 "LSU0003"
  name: string;
  dept: string;        // 系所名稱，與 /api/courses/depts 的值相同，例 "資工系（學）"
  teacher: string;
  credits: number;
  type: '必修' | '選修' | '通識' | '共同' | '體育';
  timeSlots: TimeSlot[];   // 由 time_location 解析，一節一筆；密集課程等沒有固定時間的課為 []
  raw: Record<string, string>;  // 原始欄位，key 為中文標籤，空值不出現
  rating: CourseRating | null;  // 模擬評分，沒有資料時為 null
}

interface CourseRating {
  difficulty: number;   // 難度，越高越輕鬆
  homework: number;     // 作業，越高越輕鬆
  examProject: number;  // 考試／專案，越高負擔越輕
  gain: number;         // 收穫，越高越多
}

interface ScheduleSettings {
  colorMode: number;
  showPeriodTime: boolean;
}

interface ScheduleDoc {
  semester: string;
  majorDept: string;
  scheduledCourseIds: string[];   // Course.id
  holdingCourseIds: string[];     // Course.id
  settings: ScheduleSettings;
  version: number;                // 0 = 從未儲存
  updatedAt: number;              // 0 = 從未儲存
}
```

`Course.type` 的分類規則：系所為「普通體育」是 `體育`，「共同科」是 `共同`，其餘依必／選欄位，`通` 為 `通識`，`必` 為 `必修`，其他為 `選修`。

`Course.rating` 的四個分數都介於 1.0 和 5.0 之間，只到小數點後一位。四項都是 5 分最好。四個分數要嘛同時都有，要嘛整個 `rating` 是 `null`，不會只缺其中一個。這些分數是模擬資料，不是真實的學生評價。分數來源是 `FRONTEND/src/data/sql/course_ratings.sql` (由 `npm run ratings:gen` 產生)，匯入課程時一起寫進 D1，每個學期一張表 (例如 `course_ratings_115_1`)。目前每門課都有評分，但前端仍要處理 `null`，mock 後端 (`dev:mock`) 也不會回傳這個欄位。

`Course.raw` 可能出現的 key：`開課序號`、`英文名稱`、`系所代碼`、`組別`、`年級`、`班級`、`必／選`、`全／半`、`全英語`、`MOOCs`、`限性別`、`地點時間`、`限修人數`、`授權碼人數`、`限修條件`、`備註`。數字欄位也是字串。

`raw` **不再有 `選修人數`**：那是學校選完課的舊統計，不會跟著模擬選課變動。即時的已選人數請用 [`GET /api/enroll/seats`](#get-apienrollseats)。

## 認證

登入採伺服器端 session。註冊或登入成功時回傳一個 `token`，之後放在 `Authorization: Bearer <token>` 送出。

- `token` 是 64 個字元的隨機十六進位字串，沒有可解讀的內容，前端只要原樣存起來、原樣送出。
- 伺服器在 `sessions` 表記錄每個 token 屬於誰、何時過期，只存 token 的 SHA-256 雜湊。
- 有效期 1 天，從登入當下起算，期間使用不會延長。沒有 refresh 機制。
- 每次登入都會產生一個新的 session，同一個帳號可以同時在多台裝置登入，互不影響。
- 過期、登出或 token 不存在時，需要登入的路由一律回 `401`，前端清掉 token 讓使用者重新登入即可 (`api/client.ts` 的 `onUnauthorized` 已經這樣做)。

### POST /api/auth/register

建立帳號並直接登入。

Request：

```json
{ "email": "student@ntnu.edu.tw", "password": "至少8個字元", "name": "王小明", "majorDept": "資工系（學）" }
```

| 欄位 | 規則 |
|---|---|
| `email` | 必填，要含 `@`。前後空白去掉並轉小寫後存。大小寫不同視為同一個 email |
| `password` | 至少 8 個字元 |
| `name` | 必填 |
| `majorDept` | 必填，建議用 `/api/courses/depts` 的值 |

Response `201`：

```json
{
  "token": "9f2c4e0b7a1d...（共 64 個十六進位字元）",
  "user": { "id": "u_54a83f86-20ab-4d9b-8d14-dd5efcd8b560", "email": "student@ntnu.edu.tw", "name": "王小明", "majorDept": "資工系（學）" }
}
```

錯誤：`400 請填寫完整欄位`、`400 密碼至少 8 個字元`、`409 此 Email 已被註冊`。

### POST /api/auth/login

Request：`{ "email": "...", "password": "..." }`

Response `200`：與註冊相同的 `{ token, user }`。

錯誤：`401 帳號或密碼錯誤`。帳號不存在和密碼錯誤回同一個訊息。

### POST /api/auth/logout

撤銷目前這個 token 的 session，其他裝置的登入不受影響。帶 `Authorization: Bearer <token>`，沒有 body。

Response `200`：`{ "success": true }`

沒帶 token、token 已經失效或不存在時也回 `200`，所以前端登出時可以直接呼叫，不用先判斷狀態。呼叫完再清掉本地的 token。

### GET /api/auth/me

需要登入。

Response `200`：`{ "user": User }`

錯誤：`401 尚未登入`、`401 登入已失效，請重新登入`、`401 帳號不存在`。

## 課程

不需要登入。

### GET /api/courses

搜尋課程，分頁回傳。

| Query | 必填 | 說明 |
|---|---|---|
| `semester` | 是 | 例 `115-1` |
| `q` | | 關鍵字，模糊比對課名、英文課名、教師、開課代碼、開課序號 |
| `dept` | | 系所名稱，完全相符 |
| `type` | | `必修` / `選修` / `通識` / `共同` / `體育` |
| `day` | | `1`–`6` |
| `period` | | 節次 `0`–`10`、`A`–`D`。可用逗號分隔多個，例 `1,2,A` |
| `page` | | 從 1 開始，預設 1 |
| `pageSize` | | 預設 50，上限 200，超過以 200 計 |

`day` 和 `period` 可以單獨或一起用。`period` 的多個節次之間是 OR：課程只要有任一節落在選到的節次就符合。和 `day` 一起用時，表示該課在「那一天的那幾節之一」有上課。其他條件之間是 AND。排序固定為系所、開課代碼、開課序號。

Response `200`：

```json
{
  "items": [
    {
      "id": "1005",
      "code": "LSU0003",
      "name": "資料結構",
      "dept": "學習科學學位學程（學）",
      "teacher": "李良一",
      "credits": 3,
      "type": "必修",
      "timeSlots": [
        { "day": 2, "period": "2", "location": "和平 教404" },
        { "day": 2, "period": "3", "location": "和平 教404" },
        { "day": 2, "period": "4", "location": "和平 教404" }
      ],
      "raw": { "開課序號": "1005", "英文名稱": "Data Structures", "系所代碼": "EU11", "必／選": "必", "全／半": "半", "地點時間": "二 2-4 和平 教404", "限修人數": "27", "授權碼人數": "3" },
      "rating": { "difficulty": 3.7, "homework": 2.6, "examProject": 1.9, "gain": 2.1 }
    }
  ],
  "total": 3,
  "page": 1,
  "pageSize": 1
}
```

`total` 是符合條件的總筆數，不是這一頁的筆數。`page` 和 `pageSize` 是實際套用的值。

錯誤：`400 不支援的學期`、`400 不支援的節次` (`period` 含不合法的節次)。

### GET /api/courses/depts

Query：`semester` (必填)。

Response `200`：系所名稱陣列，依名稱排序。

```json
["AI跨域所（碩）", "TAICA", "人資所（碩）", "企管系（學）", "..."]
```

錯誤：`400 不支援的學期`。

### GET /api/courses/by-ids

用課程 id 批次取完整的 `Course`。載入課表時，用它把 `scheduledCourseIds` 和 `holdingCourseIds` 換成可以畫在課表上的課程資料。

| Query | 必填 | 說明 |
|---|---|---|
| `semester` | 是 | 例 `115-1` |
| `ids` | | 逗號分隔的 `Course.id`，例 `3240,2526`。最多 600 個 (去重後計算)，足以涵蓋一份課表的上限 |

```
GET /api/courses/by-ids?semester=115-1&ids=3240,missing,2526,3240
```

Response `200`：`Course[]`，形狀與 `/api/courses` 的 `items` 相同。

- 順序與 `ids` 相同。
- 找不到的 id 直接略過，不會回錯誤。課表裡存了已經不存在的課時，前端拿到的陣列會比較短。
- 重複的 id 只回一次。
- `ids` 為空或沒帶時回 `[]`。

上面的請求回傳 `3240`、`2526` 兩門課。

錯誤：`400 不支援的學期`、`400 一次最多查詢 600 門課`。

## 課表

需要登入。每位使用者每個學期一份 `ScheduleDoc`。

### GET /api/schedule

Query：`semester` (必填)。

Response `200`：`ScheduleDoc`。從未儲存過的學期回空文件：

```json
{
  "semester": "115-1",
  "majorDept": "",
  "scheduledCourseIds": [],
  "holdingCourseIds": [],
  "settings": { "colorMode": 0, "showPeriodTime": true },
  "version": 0,
  "updatedAt": 0
}
```

空文件的 `majorDept` 是 `""`，前端應改用 `user.majorDept`。

錯誤：`400 不支援的學期`、`401`。

### PUT /api/schedule

整份取代該學期的課表。

Request：`ScheduleDoc` 去掉 `version`、`updatedAt`，加上 `baseVersion`：

```json
{
  "semester": "115-1",
  "majorDept": "資工系（學）",
  "scheduledCourseIds": ["2526"],
  "holdingCourseIds": [],
  "settings": { "colorMode": 0, "showPeriodTime": true },
  "baseVersion": 0
}
```

| 欄位 | 規則 |
|---|---|
| `semester` | 白名單內的學期 |
| `majorDept` | 字串，超過 64 字元會被截斷 |
| `scheduledCourseIds`、`holdingCourseIds` | 字串陣列，各最多 300 筆、每筆最多 32 字元。重複的 id 會被去掉。後端不檢查 id 是否存在，也不檢查兩個陣列是否重疊 |
| `settings` | 缺欄位或型別不對時用預設值 `{ colorMode: 0, showPeriodTime: true }` |
| `baseVersion` | 整數，這份資料是基於哪個 `version` 改的。第一次存用 `0` |

Response `200`：

```json
{ "success": true, "version": 1, "updatedAt": 1794335522762 }
```

下一次 `PUT` 要用這個 `version` 當 `baseVersion`。

Response `409` (版本衝突)：

```json
{
  "error": "課表已在其他裝置更新",
  "current": {
    "semester": "115-1",
    "majorDept": "資工系（學）",
    "scheduledCourseIds": ["2526"],
    "holdingCourseIds": [],
    "settings": { "colorMode": 0, "showPeriodTime": true },
    "version": 1,
    "updatedAt": 1794335522762
  }
}
```

`baseVersion` 和伺服器目前的版本不同時，這次寫入不會生效，`current` 是伺服器上的最新版。`baseVersion` 不是 `0` 但伺服器上還沒有資料時，`current` 是 `null`。

錯誤：`400 課表格式錯誤`、`401`、`409`。

#### 版本號的用法

1. `GET` 拿到 `version`，記下來。
2. 每次 `PUT` 帶上記下的值當 `baseVersion`，成功後換成回傳的 `version`。
3. 同一個分頁一次只送一個 `PUT`。前一個還沒回來就送下一個，第二個會帶到舊的 `baseVersion`，被自己擋成 `409`。
4. 收到 `409` 就改用 `current` (並把它的 `version` 記下來)。

`FRONTEND/src/stores/syncEngine.ts` 已經照這個流程實作。遇到 `409` 時以伺服器版本為準，丟掉這個分頁尚未儲存的修改，並由 `SyncNotice` 在畫面上方顯示提示，告訴使用者課表已在其他裝置更新。版本號以學期為單位，換學期或換帳號時要重新 `GET`。

## 修課地圖與學分紀錄

### GET /api/curriculum

**不需要登入**。查某個系所的修課地圖 (畢業學分標準和地圖上的課)，給「學分」頁用。一律用 115 學年的地圖，不分入學年。地圖是靜態資料，同一系前端抓一次即可。

Query：`dept` (必填)，系所名稱，與 `Course.dept`、`User.majorDept` 相同，例如 `資工系（學）`。後端用課程資料把系所名稱對到地圖的系所代碼 (例：`資工系（學）` → `SU47`)。

Response `200`：

```json
{
  "deptCode": "SU47",
  "deptName": "資訊工程學系",
  "year": "115",
  "required": { "common": 32, "deptRequired": 15, "deptElective": 54, "free": 27, "total": 128 },
  "commonGroups": ["1 中文 應修4.0學分", "1-1 中文閱讀與思辨 2.0", "…", "4 體育 應修4.0學分，至少通過4科"],
  "courses": [
    { "code": "CSU0001", "name": "程式設計（一）", "credits": 3, "section": "dept_required", "groupPath": "", "groupName": "", "remarks": "" }
  ]
}
```

| 欄位 | 說明 |
|---|---|
| `required` | 共同必修、系必修、系選修、自由選修、畢業最低學分 |
| `commonGroups` | 共同必修的群組說明 (中文、英文、通識、體育)，照地圖原本的順序。共同必修沒有課程清單 |
| `courses` | 地圖上的課，照地圖原本的順序。一個系最多約 650 門 |
| `section` | `dept_required` (系必修)、`dept_elective` (系選修)、`free_elective` (自由選修) |
| `groupPath`、`groupName` | 地圖上的分組，沒有分組時是 `""` |
| `credits` | 學分，地圖沒寫時是 `0` |
| `remarks` | 備註，沒有時是 `""` |

錯誤：`400 缺少系所`、`404 此系所目前沒有修課地圖` (系所不在課程資料裡，或這個系沒有 115 學年的地圖；目前有地圖的是 37 個系)。

### GET /api/credits

需要登入。讀取自己的學分紀錄：地圖上勾的「已修過」，以及手動輸入的「其他已修」。本學期課表上的課 (修課中) 不存在這裡，前端由課表算。

Response `200`：

```json
{
  "takenCodes": ["CSU0001", "CSU0013"],
  "custom": [{ "id": "c1", "name": "網球", "credits": 2, "bucket": "free" }],
  "version": 3
}
```

沒有紀錄時是 `{ "takenCodes": [], "custom": [], "version": 0 }`。

```ts
type CreditBucket = 'common' | 'deptRequired' | 'deptElective' | 'free';  // 共同必修 / 系必修 / 系選修 / 自由選修
```

錯誤：`401`。

### PUT /api/credits

需要登入。整份覆寫學分紀錄，用 `baseVersion` 做樂觀鎖，用法和 [`PUT /api/schedule`](#put-apischedule) 一樣。

Request：

```json
{
  "takenCodes": ["CSU0001", "CSU0013"],
  "custom": [{ "id": "c1", "name": "網球", "credits": 2, "bucket": "free" }],
  "baseVersion": 2
}
```

| 欄位 | 限制 |
|---|---|
| `takenCodes` | 最多 300 個，每個是 1–20 字的字串。重複的會合併 |
| `custom` | 最多 100 筆 |
| `custom[].id` | 1–64 字的字串，前端自己產生 (例如 `crypto.randomUUID()`) |
| `custom[].name` | 1–64 字 |
| `custom[].credits` | 0–20 的數字，可以有小數 |
| `custom[].bucket` | `common`、`deptRequired`、`deptElective`、`free` 其中之一 |
| `custom[].slot` | 選填，只有 `bucket` 是 `common` 時能帶：`chinese`、`english`、`pe`，或 `ge:humanities`、`ge:social`、`ge:natural`、`ge:logic`、`ge:cross`、`ge:selfStudy`、`ge:other`。沒帶的共同必修只算進共同必修總數 |
| `baseVersion` | 整數，上次讀到的 `version`，第一次存是 `0` |

Response `200`：`{ "version": 3 }`

錯誤：
- `400 學分紀錄格式錯誤`
- `401`
- `409 學分紀錄已在其他裝置更新`：`baseVersion` 不是最新的，沒有寫入。回應帶 `current` (目前伺服器上的 `{ takenCodes, custom, version }`)，前端以它為準重來

## 選課

每個學期由一個 `EnrollmentDO` 排隊處理所有人的選課請求，依送出時間 (毫秒) 先後判定。選課的課程一律取自伺服器上**已儲存**的課表 (`PUT /api/schedule` 存進去的 `scheduledCourseIds`)，不接受前端另外送課號。所以送出前要確認課表已經同步完成。

**送出 = 把課表同步到伺服器**，像 git push：課表有、伺服器還沒持有的課去搶或登記抽籤；伺服器持有、但課表已經沒有的課**退選並釋出名額**。只改課表不送出，伺服器上的選課結果不會動。「持有」指先搶搶到的座位，或已登記的抽籤；額滿 (`full`) 只是紀錄，不算持有。

### 規則

選課分三個階段，由管理員用 [`PUT /api/admin/enroll/phase`](#put-apiadminenrollphase) 切換：

| 階段 | 必修、選修、共同 | 通識、體育 |
|---|---|---|
| `closed` | 不開放，每門課都回 `not_open` | 同左 |
| `phase1` (第一階段) | 先搶先贏 (`fcfs`) | 抽籤登記 (`lottery`)，不限人數，目前只登記不開獎 |
| `phase2` (加退選) | 先搶先贏 | 先搶先贏 |

- 先搶的課，能搶的名額是 `限修人數 − 預先選上人數 − 模擬裡已被搶走的座位`。剩下 0 個以下就回 `full`。`限修人數` 為 0 或空白的課一律回 `full`。
- **預先選上人數是模擬資料**，代表選課開放前就已經佔走的座位，不是真實的選課統計。它由課程資料的選上人數扣掉授權碼名額算出，滿額的課約七成會隨機釋出 5–10 個名額。數值一定介於 0 和 `限修人數` 之間，沒有資料的課當成 0。
- 每次送出都用當下的預先選上人數重算名額。已經搶到的座位不會因為名額變少而被取消。
- 第一階段的必修會先保留名額給本系同學，目前保留人數一律是 0。
- 同一份課表裡每門課各自判定，某門額滿不影響其他門。部分成功是正常結果。
- 同一個人重送同一門課不會多佔座位，只會拿到 `already_enrolled` 或 `already_registered`。所以送出失敗時可以放心重送。
- 退選在 `phase1`、`phase2` 都可以，`closed` 時什麼都不動。退選和加選在同一次送出裡處理，先退後加，釋出的名額可以被同一輪排在後面的人搶到。已經退掉的課再送一次不會有任何變化。

### 型別

```ts
type EnrollPhase = 'closed' | 'phase1' | 'phase2';
type Strategy = 'fcfs' | 'lottery';   // 先搶先贏 / 抽籤

type CourseOutcome =
  | 'enrolled'            // 搶到
  | 'full'                // 額滿
  | 'lottery_registered'  // 已登記抽籤
  | 'already_enrolled'    // 之前就搶到了 (重送)
  | 'already_registered'  // 之前就登記過抽籤 (重送)
  | 'dropped'             // 已退選：伺服器持有、但課表裡已經沒有，座位或抽籤登記已釋出
  | 'not_open'            // 目前不是選課時間
  | 'not_found';          // 課表裡的課號在課程資料裡找不到

interface CourseResult {
  courseId: string;
  name: string;                 // not_found 時是 ""
  strategy: Strategy | null;    // closed 或 not_found 時是 null
  outcome: CourseOutcome;
}
```

### GET /api/enroll/status

需要登入。查詢已存課表裡的課，加上伺服器還持有、但已不在課表裡的課 (待退選)，給選課畫面比較「伺服器狀態」和「課表目前的樣子」。

Query：`semester` (必填)。

Response `200`：

```json
{
  "phase": "phase1",
  "courses": [
    { "courseId": "1005", "strategy": "fcfs", "capacity": 27, "taken": 14, "outcome": "enrolled", "inSchedule": true, "held": true },
    { "courseId": "0001", "strategy": "lottery", "capacity": 50, "taken": 1, "outcome": null, "inSchedule": true, "held": false },
    { "courseId": "1477", "strategy": "fcfs", "capacity": 0, "taken": 0, "outcome": "full", "inSchedule": true, "held": false },
    { "courseId": "X999", "strategy": null, "capacity": 0, "taken": 0, "outcome": "not_found", "inSchedule": true, "held": false },
    { "courseId": "2689", "strategy": "fcfs", "capacity": 170, "taken": 2, "outcome": "enrolled", "inSchedule": false, "held": true }
  ]
}
```

| 欄位 | 說明 |
|---|---|
| `courses` | 先是已存課表的 `scheduledCourseIds` (同順序)，再接伺服器持有、但不在課表裡的課。兩邊都沒有時是 `[]` |
| `strategy` | 依目前階段和課程分類決定，`closed` 時是 `null` |
| `capacity` | 課程的 `限修人數`，也就是畫面上「已選 / 名額」的分母 |
| `taken` | 與 [`GET /api/enroll/seats`](#get-apienrollseats) 同一個數字。先搶的課 (以及 `closed` 時) 是 `預先選上人數 + 模擬裡已被搶走的座位`，所以一開放就可能接近 `capacity`。抽籤的課只算抽籤登記人數，不加預先選上人數 |
| `outcome` | 我在這門課的結果 (`enrolled`、`lottery_registered` 等)。還沒送出過，或已經退選，是 `null`。課號找不到時是 `not_found`，此時 `capacity`、`taken` 都是 0 |
| `inSchedule` | 目前已存課表裡有沒有這門課 |
| `held` | 伺服器上有沒有持有 (搶到的座位或已登記的抽籤)。`inSchedule && !held` 代表下次送出會去搶；`!inSchedule && held` 代表下次送出會退選 |

錯誤：`400 不支援的學期`、`401`、`503 請重新送出`。

### GET /api/enroll/seats

**不需要登入**。查一批課的即時名額，給排課畫面的課程資訊用。數字和 `GET /api/enroll/status` 由同一個函式算出，兩邊一定相同。

Query：`semester` (必填)、`ids` (逗號分隔的開課序號，最多 100 個，重複的會合併)。

Response `200`：

```json
[
  { "courseId": "0308", "capacity": 60, "taken": 60, "lotteryEntries": 0, "strategy": "fcfs" },
  { "courseId": "0001", "capacity": 50, "taken": 1, "lotteryEntries": 1, "strategy": "lottery" }
]
```

| 欄位 | 說明 |
|---|---|
| (陣列) | 順序同 `ids`。課程資料裡找不到的課號直接略過，不會出現。`ids` 為空時是 `[]` |
| `capacity` | `限修人數` |
| `taken` | 同 status 的 `taken`：先搶的課 (以及 `closed` 時) 是 `預先選上人數 + 模擬裡已被搶走的座位`；目前階段抽籤的課是抽籤登記人數 |
| `lotteryEntries` | 抽籤登記人數，任何階段都會回 |
| `strategy` | 同 status 的 `strategy`：依目前階段和課程分類決定，`closed` 時是 `null`。前端看這個欄位判斷是不是抽籤課 (沒人登記的抽籤課 `lotteryEntries` 也是 0)，抽籤課請顯示「已登記 N 人」而不是剩餘名額 |

錯誤：`400 不支援的學期`、`400 一次最多查詢 100 門課`、`503 請重新送出`。

數字直接來自選課的 Durable Object，不會寫回 D1，所以每次呼叫都是當下的值。

### POST /api/enroll

需要登入。把已存課表同步到伺服器：課表裡的課一次送去選，伺服器持有、但課表已經沒有的課退選，等全部判定完才回應。因為要排隊等前面的請求，回應時間通常比其他路由多 100 毫秒左右。

Request：`{ "semester": "115-1" }`

Response `200`：

```json
{
  "phase": "phase1",
  "submittedAt": 1794678977571,
  "results": [
    { "courseId": "1005", "name": "資料結構", "strategy": "fcfs", "outcome": "enrolled" },
    { "courseId": "0001", "name": "大學入門", "strategy": "lottery", "outcome": "lottery_registered" },
    { "courseId": "1477", "name": "歐洲文化與觀光移地教學", "strategy": "fcfs", "outcome": "full" },
    { "courseId": "X999", "name": "", "strategy": null, "outcome": "not_found" },
    { "courseId": "2689", "name": "現代化學專論（一）", "strategy": "fcfs", "outcome": "dropped" }
  ]
}
```

- `results` 先是已存課表的 `scheduledCourseIds` (同順序)，每門課一筆；再接因為不在課表而退選的課 (`dropped`)，課名一樣會帶上。上例的 `1477` 限修人數是 0，所以一定 `full`；`X999` 是課表裡存了但課程資料沒有的課號。
- 同一份課表再送一次，搶到的課變成 `already_enrolled`，抽籤的課變成 `already_registered`，座位數不變。
- `submittedAt` 是伺服器收到請求的時間 (Unix 毫秒)，排隊就是依這個時間。
- 階段是 `closed` 時一樣回 `200`，`phase` 是 `"closed"`，每門課的 `outcome` 都是 `not_open`。

錯誤：`400 不支援的學期`、`400 課表是空的，請先排課並儲存` (課表是空的、伺服器上也沒有持有任何課；還持有課時，空課表照樣送出，等於全部退選)、`401`、`503 請重新送出`。

收到 `503` 代表請求在排隊時遺失 (例如伺服器重啟)，結果沒有判定。已經搶到的課不受影響，直接重送即可。

### PUT /api/admin/enroll/phase

切換某學期的選課階段，給管理員用，前端沒有呼叫點。

需要 `Authorization: Bearer <ADMIN_TOKEN>`。`ADMIN_TOKEN` 正式環境用 `npx wrangler secret put ADMIN_TOKEN` 設定，本機寫在 `BACKEND/.dev.vars` (範例見 `BACKEND/.dev.vars.example`)。這個路由不看登入狀態，只看權杖。

Request：`{ "semester": "115-1", "phase": "phase1" }`

Response `200`：`{ "semester": "115-1", "phase": "phase1" }`

錯誤：`400 不支援的學期`、`400 phase 必須是 closed、phase1、phase2`、`401 管理權杖錯誤`、`404 找不到路由` (伺服器沒有設定 `ADMIN_TOKEN`，管理路由視同不存在)。

```bash
curl -X PUT https://shi-chill.kr0912.workers.dev/api/admin/enroll/phase   -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json"   -d '{"semester":"115-1","phase":"phase1"}'
```

## 前端對應

前端已經全部改走後端，瀏覽器內的 sql.js 已移除。每個路由在前端只有一個呼叫點：

| 前端函式 | 路由 |
|---|---|
| `api/auth.ts` 的 `register`、`login`、`me` | `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me` |
| (尚未接上) | `POST /api/auth/logout`。前端目前登出只清本地 token，伺服器上的 session 要等 1 天後才過期 |
| `api/courses.ts` 的 `searchCourses(query)` | `GET /api/courses` |
| `api/courses.ts` 的 `listDepts(semester)` | `GET /api/courses/depts` |
| `api/courses.ts` 的 `getCoursesByIds(semester, ids)` | `GET /api/courses/by-ids` |
| `api/schedule.ts` 的 `getSchedule(semester)` | `GET /api/schedule` |
| `api/schedule.ts` 的 `putSchedule(input, baseVersion)` | `PUT /api/schedule`，`409` 時回傳 `{ ok: false, current }` 而不是丟錯 |
| `api/curriculum.ts` (FE 接上中) | `GET /api/curriculum`、`GET /api/credits`、`PUT /api/credits` |
| `api/enroll.ts` 的 `getEnrollStatus`、`submitEnroll` | `GET /api/enroll/status`、`POST /api/enroll` |
| `api/enroll.ts` 的 `getLiveSeats(semester, ids)` (FE 接上中) | `GET /api/enroll/seats` |

後端回應在 `api/parse.ts` 解析成前端型別，欄位缺漏或型別不符時用預設值，不會讓畫面壞掉。改動任何路由的回應形狀時，這裡要一起改。

### Mock 後端

`npm run dev:mock` (預設的 `npm run dev` 也是) 不需要啟動 Worker。`FRONTEND/mock/` 在 Vite 開發伺服器裡實作了上面全部的路由，帳號與課表只存在記憶體，重啟就清空。

- **課程路由與後端一致。** Mock 用 Node 內建 SQLite 讀 `FRONTEND/src/data/sql/courses.sql`，分頁上限、`by-ids` 上限和學期白名單都與後端相同。
- **認證與課表比後端寬鬆。** 註冊不檢查密碼長度，課表不檢查學期白名單，也不限制 id 的數量和長度。`409` 版本衝突與後端相同。驗證規則要以本機 Worker (`dev:api`) 測試為準。

改後端路由的行為時，mock 也要一起改，否則兩種開發模式會不一致。
