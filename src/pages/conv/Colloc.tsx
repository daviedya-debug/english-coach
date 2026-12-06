import { useEffect, useMemo, useState } from 'react';
import MicButton from '../../components/MicButton';
import QuizRunner from '../../components/QuizRunner';
import { addCollocationCard } from '../../lib/cards';
import { addMistake } from '../../lib/mistakes';
import {
  clozeQuestions,
  evaluateCollocUse,
  generateCollocations,
  loadColSets,
  MIXED_SCENE,
  saveColSet,
  SCENES,
  shuffle,
  spotQuestions,
  type Collocation,
  type ColSet,
  type CollocUse,
} from '../../lib/practice';
import { recordScore } from '../../lib/scores';
import { bumpDaily } from '../../lib/storage';
import { speak, stopSpeaking } from '../../lib/tts';
import { useVoice, type VoiceResult } from '../../lib/useVoice';
import type { Settings } from '../../types';

type Mode = 'overview' | 'match' | 'cloze' | 'spot' | 'say';

export default function Colloc({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [set, setSet] = useState<ColSet | null>(null);
  const [mode, setMode] = useState<Mode>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(() => loadColSets().filter((x) => x.level === level).slice(0, 6));

  useEffect(() => () => stopSpeaking(), []);

  const start = async (sceneId: string) => {
    setBusy(true);
    setError('');
    try {
      const made = await generateCollocations(settings, level, SCENES.find((s) => s.id === sceneId) ?? MIXED_SCENE);
      saveColSet(made);
      setSet(made);
      setMode('overview');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    stopSpeaking();
    setMode('overview');
  };
  const leave = () => {
    stopSpeaking();
    setSet(null);
    setHistory(loadColSets().filter((x) => x.level === level).slice(0, 6));
  };

  if (!set) {
    return (
      <div className="stack">
        <div className="card stack">
          <h3>🔗 搭配詞 / Collocations</h3>
          <p className="muted small">
            學「哪些字會一起用」，例如 make a decision（不是 do a decision）。每組 8 個，有配對、選填空、挑出自然句、開口說四種練習，也能收進單字卡長期複習。
            <br />
            Learn which words go together, like "make a decision".
          </p>
          <p>選主題 / Pick a theme:</p>
          <div className="chips wrap">
            <button className="primary" disabled={busy} onClick={() => void start('mixed')}>
              🎲 綜合
            </button>
            {SCENES.map((s) => (
              <button key={s.id} disabled={busy} onClick={() => void start(s.id)}>
                {s.zh}
              </button>
            ))}
          </div>
          {busy && <p className="muted">整理搭配詞中… / Preparing…</p>}
          {error && <div className="notice">{error}</div>}
        </div>
        {history.length > 0 && (
          <div className="card stack">
            <h3>最近的組 / Recent sets</h3>
            {history.map((h) => (
              <button key={h.id} onClick={() => { setSet(h); setMode('overview'); }}>
                {h.theme}
                <span className="muted small"> · {h.items.length} 個 {h.score !== undefined ? `· ✅ ${h.score}%` : ''}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'cloze' || mode === 'spot') {
    const qs = mode === 'cloze' ? clozeQuestions(set.items) : spotQuestions(set.items);
    return (
      <QuizRunner
        key={mode}
        questions={qs}
        onAnswer={(q, picked, ok) => {
          if (!ok) addMistake(q, picked, 'collocation', level);
        }}
        onFinish={(n) => {
          recordScore('colloc', level, n, qs.length);
          bumpDaily('conv');
          saveColSet({ ...set, score: Math.round((n / qs.length) * 100) });
        }}
        onExit={back}
        doneLabel="回搭配詞 / Back"
      />
    );
  }
  if (mode === 'match') return <Match items={set.items} level={level} onExit={back} />;
  if (mode === 'say') return <Say items={set.items} settings={settings} onExit={back} />;

  return <Overview set={set} settings={settings} setMode={setMode} onLeave={leave} />;
}

function Overview({ set, settings, setMode, onLeave }: { set: ColSet; settings: Settings; setMode: (m: Mode) => void; onLeave: () => void }) {
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const addOne = async (c: Collocation) => {
    await addCollocationCard(c.phrase, c.zh, set.level, c.example, c.exampleZh);
    setAdded((a) => ({ ...a, [c.phrase]: true }));
  };
  return (
    <div className="stack">
      <div className="card stack">
        <div className="row between">
          <h3>🔗 {set.theme}</h3>
          <button className="link" onClick={onLeave}>
            ← 換主題
          </button>
        </div>
        <p className="muted small">先看一遍並跟著唸，再選練習。 / Read and repeat first, then practise.</p>
        <div className="chips wrap">
          <button className="primary" onClick={() => setMode('cloze')}>
            ✏️ 選填空
          </button>
          <button className="primary" onClick={() => setMode('spot')}>
            🔍 挑自然句
          </button>
          <button className="primary" onClick={() => setMode('match')}>
            🧩 配對
          </button>
          <button className="primary" onClick={() => setMode('say')}>
            🎤 開口說
          </button>
        </div>
        <button
          onClick={async () => {
            for (const c of set.items) await addCollocationCard(c.phrase, c.zh, set.level, c.example, c.exampleZh);
            setAdded(Object.fromEntries(set.items.map((c) => [c.phrase, true])));
          }}
        >
          ＋ 全部收進單字卡 / Add all to my cards
        </button>
      </div>
      {set.items.map((c) => (
        <div key={c.phrase} className="card stack">
          <div className="row between">
            <button className="link" onClick={() => speak(c.phrase, settings.ttsRate)}>
              🔊 <strong className="big">{c.phrase}</strong>
            </button>
            <button disabled={added[c.phrase]} onClick={() => void addOne(c)}>
              {added[c.phrase] ? '✅' : '＋'}
            </button>
          </div>
          <div>
            {c.zh} <span className="muted small">{c.pattern}</span>
          </div>
          <button className="link pre" onClick={() => speak(c.example, settings.ttsRate)}>
            🔊 {c.example}
          </button>
          <div className="muted small">{c.exampleZh}</div>
          <div className="small">
            <span className="bad">✗ {c.distractors[0]} {c.b}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- matching game
function Match({ items, level, onExit }: { items: Collocation[]; level: Settings['level'] & string; onExit: () => void }) {
  const round = useMemo(() => shuffle(items).slice(0, 6), [items]);
  const rights = useMemo(() => shuffle(round.map((c) => c.b)), [round]);
  const [left, setLeft] = useState<string | null>(null);
  const [okLeft, setOkLeft] = useState<string[]>([]);
  const [okRight, setOkRight] = useState<string[]>([]);
  const [slips, setSlips] = useState(0);
  const [flash, setFlash] = useState('');
  const finished = okLeft.length === round.length;

  useEffect(() => {
    if (finished) {
      recordScore('colloc', level, Math.max(0, round.length - slips), round.length);
      bumpDaily('conv');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const pickRight = (b: string) => {
    if (!left || okRight.includes(b)) return;
    const c = round.find((x) => x.a === left);
    if (c && c.b === b) {
      setOkLeft((l) => [...l, left]);
      setOkRight((r) => [...r, b]);
      speak(c.phrase, 0.9);
    } else {
      setSlips((n) => n + 1);
      setFlash(b);
      window.setTimeout(() => setFlash(''), 500);
    }
    setLeft(null);
  };

  if (finished) {
    return (
      <div className="card stack center">
        <h3>完成！Done 🎉</h3>
        <p className="muted">答錯 {slips} 次 / {slips} slips</p>
        <button className="primary" onClick={onExit}>
          回搭配詞 / Back
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <div className="row between">
        <strong>🧩 配對 / Match</strong>
        <button className="link" onClick={onExit}>
          離開 / Quit
        </button>
      </div>
      <p className="muted small">先點左邊的字，再點右邊最搭的詞。 / Tap a word on the left, then its partner on the right.</p>
      <div className="pairs">
        <div className="stack">
          {round.map((c) => (
            <button key={c.a} className={`${okLeft.includes(c.a) ? 'option correct' : left === c.a ? 'primary' : ''}`} disabled={okLeft.includes(c.a)} onClick={() => setLeft(c.a)}>
              {c.a}
            </button>
          ))}
        </div>
        <div className="stack">
          {rights.map((b) => (
            <button key={b} className={`${okRight.includes(b) ? 'option correct' : flash === b ? 'option wrong' : ''}`} disabled={okRight.includes(b)} onClick={() => pickRight(b)}>
              {b}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- speaking
function Say({ items, settings, onExit }: { items: Collocation[]; settings: Settings; onExit: () => void }) {
  const level = settings.level!;
  const round = useMemo(() => shuffle(items).slice(0, 5), [items]);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<CollocUse | null>(null);
  const [input, setInput] = useState('');
  const [good, setGood] = useState(0);
  const [done, setDone] = useState(false);
  const c = round[i];

  const judge = async (r: { text?: string; audio?: import('../../lib/ai').AudioClip }) => {
    setBusy(true);
    setError('');
    try {
      const out = await evaluateCollocUse(settings, level, c, r);
      setRes(out);
      if (out.correct) setGood((g) => g + 1);
      bumpDaily('speaking');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const voice = useVoice(settings, (r: VoiceResult) => void judge(r.kind === 'audio' ? { audio: r.audio } : { text: r.text }));

  if (done) {
    return (
      <div className="card stack center">
        <h3>完成！Done 🎉</h3>
        <p className="big">
          {good} / {round.length}
        </p>
        <button className="primary" onClick={onExit}>
          回搭配詞 / Back
        </button>
      </div>
    );
  }

  const next = () => {
    setRes(null);
    setInput('');
    if (i + 1 >= round.length) {
      recordScore('colloc', level, good, round.length);
      bumpDaily('conv');
      setDone(true);
    } else setI(i + 1);
  };

  return (
    <div className="card stack">
      <div className="row between">
        <strong>
          🎤 {i + 1} / {round.length}
        </strong>
        <button className="link" onClick={onExit}>
          離開 / Quit
        </button>
      </div>
      <div className="center stack">
        <div className="big">{c.phrase}</div>
        <div>{c.zh}</div>
        <button className="link" onClick={() => speak(c.phrase, settings.ttsRate)}>
          🔊 聽發音
        </button>
      </div>
      <p className="muted small">用這個搭配詞說一個完整的句子。可以中英夾雜。 / Say one sentence using this phrase.</p>
      {!res && (
        <>
          <MicButton voice={voice} disabled={busy} />
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (!input.trim() || busy) return;
              void judge({ text: input.trim() });
            }}
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="或用打字 / or type" disabled={busy} />
            <button className="primary" disabled={busy || !input.trim()}>
              送出
            </button>
          </form>
          {busy && <p className="muted">老師聽你說… / listening…</p>}
        </>
      )}
      {res && (
        <div className="stack">
          <div>{res.correct ? '✅ 用對了！' : '❌ 再調整一下'}</div>
          {res.heard && <div className="small pre">🗣️ {res.heard}</div>}
          <button className="link pre" onClick={() => speak(res.betterEn, settings.ttsRate)}>
            🔊 {res.betterEn}
          </button>
          {res.tipsZh && <div className="small">{res.tipsZh}</div>}
          <button className="primary" onClick={next}>
            {i + 1 >= round.length ? '完成 / Finish' : '下一個 / Next'}
          </button>
        </div>
      )}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}
