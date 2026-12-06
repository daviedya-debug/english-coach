import { useState } from 'react';
import ListenRunner from '../../components/ListenRunner';
import { generateListening, LISTEN_KINDS, loadListens, MIXED_SCENE, SCENES, type ListenKind, type ListenSet } from '../../lib/practice';
import type { Settings } from '../../types';

export default function Listen({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [kind, setKind] = useState<ListenKind>('dialogue');
  const [set, setSet] = useState<ListenSet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(() => loadListens().filter((x) => x.level === level).slice(0, 6));

  const start = async (sceneId: string) => {
    const scene = SCENES.find((x) => x.id === sceneId) ?? MIXED_SCENE;
    setBusy(true);
    setError('');
    try {
      setSet(await generateListening(settings, level, kind, scene));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    setSet(null);
    setHistory(loadListens().filter((x) => x.level === level).slice(0, 6));
  };

  if (set) return <ListenRunner key={set.id} set={set} settings={settings} onComplete={leave} onExit={leave} />;

  return (
    <div className="stack">
      <div className="card stack">
        <h3>🎧 聽力題 / Listening</h3>
        <p className="muted small">仿多益題型。先聽、不看文字，作答後再看原文與中文翻譯。 / TOEIC-style: listen first, read the transcript afterwards.</p>
        <div className="chips">
          {LISTEN_KINDS.map((k) => (
            <button key={k.id} className={kind === k.id ? 'primary' : ''} onClick={() => setKind(k.id)}>
              {k.icon} {k.zh} <span className="muted small">{k.en}</span>
              <span className="muted small block">{k.desc}</span>
            </button>
          ))}
        </div>
        <p>選情境開始 / Pick a setting:</p>
        <div className="chips wrap">
          <button className="primary" disabled={busy} onClick={() => void start('mixed')}>
            🎲 隨機
          </button>
          {SCENES.map((s) => (
            <button key={s.id} disabled={busy} onClick={() => void start(s.id)}>
              {s.zh}
            </button>
          ))}
        </div>
        {busy && <p className="muted">出題中… / Writing the set…</p>}
        {error && <div className="notice">{error}</div>}
      </div>
      {history.length > 0 && (
        <div className="card stack">
          <h3>最近練習 / Recent</h3>
          {history.map((h) => (
            <button key={h.id} onClick={() => setSet({ ...h, id: h.id })}>
              {LISTEN_KINDS.find((k) => k.id === h.kind)?.icon} {h.title}
              <span className="muted small">
                {' '}
                · {h.scene} {h.score !== undefined ? `· ✅ ${h.score}/${h.questions.length}` : ''}
              </span>
            </button>
          ))}
          <p className="muted small">點一下可重練（不會再叫 AI）。 / Tap to replay without using the AI.</p>
        </div>
      )}
    </div>
  );
}
