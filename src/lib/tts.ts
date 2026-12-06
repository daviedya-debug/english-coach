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

// Voices load asynchronously in some browsers.
if (ttsSupported()) {
  window.speechSynthesis.onvoiceschanged = () => {
    cachedVoice = null;
  };
}
