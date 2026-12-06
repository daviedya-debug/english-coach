import { useEffect, useRef, useState } from 'react';
import ListenRunner from '../components/ListenRunner';
import QuizRunner from '../components/QuizRunner';
import SpeakTaskRunner from '../components/SpeakTaskRunner';
import { generateGrammar, generateReading, type Passage } from '../lib/content';
import {
  clozeQuestions,
  generateCollocations,
  generateListening,
  generateSpeakTask,
  MIXED_SCENE,
  spotQuestions,
  type ListenSet,
  type SpeakTask,
} from '../lib/practice';
import type { Question } from '../lib/mistakes';
import { PROMO } from '../lib/promotion';
import { recordScore } from '../lib/scores';
import { LEVEL_LABEL, type Level, type Settings } from '../types';

type Stage =
  | { type: 'listen'; label: string; set: ListenSet }
  | { type: 'read'; label: string; passage: Passage }
  | { type: 'quiz'; label: string; questions: Question[] }
  | { type: 'speak'; label: string; task: SpeakTask };

interface Part {
  label: string;
  correct: number;
  total: number;
}

interface Props {
  settings: Settings;
  target: Level;
  onPass: (level: Level) => void;
  onExit: () => void;
}

/** Level-up exam: listening, reading, grammar + collocations, and one speaking task, all at the next level. */
export default function Exam({ settings, target, onPass, onExit }: Props) {
  const [stages, setStages] = useState<Stage[] | null>(null);
  const [error, setError] = useState('');
  const [idx, setIdx] = useState(0);
  const [parts, setParts] = useState<Part[]>([]);
  const finished = useRef(false); // true once the quiz of the current stage was completed

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [listen, passage, grammar, col, task] = await Promise.all([
          generateListening(settings, target, 'dialogue', MIXED_SCENE),
          generateReading(settings, target, 'a work or daily-life situation'),
          generateGrammar(settings, target, null),
          generateCollocations(settings, target, MIXED_SCENE),
          generateSpeakTask(settings, target, 'respond', MIXED_SCENE),
        ]);
        const colQs = [...clozeQuestions(col.items).slice(0, 2), ...spotQuestions(col.items.slice(2)).slice(0, 2)];
        if (live)
          setStages([
            { type: 'listen', label: '聽力 Listening', set: listen },
            { type: 'read', label: '閱讀 Reading', passage },
            { type: 'quiz', label: '文法 Grammar', questions: grammar },
            { type: 'quiz', label: '搭配詞 Collocations', questions: colQs },
            { type: 'speak', label: '口說 Speaking', task },
          ]);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [settings, target]);

  const finishPart = (p: Part) => {
    setParts((x) => [...x, p]);
    setIdx((i) => i + 1);
  };
  const quizDone = (p: Part) => {
    finished.current = true;
    setParts((x) => [...x, p]);
  };
  const quizLeave = () => {
    if (finished.current) {
      finished.current = false;
      setIdx((i) => i + 1);
    } else onExit(); // quit in the middle of a part: abandon the exam
  };

  if (error) {
    return (
      <div className="card stack">
        <div className="notice">{error}</div>
        <button onClick={onExit}>回上一頁 / Back</button>
      </div>
    );
  }
  if (!stages) {
    return (
      <div className="card stack center">
        <h3>準備升級考… / Preparing the exam…</h3>
        <p className="muted small">AI 正在出 {LEVEL_LABEL[target]} 的題目，約需 10 到 20 秒。 / Writing {LEVEL_LABEL[target]} questions.</p>
      </div>
    );
  }

  if (idx >= stages.length) {
    const correct = parts.reduce((a, p) => a + p.correct, 0);
    const total = parts.reduce((a, p) => a + p.total, 0);
    const ratio = total ? correct / total : 0;
    const pass = ratio >= PROMO.examNeed;
    return <Result parts={parts} ratio={ratio} pass={pass} target={target} onPass={() => onPass(target)} onExit={onExit} correct={correct} total={total} />;
  }

  const stage = stages[idx];
  const head = (
    <div className="card row between small">
      <strong>
        🎓 升級考 → {LEVEL_LABEL[target]} · {idx + 1} / {stages.length} · {stage.label}
      </strong>
      <button className="link" onClick={() => confirm('要放棄這次升級考嗎？\nQuit the exam?') && onExit()}>
        放棄 / Quit
      </button>
    </div>
  );

  if (stage.type === 'listen') {
    return (
      <div className="stack">
        {head}
        <ListenRunner
          key={idx}
          quiet
          set={stage.set}
          settings={settings}
          onComplete={(c, t) => finishPart({ label: stage.label, correct: c, total: t })}
          onExit={onExit}
        />
      </div>
    );
  }
  if (stage.type === 'read') {
    return (
      <div className="stack">
        {head}
        <div className="card stack">
          <h3>{stage.passage.title}</h3>
          <div className="pre">{stage.passage.text}</div>
        </div>
        <QuizRunner
          key={idx}
          questions={stage.passage.questions}
          onAnswer={() => undefined}
          onFinish={(n) => quizDone({ label: stage.label, correct: n, total: stage.passage.questions.length })}
          onExit={quizLeave}
          doneLabel="下一部分 / Next part"
        />
      </div>
    );
  }
  if (stage.type === 'quiz') {
    return (
      <div className="stack">
        {head}
        <QuizRunner
          key={idx}
          questions={stage.questions}
          onAnswer={() => undefined}
          onFinish={(n) => quizDone({ label: stage.label, correct: n, total: stage.questions.length })}
          onExit={quizLeave}
          doneLabel="下一部分 / Next part"
        />
      </div>
    );
  }
  return (
    <div className="stack">
      {head}
      <SpeakTaskRunner
        key={idx}
        task={stage.task}
        settings={{ ...settings, level: target }}
        onDone={(r) => finishPart({ label: stage.label, correct: r.score >= 3 ? 1 : 0, total: 1 })}
        onExit={onExit}
        doneLabel="看成績 / See my result"
      />
    </div>
  );
}

function Result({
  parts,
  ratio,
  pass,
  target,
  correct,
  total,
  onPass,
  onExit,
}: {
  parts: Part[];
  ratio: number;
  pass: boolean;
  target: Level;
  correct: number;
  total: number;
  onPass: () => void;
  onExit: () => void;
}) {
  useEffect(() => {
    recordScore('exam', target, correct, total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const weak = parts.filter((p) => p.total && p.correct / p.total < PROMO.examNeed).map((p) => p.label);
  return (
    <div className="card stack">
      <h2>{pass ? '🎉 恭喜通過！' : '這次還差一點'}</h2>
      <p className="big">
        {correct} / {total}（{Math.round(ratio * 100)}%）
      </p>
      {parts.map((p) => (
        <div key={p.label} className="row between small">
          <span>{p.label}</span>
          <span>
            {p.correct} / {p.total}
          </span>
        </div>
      ))}
      {pass ? (
        <>
          <p>
            你可以升到 <strong>{LEVEL_LABEL[target]}</strong>。等級會自動同步到你的其他裝置。
          </p>
          <button className="primary" onClick={onPass}>
            升級到 {LEVEL_LABEL[target]} / Move up
          </button>
        </>
      ) : (
        <>
          <p>及格標準是 {Math.round(PROMO.examNeed * 100)}%。{weak.length ? `建議先加強：${weak.join('、')}。` : ''}</p>
          <p className="muted small">準備好之後可以再挑戰；等級維持不變。 / You stay at your current level; try again when ready.</p>
          <button className="primary" onClick={onExit}>
            回今日 / Back
          </button>
        </>
      )}
    </div>
  );
}
