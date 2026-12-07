import { flash } from './flash';
import type { Settings } from '../types';
import { recordUsage } from './storage';

export interface AudioClip {
  mime: string; // 'audio/wav'
  base64: string;
  seconds: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Spoken input (Gemini only). */
  audio?: AudioClip;
}

export interface AiRequest {
  system: string;
  messages: ChatMessage[];
  /** Ask the model to answer with a JSON object only. */
  json?: boolean;
  maxOutputTokens?: number;
}

export class AiError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export function hasKey(s: Settings): boolean {
  return s.provider === 'gemini' ? !!s.geminiKey.trim() : !!s.openaiKey.trim();
}

/** Single entry point for every AI call in the app. */
export async function askAi(s: Settings, req: AiRequest): Promise<string> {
  if (!hasKey(s)) {
    throw new AiError(
      s.provider === 'gemini'
        ? '尚未設定 Gemini API 金鑰 / Gemini API key is not set (Settings)'
        : '尚未設定 OpenAI API 金鑰 / OpenAI API key is not set (Settings)',
    );
  }
  return s.provider === 'gemini' ? callGemini(s, req) : callOpenAI(s, req);
}

const cleanModel = (m: string) => m.trim().replace(/^models\//i, '').replace(/\s+/g, '-').toLowerCase();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Errors that mean "this model is busy right now", so trying again or another model can help. */
const busy = (e: unknown) => e instanceof AiError && [429, 500, 502, 503, 504].includes(e.status ?? 0);

/**
 * Gemini is sometimes overloaded (503 "high demand"), even on a valid key. Try the chosen model, once more
 * after a short pause, then the fallback models (free models have separate capacity), before giving up.
 */
async function callGemini(s: Settings, req: AiRequest): Promise<string> {
  const primary = cleanModel(s.geminiModel);
  const fallbacks = (s.geminiFallback ?? '')
    .split(',')
    .map(cleanModel)
    .filter((m, i, a) => m && m !== primary && a.indexOf(m) === i);
  const plan = [primary, primary, ...fallbacks];
  let last: unknown;
  for (let i = 0; i < plan.length; i++) {
    try {
      const text = await geminiOnce(s, plan[i], req);
      if (plan[i] !== primary) flash(`主要模型忙碌，這次改用 ${plan[i]}\nThe main model is busy, used ${plan[i]}`);
      return text;
    } catch (e) {
      last = e;
      // busy or wrong model name: go on to the next one; anything else (bad key, bad request) would fail the same way again
      const goOn = busy(e) || (e instanceof AiError && e.status === 404);
      if (!goOn) throw e;
      if (i === 0 && busy(e)) await sleep(1500);
    }
  }
  throw busy(last) ? withHint(last as AiError, fallbacks.length > 0) : last;
}

function withHint(e: AiError, triedFallbacks: boolean): AiError {
  return new AiError(
    `${e.message}${triedFallbacks ? '（已自動重試並嘗試備用模型）' : '（可在設定加入備用模型）'}\n過幾分鐘再試，或改在非尖峰時段使用。`,
    e.status,
  );
}

async function geminiOnce(s: Settings, model: string, req: AiRequest): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: req.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        ...(m.audio ? [{ inlineData: { mimeType: m.audio.mime, data: m.audio.base64 } }] : []),
        ...(m.content ? [{ text: m.content }] : []),
      ],
    })),
    // No maxOutputTokens here on purpose: Gemini 3.x models "think" first and thinking tokens
    // count against that limit, so a small cap can return an empty answer.
    generationConfig: {
      ...(req.json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.geminiKey.trim() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await toError(res, 'Gemini');
  const data = await res.json();
  const text: string =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  recordUsage(data?.usageMetadata?.promptTokenCount ?? 0, data?.usageMetadata?.candidatesTokenCount ?? 0);
  if (!text) throw new AiError('Gemini returned an empty answer / Gemini 沒有回傳內容（可能被安全機制擋下）');
  return text;
}

async function callOpenAI(s: Settings, req: AiRequest): Promise<string> {
  if (req.messages.some((m) => m.audio)) {
    throw new AiError('語音直接送 AI 目前只支援 Gemini；OpenAI 請改用「瀏覽器語音辨識」 / Sending audio to the AI works with Gemini only; use browser speech recognition with OpenAI.');
  }
  const base = {
    model: s.openaiModel.trim(),
    messages: [{ role: 'system', content: req.system }, ...req.messages],
    ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    // Current OpenAI models are reasoning models: reasoning tokens count against the cap,
    // so keep it generous and turn reasoning off (not needed for flashcards / chat).
    max_completion_tokens: Math.max(req.maxOutputTokens ?? 0, 2048),
  };
  const post = (body: object) =>
    fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.openaiKey.trim()}` },
      body: JSON.stringify(body),
    });

  let res = await post({ ...base, reasoning_effort: 'none' });
  if (res.status === 400) {
    // some models reject reasoning_effort: retry once without it
    const retry = await post(base);
    if (retry.ok) res = retry;
  }
  if (!res.ok) throw await toError(res, 'OpenAI');
  const data = await res.json();
  recordUsage(data?.usage?.prompt_tokens ?? 0, data?.usage?.completion_tokens ?? 0);
  const text: string = data?.choices?.[0]?.message?.content ?? '';
  if (!text) throw new AiError('OpenAI returned an empty answer / OpenAI 沒有回傳內容');
  return text;
}

async function toError(res: Response, who: string): Promise<AiError> {
  let detail = '';
  try {
    const j = await res.json();
    detail = j?.error?.message ?? JSON.stringify(j);
  } catch {
    detail = res.statusText;
  }
  let hint = '';
  if (res.status === 429) hint = ' — 額度或速率限制，請稍後再試 / rate or quota limit, try again later';
  if (res.status === 401 || res.status === 403) hint = ' — 金鑰無效或沒有權限 / invalid key or no permission';
  if (res.status === 404) hint = ' — 找不到模型，請到設定頁檢查模型名稱 / model not found, check the model name in Settings';
  return new AiError(`${who} ${res.status}: ${detail}${hint}`, res.status);
}

/** Parse a JSON answer, tolerating ```json fences and text around the object. */
export function parseJson<T>(text: string): T {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const a = cleaned.indexOf('{');
    const b = cleaned.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(cleaned.slice(a, b + 1)) as T;
    throw new AiError('AI 回傳的格式無法解析，請再試一次 / Could not parse the AI answer, try again');
  }
}

export async function askAiJson<T>(s: Settings, req: AiRequest): Promise<T> {
  const text = await askAi(s, { ...req, json: true });
  return parseJson<T>(text);
}
