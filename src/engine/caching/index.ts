import { LookupRequest, LookupResponse } from '../../types/index';

const DEFAULT_MAX_ENTRIES = 250;

/**
 * Bounded context-aware LRU cache.
 * Keys strictly include normalized selection, occurrence offsets,
 * normalized context sentence, neighbor sentences, dictionary/model versions,
 * and relevant personalization state so ambiguous sentences NEVER collide.
 */
export class ContextAwareCache {
  private map = new Map<string, LookupResponse>();
  private maxEntries: number;

  constructor(maxEntries = DEFAULT_MAX_ENTRIES) {
    this.maxEntries = maxEntries;
  }

  buildKey(req: LookupRequest, dictVersion: string, modelVersion: string): string {
    const sel = req.selectedText.trim().toLowerCase();
    const sent = req.sentence.trim().toLowerCase().replace(/\s+/g, ' ');
    const prev = (req.previousSentence ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const next = (req.nextSentence ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const level = req.readerLevel ?? 'adaptive';
    const unfam = (req.unfamiliarLemmas ?? []).slice().sort().join(',');
    return [
      dictVersion,
      modelVersion,
      level,
      req.selectionStart,
      req.selectionEnd,
      sel,
      sent,
      prev,
      next,
      unfam,
    ].join('|');
  }

  get(key: string): LookupResponse | null {
    const hit = this.map.get(key);
    if (!hit) return null;
    // Refresh LRU order
    this.map.delete(key);
    this.map.set(key, hit);
    return hit;
  }

  set(key: string, value: LookupResponse): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest) this.map.delete(oldest);
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
  }

  size(): number {
    return this.map.size;
  }
}
