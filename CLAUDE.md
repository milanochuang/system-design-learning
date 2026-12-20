# CLAUDE.md

這是系統設計讀書會的共筆 repo。成員每週把讀書筆記寫成 markdown 推上來，再由 Claude 把筆記做成**以互動幫助理解**的網頁，並透過 GitHub Pages 自動發布。

在這個 repo 工作時，請遵守以下規範。

## 0. 語言

- 一律使用**台灣繁體中文**（網頁文案、commit 訊息、PR 說明、程式註解皆同），不得使用簡體中文。
- 專有名詞第一次出現時寫成「中文（English）」，例如「負載平衡器（Load Balancer）」，之後可擇一使用。

## 1. 目錄結構

```text
notes/                    # 讀書筆記（唯一的內容來源）
  week_01.md              # 每週一份，兩位數補零
  _template.md            # 底線開頭＝範本或草稿，產生網頁時一律略過
site/                     # 網站原始碼（不放建置產物）
  index.html              # macOS 視窗外殼＋週頁籤列
  weeks/week-01.html      # 每週的互動頁（與筆記週次對應，補零、連字號）
  assets/macos.css        # 共用設計系統（色彩、字體、元件）
  assets/app.js           # 共用互動元件與頁籤邏輯
scripts/build-manifest.mjs # 建置時從 notes/ 產生 weeks.json（Node，零依賴）
_site/                    # 建置產物（site/ + notes/ + weeks.json），已 gitignore
.github/workflows/
  deploy.yml              # 推到 master 時建置並部署 Pages
.claude/commands/
  new-week.md             # /new-week N：在本機請 Claude 產生第 N 週互動頁
```

### 筆記格式

每份筆記開頭必須有 YAML frontmatter：

```yaml
---
week: 1                 # 整數，決定頁籤順序
title: 系統設計基礎      # 頁籤與頁面標題
date: 2026-12-20        # YYYY-MM-DD
authors: [Milan]
tags: [DNS, SQL, NoSQL, Transaction]
source: https://...     # 選填，原始資料連結
---
```

- 頁籤依 `week` 由小到大排序，標籤文字為「第 N 週」，滑過或副標顯示 `title`。
- 筆記可使用表格、程式碼區塊與 Mermaid 圖（GitHub 會直接顯示 Mermaid）。網頁要能正確呈現表格與程式碼；Mermaid 圖在互動頁要改畫成 SVG（見第 2 節「圖表」）。

## 2. 網頁設計：macOS 設計語言

整個網站看起來要像一個 macOS 應用程式視窗。

- **視窗外殼**：圓角視窗、左上角紅黃綠三顆交通號誌按鈕、半透明毛玻璃標題列（`backdrop-filter: blur()`）。
- **頁籤**：使用 macOS 風格的分段控制（segmented control）或 Safari 式分頁列，每週一個頁籤，網址 hash 為 `#week-N`，可直接分享連結。網址沒有指定週次時，預設顯示第 1 週。
- **側邊欄**：每週頁面左側為章節目錄（類似 Finder／備忘錄側邊欄），點擊捲動到對應段落並高亮目前章節。
- **字體**：`-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang TC", "Noto Sans TC", sans-serif`；程式碼用 `"SF Mono", Menlo, monospace`。
- **色彩**：以 CSS 變數定義，強調色用 macOS 系統藍 `#007AFF`；同時支援淺色與深色模式（`prefers-color-scheme`），並提供手動切換。
- **元件**：圓角卡片、柔和陰影、macOS 風格按鈕、開關（toggle）、彈出提示（popover）、工作表（sheet）對話框。
- **動畫**：使用接近系統的緩動曲線（例如 `cubic-bezier(0.25, 0.1, 0.25, 1)`），時間 200–400ms；尊重 `prefers-reduced-motion`，開啟時關閉非必要動畫。
- 共用樣式與元件一律放在 `site/assets/`，各週頁面不要重複定義。
- **圖表**：架構圖、流程圖、循序圖一律在頁面裡手刻 inline SVG，不依賴外部函式庫。
  - 外層用 `<figure class="diagram">`，`<svg>` 設 `viewBox`、`role="img"`，並附 `<title>` 與 `<desc>` 用文字描述整張圖。
  - 使用 `site/assets/macos.css` 的 `.dg-*` class 上色（`.dg-box`、`.dg-db`、`.dg-text`、`.dg-edge`、`.dg-label` 等），不要寫死顏色，這樣深色模式會自動正確。
  - 節點包在 `<g class="dg-node" data-k="…">` 裡，互動元件可以加上 `.hl`、`.hl-ok`、`.hl-bad` 高亮節點，讓圖跟著操作變化。
  - 共用 CSS 的 class 名稱不要用 `node`、`edge`、`label` 這類通用字，互動舞台的元件一律限定在 `.stage` 內，避免和其他 SVG 撞名。

