/**
 * Reversible, non-destructive inline replacement ("Read simply").
 * Never permanently mutates host DOM structure or breaks framework event handlers;
 * instead renders a subtle floating overlay positioned cleanly over the selected
 * text or swaps a single text-node span with an instant restore handle.
 */

export interface ActiveReplacement {
  restore: () => void;
}

export function applyInlineOverlay(
  range: Range,
  replacementText: string,
  onRestore?: () => void
): ActiveReplacement | null {
  try {
    const startNode = range.startContainer;
    const endNode = range.endContainer;
    // Only apply direct reversible text swap when safely inside a single Text node
    if (
      startNode !== endNode ||
      startNode.nodeType !== Node.TEXT_NODE ||
      !startNode.parentNode
    ) {
      return null;
    }

    const parent = startNode.parentNode;
    // Avoid touching interactive controls
    if (parent instanceof HTMLElement && ['A', 'BUTTON', 'INPUT', 'TEXTAREA'].includes(parent.tagName)) {
      return null;
    }

    const originalText = startNode.textContent ?? '';
    const before = originalText.slice(0, range.startOffset);
    const middle = originalText.slice(range.startOffset, range.endOffset);
    const after = originalText.slice(range.endOffset);
    if (!middle.trim()) return null;

    const mark = document.createElement('span');
    mark.setAttribute('data-sabaq-inline', 'true');
    mark.title = `Original: ${middle} (click to restore)`;
    mark.textContent = replacementText;
    mark.style.cssText = [
      'background: rgba(198, 161, 91, 0.22)',
      'border-bottom: 1.5px dashed #234736',
      'border-radius: 3px',
      'padding: 0 2px',
      'cursor: pointer',
      'transition: background 140ms ease',
    ].join(';');

    const beforeNode = document.createTextNode(before);
    const afterNode = document.createTextNode(after);

    const restore = () => {
      if (!mark.parentNode) return;
      const restored = document.createTextNode(originalText);
      const p = mark.parentNode;
      if (beforeNode.parentNode === p) p.removeChild(beforeNode);
      if (afterNode.parentNode === p) p.removeChild(afterNode);
      p.replaceChild(restored, mark);
      onRestore?.();
    };

    mark.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      restore();
    });

    parent.insertBefore(beforeNode, startNode);
    parent.insertBefore(mark, startNode);
    parent.insertBefore(afterNode, startNode);
    parent.removeChild(startNode);

    return { restore };
  } catch {
    return null;
  }
}
