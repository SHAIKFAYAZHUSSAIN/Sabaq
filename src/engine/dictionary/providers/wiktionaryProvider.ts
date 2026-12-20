import { ExpandedMeaning } from '../../../types/index';
import { normalizePos, normalizeTerm, stripHtmlToPlainText, validateMeaning } from '../dictionaryNormalizer';
import { DictionaryLookupResult, DictionaryProvider } from './providerInterface';

const LICENSE = 'CC BY-SA 4.0';
const ATTRIBUTION = 'Wiktionary contributors (CC BY-SA 4.0)';

export class WiktionaryProvider implements DictionaryProvider {
  readonly id = 'wiktionary-rest';
  readonly name = 'English Wiktionary';
  readonly priority = 2;
  readonly supportsPhrases = true;
  readonly supportsPersistentStorage = true;
  readonly license = LICENSE;
  readonly attribution = ATTRIBUTION;

  async lookup(expression: string, signal?: AbortSignal): Promise<DictionaryLookupResult> {
    const term = normalizeTerm(expression);
    if (!term) {
      return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'not_found' };
    }

    const pageTitle = term.replace(/\s+/g, '_');
    const url = `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(pageTitle)}`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        signal,
        headers: {
          Accept: 'application/json',
        },
      });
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
      const enBlocks = Array.isArray(data?.en) ? data.en : [];
      if (enBlocks.length === 0) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'not_found' };
      }

      const now = new Date().toISOString();
      const sourcePageUrl = `https://en.wiktionary.org/wiki/${encodeURIComponent(pageTitle)}`;
      const meanings: ExpandedMeaning[] = [];
      let senseCounter = 0;

      for (const block of enBlocks.slice(0, 4)) {
        const pos = normalizePos(block?.partOfSpeech);
        const defs = Array.isArray(block?.definitions) ? block.definitions.slice(0, 6) : [];
        for (const dObj of defs) {
          if (typeof dObj?.definition !== 'string') continue;
          const plainDef = stripHtmlToPlainText(dObj.definition);
          const examples: string[] = [];
          if (Array.isArray(dObj.examples)) {
            for (const ex of dObj.examples.slice(0, 2)) {
              if (typeof ex === 'string') examples.push(stripHtmlToPlainText(ex));
            }
          }
          const validated = validateMeaning({
            senseId: `wikt:${term}:${pos}:${senseCounter++}`,
            partOfSpeech: pos,
            definition: plainDef,
            synonyms: [],
            antonyms: [],
            examples,
            relatedWords: [],
            source: this.id,
            sourceUrl: sourcePageUrl,
            license: LICENSE,
            attribution: ATTRIBUTION,
            retrievedAt: now,
          });
          if (validated) meanings.push(validated);
        }
      }

      if (meanings.length === 0) {
        return { ok: false, providerId: this.id, lemma: term, meanings: [], errorKind: 'invalid_response' };
      }

      return {
        ok: true,
        providerId: this.id,
        lemma: term,
        meanings,
        sourceUrl: sourcePageUrl,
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
