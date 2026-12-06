import type { Settings, WordCard } from '../types';
import { loadPassages } from './content';
import { loadColSets, loadListens } from './practice';
import { loadScores } from './scores';
import { loadMistakes } from './mistakes';
import {
  getAllCards,
  getLevelSince,
  getPrefsAt,
  loadDaily,
  loadJson,
  putCardsRaw,
  reviveCard,
  saveJson,
  setLevelSince,
  setSuppressDirty,
  touchPrefsAt,
} from './storage';
import { canonical, emptySnapshot, mergeSnapshots, sameContent, type Snapshot } from './syncMerge';

const FILE = 'progress.json';

export type SyncErrorCode = 'config' | 'auth' | 'notfound' | 'network' | 'conflict' | 'other';

export class SyncError extends Error {
  constructor(
    message: string,
    public code: SyncErrorCode,
  ) {
    super(message);
  }
}

export interface SyncResult {
  pushed: boolean;
  pulled: number; // cards that came from the cloud (new or newer)
  settings: Settings | null; // new settings when the cloud had newer level / goals
}

export function syncConfigured(s: Settings): boolean {
  return !!s.syncRepo.trim() && !!s.syncToken.trim();
}

function validate(s: Settings): { repo: string; token: string } {
  const repo = s.syncRepo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new SyncError('資料 repo 格式要像 daviedya-debug/english-coach-data / Repo must look like owner/name', 'config');
  }
  if (!s.syncToken.trim()) throw new SyncError('尚未貼上 GitHub Token / GitHub token is missing', 'config');
  return { repo, token: s.syncToken.trim() };
}

const b64encode = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64decode = (b64: string): string => {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

async function gh(token: string, url: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, Accept: accept, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    throw new SyncError('無法連線到 GitHub，請檢查網路 / Cannot reach GitHub, check your connection', 'network');
  }
}

async function failure(res: Response, what: string): Promise<SyncError> {
  let detail = '';
  try {
    detail = (await res.json())?.message ?? '';
  } catch {
    /* ignore */
  }
  if (res.status === 401) return new SyncError('Token 無效或已過期，請重新建立 / Token is invalid or expired', 'auth');
  if (res.status === 403) {
    const limited = res.headers.get('x-ratelimit-remaining') === '0';
    return new SyncError(
      limited ? 'GitHub 要求稍後再試（次數限制）/ GitHub rate limit, try later' : 'Token 沒有這個 repo 的 Contents 讀寫權限 / Token lacks Contents read & write on this repo',
      'auth',
    );
  }
  if (res.status === 404) return new SyncError('找不到 repo，或 Token 沒有授權這個 repo / Repo not found or not granted to the token', 'notfound');
  if (res.status === 409 || res.status === 422) return new SyncError(`版本衝突 / Conflict: ${detail}`, 'conflict');
  return new SyncError(`${what} 失敗 (${res.status}) ${detail}`, 'other');
}

interface Remote {
  snap: Snapshot | null;
  sha?: string;
}

async function readRemote(repo: string, token: string): Promise<Remote> {
  const url = `https://api.github.com/repos/${repo}/contents/${FILE}`;
  const res = await gh(token, url);
  if (res.status === 404) {
    // 404 means either "file not created yet" or "no access to the repo": tell them apart
    const r = await gh(token, `https://api.github.com/repos/${repo}`);
    if (!r.ok) throw await failure(r, '讀取 repo');
    return { snap: null };
  }
  if (!res.ok) throw await failure(res, '讀取');
  const meta = (await res.json()) as { sha: string; content?: string; encoding?: string };
  let text: string;
  if (meta.content && meta.encoding === 'base64') text = b64decode(meta.content);
  else {
    // files over 1 MB come back without content: fetch them in raw form
    const raw = await gh(token, url, {}, 'application/vnd.github.raw+json');
    if (!raw.ok) throw await failure(raw, '讀取');
    text = await raw.text();
  }
  const snap = JSON.parse(text) as Snapshot;
  for (const id of Object.keys(snap.cards)) snap.cards[id] = reviveCard(snap.cards[id]);
  return { snap, sha: meta.sha };
}

