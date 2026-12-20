import {
  DEFAULT_SETTINGS,
  FamiliarityRecord,
  UserSettings,
  VocabularyItem,
} from '../types/index';

const DB_NAME = 'sabaq_local_db';
const DB_VERSION = 1;
const STORE_VOCAB = 'vocabulary';
const STORE_FAMILIARITY = 'familiarity';
const STORE_HISTORY = 'history';

const SETTINGS_KEY = 'sabaq_settings';
const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const MAX_IMPORT_ITEMS = 5000;

export interface HistoryEntry {
  id: string;
  expression: string;
  lemma: string;
  contextualMeaning: string;
  originalSentence?: string;
  lookedUpAt: number;
  partOfSpeech: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VOCAB)) {
        const store = db.createObjectStore(STORE_VOCAB, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt');
        store.createIndex('lemma', 'lemma');
      }
      if (!db.objectStoreNames.contains(STORE_FAMILIARITY)) {
        db.createObjectStore(STORE_FAMILIARITY, { keyPath: 'lemma' });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const store = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        store.createIndex('lookedUpAt', 'lookedUpAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

// ---------- Settings (chrome.storage.local) ----------

export async function getSettings(): Promise<UserSettings> {
  try {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] ?? {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
  const current = await getSettings();
  const next: UserSettings = { ...current, ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

// ---------- Vocabulary Library ----------

export async function getAllVocabulary(): Promise<VocabularyItem[]> {
  try {
    const items = await txPromise<VocabularyItem[]>(STORE_VOCAB, 'readonly', (s) => s.getAll());
    return items.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function saveVocabularyItem(item: VocabularyItem): Promise<void> {
  await txPromise(STORE_VOCAB, 'readwrite', (s) => s.put(item));
}

export async function deleteVocabularyItem(id: string): Promise<void> {
  await txPromise(STORE_VOCAB, 'readwrite', (s) => s.delete(id));
}

export async function clearVocabulary(): Promise<void> {
  await txPromise(STORE_VOCAB, 'readwrite', (s) => s.clear());
}

// ---------- Familiarity Profile ----------

export async function getAllFamiliarity(): Promise<FamiliarityRecord[]> {
  try {
    return await txPromise<FamiliarityRecord[]>(STORE_FAMILIARITY, 'readonly', (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function getFamiliarity(lemma: string): Promise<FamiliarityRecord | undefined> {
  try {
    return await txPromise<FamiliarityRecord | undefined>(
      STORE_FAMILIARITY,
      'readonly',
      (s) => s.get(lemma.toLowerCase())
    );
  } catch {
    return undefined;
  }
}

export async function putFamiliarity(record: FamiliarityRecord): Promise<void> {
  await txPromise(STORE_FAMILIARITY, 'readwrite', (s) => s.put(record));
}

export async function clearFamiliarity(): Promise<void> {
  await txPromise(STORE_FAMILIARITY, 'readwrite', (s) => s.clear());
}

// ---------- Lookup History ----------

export async function getLookupHistory(limit = 100): Promise<HistoryEntry[]> {
  try {
    const items = await txPromise<HistoryEntry[]>(STORE_HISTORY, 'readonly', (s) => s.getAll());
    return items.sort((a, b) => b.lookedUpAt - a.lookedUpAt).slice(0, limit);
  } catch {
    return [];
  }
}

export async function addHistoryEntry(entry: HistoryEntry): Promise<void> {
  await txPromise(STORE_HISTORY, 'readwrite', (s) => s.put(entry));
  // Keep history bounded to 500 entries
  const all = await getLookupHistory(600);
  if (all.length > 500) {
    const toDelete = all.slice(500);
    for (const old of toDelete) {
      await txPromise(STORE_HISTORY, 'readwrite', (s) => s.delete(old.id));
    }
  }
}

export async function clearLookupHistory(): Promise<void> {
  await txPromise(STORE_HISTORY, 'readwrite', (s) => s.clear());
}

// ---------- Delete All Local Data ----------

export async function deleteAllLocalData(): Promise<void> {
  await Promise.all([clearVocabulary(), clearFamiliarity(), clearLookupHistory()]);
  await chrome.storage.local.clear();
}

// ---------- Export / Import (Formula-Injection Safe CSV & Validated JSON) ----------

function escapeCsvCell(value: string): string {
  let clean = value.replace(/\r?\n/g, ' ');
  // Prevent CSV formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(clean)) {
    clean = "'" + clean;
  }
  return `"${clean.replace(/"/g, '""')}"`;
}

export function exportVocabularyAsCsv(items: VocabularyItem[]): string {
  const header = [
    'Expression',
    'Part of Speech',
    'Meaning',
    'Original Sentence',
    'Simplified Sentence',
    'Familiarity',
    'Note',
    'Saved At',
  ].join(',');
  const rows = items.map((item) =>
    [
      escapeCsvCell(item.expression),
      escapeCsvCell(item.partOfSpeech),
      escapeCsvCell(item.contextualMeaning),
      escapeCsvCell(item.originalSentence ?? ''),
      escapeCsvCell(item.simplifiedSentence ?? ''),
      escapeCsvCell(item.familiarity),
      escapeCsvCell(item.note ?? ''),
      escapeCsvCell(new Date(item.savedAt).toISOString()),
    ].join(',')
  );
  return [header, ...rows].join('\r\n');
}

export function exportVocabularyAsJson(items: VocabularyItem[]): string {
  return JSON.stringify(
    {
      format: 'sabaq-vocabulary-v1',
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2
  );
}

export function validateImportedJson(raw: string): { valid: boolean; items: VocabularyItem[]; error?: string } {
  if (raw.length > MAX_IMPORT_BYTES) {
    return { valid: false, items: [], error: 'File exceeds the 5 MB safety limit.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { valid: false, items: [], error: 'Invalid JSON syntax.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, items: [], error: 'Expected a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'sabaq-vocabulary-v1' || !Array.isArray(obj.items)) {
    return { valid: false, items: [], error: 'Unrecognized Sabaq backup format.' };
  }
  if (obj.items.length > MAX_IMPORT_ITEMS) {
    return { valid: false, items: [], error: `Too many items (max ${MAX_IMPORT_ITEMS}).` };
  }

  const sanitized: VocabularyItem[] = [];
  for (const rawItem of obj.items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as Record<string, unknown>;
    if (typeof it.expression !== 'string' || typeof it.contextualMeaning !== 'string') continue;
    if (it.expression.length > 160 || it.contextualMeaning.length > 1000) continue;
    const now = Date.now();
    sanitized.push({
      id: typeof it.id === 'string' && it.id.length <= 128 ? it.id : `imp_${now}_${Math.random().toString(36).slice(2, 8)}`,
      expression: it.expression.trim(),
      lemma: typeof it.lemma === 'string' ? it.lemma.trim().slice(0, 120) : it.expression.trim().toLowerCase(),
      synsetId: typeof it.synsetId === 'string' ? it.synsetId.slice(0, 80) : null,
      partOfSpeech: typeof it.partOfSpeech === 'string' ? (it.partOfSpeech as VocabularyItem['partOfSpeech']) : 'noun',
      contextualMeaning: it.contextualMeaning.trim(),
      originalSentence: typeof it.originalSentence === 'string' ? it.originalSentence.slice(0, 600) : undefined,
      simplifiedSentence: typeof it.simplifiedSentence === 'string' ? it.simplifiedSentence.slice(0, 600) : undefined,
      note: typeof it.note === 'string' ? it.note.slice(0, 1000) : undefined,
      savedAt: typeof it.savedAt === 'number' && Number.isFinite(it.savedAt) ? it.savedAt : now,
      reviewCount: typeof it.reviewCount === 'number' ? Math.max(0, Math.floor(it.reviewCount)) : 0,
      easeFactor: typeof it.easeFactor === 'number' ? Math.max(1.3, Math.min(3.0, it.easeFactor)) : 2.5,
      intervalDays: typeof it.intervalDays === 'number' ? Math.max(0, it.intervalDays) : 1,
      nextReviewAt: typeof it.nextReviewAt === 'number' ? it.nextReviewAt : now,
      familiarity:
        it.familiarity === 'new' ||
        it.familiarity === 'learning' ||
        it.familiarity === 'familiar' ||
        it.familiarity === 'difficult'
          ? it.familiarity
          : 'new',
      isFavorite: Boolean(it.isFavorite),
      isPhrase: Boolean(it.isPhrase),
      isIdiom: Boolean(it.isIdiom),
    });
  }

  return { valid: true, items: sanitized };
}
