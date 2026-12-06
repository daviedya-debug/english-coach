import { useState } from 'react';
import QuizRunner from '../components/QuizRunner';
import { loadMistakes, removeMistake, resolveMistake, type Mistake } from '../lib/mistakes';

const SOURCE_LABEL: Record<Mistake['source'], string> = {
  grammar: '文法 Grammar',
  reading: '閱讀 Reading',
  listening: '聽力 Listening',
  collocation: '搭配詞 Collocation',
};

export default function Mistakes() {
  const [list, setList] = useState<Mistake[]>(() => loadMistakes());
  const [retry, setRetry] = useState<Mistake[] | null>(null);

  if (retry) {
    return (
      <QuizRunner
        questions={retry}
        onAnswer={(_q, _p, ok, i) => resolveMistake(retry[i].id, ok)}
        onFinish={() => undefined}
        onExit={() => {
          setList(loadMistakes());
          setRetry(null);
        }}
        onComplete={() => {
          setList(loadMistakes());
          setRetry(null);
        }}
        doneLabel="回到錯題本 / Back"
      />
    );
  }

  if (!list.length) {
    return (
      <div className="card stack center">
        <p>🎉 目前沒有錯題。</p>
        <p className="muted small">閱讀題或文法題答錯時會自動收進來；重測連續答對 2 次就會移除。 / Wrong answers collect here; two correct retries in a row clear them.</p>
      </div>
    );
  }

  const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

  return (
    <div className="stack">
      <div className="card stack">
        <h3>錯題本 / Mistakes · {list.length}</h3>
        <button className="primary" onClick={() => setRetry(shuffle(list).slice(0, 8))}>
          重測 {Math.min(8, list.length)} 題 / Retry {Math.min(8, list.length)}
        </button>
        <p className="muted small">連續答對 2 次會自動移除。 / Two correct retries in a row clear an item.</p>
      </div>
      {list.map((m) => (
        <div key={m.id} className="card stack">
          <div className="row between small muted">
            <span>{SOURCE_LABEL[m.source]}</span>
            <button
              className="link"
              onClick={() => {
                removeMistake(m.id);
                setList(loadMistakes());
              }}
            >
              🗑
            </button>
          </div>
          <div>{m.q}</div>
          <div className="small">
            ✅ <strong>{m.options[m.answer]}</strong>
            {m.yourAnswer >= 0 && m.options[m.yourAnswer] && (
              <span className="muted"> · 你選了 {m.options[m.yourAnswer]}</span>
            )}
          </div>
          <div className="small">{m.explainZh}</div>
          {m.explainEn && <div className="small muted">{m.explainEn}</div>}
        </div>
      ))}
    </div>
  );
}
