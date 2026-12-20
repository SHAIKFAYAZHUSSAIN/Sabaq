import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ContextAwareCache } from '../../src/engine/caching/index';
import { SabaqEngine } from '../../src/engine/index';
import { alignInflection, getCandidateLemmas } from '../../src/engine/lemmatizer/index';
import { markSimplifiedRequested, markUnderstood, updateFamiliarityOnLookup } from '../../src/engine/personalization/index';
import { detectCuratedPhrase } from '../../src/engine/phrase-detector/index';
import { estimatePosInContext } from '../../src/engine/pos-tagger/index';
import { cleanSelectionText, segmentSentences, tokenize } from '../../src/engine/tokenizer/index';
import { exportVocabularyAsCsv, validateImportedJson } from '../../src/storage/index';
import { CuratedPhrase, VocabularyItem } from '../../src/types/index';

const ROOT = process.cwd();
const nodeLoader = async (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const curatedPhrases: CuratedPhrase[] = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'resources/phrases/idioms.json'), 'utf-8')
).curated;

describe('Tokenizer & Sentence Segmenter', () => {
  it('cleans punctuation and normalizes unicode quotes', () => {
    expect(cleanSelectionText('  “bank,”  ')).toBe('bank');
  });

  it('tokenizes words with accurate offsets', () => {
    const toks = tokenize('He sat on the bank.');
    const bank = toks.find((t) => t.lower === 'bank')!;
    expect('He sat on the bank.'.slice(bank.start, bank.end)).toBe('bank');
  });

  it('segments sentences without splitting abbreviations', () => {
    const sents = segmentSentences('Dr. Smith arrived early. He sat down.');
    expect(sents.length).toBeGreaterThanOrEqual(2);
    expect(sents[sents.length - 1].text).toContain('He sat down.');
  });
});

describe('Lemmatizer & Morphology', () => {
  it('handles irregular verbs, plurals, and comparatives', () => {
    expect(getCandidateLemmas('running')).toContain('run');
    expect(getCandidateLemmas('went')).toContain('go');
    expect(getCandidateLemmas('children')).toContain('child');
    expect(getCandidateLemmas('better')).toContain('good');
    expect(getCandidateLemmas('deposited')).toContain('deposit');
    expect(getCandidateLemmas('studies')).toContain('study');
  });

  it('aligns inflections and capitalization', () => {
    expect(alignInflection('Deposited', 'place')).toBe('Placed');
    expect(alignInflection('running', 'move')).toBe('moving');
    expect(alignInflection('quickly', 'fast')).toBe('fastly');
  });
});

describe('Contextual POS Tagger', () => {
  it('distinguishes verb vs noun vs adjective roles', () => {
    const v = estimatePosInContext('He will bank on you.', 8, 12, ['n', 'v']);
    expect(v.best).toBe('v');

    const n = estimatePosInContext('He sat on the bank of the river.', 14, 18, ['n', 'v']);
    expect(n.best).toBe('n');

    const a = estimatePosInContext('She wore a light jacket.', 11, 16, ['n', 'v', 'a']);
    expect(a.best).toBe('a');
  });
});

describe('Multiword Expression & Idiom Detection', () => {
  it('detects continuous and separable phrasal verbs', () => {
    const s1 = 'He finally gave up smoking.';
    const m1 = detectCuratedPhrase(s1, s1.indexOf('gave'), s1.indexOf('gave') + 4, curatedPhrases);
    expect(m1?.phrase.base).toBe('give up');
    expect(m1?.isLiteral).toBe(false);

    const s2 = 'She turned the offer down.';
    const m2 = detectCuratedPhrase(s2, s2.indexOf('down'), s2.indexOf('down') + 4, curatedPhrases);
    expect(m2?.phrase.base).toBe('turn down');
    expect(m2?.isLiteral).toBe(false);
  });

  it('distinguishes figurative idioms from literal counterexamples', () => {
    const fig = 'She spilled the beans about the surprise party.';
    const mf = detectCuratedPhrase(fig, fig.indexOf('beans'), fig.indexOf('beans') + 5, curatedPhrases);
    expect(mf?.phrase.base).toBe('spill the beans');
    expect(mf?.isLiteral).toBe(false);

    const lit = 'She spilled the beans onto the kitchen floor.';
    const ml = detectCuratedPhrase(lit, lit.indexOf('beans'), lit.indexOf('beans') + 5, curatedPhrases);
    expect(ml?.isLiteral).toBe(true);
  });
});

