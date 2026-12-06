import { useState } from 'react';
import { hasKey } from '../lib/ai';
import { generateGrammar, GRAMMAR_TOPICS, type GrammarTopic } from '../lib/content';
import { addMistake, type Question } from '../lib/mistakes';
import { recordScore } from '../lib/scores';
import { bumpDaily } from '../lib/storage';
import { LEVEL_LABEL, type Settings } from '../types';
import QuizRunner from '../components/QuizRunner';

interface Props {
  settings: Settings;
  onGoSettings: () => void;
}

export default function Grammar({ settings, onGoSettings }: Props) {
  const level = settings.level;
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!level) {
    return (
      <div className="card">
        <p>請先在「今日」頁完成分級測驗。 / Take the placement test first.</p>
      </div>
    );
  }
  if (!hasKey(settings)) {
    return (
      <div className="card stack">
        <p>文法練習需要 AI 金鑰。 / Grammar practice needs an API key.</p>
        <button className="primary" onClick={onGoSettings}>
          前往設定 / Go to Settings
        </button>
      </div>
    );
  }

  const start = async (topic: GrammarTopic | null) => {
    setBusy(true);
    setError('');
    try {
      setQuestions(await generateGrammar(settings, level, topic));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (questions) {
    return (
      <QuizRunner
        questions={questions}
        onAnswer={(q, picked, correct) => {
          if (!correct) addMistake(q, picked, 'grammar', level);
        }}
        onFinish={(n) => {
          bumpDaily('grammar');
          recordScore('grammar', level, n, questions.length);
        }}
        onExit={() => setQuestions(null)}
        onComplete={() => setQuestions(null)}
        doneLabel="再練一組 / Another set"
      />
    );
  }

  return (
    <div className="card stack">
      <h3>文法練習 / Grammar · {LEVEL_LABEL[level]}</h3>
      <p className="muted small">選一個文法重點，AI 出 5 題，答錯的會進錯題本。 / Pick a topic: 5 questions, mistakes go to your notebook.</p>
      <button className="primary" disabled={busy} onClick={() => void start(null)}>
        🎲 綜合練習 / Mixed
      </button>
      {GRAMMAR_TOPICS[level].map((t) => (
        <button key={t.id} disabled={busy} onClick={() => void start(t)}>
          {t.zh}
          <span className="muted small"> · {t.en}</span>
        </button>
      ))}
      {busy && <p className="muted">出題中… / Writing questions…</p>}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}
