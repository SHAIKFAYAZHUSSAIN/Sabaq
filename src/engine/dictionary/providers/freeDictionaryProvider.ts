import { ExpandedMeaning } from '../../../types/index';
import { normalizePos, normalizeTerm, validateMeaning } from '../dictionaryNormalizer';
import { DictionaryLookupResult, DictionaryProvider } from './providerInterface';

const LICENSE = 'CC BY-SA 3.0';
const ATTRIBUTION = 'Free Dictionary API (derived from Wiktionary, CC BY-SA 3.0)';

export class FreeDictionaryProvider implements DictionaryProvider {
  readonly id = 'free-dictionary-api';
  readonly name = 'Free Dictionary API';
  readonly priority = 1;
  readonly supportsPhrases = false;
  readonly supportsPersistentStorage = true;
  readonly license = LICENSE;
  readonly attribution = ATTRIBUTION;

  async lookup(expression: string, signal?: AbortSignal): Promise<DictionaryLookupResult> {
    const term = normalizeTerm(expression);
    if (!term || term.includes(' ')) {
      return {
        ok: false,
        providerId: this.id,
        lemma: term,
        meanings: [],
        errorKind: 'not_found',
        errorMessage: 'Free Dictionary API supports single words only.',
      };
    }

    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`;
    try {
      const resp = await fetch(url, { method: 'GET', signal });
      if (resp.status === 404) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'not_found' };
      }
      if (resp.status === 429) {
        const ra = Number(resp.headers.get('Retry-After') ?? '60');
        return {
          ok: false,
          providerId: this.id,
          lemma: term,
          meanings: [],
          errorKind: 'rate_limited',
          retryAfterMs: Number.isFinite(ra) ? ra * 1000 : 60000,
        };
      }
      if (!resp.ok) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'server' };
      }

      const data = await resp.json();
      if (!Array.isArray(data) || data.length === 0) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'invalid_response' };
      }

      const now = new Date().toISOString();
      const meanings: ExpandedMeaning[] = [];
      let phonetic: string | undefined;
      let senseCounter = 0;

      for (const entry of data.slice(0, 3)) {
        if (!phonetic && typeof entry?.phonetic === 'string' && entry.phonetic.trim()) {
          phonetic = entry.phonetic.trim();
        }
        const entryLicense = typeof entry?.license?.name === 'string' ? entry.license.name : LICENSE;
        const sourceUrl = Array.isArray(entry?.sourceUrls) && typeof entry.sourceUrls[0] === 'string'
          ? entry.sourceUrls[0]
          : url;

        for (const mBlock of Array.isArray(entry?.meanings) ? entry.meanings : []) {
          const pos = normalizePos(mBlock?.partOfSpeech);
          const blockSyns = Array.isArray(mBlock?.synonyms) ? mBlock.synonyms : [];
          const blockAnts = Array.isArray(mBlock?.antonyms) ? mBlock.antonyms : [];
          const defs = Array.isArray(mBlock?.definitions) ? mBlock.definitions.slice(0, 6) : [];

          for (const dObj of defs) {
            if (typeof dObj?.definition !== 'string') continue;
            const validated = validateMeaning({
              senseId: `fd:${term}:${pos}:${senseCounter++}`,
              partOfSpeech: pos,
              definition: dObj.definition,
              synonyms: [...(Array.isArray(dObj.synonyms) ? dObj.synonyms : []), ...blockSyns],
              antonyms: [...(Array.isArray(dObj.antonyms) ? dObj.antonyms : []), ...blockAnts],
              examples: typeof dObj.example === 'string' ? [dObj.example] : [],
              relatedWords: [],
              source: this.id,
              sourceUrl,
              license: entryLicense,
              attribution: ATTRIBUTION,
              retrievedAt: now,
            });
            if (validated) meanings.push(validated);
          }
        }
      }

      if (meanings.length === 0) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'invalid_response' };
      }

      return {
        ok: true,
        providerId: this.id,
        lemma: term,
        phonetic,
        meanings,
        sourceUrl: url,
        license: LICENSE,
        attribution: ATTRIBUTION,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'aborted' };
      }
      return {
        ok: false,
        providerId: this.id,
        lemma: term,
        meanings: [],
        errorKind: 'network',
        errorMessage: err instanceof Error ? err.message : 'Network error',
      };
    }
  }
}
