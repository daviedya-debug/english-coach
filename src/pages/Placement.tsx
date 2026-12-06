import { useState } from 'react';
import { PLACEMENT } from '../data/placement';
import { LEVELS, LEVEL_LABEL, type Level } from '../types';

interface Props {
  onFinish: (level: Level) => void;
  onCancel: () => void;
}

/** Highest level passed (>=3 of 4) while every lower level has at least 2 of 4. Otherwise A1. */
export function scoreLevels(answers: (number | null)[]): { per: Record<Level, number>; level: Level } {
  const per = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;
  PLACEMENT.forEach((q, i) => {
    if (answers[i] === q.answer) per[q.level] += 1;
  });
  let level: Level = 'A1';
  for (let i = 0; i < LEVELS.length; i++) {
    const l = LEVELS[i];
    const lowerOk = LEVELS.slice(0, i).every((x) => per[x] >= 2);
    if (per[l] >= 3 && lowerOk) level = l;
    else break;
  }
  return { per, level };
}

export default function Placement({ onFinish, onCancel }: Props) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => PLACEMENT.map(() => null));
  const [chosen, setChosen] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [pick, setPick] = useState<Level | null>(null);

  if (done) {
    const { per, level } = scoreLevels(answers);
    const selected = pick ?? level;
    return (
      <div className="card stack">
        <h2>測驗結果 / Your result</h2>
        <p>
          建議等級：<strong>{LEVEL_LABEL[level]}</strong>
          <br />
          <span className="muted">Suggested level: {LEVEL_LABEL[level]}</span>
        </p>
        <table className="table">
          <tbody>
            {LEVELS.map((l) => (
              <tr key={l}>
                <td>{LEVEL_LABEL[l]}</td>
                <td>{per[l]} / 4</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          這只是 20 題的快速分級，之後可在設定裡隨時調整。
          <br />
          This is a quick 20-question check. You can change your level in Settings any time.
        </p>
        <label className="field">
          開始學習的等級 / Start at
          <select value={selected} onChange={(e) => setPick(e.target.value as Level)}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABEL[l]}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={() => onFinish(selected)}>
          使用這個等級 / Use this level
        </button>
      </div>
    );
  }

  const q = PLACEMENT[idx];
  const answered = chosen !== null;

  const choose = (i: number) => {
    if (answered) return;
    setChosen(i);
    setAnswers((a) => a.map((v, k) => (k === idx ? i : v)));
  };

  const next = () => {
    if (idx + 1 >= PLACEMENT.length) {
      setDone(true);
      return;
    }
    setIdx(idx + 1);
    setChosen(null);
  };

  return (
    <div className="card stack">
      <div className="row between">
        <strong>
          {idx + 1} / {PLACEMENT.length}
        </strong>
        <button className="link" onClick={onCancel}>
          離開 / Quit
        </button>
      </div>
      <progress value={idx + (answered ? 1 : 0)} max={PLACEMENT.length} />
      <p className="question">{q.q}</p>
      <div className="stack">
        {q.options.map((o, i) => {
          let cls = 'option';
          if (answered && i === q.answer) cls += ' correct';
          else if (answered && i === chosen) cls += ' wrong';
          return (
            <button key={i} className={cls} onClick={() => choose(i)} disabled={answered}>
              {o}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="explain">
          <p>{chosen === q.answer ? '✅ 答對了！' : '❌ 再接再厲。'}</p>
          <p>{q.zh}</p>
          <p className="muted">{q.en}</p>
          <button className="primary" onClick={next}>
            {idx + 1 >= PLACEMENT.length ? '看結果 / See result' : '下一題 / Next'}
          </button>
        </div>
      )}
    </div>
  );
}
