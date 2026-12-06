import { useEffect, useRef, useState } from 'react';
import MicButton from './MicButton';
import { evaluateSpeech, type SpeakTask, type SpeechEval } from '../lib/practice';
import { speak, stopSpeaking } from '../lib/tts';
import { useVoice, type VoiceResult } from '../lib/useVoice';
import type { Settings } from '../types';

interface Props {
  task: SpeakTask;
  settings: Settings;
  /** Called once the answer was judged and the learner pressed the finish button. */
  onDone: (result: SpeechEval) => void;
  /** Called as soon as the answer was judged (used to write scores). */
  onJudged?: (result: SpeechEval) => void;
  onExit: () => void;
  doneLabel?: string;
}

export default function SpeakTaskRunner({ task, settings, onDone, onJudged, onExit, doneLabel }: Props) {
  const level = settings.level!;
  const spoken = task.audioText ?? task.prompt;
  const [phase, setPhase] = useState<'listen' | 'prep' | 'answer'>('listen');
  const [left, setLeft] = useState(task.prepSec);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SpeechEval | null>(null);
  const [input, setInput] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    speak(spoken, Math.min(1, settings.ttsRate + 0.1));
    return () => {
      stopSpeaking();
      if (timer.current !== null) window.clearInterval(timer.current);
    };
  }, [spoken, settings.ttsRate]);

  const startPrep = () => {
    stopSpeaking();
    setPhase('prep');
    setLeft(task.prepSec);
    timer.current = window.setInterval(() => {
      setLeft((n) => {
        if (n <= 1) {
          if (timer.current !== null) window.clearInterval(timer.current);
          setPhase('answer');
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };
  const skipPrep = () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    setPhase('answer');
  };

  const judge = async (r: { text?: string; audio?: import('../lib/ai').AudioClip }) => {
    setBusy(true);
    setError('');
    try {
      const out = await evaluateSpeech(settings, level, task, r);
      setResult(out);
      onJudged?.(out);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const voice = useVoice(settings, (r: VoiceResult) => void judge(r.kind === 'audio' ? { audio: r.audio } : { text: r.text }));

  if (result) {
    return (
      <div className="stack">
        <div className="card stack">
          <h3>評分 / Score · {'⭐'.repeat(result.score)}</h3>
          {result.heard && <div className="small pre">🗣️ {result.heard}</div>}
          {result.goodZh && <div>👍 {result.goodZh}</div>}
          {result.improveZh && <div>💡 {result.improveZh}</div>}
          {result.modelEn && (
            <div>
              <div className="label">參考答案 / Model answer</div>
              <button className="link pre" onClick={() => speak(result.modelEn, settings.ttsRate)}>
                🔊 {result.modelEn}
              </button>
            </div>
          )}
        </div>
        <button className="primary" onClick={() => onDone(result)}>
          {doneLabel ?? '完成 / Done'}
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <div className="row between">
        <strong>{task.kind === 'respond' ? '💬 回答問題' : task.kind === 'retell' ? '🔁 聽後複述' : '🛠️ 提出解決方案'}</strong>
        <button className="link" onClick={onExit}>
          離開 / Quit
        </button>
      </div>

      {phase === 'listen' && (
        <>
          <button className="primary" onClick={() => speak(spoken, Math.min(1, settings.ttsRate + 0.1))}>
            🔊 播放題目 / Play the prompt
          </button>
          <button className="link" onClick={() => setShowText((v) => !v)}>
            {showText ? '🙈 隱藏文字' : '👀 顯示文字與中文'}
          </button>
          {showText && (
            <div className="stack">
              <div className="pre">{spoken}</div>
              <div className="muted small">{task.promptZh}</div>
            </div>
          )}
          <p className="muted small">
            聽完後按「開始準備」：先有 {task.prepSec} 秒準備，再錄音回答（約 {task.speakSec} 秒）。可用中英夾雜。
            <br />
            After listening you get {task.prepSec}s to prepare, then answer in about {task.speakSec}s.
          </p>
          <button onClick={startPrep}>⏱️ 開始準備 / Start preparing</button>
        </>
      )}

      {phase === 'prep' && (
        <div className="stack center">
          <div className="big">⏱️ {left}s</div>
          <div className="pre">{showText ? spoken : '（題目文字已隱藏，可按下方查看）'}</div>
          <button className="link" onClick={() => setShowText((v) => !v)}>
            {showText ? '🙈 隱藏文字' : '👀 顯示文字'}
          </button>
          {task.keyPoints.length > 0 && (
            <div className="muted small">
              提示 / Ideas: {task.keyPoints.join(' · ')}
            </div>
          )}
          <button className="primary" onClick={skipPrep}>
            直接回答 / Answer now
          </button>
        </div>
      )}

      {phase === 'answer' && (
        <div className="stack">
          <div className="muted small pre">{showText ? spoken : ''}</div>
          <MicButton voice={voice} disabled={busy} hint={`說出你的回答，約 ${task.speakSec} 秒 / Speak your answer, about ${task.speakSec}s`} />
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (!input.trim() || busy) return;
              void judge({ text: input.trim() });
            }}
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="或用打字回答 / or type" disabled={busy} />
            <button className="primary" disabled={busy || !input.trim()}>
              送出
            </button>
          </form>
          {busy && <p className="muted">老師評分中… / Judging…</p>}
        </div>
      )}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}
