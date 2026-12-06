import { useCallback, useEffect, useRef, useState } from 'react';
import { askAi, hasKey, parseJson } from '../lib/ai';
import { flash } from '../lib/flash';
import { newFsrsCard, previewIntervals, rate, Rating, isDue, type Grade } from '../lib/srs';
import { bumpDaily, getAllCards, putCard, today, todayStat } from '../lib/storage';
import { wordEnrichPrompt } from '../lib/teacher';
import { speak } from '../lib/tts';
import { pickNewWords } from '../lib/words';
import { LEVEL_LABEL, type Settings, type WordCard } from '../types';

interface Props {
  settings: Settings;
  onGoSettings: () => void;
  onAllDone?: () => void;
}

interface EnrichItem {
  word: string;
  zh?: string;
  example?: string;
  exampleZh?: string;
}

const BATCH = 10;

export default function Vocab({ settings, onGoSettings, onAllDone }: Props) {
  const [queue, setQueue] = useState<WordCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [enriching, setEnriching] = useState(false);
  const [error, setError] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [empty, setEmpty] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /** Fill in Chinese meaning + example for cards that have none yet (one AI call per batch). */
  const enrich = useCallback(async (cards: WordCard[]): Promise<WordCard[]> => {
    const s = settingsRef.current;
    const missing = cards.filter((c) => !c.zh);
    if (!missing.length) return cards;
    if (!hasKey(s)) {
      setError('尚未設定 API 金鑰，單字只會顯示英文。 / No API key yet, so cards show English only.');
      return cards;
    }
    setEnriching(true);
    setError('');
    const updated = new Map<string, WordCard>();
    try {
      for (let i = 0; i < missing.length; i += BATCH) {
        const chunk = missing.slice(i, i + BATCH);
        const p = wordEnrichPrompt(chunk[0].level);
        const text = await askAi(s, {
          system: p.system,
          messages: [{ role: 'user', content: p.build(chunk.map((c) => ({ word: c.word, pos: c.pos }))) }],
          json: true,
          maxOutputTokens: 2048,
        });
        const parsed = parseJson<{ items: EnrichItem[] }>(text);
        const byWord = new Map(parsed.items.map((it) => [it.word?.toLowerCase(), it]));
        for (const c of chunk) {
          const it = byWord.get(c.word.toLowerCase());
          if (it?.zh) {
            const next = { ...c, zh: it.zh, example: it.example, exampleZh: it.exampleZh };
            updated.set(c.id, next);
            // Only persist cards that already exist in the DB (reviewed before); new ones are saved when rated.
            if (c.addedOn !== '') await putCard(next).catch(() => undefined);
          }
        }
      }
    } catch (e) {
      setError(`${(e as Error).message}`);
    } finally {
      setEnriching(false);
    }
    return cards.map((c) => updated.get(c.id) ?? c);
  }, []);

  /** Enrich cards, then copy the new fields onto whatever is still in the queue (matched by id). */
  const mergeEnriched = useCallback(
    async (cards: WordCard[]) => {
      const done = await enrich(cards);
      const byId = new Map(done.filter((c) => c.zh).map((c) => [c.id, c]));
      setQueue((q) =>
        q.map((c) => {
          const e = byId.get(c.id);
          return e ? { ...c, zh: e.zh, example: e.example, exampleZh: e.exampleZh } : c;
        }),
      );
    },
    [enrich],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setRevealed(false);
    setDoneCount(0);
    const s = settingsRef.current;
    const all = await getAllCards();
    const now = new Date();
    const due = all
      .filter((c) => !c.known && isDue(c.fsrs, now))
      .sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime())
      .slice(0, s.reviewLimit);

    const remainingNew = Math.max(0, s.newPerDay - todayStat().newLearned);
    const fresh: WordCard[] = s.level
      ? pickNewWords(s.level, new Set(all.map((c) => c.id)), remainingNew, today()).map((w) => ({
          id: w.word,
          word: w.word,
          pos: w.pos,
          level: s.level!,
          // addedOn '' marks "not saved yet"
          addedOn: '',
          fsrs: newFsrsCard(),
        }))
      : [];

    const initial = [...due, ...fresh];
    setEmpty(initial.length === 0);
    setQueue(initial);
    setLoading(false);
    if (initial.length) {
      // enrich the first batch right away, the rest in the background
      await mergeEnriched(initial.slice(0, BATCH));
      if (initial.length > BATCH) void mergeEnriched(initial.slice(BATCH));
    }
  }, [mergeEnriched]);

  useEffect(() => {
    void load();
  }, [load]);

  const card = queue[0];

  // finished the last card of the session: say so and go back to Today instead of waiting on an end screen
  const allDone = !loading && !empty && queue.length === 0 && doneCount > 0;
  useEffect(() => {
    if (!allDone) return;
    flash(`🎉 今天的單字完成了！\n共 ${doneCount} 張 / ${doneCount} cards`);
    onAllDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone]);

  const grade = async (g: Grade) => {
    if (!card) return;
    const isNew = card.addedOn === '';
    const saved: WordCard = {
      ...card,
      addedOn: isNew ? today() : card.addedOn,
      fsrs: rate(card.fsrs, g),
    };
    await putCard(saved);
    bumpDaily(isNew ? 'newLearned' : 'reviewed');
    setDoneCount((n) => n + 1);
    setRevealed(false);
    setQueue((q) => {
      const rest = q.slice(1);
      if (g === Rating.Again) {
        // see it again a few cards later in this session
        rest.splice(Math.min(3, rest.length), 0, saved);
      }
      return rest;
    });
  };

  const markKnown = async () => {
    if (!card) return;
    const saved: WordCard = { ...card, addedOn: card.addedOn || today(), known: true };
    await putCard(saved);
    bumpDaily('newLearned');
    setDoneCount((n) => n + 1);
    setRevealed(false);
    setQueue((q) => q.slice(1));
  };

  const retryEnrich = async () => {
    await mergeEnriched(queue.slice(0, BATCH));
  };

  if (!settings.level) {
    return (
      <div className="card stack">
        <p>請先在「今日」頁完成分級測驗。</p>
        <p className="muted">Please take the placement test on the Today tab first.</p>
      </div>
    );
  }

  if (loading) return <div className="card">載入中… / Loading…</div>;

  if (empty || !card) {
    return (
      <div className="card stack center">
        <h2>🎉 今天的單字完成了！</h2>
        <p className="muted">All words done for today. {doneCount > 0 && `(${doneCount} cards)`}</p>
        <button onClick={() => void load()}>重新檢查 / Check again</button>
      </div>
    );
  }

  const isNew = card.addedOn === '';
  const intervals = previewIntervals(card.fsrs);
  const progressMax = doneCount + queue.length;

  return (
    <div className="stack">
      <div className="row between muted small">
        <span>
          {isNew ? '🆕 新字 New' : '🔁 複習 Review'} · {LEVEL_LABEL[card.level]}
        </span>
        <span>
          {doneCount} / {progressMax}
        </span>
      </div>
      <progress value={doneCount} max={progressMax} />

      {error && (
        <div className="notice">
          {error}
          <div className="row gap">
            <button onClick={() => void retryEnrich()} disabled={enriching}>
              重試 / Retry
            </button>
            <button onClick={onGoSettings}>設定 / Settings</button>
          </div>
        </div>
      )}

      <div className="card flash stack center">
        <div className="word">{card.word}</div>
        <div className="muted">{card.pos}</div>
        <button className="icon" onClick={() => speak(card.word, settings.ttsRate)} aria-label="Play pronunciation">
          🔊
        </button>

        {!revealed ? (
          <button className="primary" onClick={() => setRevealed(true)}>
            顯示答案 / Show answer
          </button>
        ) : (
          <div className="stack center">
            <div className="zh">{card.zh ?? (enriching ? '產生中… / generating…' : '—')}</div>
            {card.example && (
              <div className="example">
                <button className="link" onClick={() => speak(card.example!, settings.ttsRate)}>
                  🔊 {card.example}
                </button>
                <div className="muted">{card.exampleZh}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {revealed && (
        <>
          <div className="grades">
            <button className="g again" onClick={() => void grade(Rating.Again)}>
              Again<small>{intervals[Rating.Again]}</small>
            </button>
            <button className="g hard" onClick={() => void grade(Rating.Hard)}>
              Hard<small>{intervals[Rating.Hard]}</small>
            </button>
            <button className="g good" onClick={() => void grade(Rating.Good)}>
              Good<small>{intervals[Rating.Good]}</small>
            </button>
            <button className="g easy" onClick={() => void grade(Rating.Easy)}>
              Easy<small>{intervals[Rating.Easy]}</small>
            </button>
          </div>
          {isNew && (
            <button className="link" onClick={() => void markKnown()}>
              這個字我已經會了，不用複習 / I already know this
            </button>
          )}
        </>
      )}
    </div>
  );
}
