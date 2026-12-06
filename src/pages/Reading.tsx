import { useEffect, useMemo, useState } from 'react';
import { hasKey } from '../lib/ai';
import { addWordCard } from '../lib/cards';
import {
  deletePassage,
  generateReading,
  loadPassages,
  lookupWord,
  savePassage,
  type Lookup,
  type Passage,
} from '../lib/content';
import { analyzeText } from '../lib/levelcheck';
import { addMistake } from '../lib/mistakes';
import { recordScore } from '../lib/scores';
import { bumpDaily } from '../lib/storage';
import { sentencesOf, speak, speakQueue, stopSpeaking } from '../lib/tts';
import { LEVEL_LABEL, type Settings } from '../types';

interface Props {
  settings: Settings;
  onGoSettings: () => void;
}

const TOPICS = [
  { zh: '日常生活', en: 'daily life' },
  { zh: '旅行', en: 'travel' },
  { zh: '美食', en: 'food and cooking' },
  { zh: '工作', en: 'work and office life' },
  { zh: '健康與運動', en: 'health and exercise' },
  { zh: '科技', en: 'technology' },
  { zh: '台灣文化', en: 'life and culture in Taiwan' },
  { zh: '朋友與家人', en: 'friends and family' },
  { zh: '自然與環境', en: 'nature and the environment' },
];

