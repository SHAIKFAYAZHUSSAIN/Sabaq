import {
  ExpandedDictionaryEntry,
  LookupRequest,
  LookupResponse,
} from '../../types/index';
import { SabaqEngine } from '../index';
import { getCandidateLemmas } from '../lemmatizer/index';
import { cleanSelectionText } from '../tokenizer/index';
import { isSafeOnlineLookupTerm, normalizeTerm, suggestSpellings } from './dictionaryNormalizer';
import { expandedEntryToSenses, ExpandedDictionaryStore } from './expandedDictionary';
import { DictionaryLookupResult } from './providers/providerInterface';
import { ProviderRegistry } from './providers/providerRegistry';

export interface OnlineFallbackOptions {
  enableOnlineFallback: boolean;
  autoExpandDictionary: boolean;
  strictOfflineMode: boolean;
  expandedStorageLimitMB: number;
  forceOnlineRetry?: boolean;
}

const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Coordinates Sabaq's Hybrid Dictionary workflow:
 *   1. Bundled OEWN 2026 + Expanded IndexedDB dictionary (offline-first)
 *   2. If missing & online fallback is allowed & term passes privacy guard:
 *      - Deduplicates concurrent in-flight requests across tabs
 *      - Queries providers sequentially (Free Dictionary API -> Wiktionary)
 *      - Persists ALL valid permitted meanings locally (never just the current sense)
 *      - Re-runs Sabaq's local RAG + trained WSD ranker on the acquired senses
 */
export class LookupCoordinator {
  readonly engine: SabaqEngine;
  readonly expandedStore: ExpandedDictionaryStore;
  readonly registry: ProviderRegistry;
  private inFlight = new Map<string, Promise<DictionaryLookupResult>>();
  private negativeCache = new Map<string, number>();

  constructor(
    engine: SabaqEngine,
    expandedStore: ExpandedDictionaryStore,
    registry?: ProviderRegistry
  ) {
    this.engine = engine;
    this.expandedStore = expandedStore;
    this.registry = registry ?? new ProviderRegistry();
  }

