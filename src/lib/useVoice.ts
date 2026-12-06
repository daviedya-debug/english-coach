import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioClip } from './ai';
import { startBrowserStt, type BrowserStt } from './browserStt';
import { startRecorder, type Recorder } from './recorder';
import { stopSpeaking } from './tts';
import { transcribeClip } from './transcribe';
import type { Settings } from '../types';

export type VoiceResult = { kind: 'audio'; audio: AudioClip; transcript?: string } | { kind: 'text'; text: string };

/** A recording waiting for the learner to check the recognized text. */
export interface PendingVoice {
  text: string;
  audio?: AudioClip;
  /** Why there is no automatic transcript, if so. */
  note?: string;
}
export type VoiceEngine = 'ai' | 'browser';

const MAX_SECONDS = 60;

export function resolveEngine(s: Settings): VoiceEngine {
  const aiOk = s.provider === 'gemini' && !!s.geminiKey.trim();
  if (s.voiceEngine === 'browser') return 'browser';
  if (s.voiceEngine === 'ai') return aiOk ? 'ai' : 'browser';
  return aiOk ? 'ai' : 'browser';
}

export interface Voice {
  engine: VoiceEngine;
  state: 'idle' | 'recording';
  seconds: number;
  error: string;
  browserLang: 'en-US' | 'zh-TW';
  setBrowserLang: (l: 'en-US' | 'zh-TW') => void;
  /** Recognized text waiting for confirmation (null when nothing is pending). */
  pending: PendingVoice | null;
  transcribing: boolean;
  /** Send the pending recording on, using the (possibly edited) text. */
  confirm: (text: string) => void;
  /** Throw the pending recording away. */
  discard: () => void;
  toggle: () => void;
  cancel: () => void;
}

/** Press once to start, press again to stop. The result is handed to onResult. */
export function useVoice(settings: Settings, onResult: (r: VoiceResult) => void): Voice {
  const engine = resolveEngine(settings);
  const [state, setState] = useState<'idle' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<PendingVoice | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [browserLang, setBrowserLang] = useState<'en-US' | 'zh-TW'>('en-US');
  const rec = useRef<Recorder | null>(null);
  const stt = useRef<BrowserStt | null>(null);
  const tick = useRef<number | null>(null);
  const cb = useRef(onResult);
  cb.current = onResult;
  const review = settings.reviewTranscript !== false;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const clearTick = () => {
    if (tick.current !== null) window.clearInterval(tick.current);
    tick.current = null;
  };

  const cancel = useCallback(() => {
    rec.current?.cancel();
    stt.current?.cancel();
    rec.current = null;
    stt.current = null;
    clearTick();
    setState('idle');
    setSeconds(0);
  }, []);

  useEffect(() => cancel, [cancel]); // stop everything when the page unmounts

  const finishAi = useCallback(async () => {
    const r = rec.current;
    rec.current = null;
    clearTick();
    setState('idle');
    setSeconds(0);
    if (!r) return;
    try {
      const audio = await r.stop();
      if (!review) {
        cb.current({ kind: 'audio', audio });
        return;
      }
      setTranscribing(true);
      try {
        setPending({ text: await transcribeClip(settingsRef.current, audio), audio });
      } catch (e) {
        // no transcript: let the learner type it, or send the recording as is
        setPending({ text: '', audio, note: `自動辨識失敗（${(e as Error).message}），可手動輸入，或直接送出錄音。` });
      } finally {
        setTranscribing(false);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [review]);

  const confirm = useCallback((text: string) => {
    const p = pending;
    setPending(null);
    if (!p) return;
    const t = text.trim();
    if (p.audio && (t === p.text.trim() || !t)) cb.current({ kind: 'audio', audio: p.audio, transcript: t || undefined });
    else if (t) cb.current({ kind: 'text', text: t });
  }, [pending]);

  const discard = useCallback(() => setPending(null), []);

  const toggle = useCallback(() => {
    setError('');
    setPending(null);
    if (state === 'recording') {
      if (engine === 'ai') void finishAi();
      else {
        stt.current?.stop(); // result arrives through onDone
        clearTick();
        setState('idle');
        setSeconds(0);
      }
      return;
    }
    stopSpeaking();
    const begin = () => {
      setState('recording');
      setSeconds(0);
      const t0 = Date.now();
      tick.current = window.setInterval(() => setSeconds(Math.floor((Date.now() - t0) / 1000)), 250);
    };
    if (engine === 'ai') {
      startRecorder(MAX_SECONDS, () => void finishAi())
        .then((r) => {
          rec.current = r;
          begin();
        })
        .catch((e: Error) => setError(e.name === 'NotAllowedError' ? '麥克風權限被拒絕 / Microphone permission denied' : e.message));
    } else {
      try {
        stt.current = startBrowserStt(
          browserLang,
          (text) => {
            stt.current = null;
            if (settingsRef.current.reviewTranscript !== false) setPending({ text });
            else cb.current({ kind: 'text', text });
          },
          (msg) => {
            setError(msg);
            cancel();
          },
        );
        begin();
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }, [state, engine, browserLang, finishAi, cancel]);

  return { engine, state, seconds, error, browserLang, setBrowserLang, pending, transcribing, confirm, discard, toggle, cancel };
}
