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
  hasEffectiveRetirementDeferral,
  matchesNormalizedSearch,
  normalizePositionGrade,
  parsePersianDateParts,
  toEnglishDigits,
  toPersianDigits
} from './formatters';
import {
  buildPostTypeNameMap,
  comparePostTypeCodes,
  formatPostTypeDisplayLabel,
  getPostTypeName
} from './postTypeHelpers';
import { ExtractedTableData } from './exportContent';

export type SmartReportDimension =
  | 'company'
  | 'management'
  | 'organization'
  | 'jobFamily'
  | 'jobSubFamily'
  | 'grade'
  | 'degreeLevel'
  | 'occupantDegreeLevel'
  | 'province'
  | 'region'
  | 'occupancyStatus'
  | 'employmentType'
  | 'jobLevelCode'
  | 'postType'
  | 'workCondition'
  | 'genderRequirement'
  | 'occupantGender'
  | 'requestStatus'
  | 'blockedStatus'
  | 'keyStatus'
  | 'eliteStatus'
  | 'recruitmentPlan'
  | 'vacancyDuration'
  | 'retirementYear'
  | 'retirementHorizon'
  | 'retirementDeferral';

export const SMART_REPORT_DIMENSION_LABELS: Record<SmartReportDimension, string> = {
  company: 'شرکت اصلی',
  management: 'مدیریت / شرکت فرعی',
  organization: 'سازمان / واحد تابعه',
  jobFamily: 'خانواده شغلی',
  jobSubFamily: 'زیرخانواده شغلی',
  grade: 'پایه سمت',
  degreeLevel: 'شرط تحصیلی مبنا',
  occupantDegreeLevel: 'مدرک تحصیلی شاغل',
  province: 'استان محل خدمت',
  region: 'منطقه عملیاتی',
  occupancyStatus: 'وضعیت تصدی',
  employmentType: 'رابطه استخدامی',
  jobLevelCode: 'سطح شغلی',
  postType: 'کد نوع سمت',
  workCondition: 'شرایط کاری',
  genderRequirement: 'شرط جنسیت',
  occupantGender: 'جنسیت شاغل',
  requestStatus: 'وضعیت درخواست جذب',
  blockedStatus: 'وضعیت بلوکه ساختار',
  keyStatus: 'ماهیت سمت (کلیدی)',
  eliteStatus: 'مشمول طرح نخبگان',
  recruitmentPlan: 'برنامه جذب (اولویت اول)',
  vacancyDuration: 'قدمت بلاتصدی',
  retirementYear: 'سال بازنشستگی شاغل',
  retirementHorizon: 'افق بازنشستگی شاغل',
  retirementDeferral: 'مجوز تعویق بازنشستگی'
};

export interface SmartReportFilters {
  companies?: CompanyCode[];
  occupancyStatuses?: ('بلاتصدی' | 'دارای شاغل')[];
  jobFamilies?: string[];
  jobSubFamilies?: string[];
  grades?: string[];
  degreeLevels?: string[];
  provinces?: string[];
  employmentTypes?: string[];
  genders?: string[];
  requestStatuses?: string[];
  blockedOnly?: boolean | null;
  keyOnly?: boolean | null;
  eliteOnly?: boolean | null;
  workConditions?: string[];
  minServiceYears?: number | null;
  maxServiceYears?: number | null;
  retirementYears?: number[];
  retirementHorizonYears?: number | null;
  hasRetirementDeferral?: boolean | null;
  searchText?: string | null;
}

export interface SmartReportPlan {
  title: string;
  subtitle: string;
  focusNote: string;
  canFulfill: boolean;
  unavailableNote?: string;
  filters: SmartReportFilters;
  primaryDimension: SmartReportDimension;
  secondaryDimension?: SmartReportDimension | null;
  extraBreakdownDimension?: SmartReportDimension | null;
  chartType: 'bar' | 'horizontal_bar' | 'none';
  sortBy: 'count_desc' | 'count_asc' | 'label_asc' | 'need_desc';
  topN?: number | null;
  includeRetirementColumns?: boolean;
  retirementTargetYears?: number[];
  includeSamplePositions: boolean;
  sampleLimit?: number | null;
}

export interface SmartReportBreakdownRow {
  key: string;
  label: string;
  count: number;
  vacantCount: number;
  occupiedCount: number;
  sharePct: number;
  vacantPct: number;
  categoryTotalInScope: number;
  trueVacancyRatePct: number;
  retireByYear: Record<number, number>;
  retireTotal: number;
  vacantPlusRetire: number;
  vacantPlusRetirePct: number;
}

export interface SmartReportPivotData {
  rowDimension: SmartReportDimension;
  colDimension: SmartReportDimension;
  rowTitle: string;
  colTitle: string;
  rowKeys: string[];
  colKeys: string[];
  rowLabels: string[];
  colLabels: string[];
  values: number[][];
  rowTotals: number[];
  colTotals: number[];
  grandTotal: number;
  maxCell: number;
}

export interface SmartReportExecutionResult {
  plan: SmartReportPlan;
  scopedTotal: number;
  matchedCount: number;
  shareOfScopedPct: number;
  vacantCount: number;
  occupiedCount: number;
  vacantPct: number;
  blockedCount: number;
  openVacantCount: number;
  keyCount: number;
  eliteCount: number;
  avgServiceYears: number | null;
  showRetirementColumns: boolean;
  retirementTargetYears: number[];
  retireByYearTotal: Record<number, number>;
  retireTotal: number;
  vacantPlusRetireTotal: number;
  deferredCount: number;
  occupiedWithRetDateCount: number;
  primaryRows: SmartReportBreakdownRow[];
  primaryTruncatedCount: number;
  extraRows: SmartReportBreakdownRow[];
  pivot: SmartReportPivotData | null;
  samplePositions: Position[];
  totalMatchedPositions: Position[];
}

