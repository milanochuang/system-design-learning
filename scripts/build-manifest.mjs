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
//   - 筆記：notes/week_NN.md（也接受不補零與根目錄的 week_N.md，方便過渡期）
//   - 底線開頭的檔案（例如 notes/_template.md）是範本，略過
//   - week/title 取自 YAML frontmatter；沒有時，week 取檔名數字、title 取第一個 # 標題
//   - 互動頁：site/weeks/week-NN.html（也接受 week-N.html）；都不存在時 hasPage=false，外殼會用 marked 渲染筆記

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOTES_DIR = 'notes';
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
  // 根目錄先掃，notes/ 後掃，同一週以 notes/ 為準
  for (const dir of ['.', NOTES_DIR]) {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) continue;
    for (const file of readdirSync(abs)) {
      if (file.startsWith('_')) continue;
      const m = file.match(NOTE_RE);
      if (!m) continue;
      found.set(`${dir}/${file}`, { rel: dir === '.' ? file : `${dir}/${file}`, file, fileWeek: Number(m[1]) });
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
      note: `notes/${note.file}`, // 相對於網站根目錄；部署時 notes/ 會被複製進去
      page: existing || candidates[0],
      hasPage: Boolean(existing),
    };
    if (data.date) entry.date = data.date;
    if (data.authors) entry.authors = [].concat(data.authors);
    if (data.tags) entry.tags = [].concat(data.tags);
    entry.source = note.rel; // repo 內的原始路徑，供 workflow 與除錯用

    const prev = byWeek.get(week);
    if (prev && prev.source.startsWith(`${NOTES_DIR}/`) && !note.rel.startsWith(`${NOTES_DIR}/`)) continue;
    if (prev && prev.source.startsWith(`${NOTES_DIR}/`)) {
      console.warn(`⚠️  第 ${week} 週有兩份筆記：${prev.source}、${note.rel}；使用後者`);
    }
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
  mkdirSync(join(out, 'notes'), { recursive: true });
  // 筆記資料夾整個複製（含圖片等相對引用的資源），範本檔除外
  if (existsSync(join(ROOT, NOTES_DIR))) {
    cpSync(join(ROOT, NOTES_DIR), join(out, 'notes'), { recursive: true, filter: (src) => !/[\\/]_[^\\/]*$/.test(src) });
  }
  // 過渡期：根目錄的 week_N.md 也複製進 notes/
  for (const e of entries) if (!e.source.startsWith(`${NOTES_DIR}/`)) cpSync(join(ROOT, e.source), join(out, e.note));
  writeFileSync(join(out, 'weeks.json'), manifest);
  writeFileSync(join(out, '.nojekyll'), '');
  console.log(`✅ ${dist}/：${summary}`);
}
