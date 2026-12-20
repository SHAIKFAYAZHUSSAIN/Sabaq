export type PosTag = 'n' | 'v' | 'a' | 'r';

export type PosLabel = 'noun' | 'verb' | 'adjective' | 'adverb' | 'phrase' | 'idiom';

export type ConfidenceLabel = 'high' | 'medium' | 'low';

export type ReaderLevel = 'simple' | 'intermediate' | 'advanced' | 'adaptive';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface DictionarySense {
  /** OEWN synset ID e.g. "09236472-n" */
  id: string;
  /** Part of speech: n, v, a, r */
  p: PosTag;
  /** Ordered sense rank within POS (0 = most frequent in WordNet) */
  r: number;
  /** Gloss / definition */
  d: string;
  /** Example sentences */
  e?: string[];
  /** Synonyms */
  s?: string[];
  /** Hypernym clue words */
  h?: string[];
}

export interface CuratedPhrase {
  expression: string;
  base: string;
  pos: PosTag;
  separable: boolean;
  isIdiom: boolean;
  isPhrase: boolean;
  meaning: string;
  simpleReplacement: string;
  figurativeCues: string[];
  literalCues: string[];
  literalMeaning?: string;
  example: string;
}

export interface LookupRequest {
  selectedText: string;
  sentence: string;
  previousSentence?: string;
  nextSentence?: string;
  selectionStart: number;
  selectionEnd: number;
  readerLevel?: ReaderLevel;
  /** Optional list of lemmas user finds difficult / recently looked up */
  unfamiliarLemmas?: string[];
  /** Optional list of lemmas user marked understood */
  familiarLemmas?: string[];
}

export interface AlternativeMeaning {
  synsetId: string;
  partOfSpeech: PosLabel;
  meaning: string;
  synonyms: string[];
  example?: string;
  /** Internal ranking score (not shown raw in primary UI) */
  score: number;
}

export interface LookupResponse {
  selectedText: string;
  lemma: string;
  resolvedExpression: string;
  partOfSpeech: PosLabel;
  synsetId: string | null;
  contextualMeaning: string;
  plainDefinition: string;
  contextualReplacement: string | null;
  simplifiedSentence: string | null;
  canReplaceInline: boolean;
  replacementReason?: string;
  alternativeMeanings: AlternativeMeaning[];
  synonyms: string[];
  examples: string[];
  relatedConcepts: string[];
  whyItFits?: string;
  /** Internal score margin or calibrated score; UI shows confidenceLabel only */
  confidence: number | null;
  confidenceLabel: ConfidenceLabel;
  isIdiom: boolean;
  isPhrase: boolean;
  isUnknown: boolean;
  source: 'local' | 'cache' | 'fallback' | 'online_expanded';
  /** Whether the word was found in bundled or expanded offline dictionary */
  isOfflineAvailable?: boolean;
  /** True only after a successful persistent write to the expanded dictionary */
  addedToOfflineDictionary?: boolean;
  /** Attribution metadata when a sense originated from an online provider */
  sourceProvider?: string;
  sourceLicense?: string;
  sourceAttribution?: string;
  phonetic?: string;
  spellingSuggestions?: string[];
  processingTimeMs: number;
  dictionaryVersion: string;
  modelVersion: string;
  /** Original span offsets in sentence for resolvedExpression */
  expressionStart: number;
  expressionEnd: number;
}

export interface ExpandedMeaning {
  senseId: string;
  partOfSpeech: PosTag;
  definition: string;
  simplifiedDefinition?: string;
  synonyms: string[];
  antonyms: string[];
  examples: string[];
  relatedWords: string[];
  source: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  retrievedAt: string;
}

export interface ExpandedDictionaryEntry {
  id: string;
  lemma: string;
  language: 'en';
  surfaceForms: string[];
  phonetic?: string;
  meanings: ExpandedMeaning[];
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface ExpandedDictionaryStats {
  expandedWords: number;
  expandedMeanings: number;
  estimatedStorageBytes: number;
  lastExpansionAt: string | null;
  providerCounts: Record<string, number>;
}

export interface RankerModel {
  version: string;
  featureNames: string[];
  weights: number[];
  bias: number;
  means: number[];
  stds: number[];
  temperature?: number;
  trainedOn: string;
  metrics?: Record<string, number>;
}

export interface VocabularyItem {
  id: string;
  expression: string;
  lemma: string;
  synsetId: string | null;
  partOfSpeech: PosLabel;
  contextualMeaning: string;
  originalSentence?: string;
  simplifiedSentence?: string;
  note?: string;
  savedAt: number;
  lastReviewedAt?: number;
  reviewCount: number;
  easeFactor: number;
  intervalDays: number;
  nextReviewAt: number;
  familiarity: 'new' | 'learning' | 'familiar' | 'difficult';
  isFavorite: boolean;
  isPhrase: boolean;
  isIdiom: boolean;
}

export interface FamiliarityRecord {
  lemma: string;
  lookupCount: number;
  lastLookupAt: number;
  simplifiedRequestCount: number;
  understood: boolean;
  lastSynsetId?: string;
  familiarityScore: number; // 0 (unfamiliar) to 1 (familiar)
}

export interface UserSettings {
  enabled: boolean;
  theme: ThemeMode;
  iconSize: 'small' | 'medium' | 'large';
  explanationLength: 'short' | 'detailed';
  readerLevel: ReaderLevel;
  enableKeyboardShortcut: boolean;
  enablePersonalization: boolean;
  enableLookupHistory: boolean;
  enableOriginalSentenceStorage: boolean;
  enableLearningMode: boolean;
  enableHighContrast: boolean;
  enableReducedMotion: boolean;
  fontSize: 'small' | 'medium' | 'large';
  preferredVoiceLang: 'en-US' | 'en-GB' | 'any';
  excludedHosts: string[];
  onboardingCompleted: boolean;
  learningRemindersEnabled: boolean;
  enableOnlineFallback: boolean;
  autoExpandDictionary: boolean;
  strictOfflineMode: boolean;
  expandedStorageLimitMB: number;
  onlineConsentAnswered: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  enabled: true,
  theme: 'system',
  iconSize: 'medium',
  explanationLength: 'short',
  readerLevel: 'adaptive',
  enableKeyboardShortcut: true,
  enablePersonalization: true,
  enableLookupHistory: true,
  enableOriginalSentenceStorage: true,
  enableLearningMode: false,
  enableHighContrast: false,
  enableReducedMotion: false,
  fontSize: 'medium',
  preferredVoiceLang: 'any',
  excludedHosts: [],
  onboardingCompleted: false,
  learningRemindersEnabled: false,
  enableOnlineFallback: false,
  autoExpandDictionary: true,
  strictOfflineMode: false,
  expandedStorageLimitMB: 50,
  onlineConsentAnswered: false,
};

export interface DictionaryMeta {
  dictionaryVersion: string;
  source: string;
  sourceUrl: string;
  license: string;
  uniqueLemmas: number;
  totalSenses: number;
  totalSynsets: number;
  shards: number;
  curatedPhrasesAndIdioms: number;
  oewnMultiwordExpressions: number;
  frequencyWords: number;
  uncompressedSizeMB: number;
  gzippedSizeMB: number;
}
