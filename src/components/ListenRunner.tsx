import { useEffect, useState } from 'react';
import QuizRunner from './QuizRunner';
import { addCollocationCard } from '../lib/cards';
import { addMistake } from '../lib/mistakes';
import { saveListen, type ListenSet } from '../lib/practice';
import { recordScore } from '../lib/scores';
import { bumpDaily } from '../lib/storage';
import { speak, speakRoles, stopSpeaking } from '../lib/tts';
import type { Settings } from '../types';

interface Props {
  set: ListenSet;
  settings: Settings;
  /** Called when the learner leaves the result page (not when quitting in the middle). */
  onComplete: (correct: number, total: number) => void;
  onExit: () => void;
  /** Exam mode: do not save the set or write practice scores. */
  quiet?: boolean;
}

/** Plays one line automatically, with a replay button. */
function LinePlayer({ text, rate }: { text: string; rate: number }) {
  useEffect(() => {
    speak(text, rate);
    return () => stopSpeaking();
  }, [text, rate]);
  return (
    <button className="primary" onClick={() => speak(text, rate)}>
      🔊 再聽一次 / Play again
    </button>
  );
}

function DialoguePlayer({ set, rate }: { set: ListenSet; rate: number }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  const play = () => {
    setPlaying(true);
    speakRoles(
      set.lines.map((l) => ({ speaker: l.speaker, text: l.en })),
      rate,
      undefined,
      () => setPlaying(false),
    );
  };
  return (
    <div className="stack center">
      <button className="primary" onClick={() => (playing ? (stopSpeaking(), setPlaying(false)) : play())}>
        {playing ? '⏹ 停止 / Stop' : '▶ 播放 / Play'}
      </button>
      <span className="muted small">先聽，再作答；可以重複播放。 / Listen first, then answer. Replay as many times as you like.</span>
    </div>
  );
}

export default function ListenRunner({ set, settings, onComplete, onExit, quiet }: Props) {
  const [phase, setPhase] = useState<'quiz' | 'review'>('quiz');
  const [correct, setCorrect] = useState(0);
  const [slow, setSlow] = useState(settings.level === 'A1' || settings.level === 'A2');
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [finished, setFinished] = useState(false);
  const rate = slow ? Math.min(0.75, settings.ttsRate) : 1;
  useEffect(() => () => stopSpeaking(), []);

  const questions = set.questions;

  if (phase === 'quiz') {
    return (
      <div className="stack">
        <div className="card row between small">
          <span>
            🎧 {set.title} <span className="muted">· {set.scene}</span>
          </span>
          <label className="row gap">
            <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> 🐢 慢速
          </label>
        </div>
        <QuizRunner
          questions={questions}
          renderTop={(i) =>
            set.kind === 'qa' ? (
              <div className="center">
                <LinePlayer key={`${set.id}-${i}`} text={set.lines[questions[i].line ?? i]?.en ?? ''} rate={rate} />
              </div>
            ) : (
              <DialoguePlayer set={set} rate={rate} />
            )
          }
          onAnswer={(q, picked, ok, i) => {
            if (ok) return;
            const lq = questions[i];
            const heard = set.kind === 'qa' ? `🎧 “${set.lines[lq.line ?? i]?.en ?? ''}” ` : `🎧 ${set.title}：`;
            if (!quiet) addMistake({ ...q, q: heard + q.q }, picked, 'listening', set.level);
          }}
          onFinish={(n) => {
            setCorrect(n);
            setFinished(true);
            if (!quiet) {
              saveListen({ ...set, score: n });
              recordScore('listen', set.level, n, questions.length);
              bumpDaily('conv');
            }
          }}
          onExit={() => {
            stopSpeaking();
            if (finished) setPhase('review');
            else onExit();
          }}
          onComplete={() => setPhase('review')}
          doneLabel="看原文與重點 / See transcript"
        />
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card stack">
        <h3>
          原文 / Transcript · {correct} / {questions.length}
        </h3>
        <button onClick={() => speakRoles(set.lines.map((l) => ({ speaker: l.speaker, text: l.en })), rate)}>▶ 從頭播放 / Play all</button>
        {set.lines.map((l, i) => (
          <div key={i} className="stack">
            <button className="link pre" onClick={() => speak(l.en, rate)}>
              🔊 {set.kind === 'dialogue' ? `${l.speaker}: ` : ''}
              {l.en}
            </button>
            <div className="muted small">{l.zh}</div>
          </div>
        ))}
      </div>
      {set.collocations.length > 0 && (
        <div className="card stack">
          <h3>重點搭配詞 / Collocations</h3>
          {set.collocations.map((c) => (
            <div key={c.phrase} className="row between">
              <span>
                <button className="link" onClick={() => speak(c.phrase, rate)}>
                  🔊 <strong>{c.phrase}</strong>
                </button>
                <span className="muted small"> {c.zh}</span>
              </span>
              <button
                disabled={added[c.phrase]}
                onClick={async () => {
                  await addCollocationCard(c.phrase, c.zh, set.level, c.example, c.exampleZh);
                  setAdded((a) => ({ ...a, [c.phrase]: true }));
                }}
              >
                {added[c.phrase] ? '✅' : '＋ 單字卡'}
              </button>
            </div>
          ))}
        </div>
      )}
      <button className="primary" onClick={() => onComplete(correct, questions.length)}>
        完成 / Done
      </button>
    </div>
  );
}
