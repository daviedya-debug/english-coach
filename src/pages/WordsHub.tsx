import Drills from './Drills';
import Vocab from './Vocab';
import { stopSpeaking } from '../lib/tts';
import type { Settings } from '../types';

export type WordsSeg = 'cards' | 'drills';

interface Props {
  settings: Settings;
  seg: WordsSeg;
  setSeg: (s: WordsSeg) => void;
  onGoSettings: () => void;
  /** Called after the learner has finished all of today's cards. */
  onAllDone: () => void;
}

/** The Words tab: flashcards (spaced review) and the practice center (drills). */
export default function WordsHub({ settings, seg, setSeg, onGoSettings, onAllDone }: Props) {
  return (
    <div className="stack">
      <div className="seg">
        <button
          className={seg === 'cards' ? 'primary' : ''}
          onClick={() => {
            stopSpeaking();
            setSeg('cards');
          }}
        >
          🗂️ 單字卡
        </button>
        <button
          className={seg === 'drills' ? 'primary' : ''}
          onClick={() => {
            stopSpeaking();
            setSeg('drills');
          }}
        >
          🎮 練習中心
        </button>
      </div>
      {seg === 'cards' ? <Vocab settings={settings} onGoSettings={onGoSettings} onAllDone={onAllDone} /> : <Drills settings={settings} onGoSettings={onGoSettings} />}
    </div>
  );
}
