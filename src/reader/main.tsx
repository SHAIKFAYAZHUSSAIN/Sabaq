import * as pdfjsLib from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/theme.css';
import './pdfTextLayer.css';
import './reader.css';
import { LookupResponse, VocabularyItem } from '../types/index';
import {
  buildColumnAwareBlocks,
  estimateDocumentSubject,
  extractPdfContextFromBlocks,
  PdfTextItemLike,
} from './engine/contextExtractor';
import {
  computeDocumentId,
  DEFAULT_READER_PREFS,
  getBookmarksForDocument,
  getOfflinePdfBytes,
  getReaderPrefs,
  getRecentDocuments,
  PdfBookmark,
  ReaderPreferences,
  ReaderTheme,
  RecentDocumentMeta,
  saveBookmark,
  saveDocumentMeta,
  saveOfflinePdfBytes,
  deleteBookmark,
  updateReaderPrefs,
} from './storage/documentStore';

// Point PDF.js to locally bundled worker (ZERO CDN calls!)
pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdfjs/pdf.worker.min.mjs');

type SideTab = 'pages' | 'outline' | 'bookmarks';

interface OutlineEntry {
  title: string;
  pageNumber: number;
}

interface SearchHit {
  pageNumber: number;
  snippet: string;
}

function speakLocal(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const local = window.speechSynthesis.getVoices().filter((v) => v.localService && v.lang.startsWith('en'));
  if (local[0]) u.voice = local[0];
  u.lang = 'en-US';
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

/** Lazy-rendered single PDF page using the OFFICIAL PDF.js TextLayer API. */
function PdfPageView(props: {
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
  debugMode: boolean;
  onPageBlocks: (pageNumber: number, blocks: string[]) => void;
}) {
  const { pdf, pageNumber, scale, rotation, debugMode, onPageBlocks } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const revRef = useRef<number>(0);
  const [visible, setVisible] = useState(pageNumber <= 3);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 720, h: 930 });
  const [maybeScanned, setMaybeScanned] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const rev = ++revRef.current;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayer: pdfjsLib.TextLayer | null = null;

    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled || rev !== revRef.current) return;

        // ONE shared viewport as the single source of truth for canvas + TextLayer + wrapper
        const viewport = page.getViewport({ scale, rotation });
        const cssWidth = viewport.width;
        const cssHeight = viewport.height;
        setDims({ w: cssWidth, h: cssHeight });

        const canvas = canvasRef.current;
        const tl = textLayerRef.current;
        if (!canvas || !tl) return;

        // Canvas backing buffer scaled by devicePixelRatio; CSS size stays in exact CSS px
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
        canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Fetch textContent using the SAME page revision
        const tcPromise = page.getTextContent();

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        await renderTask.promise;
        if (cancelled || rev !== revRef.current) return;

        const tc = await tcPromise;
        if (cancelled || rev !== revRef.current) return;

        // Clear stale spans and render OFFICIAL PDF.js TextLayer
        tl.replaceChildren();
        tl.style.width = `${cssWidth}px`;
        tl.style.height = `${cssHeight}px`;
        tl.style.setProperty('--total-scale-factor', String(viewport.scale));

        textLayer = new pdfjsLib.TextLayer({
          textContentSource: tc,
          container: tl,
          viewport,
        });
        await textLayer.render();
        if (cancelled || rev !== revRef.current) return;

        // Context extraction uses original PDF coordinates (never mutates visible TextLayer DOM!)
        const items = tc.items as PdfTextItemLike[];
        const baseViewport = page.getViewport({ scale: 1, rotation: 0 });
        const { blocks } = buildColumnAwareBlocks(items, baseViewport.width);
        onPageBlocks(pageNumber, blocks);

        const meaningfulChars = items.reduce((s, it) => s + (it.str?.trim().length ?? 0), 0);
        setMaybeScanned(meaningfulChars < 12);
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string };
        if (e?.name !== 'RenderingCancelledException') {
          console.error('[SabaqReader] render error:', e?.name, e?.message);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, pageNumber, scale, rotation, visible, onPageBlocks]);

  return (
    <div
      ref={wrapRef}
      className={`r-page-wrap${debugMode ? ' sabaq-debug-page' : ''}`}
      data-page-number={pageNumber}
      style={{ width: `${dims.w}px`, height: `${dims.h}px` }}
    >
      <canvas ref={canvasRef} />
      <div ref={textLayerRef} className="textLayer" />
      {maybeScanned && (
        <div className="r-scanned-note">
          This page may be scanned (limited selectable text).
        </div>
      )}
    </div>
  );
}