async function writeRemote(repo: string, token: string, snap: Snapshot, sha?: string): Promise<void> {
  const res = await gh(token, `https://api.github.com/repos/${repo}/contents/${FILE}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: `sync ${new Date().toISOString()}`,
      content: b64encode(JSON.stringify(snap)),
      ...(sha ? { sha } : {}),
    }),
  });
  if (!res.ok) throw await failure(res, '上傳');
}

export async function readLocal(s: Settings): Promise<Snapshot> {
  const cards: Record<string, WordCard> = {};
  for (const c of await getAllCards()) cards[c.id] = c;
  return {
    ...emptySnapshot(),
    updatedAt: new Date().toISOString(),
    cards,
    daily: loadDaily(),
    passages: loadPassages(),
    mistakes: loadMistakes(),
    lookups: loadJson('ec.lookups', {}),
    listens: loadListens(),
    colsets: loadColSets(),
    scores: loadScores(),
    prefs: { level: s.level, newPerDay: s.newPerDay, reviewLimit: s.reviewLimit, levelSince: getLevelSince() },
    prefsAt: getPrefsAt(),
  };
}

async function applyMerged(merged: Snapshot, local: Snapshot, s: Settings): Promise<{ pulled: number; settings: Settings | null }> {
  setSuppressDirty(true);
  try {
    const changed = Object.values(merged.cards).filter((c) => local.cards[c.id] !== c);
    await putCardsRaw(changed);
    if (canonical(merged.daily) !== canonical(local.daily)) localStorage.setItem('ec.daily', JSON.stringify(merged.daily));
    if (canonical(merged.passages) !== canonical(local.passages)) saveJson('ec.passages', merged.passages);
    if (canonical(merged.mistakes) !== canonical(local.mistakes)) saveJson('ec.mistakes', merged.mistakes);
    if (canonical(merged.lookups) !== canonical(local.lookups)) saveJson('ec.lookups', merged.lookups);
    if (canonical(merged.listens) !== canonical(local.listens)) saveJson('ec.listens', merged.listens ?? []);
    if (canonical(merged.colsets) !== canonical(local.colsets)) saveJson('ec.colsets', merged.colsets ?? []);
    if (canonical(merged.scores) !== canonical(local.scores)) saveJson('ec.scores', merged.scores ?? []);
    if (merged.prefs.levelSince && merged.prefs.levelSince !== local.prefs.levelSince) setLevelSince(merged.prefs.levelSince);
    let settings: Settings | null = null;
    if (canonical(merged.prefs) !== canonical(local.prefs)) {
      settings = { ...s, level: merged.prefs.level, newPerDay: merged.prefs.newPerDay, reviewLimit: merged.prefs.reviewLimit };
    }
    touchPrefsAt(merged.prefsAt);
    return { pulled: changed.length, settings };
  } finally {
    setSuppressDirty(false);
  }
}

/** Download the cloud copy, merge it with this device, upload if something changed, and apply the result locally. */
export async function syncNow(s: Settings): Promise<SyncResult> {
  const { repo, token } = validate(s);
  let lastError: SyncError | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { snap: remote, sha } = await readRemote(repo, token);
    const local = await readLocal(s);
    const merged = remote ? mergeSnapshots(local, remote) : { ...local, updatedAt: new Date().toISOString() };
    const needPush = !remote || !sameContent(merged, remote);
    if (needPush) {
      try {
        await writeRemote(repo, token, merged, sha);
      } catch (e) {
        if (e instanceof SyncError && e.code === 'conflict') {
          lastError = e; // another device wrote in between: download again and retry
          continue;
        }
        throw e;
      }
    }
    const applied = await applyMerged(merged, local, s);
    return { pushed: needPush, pulled: applied.pulled, settings: applied.settings };
  }
  throw lastError ?? new SyncError('同步失敗 / Sync failed', 'other');
}

/** Delete the cloud copy (used together with "reset progress"). */
export async function deleteRemote(s: Settings): Promise<void> {
  const { repo, token } = validate(s);
  const { sha } = await readRemote(repo, token);
  if (!sha) return;
  const res = await gh(token, `https://api.github.com/repos/${repo}/contents/${FILE}`, {
    method: 'DELETE',
    body: JSON.stringify({ message: 'reset progress', sha }),
  });
  if (!res.ok) throw await failure(res, '刪除');
}
