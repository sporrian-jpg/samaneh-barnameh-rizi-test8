import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Briefcase,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Download,
  GraduationCap,
  Info,
  Layers,
  MapPin,
  Search,
  Table2,
  Trash2,
  Upload,
  UserX,
  Users
} from 'lucide-react';
import {
  COMPANIES,
  CompanyCode,
  MISSING_DATA_LABEL,
  Position,
  WaitingForPositionEntry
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
  downloadWaitingForPositionTemplate,
  inferCompanyCode,
  parseWaitingForPositionFile,
  resolveWaitingRetirementDate
} from '../utils/waitingForPositionParser';
import {
  clearWaitingEntriesFromDb,
  loadWaitingEntriesFromDb,
  saveWaitingEntriesToDb
} from '../utils/positionsStorage';
import { ExportActionsMenu } from './ExportActionsMenu';
import { ExtractedTableData, exportExcelFromElement } from '../utils/exportContent';
import { VacantPositionsPivotMatrix } from './VacantPositionsPivotMatrix';

interface VacantAndWaitingTabPanelProps {
  positions: Position[];
  todayJalali: { year: number; month: number; day: number };
  onSelectPosition: (pos: Position) => void;
  showCompanyBreakdown: boolean;
}

const WAITING_META_KEY = 'mop_waiting_for_position_meta_v1';

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

const WAITING_EMPLOYMENT_CATEGORIES = [
  'رسمی',
  'پیمانی',
  'کارگر (رسمی)',
  'قرارداد مدت معین'
] as const;

const WAITING_REPORT_DIMENSIONS = [
  { key: 'reason', label: 'علت انتظار سمت / بلاسمتی', desc: 'مرخصی طولانی‌مدت، غیبت، بازآرایی ساختار و سایر علل', icon: Users },
  { key: 'employment', label: 'رابطه استخدامی', desc: 'رسمی، پیمانی، کارگر (رسمی)، قرارداد مدت معین', icon: Briefcase },
  { key: 'age', label: 'توزیع سنی و گروه‌های سنی', desc: 'میانگین سن و هرم سنی شاغلین منتظر سمت', icon: Calendar },
  { key: 'tenure', label: 'سابقه خدمت و افق بازنشستگی', desc: 'توزیع سنوات خدمت و آستانه بازنشستگی', icon: Clock },
  { key: 'personal_grade', label: 'پایه شخصی (به‌جای پایه سمت)', desc: 'توزیع پایه شخصی و انطباق با مقررات استخدامی', icon: Award },
  { key: 'education', label: 'تحصیلات و مقطع تحصیلی', desc: 'توزیع مدرک تحصیلی، رشته و دانشگاه', icon: GraduationCap },
  { key: 'demographics', label: 'جنسیت، استان و شرایط کار', desc: 'ترکیب جمعیتی، محل خدمت و وضعیت خدمت', icon: MapPin },
  { key: 'company', label: 'تفکیک شرکت و واحد سازمانی', desc: 'توزیع در ستاد، شرکت‌های اصلی و تابعه', icon: Building2 }
] as const;


