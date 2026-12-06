import type { Persona } from './personas';
import type { Level, Settings } from '../types';
import { askAiJson, type AudioClip, type ChatMessage } from './ai';
import { cleanQuestions } from './content';
import { analyzeText, THRESHOLD } from './levelcheck';
import type { Question } from './mistakes';
import { loadJson, saveJson } from './storage';
import { LEVEL_RULES } from './teacher';

const lvl = (l: Level) => (l === 'ADV' ? 'C1-C2' : l);

export const shuffle = <T,>(a: T[]): T[] => [...a].sort(() => Math.random() - 0.5);

export type Input = { text?: string; audio?: AudioClip };
const userTurn = (input: Input): ChatMessage =>
  input.audio ? { role: 'user', content: '(The learner spoke; the audio is attached.)', audio: input.audio } : { role: 'user', content: input.text ?? '' };

// ------------------------------------------------------------------ scenes
export interface Scene {
  id: string;
  zh: string;
  en: string;
}

export const SCENES: Scene[] = [
  { id: 'meeting', zh: '開會與討論', en: 'a work meeting or discussion' },
  { id: 'phone', zh: '電話與留言', en: 'a phone call or voicemail at work' },
  { id: 'schedule', zh: '排行程與約時間', en: 'scheduling appointments and deadlines' },
  { id: 'office', zh: '辦公室日常', en: 'everyday office life' },
  { id: 'customer', zh: '客服與退換貨', en: 'customer service, returns and complaints' },
  { id: 'trip', zh: '出差、機場與旅館', en: 'business trips: airport and hotel' },
  { id: 'restaurant', zh: '餐廳與訂位', en: 'restaurants and reservations' },
  { id: 'shopping', zh: '購物與付款', en: 'shopping and payment' },
  { id: 'health', zh: '看醫生與藥局', en: 'doctor and pharmacy' },
  { id: 'hr', zh: '面試與人資', en: 'job interviews and HR matters' },
];

export const MIXED_SCENE: Scene = { id: 'mixed', zh: '綜合', en: 'a mix of work and daily-life situations' };

// ------------------------------------------------------------------ collocations
export interface Collocation {
  phrase: string; // = a + " " + b
  a: string; // the word that is tested (usually the verb or adjective)
  b: string; // the rest
  zh: string;
  pattern: string; // e.g. "verb + noun"
  example: string; // contains the exact phrase
  exampleZh: string;
  distractors: string[]; // 3 words learners wrongly use instead of a
}

export interface ColSet {
  id: string;
  level: Level;
  theme: string;
  items: Collocation[];
  createdAt: string;
  score?: number;
}

interface RawCol extends Partial<Collocation> {}

export function cleanCollocations(raw: RawCol[] | undefined): Collocation[] {
  const out: Collocation[] = [];
  for (const c of raw ?? []) {
    if (!c || typeof c.a !== 'string' || typeof c.b !== 'string' || typeof c.example !== 'string') continue;
    const a = c.a.trim();
    const b = c.b.trim();
    const phrase = `${a} ${b}`;
    if (!a || !b || !c.example.toLowerCase().includes(phrase.toLowerCase())) continue;
    const distractors = (c.distractors ?? []).map(String).map((x) => x.trim()).filter((x) => x && x.toLowerCase() !== a.toLowerCase());
    if (distractors.length < 3) continue;
    out.push({
      phrase,
      a,
      b,
      zh: c.zh ?? '',
      pattern: c.pattern ?? '',
      example: c.example.trim(),
      exampleZh: c.exampleZh ?? '',
      distractors: distractors.slice(0, 3),
    });
  }
  return out;
}

const COLLOC_RULES = [
  'Each collocation is a natural, high-frequency word combination (verb + noun, adjective + noun, verb + preposition, adverb + adjective ...).',
  '"a" is the word being tested (usually the verb or adjective), "b" is the rest, so that phrase = a + " " + b exactly.',
  '"example" is a natural sentence that contains the exact phrase "a b" in this exact form.',
  '"distractors" are exactly 3 other words that a Traditional Chinese speaker might wrongly use instead of "a" (for example do instead of make), and they must NOT make a natural combination with "b".',
  '"zh" is the Traditional Chinese meaning of the whole phrase (max 12 characters).',
].join('\n');

