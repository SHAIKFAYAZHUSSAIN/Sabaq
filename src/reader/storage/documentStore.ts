export type ReaderTheme = 'light' | 'sepia' | 'dark';

export interface RecentDocumentMeta {
  id: string;
  title: string;
  sourceUrl?: string;
  totalPages: number;
  lastPage: number;
  scrollRatio: number;
  zoom: number;
  lastOpenedAt: number;
  hasOfflineBytes: boolean;
  fileSizeBytes?: number;
}

export interface PdfBookmark {
  id: string;
  documentId: string;
  pageNumber: number;
  label: string;
  createdAt: number;
}

export interface ReaderPreferences {
  theme: ReaderTheme;
  preserveOriginalColors: boolean;
  sidebarOpen: boolean;
  defaultZoom: number;
}

const DB_NAME = 'sabaq_reader_db';
const DB_VERSION = 1;
const STORE_DOCS = 'documents';
const STORE_BOOKMARKS = 'bookmarks';
const STORE_BLOBS = 'offline_blobs';

function openReaderDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        const s = db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
        s.createIndex('lastOpenedAt', 'lastOpenedAt');
      }
      if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
        const b = db.createObjectStore(STORE_BOOKMARKS, { keyPath: 'id' });
        b.createIndex('documentId', 'documentId');
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'documentId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openReaderDB();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Compute a stable content-based document ID (never filename alone). */
export async function computeDocumentId(bytes: Uint8Array, fallbackTitle: string): Promise<string> {
  try {
    const sample = bytes.length > 65536 ? bytes.subarray(0, 65536) : bytes;
    const hashBuf = await crypto.subtle.digest('SHA-256', sample.slice().buffer as ArrayBuffer);
    const hex = Array.from(new Uint8Array(hashBuf))
      .slice(0, 10)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `pdf_${hex}_${bytes.length}`;
  } catch {
    return `pdf_${fallbackTitle.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 24)}_${bytes.length}`;
  }
}

export async function getRecentDocuments(): Promise<RecentDocumentMeta[]> {
  try {
    const list = await tx<RecentDocumentMeta[]>(STORE_DOCS, 'readonly', (s) => s.getAll());
    return list.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 20);
  } catch {
    return [];
  }
}

export async function saveDocumentMeta(meta: RecentDocumentMeta): Promise<void> {
  await tx(STORE_DOCS, 'readwrite', (s) => s.put(meta));
}

export async function deleteDocumentMeta(id: string): Promise<void> {
  await tx(STORE_DOCS, 'readwrite', (s) => s.delete(id));
  await tx(STORE_BLOBS, 'readwrite', (s) => s.delete(id));
}

export async function saveOfflinePdfBytes(documentId: string, bytes: Uint8Array): Promise<void> {
  await tx(STORE_BLOBS, 'readwrite', (s) => s.put({ documentId, bytes, savedAt: Date.now() }));
}

export async function getOfflinePdfBytes(documentId: string): Promise<Uint8Array | null> {
  try {
    const rec = await tx<{ bytes?: Uint8Array } | undefined>(STORE_BLOBS, 'readonly', (s) => s.get(documentId));
    return rec?.bytes ?? null;
  } catch {
    return null;
  }
}

export async function getBookmarksForDocument(documentId: string): Promise<PdfBookmark[]> {
  try {
    const all = await tx<PdfBookmark[]>(STORE_BOOKMARKS, 'readonly', (s) => s.getAll());
    return all.filter((b) => b.documentId === documentId).sort((a, b) => a.pageNumber - b.pageNumber);
  } catch {
    return [];
  }
}

export async function saveBookmark(bm: PdfBookmark): Promise<void> {
  await tx(STORE_BOOKMARKS, 'readwrite', (s) => s.put(bm));
}

export async function deleteBookmark(id: string): Promise<void> {
  await tx(STORE_BOOKMARKS, 'readwrite', (s) => s.delete(id));
}

const PREFS_KEY = 'sabaq_reader_prefs';
export const DEFAULT_READER_PREFS: ReaderPreferences = {
  theme: 'light',
  preserveOriginalColors: true,
  sidebarOpen: true,
  defaultZoom: 1.25,
};

export async function getReaderPrefs(): Promise<ReaderPreferences> {
  try {
    const res = await chrome.storage.local.get(PREFS_KEY);
    return { ...DEFAULT_READER_PREFS, ...(res[PREFS_KEY] ?? {}) };
  } catch {
    return { ...DEFAULT_READER_PREFS };
  }
}

export async function updateReaderPrefs(patch: Partial<ReaderPreferences>): Promise<ReaderPreferences> {
  const next = { ...(await getReaderPrefs()), ...patch };
  try {
    await chrome.storage.local.set({ [PREFS_KEY]: next });
  } catch {
    // Ignore outside extension context
  }
  return next;
}
