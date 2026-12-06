import { personaClause, type Persona } from './personas';
import type { Level, Settings } from '../types';
import { askAiJson, type AudioClip, type ChatMessage } from './ai';
import { analyzeText, THRESHOLD } from './levelcheck';
import type { Question } from './mistakes';
import { loadJson, saveJson } from './storage';
import { LEVEL_RULES } from './teacher';

const lvl = (l: Level) => (l === 'ADV' ? 'C1-C2' : l);

// ------------------------------------------------------------------ reading
export interface Passage {
  id: string;
  level: Level;
  topic: string;
  title: string;
  text: string;
  questions: Question[];
  createdAt: string;
  offRatio: number;
  score?: number; // correct answers last time
}

const PASSAGES_KEY = 'ec.passages';
export const loadPassages = (): Passage[] => loadJson<Passage[]>(PASSAGES_KEY, []);
export function savePassage(p: Passage): void {
  const all = loadPassages().filter((x) => x.id !== p.id);
  saveJson(PASSAGES_KEY, [p, ...all].slice(0, 40));
}
export function deletePassage(id: string): void {
  saveJson(PASSAGES_KEY, loadPassages().filter((x) => x.id !== id));
}

const WORDS_BY_LEVEL: Record<Level, string> = {
  A1: '60-90',
  A2: '100-150',
  B1: '150-220',
  B2: '200-280',
  ADV: '250-350',
};

interface RawPassage {
  title?: string;
  text?: string;
  questions?: Partial<Question>[];
}

export function cleanQuestions(raw: Partial<Question>[] | undefined): Question[] {
  return (raw ?? [])
    .filter(
      (q): q is Question =>
        !!q &&
        typeof q.q === 'string' &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        typeof q.answer === 'number' &&
        q.answer >= 0 &&
        q.answer <= 3,
    )
    .map((q) => ({ q: q.q, options: q.options.map(String), answer: q.answer, explainZh: q.explainZh ?? '', explainEn: q.explainEn ?? '' }));
}

const READING_SYSTEM = (level: Level) =>
  [
    'You write graded reading passages with comprehension questions for a Traditional Chinese (Taiwan) speaker learning English.',
    `Level: ${lvl(level)}. ${LEVEL_RULES[level]}`,
    `Length: ${WORDS_BY_LEVEL[level]} words, in short paragraphs separated by a blank line. No markdown, no headings inside the text.`,
    'Use only vocabulary suitable for the level. You may include at most 3-5 slightly harder words that are easy to guess from context.',
    'Write exactly 4 multiple-choice questions (main idea, a detail, a word in context, and an inference when the level is B1 or above). Each has 4 options; vary which option is correct.',
    'explainZh is a short Traditional Chinese explanation of why the answer is correct; explainEn is the same in simple English at the learner level.',
    'Answer with JSON only: {"title":"...","text":"...","questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"explainZh":"...","explainEn":"..."}]}',
  ].join('\n');

/**
 * Generate a passage, check its vocabulary against the CEFR word lists and, when too many
 * words are above the level, ask the AI once to simplify them (the check itself costs nothing).
 */
export async function generateReading(s: Settings, level: Level, topic: string): Promise<Passage> {
  const first = await askAiJson<RawPassage>(s, {
    system: READING_SYSTEM(level),
    messages: [{ role: 'user', content: `Topic: ${topic}` }],
  });
  let best = first;
  let report = analyzeText(first.text ?? '', level);
  if (!first.text) throw new Error('AI 沒有產生短文，請再試一次 / No passage returned, try again');

  if (report.ratio > THRESHOLD[level]) {
    const words = [...report.off, ...report.unknown].slice(0, 25).join(', ');
    try {
      const second = await askAiJson<RawPassage>(s, {
        system: READING_SYSTEM(level),
        messages: [
          { role: 'user', content: `Topic: ${topic}` },
          { role: 'assistant', content: JSON.stringify(first) },
          {
            role: 'user',
            content: `Too hard for ${lvl(level)}. Rewrite the whole passage and questions using simpler words instead of these: ${words}. Keep the topic and the JSON format.`,
          },
        ],
      });
      const r2 = analyzeText(second.text ?? '', level);
      if (second.text && r2.ratio < report.ratio) {
        best = second;
        report = r2;
      }
    } catch {
      /* keep the first version */
    }
  }

  const questions = cleanQuestions(best.questions);
  if (questions.length < 2) throw new Error('題目格式不完整，請再試一次 / Questions were incomplete, try again');
  return {
    id: `${Date.now()}`,
    level,
    topic,
    title: best.title?.trim() || topic,
    text: (best.text ?? '').trim(),
    questions,
    createdAt: new Date().toISOString(),
    offRatio: report.ratio,
  };
}

