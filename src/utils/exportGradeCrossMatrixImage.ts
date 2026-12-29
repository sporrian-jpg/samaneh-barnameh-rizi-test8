import { Position } from '../types';
import { getTodayPersianDate, normalizePositionGrade, toPersianDigits } from './formatters';

export type MatrixZoneFilter = 'all' | 'same' | 'down' | 'up' | 'over4';

export interface GradeMatrixCellData {
  count: number;
  diff: number;
  status: 'same' | 'down' | 'up';
  isOver4: boolean;
  positions: Position[];
}

export interface GradeMatrixSummaryStats {
  total: number;
  same: number;
  down: number;
  up: number;
  over4: number;
}

export interface GradeCrossMatrixSnapshot {
  title: string;
  subtitle: string;
  rowGrades: string[];
  colGrades: string[];
  cells: Map<string, GradeMatrixCellData>;
  rowStats: Map<string, GradeMatrixSummaryStats>;
  colStats: Map<string, GradeMatrixSummaryStats>;
  unknownPosPositions: Position[];
  unknownPosComparableCount: number;
  unknownPosByPer: Map<string, Position[]>;
  noPersonalTotal: number;
  noPersonalByPos: Map<string, Position[]>;
  unknownPersonalTotal: number;
  unknownPersonalByPos: Map<string, Position[]>;
  comparableTotal: number;
  maxCellCount: number;
  sameCount: number;
  downCount: number;
  upCount: number;
  over4Count: number;
  over4DownCount: number;
  over4UpCount: number;
  gradeRank: Map<string, number>;
  showExtraRows: boolean;
  zoneFilter: MatrixZoneFilter;
}

export interface ExportedMatrixImage {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  fileName: string;
}

const FONT_STACK = "'Vazirmatn FD', 'Vazirmatn', system-ui, -apple-system, sans-serif";

