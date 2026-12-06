import { useState, type ReactNode } from 'react';
import { flash } from '../lib/flash';
import type { Question } from '../lib/mistakes';

interface Props {
  questions: Question[];
  onAnswer: (q: Question, picked: number, correct: boolean, index: number) => void;
  onFinish: (correctCount: number) => void;
  onExit: () => void;
  /** If given, the quiz does not stop on an end screen: it shows the score briefly and calls this. */
  onComplete?: () => void;
  doneLabel: string;
  /** Optional block shown above each question (e.g. an audio player). */
  renderTop?: (index: number) => ReactNode;
}

/** One question at a time, Traditional Chinese explanation first, then English. */
export default function QuizRunner({ questions, onAnswer, onFinish, onExit, onComplete, doneLabel, renderTop }: Props) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="card stack center">
        <h2>完成！Done 🎉</h2>
        <p className="big">
          {correct} / {questions.length}
        </p>
        <button className="primary" onClick={onExit}>
          {doneLabel}
        </button>
      </div>
    );
  }

  const q = questions[idx];
  const answered = picked !== null;

  const choose = (i: number) => {
    if (answered) return;
    setPicked(i);
    const ok = i === q.answer;
    if (ok) setCorrect((c) => c + 1);
    onAnswer(q, i, ok, idx);
  };

  const next = () => {
    if (idx + 1 >= questions.length) {
      onFinish(correct);
      if (onComplete) {
        flash(`🎉 完成！${correct} / ${questions.length}`);
        onComplete();
      } else setDone(true);
      return;
    }
    setIdx(idx + 1);
    setPicked(null);
  };

  return (
    <div className="card stack">
      <div className="row between">
        <strong>
          {idx + 1} / {questions.length}
        </strong>
        <button className="link" onClick={onExit}>
          離開 / Quit
        </button>
      </div>
      <progress value={idx + (answered ? 1 : 0)} max={questions.length} />
      {renderTop?.(idx)}
      <p className="question">{q.q}</p>
      <div className="stack">
        {q.options.map((o, i) => {
          let cls = 'option';
          if (answered && i === q.answer) cls += ' correct';
          else if (answered && i === picked) cls += ' wrong';
          return (
            <button key={i} className={cls} onClick={() => choose(i)} disabled={answered}>
              {o}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="explain">
          <p>{picked === q.answer ? '✅ 答對了！' : '❌ 再接再厲。'}</p>
          <p>{q.explainZh}</p>
          {q.explainEn && <p className="muted">{q.explainEn}</p>}
          <button className="primary" onClick={next}>
            {idx + 1 >= questions.length ? '完成 / Finish' : '下一題 / Next'}
          </button>
        </div>
      )}
    </div>
  );
}
