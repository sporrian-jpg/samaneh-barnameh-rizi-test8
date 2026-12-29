import * as XLSX from 'xlsx';
import { getTodayPersianDate, toPersianDigits } from './formatters';
import { recordUsageDownload } from './usageAnalytics';

export interface ExtractedTableData {
  headers: string[];
  rows: string[][];
  footerRows?: string[][];
}

export interface ExtractedCardSection {
  label: string;
  value: string;
}

const FONT_STACK = "'Vazirmatn FD', 'Vazirmatn', system-ui, -apple-system, sans-serif";
const PRINT_ROOT_ID = 'universal-print-root';
const PRINT_BODY_CLASS = 'universal-print-active';

function cleanCellText(el: Element | null | undefined): string {
  if (!el) return '';
  const clone = el.cloneNode(true) as HTMLElement;
  // Remove hidden/interactive controls that clutter exported data
  clone
    .querySelectorAll(
      'button, svg, input, select, textarea, [data-export-ignore="true"], .print\\:hidden'
    )
    .forEach(node => node.remove());
  return (clone.textContent || '')
    .replace(/\u200B/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .trim();
  return cleaned.slice(0, 80) || 'export';
}

function formatDateSuffix(): string {
  const dateStr = getTodayPersianDate();
  return dateStr.replace(/[\/\\:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'export';
}

export function findPrimaryTable(container: HTMLElement): HTMLTableElement | null {
  if (container.tagName === 'TABLE') return container as HTMLTableElement;
  return container.querySelector('table');
}

export function findPrimaryChartSvg(container: HTMLElement): SVGSVGElement | null {
  if (container.tagName.toLowerCase() === 'svg') {
    return container as unknown as SVGSVGElement;
  }
  const svgs = Array.from(container.querySelectorAll('svg'));
  let best: SVGSVGElement | null = null;
  let bestArea = 0;

  for (const svg of svgs) {
    if (svg.closest('[data-export-ignore="true"]')) continue;
    const rect = svg.getBoundingClientRect();
    let w = rect.width;
    let h = rect.height;
    if (w < 100 || h < 100) {
      const vb = svg.viewBox?.baseVal;
      if (vb && vb.width >= 150 && vb.height >= 100) {
        w = vb.width;
        h = vb.height;
      } else {
        continue;
      }
    }
    const area = w * h;
    if (area >= 150 * 100 && area > bestArea) {
      best = svg;
      bestArea = area;
    }
  }
  return best;
}

async function renderSvgChartToCanvas(
  svg: SVGSVGElement,
  title: string,
  subtitle?: string,
  legendItems?: { label: string; value?: string; color?: string }[]
): Promise<HTMLCanvasElement | null> {
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox?.baseVal;
  const rawW = (vb && vb.width > 0 ? vb.width : rect.width) || 640;
  const rawH = (vb && vb.height > 0 ? vb.height : rect.height) || 320;
  const aspect = rawW / rawH;

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${rawW} ${rawH}`);
  }
  const targetSvgW = Math.min(1100, Math.max(360, Math.round(rawW * (rawW < 360 ? 1.5 : 1))));
  const targetSvgH = Math.round(targetSvgW / aspect);
  clone.setAttribute('width', String(targetSvgW));
  clone.setAttribute('height', String(targetSvgH));
  clone.style.fontFamily = FONT_STACK;

  // Inline basic font-family and text styles so foreign/serialized SVG keeps Vazirmatn FD
  const styleTag = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  styleTag.textContent = `text, tspan { font-family: ${FONT_STACK}; }`;
  clone.insertBefore(styleTag, clone.firstChild);

  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = svgUrl;
    });

    const scale = 2;
    const padX = 28;
    const padY = 24;
    const headerBlockH = subtitle ? 76 : 58;
    const footerNoteH = 34;

    const cleanLegend = (legendItems || []).filter(item => item.label.trim() !== '').slice(0, 28);
    const legendCols = cleanLegend.length > 8 ? 3 : cleanLegend.length > 3 ? 2 : 1;
    const legendRows = cleanLegend.length > 0 ? Math.ceil(cleanLegend.length / legendCols) : 0;
    const legendH = legendRows > 0 ? 18 + legendRows * 24 + 12 : 0;

    const canvasW = Math.max(720, targetSvgW + padX * 2);
    const canvasH = padY + headerBlockH + targetSvgH + 16 + legendH + footerNoteH + padY;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW * scale;
    canvas.height = Math.min(canvasH, 16000) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvasW, 5);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 17px ${FONT_STACK}`;
    ctx.fillText(title || 'نمودار سامانه', canvasW - padX, padY + 18);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 11.5px ${FONT_STACK}`;
    ctx.fillText(
      [subtitle, `تاریخ تهیه: ${toPersianDigits(formatDateSuffix().replace(/-/g, '/'))}`]
        .filter(Boolean)
        .join('  •  '),
      canvasW - padX,
      padY + (subtitle ? 46 : 42)
    );

    const drawX = Math.round((canvasW - targetSvgW) / 2);
    const drawY = padY + headerBlockH;
    ctx.drawImage(img, drawX, drawY, targetSvgW, targetSvgH);

    if (cleanLegend.length > 0) {
      let ly = drawY + targetSvgH + 18;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(padX, ly, canvasW - padX * 2, legendRows * 24 + 14);
      ctx.strokeStyle = '#e2e8f0';
      ctx.strokeRect(padX, ly, canvasW - padX * 2, legendRows * 24 + 14);

      const innerW = canvasW - padX * 2 - 24;
      const colW = innerW / legendCols;
      ctx.font = `600 11px ${FONT_STACK}`;
      cleanLegend.forEach((item, idx) => {
        const row = Math.floor(idx / legendCols);
        const col = idx % legendCols;
        const rightX = canvasW - padX - 12 - col * colW;
        const centerY = ly + 19 + row * 24;
        if (item.color) {
          ctx.fillStyle = item.color;
          ctx.beginPath();
          ctx.arc(rightX - 5, centerY, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#1e293b';
        ctx.textAlign = 'right';
        const txt = item.value ? `${item.label}: ${item.value}` : item.label;
        ctx.fillText(txt.slice(0, 42), rightX - (item.color ? 15 : 0), centerY);
      });
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 10.5px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      'سامانه برنامه‌ریزی نیروی انسانی صنعت نفت',
      canvasW - padX,
      canvasH - padY - 6
    );

    return canvas;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function extractTableData(table: HTMLTableElement): ExtractedTableData | null {
  const readRowCells = (tr: HTMLTableRowElement): string[] => {
    const cells: string[] = [];
    Array.from(tr.children).forEach(child => {
      if (child.tagName !== 'TH' && child.tagName !== 'TD') return;
      const cell = child as HTMLTableCellElement;
      const txt = cleanCellText(cell);
      const colSpan = Math.max(1, Number(cell.colSpan) || 1);
      cells.push(txt);
      for (let i = 1; i < colSpan; i += 1) {
        cells.push('');
      }
    });
    return cells;
  };

  const theadRows = Array.from(table.querySelectorAll('thead tr'));
  const headers = theadRows.length > 0 ? readRowCells(theadRows[theadRows.length - 1] as HTMLTableRowElement) : [];

  const bodyRows = Array.from(table.querySelectorAll('tbody tr')).map(tr =>
    readRowCells(tr as HTMLTableRowElement)
  );
  const footerRows = Array.from(table.querySelectorAll('tfoot tr')).map(tr =>
    readRowCells(tr as HTMLTableRowElement)
  );

  // If no thead, promote first row
  let finalHeaders = headers;
  let finalRows = bodyRows;
  if (finalHeaders.length === 0 && finalRows.length > 0) {
    finalHeaders = finalRows[0];
    finalRows = finalRows.slice(1);
  }

  // Filter out empty trailing/leading checkbox-only columns
  const colCount = Math.max(
    finalHeaders.length,
    ...finalRows.map(r => r.length),
    ...footerRows.map(r => r.length),
    0
  );
  if (colCount === 0 || (finalHeaders.length === 0 && finalRows.length === 0)) {
    return null;
  }

  const keepIndices: number[] = [];
  for (let c = 0; c < colCount; c += 1) {
    const hasHeader = Boolean(finalHeaders[c]?.trim());
    const hasBody = finalRows.some(r => Boolean(r[c]?.trim()));
    const hasFooter = footerRows.some(r => Boolean(r[c]?.trim()));
    if (hasHeader || hasBody || hasFooter) {
      keepIndices.push(c);
    }
  }

  if (keepIndices.length === 0) return null;

  return {
    headers: keepIndices.map(i => finalHeaders[i] || ''),
    rows: finalRows
      .map(r => keepIndices.map(i => r[i] || ''))
      .filter(r => r.some(cell => cell.trim() !== '')),
    footerRows: footerRows
      .map(r => keepIndices.map(i => r[i] || ''))
      .filter(r => r.some(cell => cell.trim() !== ''))
  };
}

function extractTextLines(container: HTMLElement): string[] {
  const lines: string[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.currentNode;
  while (node) {
    const el = node as HTMLElement;
    if (
      el.dataset?.exportIgnore === 'true' ||
      el.tagName === 'BUTTON' ||
      el.tagName === 'SELECT' ||
      el.tagName === 'INPUT' ||
      el.tagName === 'SVG' ||
      el.tagName === 'SCRIPT' ||
      el.tagName === 'STYLE'
    ) {
      node = walker.nextSibling();
      continue;
    }
    const isBlockLeaf =
      ['H1', 'H2', 'H3', 'H4', 'H5', 'P', 'LI', 'TR'].includes(el.tagName) ||
      (el.children.length === 0 && el.textContent?.trim());
    if (isBlockLeaf) {
      const txt = cleanCellText(el);
      if (txt && txt.length >= 2 && lines[lines.length - 1] !== txt) {
        lines.push(txt);
      }
      if (['H1', 'H2', 'H3', 'H4', 'H5', 'P', 'LI', 'TR'].includes(el.tagName)) {
        node = walker.nextSibling();
        continue;
      }
    }
    node = walker.nextNode();
  }
  return lines.slice(0, 120);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const raw = (text || '').trim();
  if (!raw) return [''];
  const words = raw.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Hard-break overly long single token
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportExcelFromElement(
  container: HTMLElement,
  title: string,
  explicitData?: ExtractedTableData
): boolean {
  const table = explicitData ? null : findPrimaryTable(container);
  const data = explicitData || (table ? extractTableData(table) : null);
  if (!data) return false;

  const aoa: string[][] = [];
  if (title) {
    aoa.push([title]);
    aoa.push([`تاریخ تهیه گزارش: ${toPersianDigits(formatDateSuffix().replace(/-/g, '/'))}`]);
    aoa.push([]);
  }
  if (data.headers.length > 0) {
    aoa.push(data.headers);
  }
  for (const row of data.rows) {
    aoa.push(row);
  }
  if (data.footerRows && data.footerRows.length > 0) {
    for (const fRow of data.footerRows) {
      aoa.push(fRow);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{ RTL: true }];
  const colWidths = (data.headers.length > 0 ? data.headers : data.rows[0] || []).map(
    (_, colIdx) => {
      let maxLen = data.headers[colIdx]?.length || 8;
      for (const r of data.rows.slice(0, 200)) {
        const len = r[colIdx]?.length || 0;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(48, Math.max(12, maxLen + 4)) };
    }
  );
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const sheetName = (title || 'گزارش').replace(/[\\/:*?[\]]+/g, ' ').trim().slice(0, 31) || 'گزارش';
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  const fileName = `${sanitizeFileName(title)}_${formatDateSuffix()}.xlsx`;
  XLSX.writeFile(wb, fileName);
  recordUsageDownload(`خروجی اکسل: ${title || 'گزارش'}`, fileName);
  return true;
}

async function renderElementToCanvas(
  container: HTMLElement,
  title: string,
  subtitle?: string,
  explicitData?: ExtractedTableData,
  options?: {
    preferChart?: boolean;
    chartLegend?: { label: string; value?: string; color?: string }[];
  }
): Promise<HTMLCanvasElement | null> {
  try {
    if ('fonts' in document && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // ignore font readiness failures
  }

  const chartSvg = findPrimaryChartSvg(container);
  const table = explicitData ? null : findPrimaryTable(container);

  // If caller explicitly prefers chart SVG, or if there is a chart SVG and no primary table, render the SVG chart
  if (chartSvg && (options?.preferChart || (!explicitData && !table))) {
    const svgCanvas = await renderSvgChartToCanvas(
      chartSvg,
      title,
      subtitle,
      options?.chartLegend
    );
    if (svgCanvas) {
      return svgCanvas;
    }
  }

  const tableData = explicitData || (table ? extractTableData(table) : null);

  const scale = 2;
  const padX = 28;
  const padY = 24;
  const headerBlockH = subtitle ? 76 : 58;
  const footerNoteH = 34;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;

  if (tableData && tableData.headers.length > 0) {
    const colCount = tableData.headers.length;
    const allRows = [...tableData.rows, ...(tableData.footerRows || [])];
    const maxSampleRows = Math.min(allRows.length, 250);
    const renderRows = tableData.rows.slice(0, 250);
    const truncatedCount = tableData.rows.length - renderRows.length;
    const footerRows = tableData.footerRows || [];

    // Compute balanced column widths from text measurement
    mCtx.font = `700 12px ${FONT_STACK}`;
    const rawWidths = tableData.headers.map((h, c) => {
      let w = mCtx.measureText(h || '').width + 24;
      mCtx.font = `500 11.5px ${FONT_STACK}`;
      for (let r = 0; r < maxSampleRows; r += 1) {
        const cell = allRows[r]?.[c] || '';
        const cw = mCtx.measureText(cell).width + 22;
        if (cw > w) w = cw;
      }
      mCtx.font = `700 12px ${FONT_STACK}`;
      return Math.min(260, Math.max(76, w));
    });

    const minTotalW = 760;
    const sumW = rawWidths.reduce((a, b) => a + b, 0);
    const tableW = Math.max(minTotalW, sumW);
    const widthFactor = tableW / sumW;
    const colWidths = rawWidths.map(w => Math.round(w * widthFactor));
    const exactTableW = colWidths.reduce((a, b) => a + b, 0);
    const canvasW = exactTableW + padX * 2;

    // Wrap header & row heights
    const lineH = 18;
    const cellPadV = 9;
    mCtx.font = `700 12px ${FONT_STACK}`;
    const headerLines = tableData.headers.map((h, c) =>
      wrapCanvasText(mCtx, h, Math.max(40, colWidths[c] - 14))
    );
    const headerRowH = Math.max(...headerLines.map(l => l.length), 1) * lineH + cellPadV * 2;

    mCtx.font = `500 11.5px ${FONT_STACK}`;
    const bodyWrapped = renderRows.map(row =>
      row.map((cell, c) => wrapCanvasText(mCtx, cell, Math.max(40, colWidths[c] - 14)))
    );
    const bodyHeights = bodyWrapped.map(
      rowLines => Math.max(...rowLines.map(l => l.length), 1) * lineH + cellPadV * 2
    );

    mCtx.font = `700 11.5px ${FONT_STACK}`;
    const footerWrapped = footerRows.map(row =>
      row.map((cell, c) => wrapCanvasText(mCtx, cell, Math.max(40, colWidths[c] - 14)))
    );
    const footerHeights = footerWrapped.map(
      rowLines => Math.max(...rowLines.map(l => l.length), 1) * lineH + cellPadV * 2
    );

    const totalBodyH =
      bodyHeights.reduce((a, b) => a + b, 0) + footerHeights.reduce((a, b) => a + b, 0);
    const canvasH = padY + headerBlockH + headerRowH + totalBodyH + footerNoteH + padY;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW * scale;
    canvas.height = Math.min(canvasH, 16000) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Header bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvasW, 5);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 17px ${FONT_STACK}`;
    ctx.fillText(title || 'گزارش جدول', canvasW - padX, padY + 18);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 11.5px ${FONT_STACK}`;
    const metaLine = [
      subtitle,
      `تاریخ تهیه: ${toPersianDigits(formatDateSuffix().replace(/-/g, '/'))}`,
      `تعداد ردیف: ${toPersianDigits(tableData.rows.length)}`
    ]
      .filter(Boolean)
      .join('  •  ');
    ctx.fillText(metaLine, canvasW - padX, padY + (subtitle ? 46 : 42));

    let curY = padY + headerBlockH;

    // Draw Header Row (RTL right-to-left)
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(padX, curY, exactTableW, headerRowH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, curY, exactTableW, headerRowH);

    let curX = canvasW - padX;
    ctx.font = `700 12px ${FONT_STACK}`;
    for (let c = 0; c < colCount; c += 1) {
      const cw = colWidths[c];
      const cellLeft = curX - cw;
      if (c > 0) {
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX, curY + headerRowH);
        ctx.stroke();
      }
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = 'center';
      const lines = headerLines[c];
      const startY = curY + (headerRowH - lines.length * lineH) / 2 + lineH / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, cellLeft + cw / 2, startY + idx * lineH);
      });
      curX = cellLeft;
    }
    curY += headerRowH;

    // Draw Body Rows
    ctx.font = `500 11.5px ${FONT_STACK}`;
    bodyWrapped.forEach((rowLines, rIdx) => {
      const rh = bodyHeights[rIdx];
      if (rIdx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(padX, curY, exactTableW, rh);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(padX, curY, exactTableW, rh);

      let rx = canvasW - padX;
      for (let c = 0; c < colCount; c += 1) {
        const cw = colWidths[c];
        const cellLeft = rx - cw;
        if (c > 0) {
          ctx.beginPath();
          ctx.moveTo(rx, curY);
          ctx.lineTo(rx, curY + rh);
          ctx.stroke();
        }
        ctx.fillStyle = c === 0 ? '#0f172a' : '#334155';
        ctx.textAlign = c === 0 ? 'right' : 'center';
        const lines = rowLines[c];
        const startY = curY + (rh - lines.length * lineH) / 2 + lineH / 2;
        const textX = c === 0 ? rx - 8 : cellLeft + cw / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, textX, startY + idx * lineH);
        });
        rx = cellLeft;
      }
      curY += rh;
    });

    // Draw Footer Rows
    ctx.font = `700 11.5px ${FONT_STACK}`;
    footerWrapped.forEach((rowLines, rIdx) => {
      const rh = footerHeights[rIdx];
      ctx.fillStyle = '#eef2ff';
      ctx.fillRect(padX, curY, exactTableW, rh);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(padX, curY, exactTableW, rh);

      let rx = canvasW - padX;
      for (let c = 0; c < colCount; c += 1) {
        const cw = colWidths[c];
        const cellLeft = rx - cw;
        if (c > 0) {
          ctx.beginPath();
          ctx.moveTo(rx, curY);
          ctx.lineTo(rx, curY + rh);
          ctx.stroke();
        }
        ctx.fillStyle = '#1e1b4b';
        ctx.textAlign = c === 0 ? 'right' : 'center';
        const lines = rowLines[c];
        const startY = curY + (rh - lines.length * lineH) / 2 + lineH / 2;
        const textX = c === 0 ? rx - 8 : cellLeft + cw / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, textX, startY + idx * lineH);
        });
        rx = cellLeft;
      }
      curY += rh;
    });

    // Footer watermark
    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 10.5px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    const footText =
      truncatedCount > 0
        ? `سامانه برنامه‌ریزی نیروی انسانی صنعت نفت — نمایش ۲۵۰ ردیف اول (برای مشاهده کل ${toPersianDigits(tableData.rows.length)} ردیف از خروجی اکسل استفاده کنید)`
        : 'سامانه برنامه‌ریزی نیروی انسانی صنعت نفت';
    ctx.fillText(footText, canvasW - padX, curY + 18);

    return canvas;
  }

  // Fallback for non-table info/stats cards
  const lines = extractTextLines(container);
  const canvasW = 900;
  const lineH = 24;
  mCtx.font = `500 13px ${FONT_STACK}`;
  const wrapped: string[] = [];
  for (const l of lines) {
    wrapped.push(...wrapCanvasText(mCtx, l, canvasW - padX * 2 - 24));
  }
  const canvasH = Math.max(240, padY + headerBlockH + wrapped.length * lineH + footerNoteH + padY + 24);
  const canvas = document.createElement('canvas');
  canvas.width = canvasW * scale;
  canvas.height = Math.min(canvasH, 16000) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvasW, 5);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 17px ${FONT_STACK}`;
  ctx.fillText(title || 'خلاصه اطلاعات', canvasW - padX, padY + 18);

  ctx.fillStyle = '#64748b';
  ctx.font = `500 11.5px ${FONT_STACK}`;
  ctx.fillText(
    [subtitle, `تاریخ تهیه: ${toPersianDigits(formatDateSuffix().replace(/-/g, '/'))}`]
      .filter(Boolean)
      .join('  •  '),
    canvasW - padX,
    padY + 42
  );

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(padX, padY + headerBlockH, canvasW - padX * 2, wrapped.length * lineH + 20);
  ctx.strokeStyle = '#e2e8f0';
  ctx.strokeRect(padX, padY + headerBlockH, canvasW - padX * 2, wrapped.length * lineH + 20);

  ctx.fillStyle = '#1e293b';
  ctx.font = `500 13px ${FONT_STACK}`;
  wrapped.forEach((line, idx) => {
    ctx.fillText(line, canvasW - padX - 12, padY + headerBlockH + 20 + idx * lineH);
  });

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 10.5px ${FONT_STACK}`;
  ctx.fillText('سامانه برنامه‌ریزی نیروی انسانی صنعت نفت', canvasW - padX, canvasH - padY - 6);

  return canvas;
}

export async function exportImageFromElement(
  container: HTMLElement,
  title: string,
  subtitle?: string,
  explicitData?: ExtractedTableData,
  options?: {
    preferChart?: boolean;
    chartLegend?: { label: string; value?: string; color?: string }[];
  }
): Promise<boolean> {
  const canvas = await renderElementToCanvas(container, title, subtitle, explicitData, options);
  if (!canvas) return false;
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/png', 1)
  );
  if (!blob) return false;
  downloadBlob(blob, `${sanitizeFileName(title)}_${formatDateSuffix()}.png`);
  return true;
}

export async function exportPdfFromElement(
  container: HTMLElement,
  title: string,
  subtitle?: string,
  explicitData?: ExtractedTableData,
  options?: {
    preferChart?: boolean;
    chartLegend?: { label: string; value?: string; color?: string }[];
  }
): Promise<boolean> {
  const canvas = await renderElementToCanvas(container, title, subtitle, explicitData, options);
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) return false;

  const { jsPDF } = await import('jspdf');
  const isWide = canvas.width / canvas.height > 1.15;
  const doc = new jsPDF({
    orientation: isWide ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 8;
  const usableW = pageW - margin * 2;
  const usableH = pageH - margin * 2;

  const mmPerPx = usableW / canvas.width;
  const totalPdfH = canvas.height * mmPerPx;
  const fileName = `${sanitizeFileName(title)}_${formatDateSuffix()}.pdf`;

  if (totalPdfH <= usableH) {
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', margin, margin, usableW, totalPdfH, undefined, 'FAST');
    doc.save(fileName);
    return true;
  }

  // Multi-page vertical slicing when content is taller than one A4 page
  const sliceHeightPx = Math.max(200, Math.floor(usableH / mmPerPx));
  let srcY = 0;
  let pageIdx = 0;

  while (srcY < canvas.height) {
    const currentSliceH = Math.min(sliceHeightPx, canvas.height - srcY);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = currentSliceH;
    const pCtx = pageCanvas.getContext('2d');
    if (!pCtx) break;
    pCtx.fillStyle = '#ffffff';
    pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    pCtx.drawImage(
      canvas,
      0,
      srcY,
      canvas.width,
      currentSliceH,
      0,
      0,
      canvas.width,
      currentSliceH
    );

    if (pageIdx > 0) doc.addPage();
    const slicePdfH = currentSliceH * mmPerPx;
    doc.addImage(
      pageCanvas.toDataURL('image/png'),
      'PNG',
      margin,
      margin,
      usableW,
      slicePdfH,
      undefined,
      'FAST'
    );

    srcY += currentSliceH;
    pageIdx += 1;
  }

  doc.save(fileName);
  return true;
}

export function printOrPdfFromElement(
  container: HTMLElement,
  title: string,
  subtitle?: string,
  mode: 'print' | 'pdf' = 'print'
): void {
  const existing = document.getElementById(PRINT_ROOT_ID);
  if (existing) existing.remove();

  const printRoot = document.createElement('div');
  printRoot.id = PRINT_ROOT_ID;
  printRoot.dir = 'rtl';

  const header = document.createElement('div');
  header.className = 'universal-print-header';

  const titleEl = document.createElement('div');
  titleEl.className = 'universal-print-title';
  titleEl.textContent = title || 'گزارش سامانه';
  header.appendChild(titleEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'universal-print-meta';
  metaEl.textContent = [
    subtitle,
    `تاریخ تهیه گزارش: ${toPersianDigits(formatDateSuffix().replace(/-/g, '/'))}`,
    'وزارت نفت جمهوری اسلامی ایران — معاونت توسعه مدیریت و سرمایه انسانی'
  ]
    .filter(Boolean)
    .join('  •  ');
  header.appendChild(metaEl);

  const body = document.createElement('div');
  body.className = 'universal-print-body';
  const clone = container.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('[data-export-ignore="true"], button[aria-haspopup="menu"]')
    .forEach(node => node.remove());
  // Expand scrollable inner wrappers so all rows/columns print completely
  clone.querySelectorAll<HTMLElement>('*').forEach(el => {
    const cls = el.className;
    if (typeof cls === 'string' && (cls.includes('max-h-') || cls.includes('overflow-'))) {
      el.style.maxHeight = 'none';
      el.style.overflow = 'visible';
    }
  });
  body.appendChild(clone);

  printRoot.appendChild(header);
  printRoot.appendChild(body);
  document.body.appendChild(printRoot);

  const prevTitle = document.title;
  if (mode === 'pdf' && title) {
    document.title = `${sanitizeFileName(title)}_${formatDateSuffix()}`;
  }
  document.body.classList.add(PRINT_BODY_CLASS);

  const cleanup = () => {
    document.body.classList.remove(PRINT_BODY_CLASS);
    const root = document.getElementById(PRINT_ROOT_ID);
    if (root) root.remove();
    document.title = prevTitle;
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    window.print();
    // Safety cleanup in case browser does not emit afterprint
    window.setTimeout(cleanup, 1200);
  }, 60);
}
