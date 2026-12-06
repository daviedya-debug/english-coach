import { useCallback, useEffect, useRef, useState } from 'react';
import DrillRunner from '../components/DrillRunner';
import SpeakTaskRunner from '../components/SpeakTaskRunner';
import { hasKey } from '../lib/ai';
import { DRILL_INFO, GROUPS, loadPools, makeCourse, makeDrill, makeSet, type Drill, type DrillType, type Pools } from '../lib/drills';
import { generateListening, loadListens, MIXED_SCENE, type SpeakTask } from '../lib/practice';
import { recordScore } from '../lib/scores';
import { bumpDaily } from '../lib/storage';
import { cancelSpeech, speakOnce, stopSpeaking } from '../lib/tts';
import type { Settings } from '../types';

type View = { kind: 'hub' } | { kind: 'run'; id: number; title: string; drills: Drill[]; again: () => void } | { kind: 'commute' } | { kind: 'retell'; task: SpeakTask };

interface Props {
  settings: Settings;
  onGoSettings: () => void;
}

export default function Drills({ settings, onGoSettings }: Props) {
  const [view, setView] = useState<View>({ kind: 'hub' });
  const [pool, setPool] = useState<Pools | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    void loadPools(settings).then(setPool);
  }, [settings]);
  useEffect(refresh, [refresh]);

  if (!settings.level) {
    return (
      <div className="card stack">
        <p>請先在「今日」頁完成分級測驗。</p>
      </div>
    );
  }
  if (!pool) return <div className="card muted">載入中… / Loading…</div>;

  const runSet = (title: string, build: () => Drill[]) => {
    const drills = build();
    if (!drills.length) {
      setError('素材還不夠。請先到「單字」學一些單字（會有例句），或做幾組會話練習。 / Not enough material yet.');
      return;
    }
    setError('');
    const go = () => setView({ kind: 'run', id: Date.now() + Math.random(), title, drills: build(), again: go });
    setView({ kind: 'run', id: Date.now() + Math.random(), title, drills, again: go });
  };

  const back = () => {
    stopSpeaking();
    refresh();
    setView({ kind: 'hub' });
  };

  if (view.kind === 'run') {
    return <DrillRunner key={view.id} drills={view.drills} settings={settings} title={view.title} onExit={back} onAgain={view.again} />;
  }
  if (view.kind === 'commute') return <Commute pool={pool} onExit={back} />;
  if (view.kind === 'retell') {
    return (
      <SpeakTaskRunner
        task={view.task}
        settings={settings}
        onJudged={(r) => {
          recordScore('speak', settings.level!, r.score, 5);
          bumpDaily('speaking');
          bumpDaily('conv');
        }}
        onDone={back}
        onExit={back}
        doneLabel="完成 / Done"
      />
    );
  }

  const startRetell = async () => {
    if (!hasKey(settings)) {
      onGoSettings();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const level = settings.level!;
      const saved = loadListens().filter((x) => x.level === level && (x.kind === 'talk' || x.kind === 'dialogue'));
      const set = saved.length && Math.random() < 0.5 ? saved[Math.floor(Math.random() * saved.length)] : await generateListening(settings, level, 'talk', MIXED_SCENE);
      const text = set.lines.map((l) => l.en).join(' ');
      setView({
        kind: 'retell',
        task: {
          id: set.id,
          kind: 'retell',
          level,
          prompt: `The learner listened to this short talk and must retell the main points in their own words: "${text}"`,
          audioText: text,
          promptZh: set.lines.map((l) => l.zh).join(''),
          prepSec: 5,
          speakSec: 40,
          keyPoints: [],
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const typeButton = (t: DrillType) => (
    <button key={t} onClick={() => runSet(DRILL_INFO[t].zh, () => Array.from({ length: t === 'matchAudio' ? 3 : 8 }, () => makeDrill(t, pool)).filter((d): d is Drill => !!d))}>
      {DRILL_INFO[t].icon} {DRILL_INFO[t].zh}
    </button>
  );

  return (
    <div className="stack">
      <div className="card stack">
        <h3>🎮 今日課程 / Today's lesson</h3>
        <p className="muted small">
          約 18 題、10 分鐘：單字（依熟練度換題型）、句子重組、聽寫、聽力、辨音混在一起。題目來自你的單字卡、會話內容和內建句庫，<strong>不用 AI，也不耗額度</strong>。
          <br />
          Mixed drills from your own cards, no AI needed.
        </p>
        <button className="primary" onClick={() => runSet("今日課程", () => makeCourse(pool))}>
          ▶ 開始今日課程 / Start
        </button>
        <p className="muted small">
          目前素材：{pool.vocab.length} 個有中文的單字 · {pool.sentences.length} 個句子
        </p>
        {error && <div className="notice">{error}</div>}
      </div>

      {GROUPS.map((g) => (
        <div key={g.id} className="card stack">
          <h3>
            {g.icon} {g.zh}
          </h3>
          <p className="muted small">{g.desc}</p>
          <button className="primary" onClick={() => runSet(g.zh, () => makeSet(g.types, pool, 10))}>
            綜合 10 題 / Mixed 10
          </button>
          <div className="chips wrap">{g.types.map((t) => typeButton(t))}</div>
        </div>
      ))}

      <div className="card stack">
        <h3>🧠 更多聽力方式</h3>
        <button disabled={busy} onClick={() => void startRetell()}>
          🔁 聽後複述：聽一小段，用自己的話說（需要 AI）
        </button>
        <button onClick={() => setView({ kind: 'commute' })}>🚶 通勤模式：句子自動連播，免看螢幕</button>
        {busy && <p className="muted">準備中… / Preparing…</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- commute mode
function Commute({ pool, onExit }: { pool: Pools; onExit: () => void }) {
  const [count, setCount] = useState(15);
  const [withZh, setWithZh] = useState(true);
  const [pause, setPause] = useState(3);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState<{ i: number; en: string; zh: string; step: string } | null>(null);
  const token = useRef(0);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  const stop = useCallback(() => {
    token.current++;
    cancelSpeech();
    setPlaying(false);
    void lock.current?.release().catch(() => undefined);
    lock.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const wait = (ms: number, id: number) => new Promise<void>((res) => window.setTimeout(res, id === token.current ? ms : 0));

  const start = async () => {
    const id = ++token.current;
    setPlaying(true);
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      lock.current = (await wl?.request('screen')) ?? null;
    } catch {
      /* not supported or refused */
    }
    const list = [...pool.sentences].sort(() => Math.random() - 0.5).slice(0, count);
    for (let i = 0; i < list.length && id === token.current; i++) {
      const s = list[i];
      const show = (step: string) => setNow({ i: i + 1, en: s.en, zh: s.zh, step });
      show('🔊 聽 / Listen');
      await speakOnce(s.en, 0.9);
      if (id !== token.current) break;
      show('🗣️ 跟著說 / Repeat');
      await wait(pause * 1000, id);
      if (id !== token.current) break;
      if (withZh) {
        show('🇹🇼 中文');
        await speakOnce(s.zh, 0.9, 'zh-TW');
        if (id !== token.current) break;
      }
      show('🐢 慢速 / Slow');
      await speakOnce(s.en, 0.7);
      await wait(1200, id);
    }
    if (id === token.current) {
      stop();
      bumpDaily('drill');
      setNow(null);
    }
  };

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row between">
          <h3>🚶 通勤模式 / Commute mode</h3>
          <button
            className="link"
            onClick={() => {
              stop();
              onExit();
            }}
          >
            離開
          </button>
        </div>
        <p className="muted small">
          每句的順序：英文 → 停頓讓你跟著說 → 中文意思 → 慢速英文。需要保持螢幕開啟（會嘗試阻止螢幕關閉）；手機鎖屏後語音可能會停。
          <br />
          Keep the screen on; speech may stop when the phone locks.
        </p>
        <label className="field">
          句數 / Sentences：{count}
          <input type="range" min={5} max={30} step={5} value={count} disabled={playing} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <label className="field">
          跟說停頓 / Pause：{pause} 秒
          <input type="range" min={2} max={8} value={pause} disabled={playing} onChange={(e) => setPause(Number(e.target.value))} />
        </label>
        <label className="row gap">
          <input type="checkbox" checked={withZh} disabled={playing} onChange={(e) => setWithZh(e.target.checked)} /> 念出中文意思
        </label>
        {!playing ? (
          <button className="primary" disabled={!pool.sentences.length} onClick={() => void start()}>
            ▶ 開始播放 / Play
          </button>
        ) : (
          <button className="primary" onClick={stop}>
            ⏹ 停止 / Stop
          </button>
        )}
        {!pool.sentences.length && <p className="notice">還沒有句子可播放，請先學一些單字或做會話練習。</p>}
      </div>
      {now && (
        <div className="card stack center">
          <div className="muted small">
            {now.i} / {count} · {now.step}
          </div>
          <div className="big pre">{now.en}</div>
          <div className="muted">{now.zh}</div>
        </div>
      )}
    </div>
  );
}
