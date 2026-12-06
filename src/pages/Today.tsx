import { useEffect, useState } from 'react';
import { hasKey } from '../lib/ai';
import { loadMistakes } from '../lib/mistakes';
import { isDue } from '../lib/srs';
import { getAllCards, loadDaily, streak, today, todayStat } from '../lib/storage';
import { LEVEL_LABEL, type Settings } from '../types';

export type Goto = 'words' | 'reading' | 'speak' | 'grammar' | 'settings';

interface Props {
  settings: Settings;
  onStartPlacement: () => void;
  goto: (t: Goto) => void;
}

function lastDays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export default function Today({ settings, onStartPlacement, goto }: Props) {
  const [due, setDue] = useState(0);
  const [total, setTotal] = useState(0);
  const stat = todayStat();
  const days = streak();
  const daily = loadDaily();
  const mistakes = loadMistakes().length;

  useEffect(() => {
    void getAllCards().then((cards) => {
      const now = new Date();
      setTotal(cards.filter((c) => !c.known).length);
      setDue(cards.filter((c) => !c.known && isDue(c.fsrs, now)).length);
    });
  }, []);

  if (!settings.level) {
    return (
      <div className="card stack">
        <h2>歡迎！Welcome 👋</h2>
        <p>先花 5 分鐘做 20 題的分級測驗，我們就知道從哪個等級開始。</p>
        <p className="muted">Take a quick 20-question test so we know where to start.</p>
        <button className="primary" onClick={onStartPlacement}>
          開始分級測驗 / Start placement test
        </button>
        {!hasKey(settings) && (
          <p className="notice">
            小提醒：想要中文釋義、閱讀和口說，請先到設定頁貼上 Gemini API 金鑰（免費申請）。
            <br />
            <button className="link" onClick={() => goto('settings')}>
              前往設定 / Go to Settings
            </button>
          </p>
        )}
      </div>
    );
  }

  const newLeft = Math.max(0, settings.newPerDay - stat.newLearned);
  const vocabDone = newLeft === 0 && due === 0;
  const items: { icon: string; label: string; detail: string; done: boolean; go: Goto }[] = [
    { icon: '🗂️', label: '單字 Vocabulary', detail: `${due} 張待複習 · 新字還有 ${newLeft} 個`, done: vocabDone, go: 'words' },
    { icon: '📖', label: '閱讀與聽力 Reading', detail: '1 篇短文 + 理解題', done: (stat.reading ?? 0) >= 1, go: 'reading' },
    { icon: '🎤', label: '口說 Speaking', detail: '對話或跟讀 5 次以上', done: (stat.speaking ?? 0) >= 5, go: 'speak' },
    { icon: '🧩', label: '文法 Grammar', detail: '1 組 5 題', done: (stat.grammar ?? 0) >= 1, go: 'grammar' },
  ];
  const doneCount = items.filter((i) => i.done).length;

  const week = lastDays(7).map((d) => {
    const s = daily[d];
    const n = s ? s.reviewed + s.newLearned + (s.reading ?? 0) * 5 + (s.speaking ?? 0) + (s.grammar ?? 0) * 5 : 0;
    return { d, n };
  });
  const max = Math.max(1, ...week.map((w) => w.n));

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row between">
          <div>
            <div className="muted small">目前等級 / Level</div>
            <strong className="big">{LEVEL_LABEL[settings.level]}</strong>
          </div>
          <div className="right">
            <div className="muted small">連續天數 / Streak</div>
            <strong className="big">🔥 {days}</strong>
          </div>
        </div>
      </div>

      <div className="card stack">
        <div className="row between">
          <h3>今日計畫 / Today's plan</h3>
          <span className="muted small">
            {doneCount} / {items.length}
          </span>
        </div>
        <progress value={doneCount} max={items.length} />
        {items.map((it) => (
          <button key={it.label} className={`plan-item ${it.done ? 'done' : ''}`} onClick={() => goto(it.go)}>
            <span>{it.done ? '✅' : it.icon}</span>
            <span className="grow">
              <strong>{it.label}</strong>
              <span className="muted small block">{it.detail}</span>
            </span>
            <span className="muted">›</span>
          </button>
        ))}
        <p className="muted small">
          約 15 到 30 分鐘。已學單字 {total} 個 · 錯題 {mistakes} 題 · Words learned: {total}
        </p>
      </div>

      <div className="card stack">
        <h3>最近 7 天 / Last 7 days</h3>
        <div className="bars">
          {week.map((w) => (
            <div key={w.d} className="bar-col" title={`${w.d}: ${w.n}`}>
              <div className={`bar ${w.d === today() ? 'now' : ''}`} style={{ height: `${Math.max(4, (w.n / max) * 70)}px` }} />
              <small className="muted">{w.d.slice(8)}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
