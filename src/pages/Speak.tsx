import { useEffect, useRef, useState } from 'react';
import MicButton from '../components/MicButton';
import { hasKey, type ChatMessage } from '../lib/ai';
import { addWordCard } from '../lib/cards';
import {
  converse,
  evaluateShadow,
  generateSentences,
  loadPassages,
  SCENARIOS,
  type Scenario,
  type ShadowResult,
  type ShadowSentence,
  type TurnResult,
} from '../lib/content';
import { DEFAULT_PERSONA, PERSONAS, type Persona } from '../lib/personas';
import { bumpDaily, todayUsage } from '../lib/storage';
import { sentencesOf, speak, stopSpeaking } from '../lib/tts';
import { useVoice, type VoiceResult } from '../lib/useVoice';
import { LEVEL_LABEL, type Settings } from '../types';

interface Props {
  settings: Settings;
  onGoSettings: () => void;
}

export default function Speak({ settings, onGoSettings }: Props) {
  const [mode, setMode] = useState<'talk' | 'shadow'>('talk');

  if (!settings.level) {
    return (
      <div className="card stack">
        <p>請先在「今日」頁完成分級測驗。</p>
        <p className="muted">Please take the placement test on the Today tab first.</p>
      </div>
    );
  }
  // voice through the browser engine needs no key, but the teacher's answers do
  if (!hasKey(settings)) {
    return (
      <div className="card stack">
        <p>口說練習需要 AI 金鑰。請到設定頁貼上 Gemini API 金鑰。</p>
        <p className="muted">Speaking practice needs an API key. Add a Gemini key in Settings.</p>
        <button className="primary" onClick={onGoSettings}>
          前往設定 / Go to Settings
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="seg">
        <button className={mode === 'talk' ? 'primary' : ''} onClick={() => { stopSpeaking(); setMode('talk'); }}>
          💬 對話 Talk
        </button>
        <button className={mode === 'shadow' ? 'primary' : ''} onClick={() => { stopSpeaking(); setMode('shadow'); }}>
          🎯 跟讀 Shadowing
        </button>
      </div>
      {mode === 'talk' ? <Talk settings={settings} /> : <Shadow settings={settings} />}
    </div>
  );
}

// ---------------------------------------------------------------- conversation

interface Turn {
  id: number;
  heard: string;
  result: TurnResult;
}

function Talk({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [persona, setPersona] = useState<Persona>(DEFAULT_PERSONA);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const bottom = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);
  const turnsRef = useRef<Turn[]>([]);
  turnsRef.current = turns;

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, busy]);
  useEffect(() => () => stopSpeaking(), []);

  const history = (): ChatMessage[] => {
    const h: ChatMessage[] = [];
    for (const t of turnsRef.current) {
      if (t.heard) h.push({ role: 'user', content: t.heard });
      if (t.result.replyEn) h.push({ role: 'assistant', content: t.result.replyEn });
    }
    return h;
  };

  const run = async (sc: Scenario, input: { text?: string; audio?: import('../lib/ai').AudioClip } | 'start') => {
    setBusy(true);
    setError('');
    try {
      const result = await converse(settings, level, sc, history(), input, persona);
      const heard = input === 'start' ? '' : result.heard || input.text || '';
      setTurns((t) => [...t, { id: ++idRef.current, heard, result }]);
      if (input !== 'start') bumpDaily('speaking');
      if (settings.autoPlay) speak(result.replyEn, settings.ttsRate, persona.voice);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onVoice = (r: VoiceResult) => {
    if (!scenario || busy) return;
    void run(scenario, r.kind === 'audio' ? { audio: r.audio } : { text: r.text });
  };
  const voice = useVoice(settings, onVoice);

  const begin = (sc: Scenario) => {
    setScenario(sc);
    setTurns([]);
    void run(sc, 'start');
  };

  const addWord = async (en: string, zh: string) => {
    await addWordCard(settings, en, zh);
    setAdded((a) => ({ ...a, [en]: true }));
  };

  if (!scenario) {
    return (
      <div className="card stack">
        <h3>語音對話 / Voice conversation · {LEVEL_LABEL[level]}</h3>
        <p className="muted small">
          用說的就好：可以全部說英文，不會的字直接用中文說，中英夾雜也可以。老師會幫你翻成英文並指出可以怎麼說。
          <br />
          Just speak. Say Chinese for words you don't know. Your teacher will turn it into English.
        </p>
        <p>跟誰說話 / Who do you talk to?</p>
        <div className="chips wrap">
          {PERSONAS.map((p) => (
            <button key={p.id} className={persona.id === p.id ? 'primary' : ''} onClick={() => setPersona(p)}>
              {p.emoji} {p.zh}
            </button>
          ))}
        </div>
        <p className="muted small">{persona.emoji} {persona.blurbZh}</p>
        <p>選一個情境 / Pick a scenario:</p>
        <div className="chips wrap">
          {SCENARIOS.map((s) => (
            <button key={s.id} onClick={() => begin(s)}>
              {s.zh}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const usage = todayUsage();
  return (
    <div className="chat">
      <div className="row between small">
        <span className="muted">
          {persona.emoji} {persona.zh} · {scenario.zh}
        </span>
        <button className="link" onClick={() => { stopSpeaking(); setScenario(null); setTurns([]); }}>
          換情境 / Change
        </button>
      </div>
      <div className="messages">
        {turns.map((t) => (
          <div key={t.id} className="stack">
            {t.heard && <div className="bubble user pre">{t.heard}</div>}
            {(t.result.meantEn || t.result.fixes.length > 0 || t.result.newWords.length > 0 || t.result.pronunciationZh) && (
              <div className="card analysis stack">
                {t.result.meantEn && (
                  <div>
                    <div className="label">💬 可以這樣說 / Say it like this</div>
                    <button className="link pre" onClick={() => speak(t.result.meantEn, settings.ttsRate)}>
                      🔊 {t.result.meantEn}
                    </button>
                  </div>
                )}
                {t.result.fixes.map((f, i) => (
                  <div key={i} className="small">
                    <span className="bad">{f.said}</span> → <span className="good">{f.better}</span>
                    <div className="muted">{f.whyZh}</div>
                  </div>
                ))}
                {t.result.pronunciationZh && <div className="small">🎙️ {t.result.pronunciationZh}</div>}
                {t.result.newWords.map((w) => (
                  <div key={w.en} className="row between small">
                    <span>
                      <strong>{w.en}</strong> = {w.zh}
                    </span>
                    <button disabled={added[w.en]} onClick={() => void addWord(w.en, w.zh)}>
                      {added[w.en] ? '✅' : '＋ 單字卡'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="bubble assistant">
              {t.result.replyZh && <div className="pre">{t.result.replyZh}</div>}
              <div className="pre en">{t.result.replyEn}</div>
              <button className="icon small" onClick={() => speak(t.result.replyEn, settings.ttsRate, persona.voice)} aria-label="Read aloud">
                🔊
              </button>
            </div>
          </div>
        ))}
        {busy && <div className="bubble assistant muted">老師聽你說… / listening…</div>}
        {error && <div className="notice">{error}</div>}
        <div ref={bottom} />
      </div>

      <div className="dock">
      <MicButton voice={voice} disabled={busy} />
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          const t = input.trim();
          if (!t || busy) return;
          setInput('');
          void run(scenario, { text: t });
        }}
      >
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="或用打字 / or type…" disabled={busy} />
        <button className="primary" disabled={busy || !input.trim()}>
          送出
        </button>
      </form>
      </div>
      <div className="muted small center">
        今日 AI 呼叫 {usage.calls} 次 · 語音：{voice.engine === 'ai' ? 'AI 直接聽（中英夾雜）' : '瀏覽器辨識（一次一種語言）'}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shadowing

function wordAccuracy(target: string, heard: string): { pct: number; missed: string[] } {
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
  const a = norm(target);
  const b = new Set(norm(heard));
  const missed = a.filter((w) => !b.has(w));
  return { pct: a.length ? Math.round(((a.length - missed.length) / a.length) * 100) : 0, missed };
}

function Shadow({ settings }: { settings: Settings }) {
  const level = settings.level!;
  const [sentences, setSentences] = useState<ShadowSentence[]>([]);
  const [idx, setIdx] = useState(0);
  const [showZh, setShowZh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ShadowResult | { heard: string; pct: number; missed: string[] } | null>(null);
  const [scenario, setScenario] = useState<Scenario>(SCENARIOS[0]);

  useEffect(() => () => stopSpeaking(), []);

  const target = sentences[idx]?.en ?? '';

  const onVoice = async (r: VoiceResult) => {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      if (r.kind === 'audio') {
        const out = await evaluateShadow(settings, level, target, r.audio);
        // show the text the learner confirmed, so what they see matches what they checked
        setResult(r.transcript ? { ...out, heard: r.transcript } : out);
      } else {
        const acc = wordAccuracy(target, r.text);
        setResult({ heard: r.text, ...acc });
      }
      bumpDaily('speaking');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const voice = useVoice(settings, (r) => void onVoice(r));

  const load = async (kind: 'ai' | 'passage') => {
    setBusy(true);
    setError('');
    try {
      let list: ShadowSentence[];
      if (kind === 'passage') {
        const p = loadPassages()[0];
        if (!p) throw new Error('還沒有存過短文，請先到「閱讀」產生一篇 / No saved passage yet. Generate one in Reading first.');
        list = sentencesOf(p.text)
          .filter((s) => s.split(' ').length <= 20)
          .slice(0, 8)
          .map((en) => ({ en, zh: '' }));
      } else {
        list = await generateSentences(settings, level, scenario);
      }
      setSentences(list);
      setIdx(0);
      setResult(null);
      setShowZh(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!sentences.length) {
    return (
      <div className="card stack">
        <h3>跟讀練習 / Shadowing · {LEVEL_LABEL[level]}</h3>
        <p className="muted small">先聽一句，再自己說一遍，AI 會告訴你哪裡可以更好。 / Listen, repeat, get feedback.</p>
        <label className="field">
          情境 / Scenario
          <select value={scenario.id} onChange={(e) => setScenario(SCENARIOS.find((s) => s.id === e.target.value) ?? SCENARIOS[0])}>
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.zh}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={busy} onClick={() => void load('ai')}>
          {busy ? '產生中…' : '產生 6 句常用句 / Generate 6 sentences'}
        </button>
        <button disabled={busy} onClick={() => void load('passage')}>
          使用最近一篇閱讀短文 / Use my latest reading passage
        </button>
        {error && <div className="notice">{error}</div>}
      </div>
    );
  }

  const stars = 'score' in (result ?? {}) ? (result as ShadowResult).score : null;
  return (
    <div className="stack">
      <div className="row between muted small">
        <span>
          {idx + 1} / {sentences.length}
        </span>
        <button className="link" onClick={() => { stopSpeaking(); setSentences([]); }}>
          換一組 / New set
        </button>
      </div>
      <progress value={idx + 1} max={sentences.length} />
      <div className="card stack center">
        <div className="shadow-text">{target}</div>
        {showZh && sentences[idx].zh && <div className="muted">{sentences[idx].zh}</div>}
        <div className="row gap">
          <button onClick={() => speak(target, 0.65)}>🐢 慢速</button>
          <button className="primary" onClick={() => speak(target, 0.95)}>
            🔊 正常
          </button>
          {sentences[idx].zh && <button onClick={() => setShowZh((v) => !v)}>中文</button>}
        </div>
      </div>

      <MicButton voice={voice} disabled={busy} hint="聽完後按一下，照著說一遍 / Tap and repeat the sentence" />
      {busy && <p className="muted center">評分中… / Scoring…</p>}
      {error && <div className="notice">{error}</div>}

      {result && (
        <div className="card stack">
          {stars !== null ? (
            <div className="big center">{'⭐'.repeat(stars)}{'☆'.repeat(5 - stars)}</div>
          ) : (
            <div className="big center">單字命中率 / Word match: {(result as { pct: number }).pct}%</div>
          )}
          <div className="small">
            <span className="muted">聽到 / Heard:</span> {result.heard}
          </div>
          {'tipsZh' in result && result.tipsZh && <div>{result.tipsZh}</div>}
          {'missed' in result && result.missed.length > 0 && (
            <div className="small">漏掉或不準的字 / Missed: {result.missed.join(', ')}</div>
          )}
          <p className="muted small">發音回饋是 AI 的估計，僅供參考。 / Pronunciation feedback is an AI estimate.</p>
        </div>
      )}

      <div className="row between">
        <button disabled={idx === 0} onClick={() => { stopSpeaking(); setIdx(idx - 1); setResult(null); setShowZh(false); }}>
          ← 上一句
        </button>
        <button disabled={idx + 1 >= sentences.length} onClick={() => { stopSpeaking(); setIdx(idx + 1); setResult(null); setShowZh(false); }}>
          下一句 →
        </button>
      </div>
    </div>
  );
}
