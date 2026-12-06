import { createStore, del, get, getMany, keys, set, setMany } from 'idb-keyval';
import { DEFAULT_SETTINGS, type DailyStat, type Settings, type WordCard } from '../types';

const cardStore = createStore('english-coach', 'cards');

// ---------- change notifications (used to trigger cloud sync) ----------
let suppressDirty = false;
export function setSuppressDirty(v: boolean): void {
  suppressDirty = v;
}
export function emitDirty(): void {
  if (!suppressDirty) window.dispatchEvent(new Event('ec-dirty'));
}

// ---------- date helpers ----------
export function today(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

// ---------- settings (localStorage: stays on this device) ----------
const SETTINGS_KEY = 'ec.settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ---------- daily stats ----------
const DAILY_KEY = 'ec.daily';

export function loadDaily(): Record<string, DailyStat> {
  try {
    return JSON.parse(localStorage.getItem(DAILY_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function bumpDaily(field: keyof DailyStat, by = 1): void {
  const all = loadDaily();
  const t = today();
  const cur = all[t] ?? { reviewed: 0, newLearned: 0 };
  cur[field] = (cur[field] ?? 0) + by;
  all[t] = cur;
  localStorage.setItem(DAILY_KEY, JSON.stringify(all));
  emitDirty();
}

export function todayStat(): DailyStat {
  return loadDaily()[today()] ?? { reviewed: 0, newLearned: 0 };
}

/** Consecutive days (ending today, or yesterday if today is still empty) with any activity. */
export function streak(): number {
  const all = loadDaily();
  const active = (d: string) => {
    const s = all[d];
    return !!s && s.reviewed + s.newLearned + (s.reading ?? 0) + (s.speaking ?? 0) + (s.grammar ?? 0) + (s.conv ?? 0) + (s.drill ?? 0) > 0;
  };
  let cursor = today();
  if (!active(cursor)) cursor = addDays(cursor, -1);
  let n = 0;
  while (active(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

// ---------- small JSON helpers (localStorage) ----------
export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full: ignore */
  }
  emitDirty();
}

/** Extra localStorage keys that are part of a backup. */
export const BACKUP_KEYS = ['ec.passages', 'ec.mistakes', 'ec.lookups', 'ec.listens', 'ec.colsets', 'ec.scores', 'ec.levelSince'];

// ---------- usage (AI calls) ----------
const USAGE_KEY = 'ec.usage';
export interface UsageDay {
  calls: number;
  inTokens: number;
  outTokens: number;
}

export function loadUsage(): Record<string, UsageDay> {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function recordUsage(inTokens: number, outTokens: number): void {
  const all = loadUsage();
  const t = today();
  const cur = all[t] ?? { calls: 0, inTokens: 0, outTokens: 0 };
  cur.calls += 1;
  cur.inTokens += inTokens;
  cur.outTokens += outTokens;
  all[t] = cur;
  localStorage.setItem(USAGE_KEY, JSON.stringify(all));
}

export function todayUsage(): UsageDay {
  return loadUsage()[today()] ?? { calls: 0, inTokens: 0, outTokens: 0 };
}

// ---------- cards (IndexedDB) ----------
export async function getAllCards(): Promise<WordCard[]> {
  const ks = await keys(cardStore);
  if (!ks.length) return [];
  return (await getMany<WordCard>(ks, cardStore)).filter((c): c is WordCard => !!c);
}

export async function getCard(id: string): Promise<WordCard | undefined> {
  return get<WordCard>(id, cardStore);
}

/** Save a card and stamp it, so the newest edit wins when devices sync. */
export async function putCard(card: WordCard): Promise<void> {
  await set(card.id, { ...card, updatedAt: new Date().toISOString() }, cardStore);
  emitDirty();
}

/** Save cards exactly as given (used by sync, keeps their original timestamps). */
export async function putCardsRaw(cards: WordCard[]): Promise<void> {
  await setMany(
    cards.map((c) => [c.id, c] as [string, WordCard]),
    cardStore,
  );
}

export async function putCards(cards: WordCard[]): Promise<void> {
  await setMany(
    cards.map((c) => [c.id, c] as [string, WordCard]),
    cardStore,
  );
}

// ---------- device preferences that are synced (level and daily goals) ----------
const PREFS_AT_KEY = 'ec.prefsAt';
export const getPrefsAt = (): string => localStorage.getItem(PREFS_AT_KEY) ?? '1970-01-01T00:00:00.000Z';
export function touchPrefsAt(at = new Date().toISOString()): void {
  localStorage.setItem(PREFS_AT_KEY, at);
}

/** The day the current level started (used by the level-up check). Falls back to the first day with activity. */
export function getLevelSince(): string {
  const v = loadJson<string | null>('ec.levelSince', null);
  if (v) return v;
  const days = Object.keys(loadDaily()).sort();
  return days[0] ?? today();
}
export function setLevelSince(date = today()): void {
  saveJson('ec.levelSince', date);
}

export async function clearCards(): Promise<void> {
  const ks = await keys(cardStore);
  await Promise.all(ks.map((k) => del(k, cardStore)));
}

// ---------- export / import ----------
interface Backup {
  app: 'english-coach';
  version: 1;
  exportedAt: string;
  settings: Settings;
  daily: Record<string, DailyStat>;
  usage: Record<string, UsageDay>;
  cards: WordCard[];
  extra?: Record<string, unknown>;
}

export async function exportBackup(includeKeys: boolean): Promise<string> {
  const settings = loadSettings();
  settings.syncToken = ''; // the sync token is never exported
  if (!includeKeys) {
    settings.geminiKey = '';
    settings.openaiKey = '';
  }
  const backup: Backup = {
    app: 'english-coach',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    daily: loadDaily(),
    usage: loadUsage(),
    cards: await getAllCards(),
    extra: Object.fromEntries(BACKUP_KEYS.map((k) => [k, loadJson<unknown>(k, null)])),
  };
  return JSON.stringify(backup);
}

/** Dates survive JSON as strings; ts-fsrs needs Date objects back. */
export function reviveCard(c: WordCard): WordCard {
  const f = c.fsrs as unknown as Record<string, unknown>;
  f.due = new Date(f.due as string);
  if (f.last_review) f.last_review = new Date(f.last_review as string);
  return c;
}

export async function importBackup(text: string): Promise<{ cards: number }> {
  const data = JSON.parse(text) as Partial<Backup>;
  if (data.app !== 'english-coach' || !Array.isArray(data.cards)) {
    throw new Error('Not an English Coach backup file / 這不是 English Coach 的備份檔');
  }
  const cards = data.cards.map(reviveCard);
  await putCards(cards);
  if (data.daily) localStorage.setItem(DAILY_KEY, JSON.stringify(data.daily));
  if (data.usage) localStorage.setItem(USAGE_KEY, JSON.stringify(data.usage));
  if (data.extra) for (const k of BACKUP_KEYS) if (data.extra[k] != null) saveJson(k, data.extra[k]);
  if (data.settings) {
    const current = loadSettings();
    const incoming = { ...data.settings };
    // never wipe API keys on this device with the empty ones from a key-less backup
    if (!incoming.geminiKey) incoming.geminiKey = current.geminiKey;
    if (!incoming.openaiKey) incoming.openaiKey = current.openaiKey;
    incoming.syncToken = current.syncToken;
    incoming.syncRepo = incoming.syncRepo || current.syncRepo;
    saveSettings({ ...DEFAULT_SETTINGS, ...incoming });
  }
  return { cards: cards.length };
}
