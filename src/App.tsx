import { useCallback, useEffect, useRef, useState } from 'react';
import Conversation from './pages/Conversation';
import Exam from './pages/Exam';
import More, { type MoreSub } from './pages/More';
import Placement from './pages/Placement';
import Reading from './pages/Reading';
import Speak from './pages/Speak';
import Flash from './components/Flash';
import Today, { type Goto } from './pages/Today';
import WordsHub, { type WordsSeg } from './pages/WordsHub';
import { emitDirty, loadSettings, saveSettings, setLevelSince, touchPrefsAt } from './lib/storage';
import { syncConfigured, syncNow } from './lib/sync';
import { configureTts, stopSpeaking } from './lib/tts';
import type { Level, Settings as S } from './types';

type Tab = 'today' | 'words' | 'reading' | 'conv' | 'speak' | 'more';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'today', icon: '🏠', label: '今日' },
  { id: 'words', icon: '🗂️', label: '單字' },
  { id: 'reading', icon: '📖', label: '閱讀' },
  { id: 'conv', icon: '💼', label: '會話' },
  { id: 'speak', icon: '🎤', label: '口說' },
  { id: 'more', icon: '☰', label: '更多' },
];

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'ok' | 'error';
  at?: string;
  msg?: string;
}

export default function App() {
  const [settings, setSettings] = useState<S>(loadSettings);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ state: 'idle', at: localStorage.getItem('ec.lastSync') ?? undefined });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useEffect(() => {
    configureTts({
      voiceName: settings.ttsVoice,
      engine: settings.ttsEngine,
      openaiKey: settings.openaiKey,
      openaiModel: settings.openaiTtsModel,
    });
  }, [settings.ttsVoice, settings.ttsEngine, settings.openaiKey, settings.openaiTtsModel]);
  const running = useRef(false);
  const [tab, setTab] = useState<Tab>('today');
  const [sub, setSub] = useState<MoreSub>('menu');
  const [placing, setPlacing] = useState(false);
  const [wordsSeg, setWordsSeg] = useState<WordsSeg>('cards');
  const [examTarget, setExamTarget] = useState<Level | null>(null);

  const update = (s: S) => {
    const prev = settingsRef.current;
    if (prev.level !== s.level || prev.newPerDay !== s.newPerDay || prev.reviewLimit !== s.reviewLimit) {
      touchPrefsAt(); // level / daily goals are synced: remember when they changed
      if (prev.level !== s.level) setLevelSince(); // the level-up check counts days from here
      emitDirty();
    }
    setSettings(s);
    saveSettings(s);
  };

  const runSync = useCallback(async () => {
    const s = settingsRef.current;
    if (!syncConfigured(s) || running.current || !navigator.onLine) return;
    running.current = true;
    setSyncStatus((p) => ({ ...p, state: 'syncing' }));
    try {
      const r = await syncNow(s);
      if (r.settings) {
        setSettings(r.settings);
        saveSettings(r.settings);
      }
      const at = new Date().toISOString();
      localStorage.setItem('ec.lastSync', at);
      setSyncStatus({ state: 'ok', at, msg: r.pulled ? `已從雲端更新 ${r.pulled} 筆` : r.pushed ? '已上傳' : '已是最新' });
    } catch (e) {
      setSyncStatus((p) => ({ ...p, state: 'error', msg: (e as Error).message }));
    } finally {
      running.current = false;
    }
  }, []);

  // sync: when the app opens, shortly after changes, when you leave or come back, and when the network returns
  useEffect(() => {
    void runSync();
    let timer: number | undefined;
    const onDirty = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void runSync(), 30000);
    };
    const onVisibility = () => void runSync();
    const onOnline = () => void runSync();
    window.addEventListener('ec-dirty', onDirty);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('ec-dirty', onDirty);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [runSync]);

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
    } else if (t === 'drills') {
      setWordsSeg('drills');
      setTab('words');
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
      <Flash />
      <header className="top">
        <strong>English Coach</strong>
        <span className="muted small">英文教練</span>
      </header>

      <main className="content">
        {examTarget ? (
          <Exam
            settings={settings}
            target={examTarget}
            onPass={(lv) => {
              update({ ...settings, level: lv });
              setExamTarget(null);
              setTab('today');
            }}
            onExit={() => {
              stopSpeaking();
              setExamTarget(null);
            }}
          />
        ) : placing ? (
          <Placement onFinish={finishPlacement} onCancel={() => setPlacing(false)} />
        ) : (
          <>
            {tab === 'today' && <Today settings={settings} onStartPlacement={() => {
                  if (syncConfigured(settings) && syncStatus.state !== 'ok' && !confirm('尚未成功同步。如果雲端已有你的等級，現在分級會蓋掉它。\n建議先到 更多→設定→雲端同步 按「立即同步」。仍要分級嗎？\nNot synced yet. Placing now may overwrite the level in the cloud. Continue?')) return;
                  setPlacing(true);
                }} onStartExam={(lv) => setExamTarget(lv)} onChangeLevel={(lv) => update({ ...settings, level: lv })} goto={go} />}
            {tab === 'words' && <WordsHub settings={settings} seg={wordsSeg} setSeg={setWordsSeg} onGoSettings={goSettings} onAllDone={() => { stopSpeaking(); setTab('today'); }} />}
            {tab === 'reading' && <Reading settings={settings} onGoSettings={goSettings} />}
            {tab === 'conv' && <Conversation settings={settings} onGoSettings={goSettings} />}
            {tab === 'speak' && <Speak settings={settings} onGoSettings={goSettings} />}
            {tab === 'more' && (
              <More
                sub={sub}
                setSub={setSub}
                settings={settings}
                onChange={update}
                onRetakePlacement={() => setPlacing(true)}
                syncStatus={syncStatus}
                onSyncNow={() => void runSync()}
              />
            )}
          </>
        )}
      </main>

      {!placing && !examTarget && (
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
