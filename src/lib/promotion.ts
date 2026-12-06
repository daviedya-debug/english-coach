import { State } from 'ts-fsrs';
import { LEVELS, type Level, type Settings } from '../types';
import { loadScores, type ScoreEntry, type ScoreKind } from './scores';
import { getAllCards, getLevelSince, loadDaily, today } from './storage';

/** Thresholds of the level-up check (change here if you want to move up faster or slower). */
export const PROMO = {
  need: 0.8, // every measure must reach 80%
  days: 14, // at least 14 days of practice since the level started
  vocabMinCards: 30, // at least 30 cards of this level, so a few easy words do not count
  stableDays: 10, // a card counts as "stably remembered" when its memory stability is at least 10 days
  recent: 10, // the last 10 sessions of each kind
  minSessions: 5, // fewer sessions than this: not enough data yet
  examNeed: 0.8, // level-up exam pass mark
  lowBelow: 0.5, // below this average the app suggests going back one level
};

export interface Metric {
  key: 'vocab' | 'listenRead' | 'speak' | 'grammar';
  label: string;
  value: number | null; // 0..1, null = not enough data
  detail: string;
  ok: boolean;
}

export interface Progress {
  level: Level;
  next: Level | null;
  metrics: Metric[];
  days: number;
  daysOk: boolean;
  eligible: boolean;
  lowSignal: boolean;
  prev: Level | null;
}

export const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;
export const prevLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) - 1] ?? null;

function ratioOf(entries: ScoreEntry[]): number | null {
  const recent = entries.slice(0, PROMO.recent);
  if (recent.length < PROMO.minSessions) return null;
  const total = recent.reduce((a, e) => a + e.total, 0);
  return total ? recent.reduce((a, e) => a + e.correct, 0) / total : null;
}

function activeDaysSince(since: string): number {
  const daily = loadDaily();
  let n = 0;
  for (const [d, s] of Object.entries(daily)) {
    if (d < since || d > today()) continue;
    if (s.reviewed + s.newLearned + (s.reading ?? 0) + (s.speaking ?? 0) + (s.grammar ?? 0) + (s.conv ?? 0) + (s.drill ?? 0) > 0) n++;
  }
  return n;
}

export async function computeProgress(settings: Settings): Promise<Progress | null> {
  const level = settings.level;
  if (!level) return null;
  const scores = loadScores().filter((e) => e.level === level);
  const of = (...kinds: ScoreKind[]) => scores.filter((e) => kinds.includes(e.kind));

  const cards = (await getAllCards()).filter((c) => c.level === level && !c.known);
  const mastered = cards.filter((c) => c.fsrs.state === State.Review && c.fsrs.stability >= PROMO.stableDays).length;
  const vocabValue = cards.length >= PROMO.vocabMinCards ? mastered / cards.length : null;

  const mk = (key: Metric['key'], label: string, value: number | null, detail: string): Metric => ({
    key,
    label,
    value,
    detail,
    ok: value !== null && value >= PROMO.need,
  });
  const lr = of('listen', 'read');
  const sp = of('speak');
  const gr = of('grammar', 'colloc');
  const metrics: Metric[] = [
    mk('vocab', '單字掌握', vocabValue, `穩定記住 ${mastered} / ${cards.length} 張（至少要有 ${PROMO.vocabMinCards} 張本級單字）`),
    mk('listenRead', '聽力與閱讀', ratioOf(lr), `最近 ${Math.min(lr.length, PROMO.recent)} 次（至少 ${PROMO.minSessions} 次才計算）`),
    mk('speak', '口說', ratioOf(sp), `最近 ${Math.min(sp.length, PROMO.recent)} 次（至少 ${PROMO.minSessions} 次才計算）`),
    mk('grammar', '文法、搭配詞與詞彙練習', ratioOf(gr), `最近 ${Math.min(gr.length, PROMO.recent)} 次（至少 ${PROMO.minSessions} 次才計算）`),
  ];

  const days = activeDaysSince(getLevelSince());
  const daysOk = days >= PROMO.days;
  const next = nextLevel(level);

  const all = scores.filter((e) => e.kind !== 'exam').slice(0, PROMO.recent);
  const allRatio = all.length >= PROMO.recent ? ratioOf(all) : null;
  const lowSignal = allRatio !== null && allRatio < PROMO.lowBelow && days >= 7 && prevLevel(level) !== null;

  return {
    level,
    next,
    metrics,
    days,
    daysOk,
    eligible: !!next && daysOk && metrics.every((m) => m.ok),
    lowSignal,
    prev: prevLevel(level),
  };
}
