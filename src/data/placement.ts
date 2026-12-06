import type { Level } from '../types';

export interface PlacementQuestion {
  level: Level;
  kind: 'grammar' | 'vocab';
  q: string;
  options: string[];
  answer: number; // index into options
  zh: string; // explanation in Traditional Chinese (shown first)
  en: string; // explanation in English
}

// 4 questions per level. Passing a level = at least 3 of 4 correct.
export const PLACEMENT: PlacementQuestion[] = [
  // ---------- A1 ----------
  { level: 'A1', kind: 'grammar', q: 'She ___ a student.', options: ['am', 'is', 'are', 'be'],
    answer: 1, zh: '主詞是 she（第三人稱單數），be 動詞用 is。', en: 'Use "is" with he, she and it.' },
  { level: 'A1', kind: 'grammar', q: 'I ___ coffee every morning.', options: ['drinks', 'drinking', 'drink', 'drunk'],
    answer: 2, zh: '主詞是 I，現在簡單式動詞不加 s。', en: 'With "I", the verb has no -s: "I drink".' },
  { level: 'A1', kind: 'vocab', q: 'The opposite of "hot" is ___.', options: ['cold', 'new', 'small', 'happy'],
    answer: 0, zh: 'hot（熱）的反義詞是 cold（冷）。', en: 'Hot is the opposite of cold.' },
  { level: 'A1', kind: 'grammar', q: 'There ___ two books on the table.', options: ['is', 'are', 'am', 'be'],
    answer: 1, zh: 'two books 是複數，所以用 There are。', en: 'Two books is plural, so we say "There are".' },

  // ---------- A2 ----------
  { level: 'A2', kind: 'grammar', q: 'Yesterday I ___ to the market.', options: ['go', 'goes', 'went', 'going'],
    answer: 2, zh: 'Yesterday 表示過去，go 的過去式是 went。', en: '"Yesterday" means the past. The past of "go" is "went".' },
  { level: 'A2', kind: 'grammar', q: 'My sister is ___ than me.', options: ['tall', 'taller', 'tallest', 'more tall'],
    answer: 1, zh: '兩者比較用比較級：短形容詞加 -er，後面接 than。', en: 'Use the comparative (-er) when you compare two people.' },
  { level: 'A2', kind: 'grammar', q: 'I have lived here ___ 2019.', options: ['for', 'since', 'from', 'in'],
    answer: 1, zh: 'since 接「起點時間」(2019)；for 接「一段時間」(five years)。', en: 'Use "since" with a starting point, and "for" with a period of time.' },
  { level: 'A2', kind: 'grammar', q: 'If it rains tomorrow, we ___ at home.', options: ['stay', 'stayed', 'will stay', 'would stayed'],
    answer: 2, zh: 'If 子句用現在式，主要子句用 will + 原形（未來可能發生的事）。', en: 'First conditional: if + present simple, then will + verb.' },

  // ---------- B1 ----------
  { level: 'B1', kind: 'grammar', q: "I'm not used to ___ up so early.", options: ['get', 'getting', 'got', 'be getting'],
    answer: 1, zh: 'be used to 的 to 是介系詞，後面要接動名詞（-ing）。', en: 'After "be used to", use the -ing form.' },
  { level: 'B1', kind: 'grammar', q: 'The meeting was cancelled ___ the manager was ill.', options: ['because', 'because of', 'although', 'despite'],
    answer: 0, zh: 'because 後面接完整句子；because of 後面接名詞。', en: '"Because" is followed by a full clause (subject + verb).' },
  { level: 'B1', kind: 'grammar', q: 'She asked me where ___.', options: ['had I been', 'I had been', 'have I been', 'I have been'],
    answer: 1, zh: '間接問句不倒裝，而且時態往前退一格：I have been → I had been。', en: 'In reported questions, keep normal word order and shift the tense back.' },
  { level: 'B1', kind: 'vocab', q: 'I need to ___ a decision by Friday.', options: ['do', 'make', 'take', 'give'],
    answer: 1, zh: '固定搭配：make a decision（做決定）。', en: 'The collocation is "make a decision".' },

  // ---------- B2 ----------
  { level: 'B2', kind: 'grammar', q: 'By the time we arrived, the film ___.', options: ['already started', 'has already started', 'had already started', 'was already starting'],
    answer: 2, zh: '兩件過去的事，比較早發生的用過去完成式 had + 過去分詞。', en: 'Use the past perfect for the earlier of two past events.' },
  { level: 'B2', kind: 'grammar', q: 'I wish I ___ more time to study last week.', options: ['had had', 'have', 'would have', 'had'],
    answer: 0, zh: '對過去的遺憾用 wish + had + 過去分詞（這裡是 had had）。', en: 'Use "wish + past perfect" for regrets about the past.' },
  { level: 'B2', kind: 'grammar', q: 'He denied ___ the window.', options: ['to break', 'breaking', 'break', 'to have broke'],
    answer: 1, zh: 'deny 後面接動名詞：deny doing something。', en: '"Deny" is followed by the -ing form.' },
  { level: 'B2', kind: 'vocab', q: 'The new policy had a significant ___ on small businesses.', options: ['effect', 'affect', 'affection', 'effective'],
    answer: 0, zh: 'have an effect on 是名詞用法；affect 是動詞。', en: '"Effect" is the noun; "affect" is the verb.' },

  // ---------- ADV (C1-C2) ----------
  { level: 'ADV', kind: 'grammar', q: 'Hardly had she sat down ___ the phone rang.', options: ['than', 'when', 'then', 'as if'],
    answer: 1, zh: 'Hardly ... when（才剛...就...）是固定搭配；No sooner ... than 才用 than。', en: '"Hardly ... when" and "No sooner ... than" are fixed pairs.' },
  { level: 'ADV', kind: 'grammar', q: 'Had I known about the delay, I ___ earlier.', options: ['would leave', 'would have left', 'had left', 'will leave'],
    answer: 1, zh: '倒裝的第三類條件句（對過去的假設）：Had I known = If I had known，結果用 would have + 過去分詞。', en: 'Third conditional with inversion: "Had I known" = "If I had known".' },
  { level: 'ADV', kind: 'vocab', q: 'His argument was so ___ that nobody could refute it.', options: ['vague', 'cogent', 'flimsy', 'tedious'],
    answer: 1, zh: 'cogent 指「有說服力、無懈可擊的」。其他選項都是負面意思。', en: '"Cogent" means clear, logical and convincing.' },
  { level: 'ADV', kind: 'grammar', q: 'Not only ___ the exam, but she also won a scholarship.', options: ['she passed', 'did she pass', 'she did pass', 'passed she'],
    answer: 1, zh: 'Not only 放句首時要倒裝：Not only did she pass...', en: 'After "Not only" at the start of a sentence, use question word order.' },
];
