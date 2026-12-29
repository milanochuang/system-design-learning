---
description: 依 CLAUDE.md 為第 N 週筆記產生互動網頁並開 PR
argument-hint: <週次，例如 2>
---

# 產生第 $ARGUMENTS 週互動網頁

請為第 $ARGUMENTS 週產生互動網頁：

1. 讀取 `CLAUDE.md` 的全部規範，以及 `notes/` 中 frontmatter `week` 為 $ARGUMENTS 的筆記。
2. 參考既有的 `site/weeks/` 頁面與 `site/assets/` 共用元件，保持一致的 macOS 設計語言；可重用的元件放進 `site/assets/`。
3. 產生（或更新）`site/weeks/week-NN.html`（NN 為兩位數補零），每個主要章節至少一個互動元件，結尾附自我測驗。筆記裡的 Mermaid 圖要依 CLAUDE.md「圖表」規範改畫成 inline SVG。
4. 執行 `npm run build`，用 `npx serve _site` 預覽，確認頁籤、互動、深色模式與手機寬度都正常。
5. 從最新的 `master` 開新分支 `week-NN-page`，commit、推上 GitHub 並開 PR，PR 說明列出每個章節用了什麼互動，以及「改善建議」。
