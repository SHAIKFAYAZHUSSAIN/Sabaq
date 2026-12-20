/**
 * Shared DocumentReader abstraction so future formats (EPUB, TXT, Markdown)
 * can plug into the same reading & contextual vocabulary pipeline.
 * Only PDF is implemented in this release.
 */
export type DocumentFormat = 'pdf';

export interface DocumentSource {
  format: DocumentFormat;
  title: string;
  url?: string;
  data?: Uint8Array;
}

export interface SearchMatch {
  pageNumber: number;
  snippet: string;
  matchIndex: number;
}

export interface PdfSelectionContext {
  selectedText: string;
  sentence: string;
  previousSentence: string;
  nextSentence: string;
  pageNumber: number;
  selectionStart: number;
  selectionEnd: number;
  documentSubject?: string;
}

export interface DocumentReader {
  readonly format: DocumentFormat;
  getPageCount(): number;
  navigateToPage(page: number): Promise<void>;
  search(query: string): Promise<SearchMatch[]>;
  close(): Promise<void>;
}
