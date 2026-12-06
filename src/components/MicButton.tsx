import type { Voice } from '../lib/useVoice';

interface Props {
  voice: Voice;
  disabled?: boolean;
  hint?: string;
}

export default function MicButton({ voice, disabled, hint }: Props) {
  const rec = voice.state === 'recording';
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
