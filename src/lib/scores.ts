import type { Level } from '../types';
import { loadJson, saveJson } from './storage';

export type ScoreKind = 'listen' | 'read' | 'speak' | 'grammar' | 'colloc' | 'exam';

/** One finished practice session. For speaking, correct = sum of 1-5 scores and total = 5 x turns. */
export interface ScoreEntry {
  id: string;
  ts: string;
  kind: ScoreKind;
  level: Level;
  correct: number;
  total: number;
}

const KEY = 'ec.scores';
export const loadScores = (): ScoreEntry[] => loadJson<ScoreEntry[]>(KEY, []);

export function recordScore(kind: ScoreKind, level: Level, correct: number, total: number): void {
  if (total <= 0) return;
  const entry: ScoreEntry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: new Date().toISOString(), kind, level, correct, total };
  saveJson(KEY, [entry, ...loadScores()].slice(0, 300));
}