type ZoomMode = 'manual' | 'fit-width' | 'fit-page' | 'actual-size';
const ZOOM_PRESETS = [0.25, 0.5, 0.67, 0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0];
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));

function ReaderApp() {
  const [prefs, setPrefs] = useState<ReaderPreferences>(DEFAULT_READER_PREFS);
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [docId, setDocId] = useState<string>('');
  const [docTitle, setDocTitle] = useState<string>('');
  const [docBytes, setDocBytes] = useState<Uint8Array | null>(null);
  const [docUrl, setDocUrl] = useState<string | undefined>(undefined);
  const [docSubject, setDocSubject] = useState<string | undefined>(undefined);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>('1');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('manual');
  const [scale, setScale] = useState<number>(1.0);
  const [rotation, setRotation] = useState<number>(0);
  const [sideTab, setSideTab] = useState<SideTab>('pages');
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<PdfBookmark[]>([]);
  const [recentDocs, setRecentDocs] = useState<RecentDocumentMeta[]>([]);
  const [dragging, setDragging] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);
  const [passwordNeeded, setPasswordNeeded] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [pendingBytes, setPendingBytes] = useState<Uint8Array | null>(null);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);

  // Vocabulary lookup overlay state
  const [debugMode] = useState<boolean>(() => new URLSearchParams(window.location.search).get('debugSelection') === '1');
  const [debugRects, setDebugRects] = useState<DOMRect[]>([]);
  const [floatPos, setFloatPos] = useState<{ left: number; top: number } | null>(null);
  const [pendingCtx, setPendingCtx] = useState<{
    selectedText: string;
    sentence: string;
    previousSentence: string;
    nextSentence: string;
    pageNumber: number;
    selectionStart: number;
    selectionEnd: number;
  } | null>(null);
  const [cardLoading, setCardLoading] = useState(false);
  const [cardResult, setCardResult] = useState<LookupResponse | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [cardExpanded, setCardExpanded] = useState(false);
  const [cardSaved, setCardSaved] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageBlocksRef = useRef<Map<number, string[]>>(new Map());
  const pendingScrollRatioRef = useRef<number | null>(null);
  const scaleRef = useRef<number>(scale);
  scaleRef.current = scale;
  const currentPageRef = useRef<number>(currentPage);
  currentPageRef.current = currentPage;
  const didInitRef = useRef<boolean>(false);

  /** Update scale while preserving the reader's approximate vertical reading position. */
  const applyZoom = useCallback((nextScale: number, nextMode: ZoomMode = 'manual') => {
    const vp = viewportRef.current;
    if (vp && vp.scrollHeight > 0) {
      pendingScrollRatioRef.current = (vp.scrollTop + vp.clientHeight * 0.35) / vp.scrollHeight;
    }
    setZoomMode(nextMode);
    setScale(clampZoom(nextScale));
  }, []);

  /** Compute scale for fit-width or fit-page using the current page's unscaled viewport. */
  const computeFitScale = useCallback(async (mode: 'fit-width' | 'fit-page') => {
    if (!pdf || !viewportRef.current) return;
    try {
      const page = await pdf.getPage(Math.max(1, Math.min(numPages, currentPage)));
      const base = page.getViewport({ scale: 1, rotation });
      const availW = Math.max(200, viewportRef.current.clientWidth - 48);
      const availH = Math.max(200, viewportRef.current.clientHeight - 56);
      const next = mode === 'fit-width'
        ? availW / base.width
        : Math.min(availW / base.width, availH / base.height);
      applyZoom(next, mode);
    } catch {
      // Ignore if document closed
    }
  }, [pdf, numPages, currentPage, rotation, applyZoom]);

  // Restore scroll position smoothly after zoom changes
  useEffect(() => {
    const ratio = pendingScrollRatioRef.current;
    if (ratio === null || !viewportRef.current) return;
    const id = requestAnimationFrame(() => {
      const vp = viewportRef.current;
      if (vp && vp.scrollHeight > 0) {
        vp.scrollTop = Math.max(0, ratio * vp.scrollHeight - vp.clientHeight * 0.35);
      }
      pendingScrollRatioRef.current = null;
    });
    return () => cancelAnimationFrame(id);
  }, [scale, rotation]);

  // Re-fit ONLY when zoomMode is automatic ('fit-width' or 'fit-page'); manual zoom never resets!
  useEffect(() => {
    if (zoomMode !== 'fit-width' && zoomMode !== 'fit-page') return;
    const vp = viewportRef.current;
    if (!vp) return;
    const obs = new ResizeObserver(() => {
      computeFitScale(zoomMode);
    });
    obs.observe(vp);
    return () => obs.disconnect();
  }, [zoomMode, computeFitScale]);

  // Auto-update current page number, page input, sidebar, and progress bar while scrolling
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !pdf) return;
    let rafId: number | null = null;
    let saveTimer: number | null = null;

    const updateVisiblePage = () => {
      rafId = null;
      const vpRect = vp.getBoundingClientRect();
      const targetY = vpRect.top + vpRect.height * 0.35;
      const pages = Array.from(vp.querySelectorAll('.r-page-wrap')) as HTMLElement[];
      if (pages.length === 0) return;

      let bestPage = currentPageRef.current;
      let bestDist = Infinity;
      for (const el of pages) {
        const r = el.getBoundingClientRect();
        // If target line is inside this page, pick it immediately
        if (r.top <= targetY && r.bottom >= targetY) {
          bestPage = Number(el.dataset.pageNumber || bestPage);
          break;
        }
        const center = (r.top + r.bottom) * 0.5;
        const d = Math.abs(center - targetY);
        if (d < bestDist) {
          bestDist = d;
          bestPage = Number(el.dataset.pageNumber || bestPage);
        }
      }

      if (bestPage !== currentPageRef.current) {
        currentPageRef.current = bestPage;
        setCurrentPage(bestPage);
        const active = document.activeElement as HTMLElement | null;
        if (!active || !active.classList.contains('r-page-input')) {
          setPageInput(String(bestPage));
        }
        if (saveTimer) window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          if (docId) {
            saveDocumentMeta({
              id: docId,
              title: docTitle,
              sourceUrl: docUrl,
              totalPages: numPages,
              lastPage: bestPage,
              scrollRatio: vp.scrollHeight > 0 ? vp.scrollTop / vp.scrollHeight : 0,
              zoom: scaleRef.current,
              lastOpenedAt: Date.now(),
              hasOfflineBytes: recentDocs.find((x) => x.id === docId)?.hasOfflineBytes ?? false,
            }).catch(() => {});
          }
        }, 400);
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.setTimeout(updateVisiblePage, 32);
    };

    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      vp.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.clearTimeout(rafId);
      if (saveTimer) window.clearTimeout(saveTimer);
    };
  }, [pdf, docId, docTitle, docUrl, numPages, recentDocs]);

  // Ctrl + MouseWheel zoom around cursor (ordinary wheel scrolling stays untouched)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !pdf) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      applyZoom(scale * factor, 'manual');
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [pdf, scale, applyZoom]);

  const onPageBlocks = useCallback((pageNumber: number, blocks: string[]) => {
    pageBlocksRef.current.set(pageNumber, blocks);
    if (pageNumber === 1 && blocks.length > 0) {
      setDocSubject(estimateDocumentSubject(docTitle, blocks.join(' ')));
    }
  }, [docTitle]);

  const updatePref = async (patch: Partial<ReaderPreferences>) => {
    const next = await updateReaderPrefs(patch);
    setPrefs(next);
  };

  const openPdfBytes = useCallback(async (bytes: Uint8Array, title: string, url?: string, password?: string) => {
    setErrorMsg('');
    setLoadingDoc(true);
    setPasswordNeeded(false);
    pageBlocksRef.current.clear();

    try {
      const task = pdfjsLib.getDocument({
        data: bytes.slice(),
        password,
      });
      const loaded = await task.promise;
      const id = await computeDocumentId(bytes, title);

      setPdf(loaded);
      setDocId(id);
      setDocTitle(title);
      setDocBytes(bytes);
      setDocUrl(url);
      setNumPages(loaded.numPages);
      setPendingBytes(null);
      setPasswordInput('');

      // Restore bookmarks & last page
      const bms = await getBookmarksForDocument(id);
      setBookmarks(bms);

      const recents = await getRecentDocuments();
      const match = recents.find((r) => r.id === id);
      const startPage = match ? Math.min(loaded.numPages, Math.max(1, match.lastPage)) : 1;
      setCurrentPage(startPage);
      setPageInput(String(startPage));

      await saveDocumentMeta({
        id,
        title,
        sourceUrl: url,
        totalPages: loaded.numPages,
        lastPage: startPage,
        scrollRatio: 0,
        zoom: scaleRef.current,
        lastOpenedAt: Date.now(),
        hasOfflineBytes: match?.hasOfflineBytes ?? false,
        fileSizeBytes: bytes.length,
      });
      setRecentDocs(await getRecentDocuments());

      // Extract embedded document outline if present
      try {
        const rawOutline = await loaded.getOutline();
        const entries: OutlineEntry[] = [];
        for (const item of (rawOutline ?? []).slice(0, 60)) {
          let pageNum = 1;
          if (item.dest && Array.isArray(item.dest)) {
            const idx = await loaded.getPageIndex(item.dest[0]).catch(() => 0);
            pageNum = idx + 1;
          }
          entries.push({ title: item.title || 'Section', pageNumber: pageNum });
        }
        setOutline(entries);
      } catch {
        setOutline([]);
      }
    } catch (err: unknown) {
      const e = err as { name?: string };
      if (e?.name === 'PasswordException') {
        setPendingBytes(bytes);
        setDocTitle(title);
        setPasswordNeeded(true);
      } else {
        setErrorMsg('We could not open this PDF. It may be corrupted, restricted, or unsupported.');
      }
    } finally {
      setLoadingDoc(false);
    }
  }, []);

  const openRemoteUrl = useCallback(async (rawUrl: string) => {
    setErrorMsg('');
    setLoadingDoc(true);
    try {
      const resp = await fetch(rawUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = new Uint8Array(await resp.arrayBuffer());
      const name = decodeURIComponent(rawUrl.split('/').pop()?.split('?')[0] || 'Document.pdf');
      await openPdfBytes(buf, name, rawUrl);
    } catch {
      setLoadingDoc(false);
      setErrorMsg('This website does not allow direct access to the PDF. Download it and open the local file instead.');
    }
  }, [openPdfBytes]);

  // Initial load: run ONCE on mount so zoom changes never reset scale or reload the PDF
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    (async () => {
      const p = await getReaderPrefs();
      setPrefs(p);
      setScale(p.defaultZoom);
      setRecentDocs(await getRecentDocuments());

      const params = new URLSearchParams(window.location.search);
      const urlParam = params.get('url');
      if (urlParam && /^https?:\/\//i.test(urlParam)) {
        await openRemoteUrl(urlParam);
      }
    })();
  }, [openRemoteUrl]);

  // Handle text selection inside any PDF page text layer
  useEffect(() => {
    const onMouseUp = () => {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setFloatPos(null);
          return;
        }
        const range = sel.getRangeAt(0);
        const container = range.startContainer instanceof Element
          ? range.startContainer
          : range.startContainer.parentElement;
        const pageWrap = container?.closest('.r-page-wrap') as HTMLElement | null;
        if (!pageWrap) {
          setFloatPos(null);
          return;
        }

        const raw = sel.toString().trim();
        if (!raw || raw.length > 300) {
          setFloatPos(null);
          return;
        }
        const pageNum = Number(pageWrap.dataset.pageNumber || currentPage);
        const blocks = pageBlocksRef.current.get(pageNum) ?? [raw];
        const ctx = extractPdfContextFromBlocks(raw, blocks, pageNum, docSubject);
        if (!ctx.selectedText) {
          setFloatPos(null);
          return;
        }

        // Use Range.getClientRects() so multiline selections anchor at the true visible endpoint
        const rawRects = Array.from(range.getClientRects()).filter((rc) => rc.width > 0.5 && rc.height > 0.5);
        const anchorRect = rawRects.length > 0 ? rawRects[rawRects.length - 1] : range.getBoundingClientRect();
        if (debugMode) setDebugRects(rawRects);

        const left = Math.min(window.innerWidth - 48, Math.max(10, anchorRect.right + 8));
        const top = Math.min(window.innerHeight - 48, Math.max(60, anchorRect.bottom + 6));
        setPendingCtx(ctx);
        setFloatPos({ left, top });
      }, 30);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.key === 'Escape') {
        setCardOpen(false);
        setFloatPos(null);
        setSearchOpen(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && pdf) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (pdf && !inInput && (e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        applyZoom(scale * 1.15, 'manual');
      } else if (pdf && !inInput && (e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        applyZoom(scale / 1.15, 'manual');
      } else if (pdf && !inInput && (e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        applyZoom(1.0, 'actual-size');
      } else if (pdf && !inInput && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'w') {
        computeFitScale('fit-width');
      } else if (pdf && !inInput && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
        computeFitScale('fit-page');
      }
    };

    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [currentPage, docSubject, pdf]);

  const runLookup = async (ctx = pendingCtx, overrideLevel?: 'simple', forceOnlineRetry = false) => {
    if (!ctx) return;
    setFloatPos(null);
    setCardOpen(true);
    setCardLoading(true);
    setCardSaved(false);
    setCardExpanded(false);
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'SABAQ_LOOKUP',
        payload: {
          selectedText: ctx.selectedText,
          sentence: ctx.sentence,
          previousSentence: ctx.previousSentence,
          nextSentence: ctx.nextSentence,
          selectionStart: ctx.selectionStart,
          selectionEnd: ctx.selectionEnd,
          readerLevel: overrideLevel,
          forceOnlineRetry,
        },
      });
      if (resp?.ok && resp.result) {
        setCardResult(resp.result as LookupResponse);
      } else {
        setCardResult(null);
      }
    } catch {
      setCardResult(null);
    } finally {
      setCardLoading(false);
    }
  };

  const jumpToPage = async (p: number) => {
    if (!pdf) return;
    const clamped = Math.max(1, Math.min(numPages, p));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    const el = viewportRef.current?.querySelector(`[data-page-number="${clamped}"]`) as HTMLElement | null;
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (docId) {
      await saveDocumentMeta({
        id: docId,
        title: docTitle,
        sourceUrl: docUrl,
        totalPages: numPages,
        lastPage: clamped,
        scrollRatio: 0,
        zoom: scale,
        lastOpenedAt: Date.now(),
        hasOfflineBytes: recentDocs.find((r) => r.id === docId)?.hasOfflineBytes ?? false,
      });
    }
  };

  const runSearch = async () => {
    if (!pdf || !searchQuery.trim()) return;
    const q = searchQuery.trim().toLowerCase();
    const hits: SearchHit[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const text = (tc.items as PdfTextItemLike[]).map((it) => it.str).join(' ');
      const idx = text.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const snippet = text.slice(Math.max(0, idx - 32), Math.min(text.length, idx + q.length + 48)).trim();
        hits.push({ pageNumber: i, snippet });
      }
      if (hits.length >= 40) break;
    }
    setSearchHits(hits);
    if (hits[0]) jumpToPage(hits[0].pageNumber);
  };

  const handleToggleBookmark = async () => {
    if (!docId) return;
    const existing = bookmarks.find((b) => b.pageNumber === currentPage);
    if (existing) {
      await deleteBookmark(existing.id);
    } else {
      await saveBookmark({
        id: `bm_${docId}_${currentPage}_${Date.now()}`,
        documentId: docId,
        pageNumber: currentPage,
        label: `Page ${currentPage}`,
        createdAt: Date.now(),
      });
    }
    setBookmarks(await getBookmarksForDocument(docId));
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Please choose a valid PDF document (.pdf).');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    await openPdfBytes(bytes, file.name);
  };

  const handleKeepOffline = async () => {
    if (!docId || !docBytes) return;
    await saveOfflinePdfBytes(docId, docBytes);
    await saveDocumentMeta({
      id: docId,
      title: docTitle,
      sourceUrl: docUrl,
      totalPages: numPages,
      lastPage: currentPage,
      scrollRatio: 0,
      zoom: scale,
      lastOpenedAt: Date.now(),
      hasOfflineBytes: true,
      fileSizeBytes: docBytes.length,
    });
    setRecentDocs(await getRecentDocuments());
  };

  const handleDownload = () => {
    if (!docBytes) return;
    const blob = new Blob([docBytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docTitle || 'document.pdf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const isBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);
  const progressPct = numPages > 0 ? Math.round((currentPage / numPages) * 100) : 0;

  return (
    <div
      className="reader-shell"
      data-reader-theme={prefs.theme}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFilePick(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        style={{ display: 'none' }}
        onChange={(e) => handleFilePick(e.target.files?.[0])}
      />

      {/* Top Toolbar */}
      <header className="r-toolbar">
        <div className="r-group">
          <div className="r-brand">
            <img src="assets/icons/sabaq-48.png" alt="Sabaq" />
            <span className="sabaq-wordmark" lang="ur" dir="rtl">سبق</span>
            <span className="r-reader-label">Reader</span>
          </div>
          {pdf && (
            <button className="r-btn" onClick={() => updatePref({ sidebarOpen: !prefs.sidebarOpen })} title="Toggle sidebar">
              Pages
            </button>
          )}
          <button className="r-btn" onClick={() => fileInputRef.current?.click()}>Open PDF</button>
          {docTitle && <span className="r-doc-title" title={docTitle}>{docTitle}</span>}
        </div>

        {pdf && (
          <div className="r-group">
            <button className="r-btn" disabled={currentPage <= 1} onClick={() => jumpToPage(currentPage - 1)}>Prev</button>
            <input
              className="r-page-input"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') jumpToPage(Number(pageInput) || 1); }}
              aria-label="Current page"
            />
            <span style={{ fontSize: 12.5, color: 'var(--r-muted)' }}>/ {numPages}</span>
            <button className="r-btn" disabled={currentPage >= numPages} onClick={() => jumpToPage(currentPage + 1)}>Next</button>
            <button
              className="r-btn"
              disabled={scale <= MIN_ZOOM + 0.001}
              onClick={() => applyZoom(scale / 1.15, 'manual')}
              aria-label="Zoom out"
              title="Zoom out (Ctrl+-)"
            >−</button>
            <select
              className="r-btn"
              value={String(Math.round(scale * 100))}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'fit-width') computeFitScale('fit-width');
                else if (v === 'fit-page') computeFitScale('fit-page');
                else if (v === 'actual-size') applyZoom(1.0, 'actual-size');
                else applyZoom(Number(v) / 100, 'manual');
              }}
              aria-label="Zoom level"
              style={{ minWidth: 74 }}
            >
              {!ZOOM_PRESETS.some((p) => Math.round(p * 100) === Math.round(scale * 100)) && (
                <option value={String(Math.round(scale * 100))}>{Math.round(scale * 100)}%</option>
              )}
              {ZOOM_PRESETS.map((p) => {
                const pct = Math.round(p * 100);
                return <option key={pct} value={String(pct)}>{pct}%</option>;
              })}
              <option value="fit-width">Fit width</option>
              <option value="fit-page">Fit page</option>
              <option value="actual-size">Actual size (100%)</option>
            </select>
            <button
              className="r-btn"
              disabled={scale >= MAX_ZOOM - 0.001}
              onClick={() => applyZoom(scale * 1.15, 'manual')}
              aria-label="Zoom in"
              title="Zoom in (Ctrl++)"
            >+</button>
            <button
              className={`r-btn ${zoomMode === 'fit-width' ? 'active' : ''}`}
              onClick={() => computeFitScale('fit-width')}
              title="Fit width (W)"
            >Fit W</button>
            <button
              className={`r-btn ${zoomMode === 'fit-page' ? 'active' : ''}`}
              onClick={() => computeFitScale('fit-page')}
              title="Fit page (F)"
            >Fit P</button>
            <button className="r-btn" onClick={() => setRotation((r) => (r + 90) % 360)} title="Rotate 90°">Rotate</button>
          </div>
        )}

        <div className="r-group">
          {pdf && (
            <>
              <button className={`r-btn ${searchOpen ? 'active' : ''}`} onClick={() => setSearchOpen((v) => !v)}>Search</button>
              <button className={`r-btn ${isBookmarked ? 'active' : ''}`} onClick={handleToggleBookmark}>
                {isBookmarked ? 'Bookmarked' : 'Bookmark'}
              </button>
              <button className="r-btn" onClick={handleDownload}>Download</button>
              <button className="r-btn" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
                Fullscreen
              </button>
            </>
          )}
          <select
            className="r-btn"
            value={prefs.theme}
            onChange={(e) => updatePref({ theme: e.target.value as ReaderTheme })}
            aria-label="Reading theme"
          >
            <option value="light">Light</option>
            <option value="sepia">Sepia</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </header>

      {pdf && (
        <div className="r-progress-bar">
          <div className="r-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      )}

      {searchOpen && pdf && (
        <div style={{ display: 'flex', gap: 8, padding: '8px 14px', background: 'var(--r-surface)', borderBottom: '1px solid var(--r-border)', alignItems: 'center' }}>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }}
            placeholder="Find text in document…"
            style={{ flex: 1, maxWidth: 360, padding: '6px 10px', borderRadius: 7, border: '1px solid var(--r-border)', background: 'var(--r-bg)', color: 'var(--r-fg)', fontSize: 13 }}
          />
          <button className="r-btn primary" onClick={runSearch}>Find</button>
          <span style={{ fontSize: 12, color: 'var(--r-muted)' }}>{searchHits.length} match{searchHits.length === 1 ? '' : 'es'}</span>
          {searchHits.slice(0, 5).map((h, i) => (
            <button key={i} className="r-btn" onClick={() => jumpToPage(h.pageNumber)}>p.{h.pageNumber}</button>
          ))}
          <button className="r-btn" onClick={() => setSearchOpen(false)}>Close</button>
        </div>
      )}

      {/* Body */}
      <div className="r-body">
        {pdf && prefs.sidebarOpen && (
          <aside className="r-sidebar">
            <div className="r-side-tabs">
              <button className={`r-side-tab ${sideTab === 'pages' ? 'active' : ''}`} onClick={() => setSideTab('pages')}>Pages</button>
              <button className={`r-side-tab ${sideTab === 'outline' ? 'active' : ''}`} onClick={() => setSideTab('outline')}>Outline</button>
              <button className={`r-side-tab ${sideTab === 'bookmarks' ? 'active' : ''}`} onClick={() => setSideTab('bookmarks')}>Marks</button>
            </div>
            <div className="r-side-scroll">
              {sideTab === 'pages' &&
                Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    className={`r-side-item ${currentPage === p ? 'active' : ''}`}
                    style={currentPage === p ? { borderColor: 'var(--r-gold)', fontWeight: 700 } : undefined}
                    onClick={() => jumpToPage(p)}
                  >
                    Page {p}
                  </button>
                ))}
              {sideTab === 'outline' &&
                (outline.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--r-muted)' }}>No embedded outline in this PDF.</div>
                ) : (
                  outline.map((o, i) => (
                    <button key={i} className="r-side-item" onClick={() => jumpToPage(o.pageNumber)}>
                      {o.title} <span style={{ color: 'var(--r-muted)' }}>· p.{o.pageNumber}</span>
                    </button>
                  ))
                ))}
              {sideTab === 'bookmarks' &&
                (bookmarks.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--r-muted)' }}>No bookmarks yet.</div>
                ) : (
                  bookmarks.map((b) => (
                    <button key={b.id} className="r-side-item" onClick={() => jumpToPage(b.pageNumber)}>
                      {b.label}
                    </button>
                  ))
                ))}
              <button className="r-btn" style={{ marginTop: 'auto' }} onClick={handleKeepOffline}>
                Keep offline
              </button>
            </div>
          </aside>
        )}

        {passwordNeeded ? (
          <div className="r-empty">
            <div className="r-dropzone">
              <h2 className="sabaq-serif" style={{ margin: '0 0 8px' }}>Password required</h2>
              <p style={{ fontSize: 13.5, color: 'var(--r-muted)', marginBottom: 14 }}>
                This document is encrypted. Your password is used locally and never stored.
              </p>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter PDF password"
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--r-border)', background: 'var(--r-bg)', marginBottom: 12 }}
              />
              <button className="r-btn primary" onClick={() => pendingBytes && openPdfBytes(pendingBytes, docTitle, docUrl, passwordInput)}>
                Unlock PDF
              </button>
            </div>
          </div>
        ) : !pdf ? (
          <div className="r-empty">
            <div className={`r-dropzone ${dragging ? 'dragging' : ''}`}>
              <img src="assets/icons/sabaq-128.png" alt="Sabaq" style={{ width: 64, height: 64, borderRadius: 16, marginBottom: 10 }} />
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 34, color: 'var(--r-wordmark)' }}>سبق</span>
                <span className="sabaq-serif" style={{ fontSize: 26, fontWeight: 600 }}>Reader</span>
              </div>
              <p style={{ color: 'var(--r-muted)', fontSize: 14, margin: '0 0 22px' }}>
                Drop a PDF here or choose a file from your device. Select any word to understand it in context—completely privately.
              </p>
              {errorMsg && <p style={{ color: '#a63232', fontSize: 13, marginBottom: 14 }}>{errorMsg}</p>}
              <button className="r-btn primary" style={{ height: 40, padding: '0 22px', fontSize: 14 }} onClick={() => fileInputRef.current?.click()}>
                {loadingDoc ? 'Opening PDF…' : 'Choose a PDF from your device'}
              </button>
              {recentDocs.length > 0 && (
                <div style={{ marginTop: 26, textAlign: 'left', borderTop: '1px solid var(--r-border)', paddingTop: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--r-muted)', marginBottom: 8 }}>
                    Recent documents
                  </div>
                  {recentDocs.slice(0, 4).map((d) => (
                    <button
                      key={d.id}
                      className="r-side-item"
                      style={{ width: '100%', marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}
                      onClick={async () => {
                        const offline = await getOfflinePdfBytes(d.id);
                        if (offline) await openPdfBytes(offline, d.title, d.sourceUrl);
                        else if (d.sourceUrl) await openRemoteUrl(d.sourceUrl);
                        else fileInputRef.current?.click();
                      }}
                    >
                      <span>{d.title}</span>
                      <span style={{ color: 'var(--r-muted)' }}>p.{d.lastPage}/{d.totalPages}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="r-viewport" ref={viewportRef} onMouseDown={() => setCardOpen(false)}>
            {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
              <PdfPageView
                key={p}
                pdf={pdf}
                pageNumber={p}
                scale={scale}
                rotation={rotation}
                debugMode={debugMode}
                onPageBlocks={onPageBlocks}
              />
            ))}
          </div>
        )}
      </div>

      {/* Dev-only selection diagnostic overlay (?debugSelection=1) */}
      {debugMode && debugRects.map((rc, i) => (
        <div
          key={i}
          className="sabaq-debug-rect"
          style={{ left: rc.left, top: rc.top, width: rc.width, height: rc.height }}
        />
      ))}
      {debugMode && floatPos && (
        <div className="sabaq-debug-anchor" style={{ left: floatPos.left, top: floatPos.top }} />
      )}
      {debugMode && (
        <div className="sabaq-debug-panel">
          zoom: {Math.round(scale * 100)}% | rot: {rotation}° | dpr: {window.devicePixelRatio || 1}
          <br />
          sel: {pendingCtx?.selectedText ?? '(none)'} | rects: {debugRects.length}
        </div>
      )}

      {/* Floating س Icon */}
      {floatPos && (
        <button
          className="r-float-icon"
          style={{ left: floatPos.left, top: floatPos.top }}
          title="Explain with Sabaq"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onClick={() => runLookup()}
        >
          <img src="assets/icons/sabaq-48.png" alt="Sabaq" />
        </button>
      )}

      {/* Shared Contextual Explanation Card */}
      {cardOpen && (
        <div
          className="r-exp-card"
          style={{
            right: 22,
            bottom: 22,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <img src="assets/icons/sabaq-48.png" alt="Sabaq" style={{ width: 18, height: 18, borderRadius: 4 }} />
              <span className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 16, color: 'var(--r-wordmark)', marginTop: -3 }}>سبق</span>
            </div>
            <button className="r-btn" style={{ height: 26, padding: '0 8px' }} onClick={() => setCardOpen(false)}>×</button>
          </div>
          {cardLoading ? (
            <div style={{ color: 'var(--r-muted)', fontSize: 13 }}>Finding the right meaning…</div>
          ) : !cardResult ? (
            <div style={{ fontSize: 13.5 }}>Could not look up this selection right now.</div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                <div>
                  <strong className="sabaq-serif" style={{ fontSize: 20 }}>{cardResult.resolvedExpression}</strong>{' '}
                  <em style={{ fontSize: 12, color: 'var(--r-muted)' }}>{cardResult.partOfSpeech}</em>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="r-btn" style={{ height: 26, fontSize: 11.5 }} onClick={() => speakLocal(cardResult.resolvedExpression)}>Listen</button>
                  <button
                    className={`r-btn ${cardSaved ? 'primary' : ''}`}
                    style={{ height: 26, fontSize: 11.5 }}
                    onClick={async () => {
                      if (cardSaved) return;
                      const item: VocabularyItem = {
                        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        expression: cardResult.resolvedExpression,
                        lemma: cardResult.lemma,
                        synsetId: cardResult.synsetId,
                        partOfSpeech: cardResult.partOfSpeech,
                        contextualMeaning: cardResult.contextualMeaning,
                        originalSentence: pendingCtx?.sentence,
                        simplifiedSentence: cardResult.simplifiedSentence ?? undefined,
                        savedAt: Date.now(),
                        reviewCount: 0,
                        easeFactor: 2.5,
                        intervalDays: 1,
                        nextReviewAt: Date.now() + 86400000,
                        familiarity: 'new',
                        isFavorite: false,
                        isPhrase: cardResult.isPhrase,
                        isIdiom: cardResult.isIdiom,
                      };
                      await chrome.runtime.sendMessage({ type: 'SABAQ_SAVE_WORD', payload: item });
                      setCardSaved(true);
                    }}
                  >
                    {cardSaved ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>
              <p style={{ margin: '0 0 10px' }}>{cardResult.contextualMeaning}</p>
              {cardResult.addedToOfflineDictionary && (
                <p style={{ fontSize: 11.5, color: 'var(--r-muted)', fontStyle: 'italic', margin: '-4px 0 8px' }}>
                  Added to your offline dictionary.
                </p>
              )}
              {cardResult.simplifiedSentence && (
                <div style={{ background: 'var(--r-alt)', borderLeft: '3px solid var(--r-gold)', borderRadius: '0 8px 8px 0', padding: '8px 10px', marginBottom: 10, fontSize: 13 }}>
                  <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--r-muted)', fontWeight: 700 }}>
                    Simpler way to read it
                  </div>
                  {cardResult.simplifiedSentence}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="r-btn" style={{ height: 28, fontSize: 12 }} onClick={() => setCardExpanded((v) => !v)}>
                  {cardExpanded ? 'Show less' : 'Explain more'}
                </button>
                {!cardResult.isUnknown && (
                  <button className="r-btn" style={{ height: 28, fontSize: 12 }} onClick={() => runLookup(pendingCtx, 'simple')}>
                    Make it simpler
                  </button>
                )}
              </div>
              {cardExpanded && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--r-border)', fontSize: 12.5 }}>
                  {cardResult.synonyms.length > 0 && (
                    <div style={{ marginBottom: 6 }}><strong>Synonyms:</strong> {cardResult.synonyms.join(', ')}</div>
                  )}
                  {cardResult.alternativeMeanings.map((a, idx) => (
                    <div key={idx} style={{ color: 'var(--r-muted)', marginTop: 4 }}>({a.partOfSpeech}) {a.meaning}</div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ReaderApp />);
