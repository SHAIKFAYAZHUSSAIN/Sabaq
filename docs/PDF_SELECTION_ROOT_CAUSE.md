# PDF Text Selection Alignment — Root Cause Report (V3.2.1)

## Exact Root Causes Found in V3.2
1. **Manual span positioning instead of official `pdfjs-dist` `TextLayer` API** (`src/reader/main.tsx` lines 122–147):
   - V3.2 manually created `<span>` elements using `left = tx[4]`, `top = tx[5] - fontHeight`, `fontFamily = 'sans-serif'`, and `width = it.width * scale`.
   - It did **not** apply PDF.js's horizontal glyph scaling (`--scale-x`), font ascent/descent metrics from `textContent.styles`, or `--total-scale-factor`.
   - Because browser `sans-serif` glyph advance widths differ from the PDF's embedded fonts (Helvetica, Times, serif, bold, italic, ligatures), selection highlights started early, stopped short, or spilled into adjacent words—especially after zooming or rotating.
2. **Missing official `pdfjs-dist@6.5.438` `.textLayer` CSS**:
   - The reader used a custom `.r-text-layer` stylesheet instead of the matching official `.textLayer` CSS variables and transform rules (`transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))`).
3. **Single bounding box for floating icon positioning**:
   - Used `range.getBoundingClientRect()` instead of `range.getClientRects()`, which places the floating icon awkwardly on multiline selections.
4. **Missing render revision guard & `textLayer.cancel()`**:
   - Rapid zoom/rotation changes could allow an older async render to overwrite the newer text layer.

## Permanent Fix Applied (V3.2.1)
- Added [src/reader/pdfTextLayer.css](file:///C:/Users/sfaya/Documents/Sabaq/src/reader/pdfTextLayer.css) with the exact official `.textLayer` rules from **`pdfjs-dist@6.5.438`** (`web/pdf_viewer.css`), isolated from Sabaq's `Lora`/`Inter`/Urdu typography.
- Updated [src/reader/main.tsx](file:///C:/Users/sfaya/Documents/Sabaq/src/reader/main.tsx) to use **`new pdfjsLib.TextLayer({ textContentSource: tc, container: tl, viewport })`** + **`await textLayer.render()`** sharing **one single `viewport = page.getViewport({ scale, rotation })`** with the canvas and page wrapper.
- Set `--total-scale-factor` directly from `viewport.scale` and removed all manual span width/position approximations (**zero arbitrary pixel offsets**).
- Added rendering revision IDs (`revRef`) + `textLayer.cancel()` + `renderTask.cancel()`.
- Switched floating **`س`** icon anchoring to **`range.getClientRects()`** (using the last visible line rect).
- Added dev-only diagnostic overlay toggled with `?debugSelection=1` (disabled by default in production).
