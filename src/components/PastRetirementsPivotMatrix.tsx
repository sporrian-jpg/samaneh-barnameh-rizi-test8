import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Info, Table2 } from 'lucide-react';
import { PAST_RETIREMENT_YEARS, PastRetirementRecord } from '../data/mockData';
import { COMPANIES, CompanyCode, MISSING_DATA_LABEL, OIL_JOB_FAMILIES } from '../types';
import {
  comparePositionGrades,
  normalizePositionGrade,
  toEnglishDigits,
  toPersianDigits
} from '../utils/formatters';
import { ExportActionsMenu } from './ExportActionsMenu';
import { ExtractedTableData, exportExcelFromElement } from '../utils/exportContent';

export type PastRetPivotDimension =
  | 'jobFamily'
  | 'retirementYear'
  | 'company'
  | 'gender'
  | 'degree'
  | 'personalGrade'
  | 'management';

const DIMENSION_META: Record<PastRetPivotDimension, { label: string }> = {
  jobFamily: { label: 'خانواده شغلی' },
  retirementYear: { label: 'سال بازنشستگی' },
  company: { label: 'شرکت اصلی' },
  gender: { label: 'جنسیت' },
  degree: { label: 'مقطع تحصیلی' },
  personalGrade: { label: 'پایه شخصی' },
  management: { label: 'مدیریت / شرکت فرعی' }
};

const DIMENSION_OPTIONS: PastRetPivotDimension[] = [
  'jobFamily',
  'retirementYear',
  'company',
  'gender',
  'degree',
  'personalGrade',
  'management'
];

const PIVOT_PRESETS: Array<{
  id: string;
  label: string;
  row: PastRetPivotDimension;
  col: PastRetPivotDimension;
}> = [
  { id: 'fam_year', label: 'خانواده شغلی × سال', row: 'jobFamily', col: 'retirementYear' },
  { id: 'comp_year', label: 'شرکت اصلی × سال', row: 'company', col: 'retirementYear' },
  { id: 'gen_year', label: 'جنسیت × سال', row: 'gender', col: 'retirementYear' },
  { id: 'deg_year', label: 'مقطع تحصیلی × سال', row: 'degree', col: 'retirementYear' },
  { id: 'grd_year', label: 'پایه شخصی × سال', row: 'personalGrade', col: 'retirementYear' },
  { id: 'comp_gen', label: 'شرکت اصلی × جنسیت', row: 'company', col: 'gender' },
  { id: 'comp_deg', label: 'شرکت اصلی × مقطع تحصیلی', row: 'company', col: 'degree' },
  { id: 'deg_grd', label: 'مقطع تحصیلی × پایه شخصی', row: 'degree', col: 'personalGrade' }
];

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
const DEGREE_ORDER = ['زیر دیپلم', 'دیپلم', 'کاردانی', 'کارشناسی', 'کارشناسی ارشد', 'دکتری'];

function getDimValue(rec: PastRetirementRecord, dim: PastRetPivotDimension): string {
  switch (dim) {
    case 'jobFamily':
      return (
        rec.jobFamilyName ||
        OIL_JOB_FAMILIES.find(f => f.familyCode === rec.jobFamilyCode)?.familyName ||
        MISSING_DATA_LABEL
      );
    case 'retirementYear':
      return String(rec.retirementYear);
    case 'company':
      return COMPANIES[rec.company]?.shortName || rec.company || MISSING_DATA_LABEL;
    case 'gender':
      return rec.gender?.trim() || MISSING_DATA_LABEL;
    case 'degree':
      return rec.degree?.trim() || MISSING_DATA_LABEL;
    case 'personalGrade':
      return rec.personalGrade?.trim() || MISSING_DATA_LABEL;
    case 'management':
      return rec.management?.trim() || MISSING_DATA_LABEL;
  }
}

function getPivotCellTone(val: number, maxVal: number): string {
  if (val <= 0 || maxVal <= 0) return 'text-slate-300';
  const ratio = val / maxVal;
  if (ratio >= 0.7) return 'bg-indigo-600/20 text-indigo-950 font-extrabold';
  if (ratio >= 0.4) return 'bg-indigo-500/15 text-indigo-900 font-bold';
  if (ratio >= 0.15) return 'bg-indigo-100/70 text-indigo-800 font-semibold';
  return 'bg-indigo-50/50 text-slate-800 font-semibold';
}

