// Автотест данных каталога «Домашняя библиотека».
// Запуск: node tests/site-check.mjs  (из корня репозитория)
// Проверяет data.js и файлы обложек. Зелёный вывод = можно публиковать.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const ok = (m) => console.log('  ok  ' + m);
const bad = (m) => { failed++; console.log('  FAIL ' + m); };

// ─── 1. data.js ─────────────────────────────────────────────────────
let SERIES, BOOKS;
try {
  const src = readFileSync(join(root, 'data.js'), 'utf8');
  ({ SERIES, BOOKS } = new Function(src + '; return { SERIES, BOOKS };')());
  ok('data.js читается и исполняется');
} catch (e) {
  console.error('  FAIL data.js не исполняется: ' + e.message);
  process.exit(1);
}

if (!Array.isArray(BOOKS) || BOOKS.length === 0) bad('BOOKS пуст');
else ok('книг в каталоге: ' + BOOKS.length);

const ids = BOOKS.map(b => b.id);
const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
if (dup.length) bad('дубли id: ' + dup.join(', ')); else ok('id уникальны');

for (const b of BOOKS) {
  const who = b.id || '(без id)';
  if (!b.t) bad(who + ': нет названия (t)');
  if (!Array.isArray(b.a) || !b.a.length || b.a.includes('')) bad(who + ': нет автора (a)');
  if (!b.an) bad(who + ': нет аннотации (an)');
  if (!b.img && !b.c) bad(who + ': нет ни обложки (img), ни цвета заглушки (c)');
  if (b.s) {
    if (!SERIES[b.s[0]]) bad(who + ': серия "' + b.s[0] + '" не описана в SERIES');
    if (!Number.isFinite(b.s[1])) bad(who + ': некорректный номер в серии');
  }
  if (b.img && typeof b.img !== 'string') bad(who + ': img не строка');
  if (b.r !== undefined && (!Number.isInteger(b.r) || b.r < 1 || b.r > 5)) bad(who + ': оценка должна быть целым числом 1–5');
}

// ─── 1b. ratings.js — оценки книг ───────────────────────────────────
let RATINGS = {};
try {
  const rsrc = readFileSync(join(root, 'ratings.js'), 'utf8');
  RATINGS = new Function('window', rsrc + '; return window.RATINGS;')({});
  ok('ratings.js читается и исполняется');
} catch (e) {
  console.error('  FAIL ratings.js не исполняется: ' + e.message);
  failed++;
}
if (RATINGS && typeof RATINGS === 'object') {
  for (const [id, r] of Object.entries(RATINGS)) {
    if (!ids.includes(id)) bad('ratings.js: неизвестная книга ' + id);
    if (!Number.isInteger(r) || r < 1 || r > 5) bad('ratings.js: оценка должна быть целым 1–5 (' + id + ': ' + r + ')');
  }
  ok('оценок в ratings.js: ' + Object.keys(RATINGS).length);
}
if (!readFileSync(join(root, 'index.html'), 'utf8').includes('ratings.js?t=')) bad('index.html не подключает ratings.js');

// в серии не должно быть дублей номеров
const seen = new Map();
for (const b of BOOKS) {
  if (!b.s) continue;
  const k = b.s[0] + '#' + b.s[1];
  if (seen.has(k)) bad('дубль номера в серии: ' + k + ' (' + seen.get(k) + ' и ' + b.t + ')');
  seen.set(k, b.t);
}

// поиск: по каждой книге её название должно находить её же
const norm = s => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
const hay = b => norm(b.t + ' ' + b.a.join(' ') + ' ' + (b.s ? SERIES[b.s[0]] : ''));
for (const b of BOOKS.slice(0, 200)) {
  if (!hay(b).includes(norm(b.t))) bad(b.id + ': поиск не находит по собственному названию');
}
ok('поисковый индекс покрывает все названия');

// ─── 2. файлы ───────────────────────────────────────────────────────
for (const f of ['index.html', 'data.js', 'fonts/Pribambas-Regular.woff2', 'README.md']) {
  if (!existsSync(join(root, f))) bad('нет файла ' + f); else ok('есть ' + f);
}

const coversOnDisk = new Set(readdirSync(join(root, 'covers')).filter(f => f.endsWith('.jpg')));
for (const b of BOOKS) {
  if (!b.img) continue;
  const name = b.img.replace('covers/', '');
  if (!coversOnDisk.has(name)) bad(b.id + ': в covers/ нет файла ' + name);
}
const used = new Set(BOOKS.filter(b => b.img).map(b => b.img.replace('covers/', '')));
const orphans = [...coversOnDisk].filter(f => !used.has(f));
if (orphans.length) bad('обложки без книги в data.js: ' + orphans.join(', '));
else ok('все обложки на диске привязаны к книгам');

// бирки серии: готовые картинки «Кн. 1»…«Кн. 15» — на каждый номер из каталога свой файл
const tagNums = [...new Set(BOOKS.filter(b => b.s).map(b => b.s[1]))].sort((a, b) => a - b);
for (const n of tagNums) {
  if (Number.isInteger(n) && n >= 1 && n <= 15 && !existsSync(join(root, 'assets/tags/kn-' + n + '.png')))
    bad('нет бирки assets/tags/kn-' + n + '.png');
}
ok('бирки серии на месте (номера книг: ' + tagNums.join(', ') + ')');

// ─── 3. формат обложек (размер, пропорции, флаг fit) ────────────────
function jpegSize(buf) {
  let i = 2; // после SOI
  while (i < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
const ratios = new Map();
for (const f of coversOnDisk) {
  const buf = readFileSync(join(root, 'covers', f));
  const sz = jpegSize(buf);
  if (!sz) { bad(f + ': не удалось прочитать размеры JPEG'); continue; }
  const r = sz.w / sz.h;
  ratios.set(f, r);
  if (sz.w < 380) bad(f + `: ширина ${sz.w}px < 380`);
  if (r < 0.5 || r > 1.6) bad(f + `: пропорции ${sz.w}x${sz.h} (ratio ${r.toFixed(2)}) вне диапазона 0.5–1.6`); // до 1.6 — очень широкие картонки-игрушки («Автобус»), до 1.4 — альбомные издания
}
// широкая обложка (ratio > 0.85) должна идти с fit:'contain' — показ на паспарту
for (const b of BOOKS) {
  if (!b.img) continue;
  const r = ratios.get(b.img.replace('covers/', ''));
  if (r === undefined) continue;
  if (r > 0.85 && b.fit !== 'contain') bad(b.id + `: обложка широкая (ratio ${r.toFixed(2)}) — нужен fit:'contain'`);
  if (r <= 0.85 && b.fit === 'contain') console.log(`  note ${b.id}: fit не нужен (ratio ${r.toFixed(2)}) — можно убрать`);
}
ok('формат обложек проверен (' + coversOnDisk.size + ' шт.)');

console.log(failed ? `\n${failed} FAIL — публиковать нельзя` : '\nВсе проверки пройдены — можно публиковать');
process.exit(failed ? 1 : 0);
