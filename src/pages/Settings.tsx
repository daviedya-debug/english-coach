import { useRef, useState } from 'react';
import { askAi, hasKey } from '../lib/ai';
import { clearCards, exportBackup, importBackup, todayUsage } from '../lib/storage';
import { speak } from '../lib/tts';
import { deleteRemote, syncConfigured } from '../lib/sync';
import type { SyncStatus } from '../App';
import { LEVELS, LEVEL_LABEL, type Level, type Settings as S } from '../types';

interface Props {
  settings: S;
  onChange: (s: S) => void;
  onRetakePlacement: () => void;
  syncStatus: SyncStatus;
  onSyncNow: () => void;
}

export default function Settings({ settings, onChange, onRetakePlacement, syncStatus, onSyncNow }: Props) {
  const [testMsg, setTestMsg] = useState('');
  const [testing, setTesting] = useState(false);
  const [withKeys, setWithKeys] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const usage = todayUsage();

  const set = <K extends keyof S>(k: K, v: S[K]) => onChange({ ...settings, [k]: v });

  const test = async () => {
    setTesting(true);
    setTestMsg('');
    try {
      const r = await askAi(settings, {
        system: 'You are a connectivity test. Reply with exactly: OK',
        messages: [{ role: 'user', content: 'ping' }],
        maxOutputTokens: 20,
      });
      setTestMsg(`✅ 連線成功 / Connected: ${r.trim().slice(0, 60)}`);
    } catch (e) {
      setTestMsg(`❌ ${(e as Error).message}`);
    } finally {
      setTesting(false);
    }
  };

  const doExport = async () => {
    const json = await exportBackup(withKeys);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `english-coach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg('已匯出 / Exported');
  };

  const doImport = async (file: File) => {
    try {
      const r = await importBackup(await file.text());
      setMsg(`已匯入 ${r.cards} 張單字卡，請重新整理頁面 / Imported ${r.cards} cards — please reload`);
    } catch (e) {
      setMsg(`❌ ${(e as Error).message}`);
    }
  };

  const reset = async () => {
    if (!confirm('確定要清除這台裝置的所有單字進度嗎？此動作無法復原。\nDelete all vocabulary progress on this device? This cannot be undone.')) return;
    let alsoCloud = false;
    if (syncConfigured(settings)) {
      alsoCloud = confirm('也要刪除雲端的進度嗎？\n按「取消」的話，雲端進度會在下次同步時回到這台裝置。\nAlso delete the cloud copy? If you cancel, it will come back on the next sync.');
    }
    if (alsoCloud) {
      try {
        await deleteRemote(settings);
      } catch (e) {
        setMsg(`❌ 雲端刪除失敗，本機未清除 / Cloud delete failed, nothing cleared: ${(e as Error).message}`);
        return;
      }
    }
    await clearCards();
    localStorage.removeItem('ec.daily');
    setMsg('已清除 / Cleared');
  };

  return (
    <div className="stack">
      <div className="card stack">
        <h3>AI 設定 / AI provider</h3>
        <label className="field">
          服務 / Provider
          <select value={settings.provider} onChange={(e) => set('provider', e.target.value as S['provider'])}>
            <option value="gemini">Gemini（有免費額度 / free tier）</option>
            <option value="openai">OpenAI（需另外儲值 / pay-as-you-go）</option>
          </select>
        </label>

        {settings.provider === 'gemini' ? (
          <>
            <label className="field">
              Gemini API key
              <input
                type="password"
                autoComplete="off"
                value={settings.geminiKey}
                onChange={(e) => set('geminiKey', e.target.value)}
                placeholder="AIza…"
              />
            </label>
            <label className="field">
              Model
              <input value={settings.geminiModel} onChange={(e) => set('geminiModel', e.target.value)} />
            </label>
            <p className="muted small">
              到 aistudio.google.com 的「Get API key」免費建立金鑰。免費層的內容可能被用來改善 Google 產品，請不要輸入隱私資料。
              <br />
              Create a free key at aistudio.google.com. On the free tier your prompts may be used to improve Google products — keep private data out.
            </p>
          </>
        ) : (
          <>
            <label className="field">
              OpenAI API key
              <input
                type="password"
                autoComplete="off"
                value={settings.openaiKey}
                onChange={(e) => set('openaiKey', e.target.value)}
                placeholder="sk-…"
              />
            </label>
            <label className="field">
              Model
              <input value={settings.openaiModel} onChange={(e) => set('openaiModel', e.target.value)} />
            </label>
            <p className="muted small">
              ChatGPT Plus 不包含 API，需在 platform.openai.com 另外儲值。
              <br />
              ChatGPT Plus does not include API usage; add credit at platform.openai.com.
            </p>
          </>
        )}

        <button onClick={() => void test()} disabled={testing || !hasKey(settings)}>
          {testing ? '測試中…' : '測試連線 / Test connection'}
        </button>
        {testMsg && <p className="small pre">{testMsg}</p>}
        <p className="muted small">
          金鑰只存在這台裝置的瀏覽器裡，不會上傳到任何伺服器。
          <br />
          The key stays in this browser only. Today: {usage.calls} calls, {usage.inTokens} in / {usage.outTokens} out tokens.
        </p>
      </div>

      <div className="card stack">
        <h3>學習設定 / Learning</h3>
        <label className="field">
          等級 / Level
          <select value={settings.level ?? ''} onChange={(e) => set('level', (e.target.value || null) as Level | null)}>
            <option value="">（尚未測驗 / not set）</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABEL[l]}
              </option>
            ))}
          </select>
        </label>
        <button onClick={onRetakePlacement}>重新做分級測驗 / Retake placement test</button>
        <label className="field">
          每日新字數 / New words per day: {settings.newPerDay}
          <input type="range" min={0} max={30} value={settings.newPerDay} onChange={(e) => set('newPerDay', Number(e.target.value))} />
        </label>
        <label className="field">
          每日複習上限 / Review limit per session: {settings.reviewLimit}
          <input type="range" min={10} max={100} step={5} value={settings.reviewLimit} onChange={(e) => set('reviewLimit', Number(e.target.value))} />
        </label>
        <label className="field">
          語音輸入方式 / Voice input
          <select value={settings.voiceEngine} onChange={(e) => set('voiceEngine', e.target.value as S['voiceEngine'])}>
            <option value="auto">自動（有 Gemini 金鑰就用 AI 聽）/ Auto</option>
            <option value="ai">AI 直接聽，支援中英夾雜（僅 Gemini）/ AI listens, mixed languages</option>
            <option value="browser">瀏覽器辨識，一次一種語言 / Browser, one language at a time</option>
          </select>
        </label>
        <label className="row gap small">
          <input type="checkbox" checked={settings.reviewTranscript} onChange={(e) => set('reviewTranscript', e.target.checked)} />
          說完後先顯示辨識文字，可修改再送出 / Show what was heard so I can check and edit it
        </label>
        <label className="row gap small">
          <input type="checkbox" checked={settings.autoPlay} onChange={(e) => set('autoPlay', e.target.checked)} />
          老師回答後自動朗讀英文 / Read the teacher's reply aloud automatically
        </label>
        <p className="muted small">
          麥克風只能在 https 網址或 localhost 使用（部署到 GitHub Pages 後手機就能用）。
          <br />
          The microphone works only on https or localhost.
        </p>
        <label className="field">
          朗讀速度 / Speech speed: {settings.ttsRate.toFixed(2)}
          <input type="range" min={0.5} max={1.2} step={0.05} value={settings.ttsRate} onChange={(e) => set('ttsRate', Number(e.target.value))} />
        </label>
        <button onClick={() => speak('Hello! This is how I will sound when I read English to you.', settings.ttsRate)}>
          🔊 試聽 / Preview voice
        </button>
      </div>

      <div className="card stack">
        <h3>雲端同步 / Cloud sync</h3>
        <p className="muted small">
          把進度存到你自己的<strong>私人</strong> GitHub repo，手機和電腦就能共用。會同步：單字進度、每日紀錄、短文、錯題、等級與每日目標。
          不會同步：API 金鑰和這個 Token。
          <br />
          Progress is stored in your own private GitHub repo. API keys and this token are never synced.
        </p>
        <label className="field">
          資料 repo / Data repo
          <input
            value={settings.syncRepo}
            onChange={(e) => set('syncRepo', e.target.value)}
            placeholder="daviedya-debug/english-coach-data"
            autoCapitalize="none"
            autoCorrect="off"
          />
        </label>
        <label className="field">
          GitHub Token（只給這個 repo 的 Contents 讀寫）
          <input
            type="password"
            autoComplete="off"
            value={settings.syncToken}
            onChange={(e) => set('syncToken', e.target.value)}
            placeholder="github_pat_…"
          />
        </label>
        <button className="primary" onClick={onSyncNow} disabled={!syncConfigured(settings) || syncStatus.state === 'syncing'}>
          {syncStatus.state === 'syncing' ? '同步中…' : '立即同步 / Sync now'}
        </button>
        <p className="small">
          {syncStatus.state === 'ok' && <>✅ {syncStatus.msg}</>}
          {syncStatus.state === 'error' && <span className="bad">❌ {syncStatus.msg}</span>}
          {syncStatus.at && (
            <span className="muted"> · 上次 {new Date(syncStatus.at).toLocaleString()}</span>
          )}
          {!syncStatus.at && syncStatus.state === 'idle' && <span className="muted">尚未同步 / Not synced yet</span>}
        </p>
        <p className="muted small">
          App 開啟時、學習後約 30 秒、離開或回到 App 時會自動同步。刪除不會同步。
          <br />
          Auto-syncs on open, ~30 s after changes, and when you leave or return. Deletions are not synced.
        </p>
      </div>

      <div className="card stack">
        <h3>備份與換裝置 / Backup &amp; devices</h3>
        <p className="muted small">
          學習紀錄存在這台裝置。要換手機或電腦，請匯出再到另一台匯入。
          <br />
          Progress lives on this device. Export here, import on your other device.
        </p>
        <label className="row gap small">
          <input type="checkbox" checked={withKeys} onChange={(e) => setWithKeys(e.target.checked)} />
          連 API 金鑰一起匯出（檔案請自行保管）/ Include API keys
        </label>
        <div className="row gap">
          <button onClick={() => void doExport()}>匯出 / Export</button>
          <button onClick={() => fileRef.current?.click()}>匯入 / Import</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void doImport(f);
              e.target.value = '';
            }}
          />
        </div>
        <button className="danger" onClick={() => void reset()}>
          清除單字進度 / Reset vocabulary progress
        </button>
        {msg && <p className="small">{msg}</p>}
      </div>

      <div className="card muted small stack">
        <p>
          詞表 Word lists: CEFR-J Vocabulary Profile v1.5 (Tono Laboratory, TUFS) and Octanove Vocabulary Profile C1/C2 v1.0 (CC BY-SA 4.0), via Open Language Profiles.
        </p>
      </div>
    </div>
  );
}