## 3. 內容設計：互動優先，以幫助理解為最高目的

每週互動頁不是把 markdown 換成 HTML 而已。對筆記中的每個主要概念，先問：「讀者動手操作什麼，會最快懂？」

設計原則：

1. **每個主要章節至少一個互動元件**，例如：
   - 流程類（DNS 查詢、HTTP 請求）：可逐步播放的動畫，附「上一步／下一步／播放」按鈕，每一步顯示說明文字。
   - 比較類（SQL vs NoSQL、垂直 vs 水平擴展）：切換開關或並排比較卡片，選擇情境後高亮較適合的選項並說明原因。
   - 機制類（Transaction、ACID）：模擬器，例如銀行轉帳時可按「中途故障」，看 ROLLBACK 如何讓資料回到原狀。
   - 數值類（QPS、延遲、容量估算）：滑桿調整參數，即時看到結果或瓶頸變化。
2. **自我測驗**：每週頁面結尾放 3–5 題選擇題或情境題，作答後立即顯示解析。
3. **重點先行**：頁面開頭用一張卡片列出本週 3–5 個關鍵結論。
4. **忠於筆記**：內容以筆記為準，不憑空捏造；若補充筆記外的知識，要標示「補充」。
5. **可及性**：所有按鈕可用鍵盤操作、有 `aria-label`；動畫不能是唯一的資訊來源，旁邊要有文字。
6. **響應式**：手機寬度下側邊欄收合為選單，互動元件仍可操作。

### 技術限制

- 純 HTML／CSS／JavaScript，不使用需要建置的框架（React、Vue、bundler 等），讓成員直接開檔案就能預覽。
- 允許從 CDN 載入少量函式庫，例如 marked（markdown 渲染）；請鎖定版本號。**不要使用 Mermaid 或其他會在瀏覽器量測文字來排版的圖表函式庫**：它們在 iframe、隱藏區塊和全站 CSS 互相影響下很容易排版失敗。
- 每週頁面 `site/weeks/week-NN.html` 必須能獨立開啟，也能被 `index.html` 以 iframe 載入。

## 4. CI/CD：新筆記自動變成新頁籤

流程分兩段，確保「推上筆記就有新頁籤」，同時保留人工審閱互動頁的機會：

1. **部署（`deploy.yml`）**：push 到 `master` 且變更了 `notes/**`、`site/**` 或 `scripts/**` 時執行。
   - 執行 `npm run build`（`node scripts/build-manifest.mjs`），讀取 `notes/` 中所有非底線開頭的 `week_NN.md` 的 frontmatter，產生 `weeks.json`（欄位：`week`、`title`、`date`、`note`、`page`、`hasPage`）。
   - 把 `site/`、`notes/` 與 `weeks.json` 組成 `_site/`，使用 `actions/deploy-pages` 部署。`weeks.json` 與 `_site/` 不進版控。
   - 若某週還沒有互動頁（`hasPage: false`），外殼直接用 marked 渲染該週筆記，並標示「互動版製作中」。這樣新筆記一推上去，新頁籤就會出現。
2. **產生互動頁（在本機用 Claude Code，不需要 API key）**：互動頁由成員在自己電腦上的 Claude Code 產生，CI 不呼叫 Claude。
   - 執行 `npm run missing-pages` 可列出還沒有互動頁的週次。
   - 在 repo 根目錄開啟 Claude Code，輸入 `/new-week N`（或直接說「依 CLAUDE.md 產生第 N 週互動頁」）。
   - Claude 讀取 `notes/week_NN.md`，依本檔第 2、3 節產生 `site/weeks/week-NN.html`，在本機建置預覽後，開新分支、commit 並推上去、開 PR。
   - 合併到 `master` 後由部署流程上線。在互動頁完成前，新筆記已經以 markdown 備援版出現在新頁籤。
   - 筆記內容大幅修改時，同樣在本機請 Claude「更新第 N 週互動頁」。

## 5. 工作方式

- 不直接推到 `master`，所有改動以 PR 提出，PR 說明要寫「改了什麼、怎麼預覽」。
- 改動網頁後，在本機執行 `npm run build` 再用 `npx serve _site` 預覽，確認頁籤、互動與深色模式都正常。
- 不修改他人筆記的內容；發現筆記有錯誤或不清楚，在 PR 說明中指出並建議修改。

## 6. 持續改善 repo

隨時可以主動建議讓這個 repo 更好的方法，例如：

- 筆記範本、命名或 frontmatter 的改進。
- 新的互動元件類型，或可跨週重用的元件（放進 `site/assets/app.js`）。
- CI 的檢查（連結檢查、markdown lint、HTML 驗證、Lighthouse 可及性分數）。
- 讀書會流程（例如每週主題清單、討論題、跨週概念的連結）。

建議以 PR 說明末尾的「改善建議」段落或獨立 issue 提出，簡述問題、做法與成本，由成員決定是否採用。