export interface AvailableReportOptions {
  companies: Array<{ code: CompanyCode; name: string }>;
  jobFamilies: string[];
  jobSubFamilies: string[];
  grades: string[];
  degreeLevels: string[];
  provinces: string[];
  employmentTypes: string[];
  requestStatuses: string[];
  workConditions: string[];
  totalPositions: number;
  vacantPositions: number;
  occupiedPositions: number;
  currentJalaliYear: number;
  availableRetirementYears: number[];
  occupiedWithRetirementDate: number;
  futureRetire3YearsCount: number;
  deferredRetirementCount: number;
}

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
const DURATION_ORDER = ['کمتر از ۶ ماه', '۶ تا ۱۲ ماه', '۱ تا ۲ سال', 'بیش از ۲ سال', 'فاقد تاریخ'];
const WORK_CONDITION_ORDER = [
  'ساکن / روزکار',
  'نوبتکار',
  'اقماری',
  'اقماری و نوبتکار',
  MISSING_DATA_LABEL
];
const GENDER_ORDER = ['مرد', 'زن', 'زن یا مرد', MISSING_DATA_LABEL];
const BLOCKED_ORDER = ['مجاز به جذب', 'بلوکه ساختار'];
const KEY_ORDER = ['سمت کلیدی', 'غیرکلیدی'];
const ELITE_ORDER = ['مشمول نخبگان', 'سایر'];
const OCCUPANCY_ORDER = ['بلاتصدی', 'دارای شاغل', MISSING_DATA_LABEL];
const RETIREMENT_HORIZON_ORDER = [
  'سررسیدشده',
  'سال جاری',
  '۱ تا ۳ سال آتی',
  '۴ تا ۵ سال آتی',
  '۶ تا ۱۰ سال آتی',
  'بیش از ۱۰ سال',
  'فاقد تاریخ بازنشستگی',
  'بلاتصدی'
];
const RETIREMENT_DEFERRAL_ORDER = ['دارای مجوز تعویق', 'فاقد تعویق', 'بلاتصدی'];

export function getOccupantRetirementYear(
  p: Pick<Position, 'occupancyStatus' | 'occupantRetirementDate' | 'isNearRetirement'>,
  baseJalaliYear: number
): number | null {
  if (p.occupancyStatus !== 'دارای شاغل') return null;
  const raw = (p.occupantRetirementDate || '').trim();
  let ry = NaN;
  if (raw) {
    const parts = parsePersianDateParts(raw);
    const parsed = parseInt(toEnglishDigits(parts.year || ''), 10);
    if (Number.isFinite(parsed) && parsed >= 1300 && parsed <= 1600) {
      ry = parsed;
    }
  }
  if (p.isNearRetirement && (Number.isNaN(ry) || ry < baseJalaliYear)) {
    return baseJalaliYear;
  }
  return Number.isNaN(ry) ? null : ry;
}

function getRetirementHorizonBucket(
  p: Position,
  baseJalaliYear: number
): string {
  if (p.occupancyStatus !== 'دارای شاغل') return 'بلاتصدی';
  const ry = getOccupantRetirementYear(p, baseJalaliYear);
  if (ry === null) return 'فاقد تاریخ بازنشستگی';
  const diff = ry - baseJalaliYear;
  if (diff < 0) return 'سررسیدشده';
  if (diff === 0) return 'سال جاری';
  if (diff <= 2) return '۱ تا ۳ سال آتی';
  if (diff <= 4) return '۴ تا ۵ سال آتی';
  if (diff <= 9) return '۶ تا ۱۰ سال آتی';
  return 'بیش از ۱۰ سال';
}

function getWorkConditionLabel(p: Position): string {
  if (p.isRotational === true && p.isShiftWork === true) return 'اقماری و نوبتکار';
  if (p.isRotational === true) return 'اقماری';
  if (p.isShiftWork === true) return 'نوبتکار';
  if (p.isRotational === false && p.isShiftWork === false) return 'ساکن / روزکار';
  return MISSING_DATA_LABEL;
}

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
  if (!Number.isFinite(vy) || vy < 1300 || vy > todayJalali.year + 1) return 'فاقد تاریخ';
  const safeM = Number.isFinite(vm) && vm >= 1 && vm <= 12 ? vm : 6;
  const safeD = Number.isFinite(vd) && vd >= 1 && vd <= 31 ? vd : 15;
  const diffDays = Math.max(0, todayTotalDays - (vy * 365 + safeM * 30 + safeD));
  if (diffDays < 180) return 'کمتر از ۶ ماه';
  if (diffDays < 365) return '۶ تا ۱۲ ماه';
  if (diffDays < 730) return '۱ تا ۲ سال';
  return 'بیش از ۲ سال';
}

export function buildAvailableOptionsMetadata(
  positions: Position[],
  todayJalaliYear?: number,
  deferredPersonnelCodes?: ReadonlySet<string>
): AvailableReportOptions {
  const baseYear = todayJalaliYear || 1405;
  const companySet = new Set<CompanyCode>();
  const famCounts = new Map<string, number>();
  const subFamCounts = new Map<string, number>();
  const gradeSet = new Set<string>();
  const degSet = new Set<string>();
  const provCounts = new Map<string, number>();
  const empSet = new Set<string>();
  const reqSet = new Set<string>();
  const wcSet = new Set<string>();
  const retYearSet = new Set<number>();

  let vacantPositions = 0;
  let occupiedPositions = 0;
  let occupiedWithRetirementDate = 0;
  let futureRetire3YearsCount = 0;
  let deferredRetirementCount = 0;

  for (let i = 0; i < positions.length; i += 1) {
    const p = positions[i];
    companySet.add(p.company);
    if (p.occupancyStatus === 'بلاتصدی') vacantPositions += 1;
    if (p.occupancyStatus === 'دارای شاغل') {
      occupiedPositions += 1;
      const ry = getOccupantRetirementYear(p, baseYear);
      if (ry !== null) {
        occupiedWithRetirementDate += 1;
        if (ry >= baseYear && ry <= baseYear + 9) retYearSet.add(ry);
        if (ry >= baseYear && ry <= baseYear + 2) futureRetire3YearsCount += 1;
      }
      if (hasEffectiveRetirementDeferral(p, deferredPersonnelCodes)) {
        deferredRetirementCount += 1;
      }
    }

    const fam = (p.jobFamilyName || '').trim();
    if (fam && fam !== MISSING_DATA_LABEL) famCounts.set(fam, (famCounts.get(fam) || 0) + 1);

    const sub = (p.jobSubFamilyName || '').trim();
    if (sub && sub !== MISSING_DATA_LABEL) subFamCounts.set(sub, (subFamCounts.get(sub) || 0) + 1);

    const gr = normalizePositionGrade(p.grade);
    if (gr) gradeSet.add(gr);

    const deg = (p.degreeLevel || '').trim();
    if (deg && deg !== MISSING_DATA_LABEL) degSet.add(deg);

    const prov = (p.province || p.serviceProvince || '').trim();
    if (prov && prov !== MISSING_DATA_LABEL) provCounts.set(prov, (provCounts.get(prov) || 0) + 1);

    const emp = (p.employmentType || '').trim();
    if (emp && emp !== MISSING_DATA_LABEL) empSet.add(emp);

    const req = (p.requestStatus || '').trim();
    if (req) reqSet.add(req);

    const wc = getWorkConditionLabel(p);
    if (wc !== MISSING_DATA_LABEL) wcSet.add(wc);
  }

  return {
    companies: COMPANY_ORDER.filter(c => companySet.has(c)).map(code => ({
      code,
      name: COMPANIES[code].shortName
    })),
    jobFamilies: Array.from(famCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([name]) => name),
    jobSubFamilies: Array.from(subFamCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 45)
      .map(([name]) => name),
    grades: Array.from(gradeSet).sort(comparePositionGrades),
    degreeLevels: Array.from(degSet).sort(
      (a, b) => DEGREE_LEVELS.indexOf(a as typeof DEGREE_LEVELS[number]) - DEGREE_LEVELS.indexOf(b as typeof DEGREE_LEVELS[number])
    ),
    provinces: Array.from(provCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name),
    employmentTypes: Array.from(empSet),
    requestStatuses: Array.from(reqSet),
    workConditions: Array.from(wcSet),
    totalPositions: positions.length,
    vacantPositions,
    occupiedPositions,
    currentJalaliYear: baseYear,
    availableRetirementYears: Array.from(retYearSet).sort((a, b) => a - b),
    occupiedWithRetirementDate,
    futureRetire3YearsCount,
    deferredRetirementCount
  };
}

