import type { Settings, WordCard } from '../types';
import { levelOfWord } from './levelcheck';
import { newFsrsCard } from './srs';
import { getCard, putCard, today } from './storage';

/** Add (or fill in) a vocabulary card from a word the learner met while reading or speaking. */
export async function addWordCard(
  s: Settings,
  word: string,
  zh: string,
  extra?: { pos?: string; example?: string; exampleZh?: string },
): Promise<'added' | 'exists'> {
  const id = word.trim().toLowerCase();
  const found = await getCard(id);
  if (found) {
    if (!found.zh) await putCard({ ...found, zh, ...extra });
    return 'exists';
  }
  const card: WordCard = {
    id,
    word: id,
    pos: extra?.pos ?? '',
    level: levelOfWord(id) ?? s.level ?? 'A2',
    zh,
    example: extra?.example,
    exampleZh: extra?.exampleZh,
    addedOn: today(),
    fsrs: newFsrsCard(),
  };
  await putCard(card);
  return 'added';
}
