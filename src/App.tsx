import { useState } from 'react';
import More, { type MoreSub } from './pages/More';
import Placement from './pages/Placement';
import Reading from './pages/Reading';
import Speak from './pages/Speak';
import Today, { type Goto } from './pages/Today';
import Vocab from './pages/Vocab';
import { loadSettings, saveSettings } from './lib/storage';
import { stopSpeaking } from './lib/tts';
import type { Level, Settings as S } from './types';

type Tab = 'today' | 'words' | 'reading' | 'speak' | 'more';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'today', icon: '🏠', label: '今日' },
  { id: 'words', icon: '🗂️', label: '單字' },
  { id: 'reading', icon: '📖', label: '閱讀' },
  { id: 'speak', icon: '🎤', label: '口說' },
  { id: 'more', icon: '☰', label: '更多' },
];

export default function App() {
  const [settings, setSettings] = useState<S>(loadSettings);
  const [tab, setTab] = useState<Tab>('today');
  const [sub, setSub] = useState<MoreSub>('menu');
  const [placing, setPlacing] = useState(false);

  const update = (s: S) => {
    setSettings(s);
    saveSettings(s);
  };

  const finishPlacement = (level: Level) => {
    update({ ...settings, level });
    setPlacing(false);
    setTab('today');
  };

  const go = (t: Goto) => {
    stopSpeaking();
    if (t === 'grammar' || t === 'settings') {
      setSub(t);
      setTab('more');
    } else {
      setTab(t);
    }
  };

  const openTab = (t: Tab) => {
    stopSpeaking();
    if (t === 'more') setSub('menu');
    setTab(t);
  };

  const goSettings = () => go('settings');

  return (
    <div className="app">
      <header className="top">
        <strong>English Coach</strong>
        <span className="muted small">英文教練</span>
      </header>

      <main className="content">
        {placing ? (
          <Placement onFinish={finishPlacement} onCancel={() => setPlacing(false)} />
        ) : (
          <>
            {tab === 'today' && <Today settings={settings} onStartPlacement={() => setPlacing(true)} goto={go} />}
            {tab === 'words' && <Vocab settings={settings} onGoSettings={goSettings} />}
            {tab === 'reading' && <Reading settings={settings} onGoSettings={goSettings} />}
            {tab === 'speak' && <Speak settings={settings} onGoSettings={goSettings} />}
            {tab === 'more' && (
              <More sub={sub} setSub={setSub} settings={settings} onChange={update} onRetakePlacement={() => setPlacing(true)} />
            )}
          </>
        )}
      </main>

      {!placing && (
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => openTab(t.id)}>
              <span>{t.icon}</span>
              <small>{t.label}</small>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
