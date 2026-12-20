import {
  DictionarySense,
  ExpandedDictionaryEntry,
  ExpandedDictionaryStats,
  ExpandedMeaning,
} from '../../types/index';
import { mergeMeanings, normalizeTerm } from './dictionaryNormalizer';

const DB_NAME = 'sabaq_expanded_dictionary_db';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const SCHEMA_VERSION = 1;

export interface ExpandedDictionaryStore {
  getByLemma(lemma: string): Promise<ExpandedDictionaryEntry | null>;
  getAll(): Promise<ExpandedDictionaryEntry[]>;
  upsert(entry: {
    lemma: string;
    surfaceForm?: string;
    phonetic?: string;
    meanings: ExpandedMeaning[];
  }, storageLimitMB?: number): Promise<{ entry: ExpandedDictionaryEntry; addedMeanings: number; limitExceeded: boolean }>;
  remove(lemma: string): Promise<void>;
  clear(): Promise<void>;
  getStats(): Promise<ExpandedDictionaryStats>;
  exportJson(): Promise<string>;
  importJson(raw: string): Promise<{ valid: boolean; importedEntries: number; error?: string }>;
}

/** Convert an ExpandedDictionaryEntry into DictionarySense[] for Sabaq's WSD ranker. */
export function expandedEntryToSenses(entry: ExpandedDictionaryEntry): DictionarySense[] {
  return entry.meanings.map((m, idx) => ({
    id: m.senseId || `exp:${entry.lemma}:${m.partOfSpeech}:${idx}`,
    p: m.partOfSpeech,
    r: idx,
    d: m.definition,
    e: m.examples.length > 0 ? m.examples : undefined,
    s: m.synonyms.length > 0 ? m.synonyms : undefined,
    h: m.relatedWords.length > 0 ? m.relatedWords : undefined,
  }));
}

function estimateSizeBytes(entries: ExpandedDictionaryEntry[]): number {
  return entries.reduce((sum, e) => sum + JSON.stringify(e).length * 2, 0);
}

/** Shared merge helper used by both IndexedDB and in-memory implementations. */
function buildMergedEntry(
  existing: ExpandedDictionaryEntry | null,
  input: { lemma: string; surfaceForm?: string; phonetic?: string; meanings: ExpandedMeaning[] }
): { next: ExpandedDictionaryEntry; addedMeanings: number } {
  const now = new Date().toISOString();
  const lemma = normalizeTerm(input.lemma);
  const surface = input.surfaceForm ? input.surfaceForm.trim().toLowerCase() : lemma;

  if (!existing) {
    const { merged, addedCount } = mergeMeanings([], input.meanings);
    return {
      next: {
        id: `exp_entry_${lemma.replace(/\s+/g, '_')}`,
        lemma,
        language: 'en',
        surfaceForms: Array.from(new Set([lemma, surface])),
        phonetic: input.phonetic,
        meanings: merged,
        createdAt: now,
        updatedAt: now,
        schemaVersion: SCHEMA_VERSION,
      },
      addedMeanings: addedCount,
    };
  }

  const { merged, addedCount } = mergeMeanings(existing.meanings, input.meanings);
  const surfaceForms = Array.from(new Set([...existing.surfaceForms, surface, lemma]));
  return {
    next: {
      ...existing,
      surfaceForms,
      phonetic: existing.phonetic ?? input.phonetic,
      meanings: merged,
      updatedAt: now,
    },
    addedMeanings: addedCount,
  };
}

function computeStats(entries: ExpandedDictionaryEntry[]): ExpandedDictionaryStats {
  let expandedMeanings = 0;
  let lastExpansionAt: string | null = null;
  const providerCounts: Record<string, number> = {};

  for (const e of entries) {
    expandedMeanings += e.meanings.length;
    if (!lastExpansionAt || e.updatedAt > lastExpansionAt) {
      lastExpansionAt = e.updatedAt;
    }
    const sources = new Set(e.meanings.map((m) => m.source));
    for (const s of sources) {
      providerCounts[s] = (providerCounts[s] ?? 0) + 1;
    }
  }

  return {
    expandedWords: entries.length,
    expandedMeanings,
    estimatedStorageBytes: estimateSizeBytes(entries),
    lastExpansionAt,
    providerCounts,
  };
}

function validateImportPayload(raw: string): { valid: boolean; entries: ExpandedDictionaryEntry[]; error?: string } {
  if (raw.length > 10 * 1024 * 1024) {
    return { valid: false, entries: [], error: 'Import file exceeds 10 MB limit.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { valid: false, entries: [], error: 'Invalid JSON syntax.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, entries: [], error: 'Expected a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'sabaq-expanded-dictionary-v1' || !Array.isArray(obj.entries)) {
    return { valid: false, entries: [], error: 'Unrecognized expanded dictionary format.' };
  }
  const validEntries: ExpandedDictionaryEntry[] = [];
  for (const item of obj.entries) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;
    if (typeof it.lemma !== 'string' || !Array.isArray(it.meanings) || it.meanings.length === 0) continue;
    validEntries.push(item as ExpandedDictionaryEntry);
  }
  return { valid: true, entries: validEntries };
}

/**
 * Persistent IndexedDB implementation for Chrome extension runtime.
 * Isolated in its own database (`sabaq_expanded_dictionary_db`) so clearing
 * cache or expanded dictionary never touches saved vocabulary or settings.
 */