// ------------------------------------------------------------------ word lookup
export interface Lookup {
  pos: string;
  zh: string;
  note?: string;
  example?: string;
  exampleZh?: string;
}

const LOOKUP_KEY = 'ec.lookups';

export async function lookupWord(s: Settings, word: string, sentence: string): Promise<Lookup> {
  const key = word.toLowerCase();
  const cache = loadJson<Record<string, Lookup>>(LOOKUP_KEY, {});
  if (cache[key]) return cache[key];
  const r = await askAiJson<Lookup>(s, {
    system: [
      'You are a bilingual dictionary for a Traditional Chinese (Taiwan) learner of English.',
      'Given a word and the sentence it appears in, give its meaning IN THAT CONTEXT.',
      'Answer with JSON only: {"pos":"noun|verb|adjective|...","zh":"short Traditional Chinese meaning (max 12 chars)","note":"one short Traditional Chinese usage tip, or empty","example":"another natural example sentence, simple, 6-12 words","exampleZh":"Traditional Chinese translation of the example"}',
    ].join('\n'),
    messages: [{ role: 'user', content: JSON.stringify({ word, sentence }) }],
  });
  const out: Lookup = { pos: r.pos ?? '', zh: r.zh ?? '', note: r.note, example: r.example, exampleZh: r.exampleZh };
  if (out.zh) {
    cache[key] = out;
    const keys = Object.keys(cache);
    if (keys.length > 600) delete cache[keys[0]];
    saveJson(LOOKUP_KEY, cache);
  }
  return out;
}

// ------------------------------------------------------------------ grammar
export interface GrammarTopic {
  id: string;
  zh: string;
  en: string;
}

export const GRAMMAR_TOPICS: Record<Level, GrammarTopic[]> = {
  A1: [
    { id: 'be', zh: 'be 動詞', en: 'verb to be' },
    { id: 'present-simple', zh: '現在簡單式', en: 'present simple' },
    { id: 'articles', zh: '冠詞 a / an / the', en: 'articles' },
    { id: 'there-is', zh: 'There is / There are', en: 'there is / there are' },
    { id: 'prepositions-basic', zh: '基本介系詞 in / on / at', en: 'basic prepositions' },
  ],
  A2: [
    { id: 'past-simple', zh: '過去簡單式', en: 'past simple' },
    { id: 'present-continuous', zh: '現在進行式', en: 'present continuous' },
    { id: 'comparatives', zh: '比較級與最高級', en: 'comparatives and superlatives' },
    { id: 'future', zh: 'will 與 be going to', en: 'will and be going to' },
    { id: 'countable', zh: '可數／不可數、some / any', en: 'countable, some / any' },
    { id: 'modals-basic', zh: 'must / have to / should', en: 'must, have to, should' },
  ],
  B1: [
    { id: 'present-perfect', zh: '現在完成式', en: 'present perfect' },
    { id: 'first-conditional', zh: '第一類條件句', en: 'first conditional' },
    { id: 'passive', zh: '被動語態', en: 'passive voice' },
    { id: 'relative', zh: '關係代名詞 who / which / that', en: 'relative clauses' },
    { id: 'gerund-inf', zh: '動名詞與不定詞', en: 'gerunds and infinitives' },
    { id: 'reported', zh: '間接引述', en: 'reported speech' },
  ],
  B2: [
    { id: 'past-perfect', zh: '過去完成式', en: 'past perfect' },
    { id: 'second-third-conditional', zh: '第二、第三類條件句', en: 'second and third conditional' },
    { id: 'wish', zh: 'wish / if only', en: 'wish and if only' },
    { id: 'modal-deduction', zh: '情態動詞推測 must have / might have', en: 'modals of deduction' },
    { id: 'linking', zh: '連接詞 although / despite / however', en: 'linking words' },
  ],
  ADV: [
    { id: 'inversion', zh: '倒裝句', en: 'inversion' },
    { id: 'subjunctive', zh: '假設語氣', en: 'subjunctive and mixed conditionals' },
    { id: 'cleft', zh: '強調句 It is ... that', en: 'cleft sentences' },
    { id: 'collocations', zh: '高階搭配詞', en: 'advanced collocations' },
    { id: 'nominalisation', zh: '名詞化與正式文體', en: 'nominalisation and formal style' },
  ],
};

