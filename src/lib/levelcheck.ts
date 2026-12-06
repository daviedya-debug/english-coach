import wordsJson from '../data/words.json';
import { LEVELS, type Level } from '../types';

const WORDS = wordsJson as Record<Level, [string, string][]>;

/** headword -> level rank (0 = A1 ... 4 = ADV). words.json already keeps the lowest level per headword. */
const RANK = new Map<string, number>();
LEVELS.forEach((l, i) => {
  for (const [w] of WORDS[l]) if (!w.includes(' ') && !RANK.has(w)) RANK.set(w, i);
});

// words that are certainly basic but missing or oddly listed in the word lists
for (const w of ['i', 'ok', 'okay', 'hi', 'hello', 'yes', 'no', 'mr', 'mrs', 'ms', 'dr', 'tv', 'pm', 'am', 'a', 'an', 'the', 'us', 'internet', 'email', 'phone', 'website']) {
  if (!RANK.has(w)) RANK.set(w, 0);
}

const IRREGULAR: Record<string, string> = {
  was: 'be', were: 'be', been: 'be', am: 'be', is: 'be', are: 'be', had: 'have', has: 'have', did: 'do', does: 'do', done: 'do',
  went: 'go', gone: 'go', saw: 'see', seen: 'see', took: 'take', taken: 'take', made: 'make', came: 'come', got: 'get', gotten: 'get',
  gave: 'give', given: 'give', ate: 'eat', eaten: 'eat', ran: 'run', wrote: 'write', written: 'write', knew: 'know', known: 'know',
  thought: 'think', bought: 'buy', brought: 'bring', taught: 'teach', caught: 'catch', felt: 'feel', kept: 'keep', left: 'leave',
  met: 'meet', paid: 'pay', said: 'say', sat: 'sit', slept: 'sleep', spoke: 'speak', spoken: 'speak', stood: 'stand', told: 'tell',
  understood: 'understand', won: 'win', woke: 'wake', wore: 'wear', worn: 'wear', drank: 'drink', drunk: 'drink', drove: 'drive',
  driven: 'drive', flew: 'fly', flown: 'fly', forgot: 'forget', forgotten: 'forget', found: 'find', grew: 'grow', grown: 'grow',
  heard: 'hear', held: 'hold', hid: 'hide', hit: 'hit', hurt: 'hurt', lost: 'lose', read: 'read', rode: 'ride', ridden: 'ride',
  rang: 'ring', rose: 'rise', risen: 'rise', sang: 'sing', sung: 'sing', sold: 'sell', sent: 'send', shut: 'shut', swam: 'swim',
  threw: 'throw', thrown: 'throw', built: 'build', began: 'begin', begun: 'begin', chose: 'choose', chosen: 'choose', fell: 'fall',
  fallen: 'fall', lay: 'lie', led: 'lead', lent: 'lend', let: 'let', meant: 'mean', put: 'put', set: 'set', spent: 'spend',
  children: 'child', men: 'man', women: 'woman', people: 'person', feet: 'foot', teeth: 'tooth', mice: 'mouse', better: 'good',
  best: 'good', worse: 'bad', worst: 'bad', more: 'much', most: 'much', less: 'little', least: 'little', further: 'far',
  my: 'i', me: 'i', mine: 'i', myself: 'i', we: 'i', our: 'i', ours: 'i', your: 'you', yours: 'you', him: 'he', his: 'he',
  her: 'she', hers: 'she', its: 'it', them: 'they', their: 'they', theirs: 'they', these: 'this', those: 'that',
};

const CONTRACTION: Record<string, string> = { "can't": 'can', "won't": 'will', "shan't": 'shall', "ain't": 'be' };

