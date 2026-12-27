import { toCanvas } from 'html-to-image';
import jsPDF from 'jspdf';

/**
 * Exports a live DOM sheet to a multi-page A4 PDF using the browser's own text
 * shaping engine (via SVG foreignObject in html-to-image).
 *
 * This preserves Bengali conjuncts (juktakkhor) and matras perfectly and works
 * directly inside sandboxed iframes where window.print() is blocked.
 */
export async function exportElementToA4PDF(
  element: HTMLElement,
  filename: string
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if fonts API fails
    }
  }

  const prevWidth = element.style.width;
  const prevMaxWidth = element.style.maxWidth;
  const prevBorder = element.style.border;
  const prevBoxShadow = element.style.boxShadow;
  const prevBorderRadius = element.style.borderRadius;
  const prevPadding = element.style.padding;

  // Snapshot at a crisp fixed A4 desktop width so mobile viewports still generate clean A4 pages
  const targetWidth = Math.max(794, Math.min(element.scrollWidth, 920));
  element.style.width = `${targetWidth}px`;
  element.style.maxWidth = 'none';
  element.style.border = 'none';
  element.style.boxShadow = 'none';
  element.style.borderRadius = '0';
  element.style.padding = '32px';

  let fullCanvas: HTMLCanvasElement;
  try {
    const commonOpts = {
      backgroundColor: '#ffffff',
      pixelRatio: 2,
      cacheBust: false,
      filter: (node: HTMLElement) => {
        if (node?.classList && node.classList.contains('no-print')) return false;
        return true;
      },
    };

    try {
      fullCanvas = await toCanvas(element, commonOpts);
    } catch {
      // Graceful fallback if external stylesheet CORS prevents font embedding
      fullCanvas = await toCanvas(element, { ...commonOpts, skipFonts: true });
    }
  } finally {
    element.style.width = prevWidth;
    element.style.maxWidth = prevMaxWidth;
    element.style.border = prevBorder;
    element.style.boxShadow = prevBoxShadow;
    element.style.borderRadius = prevBorderRadius;
    element.style.padding = prevPadding;
  }

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidthMm = 210;
  const pageHeightMm = 297;
  const marginMm = 10;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = pageHeightMm - marginMm * 2;

  const pxPerMm = fullCanvas.width / contentWidthMm;
  const pageSliceHeightPx = Math.floor(contentHeightMm * pxPerMm);

  let renderedHeightPx = 0;
  let pageIndex = 0;

  while (renderedHeightPx < fullCanvas.height) {
    const remainingPx = fullCanvas.height - renderedHeightPx;
    const sliceHeightPx = Math.min(pageSliceHeightPx, remainingPx);

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = fullCanvas.width;
    sliceCanvas.height = sliceHeightPx;
    const ctx = sliceCanvas.getContext('2d');
    if (!ctx) break;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    ctx.drawImage(
      fullCanvas,
      0,
      renderedHeightPx,
      fullCanvas.width,
      sliceHeightPx,
      0,
      0,
      fullCanvas.width,
      sliceHeightPx
    );

    const imgData = sliceCanvas.toDataURL('image/png');
    const sliceHeightMm = sliceHeightPx / pxPerMm;

    if (pageIndex > 0) {
      pdf.addPage();
    }
    pdf.addImage(imgData, 'PNG', marginMm, marginMm, contentWidthMm, sliceHeightMm, undefined, 'FAST');

    renderedHeightPx += sliceHeightPx;
    pageIndex += 1;
  }

  pdf.save(filename);
}
