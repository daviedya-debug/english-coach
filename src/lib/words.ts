import wordsJson from '../data/words.json';
import type { Level } from '../types';

const WORDS = wordsJson as Record<Level, [string, string][]>;

export function wordCount(level: Level): number {
  return WORDS[level].length;
}

// Small deterministic string hash (cyrb53) so "today's new words" are stable all day
// but different tomorrow, instead of always walking the list alphabetically.
function hash(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function pickNewWords(
  level: Level,
  existing: Set<string>,
  n: number,
  seed: string,
): { word: string; pos: string }[] {
  if (n <= 0) return [];
  return WORDS[level]
    .filter(([w]) => !existing.has(w))
    .map(([word, pos]) => ({ word, pos, h: hash(word + seed) }))
    .sort((a, b) => a.h - b.h)
    .slice(0, n)
    .map(({ word, pos }) => ({ word, pos }));
}
