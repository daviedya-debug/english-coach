import { useEffect, useState } from 'react';
import { hasKey } from '../lib/ai';
import { loadMistakes } from '../lib/mistakes';
import { isDue } from '../lib/srs';
import { getAllCards, loadDaily, streak, today, todayStat } from '../lib/storage';
import { computeProgress, PROMO, type Progress } from '../lib/promotion';
import { LEVEL_LABEL, type Level, type Settings } from '../types';

export type Goto = 'words' | 'drills' | 'reading' | 'conv' | 'speak' | 'grammar' | 'settings';

interface Props {
  settings: Settings;
  onStartPlacement: () => void;
  goto: (t: Goto) => void;
  onStartExam: (target: Level) => void;
  onChangeLevel: (level: Level) => void;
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

export default function Today({ settings, onStartPlacement, goto, onStartExam, onChangeLevel }: Props) {
  const [due, setDue] = useState(0);
  const [total, setTotal] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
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
    void computeProgress(settings).then(setProgress);
  }, [settings]);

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
    { icon: '🎮', label: '今日課程 Lesson', detail: '約 10 分鐘的混合練習（不耗 AI）', done: (stat.drill ?? 0) >= 1, go: 'drills' },
    { icon: '📖', label: '閱讀與聽力 Reading', detail: '1 篇短文 + 理解題', done: (stat.reading ?? 0) >= 1, go: 'reading' },
    { icon: '🎤', label: '口說 Speaking', detail: '對話或跟讀 5 次以上', done: (stat.speaking ?? 0) >= 5, go: 'speak' },
    { icon: '💼', label: '會話 Conversation', detail: '1 組聽力、對話、回答題或搭配詞', done: (stat.conv ?? 0) >= 1, go: 'conv' },
    { icon: '🧩', label: '文法 Grammar', detail: '1 組 5 題', done: (stat.grammar ?? 0) >= 1, go: 'grammar' },
  ];
  const doneCount = items.filter((i) => i.done).length;

  const week = lastDays(7).map((d) => {
    const s = daily[d];
    const n = s ? s.reviewed + s.newLearned + (s.reading ?? 0) * 5 + (s.speaking ?? 0) + (s.grammar ?? 0) * 5 + (s.conv ?? 0) * 5 + (s.drill ?? 0) * 5 : 0;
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

      <LevelUpCard progress={progress} onStartExam={onStartExam} onChangeLevel={onChangeLevel} />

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

function LevelUpCard({
  progress,
  onStartExam,
  onChangeLevel,
}: {
  progress: Progress | null;
  onStartExam: (t: Level) => void;
  onChangeLevel: (l: Level) => void;
}) {
  if (!progress) return null;
  const { next, metrics, days, daysOk, eligible, lowSignal, prev } = progress;
  if (!next) {
    return (
      <div className="card stack">
        <h3>升級進度 / Progress</h3>
        <p>你已經在最高等級，繼續保持！ / You are at the top level.</p>
      </div>
    );
  }
  return (
    <div className="card stack">
      <div className="row between">
        <h3>升級進度 → {LEVEL_LABEL[next]}</h3>
        <span className="muted small">達標 {Math.round(PROMO.need * 100)}%</span>
      </div>
      {metrics.map((m) => (
        <div key={m.key} className="stack">
          <div className="row between small">
            <span>
              {m.ok ? '✅' : '▫️'} {m.label}
            </span>
            <span>{m.value === null ? '資料不足' : `${Math.round(m.value * 100)}%`}</span>
          </div>
          <progress value={m.value === null ? 0 : Math.min(1, m.value / PROMO.need)} max={1} />
          <span className="muted small">{m.detail}</span>
        </div>
      ))}
      <div className="row between small">
        <span>
          {daysOk ? '✅' : '▫️'} 練習天數
        </span>
        <span>
          {days} / {PROMO.days} 天
        </span>
      </div>
      {eligible ? (
        <button className="primary" onClick={() => onStartExam(next)}>
          🎓 你已達標，挑戰升級考！ / Take the level-up exam
        </button>
      ) : (
        <button
          onClick={() => {
            if (confirm('還沒全部達標。要提前挑戰升級考嗎？（約 17 題，會用到 AI 額度）\nNot ready yet. Take the exam early?')) onStartExam(next);
          }}
        >
          提前挑戰（未達標）/ Try early
        </button>
      )}
      <p className="muted small">
        升級考約 17 題：聽力、閱讀、文法、搭配詞各一段，加 1 題口說，答對 {Math.round(PROMO.examNeed * 100)}% 才升級。
      </p>
      {lowSignal && prev && (
        <div className="notice stack">
          <span>最近的正確率偏低，這個等級可能有點難。要不要先回到 {LEVEL_LABEL[prev]} 打穩基礎？不改也可以。</span>
          <button
            onClick={() => {
              if (confirm(`確定改回 ${LEVEL_LABEL[prev]} 嗎？\nMove back to ${LEVEL_LABEL[prev]}?`)) onChangeLevel(prev);
            }}
          >
            改回 {LEVEL_LABEL[prev]}
          </button>
        </div>
      )}
    </div>
  );
}
