import { useEffect, useMemo, useRef, useState } from 'react';
import MicButton from './MicButton';
import { evaluateShadow } from '../lib/content';
import { checkDictation, normalize, tilesOf, type Drill, type DictationResult } from '../lib/drills';
import { shuffle } from '../lib/practice';
import { speak, stopSpeaking } from '../lib/tts';
import { useVoice, type VoiceResult } from '../lib/useVoice';
import type { Settings } from '../types';

export interface ViewProps<T extends Drill> {
  drill: T;
  settings: Settings;
  onResult: (ok: boolean) => void;
}

const SLOW = 0.65;

/** Play / slow-play buttons. Starts playing by itself when `auto` is set. */
function AudioBar({ text, auto, rate }: { text: string; auto?: boolean; rate: number }) {
  useEffect(() => {
    if (auto) speak(text, rate);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className="row gap center">
      <button className="primary" onClick={() => speak(text, rate)}>
        🔊 播放
      </button>
      <button onClick={() => speak(text, SLOW)}>🐢 慢速</button>
    </div>
  );
}

const Feedback = ({ ok, children }: { ok: boolean; children?: React.ReactNode }) => (
  <div className={`explain ${ok ? 'good' : 'bad'}`}>
    <strong>{ok ? '✅ 答對了！' : '❌ 再接再厲'}</strong>
    {children}
  </div>
);

// ------------------------------------------------------------------ tile builder
interface TileProps {
  target: string[];
  bank: string[];
  joiner: ' ' | '';
  placeholder?: string;
  onResult: (ok: boolean) => void;
  /** Text to show as the correct answer when wrong. */
  answerText: string;
}

function TileBuilder({ target, bank, joiner, placeholder, onResult, answerText }: TileProps) {
  const tiles = useMemo(() => shuffle(bank.map((t, i) => ({ t, i }))), [bank]);
  const [picked, setPicked] = useState<number[]>([]);
  const [done, setDone] = useState<boolean | null>(null);

  const built = picked.map((i) => bank[i]);
  const check = () => {
    const ok = normalize(built.join(joiner)) === normalize(target.join(joiner));
    setDone(ok);
    onResult(ok);
  };

  return (
    <div className="stack">
      <div className={`answerbox ${done === true ? 'ok' : done === false ? 'no' : ''}`}>
        {built.length === 0 && <span className="muted">{placeholder ?? '點選下方單字，組成答案'}</span>}
        {picked.map((i) => (
          <button key={i} className="tile" disabled={done !== null} onClick={() => setPicked((p) => p.filter((x) => x !== i))}>
            {bank[i]}
          </button>
        ))}
      </div>
      <div className="tiles">
        {tiles.map(({ t, i }) => (
          <button key={i} className="tile" disabled={done !== null || picked.includes(i)} onClick={() => setPicked((p) => [...p, i])}>
            {t}
          </button>
        ))}
      </div>
      {done === null && (
        <div className="row gap">
          <button disabled={!picked.length} onClick={() => setPicked([])}>
            清除
          </button>
          <button className="primary grow" disabled={!picked.length} onClick={check}>
            檢查 / Check
          </button>
        </div>
      )}
      {done !== null && (
        <Feedback ok={done}>
          {!done && <div className="pre">正確答案：{answerText}</div>}
        </Feedback>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ vocabulary
export function MatchAudioView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'matchAudio' }>>) {
  const rights = useMemo(() => shuffle(drill.pairs.map((p) => p.zh)), [drill]);
  const [left, setLeft] = useState<string | null>(null);
  const [okEn, setOkEn] = useState<string[]>([]);
  const [okZh, setOkZh] = useState<string[]>([]);
  const [slips, setSlips] = useState(0);
  const [flash, setFlash] = useState('');
  useEffect(() => () => stopSpeaking(), []);

  const pickRight = (zh: string) => {
    if (!left) return;
    const pair = drill.pairs.find((p) => p.en === left);
    if (pair && pair.zh === zh) {
      const en = [...okEn, left];
      setOkEn(en);
      setOkZh((z) => [...z, zh]);
      if (en.length === drill.pairs.length) onResult(slips <= 1);
    } else {
      setSlips((n) => n + 1);
      setFlash(zh);
      window.setTimeout(() => setFlash(''), 500);
    }
    setLeft(null);
  };
  const finished = okEn.length === drill.pairs.length;

  return (
    <div className="stack">
      <p className="muted small">輕觸左邊的喇叭聽單字，再點右邊對應的中文。 / Tap the speaker, then its Chinese meaning.</p>
      <div className="pairs">
        <div className="stack">
          {drill.pairs.map((p) => (
            <button
              key={p.en}
              className={`bigtile ${okEn.includes(p.en) ? 'option correct' : left === p.en ? 'primary' : ''}`}
              disabled={okEn.includes(p.en)}
              onClick={() => {
                setLeft(p.en);
                speak(p.en, settings.ttsRate);
              }}
            >
              {okEn.includes(p.en) ? p.en : '🔊'}
            </button>
          ))}
        </div>
        <div className="stack">
          {rights.map((zh) => (
            <button key={zh} className={`bigtile ${okZh.includes(zh) ? 'option correct' : flash === zh ? 'option wrong' : ''}`} disabled={okZh.includes(zh)} onClick={() => pickRight(zh)}>
              {zh}
            </button>
          ))}
        </div>
      </div>
      {finished && <Feedback ok={slips <= 1}>{slips > 0 && <div>錯了 {slips} 次</div>}</Feedback>}
    </div>
  );
}

export function SpellView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'spell' }>>) {
  const letters = useMemo(() => drill.word.split(''), [drill.word]);
  return (
    <div className="stack">
      <p className="muted small">聽單字，把字母排出來。 / Listen and spell the word.</p>
      <AudioBar text={drill.word} auto rate={settings.ttsRate} />
      <div className="center muted">提示：{drill.zh}</div>
      <TileBuilder target={letters} bank={letters} joiner="" onResult={onResult} answerText={drill.word} />
    </div>
  );
}

export function LettersView({ drill, onResult }: ViewProps<Extract<Drill, { type: 'letters' }>>) {
  const letters = useMemo(() => drill.word.split(''), [drill.word]);
  return (
    <div className="stack">
      <p className="muted small">看中文，把字母排成英文單字。 / Arrange the letters.</p>
      <div className="big center">{drill.zh}</div>
      <TileBuilder target={letters} bank={letters} joiner="" onResult={onResult} answerText={drill.word} />
    </div>
  );
}

export function ChoiceView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'choice' }>>) {
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (drill.dir === 'en2zh') speak(drill.word, settings.ttsRate);
    return () => stopSpeaking();
  }, [drill, settings.ttsRate]);
  return (
    <div className="stack">
      <div className="center stack">
        <div className="big">{drill.prompt}</div>
        {drill.dir === 'en2zh' && (
          <button className="link" onClick={() => speak(drill.word, settings.ttsRate)}>
            🔊 聽發音
          </button>
        )}
      </div>
      <div className="stack">
        {drill.options.map((o, i) => (
          <button
            key={o}
            className={`option ${picked !== null && i === drill.answer ? 'correct' : picked === i ? 'wrong' : ''}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(i);
              if (drill.dir === 'zh2en') speak(drill.word, settings.ttsRate);
              onResult(i === drill.answer);
            }}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ClozeView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'cloze' }>>) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="stack">
      <p className="muted small">選出適合填入空格的字。 / Choose the missing word.</p>
      <div className="question pre">{picked ? drill.audio : drill.sentence}</div>
      <div className="muted small">{drill.zh}</div>
      <div className="stack">
        {drill.options.map((o) => (
          <button
            key={o}
            className={`option ${picked !== null && o === drill.answer ? 'correct' : picked === o ? 'wrong' : ''}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(o);
              speak(drill.audio, settings.ttsRate);
              onResult(o === drill.answer);
            }}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ sentences
export function SentenceBuildView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'sentenceBuild' }>>) {
  const target = useMemo(() => tilesOf(drill.en), [drill.en]);
  const bank = useMemo(() => [...target, ...drill.extra], [target, drill.extra]);
  return (
    <div className="stack">
      <p className="muted small">把單字排成這句話的英文。 / Build the English sentence.</p>
      <div className="big">{drill.zh}</div>
      <TileBuilder
        target={target}
        bank={bank}
        joiner=" "
        answerText={drill.en}
        onResult={(ok) => {
          speak(drill.en, settings.ttsRate);
          onResult(ok);
        }}
      />
    </div>
  );
}

export function ListenBuildView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'listenBuild' }>>) {
  const target = useMemo(() => tilesOf(drill.en), [drill.en]);
  const bank = useMemo(() => [...target, ...drill.extra], [target, drill.extra]);
  return (
    <div className="stack">
      <p className="muted small">聽句子，把單字排出來。 / Listen and build the sentence.</p>
      <AudioBar text={drill.en} auto rate={settings.ttsRate} />
      <TileBuilder
        target={target}
        bank={bank}
        joiner=" "
        answerText={`${drill.en}（${drill.zh}）`}
        onResult={onResult}
      />
    </div>
  );
}

