import { get as idbGet, set as idbSet, keys as idbKeys, del as idbDel } from 'idb-keyval';
import { flash } from './flash';

/** How a speaker should sound. Used for personas and for the two sides of a dialogue. */
export interface VoiceProfile {
  gender?: 'f' | 'm';
  accent?: 'US' | 'GB';
  /** Multiplier on the learner's speaking-speed setting. */
  rate?: number;
  pitch?: number;
  /** Voice name for the optional OpenAI engine, and a delivery hint for it. */
  openai?: string;
  style?: string;
}

export interface TtsConfig {
  /** Name of the browser voice the learner picked ('' = automatic). */
  voiceName: string;
  engine: 'browser' | 'openai';
  openaiKey: string;
  openaiModel: string;
}

const config: TtsConfig = { voiceName: '', engine: 'browser', openaiKey: '', openaiModel: 'gpt-4o-mini-tts' };
let runId = 0;

export function configureTts(c: Partial<TtsConfig>): void {
  Object.assign(config, c);
  chosenCache.clear();
}

export function ttsSupported(): boolean {
  return 'speechSynthesis' in window;
}

// ------------------------------------------------------------------ browser voices

// macOS novelty voices that sound like toys
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|fred)\b/i;
const FEMALE = /aria|jenny|samantha|ava\b|zoe|allison|susan|serena|sonia|libby|karen|moira|tessa|fiona|victoria|catherine|female|zira|hazel|emma|amy|joanna|salli|kendra|kimberly|ivy|nicky|siri.*female|monica|jane|michelle|nova/i;
const MALE = /guy|ryan|david|mark\b|daniel|alex\b|thomas|james|george|brian|eric|christopher|roger|evan|arthur|oliver|male|matthew|joey|justin|steffan|gordon|rishi|aaron|siri.*male/i;

export function genderOf(v: SpeechSynthesisVoice): 'f' | 'm' | null {
  if (/\bfemale\b/i.test(v.name)) return 'f';
  if (/\bmale\b/i.test(v.name)) return 'm';
  if (FEMALE.test(v.name)) return 'f';
  if (MALE.test(v.name)) return 'm';
  return null;
}

/** Higher = sounds more natural. */
export function voiceQuality(v: SpeechSynthesisVoice): number {
  let q = 0;
  if (/natural|neural|online/i.test(v.name)) q += 30; // Edge "Microsoft Aria Online (Natural)"
  if (/premium|enhanced|siri/i.test(v.name)) q += 22; // iOS / macOS downloaded voices
  if (/google/i.test(v.name)) q += 12; // Chrome on Android / Chrome OS
  if (/aria|jenny|guy|ryan|sonia|libby|samantha|ava\b|zoe|evan|allison|daniel/i.test(v.name)) q += 6;
  if (!v.localService) q += 2;
  if (/espeak|compact/i.test(v.name)) q -= 20;
  return q;
}

export function englishVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported()) return [];
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('en') && !NOVELTY.test(v.name))
    .sort((a, b) => voiceQuality(b) - voiceQuality(a));
}

const chosenCache = new Map<string, SpeechSynthesisVoice | null>();

/** Best browser voice for a profile. The learner's own pick is used when the profile asks for nothing specific. */
function browserVoiceFor(p?: VoiceProfile): SpeechSynthesisVoice | null {
  const key = `${p?.gender ?? ''}|${p?.accent ?? ''}|${config.voiceName}`;
  if (chosenCache.has(key)) return chosenCache.get(key) ?? null;
  const all = englishVoices();
  let out: SpeechSynthesisVoice | null = null;
  if (all.length) {
    const wanted = p && (p.gender || p.accent) ? p : undefined;
    if (!wanted && config.voiceName) out = all.find((v) => v.name === config.voiceName) ?? null;
    if (!out) {
      const accentOk = (v: SpeechSynthesisVoice) => {
        const l = v.lang.replace('_', '-').toLowerCase();
        return !p?.accent || (p.accent === 'GB' ? l === 'en-gb' : l === 'en-us');
      };
      const genderOk = (v: SpeechSynthesisVoice) => !p?.gender || genderOf(v) === p.gender;
      const defaultAccent = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase() === 'en-us';
      out =
        all.find((v) => accentOk(v) && genderOk(v) && voiceQuality(v) >= 20) ??
        all.find((v) => accentOk(v) && genderOk(v)) ??
        all.find((v) => genderOk(v) && (p?.accent ? true : defaultAccent(v))) ??
        all.find((v) => accentOk(v)) ??
        all[0];
    }
  }
  chosenCache.set(key, out);
  return out;
}