export default function Reading({ settings, onGoSettings }: Props) {
  const [library, setLibrary] = useState<Passage[]>(() => loadPassages());
  const [current, setCurrent] = useState<Passage | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const level = settings.level;

  const generate = async (topic: string) => {
    if (!level) return;
    setBusy(true);
    setError('');
    try {
      const p = await generateReading(settings, level, topic);
      savePassage(p);
      setLibrary(loadPassages());
      setCurrent(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!level) {
    return (
      <div className="card stack">
        <p>請先在「今日」頁完成分級測驗。</p>
        <p className="muted">Please take the placement test on the Today tab first.</p>
      </div>
    );
  }

  if (current) {
    return (
      <PassageView
        key={current.id}
        passage={current}
        settings={settings}
        onBack={() => {
          stopSpeaking();
          setLibrary(loadPassages());
          setCurrent(null);
        }}
      />
    );
  }

  if (!hasKey(settings)) {
    return (
      <div className="stack">
        <div className="card stack">
          <p>產生新短文需要 AI 金鑰。已存的短文仍可閱讀。</p>
          <p className="muted">Generating passages needs an API key. Saved passages still work.</p>
          <button className="primary" onClick={onGoSettings}>
            前往設定 / Go to Settings
          </button>
        </div>
        <Library library={library} onOpen={setCurrent} onDelete={(id) => { deletePassage(id); setLibrary(loadPassages()); }} />
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card stack">
        <h3>分級閱讀 / Graded reading · {LEVEL_LABEL[level]}</h3>
        <p className="muted small">
          選一個主題，AI 會寫一篇符合你等級的短文，並用 CEFR 詞表檢查有沒有太難的字。
          <br />
          Pick a topic. The passage is checked against CEFR word lists.
        </p>
        <div className="chips wrap">
          {TOPICS.map((t) => (
            <button key={t.en} disabled={busy} onClick={() => void generate(t.en)}>
              {t.zh}
            </button>
          ))}
        </div>
        <div className="composer">
          <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="自訂主題，例如：夜市、面試… / custom topic" disabled={busy} />
          <button className="primary" disabled={busy || !custom.trim()} onClick={() => void generate(custom.trim())}>
            產生
          </button>
        </div>
        {busy && <p className="muted">產生中，約 5 到 15 秒… / Generating…</p>}
        {error && <div className="notice">{error}</div>}
      </div>
      <Library library={library} onOpen={setCurrent} onDelete={(id) => { deletePassage(id); setLibrary(loadPassages()); }} />
    </div>
  );
}

function Library({ library, onOpen, onDelete }: { library: Passage[]; onOpen: (p: Passage) => void; onDelete: (id: string) => void }) {
  if (!library.length) return null;
  return (
    <div className="card stack">
      <h3>已存的短文 / Saved passages</h3>
      {library.map((p) => (
        <div key={p.id} className="row between gap">
          <button className="link grow" onClick={() => onOpen(p)}>
            {p.title}
            <span className="muted small">
              {' '}
              · {LEVEL_LABEL[p.level]} {p.score !== undefined ? `· ✅ ${p.score}/${p.questions.length}` : ''}
            </span>
          </button>
          <button className="link" onClick={() => onDelete(p.id)} aria-label="Delete">
            🗑
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function PassageView({ passage, settings, onBack }: { passage: Passage; settings: Settings; onBack: () => void }) {
  const [listenFirst, setListenFirst] = useState(false);
  const [revealed, setRevealed] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.85);
  const [answers, setAnswers] = useState<(number | null)[]>(() => passage.questions.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [word, setWord] = useState<{ w: string; sentence: string } | null>(null);

  const report = useMemo(() => analyzeText(passage.text, passage.level), [passage]);
  const sentences = useMemo(() => sentencesOf(passage.text), [passage.text]);

  useEffect(() => () => stopSpeaking(), []);

  const play = () => {
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    speakQueue(sentences, rate, undefined, () => setPlaying(false));
  };

  const toggleListen = (on: boolean) => {
    stopSpeaking();
    setPlaying(false);
    setListenFirst(on);
    setRevealed(!on);
  };

  const submit = () => {
    let score = 0;
    passage.questions.forEach((q, i) => {
      if (answers[i] === q.answer) score++;
      else addMistake(q, answers[i] ?? -1, 'reading', passage.level);
    });
    savePassage({ ...passage, score });
    bumpDaily('reading');
    recordScore('read', passage.level, score, passage.questions.length);
    setSubmitted(true);
    setRevealed(true);
  };

  const sentenceOf = (index: number): string => {
    // sentence containing this character index
    const before = passage.text.slice(0, index);
    const start = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('\n')) + 1;
    const after = passage.text.slice(index).search(/[.!?\n]/);
    return passage.text.slice(start, after < 0 ? undefined : index + after + 1).trim();
  };

  let offset = 0;
  const body = report.segments.map((seg, i) => {
    const at = offset;
    offset += seg.text.length;
    if (!seg.word) return <span key={i}>{seg.text}</span>;
    return (
      <span
        key={i}
        className={`w ${seg.flag ? 'hard' : ''}`}
        onClick={() => setWord({ w: seg.text, sentence: sentenceOf(at) })}
      >
        {seg.text}
      </span>
    );
  });

  const answeredAll = answers.every((a) => a !== null);
  const score = passage.questions.filter((q, i) => answers[i] === q.answer).length;
  const known = Math.round((1 - report.ratio) * 100);

  return (
    <div className="stack">
      <div className="row between">
        <button className="link" onClick={onBack}>
          ← 返回 / Back
        </button>
        <span className="muted small">
          {LEVEL_LABEL[passage.level]} · {known}% 在等級內 / in level
        </span>
      </div>

      <div className="card stack">
        <h3>{passage.title}</h3>
        <div className="row gap">
          <button className="primary" onClick={play}>
            {playing ? '⏹ 停止' : '🔊 朗讀全文'}
          </button>
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))} className="auto">
            <option value={0.7}>慢 0.7x</option>
            <option value={0.85}>稍慢 0.85x</option>
            <option value={1}>正常 1.0x</option>
          </select>
        </div>
        <label className="row gap small">
          <input type="checkbox" checked={listenFirst} onChange={(e) => toggleListen(e.target.checked)} />
          先只聽、不看文字（聽力練習）/ Listen first, hide the text
        </label>
        {revealed ? (
          <>
            <div className="reading pre">{body}</div>
            <p className="muted small">點任何單字可查意思；虛線底線是可能比較難的字。 / Tap a word for its meaning; dotted words may be new.</p>
          </>
        ) : (
          <div className="center stack">
            <p className="muted">文字已隱藏。聽完後回答下面的題目，再看文字。</p>
            <button onClick={() => setRevealed(true)}>顯示文字 / Show text</button>
          </div>
        )}
      </div>

      <div className="card stack">
        <h3>理解題 / Questions</h3>
        {passage.questions.map((q, qi) => (
          <div key={qi} className="stack">
            <p className="question small-q">
              {qi + 1}. {q.q}
            </p>
            {q.options.map((o, oi) => {
              let cls = 'option';
              if (submitted && oi === q.answer) cls += ' correct';
              else if (submitted && oi === answers[qi]) cls += ' wrong';
              else if (!submitted && answers[qi] === oi) cls += ' picked';
              return (
                <button key={oi} className={cls} disabled={submitted} onClick={() => setAnswers((a) => a.map((v, k) => (k === qi ? oi : v)))}>
                  {o}
                </button>
              );
            })}
            {submitted && (
              <div className="explain">
                <p>{q.explainZh}</p>
                {q.explainEn && <p className="muted">{q.explainEn}</p>}
              </div>
            )}
          </div>
        ))}
        {!submitted ? (
          <button className="primary" disabled={!answeredAll} onClick={submit}>
            送出答案 / Submit
          </button>
        ) : (
          <p className="center">
            <strong>
              得分 Score: {score} / {passage.questions.length}
            </strong>
            <br />
            <span className="muted small">答錯的題目已放進「更多 → 錯題本」。</span>
          </p>
        )}
      </div>

      {word && <WordSheet settings={settings} word={word.w} sentence={word.sentence} onClose={() => setWord(null)} />}
    </div>
  );
}

function WordSheet({ settings, word, sentence, onClose }: { settings: Settings; word: string; sentence: string; onClose: () => void }) {
  const [info, setInfo] = useState<Lookup | null>(null);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);

  useEffect(() => {
    speak(word, settings.ttsRate);
    if (!hasKey(settings)) {
      setError('需要 API 金鑰才能查詢 / An API key is needed for lookups');
      return;
    }
    let alive = true;
    lookupWord(settings, word, sentence)
      .then((r) => alive && setInfo(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [word, sentence, settings]);

  const add = async () => {
    if (!info) return;
    await addWordCard(settings, word, info.zh, { pos: info.pos, example: info.example, exampleZh: info.exampleZh });
    setAdded(true);
  };

  return (
    <div className="sheet" role="dialog">
      <div className="row between">
        <strong className="big">{word}</strong>
        <button className="link" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="row gap">
        <button className="icon" onClick={() => speak(word, settings.ttsRate)} aria-label="Play">
          🔊
        </button>
        <span className="muted">{info?.pos}</span>
      </div>
      {!info && !error && <p className="muted">查詢中… / Looking up…</p>}
      {error && <p className="notice">{error}</p>}
      {info && (
        <div className="stack">
          <div className="zh-big">{info.zh}</div>
          {info.note && <p className="small">{info.note}</p>}
          {info.example && (
            <button className="link" onClick={() => speak(info.example!, settings.ttsRate)}>
              🔊 {info.example}
              <span className="muted"> {info.exampleZh}</span>
            </button>
          )}
          <button onClick={() => void add()} disabled={added}>
            {added ? '✅ 已加入單字卡' : '＋ 加入單字卡 / Add to flashcards'}
          </button>
        </div>
      )}
    </div>
  );
}
