import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  isSafeOnlineLookupTerm,
  mergeMeanings,
  stripHtmlToPlainText,
  suggestSpellings,
} from '../../src/engine/dictionary/dictionaryNormalizer';
import { InMemoryExpandedDictionary } from '../../src/engine/dictionary/expandedDictionary';
import { LookupCoordinator } from '../../src/engine/dictionary/lookupCoordinator';
import { DictionaryLookupResult, DictionaryProvider } from '../../src/engine/dictionary/providers/providerInterface';
import { ProviderRegistry } from '../../src/engine/dictionary/providers/providerRegistry';
import { SabaqEngine } from '../../src/engine/index';
import { ExpandedMeaning } from '../../src/types/index';

const ROOT = process.cwd();
const nodeLoader = async (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

function makeMockProvider(
  impl: (term: string) => Promise<DictionaryLookupResult>,
  id = 'mock-provider'
): DictionaryProvider {
  return {
    id,
    name: 'Mock Provider',
    priority: 1,
    supportsPhrases: true,
    supportsPersistentStorage: true,
    license: 'CC BY-SA 4.0',
    attribution: 'Mock (CC BY-SA 4.0)',
    lookup: async (term) => impl(term),
  };
}

function makeMeaning(id: string, pos: 'n' | 'v' | 'a' | 'r', def: string, examples: string[] = []): ExpandedMeaning {
  return {
    senseId: id,
    partOfSpeech: pos,
    definition: def,
    synonyms: [],
    antonyms: [],
    examples,
    relatedWords: [],
    source: 'mock-provider',
    sourceUrl: 'https://en.wiktionary.org/wiki/test',
    license: 'CC BY-SA 4.0',
    attribution: 'Mock (CC BY-SA 4.0)',
    retrievedAt: new Date().toISOString(),
  };
}

describe('Privacy Guard & Normalizer', () => {
  it('blocks sentences, emails, URLs, numbers, and tokens from online lookup', () => {
    expect(isSafeOnlineLookupTerm('doomscroll')).toBe(true);
    expect(isSafeOnlineLookupTerm('serendipity')).toBe(true);
    expect(isSafeOnlineLookupTerm('give up')).toBe(true);
    expect(isSafeOnlineLookupTerm('Despite his apprehension he stepped onto the stage')).toBe(false);
    expect(isSafeOnlineLookupTerm('alice@example.com')).toBe(false);
    expect(isSafeOnlineLookupTerm('https://example.com')).toBe(false);
    expect(isSafeOnlineLookupTerm('order12345')).toBe(false);
    expect(isSafeOnlineLookupTerm('x')).toBe(false);
  });

  it('strips HTML safely and merges distinct senses without duplicating identical ones', () => {
    expect(stripHtmlToPlainText('<span>Able to <b>recover</b> &amp; adapt</span>')).toBe('Able to recover & adapt');
    const m1 = makeMeaning('1', 'a', 'Able to recover after difficulty.');
    const m2 = makeMeaning('2', 'a', 'Able to recover after difficulty.');
    const m3 = makeMeaning('3', 'a', 'Able to spring back into shape after bending.');
    const { merged, addedCount } = mergeMeanings([m1], [m2, m3]);
    expect(merged.length).toBe(2);
    expect(addedCount).toBe(1);
  });

  it('generates lightweight offline spelling suggestions', () => {
    expect(suggestSpellings('doomscrol', ['doomscroll', 'doorstep', 'dolphin'])).toContain('doomscroll');
  });
});

describe('Hybrid Dictionary LookupCoordinator', () => {
  it('TEST 1: resolves existing offline word with ZERO external calls', async () => {
    const spy = vi.fn(async (term: string) => ({ ok: false, providerId: 'mock', lemma: term, meanings: [], errorKind: 'not_found' as const }));
    const engine = new SabaqEngine(nodeLoader);
    const coord = new LookupCoordinator(engine, new InMemoryExpandedDictionary(), new ProviderRegistry([makeMockProvider(spy)]));

    const res = await coord.lookup(
      { selectedText: 'bank', sentence: 'He deposited money in the bank.', selectionStart: 26, selectionEnd: 30 },
      { enableOnlineFallback: true, autoExpandDictionary: true, strictOfflineMode: false, expandedStorageLimitMB: 50 }
    );
    expect(res.isUnknown).toBe(false);
    expect(res.isOfflineAvailable).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('TEST 2 & 3 & 4: acquires missing polysemous word, persists ALL senses, and reuses offline in new contexts', async () => {
    const spy = vi.fn(async (term: string): Promise<DictionaryLookupResult> => ({
      ok: true,
      providerId: 'mock-provider',
      lemma: term,
      meanings: [
        makeMeaning('z1', 'n', 'A river shoreline covered with reeds and water plants.', ['flowers grew along the zyxbank']),
        makeMeaning('z2', 'n', 'A financial vault where people deposit savings and money.', ['she stored savings in the zyxbank']),
      ],
    }));

    const engine = new SabaqEngine(nodeLoader);
    const store = new InMemoryExpandedDictionary();
    const coord = new LookupCoordinator(engine, store, new ProviderRegistry([makeMockProvider(spy)]));

    // Online acquisition in river context
    const r1 = await coord.lookup(
      { selectedText: 'zyxbank', sentence: 'Flowers grew along the river zyxbank near the water.', selectionStart: 29, selectionEnd: 36 },
      { enableOnlineFallback: true, autoExpandDictionary: true, strictOfflineMode: false, expandedStorageLimitMB: 50 }
    );
    expect(r1.source).toBe('online_expanded');
    expect(r1.addedToOfflineDictionary).toBe(true);
    expect(r1.contextualMeaning.toLowerCase()).toContain('river');
    expect(spy).toHaveBeenCalledTimes(1);

    // Verify ALL senses persisted
    const saved = await store.getByLemma('zyxbank');
    expect(saved?.meanings.length).toBe(2);

    // Clear contextual cache & switch to STRICT OFFLINE MODE
    engine.clearCache();
    const r2 = await coord.lookup(
      { selectedText: 'zyxbank', sentence: 'She deposited savings and money at the zyxbank.', selectionStart: 39, selectionEnd: 46 },
      { enableOnlineFallback: false, autoExpandDictionary: true, strictOfflineMode: true, expandedStorageLimitMB: 50 }
    );
    expect(r2.source).toBe('local');
    expect(r2.isOfflineAvailable).toBe(true);
    expect(r2.contextualMeaning.toLowerCase()).toMatch(/financial|savings|money|deposit/);
    expect(spy).toHaveBeenCalledTimes(1); // ZERO additional network calls!
  });

  it('TEST 5: deduplicates concurrent requests across multiple tabs', async () => {
    let resolveFn!: (v: DictionaryLookupResult) => void;
    const spy = vi.fn(() => new Promise<DictionaryLookupResult>((r) => { resolveFn = r; }));
    const engine = new SabaqEngine(nodeLoader);
    const coord = new LookupCoordinator(engine, new InMemoryExpandedDictionary(), new ProviderRegistry([makeMockProvider(spy)]));
    const opts = { enableOnlineFallback: true, autoExpandDictionary: true, strictOfflineMode: false, expandedStorageLimitMB: 50 };

    const p1 = coord.lookup({ selectedText: 'zyxnew', sentence: 'A zyxnew appeared.', selectionStart: 2, selectionEnd: 8 }, opts);
    const p2 = coord.lookup({ selectedText: 'zyxnew', sentence: 'Another zyxnew came.', selectionStart: 8, selectionEnd: 14 }, opts);
    await new Promise((r) => setTimeout(r, 20));
    resolveFn({
      ok: true,
      providerId: 'mock-provider',
      lemma: 'zyxnew',
      meanings: [makeMeaning('n1', 'n', 'A rare newly coined placeholder term.')],
    });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.isUnknown).toBe(false);
    expect(r2.isUnknown).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('TEST 6: strict offline mode blocks all online calls even when fallback is enabled', async () => {
    const spy = vi.fn(async () => ({ ok: false, providerId: 'mock', lemma: 'x', meanings: [], errorKind: 'not_found' as const }));
    const engine = new SabaqEngine(nodeLoader);
    const coord = new LookupCoordinator(engine, new InMemoryExpandedDictionary(), new ProviderRegistry([makeMockProvider(spy)]));

    const res = await coord.lookup(
      { selectedText: 'doomscroll', sentence: 'Stop trying to doomscroll late at night.', selectionStart: 15, selectionEnd: 25 },
      { enableOnlineFallback: true, autoExpandDictionary: true, strictOfflineMode: true, expandedStorageLimitMB: 50 }
    );
    expect(res.isUnknown).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('TEST 8 & 10: handles provider errors safely and keeps expanded store independent of cache', async () => {
    const failing = makeMockProvider(async () => ({ ok: false, providerId: 'mock', lemma: 'err', meanings: [], errorKind: 'server' }));
    const engine = new SabaqEngine(nodeLoader);
    const store = new InMemoryExpandedDictionary();
    const coord = new LookupCoordinator(engine, store, new ProviderRegistry([failing]));

    const res = await coord.lookup(
      { selectedText: 'zyxerr', sentence: 'Testing zyxerr failure.', selectionStart: 8, selectionEnd: 14 },
      { enableOnlineFallback: true, autoExpandDictionary: true, strictOfflineMode: false, expandedStorageLimitMB: 50 }
    );
    expect(res.isUnknown).toBe(true);
    expect((await store.getStats()).expandedWords).toBe(0);

    // Export/import validation
    await store.upsert({ lemma: 'doomscroll', meanings: [makeMeaning('d1', 'v', 'To endlessly scroll through bad news online.')] });
    const exported = await store.exportJson();
    await store.clear();
    expect((await store.getStats()).expandedWords).toBe(0);
    const imp = await store.importJson(exported);
    expect(imp.valid).toBe(true);
    expect(imp.importedEntries).toBe(1);
    expect((await store.importJson('{"format":"bad","entries":[]}')).valid).toBe(false);
  });
});
