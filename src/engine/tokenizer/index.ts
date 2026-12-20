export interface Token {
  text: string;
  lower: string;
  start: number;
  end: number;
  isWord: boolean;
}

export const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by',
  'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during',
  'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out',
  'on', 'off', 'over', 'under', 'again', 'further', 'once', 'here', 'there',
  'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
  'than', 'too', 'very', 's', 't', 'can', 'will', 'just', 'don', 'should', 'now',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'of', 'as', 'that', 'this', 'these', 'those', 'it', 'its',
  'he', 'him', 'his', 'she', 'her', 'hers', 'they', 'them', 'their', 'we', 'us',
  'our', 'you', 'your', 'i', 'me', 'my', 'who', 'whom', 'which', 'what', 'whose',
  'would', 'could', 'might', 'must', 'shall', 'also', 'may', 'even', 'much',
  'many', 'one', 'two', 'three', 'like', 'get', 'got', 'go', 'went', 'gone',
  'make', 'made', 'take', 'took', 'come', 'came', 'say', 'said', 'know', 'knew',
  'use', 'used', 'using', 'something', 'someone', 'anything', 'anyone', 'person',
  'thing', 'things', 'way', 'still', 'well', 'back', 'because', 'while', 'until',
  'often', 'always', 'never', 'really', 'quite', 'rather', 'almost', 'already',
  'either', 'neither', 'every', 'ever', 'whether', 'though', 'although', 'since',
]);

export const CONTRACTIONS: Record<string, string> = {
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "can't": 'cannot',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "he's": 'he is',
  "she's": 'she is',
  "i'm": 'i am',
  "you're": 'you are',
  "we're": 'we are',
  "they're": 'they are',
  "i've": 'i have',
  "you've": 'you have',
  "we've": 'we have',
  "they've": 'they have',
  "i'll": 'i will',
  "you'll": 'you will',
  "he'll": 'he will',
  "she'll": 'she will',
  "we'll": 'we will',
  "they'll": 'they will',
  "i'd": 'i would',
  "you'd": 'you would',
  "he'd": 'he would',
  "she'd": 'she would',
  "we'd": 'we would',
  "they'd": 'they would',
  "let's": 'let us',
  "mustn't": 'must not',
  "needn't": 'need not',
  "shan't": 'shall not',
};

export function normalizeUnicode(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201B\u02BC]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ');
}

export function cleanSelectionText(raw: string): string {
  return normalizeUnicode(raw)
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:!?"'()\[\]{}<>]+|[\s.,;:!?"'()\[\]{}<>]+$/g, '')
    .trim();
}

export function stripPossessive(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith("'s") && lower.length > 2) {
    return word.slice(0, -2);
  }
  if (lower.endsWith("s'") && lower.length > 2) {
    return word.slice(0, -1);
  }
  return word;
}

export function tokenize(text: string): Token[] {
  const normalized = normalizeUnicode(text);
  const tokens: Token[] = [];
  const regex = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const raw = match[0];
    tokens.push({
      text: raw,
      lower: raw.toLowerCase(),
      start: match.index,
      end: match.index + raw.length,
      isWord: /[A-Za-z]/.test(raw),
    });
  }
  return tokens;
}

export function extractContentWords(text: string): string[] {
  const toks = tokenize(text);
  const out: string[] = [];
  for (const t of toks) {
    if (!t.isWord) continue;
    const base = stripPossessive(t.lower);
    if (base.length < 2) continue;
    if (CONTRACTIONS[base]) {
      for (const part of CONTRACTIONS[base].split(' ')) {
        if (!STOPWORDS.has(part) && part.length >= 2) out.push(part);
      }
      continue;
    }
    if (STOPWORDS.has(base)) continue;
    out.push(base);
  }
  return out;
}

export function segmentSentences(text: string): Array<{ text: string; start: number; end: number }> {
  const normalized = normalizeUnicode(text);
  if (!normalized.trim()) return [];

  // Prefer Intl.Segmenter when available
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const seg = new Intl.Segmenter('en', { granularity: 'sentence' });
      const results: Array<{ text: string; start: number; end: number }> = [];
      for (const part of seg.segment(normalized)) {
        const s = part.segment;
        if (!s.trim()) continue;
        const leadWs = s.length - s.trimStart().length;
        const trailWs = s.length - s.trimEnd().length;
        results.push({
          text: s.trim(),
          start: part.index + leadWs,
          end: part.index + s.length - trailWs,
        });
      }
      if (results.length > 0) return results;
    } catch {
      // Fallback below
    }
  }

  // Tested regex fallback handling common abbreviations
  const abbrev = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K)\./gi;
  const masked = normalized.replace(abbrev, (m) => m.replace(/\./g, '\u0000'));
  const results: Array<{ text: string; start: number; end: number }> = [];
  const re = /[^.!?\n]+[.!?]*/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(masked)) !== null) {
    const raw = match[0];
    if (!raw.trim()) continue;
    const restored = raw.replace(/\u0000/g, '.');
    const leadWs = restored.length - restored.trimStart().length;
    const trailWs = restored.length - restored.trimEnd().length;
    results.push({
      text: restored.trim(),
      start: match.index + leadWs,
      end: match.index + restored.length - trailWs,
    });
  }
  return results;
}
