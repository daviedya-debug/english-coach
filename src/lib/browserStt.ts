// Fallback speech recognition using the browser's built-in engine (free, one language at a time).

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type Ctor = new () => SpeechRecognitionLike;

function getCtor(): Ctor | null {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function browserSttSupported(): boolean {
  return getCtor() !== null;
}

export interface BrowserStt {
  stop(): void;
  cancel(): void;
}

export function startBrowserStt(
  lang: 'en-US' | 'zh-TW',
  onDone: (text: string) => void,
  onError: (msg: string) => void,
): BrowserStt {
  const C = getCtor();
  if (!C) throw new Error('這個瀏覽器不支援語音辨識，請改用 Chrome 或 Edge / Speech recognition is not supported here.');
  const rec = new C();
  rec.lang = lang;
  rec.interimResults = false;
  rec.continuous = false;
  let text = '';
  let cancelled = false;
  rec.onresult = (e) => {
    text = '';
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript + ' ';
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech') onError('沒有聽到聲音 / No speech detected');
    else if (e.error === 'not-allowed') onError('麥克風權限被拒絕 / Microphone permission denied');
    else if (e.error !== 'aborted') onError(`語音辨識錯誤 / Recognition error: ${e.error}`);
  };
  rec.onend = () => {
    if (!cancelled && text.trim()) onDone(text.trim());
  };
  rec.start();
  return {
    stop: () => rec.stop(),
    cancel: () => {
      cancelled = true;
      rec.abort();
    },
  };
}