export async function generateCollocations(s: Settings, level: Level, scene: Scene): Promise<ColSet> {
  const r = await askAiJson<{ items?: RawCol[] }>(s, {
    system: [
      'You teach English collocations to a Traditional Chinese (Taiwan) speaker, in the style of TOEIC workplace and daily English.',
      `Level: ${lvl(level)}. ${LEVEL_RULES[level]}`,
      `Theme: ${scene.en}.`,
      'Write 8 useful collocations for this theme. The words must suit the level.',
      COLLOC_RULES,
      'Answer with JSON only: {"items":[{"a":"make","b":"a decision","pattern":"verb + noun","zh":"做決定","example":"We need to make a decision today.","exampleZh":"我們今天必須做決定。","distractors":["do","take","have"]}]}',
    ].join('\n'),
    messages: [{ role: 'user', content: 'Make the collocations now.' }],
  });
  const items = cleanCollocations(r.items);
  if (items.length < 4) throw new Error('搭配詞太少或格式不完整，請再試一次 / Too few valid collocations, try again');
  return { id: `${Date.now()}`, level, theme: scene.zh, items, createdAt: new Date().toISOString() };
}

const rx = (p: string) => new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const cap = (t: string, upper: boolean) => (upper && t ? t[0].toUpperCase() + t.slice(1) : t);
const swap = (sentence: string, phrase: string, repl: string) => sentence.replace(rx(phrase), (m) => cap(repl, m[0] === m[0].toUpperCase()));

/** Fill-in-the-blank: choose the right verb / adjective for the collocation. */
export function clozeQuestions(items: Collocation[]): Question[] {
  return items.map((c) => {
    const upper = c.example.search(rx(c.phrase)) === 0;
    const options = shuffle([c.a, ...c.distractors]).map((o) => cap(o, upper));
    return {
      q: `${swap(c.example, c.phrase, `___ ${c.b}`)}（${c.exampleZh}）`,
      options,
      answer: options.indexOf(cap(c.a, upper)),
      explainZh: `固定搭配是「${c.phrase}」（${c.zh}）。不要說 ${c.distractors[0]} ${c.b}。`,
      explainEn: `We say "${c.phrase}". "${c.distractors[0]} ${c.b}" sounds wrong.`,
    };
  });
}

/** Spot the natural sentence: three of four sentences use a wrong word. */
export function spotQuestions(items: Collocation[]): Question[] {
  return items.map((c) => {
    const options = shuffle([c.example, ...c.distractors.map((d) => swap(c.example, c.phrase, `${d} ${c.b}`))]);
    return {
      q: '哪一句的搭配最自然？ Which sentence sounds natural?',
      options,
      answer: options.indexOf(c.example),
      explainZh: `正確搭配是「${c.phrase}」（${c.zh}）。`,
      explainEn: `The natural collocation is "${c.phrase}".`,
    };
  });
}

export interface CollocUse {
  heard: string;
  correct: boolean;
  betterEn: string;
  tipsZh: string;
}

export async function evaluateCollocUse(s: Settings, level: Level, c: Collocation, input: Input): Promise<CollocUse> {
  const r = await askAiJson<Partial<CollocUse> & { usedPhrase?: boolean; natural?: boolean }>(s, {
    system: [
      'You are an English teacher for a Traditional Chinese (Taiwan) speaker.',
      `The learner must say ONE natural sentence that uses the collocation "${c.phrase}" (${c.zh}). Their level is ${lvl(level)}.`,
      'The input may be speech audio or text, in English or mixed with Chinese. Transcribe what you heard into "heard".',
      'Answer with JSON only: {"heard":"...","usedPhrase":true|false,"natural":true|false,"betterEn":"a natural version of what they meant that uses the collocation, at their level","tipsZh":"1-2 short kind Traditional Chinese tips"}',
      'usedPhrase = they used the collocation (inflected forms are fine). natural = the sentence is grammatical and natural enough.',
    ].join('\n'),
    messages: [userTurn(input)],
  });
  return { heard: r.heard ?? '', correct: !!r.usedPhrase && !!r.natural, betterEn: r.betterEn ?? c.example, tipsZh: r.tipsZh ?? '' };
}

// ------------------------------------------------------------------ listening sets
export type ListenKind = 'qa' | 'dialogue' | 'talk';

export const LISTEN_KINDS: { id: ListenKind; icon: string; zh: string; en: string; desc: string }[] = [
  { id: 'qa', icon: '❓', zh: '問答', en: 'Question–Response', desc: '聽一句話，選最適合的回應（5 題）' },
  { id: 'dialogue', icon: '👥', zh: '短對話', en: 'Conversation', desc: '聽兩個人的對話，回答 3 題' },
  { id: 'talk', icon: '📢', zh: '短獨白', en: 'Short talk', desc: '聽廣播、公告或語音留言，回答 3 題' },
];

