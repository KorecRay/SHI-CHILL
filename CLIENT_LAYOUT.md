# NTNU Scheduler Pro 客戶端介面風格重構設計計畫 (CLIENT_LAYOUT)

> **設計核心**：深度融合 Apple 生態系（macOS Sequoia / iOS 18）設計語言（Human Interface Guidelines）。
> 強調**極簡、留白、層次感（Depth & Materials）、精緻毛玻璃（Glassmorphism）與高度克制的微互動**。

---

## 一、設計語言與系統規範 (Apple HIG System)

### 1. 材質與層次 (Materials & Elevation)
摒棄傳統生硬的 `1px #e2e8f0` 純色外框與高飽和度底色，全面轉用 Apple 擬真材質（Materials）：
- **背景底層 (Base Layer)**：
  - Light Mode: `bg-slate-50` / `bg-[#F5F5F7]` (經典 Apple 霧灰底色)。
  - Dark Mode: `bg-[#000000]` / `bg-[#161618]`。
- **毛玻璃浮層 (Glass Layer - Acrylic / Frosted)**：
  - `backdrop-blur-xl bg-white/70 dark:bg-[#1C1C1E]/75`
  - 微光邊框：`border border-black/[0.06] dark:border-white/[0.08]`。
  - 彌散柔和陰影：`shadow-[0_8px_32px_rgba(0,0,0,0.04)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]`。
- **圓角規範 (Continuous Curvature)**：
  - 主容器與面板：`rounded-3xl` (24px)
  - 課程卡片與互動 Widget：`rounded-2xl` (16px)
  - 按鈕與膠囊標籤：`rounded-xl` (12px) 或 `rounded-full` (Capsule)

### 2. 色彩策略 (Color Palette)
- **基底中性色**：
  - 頂層字體：`text-slate-900 dark:text-white`
  - 次級文字：`text-slate-500 dark:text-neutral-400`
  - 禁用/提示文字：`text-slate-400 dark:text-neutral-600`
- **系統焦點強調色 (Accent Colors)**：
  - **iOS 系統藍 (Primary Action)**: `#007AFF` (`bg-blue-600 dark:bg-blue-500`)
  - **琥珀橘 (Warm Accent / Status / Warning)**: `#FF9F0A` (`text-amber-500`)
  - **薄荷綠 (Success / 通識向度)**: `#34C759` (`text-emerald-500`)
  - **警示紅 (Destructive)**: `#FF3B30` (`text-rose-500`)

### 3. 字體與排版 (Typography)
- 字體堆疊：`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang TC", "Microsoft JhengHei", sans-serif`。
- 數值強調：`tracking-tight font-semibold tabular-nums` (確保等寬數字動畫平滑不跳動)。

---

## 二、三欄佈局架構重構 (Three-Column Split Layout)

```
┌────────────────────────────────────────────────────────────────────────┐
│  Top Floating Control Bar (極致簡約的導航列，嵌入毛玻璃膠囊)             │
├──────────────┬──────────────────────────────────────────┬──────────────┤
│  Left Rail   │           Center Stage (Main Grid)       │  Right Rail  │
│  Sidebar     │ ┌──────────────────────────────────────┐ │  Inspector   │
│ (280~320px)  │ │ Category Segmented Pills (向度膠囊列)│ │ (280~320px)  │
│              │ ├──────────────────────────────────────┤ │              │
│ 模糊搜尋     │ │ 15x6 課表格線 (半透明毛玻璃儲存格)   │ │ 主修系所選擇 │
│ 分段選擇器   │ │                                      │ │ 學分進度環與 │
│ 虛擬卡片庫   │ ├──────────────────────────────────────┤ │ 3x2 Widget   │
│              │ │ Floating Dock (懸浮暫存島)           │ │ 課表匯出操作 │
│              │ └──────────────────────────────────────┘ │              │
└──────────────┴──────────────────────────────────────────┴──────────────┘
```

---

## 三、各區塊重構細節與元件設計

### 1. 左側欄：探索課程庫 (Course Explorer)
- **外觀特徵**：仿 macOS 側邊欄，半透明磨砂質感 `backdrop-blur-2xl bg-white/60 dark:bg-neutral-900/60`。
- **頂部 Header**：
  - 去除厚重的純黑背景，改為乾淨的 `h-14 flex items-center justify-between px-4`。
  - 左側：`font-semibold text-lg tracking-tight`「課程庫」。
  - 右側：緊湊型毛玻璃按鈕群 `[匯入]` 與 `[檔案]` (小圓角 `rounded-lg bg-black/5 dark:bg-white/10 hover:bg-black/10`)。
- **搜尋框 (Apple Search Field)**：
  - 膠囊型態 `rounded-xl bg-black/[0.04] dark:bg-white/[0.08] px-3 py-2 flex items-center gap-2`。
  - 搭配淡淡的聚焦外發光 (`focus-within:ring-2 focus-within:ring-blue-500/30`)。
- **分段選擇器 (Segmented Control)**：
  - 取代舊版死板的 4 個原生下拉選單。
  - 星期與向度採用 iOS 經典滑塊分段選擇器（滑動底塊帶 `shadow-sm`）。