function getDimensionValue(
  p: Position,
  dim: SmartReportDimension,
  familyNameByCode: Map<string, string>,
  jobLevelNameByCode: Map<string, string>,
  todayJalali: { year: number; month: number; day: number },
  todayTotalDays: number,
  deferredPersonnelCodes?: ReadonlySet<string>
): string {
  switch (dim) {
    case 'company':
      return COMPANIES[p.company]?.shortName || p.companyName || p.company || MISSING_DATA_LABEL;
    case 'management':
      return (p.management || '').trim() || MISSING_DATA_LABEL;
    case 'organization':
      return (p.organization || '').trim() || MISSING_DATA_LABEL;
    case 'jobFamily': {
      const name = (p.jobFamilyName || '').trim();
      if (name) return name;
      const code = (p.jobFamilyCode || '').trim();
      return code ? familyNameByCode.get(code) || `خانواده ${toPersianDigits(code)}` : MISSING_DATA_LABEL;
    }
    case 'jobSubFamily': {
      const name = (p.jobSubFamilyName || '').trim();
      if (name) return name;
      const code = (p.jobSubFamilyCode || '').trim();
      return code ? `زیرخانواده ${toPersianDigits(code)}` : MISSING_DATA_LABEL;
    }
    case 'grade':
      return normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
    case 'degreeLevel':
      return (p.degreeLevel || '').trim() || MISSING_DATA_LABEL;
    case 'occupantDegreeLevel':
      return p.occupancyStatus === 'دارای شاغل'
        ? (p.occupantDegreeLevel || '').trim() || MISSING_DATA_LABEL
        : 'بلاتصدی';
    case 'province':
      return (p.province || p.serviceProvince || '').trim() || MISSING_DATA_LABEL;
    case 'region':
      return (p.regionName || p.regionCode || '').trim() || MISSING_DATA_LABEL;
    case 'occupancyStatus':
      return (p.occupancyStatus || '').trim() || MISSING_DATA_LABEL;
    case 'employmentType':
      return p.occupancyStatus === 'دارای شاغل'
        ? (p.employmentType || '').trim() || MISSING_DATA_LABEL
        : 'بلاتصدی';
    case 'jobLevelCode': {
      const code = (p.jobLevelCode || '').trim();
      if (!code) return MISSING_DATA_LABEL;
      return jobLevelNameByCode.get(code) || `سطح ${toPersianDigits(code)}`;
    }
    case 'postType':
      return (p.postType || '').trim() || 'NONE';
    case 'workCondition':
      return getWorkConditionLabel(p);
    case 'genderRequirement':
      return (p.genderRequirement || '').trim() || MISSING_DATA_LABEL;
    case 'occupantGender':
      return p.occupancyStatus === 'دارای شاغل'
        ? (p.occupantGender || '').trim() || MISSING_DATA_LABEL
        : 'بلاتصدی';
    case 'requestStatus':
      return (p.requestStatus || '').trim() || 'بدون درخواست';
    case 'blockedStatus':
      return p.isOrgStructureBlocked ? 'بلوکه ساختار' : 'مجاز به جذب';
    case 'keyStatus':
      return p.isKeyPosition ? 'سمت کلیدی' : 'غیرکلیدی';
    case 'eliteStatus':
      return p.isElite ? 'مشمول نخبگان' : 'سایر';
    case 'recruitmentPlan':
      return (p.recruitmentPlan || '').trim() || 'تعیین‌نشده';
    case 'vacancyDuration':
      return p.occupancyStatus === 'بلاتصدی'
        ? getVacancyDurationBucket(p.vacantDate, todayJalali, todayTotalDays)
        : 'دارای شاغل';
    case 'retirementYear': {
      if (p.occupancyStatus !== 'دارای شاغل') return 'بلاتصدی';
      const ry = getOccupantRetirementYear(p, todayJalali.year);
      if (ry === null) return 'فاقد تاریخ';
      if (ry < todayJalali.year) return 'سررسیدشده';
      if (ry > todayJalali.year + 5) return `${toPersianDigits(todayJalali.year + 6)} به بعد`;
      return toPersianDigits(ry);
    }
    case 'retirementHorizon':
      return getRetirementHorizonBucket(p, todayJalali.year);
    case 'retirementDeferral':
      if (p.occupancyStatus !== 'دارای شاغل') return 'بلاتصدی';
      return hasEffectiveRetirementDeferral(p, deferredPersonnelCodes)
        ? 'دارای مجوز تعویق'
        : 'فاقد تعویق';
  }
}

