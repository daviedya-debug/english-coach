import { State } from 'ts-fsrs';
import { MINIMAL_PAIRS, REDUCTIONS, STARTER_SENTENCES } from '../data/starter';
import type { Level, Settings, WordCard } from '../types';
import { loadColSets, loadListens, shuffle } from './practice';
import { getAllCards } from './storage';
import type { ScoreKind } from './scores';

// ------------------------------------------------------------------ pools
export interface Sentence {
  en: string;
  zh: string;
}

export interface VocabItem {
  en: string;
  zh: string;
  pos: string;
  example?: string;
  exampleZh?: string;
  /** 0 = new / learning, 1 = review but not yet stable, 2 = stable */
  mastery: 0 | 1 | 2;
}

export interface Pools {
  vocab: VocabItem[];
  sentences: Sentence[];
}

const wordCount = (t: string) => t.trim().split(/\s+/).length;

const LEVEL_ORDER: Level[] = ['A1', 'A2', 'B1', 'B2', 'ADV'];

export function sentenceFits(s: Sentence, level: Level): boolean {
  const max = level === 'A1' ? 9 : level === 'A2' ? 12 : level === 'B1' ? 15 : 18;
  const n = wordCount(s.en);
  return n >= 3 && n <= max && !!s.zh;
}

/** Collect the learner's own material (cards, collocations, listening lines) plus the built-in starter sentences. */
export async function loadPools(settings: Settings): Promise<Pools> {
  const level = settings.level ?? 'A2';
  const cards = await getAllCards();
  const vocab: VocabItem[] = cards
    .filter((c: WordCard) => !c.known && c.zh && !c.id.startsWith('col:') && /^[A-Za-z][A-Za-z'-]*$/.test(c.word))
    .map((c) => ({
      en: c.word,
      zh: c.zh as string,
      pos: c.pos,
      example: c.example,
      exampleZh: c.exampleZh,
      mastery: (c.fsrs.state === State.Review ? (c.fsrs.stability >= 10 ? 2 : 1) : 0) as 0 | 1 | 2,
    }));

  const raw: Sentence[] = [];
  for (const c of cards) if (c.example && c.exampleZh) raw.push({ en: c.example, zh: c.exampleZh });
  for (const set of loadColSets()) for (const c of set.items) raw.push({ en: c.example, zh: c.exampleZh });
  for (const set of loadListens()) for (const l of set.lines) raw.push({ en: l.en, zh: l.zh });
  const idx = LEVEL_ORDER.indexOf(level);
  for (const [en, zh, lv] of STARTER_SENTENCES) {
    const li = LEVEL_ORDER.indexOf(lv);
    if (li === idx || li === idx - 1) raw.push({ en, zh });
  }
  const seen = new Set<string>();
  const sentences = raw.filter((s) => {
    const k = s.en.trim().toLowerCase();
    if (seen.has(k) || !sentenceFits(s, level)) return false;
    seen.add(k);
    return true;
  });
  return { vocab, sentences };
}

// ------------------------------------------------------------------ drills
export type Drill =
  | { type: 'matchAudio'; pairs: { en: string; zh: string }[] }
  | { type: 'spell'; word: string; zh: string }
  | { type: 'letters'; word: string; zh: string }
  | { type: 'choice'; dir: 'en2zh' | 'zh2en'; prompt: string; options: string[]; answer: number; word: string }
  | { type: 'cloze'; sentence: string; zh: string; answer: string; options: string[]; audio: string }
  | { type: 'sentenceBuild'; zh: string; en: string; extra: string[] }
  | { type: 'listenBuild'; en: string; zh: string; extra: string[] }
  | { type: 'fillSpeak'; sentence: string; en: string; zh: string; answer: string; options: string[] }
  | { type: 'dictation'; en: string; zh: string }
  | { type: 'listenCloze'; en: string; zh: string; blanks: string[]; bank: string[] }
  | { type: 'minimalPair'; word: string; options: [string, string] }
  | { type: 'numbers'; spoken: string; label: string; options: string[]; answer: number }
  | { type: 'reduction'; casual: string; full: string; tip: string; options: string[]; answer: number };

export type DrillType = Drill['type'];

export const DRILL_INFO: Record<DrillType, { icon: string; zh: string }> = {
  matchAudio: { icon: '🎧', zh: '聽音配對' },
  spell: { icon: '✍️', zh: '聽寫拼字' },
  letters: { icon: '🔀', zh: '字母重組' },
  choice: { icon: '✅', zh: '選擇題' },
  cloze: { icon: '🧩', zh: '例句填空' },
  sentenceBuild: { icon: '🧱', zh: '句子重組' },
  listenBuild: { icon: '👂', zh: '聽句重組' },
  fillSpeak: { icon: '🎤', zh: '跟著我說' },
  dictation: { icon: '📝', zh: '整句聽寫' },
  listenCloze: { icon: '🕳️', zh: '聽力填空' },
  minimalPair: { icon: '🔊', zh: '辨音' },
  numbers: { icon: '🔢', zh: '數字時間價格' },
  reduction: { icon: '💬', zh: '連音與弱讀' },
};

/** Which practice score a finished drill counts for (used by the level-up check). */
export function scoreKindOf(t: DrillType): ScoreKind {
  if (t === 'fillSpeak') return 'speak';
  if (['dictation', 'listenCloze', 'minimalPair', 'numbers', 'reduction', 'listenBuild', 'spell', 'matchAudio'].includes(t)) return 'listen';
  return 'grammar';
}

const STOP = new Set(
  'a an the and or but so to of in on at for with from by is am are was were be been do does did have has had will would can could i you he she it we they me him her us them my your his its our their this that these those there here not no yes please very just also too'.split(' '),
);

const tokensOf = (en: string): string[] => en.trim().split(/\s+/);
const bare = (w: string) => w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9'’]+$/g, '');

/** Tile words of a sentence (without the final punctuation); matching ignores case and punctuation. */
export function tilesOf(en: string): string[] {
  return tokensOf(en).map((t) => t.replace(/[.,!?;:]+$/g, '')).filter(Boolean);
}

export const normalize = (t: string): string =>
  t.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

const pick = <T,>(a: T[], n: number): T[] => shuffle(a).slice(0, n);

function otherWords(pool: Pools, exclude: string[], n: number): string[] {
  const ex = new Set(exclude.map((x) => x.toLowerCase()));
  const fromVocab = pool.vocab.map((v) => v.en).filter((w) => !ex.has(w.toLowerCase()));
  const fromSent = pool.sentences.flatMap((s) => tilesOf(s.en).map(bare)).filter((w) => w.length > 2 && !ex.has(w.toLowerCase()) && !STOP.has(w.toLowerCase()));
  return pick([...new Set([...fromVocab, ...fromSent])], n);
}

// ---- vocabulary drills
export function buildMatch(pool: Pools, n = 5): Drill | null {
  if (pool.vocab.length < n) return null;
  return { type: 'matchAudio', pairs: pick(pool.vocab, n).map((v) => ({ en: v.en, zh: v.zh })) };
}

export function buildSpell(v: VocabItem): Drill | null {
  return /^[A-Za-z]{3,10}$/.test(v.en) ? { type: 'spell', word: v.en.toLowerCase(), zh: v.zh } : null;
}
export function buildLetters(v: VocabItem): Drill | null {
  return /^[A-Za-z]{3,9}$/.test(v.en) ? { type: 'letters', word: v.en.toLowerCase(), zh: v.zh } : null;
}

export function buildChoice(v: VocabItem, pool: Pools): Drill | null {
  const others = pool.vocab.filter((o) => o.en !== v.en);
  const same = others.filter((o) => o.pos === v.pos);
  const distract = pick([...same, ...others.filter((o) => !same.includes(o))], 12);
  const dir: 'en2zh' | 'zh2en' = Math.random() < 0.5 ? 'en2zh' : 'zh2en';
  const key = dir === 'en2zh' ? 'zh' : 'en';
  const uniq: string[] = [];
  for (const o of distract) {
    const t = o[key];
    if (t !== v[key] && !uniq.includes(t)) uniq.push(t);
    if (uniq.length === 3) break;
  }
  if (uniq.length < 3) return null;
  const options = shuffle([v[key], ...uniq]);
  return { type: 'choice', dir, prompt: dir === 'en2zh' ? v.en : v.zh, options, answer: options.indexOf(v[key]), word: v.en };
}

export function buildCloze(v: VocabItem, pool: Pools): Drill | null {
  if (!v.example) return null;
  const re = new RegExp(`\\b${v.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const m = v.example.match(re);
  if (!m) return null;
  const others = pool.vocab.filter((o) => o.en !== v.en);
  const same = others.filter((o) => o.pos === v.pos).map((o) => o.en);
  const rest = others.map((o) => o.en);
  const distract = [...new Set([...pick(same, 3), ...pick(rest, 6)])].slice(0, 3);
  if (distract.length < 3) return null;
  const upper = m[0][0] === m[0][0].toUpperCase();
  const cap = (t: string) => (upper ? t[0].toUpperCase() + t.slice(1) : t);
  return {
    type: 'cloze',
    sentence: v.example.replace(re, '___'),
    zh: v.exampleZh ?? v.zh,
    answer: cap(v.en),
    options: shuffle([cap(v.en), ...distract.map(cap)]),
    audio: v.example,
  };
}

// ---- sentence drills
const extras = (pool: Pools, s: Sentence, n = 2): string[] => {
  const used = new Set(tilesOf(s.en).map((t) => t.toLowerCase()));
  return otherWords(pool, [...used], n + 4)
    .filter((w) => !used.has(w.toLowerCase()))
    .slice(0, n);
};

export const buildSentenceBuild = (s: Sentence, pool: Pools): Drill => ({ type: 'sentenceBuild', zh: s.zh, en: s.en, extra: extras(pool, s) });
export const buildListenBuild = (s: Sentence, pool: Pools): Drill => ({ type: 'listenBuild', en: s.en, zh: s.zh, extra: extras(pool, s) });
export const buildDictation = (s: Sentence): Drill => ({ type: 'dictation', en: s.en, zh: s.zh });

function contentWords(en: string): string[] {
  return [...new Set(tilesOf(en).map(bare).filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase())))];
}

export function buildListenCloze(s: Sentence, pool: Pools): Drill | null {
  const words = contentWords(s.en);
  if (words.length < 1) return null;
  const picked = pick(words, Math.min(2, words.length));
  // keep blanks in sentence order so words fill the gaps left to right
  const order = tilesOf(s.en).map((t) => t.replace(/[^A-Za-z0-9'’-]/g, '').toLowerCase());
  const blanks = [...picked].sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase()));
  return { type: 'listenCloze', en: s.en, zh: s.zh, blanks, bank: shuffle([...blanks, ...otherWords(pool, [...blanks, ...tilesOf(s.en)], 2)]) };
}

export function buildFillSpeak(s: Sentence, pool: Pools): Drill | null {
  const words = contentWords(s.en);
  if (!words.length) return null;
  const answer = pick(words, 1)[0];
  const re = new RegExp(`\\b${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  const options = shuffle([answer, ...otherWords(pool, [answer, ...tilesOf(s.en)], 3)]);
  return { type: 'fillSpeak', sentence: s.en.replace(re, '___'), en: s.en, zh: s.zh, answer, options };
}

// ---- listening drills (no AI, no word lists needed)
export function buildMinimalPair(): Drill {
  const [a, b] = pick(MINIMAL_PAIRS, 1)[0];
  const word = Math.random() < 0.5 ? a : b;
  return { type: 'minimalPair', word, options: shuffle([a, b]) as [string, string] };
}

export function buildReduction(): Drill {
  const [casual, full, tip] = pick(REDUCTIONS, 1)[0];
  const wrong = pick(REDUCTIONS.filter((r) => r[1] !== full), 3).map((r) => r[1]);
  const options = shuffle([full, ...wrong]);
  return { type: 'reduction', casual, full, tip, options, answer: options.indexOf(full) };
}

const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Numbers, times, prices and dates, the things that are hard to hear in real life. The distractors are the classic confusions. */
export function buildNumbers(): Drill {
  const kind = pick(['time', 'price', 'teens', 'date', 'room'], 1)[0];
  let spoken = '';
  let correct = '';
  let wrong: string[] = [];
  let label = '';
  if (kind === 'time') {
    const h = rnd(1, 11);
    const m = pick([15, 30, 45, 40, 50, 13, 14], 1)[0];
    const confuse: Record<number, number> = { 15: 50, 50: 15, 30: 13, 13: 30, 40: 14, 14: 40, 45: 54 };
    correct = `${h}:${m}`;
    wrong = [`${h}:${confuse[m]}`, `${h + 1}:${m}`, `${h === 1 ? 2 : h - 1}:${m}`];
    spoken = `The meeting starts at ${correct}.`;
    label = '會議幾點開始？';
  } else if (kind === 'price') {
    const n = rnd(11, 89);
    const cents = pick([0, 50, 99], 1)[0];
    correct = `$${n}${cents ? '.' + cents : ''}`;
    const swap = Number(String(n).split('').reverse().join(''));
    wrong = [`$${swap}${cents ? '.' + cents : ''}`, `$${n + 10}${cents ? '.' + cents : ''}`, `$${n}${cents ? '.' + (cents === 50 ? 15 : 90) : '.50'}`];
    spoken = `That will be ${correct}, please.`;
    label = '要付多少錢？';
  } else if (kind === 'teens') {
    const t = pick([13, 14, 15, 16, 17, 18, 19], 1)[0];
    correct = String(t);
    wrong = [String((t - 10) * 10), String(t + 1), String(t - 1)];
    spoken = `We need ${t} chairs for the meeting.`;
    label = '需要幾張椅子？';
  } else if (kind === 'date') {
    const mo = rnd(0, 11);
    const d = pick([13, 14, 15, 16, 17, 18, 19, 20, 30, 31, 2, 3, 12], 1)[0];
    correct = `${MONTHS[mo]} ${ordinal(d)}`;
    const d2 = d > 12 && d < 20 ? (d - 10) * 10 : d + 1;
    wrong = [`${MONTHS[mo]} ${ordinal(d2 > 31 ? d - 1 : d2)}`, `${MONTHS[(mo + 1) % 12]} ${ordinal(d)}`, `${MONTHS[mo]} ${ordinal(d === 1 ? 2 : d - 1)}`];
    spoken = `The deadline is ${correct}.`;
    label = '截止日期是哪天？';
  } else {
    const digits = [rnd(1, 9), rnd(1, 9), rnd(1, 9), rnd(1, 9)];
    correct = digits.join('');
    const sw = [...digits];
    [sw[1], sw[2]] = [sw[2], sw[1]];
    const chg = [...digits];
    chg[3] = (chg[3] % 9) + 1;
    const chg2 = [...digits];
    chg2[0] = (chg2[0] % 9) + 1;
    wrong = [sw.join(''), chg.join(''), chg2.join('')];
    spoken = `Your room number is ${digits.join(', ')}.`;
    label = '房號是多少？';
  }
  const uniq = [...new Set(wrong.filter((w) => w !== correct))];
  while (uniq.length < 3) uniq.push(`${correct}0`.slice(0, correct.length + uniq.length));
  const options = shuffle([correct, ...uniq.slice(0, 3)]);
  return { type: 'numbers', spoken, label, options, answer: options.indexOf(correct) };
}

// ------------------------------------------------------------------ sets of drills
export type DrillGroup = 'vocab' | 'sentence' | 'listen';

export const GROUPS: { id: DrillGroup; icon: string; zh: string; desc: string; types: DrillType[] }[] = [
  { id: 'vocab', icon: '🗂️', zh: '單字練習', desc: '聽音配對、拼字、選擇、例句填空', types: ['matchAudio', 'spell', 'letters', 'choice', 'cloze'] },
  { id: 'sentence', icon: '🧱', zh: '句子練習', desc: '句子重組、聽句重組、跟著我說', types: ['sentenceBuild', 'listenBuild', 'fillSpeak'] },
  { id: 'listen', icon: '👂', zh: '聽力練習', desc: '聽寫、聽力填空、辨音、數字時間、連音', types: ['dictation', 'listenCloze', 'minimalPair', 'numbers', 'reduction'] },
];

/** Build a drill of the given type from the pools, or null when there is not enough material. */
export function makeDrill(type: DrillType, pool: Pools, vocab?: VocabItem): Drill | null {
  const v = vocab ?? pick(pool.vocab, 1)[0];
  const s = pick(pool.sentences, 1)[0];
  switch (type) {
    case 'matchAudio': return buildMatch(pool);
    case 'spell': return v ? buildSpell(v) : null;
    case 'letters': return v ? buildLetters(v) : null;
    case 'choice': return v ? buildChoice(v, pool) : null;
    case 'cloze': return v ? buildCloze(v, pool) : null;
    case 'sentenceBuild': return s ? buildSentenceBuild(s, pool) : null;
    case 'listenBuild': return s ? buildListenBuild(s, pool) : null;
    case 'fillSpeak': return s ? buildFillSpeak(s, pool) : null;
    case 'dictation': return s ? buildDictation(s) : null;
    case 'listenCloze': return s ? buildListenCloze(s, pool) : null;
    case 'minimalPair': return buildMinimalPair();
    case 'numbers': return buildNumbers();
    case 'reduction': return buildReduction();
  }
}

/** A set of `n` drills from the given types; types that cannot be built are skipped. */
export function makeSet(types: DrillType[], pool: Pools, n = 10): Drill[] {
  const out: Drill[] = [];
  const order = shuffle(types);
  let k = 0;
  while (out.length < n && k < n * 8) {
    const d = makeDrill(order[k++ % order.length], pool);
    if (d) out.push(d);
  }
  return out;
}

/** "Today's lesson": about 18 mixed drills. Vocabulary drills are chosen by how well each word is already known. */
export function makeCourse(pool: Pools): Drill[] {
  const out: Drill[] = [];
  const m = buildMatch(pool);
  if (m) out.push(m);

  const byNeed = [...pool.vocab].sort((a, b) => a.mastery - b.mastery || Math.random() - 0.5).slice(0, 7);
  for (const v of byNeed) {
    const order: DrillType[] = v.mastery === 0 ? ['choice', 'choice', 'cloze'] : v.mastery === 1 ? ['cloze', 'choice', 'spell'] : ['spell', 'letters', 'cloze'];
    for (const t of order) {
      const d = makeDrill(t, pool, v);
      if (d) {
        out.push(d);
        break;
      }
    }
  }
  const sentenceTypes: DrillType[] = ['sentenceBuild', 'listenBuild', 'sentenceBuild', 'listenBuild', 'fillSpeak', 'dictation'];
  for (const t of sentenceTypes) {
    const d = makeDrill(t, pool);
    if (d) out.push(d);
  }
  for (const t of ['numbers', 'minimalPair', 'listenCloze', 'reduction'] as DrillType[]) {
    const d = makeDrill(t, pool);
    if (d) out.push(d);
  }
  // keep the opening match first, shuffle the rest a little so types alternate
  const [first, ...rest] = out;
  return first?.type === 'matchAudio' ? [first, ...shuffle(rest)] : shuffle(out);
}

// ------------------------------------------------------------------ dictation check
export interface DictationResult {
  ok: boolean;
  accuracy: number;
  marks: { text: string; kind: 'ok' | 'missing' }[];
  extra: string[];
}

/** Compare what the learner typed with the sentence, word by word (order-aware, via longest common subsequence). */
export function checkDictation(target: string, typed: string): DictationResult {
  const a = normalize(target).split(' ').filter(Boolean);
  const b = normalize(typed).split(' ').filter(Boolean);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  const hit = new Set<number>();
  const used = new Set<number>();
  let i = a.length;
  let j = b.length;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      hit.add(i - 1);
      used.add(j - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }
  const shown = target.trim().split(/\s+/);
  const marks = a.map((w, k) => ({ text: shown[k] ?? w, kind: (hit.has(k) ? 'ok' : 'missing') as 'ok' | 'missing' }));
  const extra = b.filter((_, k) => !used.has(k));
  const accuracy = a.length ? dp[a.length][b.length] / Math.max(a.length, b.length) : 0;
  return { ok: accuracy >= 0.9, accuracy, marks, extra };
}