export interface Line {
  speaker: 'A' | 'B';
  en: string;
  zh: string;
}

export interface ListenQuestion extends Question {
  line?: number; // for question–response sets: which line is played for this question
}

export interface ListenSet {
  id: string;
  kind: ListenKind;
  level: Level;
  scene: string;
  title: string;
  lines: Line[];
  questions: ListenQuestion[];
  collocations: Collocation[];
  createdAt: string;
  score?: number;
}

const LISTENS_KEY = 'ec.listens';
export const loadListens = (): ListenSet[] => loadJson<ListenSet[]>(LISTENS_KEY, []);
export function saveListen(x: ListenSet): void {
  saveJson(LISTENS_KEY, [x, ...loadListens().filter((y) => y.id !== x.id)].slice(0, 40));
}
const COLSETS_KEY = 'ec.colsets';
export const loadColSets = (): ColSet[] => loadJson<ColSet[]>(COLSETS_KEY, []);
export function saveColSet(x: ColSet): void {
  saveJson(COLSETS_KEY, [x, ...loadColSets().filter((y) => y.id !== x.id)].slice(0, 40));
}

interface RawListen {
  title?: string;
  lines?: Partial<Line>[];
  questions?: (Partial<ListenQuestion> & { line?: number })[];
  collocations?: RawCol[];
}

function cleanLines(raw: Partial<Line>[] | undefined): Line[] {
  return (raw ?? [])
    .filter((l) => l && typeof l.en === 'string' && l.en.trim())
    .map((l) => ({ speaker: l.speaker === 'B' ? ('B' as const) : ('A' as const), en: (l.en ?? '').trim(), zh: l.zh ?? '' }));
}

const LISTEN_SYSTEM = (level: Level, kind: ListenKind, scene: Scene): string => {
  const kindRules: Record<ListenKind, string> = {
    qa: [
      'Write 5 independent short lines (questions or statements) that one person says in this setting, as TOEIC Part 2. All lines use speaker "A".',
      'Write exactly 5 questions, question i belongs to line i ("line": i). Each question has "q": "Listen and choose the best reply. 選出最適合的回應" and exactly 4 options that are possible replies (one natural reply, three wrong: off-topic, wrong tense, or repeating a word that sounds similar). Vary which option is correct.',
    ].join('\n'),
    dialogue: [
      'Write a conversation between two people, speakers "A" and "B", with 6-10 short lines, as TOEIC Part 3.',
      'Write exactly 3 multiple-choice questions about it (main topic or purpose, a detail, and what will happen next or what a speaker is going to do). 4 options each; vary which is correct.',
    ].join('\n'),
    talk: [
      'Write a short talk by ONE speaker "A" (announcement, voicemail, advertisement or instructions) with 5-8 sentences, each sentence as one line, as TOEIC Part 4.',
      'Write exactly 3 multiple-choice questions about it (who or where, a detail, what the listener should do). 4 options each; vary which is correct.',
    ].join('\n'),
  };
  return [
    'You write TOEIC-style listening practice for a Traditional Chinese (Taiwan) speaker.',
    `Level: ${lvl(level)}. ${LEVEL_RULES[level]} Setting: ${scene.en}.`,
    kindRules[kind],
    'Every line has a Traditional Chinese translation "zh". explainZh is a short Traditional Chinese explanation of why the answer is right; explainEn is the same in simple English.',
    'Also pick 3 useful collocations that appear in the lines. Each: a = the verb or adjective part, b = the rest, phrase = a + " " + b exactly, the "example" is one of the lines or similar and contains the exact phrase, 3 wrong "distractors" for a, a Traditional Chinese "zh", "pattern" like "verb + noun".',
    'Answer with JSON only: {"title":"short English title","lines":[{"speaker":"A","en":"...","zh":"..."}],"questions":[{"line":0,"q":"...","options":["...","...","...","..."],"answer":0,"explainZh":"...","explainEn":"..."}],"collocations":[{"a":"...","b":"...","pattern":"...","zh":"...","example":"...","exampleZh":"...","distractors":["...","...","..."]}]}',
  ].join('\n');
};

