# 系統設計讀書會

一起讀系統設計、一起寫筆記的讀書會。每週一份 Markdown 筆記，推上 `master` 後會自動轉成互動網頁。

**網站：** <https://milanochuang.github.io/system-design-learning/>（GitHub Pages 啟用後生效）

## 讀書會進度

| 週次 | 主題 | 日期 | 筆記 |
| --- | --- | --- | --- |
| 1 | 單機架構與 DNS、SQL vs NoSQL、Transaction／ACID | 2026-12-10 | [week_01.md](notes/week_01.md) |
| 2 | Database Replication：主從複製、Failover、Replication lag、Sharding | 2026-12-17 | [week_02.md](notes/week_02.md) |
| 3 | 快取（Caching）：讀寫策略、TTL、LRU 與案例 | 待確認 | [week_03.md](notes/week_03.md) |

> 新增筆記時，請在上表加一列。

## 資料夾結構

```text
.
├── notes/              # 每週筆記
│   ├── _template.md    # 新筆記範本（底線開頭的檔案不會變成網頁）
│   ├── week_01.md
│   ├── week_02.md
│   └── week_03.md
├── .github/workflows/  # CI：格式檢查、失效連結檢查、網站部署
├── .markdownlint-cli2.jsonc
├── lychee.toml
└── README.md
```

## 如何新增一週筆記

1. 複製範本：`cp notes/_template.md notes/week_02.md`。檔名一律是 `week_` 加兩位數週次，例如 `week_02.md`、`week_10.md`。
2. 填寫開頭的 frontmatter：

   | 欄位 | 必填 | 說明 |
   | --- | --- | --- |
   | `week` | 是 | 週次，整數，網站依此排序頁籤 |
   | `title` | 是 | 本週主題 |
   | `date` | 是 | 讀書會日期，`YYYY-MM-DD` |
   | `authors` | 是 | 作者的 GitHub 帳號清單 |
   | `tags` | 是 | 主題標籤清單 |
   | `source` | 否 | 原始資料或對話連結 |

3. 撰寫內容。可以使用表格、程式碼區塊與 Mermaid 圖（GitHub 會直接顯示；互動網頁會改畫成 SVG）。
4. **引用 ChatGPT 等分享連結時，請把重點原文整理進筆記。** 分享連結可能失效或需要登入，筆記本身要能獨立閱讀。
5. 在本機檢查格式（選做）：`npx markdownlint-cli2`，可加 `--fix` 自動修正。
6. 開 Pull Request 到 `master`，CI 通過後合併，網站會自動新增這一週的頁籤。

## 自動檢查

每次 push 或開 PR 時，GitHub Actions 會執行：

- **Markdown 格式**：[markdownlint-cli2](https://github.com/DavidAnson/markdownlint-cli2)，規則在 `.markdownlint-cli2.jsonc`。中文長段落不受行長限制。
- **失效連結**：[lychee](https://lychee.cli.rs/)，設定在 `lychee.toml`。另外每週一自動檢查一次外部連結。ChatGPT 分享連結會擋自動化請求，所以不檢查。
