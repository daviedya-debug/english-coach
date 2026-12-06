import { useEffect, useState } from 'react';
import { DrillView } from './DrillViews';
import { DRILL_INFO, scoreKindOf, type Drill } from '../lib/drills';
import { recordScore, type ScoreKind } from '../lib/scores';
import { bumpDaily } from '../lib/storage';
import { stopSpeaking } from '../lib/tts';
import type { Settings } from '../types';

interface Props {
  drills: Drill[];
  settings: Settings;
  title: string;
  onExit: () => void;
  onAgain?: () => void;
}

/** Runs a list of drills one by one, with progress, a streak counter and a summary at the end. */
export default function DrillRunner({ drills, settings, title, onExit, onAgain }: Props) {
  const [idx, setIdx] = useState(0);
  const [result, setResult] = useState<boolean | null>(null);
  const [results, setResults] = useState<{ type: Drill['type']; ok: boolean }[]>([]);
  const [streak, setStreak] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => () => stopSpeaking(), []);

  const level = settings.level!;
  const drill = drills[idx];

  const onResult = (ok: boolean) => {
    setResult(ok);
    setStreak((s) => (ok ? s + 1 : 0));
    setResults((r) => [...r, { type: drill.type, ok }]);
  };

  const next = () => {
    stopSpeaking();
    if (idx + 1 >= drills.length) {
      // write one score per kind (listening / speaking / grammar-vocabulary) so the level-up check can use them
      const groups = new Map<ScoreKind, { c: number; t: number }>();
      for (const r of results) {
        const k = scoreKindOf(r.type);
        const g = groups.get(k) ?? { c: 0, t: 0 };
        g.t += 1;
        if (r.ok) g.c += 1;
        groups.set(k, g);
      }
      for (const [k, g] of groups) recordScore(k, level, g.c, g.t);
      bumpDaily('drill');
      setDone(true);
    } else {
      setIdx(idx + 1);
      setResult(null);
    }
  };

  if (done) {
    const good = results.filter((r) => r.ok).length;
    return (
      <div className="card stack center">
        <h2>完成！Done 🎉</h2>
        <p className="big">
          {good} / {results.length}
        </p>
        <p className="muted small">答對 {Math.round((good / Math.max(1, results.length)) * 100)}%。成績會計入升級進度。</p>
        {onAgain && (
          <button className="primary" onClick={onAgain}>
            再來一組 / Another set
          </button>
        )}
        <button onClick={onExit}>回練習中心 / Back</button>
      </div>
    );
  }

  const info = DRILL_INFO[drill.type];
  return (
    <div className="stack">
      <div className="card stack">
        <div className="row between">
          <strong>
            {info.icon} {info.zh}
          </strong>
          <span className="muted small">
            {title} · {idx + 1} / {drills.length} {streak >= 3 ? `· 🔥${streak}` : ''}
          </span>
          <button
            className="link"
            onClick={() => {
              stopSpeaking();
              onExit();
            }}
          >
            離開
          </button>
        </div>
        <progress value={idx + (result !== null ? 1 : 0)} max={drills.length} />
      </div>
      <div className="card stack">
        <DrillView key={idx} drill={drill} settings={settings} onResult={onResult} />
      </div>
      {result !== null && ['choice', 'cloze', 'minimalPair', 'numbers', 'reduction'].includes(drill.type) && (
        <div className={`explain ${result ? 'good' : 'bad'}`}>
          <strong>{result ? '✅ 答對了！' : '❌ 再接再厲'}</strong>
        </div>
      )}
      {result !== null && (
        <button className="primary" onClick={next}>
          {idx + 1 >= drills.length ? '完成 / Finish' : '繼續 / Continue ›'}
        </button>
      )}
    </div>
  );
}
