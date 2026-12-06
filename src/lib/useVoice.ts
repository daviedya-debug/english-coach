import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioClip } from './ai';
import { startBrowserStt, type BrowserStt } from './browserStt';
import { startRecorder, type Recorder } from './recorder';
import { stopSpeaking } from './tts';
import type { Settings } from '../types';

export type VoiceResult = { kind: 'audio'; audio: AudioClip } | { kind: 'text'; text: string };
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
  toggle: () => void;
  cancel: () => void;
}

/** Press once to start, press again to stop. The result is handed to onResult. */
export function useVoice(settings: Settings, onResult: (r: VoiceResult) => void): Voice {
  const engine = resolveEngine(settings);
  const [state, setState] = useState<'idle' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [browserLang, setBrowserLang] = useState<'en-US' | 'zh-TW'>('en-US');
  const rec = useRef<Recorder | null>(null);
  const stt = useRef<BrowserStt | null>(null);
  const tick = useRef<number | null>(null);
  const cb = useRef(onResult);
  cb.current = onResult;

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
      cb.current({ kind: 'audio', audio: await r.stop() });
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const toggle = useCallback(() => {
    setError('');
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
            cb.current({ kind: 'text', text });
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

  return { engine, state, seconds, error, browserLang, setBrowserLang, toggle, cancel };
}
