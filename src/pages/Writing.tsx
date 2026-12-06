import { useState } from 'react';
import { hasKey } from '../lib/ai';
import { correctWriting, type WritingResult } from '../lib/content';
import { speak } from '../lib/tts';
import type { Settings } from '../types';

interface Props {
  settings: Settings;
  onGoSettings: () => void;
}

/** Optional module: paste or type something you wrote and get it corrected. */
export default function Writing({ settings, onGoSettings }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<WritingResult | null>(null);

  if (!hasKey(settings)) {
    return (
      <div className="card stack">
        <p>寫作批改需要 AI 金鑰。 / Writing correction needs an API key.</p>
        <button className="primary" onClick={onGoSettings}>
          前往設定 / Go to Settings
        </button>
      </div>
    );
  }

  const go = async () => {
    setBusy(true);
    setError('');
    try {
      setRes(await correctWriting(settings, settings.level ?? 'A2', text.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="card stack">
        <h3>寫作批改（選配）/ Writing check (optional)</h3>
        <textarea
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a few sentences in English…"
        />
        <button className="primary" disabled={busy || text.trim().length < 5} onClick={() => void go()}>
          {busy ? '批改中…' : '批改 / Check'}
        </button>
        {error && <div className="notice">{error}</div>}
      </div>
      {res && (
        <div className="card stack">
          {res.praiseZh && <p>{res.praiseZh}</p>}
          <div className="label">修正後 / Corrected</div>
          <button className="link pre" onClick={() => speak(res.corrected, settings.ttsRate)}>
            🔊 {res.corrected}
          </button>
          {res.issues.map((it, i) => (
            <div key={i} className="small">
              <span className="bad">{it.original}</span> → <span className="good">{it.fixed}</span>
              <div className="muted">{it.whyZh}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
