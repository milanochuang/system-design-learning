#!/usr/bin/env node
// 掃描週筆記，產生網站的 weeks.json；可選擇組裝部署目錄。零依賴，Node 18+。
//
// 用法：
//   node scripts/build-manifest.mjs                 # 組裝部署目錄 _site/：site/ + notes/ + weeks.json
//   node scripts/build-manifest.mjs --dist out      # 指定其他輸出目錄
//   node scripts/build-manifest.mjs --site          # 只把 weeks.json 寫進 site/（直接預覽 site/ 用，已 gitignore）
//   node scripts/build-manifest.mjs --missing       # 只輸出「有筆記但沒有互動頁」的週次（JSON 陣列），給 new-week workflow 用
//
// 規則（與 CLAUDE.md 一致）：
//   - 筆記：markdown/week_N.md 或 notes/week_NN.md（補零與否皆可；也接受根目錄）
//   - 底線開頭的檔案（例如 notes/_template.md）是範本，略過
//   - week/title 取自 YAML frontmatter；沒有時，week 取檔名數字、title 取第一個 # 標題
//   - 互動頁：site/weeks/week-NN.html（也接受 week-N.html）；都不存在時 hasPage=false，外殼會用 marked 渲染筆記

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// 筆記資料夾：markdown/（目前 repo 使用）與 notes/ 都支援；同一週兩邊都有時，以清單後面的為準
const NOTE_DIRS = ['markdown', 'notes'];
const SITE_DIR = 'site';
const NOTE_RE = /^week_(\d+)\.md$/i;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const pad = (n) => String(n).padStart(2, '0');

// 極簡 YAML frontmatter 解析：支援 key: value、key: [a, b]、以及 "- item" 清單。
export function parseFrontmatter(text) {
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { data: {}, body: text };
  const data = {};
  let listKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim()) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) {
      data[listKey].push(unquote(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value === '') {
      data[key] = [];
      listKey = key;
    } else if (/^\[.*\]$/.test(value)) {
      data[key] = value.slice(1, -1).split(',').map((s) => unquote(s)).filter(Boolean);
      listKey = null;
    } else {
      data[key] = unquote(value);
      listKey = null;
    }
  }
  return { data, body: text.slice(m[0].length) };
}

function unquote(s) {
  s = s.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
}

function findNotes() {
  const found = new Map(); // week -> { path, file }
  // 根目錄先掃，筆記資料夾後掃，同一週以後掃到的為準
  for (const dir of ['.', ...NOTE_DIRS]) {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) continue;
    for (const file of readdirSync(abs)) {
      if (file.startsWith('_')) continue;
      const m = file.match(NOTE_RE);
      if (!m) continue;
      found.set(`${dir}/${file}`, { rel: dir === '.' ? file : `${dir}/${file}`, dir, file, fileWeek: Number(m[1]) });
    }
  }
  return [...found.values()];
}

