import { useEffect, useState } from 'react';
import type { Voice } from '../lib/useVoice';

interface Props {
  voice: Voice;
  disabled?: boolean;
  hint?: string;
}

export default function MicButton({ voice, disabled, hint }: Props) {
  const rec = voice.state === 'recording';
  const [text, setText] = useState('');
  const pend = voice.pending;
  useEffect(() => setText(pend?.text ?? ''), [pend]);

  if (voice.transcribing) return <div className="mic stack center muted small">辨識中… / Transcribing…</div>;
  if (pend) {
    const changed = text.trim() !== pend.text.trim();
    return (
      <div className="mic stack">
        <strong className="small">我聽到的是 / What I heard</strong>
        <textarea
          aria-label="recognized text"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="（沒有辨識到文字，可以直接打字 / Type here if nothing was recognized）"
        />
        <div className="muted small">
          和你想說的不一樣嗎？可能是發音不夠清楚，也可能是辨識錯誤。請直接改成你要說的句子，再送出。
          <br />
          Different from what you meant? Either your pronunciation was unclear or the recognizer missed it. Edit the text, then send.
        </div>
        {pend.note && <div className="notice">{pend.note}</div>}
        <div className="row gap">
          <button className="primary" disabled={!text.trim() && !pend.audio} onClick={() => voice.confirm(text)}>
            {changed ? '✅ 送出修改後的文字 / Send edited' : '✅ 確認送出 / Send'}
          </button>
          <button onClick={voice.discard}>🔁 重錄 / Redo</button>
        </div>
      </div>
    );
  }
  return (
    <div className="mic stack center">
      <button
        className={`micbtn ${rec ? 'rec' : ''}`}
        onClick={voice.toggle}
        disabled={disabled && !rec}
        aria-label={rec ? 'Stop recording' : 'Start recording'}
      >
        {rec ? '⏹' : '🎤'}
      </button>
      <div className="small muted">
        {rec
          ? `錄音中 ${voice.seconds}s，說完再按一次 / Recording, tap again to finish`
          : (hint ?? '按一下開始說，中文、英文或中英夾雜都可以 / Tap and speak: Chinese, English or both')}
      </div>
      {voice.engine === 'browser' && !rec && (
        <div className="row gap small">
          辨識語言 / Language:
          <button
            className={voice.browserLang === 'en-US' ? 'primary' : ''}
            onClick={() => voice.setBrowserLang('en-US')}
          >
            English
          </button>
          <button
            className={voice.browserLang === 'zh-TW' ? 'primary' : ''}
            onClick={() => voice.setBrowserLang('zh-TW')}
          >
            中文
          </button>
        </div>
      )}
      {voice.error && <div className="notice">{voice.error}</div>}
    </div>
  );
}