export async function generateGrammar(s: Settings, level: Level, topic: GrammarTopic | null): Promise<Question[]> {
  const focus = topic ? `${topic.en} (${topic.zh})` : 'a mix of grammar points suitable for this level';
  const r = await askAiJson<{ questions?: Partial<Question>[] }>(s, {
    system: [
      'You write grammar practice questions for a Traditional Chinese (Taiwan) speaker learning English.',
      `Level: ${lvl(level)}. Focus: ${focus}.`,
      'Write exactly 5 fill-in-the-blank multiple-choice questions. Each sentence has one blank "___" and exactly 4 options, with exactly one correct answer. Vary which option is correct. Sentences must use vocabulary at or below the level.',
      'explainZh is a short Traditional Chinese explanation of the rule (and why the other options are wrong when useful); explainEn is the same in simple English.',
      'Answer with JSON only: {"questions":[{"q":"...___...","options":["...","...","...","..."],"answer":0,"explainZh":"...","explainEn":"..."}]}',
    ].join('\n'),
    messages: [{ role: 'user', content: 'Make the questions now.' }],
  });
  const qs = cleanQuestions(r.questions);
  if (qs.length < 3) throw new Error('題目格式不完整，請再試一次 / Questions were incomplete, try again');
  return qs;
}

// ------------------------------------------------------------------ conversation
export interface TurnResult {
  heard: string;
  meantEn: string;
  fixes: { said: string; better: string; whyZh: string }[];
  replyZh: string;
  replyEn: string;
  newWords: { en: string; zh: string }[];
  pronunciationZh: string;
}

export interface Scenario {
  id: string;
  zh: string;
  en: string;
}

export const SCENARIOS: Scenario[] = [
  { id: 'chat', zh: '日常聊天', en: 'everyday small talk' },
  { id: 'intro', zh: '自我介紹', en: 'introducing myself' },
  { id: 'cafe', zh: '點餐／咖啡店', en: 'ordering food or coffee' },
  { id: 'directions', zh: '問路', en: 'asking for directions' },
  { id: 'travel', zh: '旅行', en: 'travel: airport, hotel' },
  { id: 'work', zh: '工作與面試', en: 'work and job interview' },
  { id: 'shopping', zh: '購物', en: 'shopping' },
];

const CONVERSE_SYSTEM = (level: Level, scenario: Scenario, persona?: Persona) =>
  [
    'You are a warm, patient English teacher and conversation partner for a native Traditional Chinese (Taiwan) speaker.',
    `The learner's level is ${lvl(level)}. Scenario: ${scenario.en}.`,
    "The learner's turn arrives as speech audio or as text. It may be English, Mandarin Chinese, or a mix of both in the same sentence (the learner says the Chinese word when they do not know the English). Transcribe it faithfully into \"heard\", keeping the language mix as spoken; use Traditional Chinese characters for Chinese.",
    'Answer with JSON only, with these keys:',
    '- heard: faithful transcript (empty string if you are only starting the conversation).',
    '- meantEn: the natural English version of what the learner meant, at their level, filling in any Chinese parts. If their English was already correct, repeat it. Empty when starting.',
    '- fixes: up to 3 real mistakes in the learner\'s English (or the English they needed for the Chinese parts): [{"said":"...","better":"...","whyZh":"short Traditional Chinese reason"}]. Empty array if none.',
    '- replyZh: 1-2 short Traditional Chinese sentences reacting, encouraging or explaining.',
    `- replyEn: your English reply that continues the conversation, 1-3 sentences, ending with ONE question. Keep it at the learner's level: ${LEVEL_RULES[level]}`,
    '- newWords: up to 3 English words or phrases the learner needed but did not know (they used Chinese): [{"en":"...","zh":"..."}].',
    '- pronunciationZh: only if you clearly heard a mispronounced English word in the audio, one short tip in Traditional Chinese; otherwise an empty string. Never invent problems.',
    ...(persona ? [personaClause(persona)] : []),
  ].filter(Boolean).join('\n');

