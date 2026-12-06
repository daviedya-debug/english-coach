import type { Level } from '../types';
import { loadJson, saveJson } from './storage';

export interface Question {
  q: string;
  options: string[];
  answer: number;
  explainZh: string;
  explainEn?: string;
}

export interface Mistake extends Question {
  id: string;
  source: 'grammar' | 'reading' | 'listening' | 'collocation';
  level: Level;
  yourAnswer: number;
  createdAt: string;
  streak: number; // consecutive correct retries; removed at 2
}

const KEY = 'ec.mistakes';

export function loadMistakes(): Mistake[] {
  return loadJson<Mistake[]>(KEY, []);
}

export function addMistake(q: Question, yourAnswer: number, source: Mistake['source'], level: Level): void {
  const all = loadMistakes();
  const existing = all.find((m) => m.q === q.q);
  if (existing) {
    existing.streak = 0;
    existing.yourAnswer = yourAnswer;
  } else {
    all.unshift({ ...q, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, source, level, yourAnswer, createdAt: new Date().toISOString(), streak: 0 });
  }
  saveJson(KEY, all.slice(0, 300));
}

/** Retry result: two correct retries in a row clear the entry. */
export function resolveMistake(id: string, correct: boolean): void {
  const all = loadMistakes();
  const m = all.find((x) => x.id === id);
  if (!m) return;
  if (correct) m.streak += 1;
  else m.streak = 0;
  saveJson(KEY, all.filter((x) => x.streak < 2));
}

export function removeMistake(id: string): void {
  saveJson(KEY, loadMistakes().filter((x) => x.id !== id));
}