function stems(raw: string): string[] {
  const t = raw;
  const c = [t];
  const irr = IRREGULAR[t];
  if (irr) c.push(irr);
  if (t.endsWith('ies')) c.push(t.slice(0, -3) + 'y');
  if (t.endsWith('es')) c.push(t.slice(0, -2));
  if (t.endsWith('s')) c.push(t.slice(0, -1));
  if (t.endsWith('ied')) c.push(t.slice(0, -3) + 'y');
  if (t.endsWith('ed')) {
    c.push(t.slice(0, -2), t.slice(0, -1));
    if (t.length > 4 && t[t.length - 3] === t[t.length - 4]) c.push(t.slice(0, -3));
  }
  if (t.endsWith('ing')) {
    const b = t.slice(0, -3);
    c.push(b, b + 'e');
    if (b.length > 2 && b[b.length - 1] === b[b.length - 2]) c.push(b.slice(0, -1));
  }
  for (const suf of ['er', 'est']) {
    if (t.endsWith(suf)) {
      const b = t.slice(0, -suf.length);
      c.push(b, b + 'e');
      if (b.length > 2 && b[b.length - 1] === b[b.length - 2]) c.push(b.slice(0, -1));
      if (b.endsWith('i')) c.push(b.slice(0, -1) + 'y');
    }
  }
  if (t.endsWith('ily')) c.push(t.slice(0, -3) + 'y');
  if (t.endsWith('ly')) c.push(t.slice(0, -2), t.slice(0, -2) + 'le');
  if (t.endsWith('ness')) c.push(t.slice(0, -4));
  if (t.endsWith('ful')) c.push(t.slice(0, -3));
  if (t.endsWith('less')) c.push(t.slice(0, -4));
  if (t.endsWith('ment')) c.push(t.slice(0, -4));
  if (t.endsWith('er') || t.endsWith('or')) c.push(t.slice(0, -2));
  return c;
}

/** Level rank of a word (0-4) or undefined if it is not in the lists. */
export function rankOf(word: string): number | undefined {
  let t = word.toLowerCase().replace(/’/g, "'");
  if (CONTRACTION[t]) t = CONTRACTION[t];
  t = t.replace(/n't$/, '').replace(/'(s|re|ve|ll|d|m)$/, '');
  if (!t) return 0;
  let best: number | undefined;
  for (const s of stems(t)) {
    const r = RANK.get(s);
    if (r !== undefined && (best === undefined || r < best)) best = r;
  }
  return best;
}

export function levelOfWord(word: string): Level | undefined {
  const r = rankOf(word);
  return r === undefined ? undefined : LEVELS[r];
}

export interface Segment {
  text: string;
  /** set for word segments that are above the target level ('off') or not in any list ('unknown') */
  flag?: 'off' | 'unknown';
  word?: boolean;
}

export interface LevelReport {
  segments: Segment[];
  total: number;
  off: string[];
  unknown: string[];
  ratio: number; // share of tokens that are above level or unknown
}

/** Max share of off-level/unknown tokens we accept per level (C1+ is not checked). */
export const THRESHOLD: Record<Level, number> = { A1: 0.1, A2: 0.1, B1: 0.1, B2: 0.12, ADV: 1 };

export function analyzeText(text: string, level: Level): LevelReport {
  const target = LEVELS.indexOf(level);
  const segments: Segment[] = [];
  const re = /[A-Za-z][A-Za-z'’]*/g;
  let last = 0;
  let total = 0;
  let bad = 0;
  const off = new Set<string>();
  const unknown = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) segments.push({ text: text.slice(last, m.index) });
    last = m.index + m[0].length;
    const w = m[0];
    const before = text.slice(0, m.index);
    const sentenceStart = /(^|[.!?]["”')]*\s+|\n\s*|["“(]\s*)$/.test(before);
    const capital = /^[A-Z]/.test(w) && w !== 'I' && !/^I['’]/.test(w);
    if (capital && !sentenceStart) {
      segments.push({ text: w, word: true }); // proper noun: not counted
      continue;
    }
    total++;
    const r = rankOf(w);
    let flag: Segment['flag'];
    if (r === undefined) {
      flag = 'unknown';
      unknown.add(w.toLowerCase());
      bad++;
    } else if (r > target) {
      flag = 'off';
      off.add(w.toLowerCase());
      bad++;
    }
    segments.push({ text: w, word: true, flag });
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  const ratio = level === 'ADV' || total === 0 ? 0 : bad / total;
  return { segments, total, off: [...off], unknown: [...unknown], ratio };
}