export async function generateListening(s: Settings, level: Level, kind: ListenKind, scene: Scene): Promise<ListenSet> {
  const system = LISTEN_SYSTEM(level, kind, scene);
  const first = await askAiJson<RawListen>(s, { system, messages: [{ role: 'user', content: 'Make the listening set now.' }] });
  let best = first;
  const textOf = (r: RawListen) => cleanLines(r.lines).map((l) => l.en).join(' ');
  let report = analyzeText(textOf(first), level);
  if (report.ratio > THRESHOLD[level]) {
    const words = [...report.off, ...report.unknown].slice(0, 25).join(', ');
    try {
      const second = await askAiJson<RawListen>(s, {
        system,
        messages: [
          { role: 'user', content: 'Make the listening set now.' },
          { role: 'assistant', content: JSON.stringify(first) },
          { role: 'user', content: `Too hard for ${lvl(level)}. Rewrite everything with simpler words instead of: ${words}. Keep the JSON format.` },
        ],
      });
      const r2 = analyzeText(textOf(second), level);
      if (cleanLines(second.lines).length && r2.ratio < report.ratio) {
        best = second;
        report = r2;
      }
    } catch {
      /* keep the first version */
    }
  }

  const lines = cleanLines(best.lines);
  const questions: ListenQuestion[] = [];
  (best.questions ?? []).forEach((rq, i) => {
    const q = cleanQuestions([rq])[0];
    if (!q) return;
    const line = Number.isInteger(rq.line) && (rq.line as number) >= 0 && (rq.line as number) < lines.length ? (rq.line as number) : i;
    questions.push(kind === 'qa' ? { ...q, line: Math.min(line, lines.length - 1) } : q);
  });
  const minLines = kind === 'qa' ? 3 : 3;
  if (lines.length < minLines || questions.length < 2) throw new Error('聽力題格式不完整，請再試一次 / The set was incomplete, try again');
  return {
    id: `${Date.now()}`,
    kind,
    level,
    scene: scene.zh,
    title: best.title?.trim() || scene.zh,
    lines,
    questions,
    collocations: cleanCollocations(best.collocations).slice(0, 4),
    createdAt: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ role play
export interface RolePlay {
  id: string;
  level: Level;
  scene: string;
  title: string;
  lines: Line[]; // alternating A, B, A, B ...
  createdAt: string;
  /** Persona id when A is a specific character (the learner is then B). */
  persona?: string;
}

export async function generateRolePlay(s: Settings, level: Level, scene: Scene, persona?: Persona): Promise<RolePlay> {
  const r = await askAiJson<{ title?: string; lines?: Partial<Line>[] }>(s, {
    system: [
      'You write role-play scripts for speaking practice for a Traditional Chinese (Taiwan) speaker, in TOEIC style.',
      `Level: ${lvl(level)}. ${LEVEL_RULES[level]} Setting: ${scene.en}.`,
      'Write a natural conversation between "A" and "B" with 8 lines that alternate A, B, A, B ... (A speaks first). Every line is short and easy to say aloud. Each line has a Traditional Chinese translation "zh".',
      ...(persona?.prompt ? [`Speaker A is ${persona.prompt} Show A's personality in how A talks. Speaker B is the learner, an ordinary polite person who solves the situation. Keep the wording within the level.`] : []),
      'Answer with JSON only: {"title":"short English title","lines":[{"speaker":"A","en":"...","zh":"..."}]}',
    ].join('\n'),
    messages: [{ role: 'user', content: 'Write the script now.' }],
  });
  const lines = cleanLines(r.lines).map((l, i) => ({ ...l, speaker: i % 2 === 0 ? ('A' as const) : ('B' as const) }));
  if (lines.length < 4) throw new Error('對話太短，請再試一次 / The script was too short, try again');
  return { id: `${Date.now()}`, level, scene: scene.zh, title: r.title?.trim() || scene.zh, lines, createdAt: new Date().toISOString(), ...(persona?.prompt ? { persona: persona.id } : {}) };
}

export interface RoleJudge {
  heard: string;
  score: number; // 1-5
  betterEn: string;
  tipsZh: string;
}

export async function judgeRoleLine(
  s: Settings,
  level: Level,
  before: Line[],
  expected: Line,
  input: Input,
): Promise<RoleJudge> {
  const r = await askAiJson<Partial<RoleJudge>>(s, {
    system: [
      'You are a kind English speaking coach for a Traditional Chinese (Taiwan) speaker doing a role play.',
      `Level: ${lvl(level)}. The conversation so far: ${JSON.stringify(before.slice(-4).map((l) => `${l.speaker}: ${l.en}`))}`,
      `The learner must now say a reply. The model reply is: "${expected.en}" (Chinese hint: ${expected.zh}).`,
      'The input is speech audio or text; it may be English, Chinese, or mixed. Any natural reply that fits the situation and the meaning counts, it does not have to match the model word for word.',
      'Answer with JSON only: {"heard":"transcript as spoken","score":1-5,"betterEn":"the natural English version of what they meant at their level, or the model reply if nothing useful was said","tipsZh":"1-2 short kind Traditional Chinese tips about the most important mistake, or praise"}',
      'Score: 5 = natural and correct, 4 = good with tiny issues, 3 = understandable, 2 = off-topic or hard to understand, 1 = nothing usable.',
    ].join('\n'),
    messages: [userTurn(input)],
  });
  return {
    heard: r.heard ?? '',
    score: Math.max(1, Math.min(5, Math.round(Number(r.score) || 3))),
    betterEn: r.betterEn ?? expected.en,
    tipsZh: r.tipsZh ?? '',
  };
}

// ------------------------------------------------------------------ speaking tasks (TOEIC Speaking style)
export type TaskKind = 'respond' | 'solve' | 'retell';

export const TASK_KINDS: { id: TaskKind; icon: string; zh: string; en: string; desc: string }[] = [
  { id: 'respond', icon: '💬', zh: '回答問題', en: 'Respond to a question', desc: '聽一個生活或工作問題，準備 15 秒，回答 30 秒' },
  { id: 'solve', icon: '🛠️', zh: '提出解決方案', en: 'Propose a solution', desc: '聽一則語音留言，說明你會怎麼處理' },
];

export interface SpeakTask {
  id: string;
  kind: TaskKind;
  level: Level;
  prompt: string; // what the judge sees as the task
  audioText?: string; // when set, this is what is played and shown instead of prompt (used by retell)
  promptZh: string;
  prepSec: number;
  speakSec: number;
  keyPoints: string[];
}

export async function generateSpeakTask(s: Settings, level: Level, kind: TaskKind, scene: Scene): Promise<SpeakTask> {
  const what =
    kind === 'respond'
      ? 'one question about an everyday or work topic that asks for an opinion or experience with a reason (TOEIC Speaking "Express an opinion" / "Respond to questions"). 1-2 sentences.'
      : 'a short voicemail or message (3-5 sentences) from a colleague or customer who has a problem, ending with a request for help (TOEIC Speaking "Propose a solution").';
  const r = await askAiJson<{ prompt?: string; promptZh?: string; keyPoints?: string[] }>(s, {
    system: [
      'You write speaking tasks for a Traditional Chinese (Taiwan) speaker.',
      `Level: ${lvl(level)}. ${LEVEL_RULES[level]} Setting: ${scene.en}.`,
      `Write ${what}`,
      'keyPoints = 3 short ideas (in simple English) a good answer could include.',
      'Answer with JSON only: {"prompt":"...","promptZh":"Traditional Chinese translation","keyPoints":["...","...","..."]}',
    ].join('\n'),
    messages: [{ role: 'user', content: 'Write the task now.' }],
  });
  if (!r.prompt) throw new Error('題目產生失敗，請再試一次 / No task returned, try again');
  return {
    id: `${Date.now()}`,
    kind,
    level,
    prompt: r.prompt.trim(),
    promptZh: r.promptZh ?? '',
    prepSec: 15,
    speakSec: kind === 'respond' ? 30 : 45,
    keyPoints: (r.keyPoints ?? []).slice(0, 3),
  };
}

export interface SpeechEval {
  heard: string;
  score: number; // 1-5
  goodZh: string;
  improveZh: string;
  modelEn: string;
}

export async function evaluateSpeech(s: Settings, level: Level, task: SpeakTask, input: Input): Promise<SpeechEval> {
  const r = await askAiJson<Partial<SpeechEval>>(s, {
    system: [
      'You are a TOEIC-Speaking-style coach for a Traditional Chinese (Taiwan) speaker.',
      `Level: ${lvl(level)}. Task: "${task.prompt}"`,
      'The learner answered by speech audio or text (English, Chinese or mixed). Judge relevance, completeness (reason or details), grammar and clarity at their level. Do not punish a level-appropriate simple answer.',
      'Answer with JSON only: {"heard":"transcript as spoken","score":1-5,"goodZh":"one thing they did well, Traditional Chinese","improveZh":"the one or two most useful improvements, Traditional Chinese","modelEn":"a model answer of 2-4 sentences at the learner level"}',
      'Score: 5 = clear, complete and accurate, 4 = good, 3 = understandable but thin or with errors, 2 = hard to follow, 1 = no usable answer.',
    ].join('\n'),
    messages: [userTurn(input)],
  });
  return {
    heard: r.heard ?? '',
    score: Math.max(1, Math.min(5, Math.round(Number(r.score) || 3))),
    goodZh: r.goodZh ?? '',
    improveZh: r.improveZh ?? '',
    modelEn: r.modelEn ?? '',
  };
}
