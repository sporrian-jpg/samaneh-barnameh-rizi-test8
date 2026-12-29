import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Filter,
  RotateCcw,
  Search,
  Table2,
  X
} from 'lucide-react';
import {
  COMPANIES,
  CompanyCode,
  DEGREE_LEVELS,
  JOB_LEVELS,
  MISSING_DATA_LABEL,
  NO_POSITION_GRADE_LABEL,
  OIL_JOB_FAMILIES,
  Position,
  REQUEST_STATUSES
} from '../types';
import {
  comparePositionGrades,
  formatPositionGrade,
  matchesNormalizedSearch,
  normalizePositionGrade,
  parsePersianDateParts,
  toEnglishDigits,
  toPersianDigits
} from '../utils/formatters';
import {
  buildPostTypeNameMap,
  comparePostTypeCodes,
  formatPostTypeDisplayLabel,
  getPostTypeName
} from '../utils/postTypeHelpers';
import { ExportActionsMenu } from './ExportActionsMenu';
import { ExtractedTableData, exportExcelFromElement } from '../utils/exportContent';

export type VacantPivotDimension =
  | 'jobFamily'
  | 'jobSubFamily'
  | 'grade'
  | 'company'
  | 'management'
  | 'organization'
  | 'degreeLevel'
  | 'alternativeDegreeLevel'
  | 'province'
  | 'region'
  | 'jobLevelCode'
  | 'postType'
  | 'workCondition'
  | 'genderRequirement'
  | 'requestStatus'
  | 'blockedStatus'
  | 'keyStatus'
  | 'recruitmentPlan'
  | 'vacancyDuration'
  | 'vacantReason';

type DisplayMode = 'count' | 'total_pct' | 'row_pct';

const DIMENSION_META: Record<VacantPivotDimension, { label: string }> = {
  jobFamily: { label: 'خانواده شغلی' },
  jobSubFamily: { label: 'زیرخانواده شغلی' },
  grade: { label: 'پایه سمت' },
  company: { label: 'شرکت اصلی' },
  management: { label: 'مدیریت / شرکت فرعی' },
  organization: { label: 'سازمان / واحد تابعه' },
  degreeLevel: { label: 'شرط تحصیلی مبنا' },
  alternativeDegreeLevel: { label: 'شرط تحصیلی جایگزین' },
  province: { label: 'استان محل خدمت' },
  region: { label: 'منطقه عملیاتی' },
  jobLevelCode: { label: 'سطح شغلی' },
  postType: { label: 'کد نوع سمت' },
  workCondition: { label: 'شرایط کاری' },
  genderRequirement: { label: 'شرط جنسیت' },
  requestStatus: { label: 'وضعیت درخواست جذب' },
  blockedStatus: { label: 'وضعیت بلوکه ساختار' },
  keyStatus: { label: 'ماهیت سمت (کلیدی)' },
  recruitmentPlan: { label: 'برنامه جذب (اولویت اول)' },
  vacancyDuration: { label: 'قدمت بلاتصدی' },
  vacantReason: { label: 'علت بلاتصدی' }
};

const DIMENSION_OPTIONS: VacantPivotDimension[] = [
  'jobFamily',
  'jobSubFamily',
  'grade',
  'company',
  'degreeLevel',
  'province',
  'management',
  'organization',
  'region',
  'alternativeDegreeLevel',
  'jobLevelCode',
  'postType',
  'workCondition',
  'genderRequirement',
  'requestStatus',
  'blockedStatus',
  'keyStatus',
  'recruitmentPlan',
  'vacancyDuration',
  'vacantReason'
];

interface PivotPreset {
  id: string;
  label: string;
  row: VacantPivotDimension;
  col: VacantPivotDimension;
  requiresCompanyBreakdown?: boolean;
}

const PIVOT_PRESETS: PivotPreset[] = [
  { id: 'fam_subfam', label: 'خانواده × زیرخانواده', row: 'jobFamily', col: 'jobSubFamily' },
  { id: 'fam_grade', label: 'خانواده × پایه سمت', row: 'jobFamily', col: 'grade' },
  { id: 'comp_grade', label: 'شرکت × پایه سمت', row: 'company', col: 'grade', requiresCompanyBreakdown: true },
  { id: 'grade_deg', label: 'پایه سمت × شرط تحصیلی مبنا', row: 'grade', col: 'degreeLevel' },
  { id: 'prov_comp', label: 'استان × شرکت', row: 'province', col: 'company', requiresCompanyBreakdown: true },
  { id: 'comp_fam', label: 'شرکت × خانواده شغلی', row: 'company', col: 'jobFamily', requiresCompanyBreakdown: true },
  { id: 'fam_req', label: 'خانواده × وضعیت درخواست جذب', row: 'jobFamily', col: 'requestStatus' },
  { id: 'comp_blocked', label: 'شرکت × بلوکه ساختار', row: 'company', col: 'blockedStatus', requiresCompanyBreakdown: true },
  { id: 'fam_dur', label: 'خانواده × قدمت بلاتصدی', row: 'jobFamily', col: 'vacancyDuration' },
  { id: 'comp_work', label: 'شرکت × شرایط کاری', row: 'company', col: 'workCondition', requiresCompanyBreakdown: true }
];

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
const DURATION_ORDER = [
  'کمتر از ۶ ماه',
  '۶ تا ۱۲ ماه',
  '۱ تا ۲ سال',
  'بیش از ۲ سال',
  'فاقد تاریخ'
];
const GENDER_ORDER = ['مرد', 'زن', 'زن یا مرد', MISSING_DATA_LABEL];
const WORK_CONDITION_ORDER = [
  'ساکن / روزکار',
  'نوبتکار',
  'اقماری',
  'اقماری و نوبتکار',
  MISSING_DATA_LABEL
];
const BLOCKED_ORDER = ['مجاز به جذب', 'بلوکه ساختار'];
const KEY_ORDER = ['سمت کلیدی', 'غیرکلیدی'];

