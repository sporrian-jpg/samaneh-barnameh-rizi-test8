import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportActionsMenu } from './ExportActionsMenu';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  Loader2,
  TrendingDown,
  TrendingUp,
  X
} from 'lucide-react';
import {
  ALL_GRADE_ORDER,
  COMPANIES,
  Position,
  hasPersonalGrade
} from '../types';
import {
  formatPositionGrade,
  normalizePersonalGradeForEmployment,
  normalizePositionGrade,
  toPersianDigits
} from '../utils/formatters';
import {
  ExportedMatrixImage,
  renderGradeCrossMatrixImage
} from '../utils/exportGradeCrossMatrixImage';

type MatrixZoneFilter = 'all' | 'same' | 'down' | 'up' | 'over4';

interface CellData {
  count: number;
  diff: number; // posRank - perRank
  status: 'same' | 'down' | 'up';
  isOver4: boolean;
  positions: Position[];
}

interface SelectedInspection {
  mode: 'cell' | 'zone';
  title: string;
  subtitle: string;
  positions: Position[];
}

interface GradeCrossMatrixProps {
  positions: Position[];
  isUsingRealData?: boolean;
  onSelectPosition?: (pos: Position) => void;
  title?: string;
  subtitle?: string;
}

const GRADE_RANK = new Map<string, number>(
  ALL_GRADE_ORDER.map((g, idx) => [g, idx])
);

function formatAxisGrade(grade: string): string {
  const norm = normalizePositionGrade(grade);
  if (!norm) return '—';
  return toPersianDigits(norm);
}

function getZoneCellClasses(
  cell: CellData | undefined,
  diff: number,
  maxCount: number,
  isHighlightedZone: boolean,
  isDimmed: boolean,
  isCrosshair: boolean,
  isSelected: boolean
): string {
  const count = cell?.count || 0;
  const ratio = count > 0 && maxCount > 0 ? Math.min(1, Math.log1p(count) / Math.log1p(maxCount)) : 0;
  const isOver4 = Math.abs(diff) > 4;

  let bg = '';
  let text = 'text-slate-300';

  if (diff === 0) {
    if (count === 0) {
      bg = 'bg-emerald-50/60';
    } else if (ratio > 0.72) {
      bg = 'bg-emerald-600';
      text = 'text-white font-extrabold';
    } else if (ratio > 0.4) {
      bg = 'bg-emerald-400/90';
      text = 'text-emerald-950 font-extrabold';
    } else {
      bg = 'bg-emerald-200/90';
      text = 'text-emerald-950 font-bold';
    }
  } else if (diff < 0) {
    // Down Grade (پایه سمت پایین‌تر از پایه شخصی)
    if (isOver4) {
      if (count === 0) {
        bg = 'bg-rose-100/55 bg-[repeating-linear-gradient(135deg,rgba(225,29,72,0.08)_0px,rgba(225,29,72,0.08)_3px,transparent_3px,transparent_7px)]';
      } else if (ratio > 0.6) {
        bg = 'bg-rose-700';
        text = 'text-white font-extrabold';
      } else if (ratio > 0.3) {
        bg = 'bg-rose-500';
        text = 'text-white font-bold';
      } else {
        bg = 'bg-rose-300';
        text = 'text-rose-950 font-extrabold';
      }
    } else {
      if (count === 0) {
        bg = 'bg-rose-50/45';
      } else if (ratio > 0.72) {
        bg = 'bg-rose-400';
        text = 'text-white font-bold';
      } else if (ratio > 0.4) {
        bg = 'bg-rose-200/90';
        text = 'text-rose-950 font-bold';
      } else {
        bg = 'bg-rose-100/90';
        text = 'text-rose-900 font-semibold';
      }
    }
  } else {
    // Up Grade (پایه سمت بالاتر از پایه شخصی)
    if (isOver4) {
      if (count === 0) {
        bg = 'bg-amber-100/50 bg-[repeating-linear-gradient(135deg,rgba(217,119,6,0.09)_0px,rgba(217,119,6,0.09)_3px,transparent_3px,transparent_7px)]';
      } else if (ratio > 0.6) {
        bg = 'bg-amber-600';
        text = 'text-white font-extrabold';
      } else if (ratio > 0.3) {
        bg = 'bg-amber-400';
        text = 'text-amber-950 font-extrabold';
      } else {
        bg = 'bg-amber-200';
        text = 'text-amber-950 font-bold';
      }
    } else {
      if (count === 0) {
        bg = 'bg-sky-50/45';
      } else if (ratio > 0.72) {
        bg = 'bg-sky-500';
        text = 'text-white font-bold';
      } else if (ratio > 0.4) {
        bg = 'bg-sky-200/90';
        text = 'text-sky-950 font-bold';
      } else {
        bg = 'bg-sky-100/90';
        text = 'text-sky-900 font-semibold';
      }
    }
  }

  const dimCls = isDimmed ? 'opacity-20 grayscale-[45%]' : 'opacity-100';
  const crossCls = isCrosshair && !isSelected ? 'brightness-[0.94] ring-1 ring-inset ring-slate-400/70' : '';
  const focusCls = isSelected
    ? 'ring-2 ring-inset ring-slate-900 z-10'
    : isHighlightedZone && count > 0
    ? 'ring-1 ring-inset ring-slate-700/35'
    : '';
  const cursorCls = count > 0 ? 'cursor-pointer hover:brightness-95' : 'cursor-default';

  return `${bg} ${text} ${dimCls} ${crossCls} ${focusCls} ${cursorCls} transition-all duration-100`;
}

