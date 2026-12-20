import { CuratedPhrase, DictionaryMeta, DictionarySense, RankerModel } from '../../types/index';

export type ResourceLoader = (relativePath: string) => Promise<string>;

export interface PhrasesResource {
  curated: CuratedPhrase[];
  oewnCount: number;
  license: string;
}

const MAX_CACHED_SHARDS = 27;

export function shardNameFor(lemma: string): string {
  if (!lemma) return 'other';
  const ch = lemma[0].toLowerCase();
  return ch >= 'a' && ch <= 'z' ? ch : 'other';
}

export class SabaqDictionary {
  private loader: ResourceLoader;
  private shardCache = new Map<string, Record<string, DictionarySense[]>>();
  private loadingShards = new Map<string, Promise<Record<string, DictionarySense[]>>>();
  private zipfFreq: Record<string, number> | null = null;
  private phrases: PhrasesResource | null = null;
  private meta: DictionaryMeta | null = null;
  private ranker: RankerModel | null = null;

  constructor(loader: ResourceLoader) {
    this.loader = loader;
  }

  async init(): Promise<void> {
    await Promise.all([
      this.getMeta(),
      this.getFrequencies(),
      this.getPhrases(),
      this.getRankerModel(),
    ]);
  }

  async getMeta(): Promise<DictionaryMeta> {
    if (this.meta) return this.meta;
    try {
      const raw = await this.loader('resources/dictionary/meta.json');
      this.meta = JSON.parse(raw) as DictionaryMeta;
    } catch {
      this.meta = {
        dictionaryVersion: 'unknown',
        source: 'Open English WordNet',
        sourceUrl: 'https://github.com/globalwordnet/english-wordnet',
        license: 'CC BY 4.0 + Princeton WordNet License',
        uniqueLemmas: 0,
        totalSenses: 0,
        totalSynsets: 0,
        shards: 0,
        curatedPhrasesAndIdioms: 0,
        oewnMultiwordExpressions: 0,
        frequencyWords: 0,
        uncompressedSizeMB: 0,
        gzippedSizeMB: 0,
      };
    }
    return this.meta;
  }

  async getFrequencies(): Promise<Record<string, number>> {
    if (this.zipfFreq) return this.zipfFreq;
    try {
      const raw = await this.loader('resources/frequency/en_zipf.json');
      this.zipfFreq = JSON.parse(raw) as Record<string, number>;
    } catch {
      this.zipfFreq = {};
    }
    return this.zipfFreq;
  }

  getZipf(word: string): number {
    if (!this.zipfFreq) return 2.5;
    const score = this.zipfFreq[word.toLowerCase()];
    return typeof score === 'number' ? score : 2.0;
  }

  async getPhrases(): Promise<PhrasesResource> {
    if (this.phrases) return this.phrases;
    try {
      const raw = await this.loader('resources/phrases/idioms.json');
      this.phrases = JSON.parse(raw) as PhrasesResource;
    } catch {
      this.phrases = { curated: [], oewnCount: 0, license: '' };
    }
    return this.phrases;
  }

  async getRankerModel(): Promise<RankerModel | null> {
    if (this.ranker) return this.ranker;
    try {
      const raw = await this.loader('resources/models/wsd_ranker.json');
      this.ranker = JSON.parse(raw) as RankerModel;
    } catch {
      this.ranker = null;
    }
    return this.ranker;
  }

  private async loadShard(shard: string): Promise<Record<string, DictionarySense[]>> {
    const cached = this.shardCache.get(shard);
    if (cached) {
      // Refresh LRU position
      this.shardCache.delete(shard);
      this.shardCache.set(shard, cached);
      return cached;
    }
    const inflight = this.loadingShards.get(shard);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const raw = await this.loader(`resources/dictionary/${shard}.json`);
        const data = JSON.parse(raw) as Record<string, DictionarySense[]>;
        if (this.shardCache.size >= MAX_CACHED_SHARDS) {
          const oldest = this.shardCache.keys().next().value;
          if (oldest) this.shardCache.delete(oldest);
        }
        this.shardCache.set(shard, data);
        return data;
      } catch {
        return {};
      } finally {
        this.loadingShards.delete(shard);
      }
    })();

    this.loadingShards.set(shard, promise);
    return promise;
  }

  isShardCached(lemma: string): boolean {
    return this.shardCache.has(shardNameFor(lemma.toLowerCase().trim()));
  }

  async lookup(lemma: string): Promise<DictionarySense[] | null> {
    const norm = lemma.toLowerCase().trim();
    if (!norm) return null;
    const shard = await this.loadShard(shardNameFor(norm));
    return shard[norm] ?? null;
  }

  clearShardCache(): void {
    this.shardCache.clear();
  }
}
