let cachedVoice: SpeechSynthesisVoice | null = null;
let runId = 0;

function pickVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  if (cachedVoice) return cachedVoice;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (!voices.length) return null;
  // Prefer US English, then any English; prefer higher-quality-sounding names.
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang === 'en-US' ? 10 : 0) +
    (/google|natural|neural|premium|enhanced|samantha|aria|jenny/i.test(v.name) ? 5 : 0) +
    (v.localService ? 0 : 1);
  cachedVoice = [...voices].sort((a, b) => score(b) - score(a))[0];
  return cachedVoice;
}

export function ttsSupported(): boolean {
  return 'speechSynthesis' in window;
}

function utter(text: string, rate: number): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  const v = pickVoice();
  if (v) u.voice = v;
  return u;
}

export function stopSpeaking(): void {
  runId++;
  if (ttsSupported()) window.speechSynthesis.cancel();
}

export function speak(text: string, rate = 0.9): void {
  if (!ttsSupported() || !text.trim()) return;
  stopSpeaking();
  window.speechSynthesis.speak(utter(text, rate));
}

/** Read several sentences one after another (long texts are unreliable as one utterance). */
export function speakQueue(items: string[], rate: number, onIndex?: (i: number) => void, onEnd?: () => void): void {
  if (!ttsSupported()) return;
  stopSpeaking();
  const id = runId;
  let i = 0;
  const next = () => {
    if (id !== runId) return;
    if (i >= items.length) {
      onEnd?.();
      return;
    }
    onIndex?.(i);
    const u = utter(items[i++], rate);
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  };
  next();
}

/** Split text into sentences for reading aloud. */
export function sentencesOf(text: string): string[] {
  return (text.match(/[^.!?\n]+[.!?]*["”')]*/g) ?? []).map((s) => s.trim()).filter((s) => /[A-Za-z]/.test(s));
}

/** Speak one text and resolve when it ends (or is cancelled). lang "zh-TW" uses a Chinese voice. */
export function speakOnce(text: string, rate = 0.9, lang: 'en-US' | 'zh-TW' = 'en-US'): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported() || !text.trim()) return resolve();
    const u = lang === 'en-US' ? utter(text, rate) : new SpeechSynthesisUtterance(text);
    if (lang !== 'en-US') {
      u.lang = lang;
      u.rate = Math.min(1, rate + 0.1);
      const zh = window.speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase() === 'zh-tw') ?? window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('zh'));
      if (zh) u.voice = zh;
    }
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

/** Cancel whatever is being spoken without bumping the queue id (used by the commute player). */
export function cancelSpeech(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

// ---- two speakers for dialogues
let pair: [SpeechSynthesisVoice | null, SpeechSynthesisVoice | null] | null = null;
function pickPair(): [SpeechSynthesisVoice | null, SpeechSynthesisVoice | null] {
  if (pair) return pair;
  const first = pickVoice();
  if (!first) return [null, null];
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en') && v.name !== first.name);
  const male = /male|david|mark|guy|daniel|james|george|ryan|brian|alex|fred|thomas/i;
  const firstIsMale = male.test(first.name) && !/female/i.test(first.name);
  const other = voices.find((v) => male.test(v.name) !== firstIsMale) ?? voices.find((v) => v.lang === first.lang) ?? voices[0] ?? null;
  pair = [first, other];
  return pair;
}

/** Read dialogue lines one by one; speaker A and B get different voices (or different pitch when only one voice exists). */
export function speakRoles(
  items: { speaker: 'A' | 'B'; text: string }[],
  rate: number,
  onIndex?: (i: number) => void,
  onEnd?: () => void,
): void {
  if (!ttsSupported()) return;
  stopSpeaking();
  const id = runId;
  const [v1, v2] = pickPair();
  let i = 0;
  const next = () => {
    if (id !== runId) return;
    if (i >= items.length) {
      onEnd?.();
      return;
    }
    onIndex?.(i);
    const it = items[i++];
    const u = utter(it.text, rate);
    if (it.speaker === 'B') {
      if (v2) u.voice = v2;
      else u.pitch = 0.75;
    } else {
      if (v1) u.voice = v1;
      if (!v2) u.pitch = 1.15;
    }
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  };
  next();
}

// Voices load asynchronously in some browsers.
if (ttsSupported()) {
  window.speechSynthesis.onvoiceschanged = () => {
    cachedVoice = null;
    pair = null;
  };
}