function formatAxisLabel(
  dim: SmartReportDimension,
  key: string,
  postTypeNameMap: Map<string, string>
): string {
  if (dim === 'grade') {
    return key === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : `پایه ${formatPositionGrade(key)}`;
  }
  if (dim === 'postType') {
    if (key === 'NONE') return 'فاقد کد سمت';
    return formatPostTypeDisplayLabel(key, getPostTypeName(key, postTypeNameMap));
  }
  return key;
}

function sortAxisKeys(
  keys: string[],
  totals: Map<string, number>,
  dim: SmartReportDimension,
  sortBy: 'count_desc' | 'count_asc' | 'label_asc' | 'need_desc' = 'count_desc'
): string[] {
  const arr = [...keys];
  if (sortBy === 'count_asc') {
    return arr.sort((a, b) => (totals.get(a) || 0) - (totals.get(b) || 0) || a.localeCompare(b, 'fa'));
  }
  if (sortBy === 'label_asc') {
    if (dim === 'grade') {
      return arr.sort((a, b) => {
        if (a === NO_POSITION_GRADE_LABEL) return 1;
        if (b === NO_POSITION_GRADE_LABEL) return -1;
        return comparePositionGrades(a, b);
      });
    }
    return arr.sort((a, b) => a.localeCompare(b, 'fa'));
  }

  const orderSort = (order: readonly string[]) =>
    arr.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return (totals.get(b) || 0) - (totals.get(a) || 0) || a.localeCompare(b, 'fa');
    });

  if (sortBy === 'need_desc') {
    return arr.sort((a, b) => (totals.get(b) || 0) - (totals.get(a) || 0) || a.localeCompare(b, 'fa'));
  }

  if (dim === 'company') return orderSort(COMPANY_ORDER.map(c => COMPANIES[c].shortName));
  if (dim === 'grade') {
    return arr.sort((a, b) => {
      if (a === NO_POSITION_GRADE_LABEL && b !== NO_POSITION_GRADE_LABEL) return 1;
      if (b === NO_POSITION_GRADE_LABEL && a !== NO_POSITION_GRADE_LABEL) return -1;
      return comparePositionGrades(a, b);
    });
  }
  if (dim === 'degreeLevel' || dim === 'occupantDegreeLevel') {
    return orderSort([...DEGREE_LEVELS, 'فاقد اطلاعات', 'بلاتصدی', MISSING_DATA_LABEL]);
  }
  if (dim === 'vacancyDuration') return orderSort([...DURATION_ORDER, 'دارای شاغل']);
  if (dim === 'retirementHorizon') return orderSort(RETIREMENT_HORIZON_ORDER);
  if (dim === 'retirementDeferral') return orderSort(RETIREMENT_DEFERRAL_ORDER);
  if (dim === 'retirementYear') {
    return arr.sort((a, b) => {
      const special = (s: string) => {
        if (s === 'سررسیدشده') return -1;
        if (s.includes('به بعد')) return 9997;
        if (s === 'فاقد تاریخ') return 9998;
        if (s === 'بلاتصدی') return 9999;
        const n = parseInt(toEnglishDigits(s), 10);
        return Number.isFinite(n) ? n : 9996;
      };
      return special(a) - special(b);
    });
  }
  if (dim === 'workCondition') return orderSort(WORK_CONDITION_ORDER);
  if (dim === 'genderRequirement' || dim === 'occupantGender') return orderSort([...GENDER_ORDER, 'بلاتصدی']);
  if (dim === 'blockedStatus') return orderSort(BLOCKED_ORDER);
  if (dim === 'keyStatus') return orderSort(KEY_ORDER);
  if (dim === 'eliteStatus') return orderSort(ELITE_ORDER);
  if (dim === 'occupancyStatus') return orderSort(OCCUPANCY_ORDER);
  if (dim === 'requestStatus') return orderSort(REQUEST_STATUSES);
  if (dim === 'jobLevelCode') return orderSort(JOB_LEVELS.map(l => l.name));
  if (dim === 'postType') return arr.sort(comparePostTypeCodes);

  return arr.sort((a, b) => {
    if (a === MISSING_DATA_LABEL && b !== MISSING_DATA_LABEL) return 1;
    if (b === MISSING_DATA_LABEL && a !== MISSING_DATA_LABEL) return -1;
    return (totals.get(b) || 0) - (totals.get(a) || 0) || a.localeCompare(b, 'fa');
  });
}

function matchesAnyNormalized(value: string | undefined, targets: string[]): boolean {
  const clean = (value || '').trim();
  if (!clean) return false;
  return targets.some(t => clean === t || matchesNormalizedSearch(clean, t));
}

