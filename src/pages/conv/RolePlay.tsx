import { useEffect, useRef, useState } from 'react';
import MicButton from '../../components/MicButton';
import type { AudioClip } from '../../lib/ai';
import { generateRolePlay, judgeRoleLine, MIXED_SCENE, SCENES, type RoleJudge, type RolePlay } from '../../lib/practice';
import { recordScore } from '../../lib/scores';
import { bumpDaily } from '../../lib/storage';
import { speak, stopSpeaking } from '../../lib/tts';
import { useVoice, type VoiceResult } from '../../lib/useVoice';
import type { Settings } from '../../types';

export default function RolePlayPage({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [play, setPlay] = useState<RolePlay | null>(null);
  const [role, setRole] = useState<'A' | 'B' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async (sceneId: string) => {
    setBusy(true);
    setError('');
    try {
      setPlay(await generateRolePlay(settings, level, SCENES.find((s) => s.id === sceneId) ?? MIXED_SCENE));
      setRole(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (play && role) return <Player key={play.id + role} play={play} role={role} settings={settings} onExit={() => { stopSpeaking(); setPlay(null); setRole(null); }} />;

  if (play) {
    return (
      <div className="card stack">
        <h3>👥 {play.title}</h3>
        <p className="muted small">情境：{play.scene}。你要演哪一位？ / Which role do you play?</p>
        <button className="primary" onClick={() => setRole('A')}>
          我演 A（先開口）/ I am A (I start)
        </button>
        <button className="primary" onClick={() => setRole('B')}>
          我演 B（回應）/ I am B (I reply)
        </button>
        <button className="link" onClick={() => setPlay(null)}>
          ← 換情境 / Change
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <h3>🗣️ 角色扮演 / Role play</h3>
      <p className="muted small">
        AI 寫好一段對話，你演其中一個人。看到中文提示後用說的回答（可中英夾雜），每一句都會得到評分和更自然的說法。
        <br />
        You play one side of a short dialogue. Speak your lines; get a score and a better way to say it.
      </p>
      <p>選情境 / Pick a setting:</p>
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
      {busy && <p className="muted">寫對話中… / Writing the script…</p>}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}

function Player({ play, role, settings, onExit }: { play: RolePlay; role: 'A' | 'B'; settings: Settings; onExit: () => void }) {
  const level = settings.level!;
  const [i, setI] = useState(0);
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [judge, setJudge] = useState<RoleJudge | null>(null);
  const [input, setInput] = useState('');
  const [scores, setScores] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const iRef = useRef(0);
  iRef.current = i;

  const line = play.lines[i];
  const mine = line?.speaker === role;
  const myCount = play.lines.filter((l) => l.speaker === role).length;

  // the partner's lines are read aloud as they come up
  useEffect(() => {
    if (!line || mine) return;
    speak(line.en, settings.ttsRate);
    return () => stopSpeaking();
  }, [i, line, mine, settings.ttsRate]);

  const finish = (all: number[]) => {
    recordScore('speak', level, all.reduce((a, b) => a + b, 0), all.length * 5);
    bumpDaily('conv');
    setDone(true);
  };

  const next = (all: number[]) => {
    setHint(false);
    setJudge(null);
    setInput('');
    if (i + 1 >= play.lines.length) finish(all);
    else setI(i + 1);
  };

  const run = async (r: { text?: string; audio?: AudioClip }) => {
    setBusy(true);
    setError('');
    try {
      const out = await judgeRoleLine(settings, level, play.lines.slice(0, i), line, r);
      setJudge(out);
      setScores((s) => [...s, out.score]);
      bumpDaily('speaking');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const voice = useVoice(settings, (r: VoiceResult) => void run(r.kind === 'audio' ? { audio: r.audio } : { text: r.text }));

  if (done) {
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    return (
      <div className="card stack center">
        <h3>完成！Done 🎉</h3>
        <p className="big">{'⭐'.repeat(Math.round(avg))}</p>
        <p className="muted">
          平均 {avg.toFixed(1)} / 5 · 共 {myCount} 句
        </p>
        <button className="primary" onClick={onExit}>
          再來一段 / Another one
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row between small">
        <span className="muted">
          👥 {play.title} · {i + 1} / {play.lines.length}
        </span>
        <button className="link" onClick={onExit}>
          離開 / Quit
        </button>
      </div>
      <progress value={i} max={play.lines.length} />

      {!mine && (
        <div className="stack">
          <div className="bubble assistant">
            <div className="pre en">{line.en}</div>
            <div className="muted small">{line.zh}</div>
            <button className="icon small" onClick={() => speak(line.en, settings.ttsRate)} aria-label="Read aloud">
              🔊
            </button>
          </div>
          <button className="primary" onClick={() => next(scores)}>
            繼續 / Continue ›
          </button>
        </div>
      )}

      {mine && (
        <div className="card stack">
          <div className="label">換你說 / Your turn</div>
          <div className="big">{line.zh}</div>
          {!judge && (
            <>
              <button className="link" onClick={() => setHint((v) => !v)}>
                {hint ? '🙈 隱藏英文提示' : '💡 看英文提示 / Show the English hint'}
              </button>
              {hint && (
                <button className="link pre" onClick={() => speak(line.en, settings.ttsRate)}>
                  🔊 {line.en}
                </button>
              )}
              <MicButton voice={voice} disabled={busy} />
              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!input.trim() || busy) return;
                  void run({ text: input.trim() });
                }}
              >
                <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="或用打字 / or type" disabled={busy} />
                <button className="primary" disabled={busy || !input.trim()}>
                  送出
                </button>
              </form>
              {busy && <p className="muted">老師聽你說… / listening…</p>}
              <button
                className="link"
                onClick={() => {
                  setScores((s) => [...s, 1]);
                  setJudge({ heard: '', score: 1, betterEn: line.en, tipsZh: '先聽示範，再試試看。' });
                }}
              >
                跳過看答案 / Skip and show the answer
              </button>
            </>
          )}
          {judge && (
            <div className="stack">
              <div>{'⭐'.repeat(judge.score)}</div>
              {judge.heard && <div className="small pre">🗣️ {judge.heard}</div>}
              <div>
                <div className="label">可以這樣說 / Say it like this</div>
                <button className="link pre" onClick={() => speak(judge.betterEn, settings.ttsRate)}>
                  🔊 {judge.betterEn}
                </button>
              </div>
              {judge.tipsZh && <div className="small">{judge.tipsZh}</div>}
              <button className="primary" onClick={() => next(scores)}>
                繼續 / Continue ›
              </button>
            </div>
          )}
        </div>
      )}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}