export class IndexedDbExpandedDictionary implements ExpandedDictionaryStore {
  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          const store = db.createObjectStore(STORE_ENTRIES, { keyPath: 'lemma' });
          store.createIndex('updatedAt', 'updatedAt');
          store.createIndex('surfaceForms', 'surfaceForms', { multiEntry: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.openDB();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, mode);
      const req = fn(tx.objectStore(STORE_ENTRIES));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async getByLemma(lemma: string): Promise<ExpandedDictionaryEntry | null> {
    const norm = normalizeTerm(lemma);
    if (!norm) return null;
    try {
      const direct = await this.tx<ExpandedDictionaryEntry | undefined>('readonly', (s) => s.get(norm));
      if (direct) return direct;
      const db = await this.openDB();
      return await new Promise<ExpandedDictionaryEntry | null>((resolve) => {
        const t = db.transaction(STORE_ENTRIES, 'readonly');
        const idx = t.objectStore(STORE_ENTRIES).index('surfaceForms');
        const req = idx.get(norm);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async getAll(): Promise<ExpandedDictionaryEntry[]> {
    try {
      const all = await this.tx<ExpandedDictionaryEntry[]>('readonly', (s) => s.getAll());
      return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return [];
    }
  }

  async upsert(
    input: { lemma: string; surfaceForm?: string; phonetic?: string; meanings: ExpandedMeaning[] },
    storageLimitMB = 50
  ): Promise<{ entry: ExpandedDictionaryEntry; addedMeanings: number; limitExceeded: boolean }> {
    const existing = await this.getByLemma(input.lemma);
    const { next, addedMeanings } = buildMergedEntry(existing, input);
    const all = await this.getAll();
    const limitBytes = Math.max(1, storageLimitMB) * 1024 * 1024;
    if (!existing && estimateSizeBytes(all) + JSON.stringify(next).length * 2 > limitBytes) {
      return { entry: next, addedMeanings: 0, limitExceeded: true };
    }
    if (next.meanings.length === 0) {
      return { entry: next, addedMeanings: 0, limitExceeded: false };
    }
    await this.tx('readwrite', (s) => s.put(next));
    return { entry: next, addedMeanings, limitExceeded: false };
  }

  async remove(lemma: string): Promise<void> {
    await this.tx('readwrite', (s) => s.delete(normalizeTerm(lemma)));
  }

  async clear(): Promise<void> {
    await this.tx('readwrite', (s) => s.clear());
  }

  async getStats(): Promise<ExpandedDictionaryStats> {
    return computeStats(await this.getAll());
  }

  async exportJson(): Promise<string> {
    const entries = await this.getAll();
    return JSON.stringify(
      {
        format: 'sabaq-expanded-dictionary-v1',
        exportedAt: new Date().toISOString(),
        count: entries.length,
        entries,
      },
      null,
      2
    );
  }

  async importJson(raw: string): Promise<{ valid: boolean; importedEntries: number; error?: string }> {
    const parsed = validateImportPayload(raw);
    if (!parsed.valid) return { valid: false, importedEntries: 0, error: parsed.error };
    let count = 0;
    for (const e of parsed.entries) {
      await this.upsert({
        lemma: e.lemma,
        phonetic: e.phonetic,
        meanings: e.meanings,
      });
      count++;
    }
    return { valid: true, importedEntries: count };
  }
}

/** In-memory store for Node/Vitest unit & integration testing. */
export class InMemoryExpandedDictionary implements ExpandedDictionaryStore {
  private entries = new Map<string, ExpandedDictionaryEntry>();

  async getByLemma(lemma: string): Promise<ExpandedDictionaryEntry | null> {
    const norm = normalizeTerm(lemma);
    const direct = this.entries.get(norm);
    if (direct) return direct;
    for (const e of this.entries.values()) {
      if (e.surfaceForms.includes(norm)) return e;
    }
    return null;
  }

  async getAll(): Promise<ExpandedDictionaryEntry[]> {
    return Array.from(this.entries.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsert(
    input: { lemma: string; surfaceForm?: string; phonetic?: string; meanings: ExpandedMeaning[] },
    storageLimitMB = 50
  ): Promise<{ entry: ExpandedDictionaryEntry; addedMeanings: number; limitExceeded: boolean }> {
    const existing = await this.getByLemma(input.lemma);
    const { next, addedMeanings } = buildMergedEntry(existing, input);
    const limitBytes = Math.max(1, storageLimitMB) * 1024 * 1024;
    if (!existing && estimateSizeBytes(Array.from(this.entries.values())) > limitBytes) {
      return { entry: next, addedMeanings: 0, limitExceeded: true };
    }
    if (next.meanings.length > 0) {
      this.entries.set(next.lemma, next);
    }
    return { entry: next, addedMeanings, limitExceeded: false };
  }

  async remove(lemma: string): Promise<void> {
    this.entries.delete(normalizeTerm(lemma));
  }

  async clear(): Promise<void> {
    this.entries.clear();
  }

  async getStats(): Promise<ExpandedDictionaryStats> {
    return computeStats(await this.getAll());
  }

  async exportJson(): Promise<string> {
    const entries = await this.getAll();
    return JSON.stringify({ format: 'sabaq-expanded-dictionary-v1', count: entries.length, entries }, null, 2);
  }

  async importJson(raw: string): Promise<{ valid: boolean; importedEntries: number; error?: string }> {
    const parsed = validateImportPayload(raw);
    if (!parsed.valid) return { valid: false, importedEntries: 0, error: parsed.error };
    for (const e of parsed.entries) {
      await this.upsert({ lemma: e.lemma, phonetic: e.phonetic, meanings: e.meanings });
    }
    return { valid: true, importedEntries: parsed.entries.length };
  }
}