export const GradeCrossMatrix: React.FC<GradeCrossMatrixProps> = ({
  positions,
  isUsingRealData = false,
  onSelectPosition,
  title = 'ماتریس توزیع پایه سمت (ستون) در برابر پایه شخصی شاغل (سطر)',
  subtitle = 'نمایش توزیع متقاطع پایه‌های سازمانی و شخصی شاغلین، شامل تفکیک هم‌پایه (Same)، پایه سمت پایین‌تر (Down)، پایه سمت بالاتر (Up) و اختلاف بیش از ۴ پایه.'
}) => {
  const [zoneFilter, setZoneFilter] = useState<MatrixZoneFilter>('all');
  const [showAllGrades, setShowAllGrades] = useState(false);
  const [showExtraRows, setShowExtraRows] = useState(true);
  const [hoveredCell, setHoveredCell] = useState<{ row: string; col: string } | null>(null);
  const [selectedInspection, setSelectedInspection] = useState<SelectedInspection | null>(null);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [exportedImage, setExportedImage] = useState<ExportedMatrixImage | null>(null);
  const [imageCopied, setImageCopied] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  useEffect(() => {
    if (!exportedImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportedImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportedImage]);

  const matrix = useMemo(() => {
    const resolveDirectPersonalGrade = (pos: Position): string => {
      const direct = normalizePositionGrade(pos.occupantPersonalGrade);
      return direct && GRADE_RANK.has(direct) ? direct : '';
    };

    const targetRecords = positions.filter(
      p => p.occupancyStatus === 'دارای شاغل' || Boolean(resolveDirectPersonalGrade(p))
    );
    const cells = new Map<string, CellData>();
    const activePosGradesSet = new Set<string>();
    const activePerGradesSet = new Set<string>();

    const noPersonalByPos = new Map<string, Position[]>();
    const unknownPersonalByPos = new Map<string, Position[]>();
    const unknownPosByPer = new Map<string, Position[]>();
    const unknownPosPositions: Position[] = [];
    let unknownPosComparableCount = 0;

    const pushUnknownPos = (key: string, pos: Position) => {
      const list = unknownPosByPer.get(key) || [];
      list.push(pos);
      unknownPosByPer.set(key, list);
      unknownPosPositions.push(pos);
    };

    const samePositions: Position[] = [];
    const downPositions: Position[] = [];
    const upPositions: Position[] = [];
    const over4DownPositions: Position[] = [];
    const over4UpPositions: Position[] = [];

    let noPersonalTotal = 0;
    let unknownPersonalTotal = 0;
    let comparableTotal = 0;
    let maxCellCount = 0;

    for (let i = 0; i < targetRecords.length; i += 1) {
      const p = targetRecords[i];
      const empType = (p.employmentType || '').trim();
      const posGradeRaw = normalizePositionGrade(p.grade);
      const posGrade = posGradeRaw && GRADE_RANK.has(posGradeRaw) ? posGradeRaw : '';
      const posRank = posGrade ? GRADE_RANK.get(posGrade) : undefined;

      // Prioritize exact «پایه شخصی» value from the uploaded file without discarding it
      // when employmentType is missing, non-standard, or outside a narrow sub-range.
      let perGrade = resolveDirectPersonalGrade(p);

      if (!perGrade) {
        if (!empType || !hasPersonalGrade(empType)) {
          noPersonalTotal += 1;
          if (posRank !== undefined) {
            activePosGradesSet.add(posGrade);
            const list = noPersonalByPos.get(posGrade) || [];
            list.push(p);
            noPersonalByPos.set(posGrade, list);
          } else {
            pushUnknownPos('__NO_PERSONAL__', p);
          }
          continue;
        }

        if (!isUsingRealData) {
          const fallback = normalizePersonalGradeForEmployment(p.grade, empType);
          if (fallback && GRADE_RANK.has(fallback)) {
            perGrade = fallback;
          }
        }
      }

      const perRank = perGrade ? GRADE_RANK.get(perGrade) : undefined;

      if (perRank === undefined) {
        unknownPersonalTotal += 1;
        if (posRank !== undefined) {
          activePosGradesSet.add(posGrade);
          const list = unknownPersonalByPos.get(posGrade) || [];
          list.push(p);
          unknownPersonalByPos.set(posGrade, list);
        } else {
          pushUnknownPos('__UNKNOWN_PERSONAL__', p);
        }
        continue;
      }

      if (posRank === undefined) {
        activePerGradesSet.add(perGrade);
        pushUnknownPos(perGrade, p);
        unknownPosComparableCount += 1;
        continue;
      }

      activePosGradesSet.add(posGrade);
      activePerGradesSet.add(perGrade);

      const diff = posRank - perRank;
      const status: 'same' | 'down' | 'up' = diff === 0 ? 'same' : diff < 0 ? 'down' : 'up';
      const isOver4 = Math.abs(diff) > 4;
      const key = `${perGrade}__${posGrade}`;

      let cell = cells.get(key);
      if (!cell) {
        cell = { count: 0, diff, status, isOver4, positions: [] };
        cells.set(key, cell);
      }
      cell.count += 1;
      cell.positions.push(p);
      if (cell.count > maxCellCount) maxCellCount = cell.count;

      comparableTotal += 1;
      if (status === 'same') {
        samePositions.push(p);
      } else if (status === 'down') {
        downPositions.push(p);
        if (isOver4) over4DownPositions.push(p);
      } else {
        upPositions.push(p);
        if (isOver4) over4UpPositions.push(p);
      }
    }

    const defaultFallbackGrades = ['02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17'];
    const activePosGrades = ALL_GRADE_ORDER.filter(g => activePosGradesSet.has(g));
    const activePerGrades = ALL_GRADE_ORDER.filter(g => activePerGradesSet.has(g));

    const colGrades = showAllGrades
      ? ALL_GRADE_ORDER.filter(g => g !== '01' || activePosGradesSet.has('01'))
      : activePosGrades.length > 0
      ? activePosGrades
      : defaultFallbackGrades;

    const rowGrades = showAllGrades
      ? [...ALL_GRADE_ORDER]
      : activePerGrades.length > 0
      ? activePerGrades
      : defaultFallbackGrades;

    // Per-row & per-column summaries
    const rowStats = new Map<string, { total: number; same: number; down: number; up: number; over4: number }>();
    const colStats = new Map<string, { total: number; same: number; down: number; up: number; over4: number }>();

    rowGrades.forEach(g => {
      rowStats.set(g, { total: 0, same: 0, down: 0, up: 0, over4: 0 });
    });
    colGrades.forEach(g => {
      colStats.set(g, { total: 0, same: 0, down: 0, up: 0, over4: 0 });
    });

    cells.forEach((cell, key) => {
      const [perG, posG] = key.split('__');
      const rs = rowStats.get(perG);
      const cs = colStats.get(posG);
      if (rs) {
        rs.total += cell.count;
        if (cell.status === 'same') rs.same += cell.count;
        else if (cell.status === 'down') rs.down += cell.count;
        else rs.up += cell.count;
        if (cell.status === 'up' && cell.isOver4) rs.over4 += cell.count;
      }
      if (cs) {
        cs.total += cell.count;
        if (cell.status === 'same') cs.same += cell.count;
        else if (cell.status === 'down') cs.down += cell.count;
        else cs.up += cell.count;
        if (cell.status === 'up' && cell.isOver4) cs.over4 += cell.count;
      }
    });

    // Include «بدون پایه» positions inside each personal-grade row total so row sums match visible columns
    unknownPosByPer.forEach((list, key) => {
      const rs = rowStats.get(key);
      if (rs) {
        rs.total += list.length;
      }
    });

    const over4Positions = [...over4UpPositions];

    return {
      occupiedTotal: targetRecords.length,
      comparableTotal,
      noPersonalTotal,
      unknownPersonalTotal,
      unknownPosPositions,
      unknownPosComparableCount,
      unknownPosByPer,
      noPersonalByPos,
      unknownPersonalByPos,
      cells,
      rowGrades,
      colGrades,
      rowStats,
      colStats,
      maxCellCount,
      samePositions,
      downPositions,
      upPositions,
      over4Positions,
      over4DownPositions,
      over4UpPositions
    };
  }, [positions, isUsingRealData, showAllGrades]);

  const pct = (count: number) => {
    if (matrix.comparableTotal <= 0) return 0;
    return Math.round((count / matrix.comparableTotal) * 1000) / 10;
  };

  const toggleZoneFilter = (zone: MatrixZoneFilter) => {
    setZoneFilter(prev => (prev === zone ? 'all' : zone));
  };

  const hoveredInfo = useMemo(() => {
    if (!hoveredCell) return null;
    const perRank = GRADE_RANK.get(hoveredCell.row);
    const posRank = GRADE_RANK.get(hoveredCell.col);
    if (perRank === undefined || posRank === undefined) return null;
    const diff = posRank - perRank;
    const cell = matrix.cells.get(`${hoveredCell.row}__${hoveredCell.col}`);
    return {
      row: hoveredCell.row,
      col: hoveredCell.col,
      count: cell?.count || 0,
      diff,
      absDiff: Math.abs(diff),
      status: diff === 0 ? 'same' : diff < 0 ? 'down' : 'up',
      isOver4: Math.abs(diff) > 4
    };
  }, [hoveredCell, matrix.cells]);

  const handleExportCsv = () => {
    const hasNoPosCol = matrix.unknownPosPositions.length > 0;
    const header = [
      'پایه شخصی (سطر) / پایه سمت (ستون)',
      ...colGrades.map(g => `سمت ${g}`),
      ...(hasNoPosCol ? ['سمت بدون پایه'] : []),
      'جمع کل',
      'Same Grade',
      'Down Grade',
      'Up Grade',
      'سمت بیش از ۴ پایه بالاتر (Up > 4)'
    ];
    const rows: string[][] = [header];

    rowGrades.forEach(rowG => {
      const rs = matrix.rowStats.get(rowG) || { total: 0, same: 0, down: 0, up: 0, over4: 0 };
      const line = [
        `شخصی ${rowG}`,
        ...colGrades.map(colG => String(matrix.cells.get(`${rowG}__${colG}`)?.count || 0)),
        ...(hasNoPosCol ? [String(matrix.unknownPosByPer.get(rowG)?.length || 0)] : []),
        String(rs.total),
        String(rs.same),
        String(rs.down),
        String(rs.up),
        String(rs.over4)
      ];
      rows.push(line);
    });

    if (matrix.noPersonalTotal > 0) {
      rows.push([
        'بدون پایه شخصی',
        ...colGrades.map(colG => String(matrix.noPersonalByPos.get(colG)?.length || 0)),
        ...(hasNoPosCol ? [String(matrix.unknownPosByPer.get('__NO_PERSONAL__')?.length || 0)] : []),
        String(matrix.noPersonalTotal),
        '0',
        '0',
        '0',
        '0'
      ]);
    }

    if (matrix.unknownPersonalTotal > 0) {
      rows.push([
        'پایه شخصی نامشخص',
        ...colGrades.map(colG => String(matrix.unknownPersonalByPos.get(colG)?.length || 0)),
        ...(hasNoPosCol ? [String(matrix.unknownPosByPer.get('__UNKNOWN_PERSONAL__')?.length || 0)] : []),
        String(matrix.unknownPersonalTotal),
        '0',
        '0',
        '0',
        '0'
      ]);
    }

    rows.push([
      'جمع کل پایه سمت (دارای پایه شخصی)',
      ...colGrades.map(colG => String(matrix.colStats.get(colG)?.total || 0)),
      ...(hasNoPosCol ? [String(matrix.unknownPosComparableCount)] : []),
      String(matrix.comparableTotal + matrix.unknownPosComparableCount),
      String(matrix.samePositions.length),
      String(matrix.downPositions.length),
      String(matrix.upPositions.length),
      String(matrix.over4Positions.length)
    ]);

    const bom = '\uFEFF';
    const csv = bom + rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `grade-matrix-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const triggerImageDownload = (img: ExportedMatrixImage) => {
    const url = URL.createObjectURL(img.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = img.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportImage = async () => {
    if (isExportingImage) return;
    setIsExportingImage(true);
    setImageError(null);
    setImageCopied(false);
    try {
      const result = await renderGradeCrossMatrixImage({
        title,
        subtitle,
        rowGrades,
        colGrades,
        cells: matrix.cells,
        rowStats: matrix.rowStats,
        colStats: matrix.colStats,
        unknownPosPositions: matrix.unknownPosPositions,
        unknownPosComparableCount: matrix.unknownPosComparableCount,
        unknownPosByPer: matrix.unknownPosByPer,
        noPersonalTotal: matrix.noPersonalTotal,
        noPersonalByPos: matrix.noPersonalByPos,
        unknownPersonalTotal: matrix.unknownPersonalTotal,
        unknownPersonalByPos: matrix.unknownPersonalByPos,
        comparableTotal: matrix.comparableTotal,
        maxCellCount: matrix.maxCellCount,
        sameCount: matrix.samePositions.length,
        downCount: matrix.downPositions.length,
        upCount: matrix.upPositions.length,
        over4Count: matrix.over4Positions.length,
        over4DownCount: matrix.over4DownPositions.length,
        over4UpCount: matrix.over4UpPositions.length,
        gradeRank: GRADE_RANK,
        showExtraRows,
        zoneFilter
      });
      setExportedImage(result);
      triggerImageDownload(result);
    } catch {
      setImageError('خطا در تولید تصویر جدول. لطفاً دوباره تلاش کنید.');
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleCopyImage = async () => {
    if (!exportedImage) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        setImageError('مرورگر از کپی مستقیم تصویر پشتیبانی نمی‌کند؛ از دکمه دانلود یا کلیک راست روی تصویر استفاده کنید.');
        return;
      }
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': exportedImage.blob })
      ]);
      setImageCopied(true);
      setImageError(null);
      window.setTimeout(() => setImageCopied(false), 2500);
    } catch {
      setImageError('کپی خودکار تصویر توسط مرورگر مجاز نبود؛ روی تصویر کلیک راست کرده و گزینه Copy Image یا Save Image را بزنید.');
    }
  };

  const handleOpenCell = (rowG: string, colG: string) => {
    const cell = matrix.cells.get(`${rowG}__${colG}`);
    if (!cell || cell.count === 0) return;
    const label =
      cell.status === 'same'
        ? 'هم‌پایه (Same Grade)'
        : cell.status === 'down'
        ? `پایه سمت پایین‌تر (Down Grade · اختلاف ${toPersianDigits(Math.abs(cell.diff))} پایه)`
        : `پایه سمت بالاتر (Up Grade · اختلاف ${toPersianDigits(Math.abs(cell.diff))} پایه)`;
    setSelectedInspection({
      mode: 'cell',
      title: `پایه شخصی ${formatAxisGrade(rowG)} × پایه سمت ${formatAxisGrade(colG)}`,
      subtitle: `${label}${cell.isOver4 ? ' · بیش از ۴ پایه اختلاف' : ''} — ${toPersianDigits(cell.count)} نفر`,
      positions: cell.positions
    });
  };

  const handleOpenZoneList = (zone: Exclude<MatrixZoneFilter, 'all'>) => {
    const list =
      zone === 'same'
        ? matrix.samePositions
        : zone === 'down'
        ? matrix.downPositions
        : zone === 'up'
        ? matrix.upPositions
        : matrix.over4Positions;
    if (list.length === 0) return;
    const titleMap = {
      same: 'فهرست افراد هم‌پایه (Same Grade)',
      down: 'فهرست افراد با پایه سمت پایین‌تر (Down Grade)',
      up: 'فهرست افراد با پایه سمت بالاتر (Up Grade)',
      over4: 'فهرست انتصابات با پایه سمت بیش از ۴ پایه بالاتر از پایه شخصی (Up > 4)'
    };
    const subMap = {
      same: `${toPersianDigits(list.length)} نفر (${toPersianDigits(pct(list.length))}٪ از شاغلین دارای پایه شخصی)`,
      down: `${toPersianDigits(list.length)} نفر (${toPersianDigits(pct(list.length))}٪) — شامل ${toPersianDigits(matrix.over4DownPositions.length)} نفر با اختلاف بیش از ۴ پایه`,
      up: `${toPersianDigits(list.length)} نفر (${toPersianDigits(pct(list.length))}٪) — شامل ${toPersianDigits(matrix.over4UpPositions.length)} نفر با اختلاف بیش از ۴ پایه`,
      over4: `${toPersianDigits(list.length)} نفر (${toPersianDigits(pct(list.length))}٪) — پایه سمت بیش از ۴ پایه بالاتر از پایه شخصی شاغل`
    };
    setSelectedInspection({
      mode: 'zone',
      title: titleMap[zone],
      subtitle: subMap[zone],
      positions: list
    });
  };

  const { rowGrades, colGrades } = matrix;
  const matrixCardRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={matrixCardRef}
      data-export-managed="true"
      className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden text-right"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden shrink-0">
          <button
            type="button"
            onClick={() => setShowAllGrades(prev => !prev)}
            className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              showAllGrades
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {showAllGrades ? 'فقط پایه‌های دارای داده' : 'نمایش همه پایه‌ها (۰۱ تا OD)'}
          </button>

          {matrix.noPersonalTotal > 0 && (
            <button
              type="button"
              onClick={() => setShowExtraRows(prev => !prev)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                showExtraRows
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showExtraRows ? 'مخفی کردن ردیف بدون پایه' : `نمایش بدون پایه (${toPersianDigits(matrix.noPersonalTotal)})`}
            </button>
          )}

          <ExportActionsMenu
            title={title}
            subtitle={subtitle}
            targetRef={matrixCardRef}
            onExportImage={handleExportImage}
            onExportExcel={handleExportCsv}
            hasExcel
            label={isExportingImage ? 'در حال ساخت تصویر...' : 'خروجی'}
            size="xs"
            variant="light"
          />
        </div>
      </div>

      {!exportedImage && imageError && (
        <div className="mx-5 mt-3 px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2 print:hidden">
          <span>{imageError}</span>
          <button
            type="button"
            onClick={() => setImageError(null)}
            className="text-amber-800 hover:text-amber-950 p-0.5 cursor-pointer"
            aria-label="بستن پیام خطا"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip (Clickable Highlight Filters) */}
      <div className="px-5 pt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => toggleZoneFilter('same')}
          className={`text-right rounded-xl border p-3 transition-all cursor-pointer ${
            zoneFilter === 'same'
              ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
              : 'bg-white border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>هم‌پایه (<span dir="ltr" className="font-sans">Same</span>)</span>
            </span>
            <span className="text-[10px] font-vazir-fd font-semibold text-emerald-700">
              {toPersianDigits(pct(matrix.samePositions.length))}٪
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold font-vazir-fd tabular-nums text-emerald-700">
              {toPersianDigits(matrix.samePositions.length)}
              <span className="text-xs font-medium text-slate-500 mr-1">نفر</span>
            </span>
            <span className="text-[10px] text-slate-500">قطر اصلی (Δ = ۰)</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleZoneFilter('down')}
          className={`text-right rounded-xl border p-3 transition-all cursor-pointer ${
            zoneFilter === 'down'
              ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20'
              : 'bg-white border-rose-200/80 hover:border-rose-400 hover:bg-rose-50/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-rose-900 flex items-center gap-1.5">
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>پایه سمت پایین‌تر (<span dir="ltr" className="font-sans">Down</span>)</span>
            </span>
            <span className="text-[10px] font-vazir-fd font-semibold text-rose-700">
              {toPersianDigits(pct(matrix.downPositions.length))}٪
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold font-vazir-fd tabular-nums text-rose-700">
              {toPersianDigits(matrix.downPositions.length)}
              <span className="text-xs font-medium text-slate-500 mr-1">نفر</span>
            </span>
            <span className="text-[10px] text-slate-500">زیر قطر (شخصی &gt; سمت)</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleZoneFilter('up')}
          className={`text-right rounded-xl border p-3 transition-all cursor-pointer ${
            zoneFilter === 'up'
              ? 'bg-sky-50 border-sky-500 ring-2 ring-sky-500/20'
              : 'bg-white border-sky-200/80 hover:border-sky-400 hover:bg-sky-50/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-sky-900 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>پایه سمت بالاتر (<span dir="ltr" className="font-sans">Up</span>)</span>
            </span>
            <span className="text-[10px] font-vazir-fd font-semibold text-sky-700">
              {toPersianDigits(pct(matrix.upPositions.length))}٪
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold font-vazir-fd tabular-nums text-sky-700">
              {toPersianDigits(matrix.upPositions.length)}
              <span className="text-xs font-medium text-slate-500 mr-1">نفر</span>
            </span>
            <span className="text-[10px] text-slate-500">بالای قطر (سمت &gt; شخصی)</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleZoneFilter('over4')}
          className={`text-right rounded-xl border p-3 transition-all cursor-pointer ${
            zoneFilter === 'over4'
              ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/20'
              : 'bg-white border-orange-200/90 hover:border-orange-400 hover:bg-orange-50/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-orange-950 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span>سمت بیش از ۴ پایه بالاتر (Up &gt; ۴)</span>
            </span>
            <span className="text-[10px] font-vazir-fd font-semibold text-orange-700">
              {toPersianDigits(pct(matrix.over4Positions.length))}٪
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold font-vazir-fd tabular-nums text-orange-700">
              {toPersianDigits(matrix.over4Positions.length)}
              <span className="text-xs font-medium text-slate-500 mr-1">نفر</span>
            </span>
            <span className="text-[10px] font-vazir-fd tabular-nums text-slate-600">
              سقف مجاز ۴ پایه
              {matrix.over4DownPositions.length > 0 && (
                <span className="text-slate-400"> · Down &gt;۴: {toPersianDigits(matrix.over4DownPositions.length)}</span>
              )}
            </span>
          </div>
        </button>
      </div>

      {/* Live Info Bar & Legend */}
      <div className="px-5 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-400 border border-emerald-600/40" />
            <span>Same (Δ = ۰)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-200 border border-rose-400/60" />
            <span>Down (۱ تا ۴ پایه)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-500 border-t-2 border-l-2 border-rose-700" />
            <span className="font-semibold text-rose-800">Down بیش از ۴ پایه</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-sky-200 border border-sky-400/60" />
            <span>Up (۱ تا ۴ پایه)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-400 border-b-2 border-r-2 border-amber-700" />
            <span className="font-semibold text-amber-900">Up بیش از ۴ پایه</span>
          </span>
          {zoneFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setZoneFilter('all')}
              className="text-indigo-700 font-semibold hover:underline cursor-pointer"
            >
              نمایش همه نواحی
            </button>
          )}
        </div>

        <div className="min-h-[24px] flex items-center gap-2 font-vazir-fd tabular-nums">
          {hoveredInfo ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
              <span>
                شخصی <strong className="text-slate-950">{formatAxisGrade(hoveredInfo.row)}</strong>
              </span>
              <span className="text-slate-400">×</span>
              <span>
                سمت <strong className="text-slate-950">{formatAxisGrade(hoveredInfo.col)}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-bold">
                {toPersianDigits(hoveredInfo.count)} نفر
              </span>
              <span className="text-slate-300">|</span>
              <span
                className={
                  hoveredInfo.status === 'same'
                    ? 'text-emerald-700 font-bold'
                    : hoveredInfo.status === 'down'
                    ? 'text-rose-700 font-bold'
                    : hoveredInfo.isOver4
                    ? 'text-amber-800 font-bold'
                    : 'text-sky-700 font-bold'
                }
              >
                {hoveredInfo.status === 'same'
                  ? 'Same (Δ = ۰)'
                  : `${hoveredInfo.status === 'down' ? 'Down' : 'Up'} (اختلاف ${toPersianDigits(hoveredInfo.absDiff)} پایه${hoveredInfo.isOver4 ? ' · بیش از ۴!' : ''})`}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-slate-500">
              <span>
                مبنای مقایسه: <strong className="text-slate-700">{toPersianDigits(matrix.comparableTotal)}</strong> شاغل دارای پایه شخصی
                {matrix.noPersonalTotal > 0 && ` · بدون پایه شخصی: ${toPersianDigits(matrix.noPersonalTotal)}`}
              </span>
              {matrix.over4Positions.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOpenZoneList('over4')}
                  className="text-orange-700 font-bold hover:underline cursor-pointer print:hidden"
                >
                  مشاهده لیست Up &gt; ۴
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Matrix Table */}
      <div className="px-5 pb-4">
        <div
          className="overflow-x-auto rounded-xl border border-slate-300/90 bg-white"
          onMouseLeave={() => setHoveredCell(null)}
        >
          <table className="w-full border-collapse text-center font-vazir-fd tabular-nums text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="sticky right-0 z-20 bg-slate-100 border-b-2 border-l-2 border-slate-300 px-2.5 py-2 text-right font-sans text-[10px] font-bold text-slate-700 whitespace-nowrap min-w-[116px]">
                  <div className="flex flex-col leading-tight">
                    <span className="text-indigo-800">← پایه سمت (ستون)</span>
                    <span className="text-slate-600 mt-0.5">↓ پایه شخصی (سطر)</span>
                  </div>
                </th>
                {colGrades.map(colG => {
                  const isColHover = hoveredCell?.col === colG;
                  return (
                    <th
                      key={colG}
                      className={`border-b-2 border-l border-slate-300/80 px-1 py-2 font-bold min-w-[34px] sm:min-w-[38px] whitespace-nowrap transition-colors ${
                        isColHover ? 'bg-indigo-100 text-indigo-900' : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {formatAxisGrade(colG)}
                    </th>
                  );
                })}
                {matrix.unknownPosPositions.length > 0 && (
                  <th
                    className="border-b-2 border-l border-slate-300 bg-slate-200/80 px-1.5 py-2 font-sans text-[10px] font-bold text-slate-700 whitespace-nowrap"
                    title="سمت‌های فاقد پایه سمت ثبت‌شده"
                  >
                    بدون پایه
                  </th>
                )}
                <th className="border-b-2 border-r-2 border-l border-slate-300 bg-slate-100 px-2 py-2 font-sans text-[10px] font-bold text-slate-800 whitespace-nowrap">
                  جمع
                </th>
                <th className="border-b-2 border-l border-slate-300 bg-emerald-50 px-1.5 py-2 font-sans text-[10px] font-bold text-emerald-800 whitespace-nowrap">
                  Same
                </th>
                <th className="border-b-2 border-l border-slate-300 bg-rose-50 px-1.5 py-2 font-sans text-[10px] font-bold text-rose-800 whitespace-nowrap">
                  Down
                </th>
                <th
                  className="border-b-2 border-slate-300 bg-orange-50 px-1.5 py-2 font-sans text-[10px] font-bold text-orange-900 whitespace-nowrap"
                  title="انتصاباتی که پایه سمت تحت تصدی بیش از ۴ پایه بالاتر از پایه شخصی شاغل است (Up > 4)"
                >
                  <div className="flex flex-col items-center leading-tight">
                    <span>&gt;۴ پایه</span>
                    <span className="text-[9px] font-semibold text-orange-700">Up</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {rowGrades.map((rowG, rIdx) => {
                const perRank = GRADE_RANK.get(rowG) ?? 0;
                const rs = matrix.rowStats.get(rowG) || { total: 0, same: 0, down: 0, up: 0, over4: 0 };
                const isRowHover = hoveredCell?.row === rowG;
                const prevRowRank = rIdx > 0 ? GRADE_RANK.get(rowGrades[rIdx - 1]) : undefined;
                const nextRowRank = rIdx < rowGrades.length - 1 ? GRADE_RANK.get(rowGrades[rIdx + 1]) : undefined;

                return (
                  <tr key={rowG} className="group">
                    <th
                      className={`sticky right-0 z-10 border-b border-l-2 border-slate-300 px-2.5 py-1.5 text-right font-bold whitespace-nowrap transition-colors ${
                        isRowHover ? 'bg-indigo-100 text-indigo-900' : 'bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span className="font-sans text-[10px] font-medium text-slate-500 ml-1">شخصی</span>
                      <span>{formatAxisGrade(rowG)}</span>
                    </th>

                    {colGrades.map((colG, cIdx) => {
                      const posRank = GRADE_RANK.get(colG) ?? 0;
                      const diff = posRank - perRank;
                      const cell = matrix.cells.get(`${rowG}__${colG}`);
                      const isOver4 = Math.abs(diff) > 4;
                      const cellStatus = diff === 0 ? 'same' : diff < 0 ? 'down' : 'up';

                      const matchesZone =
                        zoneFilter === 'all' ||
                        (zoneFilter === 'over4' ? cellStatus === 'up' && isOver4 : cellStatus === zoneFilter);
                      const isDimmed = zoneFilter !== 'all' && !matchesZone;
                      const isCrosshair = hoveredCell?.row === rowG || hoveredCell?.col === colG;
                      const isSelected =
                        selectedInspection?.mode === 'cell' &&
                        selectedInspection.title === `پایه شخصی ${formatAxisGrade(rowG)} × پایه سمت ${formatAxisGrade(colG)}`;

                      // Compute exact >4 boundary edges between visible adjacent cells in RTL
                      const prevColRank = cIdx > 0 ? GRADE_RANK.get(colGrades[cIdx - 1]) : undefined;
                      const nextColRank = cIdx < colGrades.length - 1 ? GRADE_RANK.get(colGrades[cIdx + 1]) : undefined;

                      const isDownOver4TopEdge =
                        diff < -4 && prevRowRank !== undefined && posRank - prevRowRank >= -4;
                      const isDownOver4LeftEdge =
                        diff < -4 && nextColRank !== undefined && nextColRank - perRank >= -4;

                      const isUpOver4BottomEdge =
                        diff > 4 && nextRowRank !== undefined && posRank - nextRowRank <= 4;
                      const isUpOver4RightEdge =
                        diff > 4 && prevColRank !== undefined && prevColRank - perRank <= 4;

                      const edgeBorderCls = [
                        isDownOver4TopEdge ? 'border-t-2 border-t-rose-600' : 'border-t-0',
                        isDownOver4LeftEdge ? 'border-l-2 border-l-rose-600' : 'border-l border-l-slate-200/80',
                        isUpOver4BottomEdge ? 'border-b-2 border-b-amber-600' : 'border-b border-b-slate-200/80',
                        isUpOver4RightEdge ? 'border-r-2 border-r-amber-600' : 'border-r-0'
                      ].join(' ');

                      const cls = getZoneCellClasses(
                        cell,
                        diff,
                        matrix.maxCellCount,
                        zoneFilter !== 'all' && matchesZone,
                        isDimmed,
                        isCrosshair,
                        isSelected
                      );

                      return (
                        <td
                          key={colG}
                          onMouseEnter={() => setHoveredCell({ row: rowG, col: colG })}
                          onClick={() => handleOpenCell(rowG, colG)}
                          title={`پایه شخصی ${formatAxisGrade(rowG)} × پایه سمت ${formatAxisGrade(colG)}: ${toPersianDigits(cell?.count || 0)} نفر (${cellStatus === 'same' ? 'Same' : `${cellStatus === 'down' ? 'Down' : 'Up'} · اختلاف ${toPersianDigits(Math.abs(diff))} پایه`}${isOver4 ? ' · بیش از ۴ پایه' : ''})`}
                          className={`relative h-8 min-w-[34px] sm:min-w-[38px] px-1 ${edgeBorderCls} ${cls}`}
                        >
                          {cell && cell.count > 0 ? (
                            <span className="leading-none">{toPersianDigits(cell.count)}</span>
                          ) : (
                            <span className="text-[10px] leading-none">
                              {diff === 0 ? '·' : ''}
                            </span>
                          )}
                          {isOver4 && cell && cell.count > 0 && (
                            <span
                              className={`absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full ${
                                diff < 0 ? 'bg-rose-800 ring-1 ring-white' : 'bg-amber-800 ring-1 ring-white'
                              }`}
                            />
                          )}
                        </td>
                      );
                    })}

                    {matrix.unknownPosPositions.length > 0 && (() => {
                      const noPosList = matrix.unknownPosByPer.get(rowG) || [];
                      return (
                        <td
                          onClick={() => {
                            if (noPosList.length === 0) return;
                            setSelectedInspection({
                              mode: 'cell',
                              title: `پایه شخصی ${formatAxisGrade(rowG)} × سمت بدون پایه`,
                              subtitle: `خارج از مقایسه هم‌پایگی به دلیل نبود پایه سمت — ${toPersianDigits(noPosList.length)} نفر`,
                              positions: noPosList
                            });
                          }}
                          className={`border-b border-l border-slate-200 bg-slate-50/70 px-1 py-1.5 ${
                            noPosList.length > 0
                              ? 'font-semibold text-slate-800 cursor-pointer hover:bg-slate-200/70'
                              : 'text-slate-300'
                          }`}
                        >
                          {noPosList.length > 0 ? toPersianDigits(noPosList.length) : '—'}
                        </td>
                      );
                    })()}
                    <td className="border-b border-r-2 border-l border-slate-300 bg-slate-50/90 px-2 py-1.5 font-bold text-slate-900">
                      {rs.total > 0 ? toPersianDigits(rs.total) : '—'}
                    </td>
                    <td className="border-b border-l border-slate-200 bg-emerald-50/40 px-1.5 py-1.5 font-semibold text-emerald-700">
                      {rs.same > 0 ? toPersianDigits(rs.same) : '—'}
                    </td>
                    <td className="border-b border-l border-slate-200 bg-rose-50/40 px-1.5 py-1.5 font-semibold text-rose-700">
                      {rs.down > 0 ? toPersianDigits(rs.down) : '—'}
                    </td>
                    <td className="border-b border-slate-200 bg-orange-50/40 px-1.5 py-1.5 font-bold text-orange-800">
                      {rs.over4 > 0 ? toPersianDigits(rs.over4) : '—'}
                    </td>
                  </tr>
                );
              })}

              {/* Extra non-comparable rows (without personal grade / missing) */}
              {showExtraRows && matrix.noPersonalTotal > 0 && (
                <tr className="bg-amber-50/40 border-t-2 border-slate-300">
                  <th className="sticky right-0 z-10 bg-amber-50 border-b border-l-2 border-slate-300 px-2.5 py-1.5 text-right font-sans text-[10px] font-bold text-amber-900 whitespace-nowrap">
                    بدون پایه شخصی
                  </th>
                  {colGrades.map(colG => {
                    const list = matrix.noPersonalByPos.get(colG) || [];
                    return (
                      <td
                        key={colG}
                        onClick={() => {
                          if (list.length === 0) return;
                          setSelectedInspection({
                            mode: 'cell',
                            title: `بدون پایه شخصی × پایه سمت ${formatAxisGrade(colG)}`,
                            subtitle: `پیمانی / قرارداد مدت معین / غیررسمی — ${toPersianDigits(list.length)} نفر`,
                            positions: list
                          });
                        }}
                        className={`border-b border-l border-slate-200 px-1 py-1.5 ${
                          list.length > 0
                            ? 'font-semibold text-amber-900 cursor-pointer hover:bg-amber-100/70'
                            : 'text-slate-300'
                        }`}
                      >
                        {list.length > 0 ? toPersianDigits(list.length) : '—'}
                      </td>
                    );
                  })}
                  {matrix.unknownPosPositions.length > 0 && (() => {
                    const noPosList = matrix.unknownPosByPer.get('__NO_PERSONAL__') || [];
                    return (
                      <td
                        onClick={() => {
                          if (noPosList.length === 0) return;
                          setSelectedInspection({
                            mode: 'cell',
                            title: 'بدون پایه شخصی × سمت بدون پایه',
                            subtitle: `فاقد پایه شخصی و پایه سمت — ${toPersianDigits(noPosList.length)} نفر`,
                            positions: noPosList
                          });
                        }}
                        className={`border-b border-l border-slate-200 bg-amber-50/60 px-1 py-1.5 ${
                          noPosList.length > 0
                            ? 'font-semibold text-amber-900 cursor-pointer hover:bg-amber-100/70'
                            : 'text-slate-300'
                        }`}
                      >
                        {noPosList.length > 0 ? toPersianDigits(noPosList.length) : '—'}
                      </td>
                    );
                  })()}
                  <td className="border-b border-r-2 border-l border-slate-300 px-2 py-1.5 font-bold text-amber-900">
                    {toPersianDigits(matrix.noPersonalTotal)}
                  </td>
                  <td colSpan={3} className="border-b border-slate-200 px-2 py-1.5 text-[10px] font-sans text-amber-800">
                    خارج از مقایسه هم‌پایگی
                  </td>
                </tr>
              )}

              {showExtraRows && matrix.unknownPersonalTotal > 0 && (
                <tr className="bg-slate-50">
                  <th className="sticky right-0 z-10 bg-slate-100 border-b border-l-2 border-slate-300 px-2.5 py-1.5 text-right font-sans text-[10px] font-bold text-slate-600 whitespace-nowrap">
                    پایه شخصی نامشخص
                  </th>
                  {colGrades.map(colG => {
                    const list = matrix.unknownPersonalByPos.get(colG) || [];
                    return (
                      <td
                        key={colG}
                        onClick={() => {
                          if (list.length === 0) return;
                          setSelectedInspection({
                            mode: 'cell',
                            title: `پایه شخصی نامشخص × پایه سمت ${formatAxisGrade(colG)}`,
                            subtitle: `فاقد ثبت پایه شخصی در فایل آپلودشده — ${toPersianDigits(list.length)} نفر`,
                            positions: list
                          });
                        }}
                        className={`border-b border-l border-slate-200 px-1 py-1.5 ${
                          list.length > 0
                            ? 'text-slate-700 font-semibold cursor-pointer hover:bg-slate-200/70'
                            : 'text-slate-300'
                        }`}
                      >
                        {list.length > 0 ? toPersianDigits(list.length) : '—'}
                      </td>
                    );
                  })}
                  {matrix.unknownPosPositions.length > 0 && (() => {
                    const noPosList = matrix.unknownPosByPer.get('__UNKNOWN_PERSONAL__') || [];
                    return (
                      <td
                        onClick={() => {
                          if (noPosList.length === 0) return;
                          setSelectedInspection({
                            mode: 'cell',
                            title: 'پایه شخصی نامشخص × سمت بدون پایه',
                            subtitle: `فاقد ثبت پایه شخصی و پایه سمت — ${toPersianDigits(noPosList.length)} نفر`,
                            positions: noPosList
                          });
                        }}
                        className={`border-b border-l border-slate-200 bg-slate-100/70 px-1 py-1.5 ${
                          noPosList.length > 0
                            ? 'font-semibold text-slate-700 cursor-pointer hover:bg-slate-200/70'
                            : 'text-slate-300'
                        }`}
                      >
                        {noPosList.length > 0 ? toPersianDigits(noPosList.length) : '—'}
                      </td>
                    );
                  })()}
                  <td className="border-b border-r-2 border-l border-slate-300 px-2 py-1.5 font-bold text-slate-700">
                    {toPersianDigits(matrix.unknownPersonalTotal)}
                  </td>
                  <td colSpan={3} className="border-b border-slate-200 px-2 py-1.5 text-[10px] font-sans text-slate-500">
                    فاقد ثبت پایه شخصی
                  </td>
                </tr>
              )}
            </tbody>

            {/* Column Totals Footer */}
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                <th className="sticky right-0 z-10 bg-slate-100 border-b border-l-2 border-slate-300 px-2.5 py-1.5 text-right font-sans text-[10px] whitespace-nowrap">
                  جمع پایه سمت
                </th>
                {colGrades.map(colG => {
                  const cs = matrix.colStats.get(colG) || { total: 0, same: 0, down: 0, up: 0, over4: 0 };
                  return (
                    <td key={colG} className="border-b border-l border-slate-300/80 px-1 py-1.5">
                      {cs.total > 0 ? toPersianDigits(cs.total) : '—'}
                    </td>
                  );
                })}
                {matrix.unknownPosPositions.length > 0 && (
                  <td
                    onClick={() =>
                      setSelectedInspection({
                        mode: 'zone',
                        title: 'فهرست سمت‌های بدون پایه دارای شاغل',
                        subtitle: `مجموع ${toPersianDigits(matrix.unknownPosPositions.length)} نفر (شامل ${toPersianDigits(matrix.unknownPosComparableCount)} نفر دارای پایه شخصی)`,
                        positions: matrix.unknownPosPositions
                      })
                    }
                    className="border-b border-l border-slate-300/80 px-1 py-1.5 bg-slate-200/60 text-slate-800 cursor-pointer hover:bg-slate-300/60"
                    title="کلیک برای مشاهده همه سمت‌های بدون پایه دارای شاغل"
                  >
                    {toPersianDigits(matrix.unknownPosComparableCount)}
                  </td>
                )}
                <td className="border-b border-r-2 border-l border-slate-300 px-2 py-1.5 bg-slate-200/70">
                  {toPersianDigits(matrix.comparableTotal + matrix.unknownPosComparableCount)}
                </td>
                <td className="border-b border-l border-slate-300 px-1.5 py-1.5 text-emerald-800 bg-emerald-50">
                  {toPersianDigits(matrix.samePositions.length)}
                </td>
                <td className="border-b border-l border-slate-300 px-1.5 py-1.5 text-rose-800 bg-rose-50">
                  {toPersianDigits(matrix.downPositions.length)}
                </td>
                <td className="border-b border-slate-300 px-1.5 py-1.5 text-orange-900 bg-orange-50">
                  {toPersianDigits(matrix.over4Positions.length)}
                </td>
              </tr>

              <tr className="bg-emerald-50/40 text-emerald-800 text-[10px] font-semibold">
                <th className="sticky right-0 z-10 bg-emerald-50 border-b border-l-2 border-slate-300 px-2.5 py-1 text-right font-sans whitespace-nowrap">
                  تعداد Same
                </th>
                {colGrades.map(colG => {
                  const v = matrix.colStats.get(colG)?.same || 0;
                  return (
                    <td key={colG} className="border-b border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {matrix.unknownPosPositions.length > 0 && (
                  <td className="border-b border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-b border-r-2 border-slate-300 bg-emerald-50/60 px-2 py-1 font-sans text-emerald-800">
                  {toPersianDigits(pct(matrix.samePositions.length))}٪ هم‌پایه
                </td>
              </tr>

              <tr className="bg-rose-50/40 text-rose-800 text-[10px] font-semibold">
                <th className="sticky right-0 z-10 bg-rose-50 border-b border-l-2 border-slate-300 px-2.5 py-1 text-right font-sans whitespace-nowrap">
                  تعداد Down
                </th>
                {colGrades.map(colG => {
                  const v = matrix.colStats.get(colG)?.down || 0;
                  return (
                    <td key={colG} className="border-b border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {matrix.unknownPosPositions.length > 0 && (
                  <td className="border-b border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-b border-r-2 border-slate-300 bg-rose-50/60 px-2 py-1 font-sans text-rose-800">
                  {toPersianDigits(pct(matrix.downPositions.length))}٪ Down Grade
                </td>
              </tr>

              <tr className="bg-orange-50/50 text-orange-900 text-[10px] font-bold">
                <th className="sticky right-0 z-10 bg-orange-50 border-l-2 border-slate-300 px-2.5 py-1 text-right font-sans whitespace-nowrap">
                  سمت &gt;۴ پایه بالاتر
                </th>
                {colGrades.map(colG => {
                  const v = matrix.colStats.get(colG)?.over4 || 0;
                  return (
                    <td key={colG} className="border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {matrix.unknownPosPositions.length > 0 && (
                  <td className="border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-r-2 border-slate-300 bg-orange-50/70 px-2 py-1 font-sans text-orange-900">
                  {toPersianDigits(pct(matrix.over4Positions.length))}٪ Up &gt; ۴
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Reconciliation Footer Note */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              فاصله پایه‌ها بر اساس ترتیب رسمی صنعت نفت (۰۱ تا ۱۷ و سپس A، B، C، D، OD) محاسبه شده است. ستون «&gt;۴ پایه» صرفاً انتصاباتی را شمارش می‌کند که پایه سمت بیش از ۴ پایه بالاتر از پایه شخصی شاغل است.
            </span>
          </div>
          {matrix.unknownPosPositions.length > 0 && (
            <span className="font-vazir-fd text-slate-500">
              شاغلین با پایه سمت نامشخص: {toPersianDigits(matrix.unknownPosPositions.length)} نفر
            </span>
          )}
        </div>
      </div>

      {/* Inline Drilldown Panel */}
      {selectedInspection && (
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3 print:hidden">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">{selectedInspection.title}</h4>
              <p className="text-[11px] text-slate-600 mt-0.5 font-vazir-fd">{selectedInspection.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedInspection(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors cursor-pointer"
              aria-label="بستن جزئیات"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-right text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 text-[11px] font-bold border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">شماره سمت</th>
                  <th className="py-2 px-3">عنوان سمت و شرکت</th>
                  <th className="py-2 px-3">شاغل</th>
                  <th className="py-2 px-2 text-center">پایه شخصی</th>
                  <th className="py-2 px-2 text-center">پایه سمت</th>
                  <th className="py-2 px-2 text-center">اختلاف پایه</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedInspection.positions.slice(0, 100).map(pos => {
                  const posG = normalizePositionGrade(pos.grade);
                  const empType = (pos.employmentType || '').trim();
                  const directPerG = normalizePositionGrade(pos.occupantPersonalGrade);
                  const perG =
                    (directPerG && GRADE_RANK.has(directPerG) ? directPerG : '') ||
                    (isUsingRealData || !empType || !hasPersonalGrade(empType)
                      ? ''
                      : normalizePersonalGradeForEmployment(pos.grade, empType));
                  const pr = GRADE_RANK.get(posG);
                  const rr = GRADE_RANK.get(perG);
                  const diff = pr !== undefined && rr !== undefined ? pr - rr : null;

                  return (
                    <tr
                      key={pos.id}
                      onClick={() => onSelectPosition?.(pos)}
                      className={`hover:bg-indigo-50/40 transition-colors ${onSelectPosition ? 'cursor-pointer' : ''}`}
                    >
                      <td className="py-2 px-3 font-vazir-fd tabular-nums text-slate-700 whitespace-nowrap">
                        {toPersianDigits(pos.positionNumber)}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{pos.title}</div>
                        <div className="text-[10px] text-slate-500">
                          {COMPANIES[pos.company]?.shortName}
                          {pos.management ? ` · ${pos.management}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="text-slate-800">{pos.occupantName || 'ثبت‌نشده'}</div>
                        <div className="text-[10px] text-slate-500">{pos.employmentType || ''}</div>
                      </td>
                      <td className="py-2 px-2 text-center font-vazir-fd font-bold text-indigo-800">
                        {perG ? formatPositionGrade(perG) : 'بدون پایه'}
                      </td>
                      <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-800">
                        {posG ? formatPositionGrade(posG) : '—'}
                      </td>
                      <td className="py-2 px-2 text-center font-vazir-fd font-bold whitespace-nowrap">
                        {diff === null ? (
                          <span className="text-slate-400">—</span>
                        ) : diff === 0 ? (
                          <span className="text-emerald-700">۰ (Same)</span>
                        ) : diff < 0 ? (
                          <span className={Math.abs(diff) > 4 ? 'text-rose-700' : 'text-rose-600'}>
                            {toPersianDigits(diff)} ({Math.abs(diff) > 4 ? 'Down >۴' : 'Down'})
                          </span>
                        ) : (
                          <span className={diff > 4 ? 'text-amber-700' : 'text-sky-700'}>
                            +{toPersianDigits(diff)} ({diff > 4 ? 'Up >۴' : 'Up'})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selectedInspection.positions.length > 100 && (
            <div className="text-[11px] text-slate-500 font-vazir-fd">
              نمایش ۱۰۰ مورد نخست از {toPersianDigits(selectedInspection.positions.length)} نفر.
            </div>
          )}
        </div>
      )}

      {/* Full-Matrix Image Export Preview Modal */}
      {exportedImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:hidden"
          onClick={() => setExportedImage(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden text-right"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>تصویر کامل جدول ماتریس پایه</span>
                </h4>
                <p className="text-[11px] text-slate-500 font-vazir-fd">
                  ابعاد خروجی باکیفیت: {toPersianDigits(exportedImage.width)} × {toPersianDigits(exportedImage.height)} پیکسل — شامل تمام سطرها و ستون‌ها بدون بریدگی
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyImage}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {imageCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                  )}
                  <span>{imageCopied ? 'تصویر کپی شد' : 'کپی تصویر'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerImageDownload(exportedImage)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportedImage(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                  aria-label="بستن پیش‌نمایش"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {imageError && (
              <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 shrink-0">
                {imageError}
              </div>
            )}

            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-start justify-center">
              <img
                src={exportedImage.dataUrl}
                alt="تصویر کامل ماتریس توزیع پایه سمت در برابر پایه شخصی شاغل"
                className="max-w-full h-auto rounded-lg shadow-sm border border-slate-200 bg-white"
              />
            </div>

            <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600 shrink-0">
              راهنما: فایل تصویر به‌صورت خودکار دانلود شده است؛ همچنین می‌توانید روی تصویر بالا کلیک راست کرده و گزینه Save Image یا Copy Image را انتخاب کنید و مستقیماً ارسال نمایید.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
