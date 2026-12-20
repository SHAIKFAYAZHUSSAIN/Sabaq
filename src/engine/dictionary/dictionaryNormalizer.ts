import { ExpandedMeaning, PosTag } from '../../types/index';

/** Strip HTML tags & entities safely (never uses DOM innerHTML). */
export function stripHtmlToPlainText(raw: string): string {
  return raw
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePos(rawPos: string | undefined): PosTag {
  const p = (rawPos ?? '').toLowerCase().trim();
  if (p.startsWith('v')) return 'v';
  if (p.startsWith('adj') || p === 'a' || p === 's') return 'a';
  if (p.startsWith('adv') || p === 'r') return 'r';
  return 'n';
}

export function normalizeTerm(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .trim()
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z]+$/g, '');
}

/**
 * Strict privacy guard: determines whether a string is a safe, valid
 * dictionary lookup term that may be sent to an approved online dictionary.
 * Blocks sentences, emails, URLs, numbers, tokens, passwords, and long IDs.
 */
export function isSafeOnlineLookupTerm(raw: string): boolean {
  const clean = normalizeTerm(raw);
  if (!clean || clean.length < 2 || clean.length > 42) return false;
  // Block more than 3 words (never send sentences/passages)
  const words = clean.split(/\s+/);
  if (words.length > 3) return false;
  // Allow only English letters, spaces, hyphens, apostrophes
  if (!/^[a-z][a-z'\- ]*[a-z]$/.test(clean)) return false;
  // Reject URLs, emails, numeric strings, tokens
  if (/https?|www\.|@|\d/.test(raw)) return false;
  return true;
}

/**
 * Validate and normalize a candidate meaning returned from any external provider.
 * Returns null if the definition is empty, malformed, or suspiciously short.
 */
export function validateMeaning(m: ExpandedMeaning): ExpandedMeaning | null {
  const def = stripHtmlToPlainText(m.definition ?? '');
  if (!def || def.length < 4 || def.length > 600) return null;
  const syns = Array.from(
    new Set(
      (m.synonyms ?? [])
        .map((s) => stripHtmlToPlainText(s).toLowerCase())
        .filter((s) => s.length >= 2 && s.length <= 40)
    )
  ).slice(0, 8);
  const ants = Array.from(
    new Set(
      (m.antonyms ?? [])
        .map((s) => stripHtmlToPlainText(s).toLowerCase())
        .filter((s) => s.length >= 2 && s.length <= 40)
    )
  ).slice(0, 6);
  const examples = Array.from(
    new Set(
      (m.examples ?? [])
        .map((e) => stripHtmlToPlainText(e))
        .filter((e) => e.length >= 6 && e.length <= 320)
    )
  ).slice(0, 3);

  return {
    ...m,
    partOfSpeech: normalizePos(m.partOfSpeech),
    definition: def,
    synonyms: syns,
    antonyms: ants,
    examples,
    relatedWords: (m.relatedWords ?? []).slice(0, 6),
  };
}

function tokenJaccard(a: string, b: string): number {
  const sa = new Set(a.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter((w) => w.length > 2));
  const sb = new Set(b.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter((w) => w.length > 2));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/**
 * Deduplicate and merge meanings non-destructively.
 * Preserves genuinely distinct senses even within the same part of speech.
 */
export function mergeMeanings(
  existing: ExpandedMeaning[],
  incoming: ExpandedMeaning[]
): { merged: ExpandedMeaning[]; addedCount: number } {
  const result: ExpandedMeaning[] = [...existing];
  let addedCount = 0;

  for (const raw of incoming) {
    const clean = validateMeaning(raw);
    if (!clean) continue;
    const isDuplicate = result.some(
      (cur) =>
        cur.partOfSpeech === clean.partOfSpeech &&
        (cur.definition.toLowerCase() === clean.definition.toLowerCase() ||
          tokenJaccard(cur.definition, clean.definition) >= 0.82)
    );
    if (!isDuplicate) {
      result.push(clean);
      addedCount++;
    }
  }
  return { merged: result, addedCount };
}

/** Lightweight Levenshtein edit distance for offline spelling suggestions. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function suggestSpellings(word: string, candidateWords: string[], limit = 3): string[] {
  const target = normalizeTerm(word);
  if (!target || target.length < 3) return [];
  const scored: Array<{ w: string; d: number }> = [];
  for (const w of candidateWords) {
    if (w === target || Math.abs(w.length - target.length) > 2) continue;
    if (w[0] !== target[0]) continue;
    const d = editDistance(target, w);
    if (d <= 2) scored.push({ w, d });
  }
  scored.sort((a, b) => a.d - b.d || a.w.localeCompare(b.w));
  return scored.slice(0, limit).map((x) => x.w);
}