export function FillSpeakView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'fillSpeak' }>>) {
  const level = settings.level!;
  const [mode, setMode] = useState<'speak' | 'choose'>('speak');
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [result, setResult] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const answered = useRef(false);

  const finish = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    setResult(ok);
    speak(drill.en, settings.ttsRate);
    onResult(ok);
  };
  const hit = (t: string) => normalize(t).split(' ').includes(normalize(drill.answer));

  const onVoice = async (r: VoiceResult) => {
    const said = r.kind === 'text' ? r.text : r.transcript;
    if (said) {
      // the learner already checked this text, so judge exactly what they confirmed
      setHeard(said);
      finish(hit(said));
      return;
    }
    if (r.kind !== 'audio') return;
    setBusy(true);
    setError('');
    try {
      const out = await evaluateShadow(settings, level, drill.en, r.audio);
      setHeard(out.heard);
      finish(hit(out.heard));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const voice = useVoice(settings, (r) => void onVoice(r));

  return (
    <div className="stack">
      <p className="muted small">把空格補上，並把整句話說出來。 / Say the whole sentence, filling the gap.</p>
      <div className="question">{result === null ? drill.sentence : drill.en}</div>
      <div className="muted small">{drill.zh}</div>
      {result === null && mode === 'speak' && (
        <>
          <MicButton voice={voice} disabled={busy} hint="說出完整的句子 / Say the full sentence" />
          {busy && <p className="muted">老師聽你說… / listening…</p>}
          <button className="link" onClick={() => { voice.cancel(); setMode('choose'); }}>
            🔇 現在不便說話 / I can't talk now
          </button>
        </>
      )}
      {result === null && mode === 'choose' && (
        <div className="stack">
          {drill.options.map((o) => (
            <button
              key={o}
              className={`option ${picked !== null && o === drill.answer ? 'correct' : picked === o ? 'wrong' : ''}`}
              disabled={picked !== null}
              onClick={() => {
                setPicked(o);
                finish(o === drill.answer);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {result !== null && (
        <Feedback ok={result}>
          {heard && <div className="small pre">🗣️ {heard}</div>}
          {!result && <div>空格是：<strong>{drill.answer}</strong></div>}
        </Feedback>
      )}
      {error && <div className="notice">{error}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ listening
export function DictationView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'dictation' }>>) {
  const [text, setText] = useState('');
  const [res, setRes] = useState<DictationResult | null>(null);
  return (
    <div className="stack">
      <p className="muted small">聽一句話，把聽到的英文打出來（不分大小寫）。 / Type what you hear.</p>
      <AudioBar text={drill.en} auto rate={settings.ttsRate} />
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={!!res} placeholder="在這裡輸入…" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {!res && (
        <button
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            const r = checkDictation(drill.en, text);
            setRes(r);
            onResult(r.ok);
          }}
        >
          檢查 / Check
        </button>
      )}
      {res && (
        <Feedback ok={res.ok}>
          <div className="pre">
            {res.marks.map((m, i) => (
              <span key={i} className={m.kind === 'ok' ? 'good' : 'bad'}>
                {m.text}{' '}
              </span>
            ))}
          </div>
          {res.extra.length > 0 && <div className="small muted">多出來的字：{res.extra.join(' ')}</div>}
          <div className="muted small">{drill.zh}</div>
          <div className="muted small">正確率 {Math.round(res.accuracy * 100)}%</div>
        </Feedback>
      )}
    </div>
  );
}

export function ListenClozeView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'listenCloze' }>>) {
  const tokens = useMemo(() => drill.en.trim().split(/\s+/), [drill.en]);
  // token index -> blank number
  const blankAt = useMemo(() => {
    const used = new Set<number>();
    const m = new Map<number, number>();
    drill.blanks.forEach((b, bi) => {
      const k = tokens.findIndex((t, i) => !used.has(i) && t.replace(/[^A-Za-z0-9'’-]/g, '').toLowerCase() === b.toLowerCase());
      if (k >= 0) {
        used.add(k);
        m.set(k, bi);
      }
    });
    return m;
  }, [tokens, drill.blanks]);
  const [filled, setFilled] = useState<(number | null)[]>(drill.blanks.map(() => null)); // bank index per blank
  const [done, setDone] = useState<boolean | null>(null);
  const bank = drill.bank;

  const place = (bi: number) => {
    const slot = filled.findIndex((x) => x === null);
    if (slot < 0 || done !== null) return;
    setFilled((f) => f.map((x, i) => (i === slot ? bi : x)));
  };
  const check = () => {
    const ok = filled.every((bi, i) => bi !== null && bank[bi].toLowerCase() === drill.blanks[i].toLowerCase());
    setDone(ok);
    onResult(ok);
  };

  return (
    <div className="stack">
      <p className="muted small">聽句子，把缺的字補回去。 / Listen and fill the gaps.</p>
      <AudioBar text={drill.en} auto rate={settings.ttsRate} />
      <div className="question">
        {tokens.map((t, i) => {
          const bi = blankAt.get(i);
          if (bi === undefined) return <span key={i}>{t} </span>;
          const f = filled[bi];
          return (
            <button key={i} className={`slot ${done === true ? 'ok' : done === false ? 'no' : ''}`} disabled={f === null || done !== null} onClick={() => setFilled((x) => x.map((v, k) => (k === bi ? null : v)))}>
              {f === null ? '＿＿＿' : bank[f]}
            </button>
          );
        })}
      </div>
      <div className="tiles">
        {bank.map((w, i) => (
          <button key={i} className="tile" disabled={done !== null || filled.includes(i)} onClick={() => place(i)}>
            {w}
          </button>
        ))}
      </div>
      {done === null && (
        <button className="primary" disabled={filled.some((x) => x === null)} onClick={check}>
          檢查 / Check
        </button>
      )}
      {done !== null && (
        <Feedback ok={done}>
          <div className="pre">{drill.en}</div>
          <div className="muted small">{drill.zh}</div>
        </Feedback>
      )}
    </div>
  );
}

export function MinimalPairView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'minimalPair' }>>) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="stack">
      <p className="muted small">你聽到的是哪一個字？ / Which word do you hear?</p>
      <AudioBar text={drill.word} auto rate={settings.ttsRate} />
      <div className="pairs">
        {drill.options.map((o) => (
          <button
            key={o}
            className={`bigtile ${picked !== null && o === drill.word ? 'option correct' : picked === o ? 'option wrong' : ''}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(o);
              onResult(o === drill.word);
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className="row gap center">
          {drill.options.map((o) => (
            <button key={o} className="link" onClick={() => speak(o, SLOW)}>
              🔊 {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function NumbersView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'numbers' }>>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="stack">
      <p className="muted small">聽句子，選出正確的數字或時間。 / Listen and choose the right number.</p>
      <AudioBar text={drill.spoken} auto rate={settings.ttsRate} />
      <div className="center big">{drill.label}</div>
      <div className="stack">
        {drill.options.map((o, i) => (
          <button
            key={o}
            className={`option ${picked !== null && i === drill.answer ? 'correct' : picked === i ? 'wrong' : ''}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(i);
              onResult(i === drill.answer);
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {picked !== null && <div className="muted small pre">{drill.spoken}</div>}
    </div>
  );
}

export function ReductionView({ drill, settings, onResult }: ViewProps<Extract<Drill, { type: 'reduction' }>>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="stack">
      <p className="muted small">這是口語連音。聽聽看，它對應哪一個完整的句子？ / Casual speech: which full sentence is it?</p>
      <AudioBar text={drill.casual} auto rate={settings.ttsRate} />
      <div className="stack">
        {drill.options.map((o, i) => (
          <button
            key={o}
            className={`option ${picked !== null && i === drill.answer ? 'correct' : picked === i ? 'wrong' : ''}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(i);
              onResult(i === drill.answer);
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className="explain">
          <div className="pre">🔊 {drill.casual}</div>
          <div>{drill.tip}</div>
          <button className="link" onClick={() => speak(drill.full, settings.ttsRate)}>
            🔊 完整說法：{drill.full}
          </button>
        </div>
      )}
    </div>
  );
}

/** Picks the right view for a drill. */
export function DrillView({ drill, settings, onResult }: ViewProps<Drill>) {
  switch (drill.type) {
    case 'matchAudio': return <MatchAudioView drill={drill} settings={settings} onResult={onResult} />;
    case 'spell': return <SpellView drill={drill} settings={settings} onResult={onResult} />;
    case 'letters': return <LettersView drill={drill} settings={settings} onResult={onResult} />;
    case 'choice': return <ChoiceView drill={drill} settings={settings} onResult={onResult} />;
    case 'cloze': return <ClozeView drill={drill} settings={settings} onResult={onResult} />;
    case 'sentenceBuild': return <SentenceBuildView drill={drill} settings={settings} onResult={onResult} />;
    case 'listenBuild': return <ListenBuildView drill={drill} settings={settings} onResult={onResult} />;
    case 'fillSpeak': return <FillSpeakView drill={drill} settings={settings} onResult={onResult} />;
    case 'dictation': return <DictationView drill={drill} settings={settings} onResult={onResult} />;
    case 'listenCloze': return <ListenClozeView drill={drill} settings={settings} onResult={onResult} />;
    case 'minimalPair': return <MinimalPairView drill={drill} settings={settings} onResult={onResult} />;
    case 'numbers': return <NumbersView drill={drill} settings={settings} onResult={onResult} />;
    case 'reduction': return <ReductionView drill={drill} settings={settings} onResult={onResult} />;
  }
}