function formatAxisGrade(grade: string): string {
  const norm = normalizePositionGrade(grade);
  if (!norm) return '—';
  return toPersianDigits(norm);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function getZoneCellPalette(
  count: number,
  diff: number,
  maxCount: number
): { bg: string; text: string; bold: boolean; hatch?: string } {
  const ratio = count > 0 && maxCount > 0 ? Math.min(1, Math.log1p(count) / Math.log1p(maxCount)) : 0;
  const isOver4 = Math.abs(diff) > 4;

  if (diff === 0) {
    if (count === 0) return { bg: 'rgba(236, 253, 245, 0.7)', text: '#cbd5e1', bold: false };
    if (ratio > 0.72) return { bg: '#059669', text: '#ffffff', bold: true };
    if (ratio > 0.4) return { bg: 'rgba(52, 211, 153, 0.92)', text: '#022c22', bold: true };
    return { bg: 'rgba(167, 243, 208, 0.92)', text: '#022c22', bold: true };
  }

  if (diff < 0) {
    if (isOver4) {
      if (count === 0) {
        return {
          bg: 'rgba(255, 228, 230, 0.55)',
          text: '#cbd5e1',
          bold: false,
          hatch: 'rgba(225, 29, 72, 0.12)'
        };
      }
      if (ratio > 0.6) return { bg: '#be123c', text: '#ffffff', bold: true };
      if (ratio > 0.3) return { bg: '#f43f5e', text: '#ffffff', bold: true };
      return { bg: '#fda4af', text: '#4c0519', bold: true };
    }
    if (count === 0) return { bg: 'rgba(255, 241, 242, 0.55)', text: '#cbd5e1', bold: false };
    if (ratio > 0.72) return { bg: '#fb7185', text: '#ffffff', bold: true };
    if (ratio > 0.4) return { bg: 'rgba(254, 205, 211, 0.92)', text: '#4c0519', bold: true };
    return { bg: 'rgba(255, 228, 230, 0.92)', text: '#881337', bold: false };
  }

  if (isOver4) {
    if (count === 0) {
      return {
        bg: 'rgba(254, 243, 199, 0.5)',
        text: '#cbd5e1',
        bold: false,
        hatch: 'rgba(217, 119, 6, 0.14)'
      };
    }
    if (ratio > 0.6) return { bg: '#d97706', text: '#ffffff', bold: true };
    if (ratio > 0.3) return { bg: '#fbbf24', text: '#451a03', bold: true };
    return { bg: '#fde68a', text: '#451a03', bold: true };
  }

  if (count === 0) return { bg: 'rgba(240, 249, 255, 0.55)', text: '#cbd5e1', bold: false };
  if (ratio > 0.72) return { bg: '#0ea5e9', text: '#ffffff', bold: true };
  if (ratio > 0.4) return { bg: 'rgba(186, 230, 253, 0.92)', text: '#082f49', bold: true };
  return { bg: 'rgba(224, 242, 254, 0.92)', text: '#0c4a6e', bold: false };
}

function drawHatchPattern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strokeColor: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.5;
  const step = 8;
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + h, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTextRtl(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: 'right' | 'center' | 'left' = 'right'
) {
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

async function ensureFontsReady() {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load(`400 12px "Vazirmatn FD"`),
      document.fonts.load(`600 12px "Vazirmatn FD"`),
      document.fonts.load(`700 14px "Vazirmatn FD"`),
      document.fonts.load(`800 20px "Vazirmatn FD"`)
    ]);
    await document.fonts.ready;
  } catch {
    // Proceed with available system fallback font
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function renderGradeCrossMatrixImage(
  snap: GradeCrossMatrixSnapshot
): Promise<ExportedMatrixImage> {
  await ensureFontsReady();

  const { rowGrades, colGrades } = snap;
  const hasNoPosCol = snap.unknownPosPositions.length > 0;
  const showNoPersonalRow = snap.showExtraRows && snap.noPersonalTotal > 0;
  const showUnknownPersonalRow = snap.showExtraRows && snap.unknownPersonalTotal > 0;

  // Dimensions (logical pixels before 2x DPR scaling)
  const outerPad = 24;
  const cardPadX = 24;
  const rowHeaderW = 132;
  const gradeColW = 54;
  const noPosColW = hasNoPosCol ? 68 : 0;
  const totalColW = 64;
  const sameColW = 58;
  const downColW = 58;
  const over4ColW = 64;

  const tableW =
    rowHeaderW +
    colGrades.length * gradeColW +
    noPosColW +
    totalColW +
    sameColW +
    downColW +
    over4ColW;

  const minCardW = 1120;
  const cardW = Math.max(minCardW, tableW + cardPadX * 2);
  const innerW = cardW - cardPadX * 2;
  const effectiveTableW = innerW;
  const extraSpace = Math.max(0, effectiveTableW - tableW);
  const dynGradeColW = gradeColW + (colGrades.length > 0 ? extraSpace / colGrades.length : 0);

  // Measure subtitle lines cleanly using a scratch context
  const scratch = document.createElement('canvas').getContext('2d');
  let subtitleLines = [snap.subtitle];
  if (scratch) {
    scratch.font = `400 12px ${FONT_STACK}`;
    subtitleLines = wrapTextLines(scratch, snap.subtitle, innerW - 220);
  }

  const headerH = 38 + Math.max(1, subtitleLines.length) * 18 + 22;
  const kpiTopGap = 16;
  const kpiH = 74;
  const legendH = 44;
  const theadH = 46;
  const dataRowH = 34;
  const extraRowH = 32;
  const footerRowH = 30;
  const footerMainRowH = 34;
  const noteH = 40;
  const bottomPad = 16;

  const bodyRowsCount = rowGrades.length;
  const extraRowsCount = (showNoPersonalRow ? 1 : 0) + (showUnknownPersonalRow ? 1 : 0);
  const tableH =
    theadH +
    bodyRowsCount * dataRowH +
    extraRowsCount * extraRowH +
    footerMainRowH +
    footerRowH * 3;

  const cardH = headerH + kpiTopGap + kpiH + legendH + tableH + noteH + bottomPad;
  const totalW = cardW + outerPad * 2;
  const totalH = cardH + outerPad * 2;

  // Keep canvas below browser maximum area while maximizing crispness
  const maxDim = 12000;
  const scale = Math.min(2, maxDim / totalW, maxDim / totalH);

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(totalW * scale);
  canvas.height = Math.ceil(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('مرورگر امکان تولید تصویر را ندارد.');
  }

  ctx.scale(scale, scale);

  // Outer soft background
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, totalW, totalH);

  // White Card container
  const cardX = outerPad;
  const cardY = outerPad;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  const innerRight = cardX + cardW - cardPadX;
  const innerLeft = cardX + cardPadX;
  const todayFa = getTodayPersianDate();

  // 1. Header
  const headerY = cardY;
  // Subtle indigo accent top line
  ctx.save();
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.clip();
  ctx.fillStyle = '#4f46e5';
  ctx.fillRect(cardX, cardY, cardW, 4);
  ctx.restore();

  // Title
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 16px ${FONT_STACK}`;
  drawTextRtl(ctx, snap.title, innerRight, headerY + 30, 'right');

  // Subtitle lines
  ctx.fillStyle = '#64748b';
  ctx.font = `400 12px ${FONT_STACK}`;
  subtitleLines.forEach((line, idx) => {
    drawTextRtl(ctx, line, innerRight, headerY + 52 + idx * 18, 'right');
  });

  // Left-side attribution & date
  ctx.fillStyle = '#334155';
  ctx.font = `700 11px ${FONT_STACK}`;
  drawTextRtl(ctx, 'وزارت نفت جمهوری اسلامی ایران', innerLeft, headerY + 28, 'left');
  ctx.fillStyle = '#64748b';
  ctx.font = `500 11px ${FONT_STACK}`;
  drawTextRtl(
    ctx,
    `تاریخ تهیه تصویر: ${toPersianDigits(todayFa)}`,
    innerLeft,
    headerY + 48,
    'left'
  );

  // Header divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX, headerY + headerH);
  ctx.lineTo(cardX + cardW, headerY + headerH);
  ctx.stroke();

  // 2. KPI Strip
  const kpiY = headerY + headerH + kpiTopGap;
  const kpiGap = 12;
  const kpiW = (innerW - kpiGap * 3) / 4;
  const pct = (count: number) =>
    snap.comparableTotal > 0 ? Math.round((count / snap.comparableTotal) * 1000) / 10 : 0;

  const kpis = [
    {
      label: 'هم‌پایه (Same)',
      value: toPersianDigits(snap.sameCount),
      pctText: `${toPersianDigits(pct(snap.sameCount))}٪`,
      sub: 'قطر اصلی (Δ = ۰)',
      border: '#a7f3d0',
      labelColor: '#064e3b',
      valueColor: '#047857',
      bg: '#ecfdf5',
      active: snap.zoneFilter === 'same'
    },
    {
      label: 'پایه سمت پایین‌تر (Down)',
      value: toPersianDigits(snap.downCount),
      pctText: `${toPersianDigits(pct(snap.downCount))}٪`,
      sub: 'زیر قطر (شخصی > سمت)',
      border: '#fecdd3',
      labelColor: '#881337',
      valueColor: '#be123c',
      bg: '#fff1f2',
      active: snap.zoneFilter === 'down'
    },
    {
      label: 'پایه سمت بالاتر (Up)',
      value: toPersianDigits(snap.upCount),
      pctText: `${toPersianDigits(pct(snap.upCount))}٪`,
      sub: 'بالای قطر (سمت > شخصی)',
      border: '#bae6fd',
      labelColor: '#0c4a6e',
      valueColor: '#0369a1',
      bg: '#f0f9ff',
      active: snap.zoneFilter === 'up'
    },
    {
      label: 'سمت بیش از ۴ پایه بالاتر (Up > ۴)',
      value: toPersianDigits(snap.over4Count),
      pctText: `${toPersianDigits(pct(snap.over4Count))}٪`,
      sub: `سقف مجاز ۴ پایه${snap.over4DownCount > 0 ? ` · Down >۴: ${toPersianDigits(snap.over4DownCount)}` : ''}`,
      border: '#fed7aa',
      labelColor: '#7c2d12',
      valueColor: '#c2410c',
      bg: '#fff7ed',
      active: snap.zoneFilter === 'over4'
    }
  ];

  // Place KPI cards right-to-left
  kpis.forEach((k, idx) => {
    const x = innerRight - kpiW - idx * (kpiW + kpiGap);
    roundRectPath(ctx, x, kpiY, kpiW, kpiH, 12);
    ctx.fillStyle = k.active ? k.bg : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = k.active ? k.valueColor : k.border;
    ctx.lineWidth = k.active ? 1.8 : 1;
    ctx.stroke();

    ctx.fillStyle = k.labelColor;
    ctx.font = `700 11px ${FONT_STACK}`;
    drawTextRtl(ctx, k.label, x + kpiW - 14, kpiY + 21, 'right');

    ctx.fillStyle = k.valueColor;
    ctx.font = `600 11px ${FONT_STACK}`;
    drawTextRtl(ctx, k.pctText, x + 14, kpiY + 21, 'left');

    ctx.fillStyle = k.valueColor;
    ctx.font = `800 20px ${FONT_STACK}`;
    drawTextRtl(ctx, `${k.value} نفر`, x + kpiW - 14, kpiY + 50, 'right');

    ctx.fillStyle = '#64748b';
    ctx.font = `500 10px ${FONT_STACK}`;
    drawTextRtl(ctx, k.sub, x + 14, kpiY + 52, 'left');
  });

  // 3. Legend & Basis bar
  const legendY = kpiY + kpiH;
  const legendCenterY = legendY + legendH / 2 + 2;

  const legendItems = [
    { color: '#34d399', border: '#059669', label: 'Same (Δ = ۰)', textColor: '#334155' },
    { color: '#fecdd3', border: '#fb7185', label: 'Down (۱ تا ۴ پایه)', textColor: '#334155' },
    { color: '#f43f5e', border: '#be123c', label: 'Down بیش از ۴ پایه', textColor: '#9f1239' },
    { color: '#bae6fd', border: '#38bdf8', label: 'Up (۱ تا ۴ پایه)', textColor: '#334155' },
    { color: '#fbbf24', border: '#b45309', label: 'Up بیش از ۴ پایه', textColor: '#78350f' }
  ];

  let cursorX = innerRight;
  ctx.font = `600 11px ${FONT_STACK}`;
  legendItems.forEach(item => {
    const swatch = 11;
    ctx.fillStyle = item.color;
    ctx.fillRect(cursorX - swatch, legendCenterY - swatch / 2, swatch, swatch);
    ctx.strokeStyle = item.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(cursorX - swatch, legendCenterY - swatch / 2, swatch, swatch);
    cursorX -= swatch + 6;
    ctx.fillStyle = item.textColor;
    drawTextRtl(ctx, item.label, cursorX, legendCenterY, 'right');
    cursorX -= ctx.measureText(item.label).width + 18;
  });

  const basisText =
    `مبنای مقایسه: ${toPersianDigits(snap.comparableTotal)} شاغل دارای پایه شخصی` +
    (snap.noPersonalTotal > 0 ? `  ·  بدون پایه شخصی: ${toPersianDigits(snap.noPersonalTotal)}` : '');
  ctx.fillStyle = '#475569';
  ctx.font = `600 11px ${FONT_STACK}`;
  drawTextRtl(ctx, basisText, innerLeft, legendCenterY, 'left');

  // 4. Matrix Table (RTL columns: rightmost is rowHeader)
  const tableX = innerLeft;
  const tableY = legendY + legendH;

  // Build exact X coordinates for each column (left-edge of each column)
  let colCursorRight = innerRight;
  const rowHeaderX = colCursorRight - rowHeaderW;
  colCursorRight = rowHeaderX;

  const gradeCols = colGrades.map(colG => {
    const x = colCursorRight - dynGradeColW;
    colCursorRight = x;
    return { grade: colG, x, w: dynGradeColW };
  });

  let noPosColX = 0;
  if (hasNoPosCol) {
    noPosColX = colCursorRight - noPosColW;
    colCursorRight = noPosColX;
  }

  const totalColX = colCursorRight - totalColW;
  colCursorRight = totalColX;

  const sameColX = colCursorRight - sameColW;
  colCursorRight = sameColX;

  const downColX = colCursorRight - downColW;
  colCursorRight = downColX;

  const over4ColX = colCursorRight - over4ColW;

  // Clip rounded corners for table
  ctx.save();
  roundRectPath(ctx, tableX, tableY, effectiveTableW, tableH, 12);
  ctx.clip();

  // Table header background
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(tableX, tableY, effectiveTableW, theadH);

  // Header corner cell
  ctx.fillStyle = '#3730a3';
  ctx.font = `700 10.5px ${FONT_STACK}`;
  drawTextRtl(ctx, '← پایه سمت (ستون)', rowHeaderX + rowHeaderW - 10, tableY + 15, 'right');
  ctx.fillStyle = '#475569';
  drawTextRtl(ctx, '↓ پایه شخصی (سطر)', rowHeaderX + rowHeaderW - 10, tableY + 32, 'right');

  // Grade column headers
  ctx.fillStyle = '#1e293b';
  ctx.font = `700 11.5px ${FONT_STACK}`;
  gradeCols.forEach(c => {
    drawTextRtl(ctx, formatAxisGrade(c.grade), c.x + c.w / 2, tableY + theadH / 2, 'center');
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x, tableY);
    ctx.lineTo(c.x, tableY + theadH);
    ctx.stroke();
  });

  if (hasNoPosCol) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.fillRect(noPosColX, tableY, noPosColW, theadH);
    ctx.fillStyle = '#334155';
    ctx.font = `700 10.5px ${FONT_STACK}`;
    drawTextRtl(ctx, 'بدون پایه', noPosColX + noPosColW / 2, tableY + theadH / 2, 'center');
  }

  // Summary header cells
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(totalColX, tableY, totalColW, theadH);
  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(sameColX, tableY, sameColW, theadH);
  ctx.fillStyle = '#fff1f2';
  ctx.fillRect(downColX, tableY, downColW, theadH);
  ctx.fillStyle = '#fff7ed';
  ctx.fillRect(over4ColX, tableY, over4ColW, theadH);

  ctx.font = `700 10.5px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  drawTextRtl(ctx, 'جمع', totalColX + totalColW / 2, tableY + theadH / 2, 'center');
  ctx.fillStyle = '#065f46';
  drawTextRtl(ctx, 'Same', sameColX + sameColW / 2, tableY + theadH / 2, 'center');
  ctx.fillStyle = '#9f1239';
  drawTextRtl(ctx, 'Down', downColX + downColW / 2, tableY + theadH / 2, 'center');
  ctx.fillStyle = '#7c2d12';
  drawTextRtl(ctx, '>۴ پایه', over4ColX + over4ColW / 2, tableY + theadH / 2, 'center');

  // Header vertical dividers
  const drawVLine = (x: number, y1: number, y2: number, color = '#cbd5e1', width = 1) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
  };
  const drawHLine = (x1: number, x2: number, y: number, color = '#e2e8f0', width = 1) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
  };

  drawVLine(rowHeaderX, tableY, tableY + theadH, '#94a3b8', 2);
  if (hasNoPosCol) drawVLine(noPosColX, tableY, tableY + theadH, '#cbd5e1', 1);
  drawVLine(totalColX + totalColW, tableY, tableY + theadH, '#94a3b8', 2);
  drawVLine(totalColX, tableY, tableY + theadH, '#cbd5e1', 1);
  drawVLine(sameColX, tableY, tableY + theadH, '#cbd5e1', 1);
  drawVLine(downColX, tableY, tableY + theadH, '#cbd5e1', 1);
  drawHLine(tableX, tableX + effectiveTableW, tableY + theadH, '#94a3b8', 2);

  // Body rows
  let curY = tableY + theadH;

  // Store boundary edges to stroke ON TOP of cells so lines are crisp
  const boundarySegments: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];

  rowGrades.forEach((rowG, rIdx) => {
    const perRank = snap.gradeRank.get(rowG) ?? 0;
    const rs = snap.rowStats.get(rowG) || { total: 0, same: 0, down: 0, up: 0, over4: 0 };
    const prevRowRank = rIdx > 0 ? snap.gradeRank.get(rowGrades[rIdx - 1]) : undefined;
    const nextRowRank =
      rIdx < rowGrades.length - 1 ? snap.gradeRank.get(rowGrades[rIdx + 1]) : undefined;

    // Row label
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(rowHeaderX, curY, rowHeaderW, dataRowH);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 11px ${FONT_STACK}`;
    drawTextRtl(
      ctx,
      `شخصی ${formatAxisGrade(rowG)}`,
      rowHeaderX + rowHeaderW - 10,
      curY + dataRowH / 2,
      'right'
    );

    // Matrix cells
    gradeCols.forEach((col, cIdx) => {
      const posRank = snap.gradeRank.get(col.grade) ?? 0;
      const diff = posRank - perRank;
      const cell = snap.cells.get(`${rowG}__${col.grade}`);
      const count = cell?.count || 0;
      const isOver4 = Math.abs(diff) > 4;
      const cellStatus = diff === 0 ? 'same' : diff < 0 ? 'down' : 'up';

      const matchesZone =
        snap.zoneFilter === 'all' ||
        (snap.zoneFilter === 'over4' ? cellStatus === 'up' && isOver4 : cellStatus === snap.zoneFilter);
      const isDimmed = snap.zoneFilter !== 'all' && !matchesZone;

      const palette = getZoneCellPalette(count, diff, snap.maxCellCount);

      ctx.save();
      if (isDimmed) ctx.globalAlpha = 0.25;
      ctx.fillStyle = palette.bg;
      ctx.fillRect(col.x, curY, col.w, dataRowH);
      if (palette.hatch) {
        drawHatchPattern(ctx, col.x, curY, col.w, dataRowH, palette.hatch);
      }

      if (count > 0) {
        ctx.fillStyle = palette.text;
        ctx.font = `${palette.bold ? 700 : 600} 11px ${FONT_STACK}`;
        drawTextRtl(ctx, toPersianDigits(count), col.x + col.w / 2, curY + dataRowH / 2, 'center');
        if (isOver4) {
          ctx.beginPath();
          ctx.arc(col.x + 7, curY + 7, 3, 0, Math.PI * 2);
          ctx.fillStyle = diff < 0 ? '#9f1239' : '#92400e';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else if (diff === 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = `700 12px ${FONT_STACK}`;
        drawTextRtl(ctx, '·', col.x + col.w / 2, curY + dataRowH / 2, 'center');
      }
      ctx.restore();

      // Grid dividers
      drawVLine(col.x, curY, curY + dataRowH, 'rgba(203, 213, 225, 0.75)', 1);

      // ±4 boundary lines
      const prevColRank = cIdx > 0 ? snap.gradeRank.get(colGrades[cIdx - 1]) : undefined;
      const nextColRank =
        cIdx < colGrades.length - 1 ? snap.gradeRank.get(colGrades[cIdx + 1]) : undefined;

      if (diff < -4 && prevRowRank !== undefined && posRank - prevRowRank >= -4) {
        boundarySegments.push({
          x1: col.x,
          y1: curY,
          x2: col.x + col.w,
          y2: curY,
          color: '#e11d48'
        });
      }
      if (diff < -4 && nextColRank !== undefined && nextColRank - perRank >= -4) {
        boundarySegments.push({
          x1: col.x,
          y1: curY,
          x2: col.x,
          y2: curY + dataRowH,
          color: '#e11d48'
        });
      }
      if (diff > 4 && nextRowRank !== undefined && posRank - nextRowRank <= 4) {
        boundarySegments.push({
          x1: col.x,
          y1: curY + dataRowH,
          x2: col.x + col.w,
          y2: curY + dataRowH,
          color: '#d97706'
        });
      }
      if (diff > 4 && prevColRank !== undefined && prevColRank - perRank <= 4) {
        boundarySegments.push({
          x1: col.x + col.w,
          y1: curY,
          x2: col.x + col.w,
          y2: curY + dataRowH,
          color: '#d97706'
        });
      }
    });

    if (hasNoPosCol) {
      const noPosCount = snap.unknownPosByPer.get(rowG)?.length || 0;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.fillRect(noPosColX, curY, noPosColW, dataRowH);
      ctx.fillStyle = noPosCount > 0 ? '#1e293b' : '#cbd5e1';
      ctx.font = `${noPosCount > 0 ? 600 : 400} 11px ${FONT_STACK}`;
      drawTextRtl(
        ctx,
        noPosCount > 0 ? toPersianDigits(noPosCount) : '—',
        noPosColX + noPosColW / 2,
        curY + dataRowH / 2,
        'center'
      );
      drawVLine(noPosColX, curY, curY + dataRowH, '#cbd5e1', 1);
    }

    // Row summary cells
    ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
    ctx.fillRect(totalColX, curY, totalColW, dataRowH);
    ctx.fillStyle = 'rgba(236, 253, 245, 0.45)';
    ctx.fillRect(sameColX, curY, sameColW, dataRowH);
    ctx.fillStyle = 'rgba(255, 241, 242, 0.45)';
    ctx.fillRect(downColX, curY, downColW, dataRowH);
    ctx.fillStyle = 'rgba(255, 247, 237, 0.45)';
    ctx.fillRect(over4ColX, curY, over4ColW, dataRowH);

    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillStyle = '#0f172a';
    drawTextRtl(
      ctx,
      rs.total > 0 ? toPersianDigits(rs.total) : '—',
      totalColX + totalColW / 2,
      curY + dataRowH / 2,
      'center'
    );
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillStyle = '#047857';
    drawTextRtl(
      ctx,
      rs.same > 0 ? toPersianDigits(rs.same) : '—',
      sameColX + sameColW / 2,
      curY + dataRowH / 2,
      'center'
    );
    ctx.fillStyle = '#be123c';
    drawTextRtl(
      ctx,
      rs.down > 0 ? toPersianDigits(rs.down) : '—',
      downColX + downColW / 2,
      curY + dataRowH / 2,
      'center'
    );
    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillStyle = '#9a3412';
    drawTextRtl(
      ctx,
      rs.over4 > 0 ? toPersianDigits(rs.over4) : '—',
      over4ColX + over4ColW / 2,
      curY + dataRowH / 2,
      'center'
    );

    drawVLine(rowHeaderX, curY, curY + dataRowH, '#94a3b8', 2);
    drawVLine(totalColX + totalColW, curY, curY + dataRowH, '#94a3b8', 2);
    drawVLine(totalColX, curY, curY + dataRowH, '#e2e8f0', 1);
    drawVLine(sameColX, curY, curY + dataRowH, '#e2e8f0', 1);
    drawVLine(downColX, curY, curY + dataRowH, '#e2e8f0', 1);
    drawHLine(tableX, tableX + effectiveTableW, curY + dataRowH, '#e2e8f0', 1);

    curY += dataRowH;
  });

  // Stroke ±4 boundaries on top
  ctx.save();
  ctx.lineWidth = 2.2;
  boundarySegments.forEach(seg => {
    ctx.strokeStyle = seg.color;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
  });
  ctx.restore();

  // Extra non-comparable rows
  const drawExtraRow = (
    label: string,
    byPos: Map<string, Position[]>,
    unknownPosKey: string,
    rowTotal: number,
    noteText: string,
    bg: string,
    headerBg: string,
    textColor: string,
    drawTopStrong: boolean
  ) => {
    if (drawTopStrong) {
      drawHLine(tableX, tableX + effectiveTableW, curY, '#94a3b8', 2);
    }
    ctx.fillStyle = bg;
    ctx.fillRect(tableX, curY, effectiveTableW, extraRowH);
    ctx.fillStyle = headerBg;
    ctx.fillRect(rowHeaderX, curY, rowHeaderW, extraRowH);

    ctx.fillStyle = textColor;
    ctx.font = `700 10.5px ${FONT_STACK}`;
    drawTextRtl(ctx, label, rowHeaderX + rowHeaderW - 10, curY + extraRowH / 2, 'right');

    gradeCols.forEach(col => {
      const cnt = byPos.get(col.grade)?.length || 0;
      ctx.fillStyle = cnt > 0 ? textColor : '#cbd5e1';
      ctx.font = `${cnt > 0 ? 600 : 400} 10.5px ${FONT_STACK}`;
      drawTextRtl(
        ctx,
        cnt > 0 ? toPersianDigits(cnt) : '—',
        col.x + col.w / 2,
        curY + extraRowH / 2,
        'center'
      );
      drawVLine(col.x, curY, curY + extraRowH, '#e2e8f0', 1);
    });

    if (hasNoPosCol) {
      const cnt = snap.unknownPosByPer.get(unknownPosKey)?.length || 0;
      ctx.fillStyle = cnt > 0 ? textColor : '#cbd5e1';
      ctx.font = `${cnt > 0 ? 600 : 400} 10.5px ${FONT_STACK}`;
      drawTextRtl(
        ctx,
        cnt > 0 ? toPersianDigits(cnt) : '—',
        noPosColX + noPosColW / 2,
        curY + extraRowH / 2,
        'center'
      );
      drawVLine(noPosColX, curY, curY + extraRowH, '#cbd5e1', 1);
    }

    ctx.fillStyle = textColor;
    ctx.font = `700 11px ${FONT_STACK}`;
    drawTextRtl(ctx, toPersianDigits(rowTotal), totalColX + totalColW / 2, curY + extraRowH / 2, 'center');

    const spanW = sameColW + downColW + over4ColW;
    ctx.font = `600 10px ${FONT_STACK}`;
    drawTextRtl(ctx, noteText, over4ColX + spanW / 2, curY + extraRowH / 2, 'center');

    drawVLine(rowHeaderX, curY, curY + extraRowH, '#94a3b8', 2);
    drawVLine(totalColX + totalColW, curY, curY + extraRowH, '#94a3b8', 2);
    drawVLine(totalColX, curY, curY + extraRowH, '#cbd5e1', 1);
    drawHLine(tableX, tableX + effectiveTableW, curY + extraRowH, '#cbd5e1', 1);

    curY += extraRowH;
  };

  if (showNoPersonalRow) {
    drawExtraRow(
      'بدون پایه شخصی',
      snap.noPersonalByPos,
      '__NO_PERSONAL__',
      snap.noPersonalTotal,
      'خارج از مقایسه هم‌پایگی',
      '#fffbeb',
      '#fef3c7',
      '#78350f',
      true
    );
  }
  if (showUnknownPersonalRow) {
    drawExtraRow(
      'پایه شخصی نامشخص',
      snap.unknownPersonalByPos,
      '__UNKNOWN_PERSONAL__',
      snap.unknownPersonalTotal,
      'فاقد ثبت پایه شخصی',
      '#f8fafc',
      '#f1f5f9',
      '#475569',
      !showNoPersonalRow
    );
  }

  // Footer Row 1: Totals
  drawHLine(tableX, tableX + effectiveTableW, curY, '#94a3b8', 2);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(tableX, curY, effectiveTableW, footerMainRowH);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 10.5px ${FONT_STACK}`;
  drawTextRtl(ctx, 'جمع پایه سمت', rowHeaderX + rowHeaderW - 10, curY + footerMainRowH / 2, 'right');

  gradeCols.forEach(col => {
    const val = snap.colStats.get(col.grade)?.total || 0;
    ctx.fillStyle = val > 0 ? '#0f172a' : '#94a3b8';
    ctx.font = `700 11px ${FONT_STACK}`;
    drawTextRtl(
      ctx,
      val > 0 ? toPersianDigits(val) : '—',
      col.x + col.w / 2,
      curY + footerMainRowH / 2,
      'center'
    );
    drawVLine(col.x, curY, curY + footerMainRowH, '#cbd5e1', 1);
  });

  if (hasNoPosCol) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(noPosColX, curY, noPosColW, footerMainRowH);
    ctx.fillStyle = '#1e293b';
    ctx.font = `700 11px ${FONT_STACK}`;
    drawTextRtl(
      ctx,
      toPersianDigits(snap.unknownPosComparableCount),
      noPosColX + noPosColW / 2,
      curY + footerMainRowH / 2,
      'center'
    );
    drawVLine(noPosColX, curY, curY + footerMainRowH, '#cbd5e1', 1);
  }

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(totalColX, curY, totalColW, footerMainRowH);
  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(sameColX, curY, sameColW, footerMainRowH);
  ctx.fillStyle = '#fff1f2';
  ctx.fillRect(downColX, curY, downColW, footerMainRowH);
  ctx.fillStyle = '#fff7ed';
  ctx.fillRect(over4ColX, curY, over4ColW, footerMainRowH);

  ctx.font = `700 11px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  drawTextRtl(
    ctx,
    toPersianDigits(snap.comparableTotal + snap.unknownPosComparableCount),
    totalColX + totalColW / 2,
    curY + footerMainRowH / 2,
    'center'
  );
  ctx.fillStyle = '#065f46';
  drawTextRtl(ctx, toPersianDigits(snap.sameCount), sameColX + sameColW / 2, curY + footerMainRowH / 2, 'center');
  ctx.fillStyle = '#9f1239';
  drawTextRtl(ctx, toPersianDigits(snap.downCount), downColX + downColW / 2, curY + footerMainRowH / 2, 'center');
  ctx.fillStyle = '#7c2d12';
  drawTextRtl(ctx, toPersianDigits(snap.over4Count), over4ColX + over4ColW / 2, curY + footerMainRowH / 2, 'center');

  drawVLine(rowHeaderX, curY, curY + footerMainRowH, '#94a3b8', 2);
  drawVLine(totalColX + totalColW, curY, curY + footerMainRowH, '#94a3b8', 2);
  drawVLine(totalColX, curY, curY + footerMainRowH, '#cbd5e1', 1);
  drawVLine(sameColX, curY, curY + footerMainRowH, '#cbd5e1', 1);
  drawVLine(downColX, curY, curY + footerMainRowH, '#cbd5e1', 1);
  drawHLine(tableX, tableX + effectiveTableW, curY + footerMainRowH, '#cbd5e1', 1);
  curY += footerMainRowH;

  // Footer Summary Rows (Same / Down / >4)
  const summaryFooterRows: {
    label: string;
    field: 'same' | 'down' | 'over4';
    bg: string;
    labelBg: string;
    textColor: string;
    summaryText: string;
  }[] = [
    {
      label: 'تعداد Same',
      field: 'same',
      bg: 'rgba(236, 253, 245, 0.55)',
      labelBg: '#ecfdf5',
      textColor: '#065f46',
      summaryText: `${toPersianDigits(pct(snap.sameCount))}٪ هم‌پایه`
    },
    {
      label: 'تعداد Down',
      field: 'down',
      bg: 'rgba(255, 241, 242, 0.55)',
      labelBg: '#fff1f2',
      textColor: '#9f1239',
      summaryText: `${toPersianDigits(pct(snap.downCount))}٪ Down Grade`
    },
    {
      label: 'سمت >۴ پایه بالاتر',
      field: 'over4',
      bg: 'rgba(255, 247, 237, 0.6)',
      labelBg: '#fff7ed',
      textColor: '#7c2d12',
      summaryText: `${toPersianDigits(pct(snap.over4Count))}٪ Up > ۴`
    }
  ];

  const rightSummarySpanW = totalColW + sameColW + downColW + over4ColW;

  summaryFooterRows.forEach((r, idx) => {
    ctx.fillStyle = r.bg;
    ctx.fillRect(tableX, curY, effectiveTableW, footerRowH);
    ctx.fillStyle = r.labelBg;
    ctx.fillRect(rowHeaderX, curY, rowHeaderW, footerRowH);

    ctx.fillStyle = r.textColor;
    ctx.font = `700 10px ${FONT_STACK}`;
    drawTextRtl(ctx, r.label, rowHeaderX + rowHeaderW - 10, curY + footerRowH / 2, 'right');

    gradeCols.forEach(col => {
      const val = snap.colStats.get(col.grade)?.[r.field] || 0;
      ctx.fillStyle = val > 0 ? r.textColor : '#cbd5e1';
      ctx.font = `${val > 0 ? 700 : 400} 10px ${FONT_STACK}`;
      drawTextRtl(
        ctx,
        val > 0 ? toPersianDigits(val) : '—',
        col.x + col.w / 2,
        curY + footerRowH / 2,
        'center'
      );
      drawVLine(col.x, curY, curY + footerRowH, '#e2e8f0', 1);
    });

    if (hasNoPosCol) {
      ctx.fillStyle = '#94a3b8';
      drawTextRtl(ctx, '—', noPosColX + noPosColW / 2, curY + footerRowH / 2, 'center');
      drawVLine(noPosColX, curY, curY + footerRowH, '#e2e8f0', 1);
    }

    ctx.fillStyle = r.textColor;
    ctx.font = `700 10.5px ${FONT_STACK}`;
    drawTextRtl(
      ctx,
      r.summaryText,
      over4ColX + rightSummarySpanW / 2,
      curY + footerRowH / 2,
      'center'
    );

    drawVLine(rowHeaderX, curY, curY + footerRowH, '#94a3b8', 2);
    drawVLine(totalColX + totalColW, curY, curY + footerRowH, '#94a3b8', 2);
    if (idx < summaryFooterRows.length - 1) {
      drawHLine(tableX, tableX + effectiveTableW, curY + footerRowH, '#e2e8f0', 1);
    }
    curY += footerRowH;
  });

  ctx.restore();

  // Outer table border
  roundRectPath(ctx, tableX, tableY, effectiveTableW, tableH, 12);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 5. Footer Reconciliation Note
  const noteCenterY = tableY + tableH + noteH / 2 + 2;
  ctx.fillStyle = '#64748b';
  ctx.font = `500 10.5px ${FONT_STACK}`;
  drawTextRtl(
    ctx,
    'فاصله پایه‌ها بر اساس ترتیب رسمی صنعت نفت (۰۱ تا ۱۷ و سپس A، B، C، D، OD) محاسبه شده است. خطوط مرزی رنگی، حد اختلاف ±۴ پایه را جدا می‌کنند.',
    innerRight,
    noteCenterY,
    'right'
  );
  if (snap.unknownPosPositions.length > 0) {
    drawTextRtl(
      ctx,
      `شاغلین با پایه سمت نامشخص: ${toPersianDigits(snap.unknownPosPositions.length)} نفر`,
      innerLeft,
      noteCenterY,
      'left'
    );
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => {
      if (b) resolve(b);
      else reject(new Error('تبدیل بوم به تصویر با خطا مواجه شد.'));
    }, 'image/png');
  });

  const dataUrl = canvas.toDataURL('image/png');
  const safeDate = todayFa.replace(/[^\d]/g, '-');
  const fileName = `grade-cross-matrix-${safeDate || Date.now()}.png`;

  return {
    dataUrl,
    blob,
    width: canvas.width,
    height: canvas.height,
    fileName
  };
}