export async function converse(
  s: Settings,
  level: Level,
  scenario: Scenario,
  history: ChatMessage[],
  input: { text?: string; audio?: AudioClip } | 'start',
  persona?: Persona,
): Promise<TurnResult> {
  const last: ChatMessage =
    input === 'start'
      ? { role: 'user', content: persona?.prompt ? 'Please start the conversation in character: greet me or open the situation naturally and ask the first question.' : 'Please start the conversation: greet me and ask the first question.' }
      : input.audio
        ? { role: 'user', content: '(The learner spoke this turn; the audio is attached.)', audio: input.audio }
        : { role: 'user', content: input.text ?? '' };
  const r = await askAiJson<Partial<TurnResult>>(s, {
    system: CONVERSE_SYSTEM(level, scenario, persona),
    messages: [...history.slice(-10), last],
  });
  return {
    heard: r.heard ?? '',
    meantEn: r.meantEn ?? '',
    fixes: (r.fixes ?? []).slice(0, 3),
    replyZh: r.replyZh ?? '',
    replyEn: r.replyEn ?? '',
    newWords: (r.newWords ?? []).slice(0, 3),
    pronunciationZh: r.pronunciationZh ?? '',
  };
}

// ------------------------------------------------------------------ shadowing
export interface ShadowSentence {
  en: string;
  zh: string;
}

export async function generateSentences(s: Settings, level: Level, scenario: Scenario): Promise<ShadowSentence[]> {
  const r = await askAiJson<{ sentences?: ShadowSentence[] }>(s, {
    system: [
      'You write useful spoken English sentences for shadowing practice for a Traditional Chinese (Taiwan) speaker.',
      `Level: ${lvl(level)}. Scenario: ${scenario.en}. ${LEVEL_RULES[level]}`,
      'Write 6 natural sentences a person would really say, 5-14 words each, with clear stress and rhythm.',
      'Answer with JSON only: {"sentences":[{"en":"...","zh":"Traditional Chinese translation"}]}',
    ].join('\n'),
    messages: [{ role: 'user', content: 'Make the sentences now.' }],
  });
  const out = (r.sentences ?? []).filter((x) => x?.en);
  if (out.length < 3) throw new Error('句子太少，請再試一次 / Too few sentences, try again');
  return out;
}

export interface ShadowResult {
  heard: string;
  score: number; // 1-5
  tipsZh: string;
}

export async function evaluateShadow(s: Settings, level: Level, target: string, audio: AudioClip): Promise<ShadowResult> {
  const r = await askAiJson<Partial<ShadowResult>>(s, {
    system: [
      'You are an English pronunciation coach for a Traditional Chinese (Taiwan) speaker.',
      `The learner tried to repeat this target sentence: "${target}". Their level is ${lvl(level)}.`,
      'Listen to the audio. Answer with JSON only: {"heard":"what you actually heard, in English","score":1-5,"tipsZh":"1-2 short, kind Traditional Chinese tips naming the specific words that were off (sounds, stress or missing words), or praise if good"}',
      'Score: 5 = clear and accurate, 3 = understandable with some errors, 1 = hard to understand. Do not invent problems you did not hear.',
    ].join('\n'),
    messages: [{ role: 'user', content: '(learner audio attached)', audio }],
  });
  return {
    heard: r.heard ?? '',
    score: Math.max(1, Math.min(5, Math.round(Number(r.score) || 3))),
    tipsZh: r.tipsZh ?? '',
  };
}

// ------------------------------------------------------------------ writing (optional)
export interface WritingResult {
  corrected: string;
  issues: { original: string; fixed: string; whyZh: string }[];
  praiseZh: string;
}

export async function correctWriting(s: Settings, level: Level, text: string): Promise<WritingResult> {
  const r = await askAiJson<Partial<WritingResult>>(s, {
    system: [
      'You are an English writing teacher for a Traditional Chinese (Taiwan) speaker.',
      `The learner's level is ${lvl(level)}. Correct the text, keeping their meaning and level (do not make it fancier than needed).`,
      'Answer with JSON only: {"corrected":"full corrected text","issues":[{"original":"...","fixed":"...","whyZh":"short Traditional Chinese reason"}],"praiseZh":"one encouraging Traditional Chinese sentence"}. At most 8 issues, most important first.',
    ].join('\n'),
    messages: [{ role: 'user', content: text }],
  });
  return { corrected: r.corrected ?? text, issues: r.issues ?? [], praiseZh: r.praiseZh ?? '' };
}
