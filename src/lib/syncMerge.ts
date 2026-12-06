import type { DailyStat, Level, WordCard } from '../types';
import type { Lookup, Passage } from './content';
import type { Mistake } from './mistakes';
import type { ColSet, ListenSet } from './practice';
import type { ScoreEntry } from './scores';

export interface Prefs {
  level: Level | null;
  newPerDay: number;
  reviewLimit: number;
  levelSince?: string; // day the current level started (level-up check)
}

/** Everything that is kept in the cloud file progress.json. */
export interface Snapshot {
  version: 1;
  updatedAt: string;
  cards: Record<string, WordCard>;
  daily: Record<string, DailyStat>;
  passages: Passage[];
  mistakes: Mistake[];
  lookups: Record<string, Lookup>;
  listens?: ListenSet[];
  colsets?: ColSet[];
  scores?: ScoreEntry[];
  prefs: Prefs;
  prefsAt: string;
}

export function emptySnapshot(): Snapshot {
  return {
    version: 1,
    updatedAt: '1970-01-01T00:00:00.000Z',
    cards: {},
    daily: {},
    passages: [],
    mistakes: [],
    lookups: {},
    listens: [],
    colsets: [],
    scores: [],
    prefs: { level: null, newPerDay: 8, reviewLimit: 30 },
    prefsAt: '1970-01-01T00:00:00.000Z',
  };
}

const time = (s: string | Date | undefined | null): number => (s ? new Date(s).getTime() || 0 : 0);

/** Time of the last change of a card; older cards without updatedAt fall back to their last review. */
export function cardStamp(c: WordCard): number {
  return Math.max(time(c.updatedAt), time(c.fsrs.last_review), time(c.addedOn));
}

const sortedKeys = <T>(o: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/**
 * Merge two snapshots. Rules:
 * - cards: the most recently changed copy wins (a tie keeps the local one)
 * - daily stats: per day and per counter, the larger number
 * - passages / lookups: union (a passage with a quiz score beats one without)
 * - mistakes: union by id, the larger retry streak wins
 * - prefs (level, daily goals): the newer change wins
 * Deletions are not synced (see README).
 */
export function mergeSnapshots(local: Snapshot, remote: Snapshot): Snapshot {
  const cards: Record<string, WordCard> = { ...remote.cards };
  for (const [id, lc] of Object.entries(local.cards)) {
    const rc = cards[id];
    if (!rc || cardStamp(lc) >= cardStamp(rc)) cards[id] = lc;
  }

  const daily: Record<string, DailyStat> = {};
  for (const d of new Set([...Object.keys(local.daily), ...Object.keys(remote.daily)])) {
    const a = local.daily[d];
    const b = remote.daily[d];
    const m = (x?: number, y?: number) => Math.max(x ?? 0, y ?? 0);
    daily[d] = {
      reviewed: m(a?.reviewed, b?.reviewed),
      newLearned: m(a?.newLearned, b?.newLearned),
      ...(a?.reading || b?.reading ? { reading: m(a?.reading, b?.reading) } : {}),
      ...(a?.speaking || b?.speaking ? { speaking: m(a?.speaking, b?.speaking) } : {}),
      ...(a?.grammar || b?.grammar ? { grammar: m(a?.grammar, b?.grammar) } : {}),
      ...(a?.conv || b?.conv ? { conv: m(a?.conv, b?.conv) } : {}),
      ...(a?.drill || b?.drill ? { drill: m(a?.drill, b?.drill) } : {}),
    };
  }

  const pm = new Map<string, Passage>();
  for (const p of [...remote.passages, ...local.passages]) {
    const cur = pm.get(p.id);
    if (!cur || (cur.score === undefined && p.score !== undefined)) pm.set(p.id, p);
  }
  const passages = [...pm.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);

  const mm = new Map<string, Mistake>();
  for (const m of [...remote.mistakes, ...local.mistakes]) {
    const cur = mm.get(m.id);
    if (!cur || m.streak > cur.streak) mm.set(m.id, m);
  }
  const mistakes = [...mm.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 300);

  const lookups = { ...remote.lookups, ...local.lookups };

  // listening sets and collocation sets: union by id (a copy with a score beats one without); practice scores: union by id
  const unionSets = <T extends { id: string; createdAt: string; score?: number }>(a: T[] = [], b: T[] = [], limit = 40): T[] => {
    const m = new Map<string, T>();
    for (const x of [...b, ...a]) {
      const cur = m.get(x.id);
      if (!cur || (cur.score === undefined && x.score !== undefined)) m.set(x.id, x);
    }
    return [...m.values()].sort((p, q) => q.createdAt.localeCompare(p.createdAt)).slice(0, limit);
  };
  const listens = unionSets(local.listens, remote.listens);
  const colsets = unionSets(local.colsets, remote.colsets);
  const sm = new Map<string, ScoreEntry>();
  for (const e of [...(remote.scores ?? []), ...(local.scores ?? [])]) sm.set(e.id, e);
  const scores = [...sm.values()].sort((p, q) => q.ts.localeCompare(p.ts)).slice(0, 300);

  // newer change wins; on an exact tie prefer the side that already has a level chosen
  const lt = time(local.prefsAt);
  const rt = time(remote.prefsAt);
  // Safety: a side that has no level yet (new device) must never replace one that has a level
  const localWins =
    local.prefs.level === null && remote.prefs.level !== null
      ? false
      : remote.prefs.level === null && local.prefs.level !== null
        ? true
        : lt > rt || (lt === rt && local.prefs.level !== null);
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    cards: sortedKeys(cards),
    daily: sortedKeys(daily),
    passages,
    mistakes,
    lookups: sortedKeys(lookups),
    listens,
    colsets,
    scores,
    prefs: localWins ? local.prefs : remote.prefs,
    prefsAt: localWins ? local.prefsAt : remote.prefsAt,
  };
}

/** Compare two snapshots ignoring the updatedAt field (to avoid pointless uploads). */
export function sameContent(a: Snapshot, b: Snapshot): boolean {
  return canonical({ ...a, updatedAt: '' }) === canonical({ ...b, updatedAt: '' });
}

/** JSON with recursively sorted keys, so key order never matters. Dates become ISO strings. */
export function canonical(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(o)
          .filter((k) => o[k] !== undefined)
          .sort()
          .map((k) => [k, norm(o[k])]),
      );
    }
    return x;
  };
  return JSON.stringify(norm(v));
}