function buildEntries() {
  const byWeek = new Map();
  for (const note of findNotes()) {
    const text = readFileSync(join(ROOT, note.rel), 'utf8');
    const { data, body } = parseFrontmatter(text);
    const week = Number.parseInt(data.week, 10) || note.fileWeek;
    const heading = body.match(/^#\s+(.+?)\s*#*\s*$/m);
    const title = (data.title || (heading && heading[1]) || `第 ${week} 週`).trim();

    const candidates = [`weeks/week-${pad(week)}.html`, `weeks/week-${week}.html`];
    const existing = candidates.find((p) => existsSync(join(ROOT, SITE_DIR, p)));

    const entry = {
      week,
      title,
      note: `${note.dir === '.' ? 'notes' : note.dir}/${note.file}`, // 相對於網站根目錄；部署時筆記資料夾會被複製進去
      page: existing || candidates[0],
      hasPage: Boolean(existing),
    };
    if (data.date) entry.date = data.date;
    if (data.authors) entry.authors = [].concat(data.authors);
    if (data.tags) entry.tags = [].concat(data.tags);
    entry.source = note.rel; // repo 內的原始路徑，供 workflow 與除錯用

    const prev = byWeek.get(week);
    if (prev) console.warn(`⚠️  第 ${week} 週有兩份筆記：${prev.source}、${note.rel}；使用後者`);
    byWeek.set(week, entry);
  }
  return [...byWeek.values()].sort((a, b) => a.week - b.week);
}

const entries = buildEntries();

if (flag('--missing')) {
  process.stdout.write(JSON.stringify(entries.filter((e) => !e.hasPage).map((e) => ({ week: e.week, title: e.title, source: e.source, page: `site/${e.page}` }))) + '\n');
  process.exit(0);
}

const manifest = JSON.stringify(entries.map(({ source, ...rest }) => rest), null, 2) + '\n';
const summary = `${entries.length} 週（${entries.map((e) => `${e.week}${e.hasPage ? '★' : ''}`).join('、') || '無'}；★ = 有互動頁）`;

// --site：把 weeks.json 寫進 site/，方便直接用靜態伺服器預覽 site/（此檔已 gitignore）
if (flag('--site')) {
  writeFileSync(join(ROOT, SITE_DIR, 'weeks.json'), manifest);
  console.log(`✅ site/weeks.json：${summary}`);
}

const dist = option('--dist') ?? (flag('--site') ? undefined : '_site');
if (dist) {
  const out = resolve(ROOT, dist);
  if (!existsSync(join(ROOT, SITE_DIR, 'index.html'))) {
    console.error('❌ 缺少 site/index.html（網站外殼），無法組裝部署目錄');
    process.exit(1);
  }
  rmSync(out, { recursive: true, force: true });
  cpSync(join(ROOT, SITE_DIR), out, { recursive: true, filter: (src) => !src.endsWith('/weeks.json') });
  // 筆記資料夾整個複製（含圖片等相對引用的資源），範本檔與 PDF 等大檔除外
  for (const dir of NOTE_DIRS) {
    if (!existsSync(join(ROOT, dir))) continue;
    cpSync(join(ROOT, dir), join(out, dir), { recursive: true, filter: (src) => !/[\\/]_[^\\/]*$/.test(src) && !/\.pdf$/i.test(src) });
  }
  // 根目錄的 week_N.md 複製到 notes/
  for (const e of entries) if (e.source !== e.note) { mkdirSync(dirname(join(out, e.note)), { recursive: true }); cpSync(join(ROOT, e.source), join(out, e.note)); }
  // 快取版本號：GitHub Pages 會讓瀏覽器快取檔案約 10 分鐘，部署後可能還拿到舊的 CSS／JS。
  // 依內容雜湊在引用處加上 ?v=，內容一變網址就變，瀏覽器會立刻抓新版。
  const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const assetVer = {};
  for (const f of ['macos.css', 'app.js']) {
    const fp = join(out, 'assets', f);
    if (existsSync(fp)) assetVer[f] = hash(readFileSync(fp));
  }
  const htmlFiles = ['index.html', ...(existsSync(join(out, 'weeks')) ? readdirSync(join(out, 'weeks')).filter((f) => f.endsWith('.html')).map((f) => `weeks/${f}`) : [])];
  const pageVer = {};
  for (const rel of htmlFiles) {
    const fp = join(out, rel);
    let html = readFileSync(fp, 'utf8');
    for (const [f, v] of Object.entries(assetVer)) html = html.replaceAll(`assets/${f}"`, `assets/${f}?v=${v}"`);
    writeFileSync(fp, html);
    pageVer[rel] = hash(html);
  }
  const deployed = entries.map(({ source, ...rest }) => (rest.hasPage && pageVer[rest.page] ? { ...rest, page: `${rest.page}?v=${pageVer[rest.page]}` } : rest));
  writeFileSync(join(out, 'weeks.json'), JSON.stringify(deployed, null, 2) + '\n');
  writeFileSync(join(out, '.nojekyll'), '');
  console.log(`✅ ${dist}/：${summary}`);
}
