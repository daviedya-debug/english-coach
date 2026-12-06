import { useState } from 'react';
import SpeakTaskRunner from '../../components/SpeakTaskRunner';
import { generateSpeakTask, MIXED_SCENE, SCENES, TASK_KINDS, type SpeakTask, type TaskKind } from '../../lib/practice';
import { recordScore } from '../../lib/scores';
import { bumpDaily } from '../../lib/storage';
import type { Settings } from '../../types';

export default function SpeakTaskPage({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [kind, setKind] = useState<TaskKind>('respond');
  const [task, setTask] = useState<SpeakTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async (sceneId: string) => {
    setBusy(true);
    setError('');
    try {
      setTask(await generateSpeakTask(settings, level, kind, SCENES.find((s) => s.id === sceneId) ?? MIXED_SCENE));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (task) {
    return (
      <SpeakTaskRunner
        key={task.id}
        task={task}
        settings={settings}
        onJudged={(r) => {
          recordScore('speak', level, r.score, 5);
          bumpDaily('speaking');
          bumpDaily('conv');
        }}
        onDone={() => setTask(null)}
        onExit={() => setTask(null)}
        doneLabel="再來一題 / Next task"
      />
    );
  }

  return (
    <div className="card stack">
      <h3>🎙️ 口說回答題 / Speaking tasks</h3>
      <p className="muted small">仿多益口說：限時準備、限時回答，AI 用繁體中文給評分與改進建議，再附參考答案。 / TOEIC Speaking style with timed preparation.</p>
      <div className="chips">
        {TASK_KINDS.map((k) => (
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
      {busy && <p className="muted">出題中… / Writing the task…</p>}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}