function sortKeysForDimension(
  keys: string[],
  totalsMap: Map<string, number>,
  dim: PastRetPivotDimension
): string[] {
  const arr = [...keys];
  if (dim === 'retirementYear') {
    return arr.sort((a, b) => Number(a) - Number(b));
  }
  if (dim === 'company') {
    const orderLabels = COMPANY_ORDER.map(c => COMPANIES[c].shortName);
    return arr.sort((a, b) => {
      const ia = orderLabels.indexOf(a);
      const ib = orderLabels.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0);
    });
  }
  if (dim === 'degree') {
    return arr.sort((a, b) => {
      if (a === MISSING_DATA_LABEL) return 1;
      if (b === MISSING_DATA_LABEL) return -1;
      const ia = DEGREE_ORDER.indexOf(a);
      const ib = DEGREE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0);
    });
  }
  if (dim === 'personalGrade') {
    return arr.sort((a, b) => {
      if (a === MISSING_DATA_LABEL) return 1;
      if (b === MISSING_DATA_LABEL) return -1;
      const na = normalizePositionGrade(toEnglishDigits(a));
      const nb = normalizePositionGrade(toEnglishDigits(b));
      if (na && nb) return comparePositionGrades(na, nb);
      if (na) return -1;
      if (nb) return 1;
      return a.localeCompare(b, 'fa');
    });
  }
  if (dim === 'gender') {
    const order = ['مرد', 'زن', MISSING_DATA_LABEL];
    return arr.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0);
    });
  }
  return arr.sort(
    (a, b) => (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0) || a.localeCompare(b, 'fa')
  );
}

interface PastRetirementsPivotMatrixProps {
  records: PastRetirementRecord[];
  emptyMessage: string;
}

