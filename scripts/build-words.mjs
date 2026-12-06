// Build src/data/words.json from the CEFR-J / Octanove CSV files in data/raw.
// Run: npm run words
import { readFileSync, writeFileSync } from 'node:fs';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'ADV'];
const rank = Object.fromEntries(LEVELS.map((l, i) => [l, i]));

function parseCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = [];
    let cur = '';
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
}

const best = new Map(); // "word|pos" -> level

function add(word, pos, cefr) {
  const level = cefr.startsWith('C') ? 'ADV' : cefr;
  if (!(level in rank)) return;
  // "a.m./A.M./am/AM" -> take the first variant
  let w = word.split('/')[0].trim().toLowerCase();
  if (!/^[a-z][a-z' .-]*$/.test(w)) return;
  if (w.split(' ').length > 2) return;
  w = w.replace(/\s+/g, ' ');
  const key = `${w}|${pos.trim()}`;
  const prev = best.get(key);
  if (prev === undefined || rank[level] < rank[prev]) best.set(key, level);
}

for (const [file, hasCoreCols] of [
  ['data/raw/cefrj-vocabulary-profile-1.5.csv', true],
  ['data/raw/octanove-vocabulary-profile-c1c2-1.0.csv', false],
]) {
  const rows = parseCsv(readFileSync(file, 'utf8'));
  for (const r of rows.slice(1)) add(r[0] ?? '', r[1] ?? '', r[2] ?? '');
  void hasCoreCols;
}

// If a headword appears at several levels with different POS, keep each (word|pos) but
// the app de-duplicates by headword using the lowest level.
const byWord = new Map();
for (const [key, level] of best) {
  const [w, pos] = key.split('|');
  const prev = byWord.get(w);
  if (!prev || rank[level] < rank[prev.level]) byWord.set(w, { level, pos });
}

const out = Object.fromEntries(LEVELS.map((l) => [l, []]));
for (const [w, { level, pos }] of [...byWord].sort((a, b) => a[0].localeCompare(b[0]))) {
  out[level].push([w, pos]);
}

writeFileSync('src/data/words.json', JSON.stringify(out));
for (const l of LEVELS) console.log(l, out[l].length);
