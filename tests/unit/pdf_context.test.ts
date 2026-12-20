import { describe, expect, it } from 'vitest';
import {
  buildColumnAwareBlocks,
  estimateDocumentSubject,
  extractPdfContextFromBlocks,
  PdfTextItemLike,
} from '../../src/reader/engine/contextExtractor';

describe('PDF Multi-Column Context Extractor', () => {
  it('separates two-column research paper lines without mixing sentences', () => {
    const items: PdfTextItemLike[] = [
      // Left column
      { str: 'Operating systems use scheduling', transform: [1, 0, 0, 1, 54, 680], width: 180, height: 11 },
      { str: 'algorithms to allocate processor time.', transform: [1, 0, 0, 1, 54, 663], width: 190, height: 11 },
      { str: 'Starvation occurs when a process', transform: [1, 0, 0, 1, 54, 646], width: 170, height: 11 },
      { str: 'waits indefinitely for resources.', transform: [1, 0, 0, 1, 54, 629], width: 165, height: 11 },
      { str: 'Threads share memory safely.', transform: [1, 0, 0, 1, 54, 612], width: 150, height: 11 },
      // Right column
      { str: 'Memory management determines how', transform: [1, 0, 0, 1, 330, 680], width: 185, height: 11 },
      { str: 'physical memory is assigned.', transform: [1, 0, 0, 1, 330, 663], width: 155, height: 11 },
      { str: 'A packet travels through multiple', transform: [1, 0, 0, 1, 330, 646], width: 170, height: 11 },
      { str: 'routers before reaching its host.', transform: [1, 0, 0, 1, 330, 629], width: 160, height: 11 },
      { str: 'Latency affects user experience.', transform: [1, 0, 0, 1, 330, 612], width: 160, height: 11 },
      // Extra lines to trigger column detection
      { str: 'Context switching has overhead.', transform: [1, 0, 0, 1, 54, 595], width: 155, height: 11 },
      { str: 'Queues buffer incoming packets.', transform: [1, 0, 0, 1, 330, 595], width: 155, height: 11 },
    ];

    const { blocks } = buildColumnAwareBlocks(items, 612);
    const ctx = extractPdfContextFromBlocks('scheduling', blocks, 1);
    expect(ctx.sentence).toContain('Operating systems use scheduling algorithms');
    expect(ctx.sentence).not.toContain('Memory management');
    expect(ctx.pageNumber).toBe(1);
  });

  it('de-hyphenates line-broken words cleanly', () => {
    const items: PdfTextItemLike[] = [
      { str: 'The team began schedul-', transform: [1, 0, 0, 1, 72, 680], width: 140, height: 12 },
      { str: 'ing the new jobs immediately.', transform: [1, 0, 0, 1, 72, 664], width: 160, height: 12 },
    ];
    const { fullText } = buildColumnAwareBlocks(items, 612);
    expect(fullText).toContain('scheduling');
    expect(fullText).not.toContain('schedul- ing');
  });

  it('estimates lightweight local document subject keywords', () => {
    const subj = estimateDocumentSubject(
      'Operating Systems',
      'Process scheduling starvation deadlock kernel process threads scheduling.'
    );
    expect(subj).toContain('scheduling');
    expect(subj).toContain('process');
  });
});
