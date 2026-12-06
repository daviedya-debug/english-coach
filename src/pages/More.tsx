import Grammar from './Grammar';
import Mistakes from './Mistakes';
import SettingsPage from './Settings';
import Writing from './Writing';
import { loadMistakes } from '../lib/mistakes';
import type { SyncStatus } from '../App';
import type { Settings } from '../types';

export type MoreSub = 'menu' | 'grammar' | 'mistakes' | 'writing' | 'settings';

interface Props {
  sub: MoreSub;
  setSub: (s: MoreSub) => void;
  settings: Settings;
  onChange: (s: Settings) => void;
  onRetakePlacement: () => void;
  syncStatus: SyncStatus;
  onSyncNow: () => void;
}

export default function More({ sub, setSub, settings, onChange, onRetakePlacement, syncStatus, onSyncNow }: Props) {
  if (sub === 'menu') {
    const n = loadMistakes().length;
    return (
      <div className="stack">
        <button className="card menuitem" onClick={() => setSub('grammar')}>
          🧩 文法練習 <span className="muted small">Grammar practice</span>
        </button>
        <button className="card menuitem" onClick={() => setSub('mistakes')}>
          📕 錯題本 <span className="muted small">Mistakes {n ? `· ${n}` : ''}</span>
        </button>
        <button className="card menuitem" onClick={() => setSub('writing')}>
          ✍️ 寫作批改（選配） <span className="muted small">Writing check</span>
        </button>
        <button className="card menuitem" onClick={() => setSub('settings')}>
          ⚙️ 設定與備份 <span className="muted small">Settings &amp; backup</span>
        </button>
      </div>
    );
  }

  const goSettings = () => setSub('settings');
  return (
    <div className="stack">
      <button className="link" onClick={() => setSub('menu')}>
        ← 更多 / More
      </button>
      {sub === 'grammar' && <Grammar settings={settings} onGoSettings={goSettings} />}
      {sub === 'mistakes' && <Mistakes />}
      {sub === 'writing' && <Writing settings={settings} onGoSettings={goSettings} />}
      {sub === 'settings' && <SettingsPage settings={settings} onChange={onChange} onRetakePlacement={onRetakePlacement} syncStatus={syncStatus} onSyncNow={onSyncNow} />}
    </div>
  );
}
