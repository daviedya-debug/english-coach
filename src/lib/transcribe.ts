import { askAi, type AudioClip } from './ai';
import type { Settings } from '../types';

const SYSTEM = `You are a literal speech-to-text engine for an English learner.
Write down exactly the words you hear, in the language spoken (English, Traditional Chinese, or a mix).
Do NOT fix grammar, do NOT replace a mispronounced word with the word the speaker probably meant, and do NOT add words.
If a word is unclear, write your best literal guess of the sound.
Output only the transcript text, nothing else.`;

/** Literal transcript of a recording (Gemini only). */
export async function transcribeClip(s: Settings, audio: AudioClip): Promise<string> {
  const out = await askAi(s, {
    system: SYSTEM,
    messages: [{ role: 'user', content: 'Transcribe this recording.', audio }],
    maxOutputTokens: 400,
  });
  return out.trim().replace(/^["“]|["”]$/g, '');
}
