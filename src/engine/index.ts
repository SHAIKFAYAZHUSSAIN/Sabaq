import {
  AlternativeMeaning,
  DictionarySense,
  LookupRequest,
  LookupResponse,
  PosLabel,
  PosTag,
} from '../types/index';
import { ContextAwareCache } from './caching/index';
import { estimateConfidence } from './confidence/index';
import { ResourceLoader, SabaqDictionary } from './dictionary/index';
import { rankSenses } from './disambiguation/index';
import { getCandidateLemmas, matchCapitalization } from './lemmatizer/index';
import { detectCuratedPhrase } from './phrase-detector/index';
import { estimatePosInContext, posTagToLabel } from './pos-tagger/index';
import { LocalRagRetriever } from './rag/index';
import { buildSimplification, simplifyGloss } from './simplification/index';
import { cleanSelectionText, tokenize } from './tokenizer/index';

export class SabaqEngine {
  readonly dictionary: SabaqDictionary;
  readonly rag: LocalRagRetriever;
  readonly cache = new ContextAwareCache(300);
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(loader: ResourceLoader) {
    this.dictionary = new SabaqDictionary(loader);
    this.rag = new LocalRagRetriever(
      (lemma) => this.dictionary.lookup(lemma),
      (word) => this.dictionary.getZipf(word),
      (lemma) => this.dictionary.isShardCached(lemma)
    );
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      await this.dictionary.init();
      this.initialized = true;
    })();
    return this.initPromise;
  }

  isReady(): boolean {
    return this.initialized;
  }

  clearCache(): void {
    this.cache.clear();
    this.rag.clear();
  }

  async lookup(req: LookupRequest): Promise<LookupResponse> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    await this.init();

    const meta = await this.dictionary.getMeta();
    const model = await this.dictionary.getRankerModel();
    const modelVersion = model?.version ?? 'heuristic-baseline-v1';

    const cacheKey = this.cache.buildKey(req, meta.dictionaryVersion, modelVersion);
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
      return { ...cached, source: 'cache', processingTimeMs: Number(elapsed.toFixed(2)) };
    }

    const cleanedSelection = cleanSelectionText(req.selectedText);
    const sentence = req.sentence || cleanedSelection;
    const unfamiliarSet = new Set((req.unfamiliarLemmas ?? []).map((w) => w.toLowerCase()));
    const readerLevel = req.readerLevel ?? 'adaptive';

    // Locate accurate offsets in sentence if caller provided rough or missing ones
    let selStart = req.selectionStart;
    let selEnd = req.selectionEnd;
    if (
      selStart < 0 ||
      selEnd <= selStart ||
      selEnd > sentence.length ||
      !sentence.slice(selStart, selEnd).toLowerCase().includes(cleanedSelection.toLowerCase())
    ) {
      const found = sentence.toLowerCase().indexOf(cleanedSelection.toLowerCase());
      if (found >= 0) {
        selStart = found;
        selEnd = found + cleanedSelection.length;
      } else {
        selStart = 0;
        selEnd = sentence.length;
      }
    }

    // 1. Check curated continuous/separable phrasal verbs & idioms first
    const phrases = await this.dictionary.getPhrases();
    const phraseMatch = detectCuratedPhrase(sentence, selStart, selEnd, phrases.curated);
    if (phraseMatch && !phraseMatch.isLiteral) {
      const p = phraseMatch.phrase;
      const replacement = p.simpleReplacement
        ? matchCapitalization(phraseMatch.matchedText, p.simpleReplacement)
        : null;
      const canReplace =
        replacement !== null &&
        phraseMatch.start >= 0 &&
        phraseMatch.end <= sentence.length &&
        !p.separable; // Only auto-replace contiguous MWEs inline safely
      const simplifiedSentence = canReplace && replacement
        ? sentence.slice(0, phraseMatch.start) + replacement + sentence.slice(phraseMatch.end)
        : null;
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;

      const resp: LookupResponse = {
        selectedText: cleanedSelection,
        lemma: p.base,
        resolvedExpression: phraseMatch.matchedText,
        partOfSpeech: p.isIdiom ? 'idiom' : 'phrase',
        synsetId: `phrase:${p.base.replace(/\s+/g, '_')}`,
        contextualMeaning: p.meaning,
        plainDefinition: p.meaning,
        contextualReplacement: replacement,
        simplifiedSentence,
        canReplaceInline: canReplace,
        replacementReason: p.separable
          ? 'This phrase is split across the sentence; read the meaning above.'
          : undefined,
        alternativeMeanings: p.literalMeaning
          ? [
              {
                synsetId: `literal:${p.base.replace(/\s+/g, '_')}`,
                partOfSpeech: 'phrase',
                meaning: `Literal meaning: ${p.literalMeaning}`,
                synonyms: [],
                score: 0.3,
              },
            ]
          : [],
        synonyms: replacement ? [replacement] : [],
        examples: p.example ? [p.example] : [],
        relatedConcepts: [],
        whyItFits: 'Recognized as a common English expression in this sentence.',
        confidence: Number(phraseMatch.confidence.toFixed(3)),
        confidenceLabel: phraseMatch.confidence >= 0.78 ? 'high' : 'medium',
        isIdiom: p.isIdiom,
        isPhrase: true,
        isUnknown: false,
        source: 'local',
        processingTimeMs: Number(elapsed.toFixed(2)),
        dictionaryVersion: meta.dictionaryVersion,
        modelVersion,
        expressionStart: phraseMatch.start,
        expressionEnd: phraseMatch.end,
      };
      this.cache.set(cacheKey, resp);
      return resp;
    }

    // 2. If user selected a multiword expression directly, try OEWN phrase lookup first
    let resolvedLemma = '';
    let candidates: DictionarySense[] | null = null;
    if (cleanedSelection.includes(' ')) {
      const lowerPhrase = cleanedSelection.toLowerCase();
      candidates = await this.dictionary.lookup(lowerPhrase);
      if (candidates && candidates.length > 0) {
        resolvedLemma = lowerPhrase;
      }
    }

    // 3. Single-word (or fallback) morphological lemmatization + dictionary lookup
    if (!candidates || candidates.length === 0) {
      const singleWord = cleanedSelection.includes(' ')
        ? cleanedSelection.split(/\s+/)[0]
        : cleanedSelection;
      const lemmaCandidates = getCandidateLemmas(singleWord);
      for (const lc of lemmaCandidates) {
        const found = await this.dictionary.lookup(lc);
        if (found && found.length > 0) {
          resolvedLemma = lc;
          candidates = found;
          break;
        }
      }
    }

    // 4. Unknown word graceful fallback
    if (!candidates || candidates.length === 0) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
      const fallback: LookupResponse = {
        selectedText: cleanedSelection,
        lemma: cleanedSelection.toLowerCase(),
        resolvedExpression: cleanedSelection,
        partOfSpeech: 'noun',
        synsetId: null,
        contextualMeaning: phraseMatch?.isLiteral && phraseMatch.phrase.literalMeaning
          ? phraseMatch.phrase.literalMeaning
          : `No offline dictionary entry was found for "${cleanedSelection}". It may be a proper noun, specialized term, or spelling variant.`,
        plainDefinition: 'Not found in the offline dictionary.',
        contextualReplacement: null,
        simplifiedSentence: null,
        canReplaceInline: false,
        replacementReason: 'No offline dictionary entry available.',
        alternativeMeanings: [],
        synonyms: [],
        examples: [],
        relatedConcepts: [],
        confidence: null,
        confidenceLabel: 'low',
        isIdiom: false,
        isPhrase: cleanedSelection.includes(' '),
        isUnknown: true,
        source: 'fallback',
        processingTimeMs: Number(elapsed.toFixed(2)),
        dictionaryVersion: meta.dictionaryVersion,
        modelVersion,
        expressionStart: selStart,
        expressionEnd: selEnd,
      };
      this.cache.set(cacheKey, fallback);
      return fallback;
    }

    // 5. Contextual POS estimation restricted to available dictionary POS tags
    const availablePos = Array.from(new Set(candidates.map((c) => c.p))) as PosTag[];
    const posEst = estimatePosInContext(sentence, selStart, selEnd, availablePos);

    // 6. Local Offline RAG context expansion — skip when word is unambiguous (1 sense)
    const ragExpansion = candidates.length > 1
      ? await this.rag.expandContext(
          sentence,
          resolvedLemma,
          req.previousSentence,
          req.nextSentence
        )
      : { expandedWeights: new Map<string, number>(), bridgeTerms: [], groundedCount: 0 };

    // 7. Rank candidate senses using trained WSD ranker + RAG BM25/cosine grounding
    const ranked = rankSenses(
      candidates,
      {
        targetLemma: resolvedLemma,
        sentence,
        previousSentence: req.previousSentence,
        nextSentence: req.nextSentence,
        selectionStart: selStart,
        selectionEnd: selEnd,
        posBest: posEst.best,
        posProbs: posEst.probs,
        getZipf: (w) => this.dictionary.getZipf(w),
      },
      model,
      ragExpansion.expandedWeights
    );

    const best = ranked[0];
    const sentWords = tokenize(sentence).filter((t) => t.isWord).length;
    const conf = estimateConfidence(ranked, sentWords, false);

    // 7. Contextual explanation & layered simplification
    const simp = buildSimplification({
      selectedText: cleanedSelection,
      lemma: resolvedLemma,
      sentence,
      selectionStart: selStart,
      selectionEnd: selEnd,
      sense: best.sense,
      getZipf: (w) => this.dictionary.getZipf(w),
      unfamiliarLemmas: unfamiliarSet,
      readerLevel,
      confidenceLabel: conf.label,
    });

    // 8. Build alternative meanings (up to 3 distinct senses)
    const alternativeMeanings: AlternativeMeaning[] = ranked
      .slice(1, 4)
      .map((item) => ({
        synsetId: item.sense.id,
        partOfSpeech: posTagToLabel(item.sense.p),
        meaning: simplifyGloss(item.sense.d, resolvedLemma, 120),
        synonyms: (item.sense.s ?? []).slice(0, 4).map((s) => s.replace(/_/g, ' ')),
        example: item.sense.e?.[0],
        score: Number(item.score.toFixed(3)),
      }));

    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;

    const result: LookupResponse = {
      selectedText: cleanedSelection,
      lemma: resolvedLemma,
      resolvedExpression: cleanedSelection,
      partOfSpeech: posTagToLabel(best.sense.p) as PosLabel,
      synsetId: best.sense.id,
      contextualMeaning: simp.contextualMeaning,
      plainDefinition: simp.plainDefinition,
      contextualReplacement: simp.contextualReplacement,
      simplifiedSentence: simp.simplifiedSentence,
      canReplaceInline: simp.canReplaceInline,
      replacementReason: simp.replacementReason,
      alternativeMeanings,
      synonyms: (best.sense.s ?? [])
        .map((s) => s.replace(/_/g, ' '))
        .filter((s) => s.toLowerCase() !== resolvedLemma)
        .slice(0, 6),
      examples: (best.sense.e ?? []).slice(0, 2),
      relatedConcepts: (best.sense.h ?? []).slice(0, 4),
      whyItFits: best.evidenceSummary,
      confidence: conf.confidence,
      confidenceLabel: conf.label,
      isIdiom: false,
      isPhrase: resolvedLemma.includes(' '),
      isUnknown: false,
      source: 'local',
      processingTimeMs: Number(elapsed.toFixed(2)),
      dictionaryVersion: meta.dictionaryVersion,
      modelVersion,
      expressionStart: selStart,
      expressionEnd: selEnd,
    };

    this.cache.set(cacheKey, result);
    return result;
  }

  /**
   * Run Sabaq's full local RAG + trained WSD ranker + simplification pipeline
   * against externally supplied candidate senses (e.g. from the expanded
   * IndexedDB dictionary overlay or newly acquired online dictionary entry).
   */
  async lookupWithExtraSenses(
    req: LookupRequest,
    resolvedLemma: string,
    extraSenses: DictionarySense[]
  ): Promise<LookupResponse> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    await this.init();

    const meta = await this.dictionary.getMeta();
    const model = await this.dictionary.getRankerModel();
    const modelVersion = model?.version ?? 'heuristic-baseline-v1';
    const cleanedSelection = cleanSelectionText(req.selectedText);
    const sentence = req.sentence || cleanedSelection;
    const unfamiliarSet = new Set((req.unfamiliarLemmas ?? []).map((w) => w.toLowerCase()));
    const readerLevel = req.readerLevel ?? 'adaptive';

    let selStart = req.selectionStart;
    let selEnd = req.selectionEnd;
    if (selStart < 0 || selEnd <= selStart || selEnd > sentence.length) {
      const found = sentence.toLowerCase().indexOf(cleanedSelection.toLowerCase());
      selStart = found >= 0 ? found : 0;
      selEnd = found >= 0 ? found + cleanedSelection.length : sentence.length;
    }

    const availablePos = Array.from(new Set(extraSenses.map((c) => c.p))) as PosTag[];
    const posEst = estimatePosInContext(sentence, selStart, selEnd, availablePos);

    const ragExpansion = extraSenses.length > 1
      ? await this.rag.expandContext(sentence, resolvedLemma, req.previousSentence, req.nextSentence)
      : { expandedWeights: new Map<string, number>(), bridgeTerms: [], groundedCount: 0 };

    const ranked = rankSenses(
      extraSenses,
      {
        targetLemma: resolvedLemma,
        sentence,
        previousSentence: req.previousSentence,
        nextSentence: req.nextSentence,
        selectionStart: selStart,
        selectionEnd: selEnd,
        posBest: posEst.best,
        posProbs: posEst.probs,
        getZipf: (w) => this.dictionary.getZipf(w),
      },
      model,
      ragExpansion.expandedWeights
    );

    const best = ranked[0];
    const sentWords = tokenize(sentence).filter((t) => t.isWord).length;
    const conf = estimateConfidence(ranked, sentWords, false);
    const simp = buildSimplification({
      selectedText: cleanedSelection,
      lemma: resolvedLemma,
      sentence,
      selectionStart: selStart,
      selectionEnd: selEnd,
      sense: best.sense,
      getZipf: (w) => this.dictionary.getZipf(w),
      unfamiliarLemmas: unfamiliarSet,
      readerLevel,
      confidenceLabel: conf.label,
    });

    const alternativeMeanings: AlternativeMeaning[] = ranked.slice(1, 4).map((item) => ({
      synsetId: item.sense.id,
      partOfSpeech: posTagToLabel(item.sense.p),
      meaning: simplifyGloss(item.sense.d, resolvedLemma, 120),
      synonyms: (item.sense.s ?? []).slice(0, 4).map((s) => s.replace(/_/g, ' ')),
      example: item.sense.e?.[0],
      score: Number(item.score.toFixed(3)),
    }));

    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
    return {
      selectedText: cleanedSelection,
      lemma: resolvedLemma,
      resolvedExpression: cleanedSelection,
      partOfSpeech: posTagToLabel(best.sense.p) as PosLabel,
      synsetId: best.sense.id,
      contextualMeaning: simp.contextualMeaning,
      plainDefinition: simp.plainDefinition,
      contextualReplacement: simp.contextualReplacement,
      simplifiedSentence: simp.simplifiedSentence,
      canReplaceInline: simp.canReplaceInline,
      replacementReason: simp.replacementReason,
      alternativeMeanings,
      synonyms: (best.sense.s ?? []).map((s) => s.replace(/_/g, ' ')).slice(0, 6),
      examples: (best.sense.e ?? []).slice(0, 2),
      relatedConcepts: (best.sense.h ?? []).slice(0, 4),
      whyItFits: best.evidenceSummary,
      confidence: conf.confidence,
      confidenceLabel: conf.label,
      isIdiom: false,
      isPhrase: resolvedLemma.includes(' '),
      isUnknown: false,
      source: 'local',
      processingTimeMs: Number(elapsed.toFixed(2)),
      dictionaryVersion: meta.dictionaryVersion,
      modelVersion,
      expressionStart: selStart,
      expressionEnd: selEnd,
    };
  }
}