  private isNegativeCached(term: string): boolean {
    const exp = this.negativeCache.get(term);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.negativeCache.delete(term);
      return false;
    }
    return true;
  }

  private fetchDeduplicated(term: string): Promise<DictionaryLookupResult> {
    const existing = this.inFlight.get(term);
    if (existing) return existing;

    const p = this.registry.lookupSequential(term).finally(() => {
      this.inFlight.delete(term);
    });
    this.inFlight.set(term, p);
    return p;
  }

  private async findExpandedEntry(rawTerm: string): Promise<ExpandedDictionaryEntry | null> {
    const clean = normalizeTerm(rawTerm);
    if (!clean) return null;
    const direct = await this.expandedStore.getByLemma(clean);
    if (direct) return direct;
    if (!clean.includes(' ')) {
      for (const cand of getCandidateLemmas(clean)) {
        const hit = await this.expandedStore.getByLemma(cand);
        if (hit) return hit;
      }
    }
    return null;
  }

  private async getSpellingSuggestions(word: string): Promise<string[]> {
    try {
      const first = normalizeTerm(word)[0];
      if (!first || first < 'a' || first > 'z') return [];
      const shardRaw = await this.engine.dictionary.lookup(word);
      if (shardRaw && shardRaw.length > 0) return [];
      // Grab a sample of expanded words first
      const expanded = await this.expandedStore.getAll();
      const pool = expanded.map((e) => e.lemma).filter((l) => l[0] === first);
      return suggestSpellings(word, pool, 3);
    } catch {
      return [];
    }
  }

  async lookup(
    req: LookupRequest,
    opts: OnlineFallbackOptions
  ): Promise<LookupResponse> {
    await this.engine.init();

    // 1. Try existing bundled offline engine first
    const baseResult = await this.engine.lookup(req);
    if (!baseResult.isUnknown) {
      return {
        ...baseResult,
        isOfflineAvailable: true,
      };
    }

    // 2. Check the persistent expanded offline dictionary overlay (Layer B)
    const cleaned = cleanSelectionText(req.selectedText);
    const term = normalizeTerm(cleaned);
    const expandedHit = await this.findExpandedEntry(term);
    if (expandedHit && expandedHit.meanings.length > 0) {
      const senses = expandedEntryToSenses(expandedHit);
      const primaryMeaning = expandedHit.meanings[0];
      const rankedResult = await this.engine.lookupWithExtraSenses(req, expandedHit.lemma, senses);
      return {
        ...rankedResult,
        isUnknown: false,
        isOfflineAvailable: true,
        addedToOfflineDictionary: false,
        source: rankedResult.source === 'cache' ? 'cache' : 'local',
        sourceProvider: primaryMeaning.source,
        sourceLicense: primaryMeaning.license,
        sourceAttribution: primaryMeaning.attribution,
        phonetic: expandedHit.phonetic,
      };
    }

    // 3. Decide whether online fallback is allowed
    const canGoOnline =
      !opts.strictOfflineMode &&
      opts.enableOnlineFallback &&
      isSafeOnlineLookupTerm(cleaned) &&
      (opts.forceOnlineRetry || !this.isNegativeCached(term));

    if (!canGoOnline) {
      const suggestions = await this.getSpellingSuggestions(cleaned);
      return {
        ...baseResult,
        isOfflineAvailable: false,
        spellingSuggestions: suggestions.length > 0 ? suggestions : undefined,
      };
    }

    // 4. Online fallback with request deduplication (transmits ONLY the lookup term!)
    const onlineRes = await this.fetchDeduplicated(term);
    if (!onlineRes.ok || onlineRes.meanings.length === 0) {
      if (onlineRes.errorKind === 'not_found') {
        this.negativeCache.set(term, Date.now() + NEGATIVE_CACHE_TTL_MS);
      }
      const suggestions = await this.getSpellingSuggestions(cleaned);
      return {
        ...baseResult,
        isOfflineAvailable: false,
        spellingSuggestions: suggestions.length > 0 ? suggestions : undefined,
        contextualMeaning:
          onlineRes.errorKind === 'network' || onlineRes.errorKind === 'timeout'
            ? `This word isn't available offline yet. Check your connection and try again.`
            : `We couldn't find a reliable meaning for "${cleaned}".`,
      };
    }

    // 5. Persist ALL valid permitted meanings locally (never just the current sentence's sense!)
    let persisted = false;
    let effectiveEntry: ExpandedDictionaryEntry = {
      id: `temp_${term}`,
      lemma: onlineRes.lemma || term,
      language: 'en',
      surfaceForms: [term],
      phonetic: onlineRes.phonetic,
      meanings: onlineRes.meanings,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      schemaVersion: 1,
    };

    if (opts.autoExpandDictionary) {
      const up = await this.expandedStore.upsert(
        {
          lemma: onlineRes.lemma || term,
          surfaceForm: term,
          phonetic: onlineRes.phonetic,
          meanings: onlineRes.meanings,
        },
        opts.expandedStorageLimitMB
      );
      if (!up.limitExceeded) {
        persisted = true;
        effectiveEntry = up.entry;
      }
    }

    // 6. Run local contextual RAG + trained WSD ranker across ALL acquired senses
    const senses = expandedEntryToSenses(effectiveEntry);
    const rankedResult = await this.engine.lookupWithExtraSenses(req, effectiveEntry.lemma, senses);

    return {
      ...rankedResult,
      isUnknown: false,
      isOfflineAvailable: persisted,
      addedToOfflineDictionary: persisted,
      source: 'online_expanded',
      sourceProvider: onlineRes.providerId,
      sourceLicense: onlineRes.license,
      sourceAttribution: onlineRes.attribution,
      phonetic: effectiveEntry.phonetic,
    };
  }
}