function buildSortedBreakdown(values: (string | undefined)[], fallback = MISSING_DATA_LABEL) {
  const map = new Map<string, number>();
  for (const raw of values) {
    const label = (raw || '').trim() || fallback;
    map.set(label, (map.get(label) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      if (a.label === fallback && b.label !== fallback) return 1;
      if (b.label === fallback && a.label !== fallback) return -1;
      return b.count - a.count;
    });
}

type WaitingPivotDimension =
  | 'employmentType'
  | 'gender'
  | 'personalGrade'
  | 'degree'
  | 'ageGroup'
  | 'tenureGroup'
  | 'company'
  | 'previousJobFamily'
  | 'waitingReason'
  | 'province';

const WAITING_PIVOT_DIMENSIONS: { key: WaitingPivotDimension; label: string }[] = [
  { key: 'employmentType', label: 'رابطه استخدامی' },
  { key: 'gender', label: 'جنسیت' },
  { key: 'personalGrade', label: 'پایه شخصی' },
  { key: 'degree', label: 'سطح تحصیلی' },
  { key: 'ageGroup', label: 'رده سنی' },
  { key: 'tenureGroup', label: 'بازه سابقه خدمت' },
  { key: 'company', label: 'شرکت اصلی' },
  { key: 'previousJobFamily', label: 'خانواده شغلی سمت قبل' },
  { key: 'waitingReason', label: 'علت منتظر سمت شدن' },
  { key: 'province', label: 'استان محل خدمت' }
];

const WAITING_PIVOT_PRESETS: {
  id: string;
  label: string;
  row: WaitingPivotDimension;
  col: WaitingPivotDimension;
}[] = [
  { id: 'emp_gender', label: 'رابطه استخدامی × جنسیت', row: 'employmentType', col: 'gender' },
  { id: 'age_tenure', label: 'رده سنی × سابقه خدمت', row: 'ageGroup', col: 'tenureGroup' },
  { id: 'grade_degree', label: 'پایه شخصی × سطح تحصیلی', row: 'personalGrade', col: 'degree' },
  { id: 'family_degree', label: 'خانواده شغلی × سطح تحصیلی', row: 'previousJobFamily', col: 'degree' },
  { id: 'comp_emp', label: 'شرکت × رابطه استخدامی', row: 'company', col: 'employmentType' },
  { id: 'reason_emp', label: 'علت انتظار × رابطه استخدامی', row: 'waitingReason', col: 'employmentType' }
];

const AGE_BUCKET_ORDER = ['زیر ۳۰ سال', '۳۰ تا ۳۹ سال', '۴۰ تا ۴۹ سال', '۵۰ تا ۵۹ سال', '۶۰ سال به بالا', MISSING_DATA_LABEL];
const TENURE_BUCKET_ORDER = ['زیر ۵ سال', '۵ تا ۹ سال', '۱۰ تا ۱۹ سال', '۲۰ تا ۲۹ سال', '۳۰ سال به بالا', MISSING_DATA_LABEL];

function getWaitingPivotValue(entry: WaitingForPositionEntry, dim: WaitingPivotDimension): string {
  switch (dim) {
    case 'employmentType':
      return (entry.employmentType || '').trim() || MISSING_DATA_LABEL;
    case 'gender':
      return (entry.gender || '').trim() || MISSING_DATA_LABEL;
    case 'personalGrade':
      return normalizePositionGrade(entry.personalGrade) || 'فاقد پایه شخصی';
    case 'degree':
      return (entry.degree || '').trim() || MISSING_DATA_LABEL;
    case 'ageGroup':
      if (entry.age === undefined || !Number.isFinite(entry.age)) return MISSING_DATA_LABEL;
      if (entry.age < 30) return 'زیر ۳۰ سال';
      if (entry.age < 40) return '۳۰ تا ۳۹ سال';
      if (entry.age < 50) return '۴۰ تا ۴۹ سال';
      if (entry.age < 60) return '۵۰ تا ۵۹ سال';
      return '۶۰ سال به بالا';
    case 'tenureGroup':
      if (entry.tenureYears === undefined || !Number.isFinite(entry.tenureYears)) return MISSING_DATA_LABEL;
      if (entry.tenureYears < 5) return 'زیر ۵ سال';
      if (entry.tenureYears < 10) return '۵ تا ۹ سال';
      if (entry.tenureYears < 20) return '۱۰ تا ۱۹ سال';
      if (entry.tenureYears < 30) return '۲۰ تا ۲۹ سال';
      return '۳۰ سال به بالا';
    case 'company': {
      const rc = entry.company || inferCompanyCode(entry.companyName);
      return rc ? COMPANIES[rc].name : (entry.companyName || '').trim() || MISSING_DATA_LABEL;
    }
    case 'previousJobFamily':
      return (entry.previousJobFamily || '').trim() || MISSING_DATA_LABEL;
    case 'waitingReason':
      return (entry.waitingReason || '').trim() || MISSING_DATA_LABEL;
    case 'province':
      return (entry.province || '').trim() || MISSING_DATA_LABEL;
  }
}

function sortWaitingPivotKeys(
  keys: string[],
  dim: WaitingPivotDimension,
  totals: Map<string, number>
): string[] {
  if (dim === 'ageGroup') {
    return [...keys].sort((a, b) => AGE_BUCKET_ORDER.indexOf(a) - AGE_BUCKET_ORDER.indexOf(b));
  }
  if (dim === 'tenureGroup') {
    return [...keys].sort((a, b) => TENURE_BUCKET_ORDER.indexOf(a) - TENURE_BUCKET_ORDER.indexOf(b));
  }
  if (dim === 'personalGrade') {
    return [...keys].sort((a, b) => {
      if (a === 'فاقد پایه شخصی') return 1;
      if (b === 'فاقد پایه شخصی') return -1;
      return comparePositionGrades(a, b);
    });
  }
  return [...keys].sort((a, b) => {
    if (a === MISSING_DATA_LABEL && b !== MISSING_DATA_LABEL) return 1;
    if (b === MISSING_DATA_LABEL && a !== MISSING_DATA_LABEL) return -1;
    return (totals.get(b) || 0) - (totals.get(a) || 0);
  });
}

function formatWaitingPivotAxisLabel(value: string, dim: WaitingPivotDimension): string {
  if (dim === 'personalGrade' && value !== 'فاقد پایه شخصی') {
    return `پایه ${formatPositionGrade(value)}`;
  }
  return value;
}

function getPivotCellTone(val: number, maxVal: number): string {
  if (val <= 0 || maxVal <= 0) return 'text-slate-300';
  const ratio = val / maxVal;
  if (ratio >= 0.75) return 'bg-violet-200/80 text-violet-950 font-extrabold';
  if (ratio >= 0.45) return 'bg-violet-100/90 text-violet-900 font-bold';
  if (ratio >= 0.2) return 'bg-violet-50 text-slate-900 font-semibold';
  return 'text-slate-800 font-semibold';
}

export const VacantAndWaitingTabPanel: React.FC<VacantAndWaitingTabPanelProps> = ({
  positions,
  todayJalali,
  onSelectPosition,
  showCompanyBreakdown
}) => {
  const [rosterTab, setRosterTab] = useState<'vacant' | 'waiting'>('vacant');
  const [searchQuery, setSearchQuery] = useState('');
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterPageSize, setRosterPageSize] = useState(50);
  const [pivotRowDim, setPivotRowDim] = useState<WaitingPivotDimension>('employmentType');
  const [pivotColDim, setPivotColDim] = useState<WaitingPivotDimension>('gender');
  const [pivotDisplayMode, setPivotDisplayMode] = useState<'count' | 'count_pct'>('count');

  // Uploaded waiting-for-position dataset (persisted in IndexedDB)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const vacantAnalysisRef = useRef<HTMLDivElement | null>(null);
  const pivotCardRef = useRef<HTMLDivElement | null>(null);
  const companyBreakdownRef = useRef<HTMLDivElement | null>(null);
  const rosterCardRef = useRef<HTMLDivElement | null>(null);
  const [waitingEntries, setWaitingEntries] = useState<WaitingForPositionEntry[]>([]);
  const [waitingMeta, setWaitingMeta] = useState<{ fileName: string; sheetName: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    let active = true;
    void loadWaitingEntriesFromDb().then(saved => {
      if (!active || !saved || !Array.isArray(saved) || saved.length === 0) return;
      setWaitingEntries(saved);
      try {
        const rawMeta = window.localStorage.getItem(WAITING_META_KEY);
        if (rawMeta) {
          const parsed = JSON.parse(rawMeta) as { fileName?: string; sheetName?: string };
          if (parsed.fileName) {
            setWaitingMeta({
              fileName: parsed.fileName,
              sheetName: parsed.sheetName || ''
            });
          }
        }
      } catch {
        // ignore localStorage read errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTriggerUpload = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    setIsUploading(true);
    try {
      const result = await parseWaitingForPositionFile(file, todayJalali);
      setWaitingEntries(result.entries);
      const nextMeta = { fileName: file.name, sheetName: result.sheetName };
      setWaitingMeta(nextMeta);
      setRosterTab('waiting');
      await saveWaitingEntriesToDb(result.entries);
      try {
        window.localStorage.setItem(WAITING_META_KEY, JSON.stringify(nextMeta));
      } catch {
        // ignore localStorage write errors
      }
    } catch (err) {
      setUploadError(
        err instanceof Error && err.message
          ? err.message
          : 'خطا در خواندن فایل افراد منتظر سمت. لطفاً فایل اکسل معتبر (.xlsx / .xls / .csv) انتخاب کنید.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleClearWaitingFile = async () => {
    setWaitingEntries([]);
    setWaitingMeta(null);
    setUploadError('');
    await clearWaitingEntriesFromDb();
    try {
      window.localStorage.removeItem(WAITING_META_KEY);
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    const todayTotalDays = todayJalali.year * 365 + todayJalali.month * 30 + todayJalali.day;
    const totalPositions = positions.length;

    let vacantTotal = 0;
    let vacantKey = 0;

    let vacantUnder6m = 0;
    let vacant6to12m = 0;
    let vacant1to2y = 0;
    let vacantOver2y = 0;
    let vacantNoDate = 0;

    const reasonMap = new Map<string, number>();
    const familyMap = new Map<
      string,
      { code: string; name: string; total: number; vacant: number }
    >();
    const companyMap = new Map<
      CompanyCode,
      {
        code: CompanyCode;
        total: number;
        vacant: number;
      }
    >();

    let occupiedTotal = 0;

    const vacantList: Position[] = [];

    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];

      const famKey = p.jobFamilyCode || p.jobFamilyName || 'UNKNOWN';
      const famEntry = familyMap.get(famKey) || {
        code: p.jobFamilyCode || '',
        name: p.jobFamilyName || MISSING_DATA_LABEL,
        total: 0,
        vacant: 0
      };
      famEntry.total += 1;

      const compEntry = companyMap.get(p.company) || {
        code: p.company,
        total: 0,
        vacant: 0
      };
      compEntry.total += 1;

      if (p.occupancyStatus === 'بلاتصدی') {
        vacantTotal += 1;
        famEntry.vacant += 1;
        compEntry.vacant += 1;
        vacantList.push(p);

        if (p.isKeyPosition) vacantKey += 1;

        const reason = (p.vacantReason || '').trim();
        if (reason && reason !== MISSING_DATA_LABEL && reason !== '-' && reason !== '—') {
          reasonMap.set(reason, (reasonMap.get(reason) || 0) + 1);
        }

        const rawDate = (p.vacantDate || '').trim();
        if (rawDate) {
          const parts = parsePersianDateParts(rawDate);
          const vy = Number(toEnglishDigits(parts.year || ''));
          const vm = Number(toEnglishDigits(parts.month || ''));
          const vd = Number(toEnglishDigits(parts.day || ''));
          if (Number.isFinite(vy) && vy >= 1300 && vy <= todayJalali.year + 1) {
            const safeM = Number.isFinite(vm) && vm >= 1 && vm <= 12 ? vm : 6;
            const safeD = Number.isFinite(vd) && vd >= 1 && vd <= 31 ? vd : 15;
            const diffDays = Math.max(0, todayTotalDays - (vy * 365 + safeM * 30 + safeD));
            if (diffDays < 180) vacantUnder6m += 1;
            else if (diffDays < 365) vacant6to12m += 1;
            else if (diffDays < 730) vacant1to2y += 1;
            else vacantOver2y += 1;
          } else {
            vacantNoDate += 1;
          }
        } else {
          vacantNoDate += 1;
        }
      } else if (p.occupancyStatus === 'دارای شاغل') {
        occupiedTotal += 1;
      }

      familyMap.set(famKey, famEntry);
      companyMap.set(p.company, compEntry);
    }

    const familyRows = Array.from(familyMap.values())
      .filter(f => f.vacant > 0)
      .map(f => ({
        ...f,
        vacantPct: f.total > 0 ? Math.round((f.vacant / f.total) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.vacant - a.vacant || b.vacantPct - a.vacantPct);

    const companyRows = COMPANY_ORDER.map(c => companyMap.get(c))
      .filter((r): r is NonNullable<typeof r> => Boolean(r && r.total > 0));

    const topReasons = Array.from(reasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const hasValidDates = vacantUnder6m + vacant6to12m + vacant1to2y + vacantOver2y > 0;

    return {
      totalPositions,
      occupiedTotal,
      vacantTotal,
      vacantPct: totalPositions > 0 ? Math.round((vacantTotal / totalPositions) * 1000) / 10 : 0,
      vacantKey,
      durationRows: [
        { key: 'u6m', label: 'کمتر از ۶ ماه', count: vacantUnder6m },
        { key: '6to12', label: '۶ تا ۱۲ ماه', count: vacant6to12m },
        { key: '1to2y', label: '۱ تا ۲ سال', count: vacant1to2y },
        { key: 'o2y', label: 'بیش از ۲ سال', count: vacantOver2y },
        { key: 'none', label: 'فاقد تاریخ', count: vacantNoDate }
      ],
      hasValidDates,
      topReasons,
      familyRows,
      companyRows,
      vacantList
    };
  }, [positions, todayJalali]);

  // Analytics computed strictly from uploaded waiting-for-position file (NO position grade)
  const waitingStats = useMemo(() => {
    const total = waitingEntries.length;
    if (total === 0) return null;

    let ageSum = 0;
    let ageCount = 0;
    let tenureSum = 0;
    let tenureCount = 0;
    let nearRet2y = 0;
    let ret2to5y = 0;
    let ret5to10y = 0;
    let retOver10y = 0;

    const ageBuckets = { u30: 0, a30_39: 0, a40_49: 0, a50_59: 0, a60p: 0 };
    const tenureBuckets = { u5: 0, t5_10: 0, t10_20: 0, t20_30: 0, t30p: 0 };

    const gradeMap = new Map<string, number>();
    const companyCounts = new Map<CompanyCode, number>();
    const empGenderMap = new Map<string, { label: string; male: number; female: number; other: number; total: number }>();
    let empGenderMaleTotal = 0;
    let empGenderFemaleTotal = 0;
    let empGenderOtherTotal = 0;

    for (const e of waitingEntries) {
      const resolvedCompany = e.company || inferCompanyCode(e.companyName);
      if (resolvedCompany) {
        companyCounts.set(resolvedCompany, (companyCounts.get(resolvedCompany) || 0) + 1);
      }

      const empLabel = (e.employmentType || '').trim() || MISSING_DATA_LABEL;
      const gRaw = (e.gender || '').trim();
      const row = empGenderMap.get(empLabel) || {
        label: empLabel,
        male: 0,
        female: 0,
        other: 0,
        total: 0
      };
      row.total += 1;
      if (gRaw === 'مرد') {
        row.male += 1;
        empGenderMaleTotal += 1;
      } else if (gRaw === 'زن') {
        row.female += 1;
        empGenderFemaleTotal += 1;
      } else {
        row.other += 1;
        empGenderOtherTotal += 1;
      }
      empGenderMap.set(empLabel, row);

      if (e.age !== undefined && Number.isFinite(e.age)) {
        ageSum += e.age;
        ageCount += 1;
        if (e.age < 30) ageBuckets.u30 += 1;
        else if (e.age < 40) ageBuckets.a30_39 += 1;
        else if (e.age < 50) ageBuckets.a40_49 += 1;
        else if (e.age < 60) ageBuckets.a50_59 += 1;
        else ageBuckets.a60p += 1;
      }

      if (e.tenureYears !== undefined && Number.isFinite(e.tenureYears)) {
        tenureSum += e.tenureYears;
        tenureCount += 1;
        if (e.tenureYears < 5) tenureBuckets.u5 += 1;
        else if (e.tenureYears < 10) tenureBuckets.t5_10 += 1;
        else if (e.tenureYears < 20) tenureBuckets.t10_20 += 1;
        else if (e.tenureYears < 30) tenureBuckets.t20_30 += 1;
        else tenureBuckets.t30p += 1;
      }

      if (e.yearsToRetirement !== undefined && Number.isFinite(e.yearsToRetirement)) {
        if (e.yearsToRetirement <= 2) nearRet2y += 1;
        else if (e.yearsToRetirement <= 5) ret2to5y += 1;
        else if (e.yearsToRetirement <= 10) ret5to10y += 1;
        else retOver10y += 1;
      }

      const pg = normalizePositionGrade(e.personalGrade) || 'فاقد پایه شخصی';
      gradeMap.set(pg, (gradeMap.get(pg) || 0) + 1);
    }

    const employmentGenderRows = Array.from(empGenderMap.values()).sort((a, b) => {
      if (a.label === MISSING_DATA_LABEL && b.label !== MISSING_DATA_LABEL) return 1;
      if (b.label === MISSING_DATA_LABEL && a.label !== MISSING_DATA_LABEL) return -1;
      return b.total - a.total;
    });

    const personalGrades = Array.from(gradeMap.entries())
      .map(([grade, count]) => ({ grade, count }))
      .sort((a, b) => {
        if (a.grade === 'فاقد پایه شخصی') return 1;
        if (b.grade === 'فاقد پایه شخصی') return -1;
        return comparePositionGrades(a.grade, b.grade);
      });

    return {
      total,
      ageTotal: ageCount,
      tenureTotal: tenureCount,
      avgAge: ageCount > 0 ? Math.round((ageSum / ageCount) * 10) / 10 : null,
      avgTenure: tenureCount > 0 ? Math.round((tenureSum / tenureCount) * 10) / 10 : null,
      hasRetHorizon: nearRet2y + ret2to5y + ret5to10y + retOver10y > 0,
      nearRet2y,
      ret2to5y,
      ret5to10y,
      retOver10y,
      ageRows: [
        { key: 'u30', label: 'زیر ۳۰ سال', count: ageBuckets.u30 },
        { key: '30', label: '۳۰ تا ۳۹ سال', count: ageBuckets.a30_39 },
        { key: '40', label: '۴۰ تا ۴۹ سال', count: ageBuckets.a40_49 },
        { key: '50', label: '۵۰ تا ۵۹ سال', count: ageBuckets.a50_59 },
        { key: '60', label: '۶۰ سال به بالا', count: ageBuckets.a60p }
      ],
      tenureRows: [
        { key: 'u5', label: 'زیر ۵ سال', count: tenureBuckets.u5 },
        { key: '5', label: '۵ تا ۹ سال', count: tenureBuckets.t5_10 },
        { key: '10', label: '۱۰ تا ۱۹ سال', count: tenureBuckets.t10_20 },
        { key: '20', label: '۲۰ تا ۲۹ سال', count: tenureBuckets.t20_30 },
        { key: '30', label: '۳۰ سال به بالا', count: tenureBuckets.t30p }
      ],
      employmentGenderRows,
      empGenderMaleTotal,
      empGenderFemaleTotal,
      empGenderOtherTotal,
      employmentTypes: buildSortedBreakdown(waitingEntries.map(e => e.employmentType)),
      degrees: buildSortedBreakdown(waitingEntries.map(e => e.degree)),
      genders: buildSortedBreakdown(waitingEntries.map(e => e.gender)),
      workConditions: buildSortedBreakdown(waitingEntries.map(e => e.workCondition)),
      provinces: buildSortedBreakdown(waitingEntries.map(e => e.province)),
      companies: buildSortedBreakdown(
        waitingEntries.map(e => {
          const rc = e.company || inferCompanyCode(e.companyName);
          return rc ? COMPANIES[rc].name : e.companyName;
        })
      ),
      reasons: buildSortedBreakdown(waitingEntries.map(e => e.waitingReason)),
      personalGrades,
      companyCounts,
      hasAgeData: ageCount > 0,
      hasTenureData: tenureCount > 0
    };
  }, [waitingEntries]);

  const waitingPivot = useMemo(() => {
    const rowTitle =
      WAITING_PIVOT_DIMENSIONS.find(d => d.key === pivotRowDim)?.label || '';
    const colTitle =
      WAITING_PIVOT_DIMENSIONS.find(d => d.key === pivotColDim)?.label || '';

    const matrix = new Map<string, Map<string, number>>();
    const rowTotalsMap = new Map<string, number>();
    const colTotalsMap = new Map<string, number>();
    let grandTotal = 0;
    let maxCell = 0;

    for (const entry of waitingEntries) {
      const rKey = getWaitingPivotValue(entry, pivotRowDim);
      const cKey = getWaitingPivotValue(entry, pivotColDim);
      let rowMap = matrix.get(rKey);
      if (!rowMap) {
        rowMap = new Map<string, number>();
        matrix.set(rKey, rowMap);
      }
      const nextVal = (rowMap.get(cKey) || 0) + 1;
      rowMap.set(cKey, nextVal);
      if (nextVal > maxCell) maxCell = nextVal;
      rowTotalsMap.set(rKey, (rowTotalsMap.get(rKey) || 0) + 1);
      colTotalsMap.set(cKey, (colTotalsMap.get(cKey) || 0) + 1);
      grandTotal += 1;
    }

    const rowKeys = sortWaitingPivotKeys(Array.from(rowTotalsMap.keys()), pivotRowDim, rowTotalsMap);
    const colKeys = sortWaitingPivotKeys(Array.from(colTotalsMap.keys()), pivotColDim, colTotalsMap);
    const rowTotals = rowKeys.map(k => rowTotalsMap.get(k) || 0);
    const colTotals = colKeys.map(k => colTotalsMap.get(k) || 0);

    return {
      rowTitle,
      colTitle,
      rowKeys,
      colKeys,
      matrix,
      rowTotals,
      colTotals,
      grandTotal,
      maxCell
    };
  }, [waitingEntries, pivotRowDim, pivotColDim]);

  const allFilteredVacantRows = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return stats.vacantList;
    return stats.vacantList.filter(
      p =>
        matchesNormalizedSearch(p.title, q) ||
        matchesNormalizedSearch(p.positionNumber, q) ||
        matchesNormalizedSearch(p.jobFamilyName || '', q) ||
        matchesNormalizedSearch(p.department || '', q) ||
        matchesNormalizedSearch(p.vacantReason || '', q)
    );
  }, [stats.vacantList, searchQuery]);

  const allFilteredWaitingRows = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return waitingEntries;
    return waitingEntries.filter(
      e =>
        matchesNormalizedSearch(e.fullName || '', q) ||
        matchesNormalizedSearch(e.personnelCode || '', q) ||
        matchesNormalizedSearch(e.employmentType || '', q) ||
        matchesNormalizedSearch(e.degree || '', q) ||
        matchesNormalizedSearch(e.companyName || (e.company ? COMPANIES[e.company].name : ''), q) ||
        matchesNormalizedSearch(e.previousJobFamily || '', q) ||
        matchesNormalizedSearch(e.waitingReason || '', q)
    );
  }, [waitingEntries, searchQuery]);

  useEffect(() => {
    setRosterPage(1);
  }, [rosterTab, searchQuery, rosterPageSize, waitingEntries.length, stats.vacantList.length]);

  const totalRosterFiltered =
    rosterTab === 'vacant' ? allFilteredVacantRows.length : allFilteredWaitingRows.length;
  const totalRosterPages = Math.max(1, Math.ceil(totalRosterFiltered / rosterPageSize));
  const safeRosterPage = Math.min(rosterPage, totalRosterPages);
  const rosterStartIdx = (safeRosterPage - 1) * rosterPageSize;
  const rosterEndIdx = Math.min(rosterStartIdx + rosterPageSize, totalRosterFiltered);

  const filteredVacantRows = useMemo(
    () => allFilteredVacantRows.slice(rosterStartIdx, rosterStartIdx + rosterPageSize),
    [allFilteredVacantRows, rosterStartIdx, rosterPageSize]
  );

  const filteredWaitingUploadedRows = useMemo(
    () => allFilteredWaitingRows.slice(rosterStartIdx, rosterStartIdx + rosterPageSize),
    [allFilteredWaitingRows, rosterStartIdx, rosterPageSize]
  );

  const handleExportFullRosterExcel = () => {
    const container = rosterCardRef.current || document.body;
    if (rosterTab === 'vacant') {
      const fullData: ExtractedTableData = {
        headers: ['شماره سمت', 'عنوان سمت', 'خانواده شغلی', 'پایه', 'تاریخ بلاتصدی'],
        rows: allFilteredVacantRows.map(p => [
          toPersianDigits(p.positionNumber),
          p.title,
          p.jobFamilyName || MISSING_DATA_LABEL,
          normalizePositionGrade(p.grade) ? formatPositionGrade(p.grade) : '—',
          p.vacantDate ? toPersianDigits(p.vacantDate) : '—'
        ])
      };
      exportExcelFromElement(container, 'فهرست سمت‌های بلاتصدی', fullData);
    } else {
      const fullData: ExtractedTableData = {
        headers: [
          'نام و نام خانوادگی',
          'شماره پرسنلی',
          'رابطه استخدامی',
          'پایه شخصی',
          'سطح تحصیلی',
          'سابقه',
          'تاریخ بازنشستگی کارمند',
          'شرکت',
          'خانواده شغلی سمت قبل',
          'علت منتظر سمت شدن کارمند'
        ],
        rows: allFilteredWaitingRows.map(e => {
          const retDate = resolveWaitingRetirementDate(e, todayJalali);
          return [
            e.fullName || MISSING_DATA_LABEL,
            e.personnelCode ? toPersianDigits(e.personnelCode) : '—',
            e.employmentType || MISSING_DATA_LABEL,
            e.personalGrade ? formatPositionGrade(e.personalGrade) : '—',
            e.degree || MISSING_DATA_LABEL,
            e.tenureYears !== undefined ? toPersianDigits(e.tenureYears) : '—',
            retDate ? toPersianDigits(retDate) : '—',
            e.company ? COMPANIES[e.company].name : e.companyName || '—',
            e.previousJobFamily || '—',
            e.waitingReason || '—'
          ];
        })
      };
      exportExcelFromElement(container, 'فهرست شاغلین منتظر سمت و بلاسمت', fullData);
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 1. Executive Summary Cards */}
      <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-500">کل سمت‌های بلاتصدی موجود</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-rose-700">
              {toPersianDigits(stats.vacantTotal)}
            </span>
            <span className="text-[11px] font-vazir-fd font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70">
              {toPersianDigits(stats.vacantPct)}٪
            </span>
          </div>
          <div className="text-[10.5px] text-slate-500 font-vazir-fd">
            از مجموع {toPersianDigits(stats.totalPositions)} سمت سازمانی{stats.vacantKey > 0 ? ` · سمت‌های کلیدی: ${toPersianDigits(stats.vacantKey)}` : ''}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-500">افراد شاغل بدون سمت (منتظر سمت / بلاسمت)</div>
          {waitingStats ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-violet-700">
                  {toPersianDigits(waitingStats.total)}
                </span>
                <span className="text-[11px] font-vazir-fd font-semibold text-slate-500">نفر</span>
              </div>
              <div className="text-[10.5px] text-slate-500 font-vazir-fd truncate">
                {waitingMeta?.fileName ? `فایل: ${waitingMeta.fileName}` : 'بارگذاری‌شده'}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-base font-extrabold text-violet-700">منتظر بارگذاری</span>
              </div>
              <div className="text-[10.5px] text-slate-500 font-vazir-fd">
                مرخصی طولانی‌مدت، غیبت، بازآرایی ساختار و سایر موارد بدون انتصاب
              </div>
            </>
          )}
        </div>
      </div>

      {/* 2. Left Column: Vacant Positions Analysis */}
      <div
        ref={vacantAnalysisRef}
        data-export-managed="true"
        className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-rose-600 shrink-0" />
            <span>الف) تحلیل وضعیت سمت‌های بلاتصدی</span>
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
              {toPersianDigits(stats.vacantTotal)} سمت
            </span>
            <ExportActionsMenu
              title="تحلیل وضعیت سمت‌های بلاتصدی"
              subtitle={`تعداد سمت‌های بلاتصدی: ${toPersianDigits(stats.vacantTotal)}`}
              targetRef={vacantAnalysisRef}
              size="xs"
              align="left"
            />
          </div>
        </div>

        {/* Vacancy Age / Duration */}
        {stats.hasValidDates && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>قدمت بلاتصدی (بر اساس تاریخ خالی شدن سمت)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center font-vazir-fd tabular-nums">
              {stats.durationRows.map(d => (
                <div
                  key={d.key}
                  className="rounded-xl bg-slate-50 border border-slate-200/80 px-2 py-2"
                >
                  <div className="text-[10px] text-slate-500 font-semibold">{d.label}</div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {toPersianDigits(d.count)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recorded Vacancy Reasons */}
        {stats.topReasons.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-bold text-slate-700">علت‌های ثبت‌شده بلاسمتی</div>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-vazir-fd">
              {stats.topReasons.map(r => (
                <span
                  key={r.reason}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700"
                >
                  {r.reason}: <strong className="text-slate-900">{toPersianDigits(r.count)}</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Job Family Vacancy Table */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-rose-600" />
            <span>توزیع سمت‌های بلاتصدی به تفکیک خانواده شغلی</span>
          </div>
          {stats.familyRows.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              در این برش سمت بلاتصدی ثبت نشده است.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">خانواده شغلی</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">کل سمت</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">بلاتصدی</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">درصد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.familyRows.map(f => (
                    <tr key={f.code || f.name} className="hover:bg-slate-50/90">
                      <td className="py-2 px-3 font-semibold text-slate-800">{f.name}</td>
                      <td className="py-2 px-2 text-center text-slate-600">{toPersianDigits(f.total)}</td>
                      <td className="py-2 px-2 text-center font-bold text-rose-700">{toPersianDigits(f.vacant)}</td>
                      <td className="py-2 px-2 text-center">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200/70 text-[10.5px] font-bold">
                          {toPersianDigits(f.vacantPct)}٪
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 3. Right Column: Waiting-for-Position Upload & Analytics + Special Post Occupants */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 flex flex-col">
        <div className="flex flex-wrap items-center justify-start gap-2.5 pb-2.5 border-b border-slate-100">
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2 shrink-0 whitespace-nowrap">
            <UserX className="w-4 h-4 text-violet-600 shrink-0" />
            <span>ب) شاغلین منتظر سمت / بلاسمت</span>
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTriggerUpload}
              disabled={isUploading}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {isUploading
                  ? 'در حال پردازش...'
                  : waitingStats
                  ? 'جایگزینی فایل اکسل'
                  : 'بارگذاری اکسل منتظر سمت'}
              </span>
            </button>
            <button
              type="button"
              onClick={downloadWaitingForPositionTemplate}
              title="دانلود قالب استاندارد اکسل افراد منتظر سمت"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>قالب اکسل</span>
            </button>
            {waitingStats && (
              <button
                type="button"
                onClick={handleClearWaitingFile}
                title="حذف فایل بارگذاری‌شده"
                className="inline-flex items-center justify-center p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {uploadError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}

        {!waitingStats ? (
          /* Awaiting upload state with reporting dimensions */
          <div className="rounded-xl bg-violet-50/60 border border-violet-200/80 p-3.5 space-y-3">
            <div className="space-y-1">
              <div className="text-[12px] font-bold text-violet-950 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-violet-700 shrink-0" />
                <span>فایل اطلاعات افراد منتظر سمت هنوز بارگذاری نشده است</span>
              </div>
              <p className="text-[11px] text-violet-950/85 leading-relaxed">
                منظور از <strong>شاغلین منتظر سمت / بلاسمت</strong> افرادی هستند که بنا به دلایلی مانند{' '}
                <strong>مرخصی طولانی‌مدت، غیبت، بازآرایی ساختار</strong> و موارد مشابه در حال حاضر در برابر سمت سازمانی انتصاب ندارند و پس از رفع این شرایط در برابر سمت انتصاب خواهند داشت. از دکمه{' '}
                <strong>«بارگذاری اکسل منتظر سمت»</strong> در بالای همین بخش استفاده کنید تا فایل اکسل مجزای این افراد (شامل{' '}
                <strong>{WAITING_EMPLOYMENT_CATEGORIES.join('، ')}</strong>) بارگذاری شود و کلیه گزارش‌های توزیع شاغلین (به‌جز <strong>پایه سمت</strong>) به‌صورت خودکار محاسبه و نمایش داده شود.
              </p>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-violet-200/70">
              <div className="text-[11px] font-bold text-violet-900">
                شاخص‌ها و گزارش‌هایی که پس از بارگذاری نمایش داده می‌شود:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {WAITING_REPORT_DIMENSIONS.map(dim => {
                  const DimIcon = dim.icon;
                  return (
                    <div
                      key={dim.key}
                      className="rounded-lg bg-white border border-violet-200/70 px-2.5 py-2 flex items-start gap-2"
                    >
                      <DimIcon className="w-3.5 h-3.5 text-violet-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-800 leading-snug">
                          {dim.label}
                        </div>
                        <div className="text-[10px] text-slate-500 leading-snug mt-0.5">
                          {dim.desc}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-start gap-2 text-[10.5px] text-violet-900 bg-white/80 border border-violet-200/60 rounded-lg px-2.5 py-2 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-violet-700 shrink-0 mt-0.5" />
              <span>
                ستون‌های فایل اکسل شما به‌صورت هوشمند شناسایی می‌شود (فقط به این ترتیب نیاز نیست). در صورت تمایل می‌توانید از دکمه <strong>«قالب اکسل»</strong> نمونه استاندارد را دریافت کنید.
              </span>
            </div>
          </div>
        ) : (
          /* Live analytics from uploaded waiting-for-position file */
          <div className="rounded-xl bg-violet-50/50 border border-violet-200/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-200/70">
              <div className="text-[11.5px] font-bold text-violet-950">
                تحلیل داده‌های بارگذاری‌شده افراد منتظر سمت ({toPersianDigits(waitingStats.total)} نفر)
              </div>
            </div>

            {/* Key stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-vazir-fd tabular-nums">
              <div className="rounded-lg bg-white border border-violet-200/70 px-2 py-2">
                <div className="text-[10px] text-slate-500 font-semibold">تعداد کل</div>
                <div className="text-sm font-extrabold text-violet-800 mt-0.5">
                  {toPersianDigits(waitingStats.total)}
                </div>
              </div>
              <div className="rounded-lg bg-white border border-violet-200/70 px-2 py-2">
                <div className="text-[10px] text-slate-500 font-semibold">میانگین سن</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {waitingStats.avgAge !== null ? `${toPersianDigits(waitingStats.avgAge)} سال` : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-white border border-violet-200/70 px-2 py-2">
                <div className="text-[10px] text-slate-500 font-semibold">میانگین سابقه</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {waitingStats.avgTenure !== null ? `${toPersianDigits(waitingStats.avgTenure)} سال` : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-white border border-violet-200/70 px-2 py-2">
                <div className="text-[10px] text-slate-500 font-semibold">آستانه بازنشستگی</div>
                <div className="text-sm font-extrabold text-rose-700 mt-0.5">
                  {waitingStats.hasRetHorizon ? `${toPersianDigits(waitingStats.nearRet2y)} نفر` : '—'}
                </div>
              </div>
            </div>

            {/* Dynamic Cross-Tabulation / Pivot Matrix */}
            <div
              ref={pivotCardRef}
              data-export-managed="true"
              className="rounded-xl bg-white border border-violet-200/80 overflow-hidden"
            >
              <div className="p-3 bg-violet-50/70 border-b border-violet-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-900">
                    <Table2 className="w-4 h-4 text-violet-700 shrink-0" />
                    <span>
                      ماتریس تحلیل تقاطعی (Pivot): {waitingPivot.rowTitle} × {waitingPivot.colTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 bg-white border border-violet-200/80 rounded-lg p-0.5 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setPivotDisplayMode('count')}
                        className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                          pivotDisplayMode === 'count'
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        تعداد
                      </button>
                      <button
                        type="button"
                        onClick={() => setPivotDisplayMode('count_pct')}
                        className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                          pivotDisplayMode === 'count_pct'
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        تعداد و سهم
                      </button>
                    </div>
                    <ExportActionsMenu
                      title={`ماتریس تقاطعی ${waitingPivot.rowTitle} × ${waitingPivot.colTitle}`}
                      subtitle={`مجموع کل: ${toPersianDigits(waitingPivot.grandTotal)} نفر`}
                      targetRef={pivotCardRef}
                      hasExcel
                      size="xs"
                      align="left"
                    />
                  </div>
                </div>

                {/* Quick Cross-Tab Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {WAITING_PIVOT_PRESETS.map(preset => {
                    const isActive = pivotRowDim === preset.row && pivotColDim === preset.col;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPivotRowDim(preset.row);
                          setPivotColDim(preset.col);
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300 hover:text-violet-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {waitingPivot.rowKeys.length === 0 || waitingPivot.colKeys.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  داده‌ای برای نمایش جدول تقاطعی در این محور وجود ندارد.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-[11px] border-collapse font-vazir-fd tabular-nums">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                        <th className="py-2 px-3 text-right font-bold border-l border-slate-200 sticky right-0 z-20 bg-slate-50 whitespace-nowrap">
                          {waitingPivot.rowTitle} \ {waitingPivot.colTitle}
                        </th>
                        {waitingPivot.colKeys.map(col => (
                          <th key={col} className="py-2 px-2.5 text-center font-bold whitespace-nowrap">
                            {formatWaitingPivotAxisLabel(col, pivotColDim)}
                          </th>
                        ))}
                        <th className="py-2 px-3 text-center font-bold bg-slate-100 text-slate-900 whitespace-nowrap">
                          جمع
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {waitingPivot.rowKeys.map((row, rIdx) => {
                        const rTotal = waitingPivot.rowTotals[rIdx];
                        const rPct =
                          waitingPivot.grandTotal > 0
                            ? Math.round((rTotal / waitingPivot.grandTotal) * 1000) / 10
                            : 0;
                        return (
                          <tr key={row} className="hover:bg-violet-50/35">
                            <td className="py-2 px-3 font-bold text-slate-800 border-l border-slate-200 sticky right-0 bg-white whitespace-nowrap">
                              {formatWaitingPivotAxisLabel(row, pivotRowDim)}
                            </td>
                            {waitingPivot.colKeys.map(col => {
                              const val = waitingPivot.matrix.get(row)?.get(col) || 0;
                              const pct =
                                waitingPivot.grandTotal > 0
                                  ? Math.round((val / waitingPivot.grandTotal) * 1000) / 10
                                  : 0;
                              return (
                                <td
                                  key={`${row}-${col}`}
                                  className={`py-2 px-2.5 text-center whitespace-nowrap ${getPivotCellTone(
                                    val,
                                    waitingPivot.maxCell
                                  )}`}
                                >
                                  {val > 0 ? (
                                    pivotDisplayMode === 'count_pct' ? (
                                      <div className="leading-tight">
                                        <div>{toPersianDigits(val)}</div>
                                        <div className="text-[9.5px] font-medium opacity-75">
                                          {toPersianDigits(pct)}٪
                                        </div>
                                      </div>
                                    ) : (
                                      toPersianDigits(val)
                                    )
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-2 px-3 text-center font-extrabold bg-slate-50 text-slate-900 whitespace-nowrap">
                              {pivotDisplayMode === 'count_pct' ? (
                                <div className="leading-tight">
                                  <div>{toPersianDigits(rTotal)}</div>
                                  <div className="text-[9.5px] font-medium text-slate-500">
                                    {toPersianDigits(rPct)}٪
                                  </div>
                                </div>
                              ) : (
                                toPersianDigits(rTotal)
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="sticky bottom-0 z-10">
                      <tr className="bg-slate-100 border-t border-slate-200 font-extrabold text-slate-900">
                        <td className="py-2 px-3 border-l border-slate-200 sticky right-0 bg-slate-100 whitespace-nowrap">
                          جمع کل
                        </td>
                        {waitingPivot.colTotals.map((t, idx) => {
                          const cPct =
                            waitingPivot.grandTotal > 0
                              ? Math.round((t / waitingPivot.grandTotal) * 1000) / 10
                              : 0;
                          return (
                            <td key={idx} className="py-2 px-2.5 text-center whitespace-nowrap">
                              {pivotDisplayMode === 'count_pct' ? (
                                <div className="leading-tight">
                                  <div>{toPersianDigits(t)}</div>
                                  <div className="text-[9.5px] font-medium text-slate-500">
                                    {toPersianDigits(cPct)}٪
                                  </div>
                                </div>
                              ) : (
                                toPersianDigits(t)
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-center bg-violet-100 text-violet-950 whitespace-nowrap">
                          {pivotDisplayMode === 'count_pct' ? (
                            <div className="leading-tight">
                              <div>{toPersianDigits(waitingPivot.grandTotal)}</div>
                              <div className="text-[9.5px] font-semibold text-violet-800">۱۰۰٪</div>
                            </div>
                          ) : (
                            toPersianDigits(waitingPivot.grandTotal)
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* 3.5. Vacant Positions Interactive Pivot Matrix */}
      <VacantPositionsPivotMatrix
        positions={positions}
        todayJalali={todayJalali}
        onSelectPosition={onSelectPosition}
        showCompanyBreakdown={showCompanyBreakdown}
      />

      {/* 4. Company Breakdown Table (when viewing multiple companies) */}
      {showCompanyBreakdown && stats.companyRows.length > 1 && (
        <div
          ref={companyBreakdownRef}
          data-export-managed="true"
          className="lg:col-span-2 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-slate-600 shrink-0" />
              <span>تفکیک سمت‌های بلاتصدی و شاغلین منتظر سمت بر اساس شرکت اصلی</span>
            </h3>
            <ExportActionsMenu
              title="تفکیک سمت‌های بلاتصدی و منتظر سمت بر اساس شرکت اصلی"
              targetRef={companyBreakdownRef}
              hasExcel
              size="xs"
              align="left"
            />
          </div>
          <div className="rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">شرکت / ستاد</th>
                  <th className="py-2.5 px-2.5 text-center">کل سمت‌ها</th>
                  <th className="py-2.5 px-2.5 text-center">بلاتصدی</th>
                  <th className="py-2.5 px-2.5 text-center">درصد بلاتصدی</th>
                  <th className="py-2.5 px-2.5 text-center">منتظر سمت / بلاسمت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.companyRows.map(row => (
                  <tr key={row.code} className="hover:bg-slate-50/90">
                    <td className="py-2 px-3 font-bold text-slate-800">{COMPANIES[row.code].name}</td>
                    <td className="py-2 px-2.5 text-center text-slate-700">{toPersianDigits(row.total)}</td>
                    <td className="py-2 px-2.5 text-center font-bold text-rose-700">{toPersianDigits(row.vacant)}</td>
                    <td className="py-2 px-2.5 text-center text-rose-700 font-semibold">
                      {toPersianDigits(row.total > 0 ? Math.round((row.vacant / row.total) * 1000) / 10 : 0)}٪
                    </td>
                    <td className="py-2 px-2.5 text-center text-violet-700 font-semibold">
                      {waitingStats ? toPersianDigits(waitingStats.companyCounts.get(row.code) || 0) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Interactive Roster List */}
      <div
        ref={rosterCardRef}
        data-export-managed="true"
        className="lg:col-span-2 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRosterTab('vacant')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                rosterTab === 'vacant'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              فهرست سمت‌های بلاتصدی ({toPersianDigits(stats.vacantList.length)})
            </button>
            <button
              type="button"
              onClick={() => setRosterTab('waiting')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                rosterTab === 'waiting'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              شاغلین منتظر سمت / بلاسمت ({waitingStats ? toPersianDigits(waitingStats.total) : 'آماده بارگذاری'})
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {(rosterTab !== 'waiting' || waitingStats) && (
              <>
                <div className="relative flex-1 sm:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="جستجوی عنوان، شماره سمت، نام..."
                    className="w-full pr-8 pl-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-violet-500"
                  />
                </div>
                <ExportActionsMenu
                  title={
                    rosterTab === 'vacant'
                      ? 'فهرست سمت‌های بلاتصدی'
                      : 'فهرست شاغلین منتظر سمت و بلاسمت'
                  }
                  targetRef={rosterCardRef}
                  hasExcel
                  onExportExcel={handleExportFullRosterExcel}
                  size="xs"
                  align="left"
                />
              </>
            )}
          </div>
        </div>

        {rosterTab === 'vacant' ? (
          <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">شماره سمت</th>
                  <th className="py-2 px-3">عنوان سمت</th>
                  <th className="py-2 px-3">خانواده شغلی</th>
                  <th className="py-2 px-2.5 text-center">پایه</th>
                  <th className="py-2 px-2.5 text-center">تاریخ بلاتصدی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVacantRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      موردی یافت نشد.
                    </td>
                  </tr>
                ) : (
                  filteredVacantRows.map(p => (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPosition(p)}
                      className="hover:bg-rose-50/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {toPersianDigits(p.positionNumber)}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-800">{p.title}</td>
                      <td className="py-2 px-3 text-slate-600">{p.jobFamilyName || MISSING_DATA_LABEL}</td>
                      <td className="py-2 px-2.5 text-center font-bold text-slate-700">
                        {normalizePositionGrade(p.grade) ? formatPositionGrade(p.grade) : '—'}
                      </td>
                      <td className="py-2 px-2.5 text-center text-slate-600 whitespace-nowrap">
                        {p.vacantDate ? toPersianDigits(p.vacantDate) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          !waitingStats ? (
            <div className="rounded-xl border border-dashed border-violet-300 bg-violet-50/40 px-4 py-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
                <Upload className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-800">
                فهرست افراد منتظر سمت هنوز بارگذاری نشده است
              </div>
              <p className="text-[11.5px] text-slate-600 max-w-xl mx-auto leading-relaxed">
                می‌توانید فایل اکسل (.xlsx / .xls / .csv) افراد منتظر سمت را مستقیماً از اینجا بارگذاری کنید یا ابتدا قالب استاندارد اکسل را دانلود نمایید.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTriggerUpload}
                  disabled={isUploading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>انتخاب و بارگذاری فایل اکسل</span>
                </button>
                <button
                  type="button"
                  onClick={downloadWaitingForPositionTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>دانلود قالب اکسل</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-x-auto lg:overflow-x-visible">
              <table className="w-full table-fixed text-right text-[11px] border-collapse font-vazir-fd tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-1.5 w-[13%] leading-snug">نام و نام خانوادگی</th>
                    <th className="py-2 px-1.5 w-[8%] text-center leading-snug">شماره پرسنلی</th>
                    <th className="py-2 px-1.5 w-[9%] text-center leading-snug">رابطه استخدامی</th>
                    <th className="py-2 px-1 w-[6%] text-center leading-snug">پایه شخصی</th>
                    <th className="py-2 px-1.5 w-[9%] text-center leading-snug">سطح تحصیلی</th>
                    <th className="py-2 px-1 w-[5%] text-center leading-snug">سابقه</th>
                    <th className="py-2 px-1.5 w-[10%] text-center leading-snug">تاریخ بازنشستگی کارمند</th>
                    <th className="py-2 px-1.5 w-[11%] text-center leading-snug">شرکت</th>
                    <th className="py-2 px-1.5 w-[13%] leading-snug">خانواده شغلی سمت قبل</th>
                    <th className="py-2 px-1.5 w-[16%] leading-snug">علت منتظر سمت شدن کارمند</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredWaitingUploadedRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-6 text-center text-slate-400">
                        موردی یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    filteredWaitingUploadedRows.map(e => (
                      <tr key={e.id} className="hover:bg-violet-50/40 transition-colors align-middle">
                        <td className="py-2 px-1.5 font-semibold text-slate-800 break-words leading-snug">
                          {e.fullName || MISSING_DATA_LABEL}
                        </td>
                        <td className="py-2 px-1.5 text-center font-mono text-slate-600 break-all leading-snug">
                          {e.personnelCode ? toPersianDigits(e.personnelCode) : '—'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-700 break-words leading-snug">
                          {e.employmentType || MISSING_DATA_LABEL}
                        </td>
                        <td className="py-2 px-1 text-center font-bold text-amber-800 break-words leading-snug">
                          {e.personalGrade ? formatPositionGrade(e.personalGrade) : '—'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-700 break-words leading-snug">
                          {e.degree || MISSING_DATA_LABEL}
                        </td>
                        <td className="py-2 px-1 text-center text-slate-700 leading-snug">
                          {e.tenureYears !== undefined ? toPersianDigits(e.tenureYears) : '—'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-700 whitespace-nowrap leading-snug">
                          {(() => {
                            const retDate = resolveWaitingRetirementDate(e, todayJalali);
                            return retDate ? toPersianDigits(retDate) : '—';
                          })()}
                        </td>
                        <td
                          className="py-2 px-1.5 text-center text-slate-600 break-words leading-snug"
                          title={e.company ? COMPANIES[e.company].name : e.companyName || undefined}
                        >
                          {e.company ? COMPANIES[e.company].shortName : e.companyName || '—'}
                        </td>
                        <td className="py-2 px-1.5 text-slate-700 break-words leading-snug">
                          {e.previousJobFamily || '—'}
                        </td>
                        <td className="py-2 px-1.5 text-slate-700 break-words leading-snug">
                          {e.waitingReason || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )
        )}

        {(rosterTab !== 'waiting' || waitingStats) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-600 font-vazir-fd">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                {totalRosterFiltered === 0
                  ? '۰ مورد یافت شد'
                  : `نمایش ${toPersianDigits(rosterStartIdx + 1)} تا ${toPersianDigits(rosterEndIdx)} از ${toPersianDigits(totalRosterFiltered)} مورد`}
                {searchQuery.trim() && (
                  <span className="text-slate-400 mr-1">
                    (کل:{' '}
                    {toPersianDigits(
                      rosterTab === 'vacant' ? stats.vacantList.length : waitingEntries.length
                    )}
                    )
                  </span>
                )}
              </span>

              <div className="flex items-center gap-1.5">
                <label className="text-slate-500">تعداد در صفحه:</label>
                <select
                  value={rosterPageSize}
                  onChange={e => setRosterPageSize(Number(e.target.value))}
                  className="bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-[11px] font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-violet-500"
                >
                  <option value={50}>{toPersianDigits(50)}</option>
                  <option value={100}>{toPersianDigits(100)}</option>
                  <option value={250}>{toPersianDigits(250)}</option>
                  <option value={500}>{toPersianDigits(500)}</option>
                </select>
              </div>
            </div>

            {totalRosterPages > 1 ? (
              <div className="flex items-center gap-1" dir="ltr">
                <button
                  type="button"
                  onClick={() => setRosterPage(1)}
                  disabled={safeRosterPage <= 1}
                  title="صفحه اول"
                  className="p-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRosterPage(p => Math.max(1, p - 1))}
                  disabled={safeRosterPage <= 1}
                  title="صفحه قبل"
                  className="p-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 py-0.5 text-[11px] font-bold text-slate-700 whitespace-nowrap" dir="rtl">
                  صفحه {toPersianDigits(safeRosterPage)} از {toPersianDigits(totalRosterPages)}
                </span>
                <button
                  type="button"
                  onClick={() => setRosterPage(p => Math.min(totalRosterPages, p + 1))}
                  disabled={safeRosterPage >= totalRosterPages}
                  title="صفحه بعد"
                  className="p-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRosterPage(totalRosterPages)}
                  disabled={safeRosterPage >= totalRosterPages}
                  title="صفحه آخر"
                  className="p-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              rosterTab === 'vacant' && (
                <span className="text-slate-500">برای مشاهده جزئیات کامل سمت، روی ردیف کلیک کنید.</span>
              )
            )}
          </div>
        )}
      </div>
    </>
  );
};