- **課程卡片庫 (Course Tile)**：
  - 卡片浮起感：`bg-white/80 dark:bg-neutral-800/80 rounded-2xl p-3.5 shadow-sm hover:shadow-md transition-all duration-200 border border-black/[0.04]`。
  - 標籤 Badge：採用低飽和度淺色底搭配微光文字（如通識為 `bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-md text-xs px-2 py-0.5`）。
  - 已排狀態：不是生硬的全反灰，而是呈現平靜的微調半透明度 (`opacity-40 grayscale-[30%]`) 與已排勾選圖示。

---

### 2. 中央舞台：課表格線與懸浮暫存島 (Timetable & Floating Dock)

#### (1) 頂部膠囊列 (Top Filter Pills)
- 懸浮於課表上方，使用極具質感的 Segmented Capsule 列：
  - `[向度導覽]` | `[必修]` | `[選修]` | `[通識]` | `[共同]` | `[體育]`
  - 選中項呈現 `bg-white dark:bg-neutral-700 shadow-sm text-blue-600 dark:text-blue-400 font-medium`。
  - 左側搭配精緻的小時鐘圖示切換時間軸詳細度。

#### (2) 課表格線 (Grid Architecture)
- **格線邊界**：捨棄 1px 粗黑實線，使用精緻的細微隔線 (`border-black/[0.04] dark:border-white/[0.06]`)。
- **節次縱軸 (Time Axis)**：
  - 節次號碼（`0` ~ `D`）使用 `font-bold text-slate-400 dark:text-neutral-500`。
  - 起訖時間使用極細小的 `text-[10px] text-slate-400 leading-tight`，維持高雅呼吸感。
- **已排課方塊 (Scheduled Course Block)**：
  - 滿版柔和背景 + 側邊光澤色條（Accent Stripe）。
  - 例如必修課：`bg-blue-500/10 dark:bg-blue-500/20 text-blue-900 dark:text-blue-100 border-l-4 border-blue-500 rounded-xl p-2.5 shadow-sm`。
  - 跨節次自動合併 (`row-span-N`)，懸浮時微浮起 (`hover:-translate-y-0.5 hover:shadow-md`)。

#### (3) 懸浮暫存島 (Floating Island / Dock)
- **位置**：取代原先貼在底部的死板抽屜，改為懸浮在課表底部的 **Apple 式 Floating Island (Dock)**。
- **狀態展示**：
  - 平時以一個毛玻璃小長條浮於底端中央 (`w-auto max-w-xl mx-auto backdrop-blur-2xl bg-white/80 dark:bg-neutral-900/80 rounded-full px-5 py-2.5 shadow-xl border border-black/5 flex items-center gap-4`)。
  - 拖曳課程進場時，自動彈性展開展開為卡片槽位。
  - 附帶小計徽章 `暫存 2 門課` 與一鍵清空小圖示。

---

### 3. 右側欄：數據統計與操作 (Inspector & Actions)

- **外觀特徵**：半透明毛玻璃面板，與左欄呼應。
- **資訊層級重構**：
  - 移除原先冗長的「說明與教學」大按鈕，直接收進頂部 `ⓘ` 或 Modal，讓黃金視野留給重要數據。

#### (1) 主修選擇區 (Major Selector Card)
- 內凹微質感的卡片容器 (`bg-black/[0.02] dark:bg-white/[0.03] rounded-2xl p-3 border border-black/[0.04]`)。
- 簡約下拉控制，選定系所後以藍色點綴標示。

#### (2) 學分儀表板 (Credit Dashboard Widget)
- **頂部總學分聚焦 (Hero Card)**：
  - 漸層微發光卡片 (`bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-3xl p-5 shadow-lg shadow-blue-500/20`)。
  - 大字號數值 `text-3xl font-bold tracking-tight tabular-nums`，輔以「目標進度 / 總修習學分」。
- **3x2 分類統計卡片 (Micro Stat Cards)**：
  - 採用 iOS 桌面 Widget 式排版：
    - `必修` (Coral Red Accent)
    - `選修` (Cobalt Blue Accent)
    - `通識` (Mint Green Accent + 穿透點擊箭頭)
    - `共同` (Lavender Purple Accent)
    - `體育` (Amber Gold Accent)
    - `外系` (Slate Neutral Accent)
  - 每個小卡為 `bg-white/70 dark:bg-neutral-800/60 rounded-2xl p-3 border border-black/[0.03]`，標題小巧、數值醒目。

#### (3) 操作控制區 (Actions Section)
- **匯出動作**：
  - `[下載 PDF]`：iOS 風格主按鈕 (`bg-blue-600 hover:bg-blue-700 text-white rounded-xl py-2.5 font-medium shadow-sm transition active:scale-[0.98]`)。
  - `[儲存專案 / 匯出 JSON]`：次級磨砂按鈕 (`bg-black/5 dark:bg-white/10 hover:bg-black/10 rounded-xl py-2.5`)。
- **危險操作**：
  - `[清空課表]`：不使用扎眼的整條實心大紅，改用內斂質感的紅色文字描邊按鈕 (`text-rose-500 hover:bg-rose-500/10 rounded-xl py-2 transition`)。

---

---

## 四、執行原則與下一步指示

1. **開發順序**：
   - 階段 1：建立乾淨的現代前端專案（如 Vite + React/Vue + Tailwind CSS）。
   - 階段 2：落實上述三欄 Split View 骨架與 Tailwind 樣式。
   - 階段 3：對接 `CLIENT_FEATURES.md` 所定義的 4 個 Store 與 Cloudflare Workers REST API。