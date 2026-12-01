# 模擬帳號資料集 (`sim/`)

此資料夾專門存放模擬帳號產生器與產出檔案，與主系統 (`BACKEND/`, `FRONTEND/`) 隔離。

## 規模與規格
- **系所範圍**：37 個大學部系所（對齊 `curriculum_maps`，不含碩博／在職）
- **帳號總數**：每系 60 人（大一～大四各 15 人）＝ **2,220 個帳號**
- **學號格式**：`4` + `{15|14|13|12}` + 系所末兩碼 + `901+` + `S`（例：`41547901S`）
- **登入帳密**：Email 為 `<學號>@ntnu.edu.tw`，密碼統一為 **`asdfqwer`**（PBKDF2-SHA256 100,000 次）
- **姓名欄位 (`name`)**：直接填入學號（如 `41547901S`）
- **排課邏輯**：上午／下午與星期分布均衡；大一生必含 `英文（一）` 與 `中文閱讀與思辨`；總學分 16–24 學分零衝堂

## 產出檔案 (`sim/data/`)
1. `sim_accounts.sql`：對應 `BACKEND/migrations/users/0006_sim_accounts.sql` 的 `sim_accounts` 暫存表 SQL（每 10 筆一次 INSERT）。
2. `accounts_list.csv`：全部 1,110 位學生的帳密、學分與選課清單速查表。
3. `lottery_preview.csv`：統計各門通識／體育的模擬登記人數與限修人數，預覽抽獎超名額狀況。

## 重新產生資料
```bash
npx --prefix BACKEND tsx sim/generate.ts
```

## D1 Free Tier 寫入估算（每日 10 萬額度）
- 匯入 `sim_accounts` 表：約 `3,330` rows written
- 日後推入 `users` 表：約 `3,330` rows written + `1,110` 更新 `promoted_at`
- 抽獎寫入 `lottery_results`：約 `5,500` rows written
- 全流程合計約 **~13,300 rows written**（< 14% 每日免費額度），且未預建 `sessions` 與多餘索引。
