import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }));

export { Rating };
export type { Card, Grade };

export function newFsrsCard(): Card {
  return createEmptyCard(new Date());
}

export function rate(card: Card, grade: Grade, now = new Date()): Card {
  return scheduler.next(card, now, grade).card;
}

/** Preview the next due date for each grade, to label the buttons ("10m", "3d" ...). */
export function previewIntervals(card: Card, now = new Date()): Record<number, string> {
  const rec = scheduler.repeat(card, now);
  const out: Record<number, string> = {};
  for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
    out[g] = formatInterval(rec[g].card.due.getTime() - now.getTime());
  }
  return out;
}

export function formatInterval(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 1) return '<1m';
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

export function isDue(card: Card, now = new Date()): boolean {
  return new Date(card.due).getTime() <= now.getTime();
}