export function executeSmartReportPlan(
  scopedPositions: Position[],
  plan: SmartReportPlan,
  todayJalali: { year: number; month: number; day: number },
  deferredPersonnelCodes?: ReadonlySet<string>
): SmartReportExecutionResult {
  const baseYear = todayJalali.year;
  const f = plan.filters || {};
  const companySet =
    Array.isArray(f.companies) && f.companies.length > 0 ? new Set(f.companies) : null;
  const occSet =
    Array.isArray(f.occupancyStatuses) && f.occupancyStatuses.length > 0
      ? new Set(f.occupancyStatuses)
      : null;
  const famList = Array.isArray(f.jobFamilies) ? f.jobFamilies.filter(Boolean) : [];
  const subFamList = Array.isArray(f.jobSubFamilies) ? f.jobSubFamilies.filter(Boolean) : [];
  const gradeSet =
    Array.isArray(f.grades) && f.grades.length > 0
      ? new Set(f.grades.map(g => normalizePositionGrade(g) || g))
      : null;
  const degList = Array.isArray(f.degreeLevels) ? f.degreeLevels.filter(Boolean) : [];
  const provList = Array.isArray(f.provinces) ? f.provinces.filter(Boolean) : [];
  const empList = Array.isArray(f.employmentTypes) ? f.employmentTypes.filter(Boolean) : [];
  const genderSet =
    Array.isArray(f.genders) && f.genders.length > 0 ? new Set(f.genders) : null;
  const reqList = Array.isArray(f.requestStatuses) ? f.requestStatuses.filter(Boolean) : [];
  const wcSet =
    Array.isArray(f.workConditions) && f.workConditions.length > 0
      ? new Set(f.workConditions)
      : null;
  const retYearSet =
    Array.isArray(f.retirementYears) && f.retirementYears.length > 0
      ? new Set(f.retirementYears.filter(y => Number.isFinite(y) && y >= 1390 && y <= 1450))
      : null;
  const retHorizonYears =
    typeof f.retirementHorizonYears === 'number' && Number.isFinite(f.retirementHorizonYears) && f.retirementHorizonYears > 0
      ? Math.min(20, Math.round(f.retirementHorizonYears))
      : null;
  const q = (f.searchText || '').trim();

  const matchesFilters = (p: Position, ignoreOccupancy: boolean): boolean => {
    if (companySet && !companySet.has(p.company)) return false;
    if (!ignoreOccupancy && occSet && !occSet.has(p.occupancyStatus as 'بلاتصدی' | 'دارای شاغل')) return false;
    if (famList.length > 0 && !matchesAnyNormalized(p.jobFamilyName, famList)) return false;
    if (subFamList.length > 0 && !matchesAnyNormalized(p.jobSubFamilyName, subFamList)) return false;
    if (gradeSet) {
      const norm = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
      if (!gradeSet.has(norm)) return false;
    }
    if (degList.length > 0) {
      const targetDeg = p.occupancyStatus === 'دارای شاغل' ? p.occupantDegreeLevel || p.degreeLevel : p.degreeLevel;
      if (!matchesAnyNormalized(targetDeg, degList) && !matchesAnyNormalized(p.degreeLevel, degList)) {
        return false;
      }
    }
    if (provList.length > 0) {
      const prov = p.province || p.serviceProvince;
      if (!matchesAnyNormalized(prov, provList)) return false;
    }
    if (empList.length > 0 && !matchesAnyNormalized(p.employmentType, empList)) return false;
    if (genderSet) {
      const g = p.occupancyStatus === 'دارای شاغل' ? p.occupantGender || p.genderRequirement : p.genderRequirement;
      if (!g || (!genderSet.has(g) && !(p.genderRequirement && genderSet.has(p.genderRequirement)))) {
        return false;
      }
    }
    if (reqList.length > 0 && !matchesAnyNormalized(p.requestStatus, reqList)) return false;
    if (f.blockedOnly === true && !p.isOrgStructureBlocked) return false;
    if (f.blockedOnly === false && p.isOrgStructureBlocked) return false;
    if (f.keyOnly === true && !p.isKeyPosition) return false;
    if (f.keyOnly === false && p.isKeyPosition) return false;
    if (f.eliteOnly === true && !p.isElite) return false;
    if (f.eliteOnly === false && p.isElite) return false;
    if (wcSet && !wcSet.has(getWorkConditionLabel(p))) return false;
    if (typeof f.minServiceYears === 'number' && Number.isFinite(f.minServiceYears)) {
      if (typeof p.occupantServiceYears !== 'number' || p.occupantServiceYears < f.minServiceYears) {
        return false;
      }
    }
    if (typeof f.maxServiceYears === 'number' && Number.isFinite(f.maxServiceYears)) {
      if (typeof p.occupantServiceYears !== 'number' || p.occupantServiceYears > f.maxServiceYears) {
        return false;
      }
    }
    if (retYearSet && retYearSet.size > 0) {
      const ry = getOccupantRetirementYear(p, baseYear);
      if (ry === null || !retYearSet.has(ry)) return false;
    }
    if (retHorizonYears !== null) {
      const ry = getOccupantRetirementYear(p, baseYear);
      if (ry === null || ry < baseYear || ry > baseYear + (retHorizonYears - 1)) return false;
    }
    if (f.hasRetirementDeferral === true && !hasEffectiveRetirementDeferral(p, deferredPersonnelCodes)) {
      return false;
    }
    if (f.hasRetirementDeferral === false && (p.occupancyStatus !== 'دارای شاغل' || hasEffectiveRetirementDeferral(p, deferredPersonnelCodes))) {
      return false;
    }
    if (q) {
      const hit =
        matchesNormalizedSearch(p.title, q) ||
        matchesNormalizedSearch(p.positionNumber, q) ||
        matchesNormalizedSearch(p.department || '', q) ||
        matchesNormalizedSearch(p.management || '', q) ||
        matchesNormalizedSearch(p.jobFamilyName || '', q) ||
        matchesNormalizedSearch(p.jobSubFamilyName || '', q) ||
        matchesNormalizedSearch(p.province || '', q);
      if (!hit) return false;
    }
    return true;
  };

  const matchedPositions = scopedPositions.filter(p => matchesFilters(p, false));
  const shouldComputeDenom = Boolean(occSet && occSet.size > 0);
  const denomPositions = shouldComputeDenom
    ? scopedPositions.filter(p => matchesFilters(p, true))
    : matchedPositions;

  const cleanPlanYears = Array.isArray(plan.retirementTargetYears)
    ? Array.from(
        new Set(
          plan.retirementTargetYears
            .map(y => Number(y))
            .filter(y => Number.isFinite(y) && y >= 1395 && y <= 1430)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 6)
    : [];

  const retirementTargetYears =
    cleanPlanYears.length > 0
      ? cleanPlanYears
      : [baseYear, baseYear + 1, baseYear + 2];

  const showRetirementColumns = Boolean(
    plan.includeRetirementColumns ||
      cleanPlanYears.length > 0 ||
      plan.sortBy === 'need_desc' ||
      plan.primaryDimension === 'retirementYear' ||
      plan.primaryDimension === 'retirementHorizon' ||
      plan.primaryDimension === 'retirementDeferral' ||
      plan.secondaryDimension === 'retirementYear' ||
      plan.secondaryDimension === 'retirementHorizon'
  );
  const targetYearSet = new Set(retirementTargetYears);

  const todayTotalDays = todayJalali.year * 365 + todayJalali.month * 30 + todayJalali.day;
  const familyNameByCode = new Map<string, string>();
  OIL_JOB_FAMILIES.forEach(fam => familyNameByCode.set(fam.familyCode, fam.familyName));
  const jobLevelNameByCode = new Map<string, string>();
  JOB_LEVELS.forEach(lv => jobLevelNameByCode.set(lv.code, lv.name));
  const postTypeNameMap = buildPostTypeNameMap(matchedPositions);

  let vacantCount = 0;
  let occupiedCount = 0;
  let blockedCount = 0;
  let openVacantCount = 0;
  let keyCount = 0;
  let eliteCount = 0;
  let serviceSum = 0;
  let serviceCount = 0;
  let deferredCount = 0;
  let occupiedWithRetDateCount = 0;
  const retireByYearTotal: Record<number, number> = {};
  retirementTargetYears.forEach(yr => {
    retireByYearTotal[yr] = 0;
  });
  let retireTotal = 0;

  for (let i = 0; i < matchedPositions.length; i += 1) {
    const p = matchedPositions[i];
    if (p.occupancyStatus === 'بلاتصدی') {
      vacantCount += 1;
      if (!p.isOrgStructureBlocked) openVacantCount += 1;
    } else if (p.occupancyStatus === 'دارای شاغل') {
      occupiedCount += 1;
      const ry = getOccupantRetirementYear(p, baseYear);
      if (ry !== null) {
        occupiedWithRetDateCount += 1;
        if (targetYearSet.has(ry)) {
          retireByYearTotal[ry] = (retireByYearTotal[ry] || 0) + 1;
          retireTotal += 1;
        }
      }
      if (hasEffectiveRetirementDeferral(p, deferredPersonnelCodes)) deferredCount += 1;
    }
    if (p.isOrgStructureBlocked) blockedCount += 1;
    if (p.isKeyPosition) keyCount += 1;
    if (p.isElite) eliteCount += 1;
    if (typeof p.occupantServiceYears === 'number' && Number.isFinite(p.occupantServiceYears)) {
      serviceSum += p.occupantServiceYears;
      serviceCount += 1;
    }
  }

  const buildBreakdown = (
    dim: SmartReportDimension,
    sortBy: 'count_desc' | 'count_asc' | 'label_asc' | 'need_desc',
    limit: number | null | undefined
  ): { rows: SmartReportBreakdownRow[]; truncatedCount: number } => {
    const statsMap = new Map<
      string,
      {
        count: number;
        vacant: number;
        occupied: number;
        retireByYear: Record<number, number>;
        retireTotal: number;
      }
    >();
    const totals = new Map<string, number>();

    for (const p of matchedPositions) {
      const k = getDimensionValue(
        p,
        dim,
        familyNameByCode,
        jobLevelNameByCode,
        todayJalali,
        todayTotalDays,
        deferredPersonnelCodes
      );
      let entry = statsMap.get(k);
      if (!entry) {
        const initYears: Record<number, number> = {};
        retirementTargetYears.forEach(yr => {
          initYears[yr] = 0;
        });
        entry = {
          count: 0,
          vacant: 0,
          occupied: 0,
          retireByYear: initYears,
          retireTotal: 0
        };
        statsMap.set(k, entry);
      }
      entry.count += 1;
      if (p.occupancyStatus === 'بلاتصدی') {
        entry.vacant += 1;
      } else if (p.occupancyStatus === 'دارای شاغل') {
        entry.occupied += 1;
        const ry = getOccupantRetirementYear(p, baseYear);
        if (ry !== null && targetYearSet.has(ry)) {
          entry.retireByYear[ry] = (entry.retireByYear[ry] || 0) + 1;
          entry.retireTotal += 1;
        }
      }
      totals.set(k, sortBy === 'need_desc' ? entry.vacant + entry.retireTotal : entry.count);
    }

    const denomMap = new Map<string, number>();
    if (shouldComputeDenom) {
      for (const p of denomPositions) {
        const dk = getDimensionValue(
          p,
          dim,
          familyNameByCode,
          jobLevelNameByCode,
          todayJalali,
          todayTotalDays,
          deferredPersonnelCodes
        );
        denomMap.set(dk, (denomMap.get(dk) || 0) + 1);
      }
    }

    const sortedKeys = sortAxisKeys(Array.from(statsMap.keys()), totals, dim, sortBy);
    const maxRows = limit && limit > 0 ? Math.min(limit, sortedKeys.length) : Math.min(60, sortedKeys.length);
    const sliced = sortedKeys.slice(0, maxRows);

    const rows: SmartReportBreakdownRow[] = sliced.map(key => {
      const st = statsMap.get(key)!;
      const vacantPlusRetire = st.vacant + st.retireTotal;
      const categoryTotalInScope = shouldComputeDenom ? denomMap.get(key) || st.count : st.count;
      const trueVacancyRatePct =
        categoryTotalInScope > 0
          ? Math.round((st.vacant / categoryTotalInScope) * 1000) / 10
          : 0;
      return {
        key,
        label: formatAxisLabel(dim, key, postTypeNameMap),
        count: st.count,
        vacantCount: st.vacant,
        occupiedCount: st.occupied,
        sharePct:
          matchedPositions.length > 0
            ? Math.round((st.count / matchedPositions.length) * 1000) / 10
            : 0,
        vacantPct: st.count > 0 ? Math.round((st.vacant / st.count) * 1000) / 10 : 0,
        categoryTotalInScope,
        trueVacancyRatePct,
        retireByYear: st.retireByYear,
        retireTotal: st.retireTotal,
        vacantPlusRetire,
        vacantPlusRetirePct:
          st.count > 0 ? Math.round((vacantPlusRetire / st.count) * 1000) / 10 : 0
      };
    });

    return { rows, truncatedCount: Math.max(0, sortedKeys.length - sliced.length) };
  };

  const primaryBreakdown = buildBreakdown(plan.primaryDimension, plan.sortBy || 'count_desc', plan.topN);

  const extraBreakdown =
    plan.extraBreakdownDimension && plan.extraBreakdownDimension !== plan.primaryDimension
      ? buildBreakdown(plan.extraBreakdownDimension, 'count_desc', 15).rows
      : [];

  let pivot: SmartReportPivotData | null = null;
  if (
    plan.secondaryDimension &&
    plan.secondaryDimension !== plan.primaryDimension &&
    matchedPositions.length > 0
  ) {
    const rDim = plan.primaryDimension;
    const cDim = plan.secondaryDimension;
    const matrix = new Map<string, Map<string, number>>();
    const rowTotalsMap = new Map<string, number>();
    const colTotalsMap = new Map<string, number>();
    let maxCell = 0;

    for (const p of matchedPositions) {
      const rKey = getDimensionValue(
        p,
        rDim,
        familyNameByCode,
        jobLevelNameByCode,
        todayJalali,
        todayTotalDays,
        deferredPersonnelCodes
      );
      const cKey = getDimensionValue(
        p,
        cDim,
        familyNameByCode,
        jobLevelNameByCode,
        todayJalali,
        todayTotalDays,
        deferredPersonnelCodes
      );
      let rowMap = matrix.get(rKey);
      if (!rowMap) {
        rowMap = new Map<string, number>();
        matrix.set(rKey, rowMap);
      }
      const next = (rowMap.get(cKey) || 0) + 1;
      rowMap.set(cKey, next);
      if (next > maxCell) maxCell = next;
      rowTotalsMap.set(rKey, (rowTotalsMap.get(rKey) || 0) + 1);
      colTotalsMap.set(cKey, (colTotalsMap.get(cKey) || 0) + 1);
    }

    const rowKeys = sortAxisKeys(Array.from(rowTotalsMap.keys()), rowTotalsMap, rDim, 'count_desc').slice(0, 35);
    const colKeys = sortAxisKeys(Array.from(colTotalsMap.keys()), colTotalsMap, cDim, 'count_desc').slice(0, 24);
    const values = rowKeys.map(rk => colKeys.map(ck => matrix.get(rk)?.get(ck) || 0));
    const rowTotals = values.map(row => row.reduce((a, b) => a + b, 0));
    const colTotals = colKeys.map((_, ci) => values.reduce((acc, row) => acc + row[ci], 0));
    const grandTotal = rowTotals.reduce((a, b) => a + b, 0);

    pivot = {
      rowDimension: rDim,
      colDimension: cDim,
      rowTitle: SMART_REPORT_DIMENSION_LABELS[rDim],
      colTitle: SMART_REPORT_DIMENSION_LABELS[cDim],
      rowKeys,
      colKeys,
      rowLabels: rowKeys.map(k => formatAxisLabel(rDim, k, postTypeNameMap)),
      colLabels: colKeys.map(k => formatAxisLabel(cDim, k, postTypeNameMap)),
      values,
      rowTotals,
      colTotals,
      grandTotal,
      maxCell
    };
  }

  const sampleCap = plan.sampleLimit && plan.sampleLimit > 0 ? Math.min(200, plan.sampleLimit) : 50;

  return {
    plan,
    scopedTotal: scopedPositions.length,
    matchedCount: matchedPositions.length,
    shareOfScopedPct:
      scopedPositions.length > 0
        ? Math.round((matchedPositions.length / scopedPositions.length) * 1000) / 10
        : 0,
    vacantCount,
    occupiedCount,
    vacantPct:
      matchedPositions.length > 0
        ? Math.round((vacantCount / matchedPositions.length) * 1000) / 10
        : 0,
    blockedCount,
    openVacantCount,
    keyCount,
    eliteCount,
    avgServiceYears:
      serviceCount > 0 ? Math.round((serviceSum / serviceCount) * 10) / 10 : null,
    showRetirementColumns,
    retirementTargetYears,
    retireByYearTotal,
    retireTotal,
    vacantPlusRetireTotal: vacantCount + retireTotal,
    deferredCount,
    occupiedWithRetDateCount,
    primaryRows: primaryBreakdown.rows,
    primaryTruncatedCount: primaryBreakdown.truncatedCount,
    extraRows: extraBreakdown,
    pivot,
    samplePositions: matchedPositions.slice(0, sampleCap),
    totalMatchedPositions: matchedPositions
  };
}

export function describeAppliedFilters(filters: SmartReportFilters): Array<{ key: string; label: string }> {
  const pills: Array<{ key: string; label: string }> = [];
  if (filters.companies?.length) {
    pills.push({
      key: 'companies',
      label: `شرکت: ${filters.companies.map(c => COMPANIES[c]?.shortName || c).join('، ')}`
    });
  }
  if (filters.occupancyStatuses?.length) {
    pills.push({
      key: 'occupancyStatuses',
      label: `وضعیت تصدی: ${filters.occupancyStatuses.join('، ')}`
    });
  }
  if (filters.jobFamilies?.length) {
    pills.push({
      key: 'jobFamilies',
      label: `خانواده شغلی: ${filters.jobFamilies.join('، ')}`
    });
  }
  if (filters.jobSubFamilies?.length) {
    pills.push({
      key: 'jobSubFamilies',
      label: `زیرخانواده: ${filters.jobSubFamilies.join('، ')}`
    });
  }
  if (filters.grades?.length) {
    pills.push({
      key: 'grades',
      label: `پایه سمت: ${filters.grades.map(g => formatPositionGrade(g)).join('، ')}`
    });
  }
  if (filters.degreeLevels?.length) {
    pills.push({
      key: 'degreeLevels',
      label: `تحصیلات: ${filters.degreeLevels.join('، ')}`
    });
  }
  if (filters.provinces?.length) {
    pills.push({
      key: 'provinces',
      label: `استان: ${filters.provinces.join('، ')}`
    });
  }
  if (filters.employmentTypes?.length) {
    pills.push({
      key: 'employmentTypes',
      label: `رابطه استخدامی: ${filters.employmentTypes.join('، ')}`
    });
  }
  if (filters.genders?.length) {
    pills.push({
      key: 'genders',
      label: `جنسیت: ${filters.genders.join('، ')}`
    });
  }
  if (filters.requestStatuses?.length) {
    pills.push({
      key: 'requestStatuses',
      label: `وضعیت درخواست: ${filters.requestStatuses.join('، ')}`
    });
  }
  if (filters.workConditions?.length) {
    pills.push({
      key: 'workConditions',
      label: `شرایط کاری: ${filters.workConditions.join('، ')}`
    });
  }
  if (filters.blockedOnly === true) pills.push({ key: 'blockedOnly', label: 'فقط سمت‌های بلوکه ساختار' });
  if (filters.blockedOnly === false) pills.push({ key: 'blockedOnly', label: 'فقط سمت‌های مجاز به جذب' });
  if (filters.keyOnly === true) pills.push({ key: 'keyOnly', label: 'فقط سمت‌های کلیدی' });
  if (filters.eliteOnly === true) pills.push({ key: 'eliteOnly', label: 'فقط مشمولین نخبگان' });
  if (typeof filters.minServiceYears === 'number') {
    pills.push({ key: 'minServiceYears', label: `سابقه حداقل ${toPersianDigits(filters.minServiceYears)} سال` });
  }
  if (typeof filters.maxServiceYears === 'number') {
    pills.push({ key: 'maxServiceYears', label: `سابقه حداکثر ${toPersianDigits(filters.maxServiceYears)} سال` });
  }
  if (filters.retirementYears?.length) {
    pills.push({
      key: 'retirementYears',
      label: `سال بازنشستگی: ${filters.retirementYears.map(y => toPersianDigits(y)).join('، ')}`
    });
  }
  if (typeof filters.retirementHorizonYears === 'number' && filters.retirementHorizonYears > 0) {
    pills.push({
      key: 'retirementHorizonYears',
      label: `بازنشستگان ${toPersianDigits(filters.retirementHorizonYears)} سال آتی`
    });
  }
  if (filters.hasRetirementDeferral === true) {
    pills.push({ key: 'hasRetirementDeferral', label: 'فقط دارای مجوز تعویق بازنشستگی' });
  }
  if (filters.hasRetirementDeferral === false) {
    pills.push({ key: 'hasRetirementDeferral', label: 'فقط فاقد تعویق بازنشستگی' });
  }
  if (filters.searchText) {
    pills.push({ key: 'searchText', label: `جستجو: «${filters.searchText}»` });
  }
  return pills;
}

export function buildBreakdownExcelData(
  dimTitle: string,
  rows: SmartReportBreakdownRow[],
  retirementTargetYears?: number[]
): ExtractedTableData {
  const years = retirementTargetYears && retirementTargetYears.length > 0 ? retirementTargetYears : [];
  if (years.length > 0) {
    const totalCount = rows.reduce((a, r) => a + r.count, 0);
    const totalVacant = rows.reduce((a, r) => a + r.vacantCount, 0);
    const totalOccupied = rows.reduce((a, r) => a + r.occupiedCount, 0);
    const totalRetire = rows.reduce((a, r) => a + r.retireTotal, 0);
    const totalNeed = rows.reduce((a, r) => a + r.vacantPlusRetire, 0);

    return {
      headers: [
        dimTitle,
        'تعداد کل',
        'بلاتصدی',
        'دارای شاغل',
        ...years.map(yr => `بازنشسته ${toPersianDigits(yr)}`),
        'جمع بازنشستگان آتی',
        'مجموع بلاتصدی + بازنشسته',
        '٪ نیاز جایگزینی'
      ],
      rows: rows.map(r => [
        r.label,
        toPersianDigits(r.count),
        toPersianDigits(r.vacantCount),
        toPersianDigits(r.occupiedCount),
        ...years.map(yr => toPersianDigits(r.retireByYear?.[yr] || 0)),
        toPersianDigits(r.retireTotal),
        toPersianDigits(r.vacantPlusRetire),
        `${toPersianDigits(r.vacantPlusRetirePct)}٪`
      ]),
      footerRows: [
        [
          'جمع کل',
          toPersianDigits(totalCount),
          toPersianDigits(totalVacant),
          toPersianDigits(totalOccupied),
          ...years.map(yr => toPersianDigits(rows.reduce((a, r) => a + (r.retireByYear?.[yr] || 0), 0))),
          toPersianDigits(totalRetire),
          toPersianDigits(totalNeed),
          totalCount > 0 ? `${toPersianDigits(Math.round((totalNeed / totalCount) * 1000) / 10)}٪` : '۰٪'
        ]
      ]
    };
  }

  return {
    headers: [dimTitle, 'تعداد کل', 'سهم از کل (٪)', 'بلاتصدی', 'دارای شاغل', 'نرخ بلاتصدی درون گروه (٪)'],
    rows: rows.map(r => [
      r.label,
      toPersianDigits(r.count),
      `${toPersianDigits(r.sharePct)}٪`,
      toPersianDigits(r.vacantCount),
      toPersianDigits(r.occupiedCount),
      `${toPersianDigits(r.trueVacancyRatePct)}٪`
    ]),
    footerRows: [
      [
        'جمع کل',
        toPersianDigits(rows.reduce((a, r) => a + r.count, 0)),
        '۱۰۰٪',
        toPersianDigits(rows.reduce((a, r) => a + r.vacantCount, 0)),
        toPersianDigits(rows.reduce((a, r) => a + r.occupiedCount, 0)),
        '—'
      ]
    ]
  };
}

export function buildPivotExcelData(pivot: SmartReportPivotData): ExtractedTableData {
  return {
    headers: [`${pivot.rowTitle} \\ ${pivot.colTitle}`, ...pivot.colLabels, 'جمع کل'],
    rows: pivot.rowLabels.map((rLabel, ri) => [
      rLabel,
      ...pivot.values[ri].map(v => (v > 0 ? toPersianDigits(v) : '۰')),
      toPersianDigits(pivot.rowTotals[ri])
    ]),
    footerRows: [
      [
        'جمع کل',
        ...pivot.colTotals.map(t => toPersianDigits(t)),
        toPersianDigits(pivot.grandTotal)
      ]
    ]
  };
}

export function buildPositionsExcelData(
  positions: Position[],
  baseJalaliYear = 1405
): ExtractedTableData {
  return {
    headers: [
      'شماره سمت',
      'عنوان سمت',
      'شرکت',
      'مدیریت / واحد',
      'خانواده شغلی',
      'زیرخانواده شغلی',
      'پایه سمت',
      'وضعیت تصدی',
      'تحصیلات مبنا',
      'استان',
      'سال بازنشستگی شاغل',
      'وضعیت بلوکه',
      'وضعیت درخواست'
    ],
    rows: positions.map(p => {
      const ry = getOccupantRetirementYear(p, baseJalaliYear);
      return [
        toPersianDigits(p.positionNumber),
        p.title,
        COMPANIES[p.company]?.shortName || p.company,
        p.management || p.department || '—',
        p.jobFamilyName || MISSING_DATA_LABEL,
        p.jobSubFamilyName || MISSING_DATA_LABEL,
        normalizePositionGrade(p.grade) ? formatPositionGrade(p.grade) : NO_POSITION_GRADE_LABEL,
        p.occupancyStatus || MISSING_DATA_LABEL,
        p.degreeLevel || MISSING_DATA_LABEL,
        p.province || p.serviceProvince || MISSING_DATA_LABEL,
        ry !== null ? toPersianDigits(ry) : '—',
        p.isOrgStructureBlocked ? 'بلوکه ساختار' : 'مجاز به جذب',
        p.requestStatus || 'بدون درخواست'
      ];
    })
  };
}
