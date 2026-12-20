/* =========================================================
   系統設計讀書會：共用 JS
   - SD.initShell()：外殼 index.html（週頁籤、iframe、主題）
   - SD.initWeek()：每週互動頁（目錄、捲動定位、Mermaid、複製程式碼、進度）
   純原生 JS，不需建置工具。
   ========================================================= */
(function () {
  "use strict";

  const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs";
  const MARKED_URL = "https://cdn.jsdelivr.net/npm/marked@18.4.2/lib/marked.esm.js";
  const THEME_KEY = "sd-theme"; // auto | light | dark
  // CDN 版本已鎖定（CLAUDE.md 要求）；升級時請一併實測 Mermaid 與筆記備援渲染

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") node.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, "");
      else if (v !== false && v != null) node.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  /* ---------- 主題 ---------- */
  function getTheme() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch { return "auto"; } }
  function applyTheme(t) {
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  }
  function isDark() {
    const t = document.documentElement.dataset.theme;
    if (t) return t === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  applyTheme(getTheme());

  /* ---------- 分段控制：滑動指示塊 ---------- */
  function segmented(container, onChange) {
    let thumb = $(".seg-thumb", container);
    if (!thumb) { thumb = el("span", { class: "seg-thumb", "aria-hidden": "true" }); container.prepend(thumb); }
    const buttons = () => $$("button", container);
    function move(btn, animate = true) {
      if (!btn) return;
      if (!animate) thumb.style.transition = "none";
      // 用 getBoundingClientRect 取得含小數的寬度與位置，避免 offsetWidth 取整造成 0.x px 的不切齊
      const b = btn.getBoundingClientRect(), c = container.getBoundingClientRect();
      thumb.style.width = b.width + "px";
      thumb.style.transform = `translateX(${b.left - c.left - container.clientLeft + container.scrollLeft}px)`;
      if (!animate) { thumb.offsetHeight; thumb.style.transition = ""; }
    }
    function select(btn, fire = true, animate = true) {
      buttons().forEach((b) => { b.setAttribute("aria-selected", b === btn ? "true" : "false"); b.classList.toggle("active", b === btn); });
      move(btn, animate);
      if (fire && onChange) onChange(btn.dataset.value, btn);
    }
    container.setAttribute("role", "tablist");
    buttons().forEach((b) => { b.setAttribute("role", "tab"); b.addEventListener("click", () => select(b)); });
    // 下一個影格才決定初始選項：若建立後已經被 select() 選過（例如外殼依網址選了第 2 週），就保留那個選擇
    requestAnimationFrame(() => {
      const initial = buttons().find((b) => b.classList.contains("active"))
        || buttons().find((b) => b.getAttribute("aria-selected") === "true") || buttons()[0];
      select(initial, false, false);
    });
    // 字型載入或尺寸改變後重新量測，避免指示塊與按鈕錯位
    const remeasure = () => move(buttons().find((b) => b.classList.contains("active")), false);
    window.addEventListener("resize", remeasure);
    if (document.fonts?.ready) document.fonts.ready.then(remeasure);
    if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(container);
    return {
      select: (value, fire = true) => { const b = buttons().find((x) => x.dataset.value === String(value)); if (b) select(b, fire); },
      refresh: () => move(buttons().find((b) => b.classList.contains("active")), false),
    };
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg, ms = 2200) {
    let t = $(".toast");
    if (!t) { t = el("div", { class: "toast", role: "status", "aria-live": "polite" }); document.body.append(t); }
    t.textContent = msg;
    requestAnimationFrame(() => t.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }

  /* ---------- Mermaid ---------- */
  let mermaidMod = null;
  let mermaidQueue = Promise.resolve();
  // 依序渲染，避免切換主題時與初次渲染同時進行
  function renderMermaid(root = document) {
    mermaidQueue = mermaidQueue.then(() => doRenderMermaid(root));
    return mermaidQueue;
  }
  async function doRenderMermaid(root) {
    const nodes = $$(".mermaid", root);
    if (!nodes.length) return;
    nodes.forEach((n) => { if (!n.dataset.src) n.dataset.src = n.textContent.trim(); });
    try {
      if (!mermaidMod) mermaidMod = (await import(MERMAID_URL)).default;
      const dark = isDark();
      mermaidMod.initialize({
        startOnLoad: false,
        theme: dark ? "dark" : "default",
        fontFamily: getComputedStyle(document.body).fontFamily,
        themeVariables: dark
          ? { primaryColor: "#2c2c2e", primaryBorderColor: "#0a84ff", lineColor: "#8e8e93", actorBkg: "#2c2c2e", actorBorder: "#0a84ff", noteBkgColor: "#3a3a3c", noteTextColor: "#f5f5f7" }
          : { primaryColor: "#f5f5f7", primaryBorderColor: "#007aff", lineColor: "#8e8e93", actorBkg: "#ffffff", actorBorder: "#007aff", noteBkgColor: "#fff8e1", noteTextColor: "#1d1d1f" },
        sequence: { useMaxWidth: true, mirrorActors: false },
      });
      for (const n of nodes) {
        n.removeAttribute("data-processed");
        n.innerHTML = "";
        n.textContent = n.dataset.src;
      }
      await mermaidMod.run({ nodes });
      nodes.forEach((n) => n.classList.add("rendered"));
    } catch (err) {
      console.warn("Mermaid 載入失敗，改顯示原始碼", err);
      nodes.forEach((n) => { n.innerHTML = ""; n.append(el("pre", {}, n.dataset.src)); n.classList.add("rendered"); });
    }
  }

  /* ---------- 程式碼複製按鈕 ---------- */
  function addCopyButtons(root = document) {
    $$("pre", root).forEach((pre) => {
      if (pre.closest(".mermaid") || $(".copy-btn", pre)) return;
      const btn = el("button", { class: "btn copy-btn", type: "button" }, "複製");
      btn.addEventListener("click", async () => {
        const code = $("code", pre)?.innerText ?? pre.innerText.replace(/複製$/, "");
        try { await navigator.clipboard.writeText(code); btn.textContent = "已複製 ✓"; }
        catch { btn.textContent = "無法複製"; }
        setTimeout(() => (btn.textContent = "複製"), 1500);
      });
      pre.append(btn);
    });
  }

  /* ---------- 進場動畫 ---------- */
  function revealOnScroll(root = document) {
    const items = $$(".reveal", root);
    if (!("IntersectionObserver" in window)) { items.forEach((i) => i.classList.add("in")); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach((i) => io.observe(i));
  }

  /* ---------- 互動頁共用小工具 ---------- */
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 在紀錄框加一行編號說明；kind 可為 "good"、"bad"
  function logTo(box, text, kind = "") {
    const n = box.children.length + 1;
    box.append(el("div", { class: kind }, el("b", {}, String(n)), el("span", {}, text)));
    box.scrollTop = box.scrollHeight;
  }

  // 讓一個 .packet 從 from 元素飛到 to 元素（兩者都在 stage 內）；尊重 prefers-reduced-motion
  async function fly(stage, label, from, to, { cls = "", ms = 600 } = {}) {
    const d = reducedMotion() ? 0 : ms;
    const center = (node) => {
      const r = node.getBoundingClientRect(), s = stage.getBoundingClientRect();
      return [r.left - s.left + r.width / 2, r.top - s.top + r.height / 2];
    };
    const p = el("div", { class: `packet show ${cls}`, "aria-hidden": "true" }, label);
    const [x0, y0] = center(from), [x1, y1] = center(to);
    Object.assign(p.style, { left: x0 + "px", top: y0 + "px", transition: "none" });
    stage.append(p);
    p.offsetHeight;
    p.style.transition = `left ${d}ms var(--ease), top ${d}ms var(--ease)`;
    Object.assign(p.style, { left: x1 + "px", top: y1 + "px" });
    await sleep(d + 30);
    p.remove();
  }

  // 可收合的關鍵結論清單：items = [[標題, 說明], ...]
  function takeaways(root, items) {
    items.forEach(([t, d], i) => root.append(el("details", {}, el("summary", {}, el("span", { class: "n" }, i + 1), t), el("div", {}, d))));
  }

  // 期末測驗：items = [{ q, o: [選項], a: 正確索引, why }]；作答紀錄存在 localStorage
  function finalQuiz({ root, scoreEl, resetBtn, items, key }) {
    function build() {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch {}
      root.replaceChildren();
      const score = () => {
        const s = Object.entries(saved).filter(([i, v]) => items[i].a === v).length;
        scoreEl.textContent = `${s} / ${items.length}`;
        if (Object.keys(saved).length === items.length && s === items.length) toast("🏆 全對！");
      };
      items.forEach((it, qi) => {
        const box = el("div", { class: "q-item" }, el("div", { class: "q-text" }, `${qi + 1}. ${it.q}`));
        const row = el("div", { class: "btn-row" });
        const answer = (oi, silent) => {
          $$(".btn", row).forEach((x, xi) => { x.classList.toggle("picked", xi === oi); x.disabled = true; });
          const right = oi === it.a;
          box.classList.add(right ? "correct" : "wrong");
          box.append(el("div", { class: "q-ans" }, (right ? "✅ 正確。" : `❌ 正確答案：${it.o[it.a]}。`) + it.why));
          saved[qi] = oi;
          try { localStorage.setItem(key, JSON.stringify(saved)); } catch {}
          if (!silent) score();
        };
        it.o.forEach((o, oi) => { const b = el("button", { class: "btn", type: "button" }, o); b.addEventListener("click", () => answer(oi)); row.append(b); });
        box.append(row); root.append(box);
        if (saved[qi] != null) answer(saved[qi], true);
      });
      score();
    }
    resetBtn?.addEventListener("click", () => { try { localStorage.removeItem(key); } catch {} build(); });
    build();
  }

  /* ---------- 每週頁：目錄捲動定位 + 已讀進度 ---------- */
  function initWeek(opts = {}) {
    const weekId = opts.id || document.body.dataset.week || location.pathname;
    const storeKey = `sd-progress:${weekId}`;

    // 側邊欄目錄高亮
    const links = $$(".sidebar nav a[href^='#']");
    const targets = links.map((a) => document.getElementById(a.getAttribute("href").slice(1))).filter(Boolean);
    if ("IntersectionObserver" in window && targets.length) {
      const visible = new Map();
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => visible.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null));
        let best = null;
        for (const t of targets) { const v = visible.get(t.id); if (v != null) { best = t.id; break; } }
        if (best) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + best));
      }, { rootMargin: "0px 0px -70% 0px" });
      targets.forEach((t) => io.observe(t));
    }
    links.forEach((a) => a.addEventListener("click", (ev) => {
      const t = document.getElementById(a.getAttribute("href").slice(1));
      if (t) { ev.preventDefault(); t.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }));

    // 已讀勾選
    let state = {};
    try { state = JSON.parse(localStorage.getItem(storeKey) || "{}"); } catch {}
    const checks = $$(".done-check input");
    const bar = $(".progress-box .progress-bar > i");
    const label = $(".progress-box [data-progress-text]");
    function update() {
      const done = checks.filter((c) => c.checked).length;
      if (bar) bar.style.width = checks.length ? (done / checks.length) * 100 + "%" : "0";
      if (label) label.textContent = `已讀 ${done} / ${checks.length} 章`;
    }
    checks.forEach((c) => {
      c.checked = !!state[c.name];
      c.addEventListener("change", () => {
        state[c.name] = c.checked;
        try { localStorage.setItem(storeKey, JSON.stringify(state)); } catch {}
        update();
        if (c.checked && checks.every((x) => x.checked)) toast("🎉 本週全部讀完了！");
      });
    });
    update();

    addCopyButtons();
    revealOnScroll();
    renderMermaid();

    // 外殼切換主題時同步
    window.addEventListener("message", (e) => {
      if (e.data && e.data.type === "sd-theme") {
        const before = isDark();
        applyTheme(e.data.theme);
        if (isDark() !== before) renderMermaid();
      }
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (getTheme() === "auto") renderMermaid(); });
  }

  /* ---------- 外殼：週頁籤 ---------- */
  // weeks.json 在部署時由 scripts/build-manifest.mjs 產生；本機直接開檔或尚未建置時，用這份預設清單。
  const FALLBACK_WEEKS = [
    { week: 1, title: "System Design Basics：主題整理", note: "notes/week_01.md", page: "weeks/week-01.html", hasPage: true },
    { week: 2, title: "Database Replication：主從複製、容錯與 Sharding", note: "notes/week_02.md", page: "weeks/week-02.html", hasPage: true },
  ];

  async function loadManifest() {
    try {
      const res = await fetch("weeks.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.weeks;
      if (!Array.isArray(list) || !list.length) throw new Error("empty");
      return list.slice().sort((a, b) => a.week - b.week);
    } catch {
      return FALLBACK_WEEKS;
    }
  }

  function stripFrontmatter(md) {
    return md.replace(/^\uFEFF?---\s*\n[\s\S]*?\n---\s*\n/, "");
  }

  async function renderNoteFallback(entry, mount) {
    mount.innerHTML = "";
    const wrap = el("div", { class: "md-fallback" },
      el("div", { class: "empty-state" }, el("div", {}, el("div", { class: "spinner" }), "讀取筆記中…")));
    mount.append(wrap);
    try {
      let res = await fetch(entry.note);
      if (!res.ok) res = await fetch("../" + entry.note); // 直接預覽 site/ 時，筆記在上一層
      if (!res.ok) throw new Error(res.status);
      const md = stripFrontmatter(await res.text());
      const { marked } = await import(MARKED_URL);
      const html = marked.parse(md);
      // 筆記內容來自 repo 成員；仍移除 script 以免意外執行
      const tpl = document.createElement("template");
      tpl.innerHTML = html;
      $$("script, iframe, object, embed", tpl.content).forEach((n) => n.remove());
      $$("*", tpl.content).forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }));
      $$("pre > code.language-mermaid", tpl.content).forEach((code) => {
        const box = el("div", { class: "mermaid-box" }, el("div", { class: "mermaid" }, code.textContent));
        code.parentElement.replaceWith(box);
      });
      wrap.innerHTML = "";
      wrap.append(el("article", {}, el("span", { class: "wip" }, "互動版製作中 · 以下為筆記原文"), tpl.content));
      $$("table", wrap).forEach((t) => t.replaceWith(el("div", { class: "table-wrap" }, t.cloneNode(true))));
      addCopyButtons(wrap);
      renderMermaid(wrap);
    } catch (err) {
      wrap.innerHTML = "";
      wrap.append(el("div", { class: "empty-state" }, el("div", {}, el("p", {}, "找不到這週的筆記。"), el("p", { style: { fontSize: "13px" } }, entry.note))));
    }
  }

  async function initShell() {
    const tabsEl = $("#week-tabs");
    const mount = $("#week-mount");
    const themeEl = $("#theme-seg");
    const weeks = await loadManifest();

    tabsEl.innerHTML = "";
    weeks.forEach((w) => {
      tabsEl.append(el("button", { type: "button", "data-value": String(w.week), title: w.title || "" },
        `第 ${w.week} 週`, w.hasPage ? null : el("span", { class: "badge-soon" }, "筆記")));
    });

    let current = null;
    function show(weekNum) {
      const entry = weeks.find((w) => String(w.week) === String(weekNum)) || weeks[weeks.length - 1];
      if (!entry || current === entry.week) return;
      current = entry.week;
      if (location.hash !== `#week-${entry.week}`) history.replaceState(null, "", `#week-${entry.week}`);
      $("#week-subtitle").textContent = entry.title || `第 ${entry.week} 週`;
      document.title = `第 ${entry.week} 週 · 系統設計讀書會`;
      seg.select(entry.week, false);
      mount.innerHTML = "";
      if (entry.hasPage && entry.page) {
        const frame = el("iframe", { src: entry.page, title: `第 ${entry.week} 週互動頁` });
        frame.addEventListener("load", () => frame.contentWindow?.postMessage({ type: "sd-theme", theme: getTheme() }, "*"));
        mount.append(frame);
      } else {
        renderNoteFallback(entry, mount);
      }
    }

    const seg = segmented(tabsEl, (v) => show(v));
    const fromHash = () => (location.hash.match(/^#week-(\d+)/) || [])[1];
    window.addEventListener("hashchange", () => show(fromHash()));
    show(fromHash() || weeks[weeks.length - 1].week);

    // 主題切換（自動／淺色／深色）
    if (themeEl) {
      const tseg = segmented(themeEl, (v) => {
        try { localStorage.setItem(THEME_KEY, v); } catch {}
        applyTheme(v);
        const f = $("iframe", mount);
        f?.contentWindow?.postMessage({ type: "sd-theme", theme: v }, "*");
        if (!f) renderMermaid(mount);
      });
      tseg.select(getTheme(), false);
    }
  }

  window.SD = { $, $$, el, sleep, segmented, toast, renderMermaid, addCopyButtons, revealOnScroll, initWeek, initShell, isDark, applyTheme, reducedMotion, logTo, fly, takeaways, finalQuiz };
})();