function getVacancyDurationBucket(
  vacantDate: string | undefined,
  todayJalali: { year: number; month: number; day: number },
  todayTotalDays: number
): string {
  const rawDate = (vacantDate || '').trim();
  if (!rawDate) return 'فاقد تاریخ';
  const parts = parsePersianDateParts(rawDate);
  const vy = Number(toEnglishDigits(parts.year || ''));
  const vm = Number(toEnglishDigits(parts.month || ''));
  const vd = Number(toEnglishDigits(parts.day || ''));
  if (!Number.isFinite(vy) || vy < 1300 || vy > todayJalali.year + 1) {
    return 'فاقد تاریخ';
  }
  const safeM = Number.isFinite(vm) && vm >= 1 && vm <= 12 ? vm : 6;
  const safeD = Number.isFinite(vd) && vd >= 1 && vd <= 31 ? vd : 15;
  const diffDays = Math.max(0, todayTotalDays - (vy * 365 + safeM * 30 + safeD));
  if (diffDays < 180) return 'کمتر از ۶ ماه';
  if (diffDays < 365) return '۶ تا ۱۲ ماه';
  if (diffDays < 730) return '۱ تا ۲ سال';
  return 'بیش از ۲ سال';
}

function getWorkConditionLabel(p: Position): string {
  if (p.isRotational === true && p.isShiftWork === true) return 'اقماری و نوبتکار';
  if (p.isRotational === true) return 'اقماری';
  if (p.isShiftWork === true) return 'نوبتکار';
  if (p.isRotational === false && p.isShiftWork === false) return 'ساکن / روزکار';
  return MISSING_DATA_LABEL;
}

function getPivotCellTone(val: number, maxVal: number): string {
  if (val <= 0 || maxVal <= 0) return 'text-slate-300';
  const ratio = val / maxVal;
  if (ratio >= 0.72) return 'bg-rose-200/85 text-rose-950 font-extrabold';
  if (ratio >= 0.42) return 'bg-rose-100/95 text-rose-900 font-bold';
  if (ratio >= 0.16) return 'bg-rose-50/90 text-rose-900 font-semibold';
  return 'bg-slate-50/60 text-slate-800 font-semibold';
}

interface MultiSelectOption {
  value: string;
  label: string;
  count: number;
}

interface MultiSelectFilterDropdownProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  allLabel: string;
  selectedUnitLabel: string;
  searchPlaceholder?: string;
  maxWidthClass?: string;
}