function utter(text: string, rate: number, p?: VoiceProfile): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = p?.accent === 'GB' ? 'en-GB' : 'en-US';
  u.rate = Math.max(0.5, Math.min(1.6, rate * (p?.rate ?? 1)));
  const v = browserVoiceFor(p);
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  }
  // when the device has no voice of the wanted gender, fake the difference with pitch
  if (p?.gender && v && genderOf(v) !== p.gender) u.pitch = p.gender === 'm' ? 0.75 : 1.2;
  if (p?.pitch) u.pitch = (u.pitch || 1) * p.pitch;
  return u;
}

// ------------------------------------------------------------------ optional OpenAI voices

let audioEl: HTMLAudioElement | null = null;
let unlocked = false;
let warned = false;
const memCache = new Map<string, Blob>();
const CACHE_LIMIT = 400;

/** Mobile browsers only allow audio that was started by a tap once; play a silent clip on the first tap. */
function unlockAudio(): void {
  if (unlocked || typeof window === 'undefined') return;
  const go = () => {
    unlocked = true;
    audioEl ??= new Audio();
    audioEl.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    void audioEl.play().catch(() => undefined);
  };
  window.addEventListener('pointerdown', go, { once: true });
}
unlockAudio();

async function hashKey(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function openaiAudio(text: string, rate: number, p?: VoiceProfile): Promise<Blob> {
  const voice = p?.openai ?? 'alloy';
  const speed = Math.max(0.6, Math.min(1.4, rate * (p?.rate ?? 1)));
  const key = 'tts:' + (await hashKey([config.openaiModel, voice, p?.style ?? '', speed.toFixed(2), text].join('|')));
  const m = memCache.get(key);
  if (m) return m;
  const stored = (await idbGet(key)) as Blob | undefined;
  if (stored) {
    memCache.set(key, stored);
    return stored;
  }
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.openaiKey}` },
    body: JSON.stringify({
      model: config.openaiModel,
      voice,
      input: text,
      speed,
      response_format: 'mp3',
      ...(p?.style ? { instructions: p.style } : {}),
    }),
  });
  if (!res.ok) throw new Error(`OpenAI voice ${res.status}`);
  const blob = await res.blob();
  memCache.set(key, blob);
  void idbSet(key, blob)
    .then(async () => {
      const all = (await idbKeys()).filter((k) => String(k).startsWith('tts:'));
      if (all.length > CACHE_LIMIT) for (const k of all.slice(0, all.length - CACHE_LIMIT)) await idbDel(k);
    })
    .catch(() => undefined);
  return blob;
}

function playBlob(blob: Blob, id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    audioEl ??= new Audio();
    const a = audioEl;
    const url = URL.createObjectURL(blob);
    const done = () => {
      URL.revokeObjectURL(url);
      a.onended = null;
      a.onerror = null;
    };
    a.onended = () => {
      done();
      resolve();
    };
    a.onerror = () => {
      done();
      reject(new Error('audio error'));
    };
    a.src = url;
    if (id !== runId) {
      done();
      resolve();
      return;
    }
    a.play().catch((e) => {
      done();
      reject(e);
    });
  });
}

const useOpenai = () => config.engine === 'openai' && !!config.openaiKey.trim();

// ------------------------------------------------------------------ playing one line

/** Speak one line with the active engine and resolve when it has finished (or was cancelled). */
function say(text: string, rate: number, p: VoiceProfile | undefined, id: number): Promise<void> {
  const viaBrowser = () =>
    new Promise<void>((resolve) => {
      if (!ttsSupported() || id !== runId) return resolve();
      const u = utter(text, rate, p);
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });
  if (!useOpenai()) return viaBrowser();
  return openaiAudio(text, rate, p)
    .then((b) => (id === runId ? playBlob(b, id) : undefined))
    .catch(() => {
      if (!warned) {
        warned = true;
        flash('高品質語音暫時無法使用，改用一般語音\nHigh-quality voice unavailable, using the normal voice');
      }
      return viaBrowser();
    });
}

export function stopSpeaking(): void {
  runId++;
  if (ttsSupported()) window.speechSynthesis.cancel();
  if (audioEl) {
    audioEl.onended = null;
    audioEl.onerror = null;
    audioEl.pause();
  }
}

export function speak(text: string, rate = 0.9, profile?: VoiceProfile): void {
  if (!text.trim() || (!ttsSupported() && !useOpenai())) return;
  stopSpeaking();
  void say(text, rate, profile, runId);
}

/** Read several sentences one after another (long texts are unreliable as one utterance). */
export function speakQueue(items: string[], rate: number, onIndex?: (i: number) => void, onEnd?: () => void, profile?: VoiceProfile): void {
  if (!ttsSupported() && !useOpenai()) return;
  stopSpeaking();
  const id = runId;
  void (async () => {
    for (let i = 0; i < items.length; i++) {
      if (id !== runId) return;
      onIndex?.(i);
      await say(items[i], rate, profile, id);
    }
    if (id === runId) onEnd?.();
  })();
}

/** Split text into sentences for reading aloud. */
export function sentencesOf(text: string): string[] {
  return (text.match(/[^.!?\n]+[.!?]*["”')]*/g) ?? []).map((s) => s.trim()).filter((s) => /[A-Za-z]/.test(s));
}

/** Speak one text and resolve when it ends (or is cancelled). lang "zh-TW" uses a Chinese voice (browser engine). */
export function speakOnce(text: string, rate = 0.9, lang: 'en-US' | 'zh-TW' = 'en-US', profile?: VoiceProfile): Promise<void> {
  if (!text.trim()) return Promise.resolve();
  if (lang === 'en-US') return say(text, rate, profile, runId);
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = Math.min(1, rate + 0.1);
    const voices = window.speechSynthesis.getVoices();
    const zh = voices.find((v) => v.lang.replace('_', '-').toLowerCase() === 'zh-tw') ?? voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
    if (zh) u.voice = zh;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

/** Cancel whatever is being spoken without bumping the queue id (used by the commute player). */
export function cancelSpeech(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
  if (audioEl) audioEl.pause();
}

// ------------------------------------------------------------------ two speakers for dialogues
const VOICE_A: VoiceProfile = { gender: 'f', accent: 'US', openai: 'nova', style: 'Natural, friendly conversational tone.' };
const VOICE_B: VoiceProfile = { gender: 'm', accent: 'US', openai: 'onyx', style: 'Natural, relaxed conversational tone.' };

/** Read dialogue lines one by one; the two speakers get different voices (or different pitch when the device has only one). */
export function speakRoles(
  items: { speaker: 'A' | 'B'; text: string }[],
  rate: number,
  onIndex?: (i: number) => void,
  onEnd?: () => void,
  profiles?: { A?: VoiceProfile; B?: VoiceProfile },
): void {
  if (!ttsSupported() && !useOpenai()) return;
  stopSpeaking();
  const id = runId;
  void (async () => {
    for (let i = 0; i < items.length; i++) {
      if (id !== runId) return;
      onIndex?.(i);
      const it = items[i];
      await say(it.text, rate, it.speaker === 'A' ? (profiles?.A ?? VOICE_A) : (profiles?.B ?? VOICE_B), id);
    }
    if (id === runId) onEnd?.();
  })();
}

/** Play a short sample (used by the settings page). */
export function previewVoice(profile?: VoiceProfile): void {
  speak('Hi! Nice to meet you. How was your day?', 0.95, profile);
}

// Voices load asynchronously in some browsers.
if (ttsSupported()) {
  window.speechSynthesis.onvoiceschanged = () => chosenCache.clear();
}