export const PastRetirementsPivotMatrix: React.FC<PastRetirementsPivotMatrixProps> = ({
  records,
  emptyMessage
}) => {
  const pivotRef = useRef<HTMLDivElement | null>(null);
  const [rowDim, setRowDim] = useState<PastRetPivotDimension>('jobFamily');
  const [colDim, setColDim] = useState<PastRetPivotDimension>('retirementYear');
  const [displayMode, setDisplayMode] = useState<'count' | 'count_pct'>('count');

  const allowedYears = useMemo(
    () => new Set<number>(PAST_RETIREMENT_YEARS as readonly number[]),
    []
  );

  const filteredRecords = useMemo(
    () => records.filter(r => allowedYears.has(r.retirementYear)),
    [records, allowedYears]
  );

  const pivot = useMemo(() => {
    const matrix = new Map<string, Map<string, number>>();
    const rowTotals = new Map<string, number>();
    const colTotals = new Map<string, number>();
    let grandTotal = 0;
    let maxCell = 0;

    // Pre-seed all 11 standard years when retirementYear is on an axis
    if (colDim === 'retirementYear') {
      PAST_RETIREMENT_YEARS.forEach(y => colTotals.set(String(y), 0));
    }
    if (rowDim === 'retirementYear') {
      PAST_RETIREMENT_YEARS.forEach(y => rowTotals.set(String(y), 0));
    }

    for (const rec of filteredRecords) {
      const rKey = getDimValue(rec, rowDim);
      const cKey = getDimValue(rec, colDim);
      const cnt = rec.count || 0;
      if (cnt <= 0) continue;

      let rowMap = matrix.get(rKey);
      if (!rowMap) {
        rowMap = new Map<string, number>();
        matrix.set(rKey, rowMap);
      }
      const nextCell = (rowMap.get(cKey) || 0) + cnt;
      rowMap.set(cKey, nextCell);
      if (nextCell > maxCell) maxCell = nextCell;

      rowTotals.set(rKey, (rowTotals.get(rKey) || 0) + cnt);
      colTotals.set(cKey, (colTotals.get(cKey) || 0) + cnt);
      grandTotal += cnt;
    }

    const rowKeys = sortKeysForDimension(Array.from(rowTotals.keys()), rowTotals, rowDim);
    const colKeys = sortKeysForDimension(Array.from(colTotals.keys()), colTotals, colDim);

    return {
      rowTitle: DIMENSION_META[rowDim].label,
      colTitle: DIMENSION_META[colDim].label,
      rowKeys,
      colKeys,
      matrix,
      rowTotals,
      colTotals,
      grandTotal,
      maxCell
    };
  }, [filteredRecords, rowDim, colDim]);

  const missingDimensionHint = useMemo(() => {
    const activeDims: PastRetPivotDimension[] = [rowDim, colDim];
    const checkDim = (dim: 'gender' | 'degree' | 'personalGrade', label: string) => {
      if (!activeDims.includes(dim)) return null;
      if (filteredRecords.length === 0) return null;
      const hasAny = filteredRecords.some(r => Boolean(r[dim]?.trim()));
      return hasAny ? null : label;
    };
    const missing = [
      checkDim('gender', 'جنسیت'),
      checkDim('degree', 'مقطع تحصیلی'),
      checkDim('personalGrade', 'پایه شخصی')
    ].filter(Boolean) as string[];
    return missing;
  }, [filteredRecords, rowDim, colDim]);

  const formatAxisLabel = (dim: PastRetPivotDimension, key: string): string => {
    if (dim === 'retirementYear') return toPersianDigits(key);
    return key;
  };

  const handleExportPivotExcel = () => {
    const headers = [
      `${pivot.rowTitle} \\ ${pivot.colTitle}`,
      ...pivot.colKeys.map(c => formatAxisLabel(colDim, c)),
      'جمع'
    ];
    const rows = pivot.rowKeys.map(rKey => {
      const rTotal = pivot.rowTotals.get(rKey) || 0;
      return [
        formatAxisLabel(rowDim, rKey),
        ...pivot.colKeys.map(cKey => {
          const val = pivot.matrix.get(rKey)?.get(cKey) || 0;
          if (displayMode === 'count_pct' && val > 0 && pivot.grandTotal > 0) {
            const pct = ((val / pivot.grandTotal) * 100).toFixed(1);
            return `${toPersianDigits(val)} (${toPersianDigits(pct)}٪)`;
          }
          return val > 0 ? toPersianDigits(val) : '۰';
        }),
        toPersianDigits(rTotal)
      ];
    });
    const footerRows = [
      [
        'جمع کل',
        ...pivot.colKeys.map(cKey => toPersianDigits(pivot.colTotals.get(cKey) || 0)),
        toPersianDigits(pivot.grandTotal)
      ]
    ];
    const data: ExtractedTableData = { headers, rows, footerRows };
    exportExcelFromElement(
      pivotRef.current || document.body,
      `ماتریس_بازنشستگان_${pivot.rowTitle}_${pivot.colTitle}`,
      data
    );
  };

  const handleSwap = () => {
    setRowDim(colDim);
    setColDim(rowDim);
  };

  return (
    <div
      ref={pivotRef}
      data-export-managed="true"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
      className="rounded-xl border border-indigo-200/80 bg-white overflow-hidden cursor-default"
    >
      {/* Controls Bar */}
      <div className="p-3 bg-indigo-50/60 border-b border-indigo-100 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
            <Table2 className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              ماتریس تحلیل تقاطعی (Pivot): {pivot.rowTitle} × {pivot.colTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 bg-white border border-indigo-200/80 rounded-lg p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setDisplayMode('count')}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  displayMode === 'count'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تعداد
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('count_pct')}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  displayMode === 'count_pct'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تعداد و سهم
              </button>
            </div>

            <ExportActionsMenu
              title={`بازنشستگان ۱۰ سال گذشته: ${pivot.rowTitle} × ${pivot.colTitle}`}
              subtitle={`مجموع کل: ${toPersianDigits(pivot.grandTotal)} نفر`}
              targetRef={pivotRef}
              hasExcel={pivot.rowKeys.length > 0 && pivot.colKeys.length > 0}
              onExportExcel={handleExportPivotExcel}
              size="xs"
              align="left"
            />
          </div>
        </div>

        {/* Presets & Axis Pickers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PIVOT_PRESETS.map(preset => {
              const isActive = rowDim === preset.row && colDim === preset.col;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setRowDim(preset.row);
                    setColDim(preset.col);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-800'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
              <span>سطر:</span>
              <select
                value={rowDim}
                onChange={e => setRowDim(e.target.value as PastRetPivotDimension)}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10.5px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {DIMENSION_OPTIONS.map(dim => (
                  <option key={dim} value={dim}>
                    {DIMENSION_META[dim].label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleSwap}
              title="جابه‌جایی سطر و ستون"
              className="p-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 text-slate-600 transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>

            <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
              <span>ستون:</span>
              <select
                value={colDim}
                onChange={e => setColDim(e.target.value as PastRetPivotDimension)}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10.5px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {DIMENSION_OPTIONS.map(dim => (
                  <option key={dim} value={dim}>
                    {DIMENSION_META[dim].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {missingDimensionHint.length > 0 && (
          <div className="flex items-center gap-1.5 text-[10.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
            <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              در داده‌های بارگذاری‌شده فعلی مقداری برای <strong>{missingDimensionHint.join('، ')}</strong> ذخیره نشده است؛ اگر این ستون در فایل اکسل شما وجود دارد، یک‌بار روی «جایگزینی فایل اکسل» کلیک کنید تا استخراج و محاسبه شود.
            </span>
          </div>
        )}
      </div>

      {/* Pivot Table */}
      <div className="overflow-x-auto max-h-96 overflow-y-auto">
        <table className="w-full text-right border-collapse font-vazir-fd tabular-nums">
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
              <th className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100 border-l border-slate-200 whitespace-nowrap min-w-[160px]">
                {pivot.rowTitle} \ {pivot.colTitle}
              </th>
              {pivot.colKeys.map(cKey => (
                <th key={cKey} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                  {formatAxisLabel(colDim, cKey)}
                </th>
              ))}
              <th className="py-2.5 px-3 text-center whitespace-nowrap border-r border-slate-200 bg-indigo-50 text-indigo-900">
                جمع کل
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-xs">
            {pivot.rowKeys.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(2, pivot.colKeys.length + 2)}
                  className="py-6 px-3 text-center text-slate-500"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pivot.rowKeys.map(rKey => {
                const rTotal = pivot.rowTotals.get(rKey) || 0;
                const rPct =
                  pivot.grandTotal > 0 ? ((rTotal / pivot.grandTotal) * 100).toFixed(1) : '0';
                return (
                  <tr key={rKey} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="py-2 px-3 font-semibold text-slate-800 sticky right-0 z-10 bg-white border-l border-slate-100 whitespace-nowrap">
                      {formatAxisLabel(rowDim, rKey)}
                    </td>
                    {pivot.colKeys.map(cKey => {
                      const val = pivot.matrix.get(rKey)?.get(cKey) || 0;
                      const pct =
                        val > 0 && pivot.grandTotal > 0
                          ? ((val / pivot.grandTotal) * 100).toFixed(1)
                          : '0';
                      return (
                        <td
                          key={cKey}
                          className={`py-2 px-2 text-center whitespace-nowrap ${getPivotCellTone(
                            val,
                            pivot.maxCell
                          )}`}
                        >
                          {val > 0 ? (
                            <div className="leading-tight">
                              <span className="text-[11px]">{toPersianDigits(val)}</span>
                              {displayMode === 'count_pct' && (
                                <span className="block text-[9.5px] font-medium opacity-75">
                                  {toPersianDigits(pct)}٪
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-center font-bold border-r border-slate-100 bg-slate-50/70 text-indigo-800 whitespace-nowrap">
                      <span>{toPersianDigits(rTotal)}</span>
                      {displayMode === 'count_pct' && (
                        <span className="block text-[9.5px] font-medium text-slate-500">
                          {toPersianDigits(rPct)}٪
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {pivot.rowKeys.length > 0 && (
            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                <td className="py-2.5 px-3 sticky right-0 z-30 bg-slate-50 border-l border-slate-200 whitespace-nowrap">
                  جمع کل
                </td>
                {pivot.colKeys.map(cKey => {
                  const colTotal = pivot.colTotals.get(cKey) || 0;
                  const cPct =
                    colTotal > 0 && pivot.grandTotal > 0
                      ? ((colTotal / pivot.grandTotal) * 100).toFixed(1)
                      : '0';
                  return (
                    <td key={cKey} className="py-2.5 px-2.5 text-center whitespace-nowrap text-slate-700">
                      <span>{colTotal > 0 ? toPersianDigits(colTotal) : '۰'}</span>
                      {displayMode === 'count_pct' && colTotal > 0 && (
                        <span className="block text-[9.5px] font-medium text-slate-500">
                          {toPersianDigits(cPct)}٪
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="py-2.5 px-3 text-center border-r border-slate-200 bg-indigo-50 text-indigo-900 whitespace-nowrap">
                  {toPersianDigits(pivot.grandTotal)} نفر
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