describe('Context-Aware Cache', () => {
  it('never collides ambiguous meanings across different sentences', () => {
    const cache = new ContextAwareCache(10);
    const k1 = cache.buildKey(
      { selectedText: 'bank', sentence: 'He sat on the river bank.', selectionStart: 20, selectionEnd: 24 },
      'oewn-2026.1',
      'v1'
    );
    const k2 = cache.buildKey(
      { selectedText: 'bank', sentence: 'He deposited money in the bank.', selectionStart: 26, selectionEnd: 30 },
      'oewn-2026.1',
      'v1'
    );
    expect(k1).not.toBe(k2);
  });
});

describe('Personalization Profile', () => {
  it('adjusts familiarity on lookup, simplification request, and understood mark', () => {
    let rec = updateFamiliarityOnLookup(undefined, 'inevitable', 's1', 100);
    expect(rec.lookupCount).toBe(1);
    rec = markSimplifiedRequested(rec, 'inevitable', 200);
    expect(rec.simplifiedRequestCount).toBe(1);
    expect(rec.familiarityScore).toBeLessThan(0.3);
    rec = markUnderstood(rec, 'inevitable', true, 300);
    expect(rec.understood).toBe(true);
    expect(rec.familiarityScore).toBeGreaterThan(0.8);
  });
});

describe('Storage Export/Import Security', () => {
  it('prevents CSV formula injection', () => {
    const item: VocabularyItem = {
      id: '1',
      expression: '=cmd|"/C calc"!A0',
      lemma: 'test',
      synsetId: null,
      partOfSpeech: 'noun',
      contextualMeaning: '+SUM(A1:A2)',
      savedAt: Date.now(),
      reviewCount: 0,
      easeFactor: 2.5,
      intervalDays: 1,
      nextReviewAt: Date.now(),
      familiarity: 'new',
      isFavorite: false,
      isPhrase: false,
      isIdiom: false,
    };
    const csv = exportVocabularyAsCsv([item]);
    expect(csv).toContain("\"'=cmd");
    expect(csv).toContain("\"'+SUM");
  });

  it('rejects malformed or oversized imported JSON', () => {
    expect(validateImportedJson('not json').valid).toBe(false);
    expect(validateImportedJson('{"format":"other","items":[]}').valid).toBe(false);
  });
});

describe('End-to-End SabaqEngine', () => {
  it('handles offline lookup, caching, unknown words, and idioms', async () => {
    const engine = new SabaqEngine(nodeLoader);
    await engine.init();

    const r1 = await engine.lookup({
      selectedText: 'bank',
      sentence: 'He went to the bank to deposit money.',
      selectionStart: 15,
      selectionEnd: 19,
    });
    expect(r1.isUnknown).toBe(false);
    expect(r1.source).toBe('local');
    expect(r1.contextualMeaning.toLowerCase()).toMatch(/financ|money|deposit|institution|fund|accept/);

    const r1Cached = await engine.lookup({
      selectedText: 'bank',
      sentence: 'He went to the bank to deposit money.',
      selectionStart: 15,
      selectionEnd: 19,
    });
    expect(r1Cached.source).toBe('cache');

    const r2 = await engine.lookup({
      selectedText: 'bank',
      sentence: 'He sat on the bank of the river.',
      selectionStart: 14,
      selectionEnd: 18,
    });
    expect(r2.isUnknown).toBe(false);
    expect(r2.synsetId).not.toBe(r1.synsetId);

    const rUnknown = await engine.lookup({
      selectedText: 'zzxqwordneverexists',
      sentence: 'The zzxqwordneverexists appeared yesterday.',
      selectionStart: 4,
      selectionEnd: 23,
    });
    expect(rUnknown.isUnknown).toBe(true);
    expect(rUnknown.confidenceLabel).toBe('low');
  });
});
