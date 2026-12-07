export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'ADV';
export const LEVELS: Level[] = ['A1', 'A2', 'B1', 'B2', 'ADV'];

export const LEVEL_LABEL: Record<Level, string> = {
  A1: 'A1 入門',
  A2: 'A2 基礎',
  B1: 'B1 進階',
  B2: 'B2 中高階',
  ADV: '高階 (C1-C2)',
};

export type Provider = 'gemini' | 'openai';

export interface Settings {
  provider: Provider;
  geminiKey: string;
  openaiKey: string;
  geminiModel: string;
  /** Comma separated Gemini models to try when the main one is busy (503/429). */
  geminiFallback: string;
  openaiModel: string;
  level: Level | null; // null = placement test not taken yet
  newPerDay: number;
  reviewLimit: number;
  ttsRate: number;
  voiceEngine: 'auto' | 'ai' | 'browser';
  autoPlay: boolean;
  /** After speaking, show the recognized text so it can be checked and corrected before sending. */
  reviewTranscript: boolean;
  /** Browser voice the learner picked for reading English aloud ('' = automatic). */
  ttsVoice: string;
  /** 'openai' = optional realistic voices through the OpenAI key (billed by use); falls back to the browser voice. */
  ttsEngine: 'browser' | 'openai';
  openaiTtsModel: string;
  /** Cloud sync: private GitHub repo "owner/name" and a fine-grained token (never exported or synced). */
  syncRepo: string;
  syncToken: string;
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'gemini',
  geminiKey: '',
  openaiKey: '',
  geminiModel: 'gemini-3.1-flash-lite',
  geminiFallback: 'gemini-3.5-flash-lite,gemini-3.6-flash',
  openaiModel: 'gpt-6-luna',
  level: null,
  newPerDay: 8,
  reviewLimit: 30,
  ttsRate: 0.9,
  voiceEngine: 'auto',
  autoPlay: true,
  reviewTranscript: true,
  ttsVoice: '',
  ttsEngine: 'browser',
  openaiTtsModel: 'gpt-4o-mini-tts',
  syncRepo: '',
  syncToken: '',
};

/** A vocabulary card as stored in IndexedDB. */
export interface WordCard {
  id: string; // headword
  word: string;
  pos: string;
  level: Level;
  zh?: string;
  example?: string;
  exampleZh?: string;
  known?: boolean; // user marked "I already know this" -> excluded from review
  addedOn: string; // YYYY-MM-DD
  updatedAt?: string; // ISO time of the last change, used to merge between devices
  fsrs: import('ts-fsrs').Card;
}

export interface DailyStat {
  reviewed: number;
  newLearned: number;
  reading?: number;
  speaking?: number;
  grammar?: number;
  drill?: number; // practice-center sets finished
  conv?: number; // conversation practice sets finished (listening / role play / speaking tasks / collocations)
}
