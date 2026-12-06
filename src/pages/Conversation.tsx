import { useState } from 'react';
import Colloc from './conv/Colloc';
import Listen from './conv/Listen';
import RolePlayPage from './conv/RolePlay';
import SpeakTaskPage from './conv/SpeakTask';
import { hasKey } from '../lib/ai';
import { stopSpeaking } from '../lib/tts';
import type { Settings } from '../types';

type Seg = 'listen' | 'role' | 'task' | 'colloc';

const SEGS: { id: Seg; label: string }[] = [
  { id: 'listen', label: '🎧 聽力' },
  { id: 'role', label: '🗣️ 對話' },
  { id: 'task', label: '🎙️ 回答' },
  { id: 'colloc', label: '🔗 搭配詞' },
];

export default function Conversation({ settings, onGoSettings }: { settings: Settings; onGoSettings: () => void }) {
  const [seg, setSeg] = useState<Seg>('listen');

  if (!settings.level) {
    return (
      <div className="card stack">
        <p>請先在「今日」頁完成分級測驗。</p>
        <p className="muted">Please take the placement test on the Today tab first.</p>
      </div>
    );
  }
  if (!hasKey(settings)) {
    return (
      <div className="card stack">
        <p>會話練習需要 AI 金鑰。請到設定頁貼上 Gemini API 金鑰。</p>
        <p className="muted">Conversation practice needs an API key.</p>
        <button className="primary" onClick={onGoSettings}>
          前往設定 / Go to Settings
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="seg">
        {SEGS.map((s) => (
          <button
            key={s.id}
            className={seg === s.id ? 'primary' : ''}
            onClick={() => {
              stopSpeaking();
              setSeg(s.id);
            }}
          >
            {s.label}
          </button>
        ))}
      </div>
      {seg === 'listen' && <Listen settings={settings} />}
      {seg === 'role' && <RolePlayPage settings={settings} />}
      {seg === 'task' && <SpeakTaskPage settings={settings} />}
      {seg === 'colloc' && <Colloc settings={settings} />}
    </div>
  );
}