const MultiSelectFilterDropdown: React.FC<MultiSelectFilterDropdownProps> = ({
  options,
  selected,
  onChange,
  allLabel,
  selectedUnitLabel,
  searchPlaceholder = 'جستجو...',
  maxWidthClass = 'max-w-[190px]'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<{ top: number; left: number; openUp: boolean; minWidth: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filteredOptions = useMemo(() => {
    const q = query.trim();
    if (!q) return options;
    return options.filter(opt => matchesNormalizedSearch(opt.label, q));
  }, [options, query]);

  const triggerLabel = useMemo(() => {
    if (selected.length === 0) return allLabel;
    if (selected.length === 1) {
      return options.find(o => o.value === selected[0])?.label || selected[0];
    }
    return `${toPersianDigits(selected.length)} ${selectedUnitLabel} انتخاب‌شده`;
  }, [selected, options, allLabel, selectedUnitLabel]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPos(null);
      return;
    }
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const popWidth = Math.max(228, Math.min(280, rect.width + 60));
      const estimatedHeight = Math.min(320, 96 + options.length * 32);
      const margin = 8;
      const openUp =
        rect.bottom + estimatedHeight + margin > window.innerHeight &&
        rect.top - estimatedHeight - margin > 0;
      const rawLeft = rect.right - popWidth;
      const clampedLeft = Math.max(margin, Math.min(rawLeft, window.innerWidth - popWidth - margin));
      const top = openUp ? rect.top - 6 : rect.bottom + 6;
      setPos({ top, left: clampedLeft, openUp, minWidth: popWidth });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter(v => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const handleSelectAllFiltered = () => {
    const next = new Set(selected);
    for (const opt of filteredOptions) next.add(opt.value);
    onChange(Array.from(next));
  };

  const handleClear = () => {
    onChange([]);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={`inline-flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 text-[10.5px] border transition-colors cursor-pointer whitespace-nowrap ${maxWidthClass} ${
          selected.length > 0
            ? 'bg-rose-50 border-rose-300 text-rose-900 font-bold'
            : 'bg-white border-slate-200 text-slate-700 font-semibold hover:border-rose-300'
        }`}
        title={
          selected.length > 0
            ? selected.map(v => options.find(o => o.value === v)?.label || v).join('، ')
            : allLabel
        }
      >
        <span className="truncate">{triggerLabel}</span>
        <ChevronDown className={`w-3 h-3 shrink-0 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            dir="rtl"
            data-export-ignore="true"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.minWidth,
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 9999
            }}
            className="rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden font-vazir-fd text-right"
          >
            {options.length > 6 && (
              <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full pr-7 pl-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-100 bg-slate-50/60 text-[10px]">
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="font-bold text-rose-700 hover:text-rose-900 cursor-pointer"
              >
                انتخاب همه
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={selected.length === 0}
                className="font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-40 cursor-pointer"
              >
                پاک کردن ({toPersianDigits(selected.length)})
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-50 p-1">
              {filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-slate-400">موردی یافت نشد.</div>
              ) : (
                filteredOptions.map(opt => {
                  const checked = selectedSet.has(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleValue(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer ${
                        checked
                          ? 'bg-rose-50 text-rose-950 font-bold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <span className="text-[10px] text-slate-500 font-semibold shrink-0 tabular-nums">
                        {toPersianDigits(opt.count)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface VacantPositionsPivotMatrixProps {
  positions: Position[];
  todayJalali: { year: number; month: number; day: number };
  onSelectPosition: (pos: Position) => void;
  showCompanyBreakdown: boolean;
}

interface SelectedCellInfo {
  rowKey: string;
  colKey: string;
  count: number;
}

export const VacantPositionsPivotMatrix: React.FC<VacantPositionsPivotMatrixProps> = ({
  positions,
  todayJalali,
  onSelectPosition,
  showCompanyBreakdown
}) => {
  const pivotCardRef = useRef<HTMLDivElement | null>(null);
  const [rowDim, setRowDim] = useState<VacantPivotDimension>('jobFamily');
  const [colDim, setColDim] = useState<VacantPivotDimension>('jobSubFamily');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('count');

  // Quick cross-filters (multi-select for company, job family, grade)
  const [filterCompanies, setFilterCompanies] = useState<string[]>([]);
  const [filterFamilies, setFilterFamilies] = useState<string[]>([]);
  const [filterBlocked, setFilterBlocked] = useState<'ALL' | 'OPEN' | 'BLOCKED'>('ALL');
  const [filterGrades, setFilterGrades] = useState<string[]>([]);

  // Cell drill-down modal state
  const [selectedCell, setSelectedCell] = useState<SelectedCellInfo | null>(null);
  const [drillSearch, setDrillSearch] = useState('');

  const todayTotalDays = useMemo(
    () => todayJalali.year * 365 + todayJalali.month * 30 + todayJalali.day,
    [todayJalali]
  );

  const vacantPositions = useMemo(
    () => positions.filter(p => p.occupancyStatus === 'بلاتصدی'),
    [positions]
  );

  const postTypeNameMap = useMemo(
    () => buildPostTypeNameMap(vacantPositions),
    [vacantPositions]
  );

  const familyNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of OIL_JOB_FAMILIES) {
      map.set(f.familyCode, f.familyName);
    }
    return map;
  }, []);

  const jobLevelNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const lv of JOB_LEVELS) {
      map.set(lv.code, lv.name);
    }
    return map;
  }, []);

  const getDimValue = (p: Position, dim: VacantPivotDimension): string => {
    switch (dim) {
      case 'jobFamily': {
        const name = (p.jobFamilyName || '').trim();
        if (name) return name;
        const code = (p.jobFamilyCode || '').trim();
        if (code) return familyNameByCode.get(code) || `خانواده ${toPersianDigits(code)}`;
        return MISSING_DATA_LABEL;
      }
      case 'jobSubFamily': {
        const subName = (p.jobSubFamilyName || '').trim();
        if (subName) return subName;
        const subCode = (p.jobSubFamilyCode || '').trim();
        if (subCode) return `زیرخانواده ${toPersianDigits(subCode)}`;
        return MISSING_DATA_LABEL;
      }
      case 'grade': {
        const norm = normalizePositionGrade(p.grade);
        return norm || NO_POSITION_GRADE_LABEL;
      }
      case 'company':
        return COMPANIES[p.company]?.shortName || p.companyName || p.company || MISSING_DATA_LABEL;
      case 'management':
        return (p.management || '').trim() || MISSING_DATA_LABEL;
      case 'organization':
        return (p.organization || '').trim() || MISSING_DATA_LABEL;
      case 'degreeLevel':
        return (p.degreeLevel || '').trim() || MISSING_DATA_LABEL;
      case 'alternativeDegreeLevel':
        return (p.alternativeDegreeLevel || '').trim() || 'فاقد جایگزین';
      case 'province':
        return (p.province || p.serviceProvince || '').trim() || MISSING_DATA_LABEL;
      case 'region':
        return (p.regionName || p.regionCode || '').trim() || MISSING_DATA_LABEL;
      case 'jobLevelCode': {
        const code = (p.jobLevelCode || '').trim();
        if (!code) return MISSING_DATA_LABEL;
        return jobLevelNameByCode.get(code) || `سطح ${toPersianDigits(code)}`;
      }
      case 'postType': {
        const code = (p.postType || '').trim();
        return code || 'NONE';
      }
      case 'workCondition':
        return getWorkConditionLabel(p);
      case 'genderRequirement':
        return (p.genderRequirement || '').trim() || MISSING_DATA_LABEL;
      case 'requestStatus':
        return (p.requestStatus || '').trim() || 'بدون درخواست';
      case 'blockedStatus':
        return p.isOrgStructureBlocked ? 'بلوکه ساختار' : 'مجاز به جذب';
      case 'keyStatus':
        return p.isKeyPosition ? 'سمت کلیدی' : 'غیرکلیدی';
      case 'recruitmentPlan':
        return (p.recruitmentPlan || '').trim() || 'تعیین‌نشده';
      case 'vacancyDuration':
        return getVacancyDurationBucket(p.vacantDate, todayJalali, todayTotalDays);
      case 'vacantReason': {
        const r = (p.vacantReason || '').trim();
        if (!r || r === '-' || r === '—') return MISSING_DATA_LABEL;
        return r;
      }
    }
  };

  const formatAxisLabel = (dim: VacantPivotDimension, key: string): string => {
    if (dim === 'grade') {
      return key === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : `پایه ${formatPositionGrade(key)}`;
    }
    if (dim === 'postType') {
      if (key === 'NONE') return 'فاقد کد سمت';
      const nm = getPostTypeName(key, postTypeNameMap);
      return formatPostTypeDisplayLabel(key, nm);
    }
    return key;
  };

  const sortKeysForDimension = (
    keys: string[],
    totalsMap: Map<string, number>,
    dim: VacantPivotDimension
  ): string[] => {
    const arr = [...keys];
    const orderSort = (order: readonly string[]) =>
      arr.sort((a, b) => {
        const ia = order.indexOf(a);
        const ib = order.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0) || a.localeCompare(b, 'fa');
      });

    if (dim === 'company') {
      return orderSort(COMPANY_ORDER.map(c => COMPANIES[c].shortName));
    }
    if (dim === 'grade') {
      return arr.sort((a, b) => {
        if (a === NO_POSITION_GRADE_LABEL && b !== NO_POSITION_GRADE_LABEL) return 1;
        if (b === NO_POSITION_GRADE_LABEL && a !== NO_POSITION_GRADE_LABEL) return -1;
        return comparePositionGrades(a, b);
      });
    }
    if (dim === 'degreeLevel' || dim === 'alternativeDegreeLevel') {
      const order: string[] = [...DEGREE_LEVELS, 'فاقد جایگزین', 'فاقد اطلاعات', MISSING_DATA_LABEL];
      return orderSort(order);
    }
    if (dim === 'vacancyDuration') return orderSort(DURATION_ORDER);
    if (dim === 'genderRequirement') return orderSort(GENDER_ORDER);
    if (dim === 'workCondition') return orderSort(WORK_CONDITION_ORDER);
    if (dim === 'blockedStatus') return orderSort(BLOCKED_ORDER);
    if (dim === 'keyStatus') return orderSort(KEY_ORDER);
    if (dim === 'requestStatus') return orderSort(REQUEST_STATUSES);
    if (dim === 'jobLevelCode') {
      return orderSort(JOB_LEVELS.map(lv => lv.name));
    }
    if (dim === 'postType') {
      return arr.sort(comparePostTypeCodes);
    }

    return arr.sort((a, b) => {
      if (a === MISSING_DATA_LABEL && b !== MISSING_DATA_LABEL) return 1;
      if (b === MISSING_DATA_LABEL && a !== MISSING_DATA_LABEL) return -1;
      if (a === 'تعیین‌نشده' && b !== 'تعیین‌نشده') return 1;
      if (b === 'تعیین‌نشده' && a !== 'تعیین‌نشده') return -1;
      return (totalsMap.get(b) || 0) - (totalsMap.get(a) || 0) || a.localeCompare(b, 'fa');
    });
  };

  // Available filter options from vacantPositions
  const companyFilterOptions = useMemo(() => {
    const counts = new Map<CompanyCode, number>();
    for (const p of vacantPositions) {
      counts.set(p.company, (counts.get(p.company) || 0) + 1);
    }
    return COMPANY_ORDER.filter(c => counts.has(c)).map(code => ({
      value: code,
      label: COMPANIES[code].shortName,
      count: counts.get(code) || 0
    }));
  }, [vacantPositions]);

  const familyFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of vacantPositions) {
      const name = getDimValue(p, 'jobFamily');
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => {
        if (a[0] === MISSING_DATA_LABEL) return 1;
        if (b[0] === MISSING_DATA_LABEL) return -1;
        return b[1] - a[1] || a[0].localeCompare(b[0], 'fa');
      })
      .map(([name, count]) => ({ value: name, label: name, count }));
  }, [vacantPositions, familyNameByCode]);

  const gradeFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of vacantPositions) {
      const g = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => {
        if (a[0] === NO_POSITION_GRADE_LABEL && b[0] !== NO_POSITION_GRADE_LABEL) return 1;
        if (b[0] === NO_POSITION_GRADE_LABEL && a[0] !== NO_POSITION_GRADE_LABEL) return -1;
        return comparePositionGrades(a[0], b[0]);
      })
      .map(([grade, count]) => ({
        value: grade,
        label:
          grade === NO_POSITION_GRADE_LABEL
            ? NO_POSITION_GRADE_LABEL
            : `پایه ${formatPositionGrade(grade)}`,
        count
      }));
  }, [vacantPositions]);

  const hasActiveFilter =
    filterCompanies.length > 0 ||
    filterFamilies.length > 0 ||
    filterBlocked !== 'ALL' ||
    filterGrades.length > 0;

  const filteredVacant = useMemo(() => {
    if (!hasActiveFilter) return vacantPositions;
    const compSet = filterCompanies.length > 0 ? new Set(filterCompanies) : null;
    const famSet = filterFamilies.length > 0 ? new Set(filterFamilies) : null;
    const gradeSet = filterGrades.length > 0 ? new Set(filterGrades) : null;
    return vacantPositions.filter(p => {
      if (compSet && !compSet.has(p.company)) return false;
      if (famSet && !famSet.has(getDimValue(p, 'jobFamily'))) return false;
      if (filterBlocked === 'OPEN' && p.isOrgStructureBlocked) return false;
      if (filterBlocked === 'BLOCKED' && !p.isOrgStructureBlocked) return false;
      if (gradeSet) {
        const g = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
        if (!gradeSet.has(g)) return false;
      }
      return true;
    });
  }, [vacantPositions, filterCompanies, filterFamilies, filterBlocked, filterGrades, hasActiveFilter]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (filterCompanies.length > 0) {
      const names = filterCompanies
        .map(c => companyFilterOptions.find(o => o.value === c)?.label || c)
        .slice(0, 3);
      parts.push(
        `شرکت: ${names.join('، ')}${filterCompanies.length > 3 ? ` (+${toPersianDigits(filterCompanies.length - 3)})` : ''}`
      );
    }
    if (filterFamilies.length > 0) {
      const names = filterFamilies.slice(0, 2);
      parts.push(
        `خانواده: ${names.join('، ')}${filterFamilies.length > 2 ? ` (+${toPersianDigits(filterFamilies.length - 2)})` : ''}`
      );
    }
    if (filterBlocked === 'OPEN') parts.push('فقط مجاز به جذب');
    if (filterBlocked === 'BLOCKED') parts.push('فقط بلوکه ساختار');
    if (filterGrades.length > 0) {
      const names = filterGrades
        .map(g => (g === NO_POSITION_GRADE_LABEL ? g : `پایه ${formatPositionGrade(g)}`))
        .slice(0, 4);
      parts.push(
        `پایه: ${names.join('، ')}${filterGrades.length > 4 ? ` (+${toPersianDigits(filterGrades.length - 4)})` : ''}`
      );
    }
    return parts.join(' | ');
  }, [filterCompanies, filterFamilies, filterBlocked, filterGrades, companyFilterOptions]);

  const visiblePresets = useMemo(
    () =>
      PIVOT_PRESETS.filter(
        pr => !pr.requiresCompanyBreakdown || (showCompanyBreakdown && companyFilterOptions.length > 1)
      ),
    [showCompanyBreakdown, companyFilterOptions.length]
  );

  const availableDimensions = useMemo(
    () =>
      DIMENSION_OPTIONS.filter(
        dim => dim !== 'company' || (showCompanyBreakdown && companyFilterOptions.length > 1)
      ),
    [showCompanyBreakdown, companyFilterOptions.length]
  );

  const pivot = useMemo(() => {
    const matrix = new Map<string, Map<string, number>>();
    const rowTotals = new Map<string, number>();
    const colTotals = new Map<string, number>();
    let grandTotal = 0;
    let maxCell = 0;
    let maxCellRow = '';
    let maxCellCol = '';
    let blockedCount = 0;
    let keyCount = 0;

    for (let i = 0; i < filteredVacant.length; i += 1) {
      const p = filteredVacant[i];
      if (p.isOrgStructureBlocked) blockedCount += 1;
      if (p.isKeyPosition) keyCount += 1;

      const rKey = getDimValue(p, rowDim);
      const cKey = getDimValue(p, colDim);

      let rowMap = matrix.get(rKey);
      if (!rowMap) {
        rowMap = new Map<string, number>();
        matrix.set(rKey, rowMap);
      }
      const nextVal = (rowMap.get(cKey) || 0) + 1;
      rowMap.set(cKey, nextVal);
      if (nextVal > maxCell) {
        maxCell = nextVal;
        maxCellRow = rKey;
        maxCellCol = cKey;
      }

      rowTotals.set(rKey, (rowTotals.get(rKey) || 0) + 1);
      colTotals.set(cKey, (colTotals.get(cKey) || 0) + 1);
      grandTotal += 1;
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
      maxCell,
      maxCellRow,
      maxCellCol,
      blockedCount,
      openCount: grandTotal - blockedCount,
      keyCount
    };
  }, [filteredVacant, rowDim, colDim, postTypeNameMap, familyNameByCode, jobLevelNameByCode, todayJalali, todayTotalDays]);

  const cellDrillPositions = useMemo(() => {
    if (!selectedCell) return [];
    const matched = filteredVacant.filter(
      p => getDimValue(p, rowDim) === selectedCell.rowKey && getDimValue(p, colDim) === selectedCell.colKey
    );
    const q = drillSearch.trim();
    if (!q) return matched;
    return matched.filter(
      p =>
        matchesNormalizedSearch(p.title, q) ||
        matchesNormalizedSearch(p.positionNumber, q) ||
        matchesNormalizedSearch(p.department || '', q) ||
        matchesNormalizedSearch(p.management || '', q) ||
        matchesNormalizedSearch(p.province || '', q)
    );
  }, [selectedCell, filteredVacant, rowDim, colDim, drillSearch]);

  const handleSwap = () => {
    setRowDim(colDim);
    setColDim(rowDim);
    setSelectedCell(null);
  };

  const handleResetFilters = () => {
    setFilterCompanies([]);
    setFilterFamilies([]);
    setFilterBlocked('ALL');
    setFilterGrades([]);
    setSelectedCell(null);
  };

  const formatCellPct = (val: number, rowTotal: number) => {
    if (displayMode === 'row_pct') {
      return rowTotal > 0 ? ((val / rowTotal) * 100).toFixed(1) : '0';
    }
    return pivot.grandTotal > 0 ? ((val / pivot.grandTotal) * 100).toFixed(1) : '0';
  };

  const handleExportPivotExcel = () => {
    const headers = [
      `${pivot.rowTitle} \\ ${pivot.colTitle}`,
      ...pivot.colKeys.map(c => formatAxisLabel(colDim, c)),
      'جمع سطر',
      'سهم از کل (٪)'
    ];
    const rows = pivot.rowKeys.map(rKey => {
      const rTotal = pivot.rowTotals.get(rKey) || 0;
      const rShare = pivot.grandTotal > 0 ? ((rTotal / pivot.grandTotal) * 100).toFixed(1) : '0';
      return [
        formatAxisLabel(rowDim, rKey),
        ...pivot.colKeys.map(cKey => {
          const val = pivot.matrix.get(rKey)?.get(cKey) || 0;
          if (displayMode !== 'count' && val > 0) {
            const pct = formatCellPct(val, rTotal);
            return `${toPersianDigits(val)} (${toPersianDigits(pct)}٪)`;
          }
          return val > 0 ? toPersianDigits(val) : '۰';
        }),
        toPersianDigits(rTotal),
        `${toPersianDigits(rShare)}٪`
      ];
    });
    const footerRows = [
      [
        'جمع کل',
        ...pivot.colKeys.map(cKey => toPersianDigits(pivot.colTotals.get(cKey) || 0)),
        toPersianDigits(pivot.grandTotal),
        '۱۰۰٪'
      ]
    ];
    const data: ExtractedTableData = { headers, rows, footerRows };
    exportExcelFromElement(
      pivotCardRef.current || document.body,
      `ماتریس_تقاطعی_سمت‌های_بلاتصدی_${pivot.rowTitle}_${pivot.colTitle}`,
      data
    );
  };

  const handleExportDrillExcel = () => {
    if (!selectedCell || cellDrillPositions.length === 0) return;
    const headers = [
      'شماره سمت',
      'عنوان سمت',
      'شرکت',
      'مدیریت / واحد',
      'خانواده شغلی',
      'زیرخانواده شغلی',
      'پایه سمت',
      'شرط تحصیلی مبنا',
      'استان',
      'وضعیت بلوکه',
      'وضعیت درخواست جذب'
    ];
    const rows = cellDrillPositions.map(p => [
      toPersianDigits(p.positionNumber),
      p.title,
      COMPANIES[p.company]?.shortName || p.company,
      p.management || p.department || '—',
      p.jobFamilyName || MISSING_DATA_LABEL,
      p.jobSubFamilyName || MISSING_DATA_LABEL,
      normalizePositionGrade(p.grade) ? formatPositionGrade(p.grade) : NO_POSITION_GRADE_LABEL,
      p.degreeLevel || MISSING_DATA_LABEL,
      p.province || p.serviceProvince || MISSING_DATA_LABEL,
      p.isOrgStructureBlocked ? 'بلوکه ساختار' : 'مجاز به جذب',
      p.requestStatus || 'بدون درخواست'
    ]);
    exportExcelFromElement(
      pivotCardRef.current || document.body,
      `جزئیات_سمت‌های_بلاتصدی_${formatAxisLabel(rowDim, selectedCell.rowKey)}_${formatAxisLabel(colDim, selectedCell.colKey)}`,
      { headers, rows }
    );
  };

  const shareOfAllVacant =
    vacantPositions.length > 0
      ? Math.round((pivot.grandTotal / vacantPositions.length) * 1000) / 10
      : 0;

  return (
    <div
      ref={pivotCardRef}
      data-export-managed="true"
      className="lg:col-span-2 bg-white rounded-2xl border border-rose-200/80 shadow-sm overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="p-4 sm:p-5 bg-rose-50/50 border-b border-rose-100 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Table2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                جدول تقاطعی / محوری (Pivot Matrix) توزیع سمت‌های بلاتصدی
              </h3>
              <p className="text-[11px] text-slate-500 font-vazir-fd truncate">
                تحلیل جاری: <strong className="text-rose-800">{pivot.rowTitle}</strong> ×{' '}
                <strong className="text-rose-800">{pivot.colTitle}</strong>
                {' · '}برای مشاهده لیست سمت‌ها روی هر عدد کلیک کنید
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 bg-white border border-rose-200/80 rounded-lg p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setDisplayMode('count')}
                className={`px-2 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'count'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تعداد
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('total_pct')}
                className={`px-2 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'total_pct'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                سهم از کل
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('row_pct')}
                className={`px-2 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'row_pct'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                درصد سطری
              </button>
            </div>

            <ExportActionsMenu
              title={`توزیع سمت‌های بلاتصدی: ${pivot.rowTitle} × ${pivot.colTitle}`}
              subtitle={[
                `مجموع سمت‌های بلاتصدی: ${toPersianDigits(pivot.grandTotal)} سمت`,
                activeFilterSummary
              ]
                .filter(Boolean)
                .join('  •  ')}
              targetRef={pivotCardRef}
              hasExcel={pivot.rowKeys.length > 0 && pivot.colKeys.length > 0}
              onExportExcel={handleExportPivotExcel}
              size="xs"
              align="left"
            />
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-right font-vazir-fd tabular-nums">
          <div className="rounded-xl bg-white border border-rose-200/70 px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">سمت‌های بلاتصدی در برش جاری</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base font-extrabold text-rose-700">
                {toPersianDigits(pivot.grandTotal)}
              </span>
              {hasActiveFilter && (
                <span className="text-[10px] text-slate-500">
                  ({toPersianDigits(shareOfAllVacant)}٪ از {toPersianDigits(vacantPositions.length)})
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">مجاز به جذب / بلوکه ساختار</div>
            <div className="flex items-baseline gap-2 mt-0.5 text-sm font-extrabold">
              <span className="text-emerald-700">{toPersianDigits(pivot.openCount)} مجاز</span>
              <span className="text-slate-300">|</span>
              <span className="text-amber-700">{toPersianDigits(pivot.blockedCount)} بلوکه</span>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">ابعاد ماتریس فعال</div>
            <div className="text-sm font-extrabold text-slate-800 mt-0.5">
              {toPersianDigits(pivot.rowKeys.length)} سطر × {toPersianDigits(pivot.colKeys.length)} ستون
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 min-w-0">
            <div className="text-[10px] font-semibold text-slate-500">بیشترین تراکم در یک خانه</div>
            {pivot.maxCell > 0 ? (
              <div className="flex items-baseline gap-1.5 mt-0.5 min-w-0">
                <span className="text-sm font-extrabold text-rose-800 shrink-0">
                  {toPersianDigits(pivot.maxCell)} سمت
                </span>
                <span
                  className="text-[10px] text-slate-500 truncate"
                  title={`${formatAxisLabel(rowDim, pivot.maxCellRow)} × ${formatAxisLabel(colDim, pivot.maxCellCol)}`}
                >
                  {formatAxisLabel(rowDim, pivot.maxCellRow)} / {formatAxisLabel(colDim, pivot.maxCellCol)}
                </span>
              </div>
            ) : (
              <div className="text-sm font-bold text-slate-400 mt-0.5">—</div>
            )}
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <span className="text-slate-500">الگوهای آماده:</span>
            <select
              value={
                visiblePresets.find(pr => pr.row === rowDim && pr.col === colDim)?.id || 'custom'
              }
              onChange={e => {
                const chosen = visiblePresets.find(pr => pr.id === e.target.value);
                if (!chosen) return;
                setRowDim(chosen.row);
                setColDim(chosen.col);
                setSelectedCell(null);
              }}
              className="bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer min-w-[210px]"
            >
              <option value="custom" disabled>
                ترکیب سفارشی ({pivot.rowTitle} × {pivot.colTitle})
              </option>
              {visiblePresets.map(preset => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Custom Axis Selectors + Quick Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-2 border-t border-rose-100/90">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-slate-700 font-bold">
              <span>سطر:</span>
              <select
                value={rowDim}
                onChange={e => {
                  setRowDim(e.target.value as VacantPivotDimension);
                  setSelectedCell(null);
                }}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                {availableDimensions.map(dim => (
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
              className="p-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-700 text-slate-600 transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>

            <label className="inline-flex items-center gap-1.5 text-slate-700 font-bold">
              <span>ستون:</span>
              <select
                value={colDim}
                onChange={e => {
                  setColDim(e.target.value as VacantPivotDimension);
                  setSelectedCell(null);
                }}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                {availableDimensions.map(dim => (
                  <option key={dim} value={dim}>
                    {DIMENSION_META[dim].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="inline-flex items-center gap-1 text-slate-500 font-bold ml-0.5">
              <Filter className="w-3.5 h-3.5" />
              فیلتر سریع:
            </span>

            {showCompanyBreakdown && companyFilterOptions.length > 1 && (
              <MultiSelectFilterDropdown
                options={companyFilterOptions}
                selected={filterCompanies}
                onChange={next => {
                  setFilterCompanies(next);
                  setSelectedCell(null);
                }}
                allLabel="همه شرکت‌ها"
                selectedUnitLabel="شرکت"
                searchPlaceholder="جستجوی شرکت..."
                maxWidthClass="max-w-[170px]"
              />
            )}

            <MultiSelectFilterDropdown
              options={familyFilterOptions}
              selected={filterFamilies}
              onChange={next => {
                setFilterFamilies(next);
                setSelectedCell(null);
              }}
              allLabel="همه خانواده‌های شغلی"
              selectedUnitLabel="خانواده"
              searchPlaceholder="جستجوی خانواده شغلی..."
              maxWidthClass="max-w-[195px]"
            />

            <select
              value={filterBlocked}
              onChange={e => {
                setFilterBlocked(e.target.value as 'ALL' | 'OPEN' | 'BLOCKED');
                setSelectedCell(null);
              }}
              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10.5px] font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-rose-500"
            >
              <option value="ALL">بلوکه و مجاز (همه)</option>
              <option value="OPEN">فقط مجاز به جذب</option>
              <option value="BLOCKED">فقط بلوکه ساختار</option>
            </select>

            <MultiSelectFilterDropdown
              options={gradeFilterOptions}
              selected={filterGrades}
              onChange={next => {
                setFilterGrades(next);
                setSelectedCell(null);
              }}
              allLabel="همه پایه‌های سمت"
              selectedUnitLabel="پایه"
              searchPlaceholder="جستجوی پایه سمت..."
              maxWidthClass="max-w-[165px]"
            />

            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-colors cursor-pointer"
                title="پاک کردن فیلترهای سریع"
              >
                <RotateCcw className="w-3 h-3" />
                <span>بازنشانی</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
        <table className="w-full text-right border-collapse font-vazir-fd tabular-nums">
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
              <th className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100 border-l border-slate-200 whitespace-nowrap min-w-[175px]">
                {pivot.rowTitle} \ {pivot.colTitle}
              </th>
              {pivot.colKeys.map(cKey => (
                <th
                  key={cKey}
                  className="py-2.5 px-2.5 text-center whitespace-nowrap min-w-[68px]"
                >
                  {formatAxisLabel(colDim, cKey)}
                </th>
              ))}
              <th className="py-2.5 px-3 text-center whitespace-nowrap border-r border-slate-200 bg-rose-50 text-rose-900 min-w-[82px]">
                جمع سطر
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-xs">
            {pivot.rowKeys.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(2, pivot.colKeys.length + 2)}
                  className="py-8 px-4 text-center text-slate-500 text-xs"
                >
                  در این برش سمت بلاتصدی برای نمایش جدول تقاطعی یافت نشد.
                </td>
              </tr>
            ) : (
              pivot.rowKeys.map(rKey => {
                const rTotal = pivot.rowTotals.get(rKey) || 0;
                const rShare =
                  pivot.grandTotal > 0 ? ((rTotal / pivot.grandTotal) * 100).toFixed(1) : '0';
                return (
                  <tr key={rKey} className="hover:bg-rose-50/25 transition-colors">
                    <td className="py-2 px-3 font-semibold text-slate-800 sticky right-0 z-10 bg-white border-l border-slate-200/80 whitespace-nowrap">
                      {formatAxisLabel(rowDim, rKey)}
                    </td>
                    {pivot.colKeys.map(cKey => {
                      const val = pivot.matrix.get(rKey)?.get(cKey) || 0;
                      const isSelected =
                        selectedCell?.rowKey === rKey && selectedCell?.colKey === cKey;
                      const pct = val > 0 ? formatCellPct(val, rTotal) : '0';
                      return (
                        <td
                          key={cKey}
                          onClick={
                            val > 0
                              ? () => {
                                  setDrillSearch('');
                                  setSelectedCell(prev =>
                                    prev?.rowKey === rKey && prev?.colKey === cKey
                                      ? null
                                      : { rowKey: rKey, colKey: cKey, count: val }
                                  );
                                }
                              : undefined
                          }
                          title={
                            val > 0
                              ? `${formatAxisLabel(rowDim, rKey)} × ${formatAxisLabel(colDim, cKey)}: ${toPersianDigits(val)} سمت (کلیک برای مشاهده فهرست)`
                              : undefined
                          }
                          className={`py-2 px-2 text-center whitespace-nowrap transition-all ${getPivotCellTone(
                            val,
                            pivot.maxCell
                          )} ${
                            val > 0 ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-rose-500' : ''
                          } ${isSelected ? 'ring-2 ring-inset ring-rose-600 bg-rose-200/95' : ''}`}
                        >
                          {val > 0 ? (
                            <div className="leading-tight">
                              <span className="text-[11px]">{toPersianDigits(val)}</span>
                              {displayMode !== 'count' && (
                                <span className="block text-[9.5px] font-medium opacity-80">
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
                    <td className="py-2 px-3 text-center font-bold border-r border-slate-200/80 bg-slate-50/90 text-rose-800 whitespace-nowrap">
                      <div className="leading-tight">
                        <span>{toPersianDigits(rTotal)}</span>
                        {displayMode !== 'count' && (
                          <span className="block text-[9.5px] font-medium text-slate-500">
                            {toPersianDigits(rShare)}٪
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {pivot.rowKeys.length > 0 && (
            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-slate-100 border-t border-slate-300/80 text-xs font-extrabold text-slate-900">
                <td className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                  جمع کل
                </td>
                {pivot.colKeys.map(cKey => {
                  const colTotal = pivot.colTotals.get(cKey) || 0;
                  const cPct =
                    colTotal > 0 && pivot.grandTotal > 0
                      ? ((colTotal / pivot.grandTotal) * 100).toFixed(1)
                      : '0';
                  return (
                    <td key={cKey} className="py-2.5 px-2.5 text-center whitespace-nowrap text-slate-800">
                      <div className="leading-tight">
                        <span>{colTotal > 0 ? toPersianDigits(colTotal) : '۰'}</span>
                        {displayMode === 'total_pct' && colTotal > 0 && (
                          <span className="block text-[9.5px] font-medium text-slate-500">
                            {toPersianDigits(cPct)}٪
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
                <td className="py-2.5 px-3 text-center border-r border-slate-200 bg-rose-100 text-rose-950 whitespace-nowrap">
                  <div className="leading-tight">
                    <span>{toPersianDigits(pivot.grandTotal)} سمت</span>
                    {displayMode !== 'count' && (
                      <span className="block text-[9.5px] font-semibold text-rose-800">۱۰۰٪</span>
                    )}
                  </div>
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Expandable Drill-down Panel when a cell is clicked */}
      {selectedCell && (
        <div className="border-t-2 border-rose-300 bg-rose-50/40 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
              <span>سمت‌های بلاتصدی خانه انتخاب‌شده:</span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-rose-800">
                {formatAxisLabel(rowDim, selectedCell.rowKey)}
              </span>
              <span className="text-slate-400">×</span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-rose-800">
                {formatAxisLabel(colDim, selectedCell.colKey)}
              </span>
              <span className="text-[11px] font-vazir-fd text-slate-600">
                ({toPersianDigits(cellDrillPositions.length)} سمت)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-48 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={drillSearch}
                  onChange={e => setDrillSearch(e.target.value)}
                  placeholder="جستجو در این خانه..."
                  className="w-full pr-8 pl-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-800 focus:outline-none focus:border-rose-500"
                />
              </div>

              <button
                type="button"
                onClick={handleExportDrillExcel}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                خروجی اکسل خانه
              </button>

              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                title="بستن جزئیات"
                className="p-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-rose-200/80 bg-white overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-right text-[11px] border-collapse font-vazir-fd tabular-nums">
              <thead className="sticky top-0 bg-slate-100 font-bold text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-2.5 whitespace-nowrap">شماره سمت</th>
                  <th className="py-2 px-2.5">عنوان سمت</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">شرکت</th>
                  <th className="py-2 px-2.5">خانواده / زیرخانواده</th>
                  <th className="py-2 px-2 text-center whitespace-nowrap">پایه</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">مقطع مبنا</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">استان</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cellDrillPositions.slice(0, 150).map(p => (
                  <tr
                    key={p.id}
                    onClick={() => onSelectPosition(p)}
                    className="hover:bg-rose-50/50 cursor-pointer transition-colors"
                  >
                    <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {toPersianDigits(p.positionNumber)}
                    </td>
                    <td className="py-1.5 px-2.5 font-semibold text-slate-800">{p.title}</td>
                    <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                      {COMPANIES[p.company]?.shortName || p.company}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600">
                      {p.jobFamilyName || MISSING_DATA_LABEL}
                      {p.jobSubFamilyName ? ` / ${p.jobSubFamilyName}` : ''}
                    </td>
                    <td className="py-1.5 px-2 text-center font-bold text-slate-700 whitespace-nowrap">
                      {normalizePositionGrade(p.grade) ? formatPositionGrade(p.grade) : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                      {p.degreeLevel || '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                      {p.province || p.serviceProvince || '—'}
                    </td>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">
                      {p.isOrgStructureBlocked ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          بلوکه ساختار
                        </span>
                      ) : (
                        <span className="text-slate-600">{p.requestStatus || 'بدون درخواست'}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {cellDrillPositions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      موردی مطابق جستجو یافت نشد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {cellDrillPositions.length > 150 && (
              <div className="py-2 px-3 bg-slate-50 border-t border-slate-200 text-[10.5px] text-slate-500 text-center">
                نمایش ۱۵۰ سمت اول از {toPersianDigits(cellDrillPositions.length)} سمت. برای دریافت فهرست کامل از دکمه «خروجی اکسل خانه» استفاده کنید.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
