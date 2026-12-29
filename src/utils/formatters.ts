import {
  Position,
  RecruitmentPlan,
  OccupancyStatus,
  RequestStatus,
  RequestPriority,
  JobGroupingStatus,
  OIL_POSITION_GRADES,
  ALL_GRADE_ORDER,
  getAllowedPersonalGrades,
  hasPersonalGrade,
  COMPANIES,
  IRAN_PROVINCES,
  MISSING_DATA_LABEL,
  NO_POSITION_GRADE_LABEL,
  NO_POSITION_GRADE_FILTER_VALUE,
  VETERAN_CONVERSION_LICENSES,
  VeteranConversionLicense,
  ELITE_CATEGORIES,
  EliteCategory
} from '../types';

export function toPersianDigits(n: number | string | undefined | null): string {
  if (n === undefined || n === null) return '';
  const str = String(n);
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/[0-9]/g, (w) => persianDigits[parseInt(w, 10)]);
}

const GRADE_ORDER_MAP = new Map<string, number>(
  ALL_GRADE_ORDER.map((g, idx) => [g, idx])
);

const FA_COLLATOR = new Intl.Collator('fa');
const MAX_CACHE_SIZE = 4000;
const GRADE_NORM_CACHE = new Map<string, string>();
const SEARCH_NORM_SPACE_CACHE = new Map<string, string>();
const SEARCH_NORM_COLLAPSED_CACHE = new Map<string, string>();
const DEGREE_NORM_CACHE = new Map<string, string>();
const ROTATIONAL_NORM_CACHE = new Map<string, 'اقماری ۱-۱' | 'اقماری ۱-۲' | null>();
const PROVINCE_NORM_CACHE = new Map<string, string>();
const REGION_NORM_CACHE = new Map<string, string>();

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, limit = MAX_CACHE_SIZE): void {
  if (cache.size >= limit) {
    cache.clear();
  }
  cache.set(key, value);
}

const DIGIT_MAP_FA_AR = new Map<number, string>([
  [0x06F0, '0'], [0x06F1, '1'], [0x06F2, '2'], [0x06F3, '3'], [0x06F4, '4'],
  [0x06F5, '5'], [0x06F6, '6'], [0x06F7, '7'], [0x06F8, '8'], [0x06F9, '9'],
  [0x0660, '0'], [0x0661, '1'], [0x0662, '2'], [0x0663, '3'], [0x0664, '4'],
  [0x0665, '5'], [0x0666, '6'], [0x0667, '7'], [0x0668, '8'], [0x0669, '9']
]);

function fastNormalizeDigits(str: string): string {
  let needsChange = false;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if ((code >= 0x06F0 && code <= 0x06F9) || (code >= 0x0660 && code <= 0x0669)) {
      needsChange = true;
      break;
    }
  }
  if (!needsChange) return str;
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    const mapped = DIGIT_MAP_FA_AR.get(code);
    out += mapped !== undefined ? mapped : str[i];
  }
  return out;
}

/**
 * نرمال‌سازی پایه سمت / پایه شخصی بر مبنای پایه‌های رسمی سازمانی صنعت نفت:
 * کارمندی: 02 تا 17، A (21)، B (22)، C (23)، D (24) و OD (99) | کارگری: 01 تا 12
 */
export function normalizePositionGrade(grade?: string | null): string {
  if (!grade) return '';
  const raw = String(grade);
  const cached = GRADE_NORM_CACHE.get(raw);
  if (cached !== undefined) return cached;

  const rawTrimmed = fastNormalizeDigits(raw)
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .trim();
  const rawCompact = rawTrimmed.replace(/\s+/g, '').toUpperCase();
  if (
    !rawCompact ||
    rawCompact === '-' ||
    rawCompact === '--' ||
    rawCompact === '—' ||
    rawCompact === '–' ||
    rawCompact === '_' ||
    rawCompact === 'NULL' ||
    rawCompact === 'NONE' ||
    rawCompact === 'N/A' ||
    rawCompact === 'NA' ||
    rawCompact === 'NO_GRADE' ||
    rawCompact === 'ندارد' ||
    rawCompact === 'نامشخص' ||
    rawCompact === 'بدونپایه' ||
    rawCompact === 'فاقدپایه' ||
    rawCompact === 'فاقداطلاعات' ||
    rawCompact === 'فاقداطلاعاتلازم' ||
    rawCompact === 'ثبتنشده'
  ) {
    setBoundedCache(GRADE_NORM_CACHE, raw, '', 500);
    return '';
  }

  const normalized = rawTrimmed
    .replace(/پایه/g, '')
    .trim()
    .toUpperCase();

  if (!normalized || normalized === 'بدون' || normalized === 'فاقد') {
    setBoundedCache(GRADE_NORM_CACHE, raw, '', 500);
    return '';
  }

  // نگاشت رسمی پایه‌های عددی به حروفی صنعت نفت
  let result = normalized;
  if (normalized === '21') result = 'A';
  else if (normalized === '22') result = 'B';
  else if (normalized === '23') result = 'C';
  else if (normalized === '24') result = 'D';
  else if (normalized === '99') result = 'OD';
  else if (normalized === '0' || normalized === '00') result = '02';
  else if (normalized === '1' || normalized === '01') result = '01';
  else if (/^[1-9]$/.test(normalized)) {
    result = normalized.padStart(2, '0');
  }

  setBoundedCache(GRADE_NORM_CACHE, raw, result, 500);
  return result;
}

const POSITION_GRADE_EQUIVALENT_CODES: Record<string, string> = {
  A: '21',
  B: '22',
  C: '23',
  D: '24',
  OD: '99'
};

/**
 * نرمال‌سازی پایه شخصی شاغل متناسب با نوع رابطه استخدامی:
 * - رسمی / پیمانی: 02..17، A، B، C، D، OD
 * - کارگر (رسمی): 01..12
 * - نیروهای غیر رسمی (پیمانکاری / قرارداد مدت موقت / مدت معین): بدون پایه شخصی ('')
 */
export function normalizePersonalGradeForEmployment(
  grade?: string | null,
  employmentType?: string | null
): string {
  if (!hasPersonalGrade(employmentType)) return '';
  const norm = normalizePositionGrade(grade);
  if (!norm) return '';
  const allowed = getAllowedPersonalGrades(employmentType);
  return allowed.includes(norm) ? norm : '';
}

/**
 * نمایش استاندارد پایه سمت (ارقام با فرمت فارسی و حروف لاتین بزرگ A..D و OD)
 */
export function formatPositionGrade(grade?: string | null): string {
  const normalized = normalizePositionGrade(grade);
  if (!normalized) return MISSING_DATA_LABEL;
  return toPersianDigits(normalized);
}

/**
 * نمایش برچسب پایه سمت در منوها همراه با کد عددی معادل (21→A تا 24→D و 99→OD)
 */
export function formatPositionGradeOptionLabel(grade?: string | null): string {
  if (grade === NO_POSITION_GRADE_FILTER_VALUE || grade === NO_POSITION_GRADE_LABEL) {
    return NO_POSITION_GRADE_LABEL;
  }
  const normalized = normalizePositionGrade(grade);
  if (!normalized) return NO_POSITION_GRADE_LABEL;
  const equivCode = POSITION_GRADE_EQUIVALENT_CODES[normalized];
  if (equivCode) {
    return `پایه ${normalized} (معادل ${toPersianDigits(equivCode)})`;
  }
  return `پایه ${toPersianDigits(normalized)}`;
}

/**
 * مرتب‌سازی پایه‌های سمت دقیقاً بر اساس ترتیب سازمانی صنعت نفت (01, 02..17, A, B, C, D, OD)
 */
export function comparePositionGrades(a?: string | null, b?: string | null): number {
  if (a === b) return 0;
  const isMissingA = a === 'نامشخص' || a === MISSING_DATA_LABEL || !a;
  const isMissingB = b === 'نامشخص' || b === MISSING_DATA_LABEL || !b;
  if (isMissingA && !isMissingB) return 1;
  if (isMissingB && !isMissingA) return -1;
  const isNoPersonalA = a === 'بدون پایه شخصی';
  const isNoPersonalB = b === 'بدون پایه شخصی';
  if (isNoPersonalA && !isNoPersonalB) return 1;
  if (isNoPersonalB && !isNoPersonalA) return -1;
  const isNoGradeA = a === NO_POSITION_GRADE_FILTER_VALUE || a === NO_POSITION_GRADE_LABEL;
  const isNoGradeB = b === NO_POSITION_GRADE_FILTER_VALUE || b === NO_POSITION_GRADE_LABEL;
  if (isNoGradeA && !isNoGradeB) return 1;
  if (isNoGradeB && !isNoGradeA) return -1;
  const normA = normalizePositionGrade(a);
  const normB = normalizePositionGrade(b);
  const idxA = GRADE_ORDER_MAP.get(normA);
  const idxB = GRADE_ORDER_MAP.get(normB);

  if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
  if (idxA !== undefined) return -1;
  if (idxB !== undefined) return 1;
  return FA_COLLATOR.compare(normA, normB);
}

/**
 * محاسبه کد ۵ رقمی سمت شغلی بر اساس تجمیع خودکار:
 * کد خانواده (۲ رقم) + کد زیرخانواده (۲ رقم) + کد سطح شغلی (۱ رقم)
 * در صورت نبود هر یک از اجزا، رشته خالی برمی‌گرداند تا کد فرضی ساخته نشود.
 */
export function computeJobFullCode(
  jobFamilyCode?: string | number | null,
  jobSubFamilyCode?: string | number | null,
  jobLevelCode?: string | number | null
): string {
  const rawFam = String(jobFamilyCode ?? '').trim();
  const rawSub = String(jobSubFamilyCode ?? '').trim();
  const rawLvl = String(jobLevelCode ?? '')
    .trim()
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/^سطح\s*/i, '')
    .trim();
  if (!rawFam || !rawSub || !rawLvl) return '';
  const fam = rawFam.padStart(2, '0');
  const sub = rawSub.padStart(2, '0');
  return `${fam}${sub}${rawLvl}`;
}

export function getTodayPersianDate(): string {
  // Return current standard Jalali date
  const now = new Date();
  try {
    const formatter = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(now);
  } catch {
    return '۱۴۰۳/۰۸/۱۵';
  }
}

export function getOccupancyBadgeClass(status: OccupancyStatus | ''): { bg: string; text: string; border: string; label: string } {
  if (status === 'بلاتصدی') {
    return {
      bg: 'bg-rose-50 text-rose-700 border-rose-200',
      text: 'text-rose-700',
      border: 'border-rose-300',
      label: 'بلاتصدی (نیاز به جذب)'
    };
  }
  if (status === 'دارای شاغل') {
    return {
      bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      text: 'text-emerald-700',
      border: 'border-emerald-300',
      label: 'دارای شاغل'
    };
  }
  return {
    bg: 'bg-slate-100 text-slate-600 border-slate-200',
    text: 'text-slate-600',
    border: 'border-slate-300',
    label: MISSING_DATA_LABEL
  };
}

export function getRecruitmentPlanBadgeClass(plan: RecruitmentPlan | null | undefined): { bg: string; text: string; border: string } {
  switch (plan) {
    case 'فراخوان آزمون استخدامی':
      return { bg: 'bg-blue-50 text-blue-800 border-blue-200', text: 'text-blue-800', border: 'border-blue-300' };
    case 'جذب نخبگان':
      return { bg: 'bg-purple-50 text-purple-800 border-purple-200', text: 'text-purple-800', border: 'border-purple-300' };
    case 'طرح جانشینی':
      return { bg: 'bg-amber-50 text-amber-800 border-amber-200', text: 'text-amber-800', border: 'border-amber-300' };
    case 'جذب مشمولین ایثارگری':
      return { bg: 'bg-teal-50 text-teal-800 border-teal-200', text: 'text-teal-800', border: 'border-teal-300' };
    case 'جذب نیروی قرارداد مدت معین':
      return { bg: 'bg-indigo-50 text-indigo-800 border-indigo-200', text: 'text-indigo-800', border: 'border-indigo-300' };
    case 'انتقال/کاریابی در سطح شرکت':
      return { bg: 'bg-emerald-50 text-emerald-800 border-emerald-200', text: 'text-emerald-800', border: 'border-emerald-300' };
    case 'انتقال/کاریابی در سطح صنعت نفت':
      return { bg: 'bg-orange-50 text-orange-800 border-orange-200', text: 'text-orange-800', border: 'border-orange-300' };
    case 'مامور از سایر سازمان های دولتی':
      return { bg: 'bg-cyan-50 text-cyan-800 border-cyan-200', text: 'text-cyan-800', border: 'border-cyan-300' };
    case 'در دست اقدام برنامه ریزی انتصابات':
      return { bg: 'bg-yellow-50 text-yellow-800 border-yellow-200', text: 'text-yellow-800', border: 'border-yellow-300' };
    case 'جذب مشمولین بند (ج) ماده 87 برنامه ششم توسعه کشور-تنفیذ شده در برنامه هفتم پیشرفت کشور':
      return { bg: 'bg-rose-50 text-rose-800 border-rose-200', text: 'text-rose-800', border: 'border-rose-300' };
    default:
      return { bg: 'bg-slate-100 text-slate-600 border-slate-200', text: 'text-slate-600', border: 'border-slate-300' };
  }
}

export function getRequestStatusBadgeClass(status: RequestStatus): { bg: string; text: string; dot: string } {
  switch (status) {
    case 'بدون درخواست':
      return { bg: 'bg-slate-100 text-slate-600', text: 'text-slate-600', dot: 'bg-slate-400' };
    case 'در انتظار تایید رئیس برنامه‌ریزی':
      return { bg: 'bg-amber-100 text-amber-800', text: 'text-amber-800', dot: 'bg-amber-500 animate-pulse' };
    case 'تایید رئیس برنامه‌ریزی':
      return { bg: 'bg-sky-100 text-sky-800', text: 'text-sky-800', dot: 'bg-sky-500' };
    case 'تایید مدیر منابع انسانی':
      return { bg: 'bg-violet-100 text-violet-800', text: 'text-violet-800', dot: 'bg-violet-500' };
    case 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی':
      return { bg: 'bg-emerald-100 text-emerald-800', text: 'text-emerald-800', dot: 'bg-emerald-500' };
    case 'عدم تائید':
      return { bg: 'bg-rose-100 text-rose-800', text: 'text-rose-800', dot: 'bg-rose-600' };
    case 'درخواست حذف از نیاز جذب':
      return { bg: 'bg-orange-100 text-orange-800', text: 'text-orange-800', dot: 'bg-orange-500' };
    case 'در حال اجرای فرایند جذب':
      return { bg: 'bg-indigo-100 text-indigo-800', text: 'text-indigo-800', dot: 'bg-indigo-500 animate-ping' };
    case 'تکمیل جذب':
      return { bg: 'bg-teal-100 text-teal-800', text: 'text-teal-800', dot: 'bg-teal-600' };
    default:
      return { bg: 'bg-slate-100 text-slate-700', text: 'text-slate-700', dot: 'bg-slate-400' };
  }
}

export function getPriorityBadge(priority?: RequestPriority): { label: string; bg: string; text: string } {
  switch (priority) {
    case 'فوری':
      return { label: 'فوری', bg: 'bg-rose-600 text-white', text: 'text-rose-700' };
    case 'عادی':
    default:
      return { label: 'عادی', bg: 'bg-slate-100 text-slate-700', text: 'text-slate-600' };
  }
}

export function getJobGroupingStatusBadge(status: JobGroupingStatus | ''): { bg: string; text: string } {
  switch (status) {
    case 'تایید شده':
      return { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', text: 'text-emerald-700' };
    case 'در دست بررسی':
      return { bg: 'bg-amber-50 text-amber-700 border-amber-200', text: 'text-amber-700' };
    case 'نیازمند بازنگری ساختار':
      return { bg: 'bg-rose-50 text-rose-700 border-rose-200', text: 'text-rose-700' };
    case 'تایید مشروط کارگروه':
      return { bg: 'bg-blue-50 text-blue-700 border-blue-200', text: 'text-blue-700' };
    default:
      return { bg: 'bg-slate-50 text-slate-600 border-slate-200', text: 'text-slate-600' };
  }
}

export const PERSIAN_MONTHS = [
  { code: '01', name: 'فروردین' },
  { code: '02', name: 'اردیبهشت' },
  { code: '03', name: 'خرداد' },
  { code: '04', name: 'تیر' },
  { code: '05', name: 'مرداد' },
  { code: '06', name: 'شهریور' },
  { code: '07', name: 'مهر' },
  { code: '08', name: 'آبان' },
  { code: '09', name: 'آذر' },
  { code: '10', name: 'دی' },
  { code: '11', name: 'بهمن' },
  { code: '12', name: 'اسفند' }
];

export const PERSIAN_YEARS = ['1400', '1401', '1402', '1403', '1404', '1405', '1406'];

export function toEnglishDigits(str: string | undefined | null): string {
  if (!str) return '';
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  let res = String(str);
  persianDigits.forEach((p, idx) => {
    res = res.replaceAll(p, String(idx));
  });
  return res;
}

export function isValidPositionNumber14(raw?: string | null): boolean {
  const digits = toEnglishDigits(raw || '').replace(/\D/g, '');
  return digits.length === 14;
}

export function formatPositionNumber14(raw?: string | number | null): string {
  const digits = toEnglishDigits(raw !== undefined && raw !== null ? String(raw) : '').replace(/\D/g, '');
  if (!digits) return '01101000000001';
  if (digits.length === 14) return digits;
  if (digits.length > 14) return digits.slice(0, 14);
  return '01101000000000'.slice(0, 14 - digits.length) + digits;
}

export function parsePersianDateParts(dateStr?: string): { year: string; month: string; day: string } {
  if (!dateStr) return { year: '1403', month: '04', day: '15' };
  const eng = toEnglishDigits(dateStr);
  const parts = eng.split('/').map(p => p.trim());
  if (parts.length === 3) {
    const y = parts[0].length === 4 ? parts[0] : `14${parts[0].slice(-2)}`;
    const m = parts[1].padStart(2, '0');
    const d = parts[2].padStart(2, '0');
    return { year: y, month: m, day: d };
  }
  return { year: '1403', month: '04', day: '15' };
}

export function formatCompactJalaliDate(raw?: string | null): string {
  if (!raw) return '';
  const eng = toEnglishDigits(String(raw)).trim();
  const digits = eng.replace(/\D/g, '');
  if (/^\d{8}$/.test(digits) && (digits.startsWith('13') || digits.startsWith('14'))) {
    return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)}`;
  }
  return eng;
}

export function formatPersianDateDetailed(dateStr?: string): string {
  if (!dateStr) return '';
  const { year, month, day } = parsePersianDateParts(dateStr);
  const mObj = PERSIAN_MONTHS.find(m => m.code === month);
  if (mObj) {
    return `${toPersianDigits(parseInt(day, 10))} ${mObj.name} ${toPersianDigits(year)}`;
  }
  return toPersianDigits(dateStr);
}

const JALALI_LEAP_REMAINDERS = new Set([1, 5, 9, 13, 17, 22, 26, 30]);

function isJalaliLeapYear(year: number): boolean {
  return JALALI_LEAP_REMAINDERS.has(((year % 33) + 33) % 33);
}

export function gregorianToJalali(gy: number, gm: number, gd: number): { year: number; month: number; day: number } {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    gdm[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { year: jy, month: jm, day: jd };
}

export function formatJalaliYMD(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
}

export function getTodayJalaliParts(): { year: number; month: number; day: number } {
  const now = new Date();
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getTodayJalaliYMD(): string {
  const today = getTodayJalaliParts();
  return formatJalaliYMD(today.year, today.month, today.day);
}

function isValidJalaliYMD(y: number, m: number, d: number): boolean {
  if (y < 1250 || y > 1550 || m < 1 || m > 12 || d < 1) return false;
  const maxDay = m <= 6 ? 31 : m <= 11 ? 30 : isJalaliLeapYear(y) ? 30 : 29;
  return d <= maxDay;
}

const PERSIAN_MONTH_INDEX_BY_NAME: Record<string, number> = PERSIAN_MONTHS.reduce(
  (acc, item) => {
    acc[item.name] = parseInt(item.code, 10);
    return acc;
  },
  {} as Record<string, number>
);

export function normalizeExcelJalaliDate(raw?: string | number | Date | null): string {
  if (raw === undefined || raw === null) return '';

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '';
    const j = gregorianToJalali(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    return isValidJalaliYMD(j.year, j.month, j.day) ? formatJalaliYMD(j.year, j.month, j.day) : '';
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const intVal = Math.trunc(raw);
    if (intVal >= 13000101 && intVal <= 14991230) {
      return normalizeExcelJalaliDate(String(intVal));
    }
    if (intVal >= 19000101 && intVal <= 20991231) {
      return normalizeExcelJalaliDate(String(intVal));
    }
    if (raw > 1000 && raw < 80000) {
      const ms = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
      const dt = new Date(ms);
      const j = gregorianToJalali(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      return isValidJalaliYMD(j.year, j.month, j.day) ? formatJalaliYMD(j.year, j.month, j.day) : '';
    }
    return '';
  }

  let str = String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .trim();

  if (!str) return '';

  // Support Persian month-name dates such as "12 تیر 1365"
  const persianMonthMatch = str.match(/^(\d{1,2})\s+([\u0600-\u06FF]+)\s+(\d{2,4})$/);
  if (persianMonthMatch) {
    const d = parseInt(persianMonthMatch[1], 10);
    const m = PERSIAN_MONTH_INDEX_BY_NAME[persianMonthMatch[2].replace(/ي/g, 'ی').replace(/ك/g, 'ک')];
    let y = parseInt(persianMonthMatch[3], 10);
    if (y < 100) y = y <= 15 ? 1400 + y : 1300 + y;
    if (m && isValidJalaliYMD(y, m, d)) {
      return formatJalaliYMD(y, m, d);
    }
  }

  // Strip optional trailing time portion (space-separated or ISO 'T')
  str = str.split(/[\sT]+/)[0].trim();

  if (/^\d{8}$/.test(str)) {
    const y = parseInt(str.slice(0, 4), 10);
    const m = parseInt(str.slice(4, 6), 10);
    const d = parseInt(str.slice(6, 8), 10);
    if (y >= 1250 && y <= 1550 && isValidJalaliYMD(y, m, d)) {
      return formatJalaliYMD(y, m, d);
    }
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const j = gregorianToJalali(y, m, d);
      return isValidJalaliYMD(j.year, j.month, j.day) ? formatJalaliYMD(j.year, j.month, j.day) : '';
    }
    return '';
  }

  const parts = str.split(/[\/\-\.\u2044\u2215\\]/).map(p => p.trim()).filter(Boolean);
  if (parts.length !== 3 || parts.some(p => !/^\d+$/.test(p))) {
    return '';
  }

  let a = parseInt(parts[0], 10);
  let b = parseInt(parts[1], 10);
  let c = parseInt(parts[2], 10);

  // DD/MM/YYYY or MM/DD/YYYY format
  if (parts[0].length <= 2 && parts[2].length === 4) {
    const tmp = a;
    a = c;
    c = tmp;
    if (b > 12 && c >= 1 && c <= 12) {
      const swap = b;
      b = c;
      c = swap;
    }
  } else if (parts[0].length === 2 && parts[2].length <= 2) {
    // 2-digit Jalali year YY/MM/DD
    a = a <= 15 ? 1400 + a : 1300 + a;
  }

  if (a >= 1900 && a <= 2100) {
    if (b > 12 && c >= 1 && c <= 12) {
      const swap = b;
      b = c;
      c = swap;
    }
    if (b >= 1 && b <= 12 && c >= 1 && c <= 31) {
      const j = gregorianToJalali(a, b, c);
      return isValidJalaliYMD(j.year, j.month, j.day) ? formatJalaliYMD(j.year, j.month, j.day) : '';
    }
  }

  if (isValidJalaliYMD(a, b, c)) {
    return formatJalaliYMD(a, b, c);
  }
  return '';
}

/**
 * محاسبه دقیق سن شاغل به تاریخ روز (بر اساس سال، ماه و روز تولد شمسی یا میلادی)
 */
export function calculateExactAgeFromBirthDate(
  birthDate?: string | number | Date | null,
  refDate?: { year: number; month: number; day: number }
): number | null {
  if (birthDate === undefined || birthDate === null || birthDate === '') return null;
  const today = refDate || getTodayJalaliParts();
  const normalized = normalizeExcelJalaliDate(birthDate);

  if (normalized) {
    const [by, bm, bd] = normalized.split('/').map(n => parseInt(n, 10));
    if (!Number.isNaN(by) && !Number.isNaN(bm) && !Number.isNaN(bd)) {
      let age = today.year - by;
      if (today.month < bm || (today.month === bm && today.day < bd)) {
        age -= 1;
      }
      return age >= 18 && age <= 85 ? age : null;
    }
  }

  // Fallback for year-only values (e.g. "1365" or "1986")
  const rawEng = toEnglishDigits(String(birthDate)).trim();
  const jalaliYearMatch = rawEng.match(/\b(13\d{2}|14[01]\d)\b/);
  if (jalaliYearMatch) {
    const by = parseInt(jalaliYearMatch[1], 10);
    const age = today.year - by;
    return age >= 18 && age <= 85 ? age : null;
  }
  const gregorianYearMatch = rawEng.match(/\b(19[3-9]\d|20[01]\d)\b/);
  if (gregorianYearMatch) {
    const gy = parseInt(gregorianYearMatch[1], 10);
    const age = new Date().getFullYear() - gy;
    return age >= 18 && age <= 85 ? age : null;
  }

  return null;
}

/**
 * محاسبه تاریخ بازنشستگی عادی در صنعت نفت:
 * - خانم‌ها: ۵۵ سال تمام (تاریخ تولد + ۵۵ سال)
 * - آقایان جذب‌شده قبل از مهرماه ۱۳۹۳: ۶۰ سال تمام (تاریخ تولد + ۶۰ سال)
 * - آقایان جذب‌شده از مهرماه ۱۳۹۳ به بعد: ۶۵ سال تمام (تاریخ تولد + ۶۵ سال)
 */
export function calculateNormalRetirementDate(
  birthDate?: string | null,
  hireDate?: string | null,
  gender?: 'مرد' | 'زن' | null
): { retirementDate: string; retirementAge: number | null } {
  if (!gender || !birthDate) {
    return { retirementDate: '', retirementAge: null };
  }
  const normBirth = normalizeExcelJalaliDate(birthDate);
  if (!normBirth) {
    return { retirementDate: '', retirementAge: null };
  }
  const [by, bm, bd] = normBirth.split('/').map(n => parseInt(n, 10));

  let retirementAge: number;
  if (gender === 'زن') {
    retirementAge = 55;
  } else {
    const normHire = normalizeExcelJalaliDate(hireDate);
    if (!normHire) {
      return { retirementDate: '', retirementAge: null };
    }
    const [hy, hm] = normHire.split('/').map(n => parseInt(n, 10));
    const isAfterMehr1393 = hy > 1393 || (hy === 1393 && hm >= 7);
    retirementAge = isAfterMehr1393 ? 65 : 60;
  }

  const retYear = by + retirementAge;
  const retDay = bm === 12 && bd === 30 && !isJalaliLeapYear(retYear) ? 29 : bd;
  return {
    retirementDate: formatJalaliYMD(retYear, bm, retDay),
    retirementAge
  };
}

/**
 * تشخیص سمت‌های دارای ماهیت کلیدی بر اساس صراحت فیلد یا معیارهای جایگاه سازمانی
 * (پایه شغلی بالا، سطح سرپرستی/مدیریتی/ویژه، خانواده شغلی مدیریت، طرح جانشینی/نخبگان یا عناوین راهبردی)
 */
export function isKeyNaturePosition(pos: Position): boolean {
  if (typeof pos.isKeyPosition === 'boolean') {
    return pos.isKeyPosition;
  }

  const normalizedGrade = normalizePositionGrade(pos.grade);
  const isHighGrade =
    normalizedGrade === '17' ||
    normalizedGrade === 'A' ||
    normalizedGrade === 'B' ||
    normalizedGrade === 'C' ||
    normalizedGrade === 'D' ||
    normalizedGrade === 'OD';
  const isKeyLevel =
    pos.jobLevelCode === '4' ||
    pos.jobLevelCode === '5' ||
    pos.jobLevelCode === '8' ||
    pos.jobFamilyCode === '10';
  const isSuccessionOrElite =
    pos.recruitmentPlan === 'طرح جانشینی' ||
    pos.recruitmentPlan === 'جذب نخبگان' ||
    Boolean(pos.recruitmentPlans?.some(p => p === 'طرح جانشینی' || p === 'جذب نخبگان'));
  const hasKeyTitle =
    pos.title.includes('رئیس') ||
    pos.title.includes('مدیر') ||
    pos.title.includes('سرپرست') ||
    pos.title.includes('مشاور');

  return isHighGrade || isKeyLevel || isSuccessionOrElite || hasKeyTitle;
}

/**
 * نرمال‌سازی متن و اعداد برای جستجوی غیرحساس به نوع کاراکتر (اعداد فارسی/عربی/انگلیسی، انواع ی/ک/آ/ه/و، نیم‌فاصله و اعراب)
 */
export function normalizeForSearch(text: string | number | undefined | null, collapseZwnj = false): string {
  if (text === undefined || text === null) return '';
  const raw = String(text);
  if (!raw) return '';
  const cache = collapseZwnj ? SEARCH_NORM_COLLAPSED_CACHE : SEARCH_NORM_SPACE_CACHE;
  const cached = cache.get(raw);
  if (cached !== undefined) return cached;

  let str = fastNormalizeDigits(raw);

  // یکسان‌سازی حروف فارسی و عربی
  str = str
    .replace(/[\u064A\u0649\u0626\u06CC\u06CE\u06D0\u06D2\u06D3]/g, 'ی') // انواع ی / ي / ى / ئ
    .replace(/[\u0643\u06AA\u06AB\u06AC\u06AD\u06AE\u06A9]/g, 'ک')       // انواع ک / ك
    .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673\u0675]/g, 'ا')       // انواع الف و آ
    .replace(/[\u0629\u06C0\u06C1\u06C2\u06C3]/g, 'ه')                   // انواع ه / ة / ۀ
    .replace(/[\u0624\u06C4-\u06CB]/g, 'و');                             // انواع و / ؤ

  // حذف اعراب، تنوین و کشیده
  str = str.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');

  // مدیریت نیم‌فاصله و کاراکترهای کنترل جهت
  str = str.replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '');
  str = collapseZwnj ? str.replace(/\u200C/g, '') : str.replace(/\u200C/g, ' ');

  const result = str.replace(/\s+/g, ' ').trim().toLowerCase();
  setBoundedCache(cache, raw, result, MAX_CACHE_SIZE);
  return result;
}

export function matchesNormalizedSearch(target: string | number | undefined | null, query: string): boolean {
  if (!query.trim()) return true;
  if (target === undefined || target === null) return false;

  const targetWithSpace = normalizeForSearch(target, false);
  const queryWithSpace = normalizeForSearch(query, false);
  if (queryWithSpace && targetWithSpace.includes(queryWithSpace)) {
    return true;
  }

  const targetCollapsed = normalizeForSearch(target, true);
  const queryCollapsed = normalizeForSearch(query, true);
  return Boolean(queryCollapsed && targetCollapsed.includes(queryCollapsed));
}

export function normalizePositionNumberDigits(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    // skip ZWNJ, ZWJ, LRM, RLM, BOM and ASCII whitespace
    if (
      code === 0x200C ||
      code === 0x200D ||
      code === 0x200E ||
      code === 0x200F ||
      code === 0xFEFF ||
      code === 0x20 ||
      code === 0x09 ||
      code === 0x0A ||
      code === 0x0D
    ) {
      continue;
    }
    const mapped = DIGIT_MAP_FA_AR.get(code);
    out += mapped !== undefined ? mapped : str[i];
  }
  return out;
}

/**
 * نرمال‌سازی عنوان مقطع تحصیلی برای آمارگیری و فیلترها؛
 * مقدار «آموزشگاه حرفه ای» (در تمام اشکال نگارشی و با/بدون نیم‌فاصله) جزو مقطع «دیپلم» در نظر گرفته می‌شود.
 */
export function normalizeDegreeLevelForStats(value?: string | null): string {
  if (!value) return '';
  const raw = String(value);
  const cached = DEGREE_NORM_CACHE.get(raw);
  if (cached !== undefined) return cached;

  const trimmed = raw.trim();
  if (!trimmed) {
    setBoundedCache(DEGREE_NORM_CACHE, raw, '', 500);
    return '';
  }
  const compact = normalizeForSearch(trimmed, true).replace(/\s+/g, '');
  const result = compact.includes('اموزشگاهحرفهای') ? 'دیپلم' : trimmed;
  setBoundedCache(DEGREE_NORM_CACHE, raw, result, 500);
  return result;
}

/**
 * نرمال‌سازی نوع اقماری به برچسب‌های استاندارد «اقماری ۱-۱» و «اقماری ۱-۲».
 */
export function normalizeRotationalType(value?: string | null): 'اقماری ۱-۱' | 'اقماری ۱-۲' | null {
  if (!value) return null;
  const raw = String(value);
  if (ROTATIONAL_NORM_CACHE.has(raw)) {
    return ROTATIONAL_NORM_CACHE.get(raw) ?? null;
  }

  const preCleaned = fastNormalizeDigits(raw)
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\u200C/g, ' ')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE63\uFF0D\u00AD]/g, '-')
    .replace(/(\d)\s*\u0640\s*(\d)/g, '$1-$2')
    .replace(/[\u2044\u2215\\]/g, '/');

  const norm = normalizeForSearch(preCleaned, true);
  if (!norm) {
    setBoundedCache(ROTATIONAL_NORM_CACHE, raw, null, 1000);
    return null;
  }
  const compact = norm.replace(/\s+/g, '');

  let result: 'اقماری ۱-۱' | 'اقماری ۱-۲' | null = null;

  if (
    compact.includes('غیراقماری') ||
    compact.includes('نااقماری') ||
    compact.includes('بدوناقماری') ||
    compact.includes('فاقداقماری') ||
    compact.includes('اقماریندارد')
  ) {
    result = null;
  } else if (/^(?:0?1[\s\-/]jan|jan[\s\-/]0?1)(?:[\s\-/]\d{2,4})?$/i.test(norm)) {
    // Handle Excel auto-date strings when «1-1», «1-2», «2-1» are auto-formatted as dates
    result = 'اقماری ۱-۱';
  } else if (/^(?:0?2[\s\-/]jan|jan[\s\-/]0?2|0?1[\s\-/]feb|feb[\s\-/]0?1)(?:[\s\-/]\d{2,4})?$/i.test(norm)) {
    result = 'اقماری ۱-۲';
  } else {
    const hasRotKeyword = compact.includes('اقماری') || compact.includes('rotational');

    if (hasRotKeyword) {
      if (
        compact.includes('یکبهیک') ||
        compact.includes('یکیبهیکی') ||
        compact.includes('یکیک')
      ) {
        result = 'اقماری ۱-۱';
      } else if (
        compact.includes('یکبهدو') ||
        compact.includes('دوبهیک') ||
        compact.includes('یکبدو') ||
        compact.includes('دوبیک') ||
        compact.includes('یکدو') ||
        compact.includes('دویک')
      ) {
        result = 'اقماری ۱-۲';
      } else {
        const numScan = preCleaned.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, ' ');
        const numCompact = numScan.replace(/\s*به\s*/g, 'به');
        if (/(?:^|[^\d])(?:1[\s\-/:._،,]+2|2[\s\-/:._،,]+1|1به2|2به1|12|21)(?:$|[^\d])/.test(numCompact)) {
          result = 'اقماری ۱-۲';
        } else if (/(?:^|[^\d])(?:1[\s\-/:._،,]+1|1به1|11)(?:$|[^\d])/.test(numCompact)) {
          result = 'اقماری ۱-۱';
        } else if (/(?:^|[^\d])(?:14[\s\-/:._،,]+28|28[\s\-/:._،,]+14|7[\s\-/:._،,]+14|14[\s\-/:._،,]+7)(?:$|[^\d])/.test(numScan)) {
          result = 'اقماری ۱-۲';
        } else if (/(?:^|[^\d])(?:14[\s\-/:._،,]+14|7[\s\-/:._،,]+7|21[\s\-/:._،,]+21)(?:$|[^\d])/.test(numScan)) {
          result = 'اقماری ۱-۱';
        }
      }
    } else {
      const numScan = preCleaned.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, ' ');
      const normalizedStandalone = numScan.replace(/\s*به\s*/g, 'به');
      if (/^\s*[\(\[]?(?:1[\s\-/:._،,]+2|2[\s\-/:._،,]+1|1به2|2به1)[\)\]]?\s*$/.test(normalizedStandalone)) {
        result = 'اقماری ۱-۲';
      } else if (/^\s*[\(\[]?(?:1[\s\-/:._،,]+1|1به1)[\)\]]?\s*$/.test(normalizedStandalone)) {
        result = 'اقماری ۱-۱';
      }
    }
  }

  setBoundedCache(ROTATIONAL_NORM_CACHE, raw, result, 1000);
  return result;
}

const PROVINCE_LOOKUP = (() => {
  const map = new Map<string, string>();
  const register = (alias: string, canonical: string) => {
    const key = normalizeForSearch(alias, true).replace(/\s+/g, '');
    if (key) map.set(key, canonical);
  };
  for (const prv of IRAN_PROVINCES) {
    register(prv, prv);
  }
  register('چهارمحال و بختیاری', 'چهارمحال بختیاری');
  register('چهار محال و بختیاری', 'چهارمحال بختیاری');
  register('چهار محال بختیاری', 'چهارمحال بختیاری');
  register('کهگیلویه و بویراحمد', 'کهگیلویه بویر احمد');
  register('کهگیلویه و بویر احمد', 'کهگیلویه بویر احمد');
  register('کهگیلویه بویراحمد', 'کهگیلویه بویر احمد');
  register('کهکیلویه و بویراحمد', 'کهگیلویه بویر احمد');
  register('کهکیلویه و بویر احمد', 'کهگیلویه بویر احمد');
  register('کهکیلویه بویراحمد', 'کهگیلویه بویر احمد');
  register('کهکیلویه بویر احمد', 'کهگیلویه بویر احمد');
  register('سیستان بلوچستان', 'سیستان و بلوچستان');
  register('اذربایجان شرقی', 'آذربایجان شرقی');
  register('اذربایجان غربی', 'آذربایجان غربی');
  register('آذر شرقی', 'آذربایجان شرقی');
  register('اذر شرقی', 'آذربایجان شرقی');
  register('آذر غربی', 'آذربایجان غربی');
  register('اذر غربی', 'آذربایجان غربی');
  register('کرمانشاهان', 'کرمانشاه');
  register('اسفهان', 'اصفهان');
  return map;
})();

/**
 * نرمال‌سازی نام استان بر اساس فهرست رسمی استان‌های کشور؛
 * پیشوند «استان » و تفاوت‌های نگارشی/نیم‌فاصله را یکسان‌سازی می‌کند.
 */
export function normalizeIranProvince(value?: string | null): string {
  if (!value) return '';
  const raw = String(value);
  const cached = PROVINCE_NORM_CACHE.get(raw);
  if (cached !== undefined) return cached;

  const trimmed = raw.replace(/\s+/g, ' ').trim();
  let result = '';
  if (trimmed) {
    const norm = normalizeForSearch(trimmed, true);
    if (norm) {
      const compact = norm.replace(/\s+/g, '');
      if (
        compact !== '-' &&
        compact !== '--' &&
        compact !== '—' &&
        compact !== '–' &&
        compact !== '0' &&
        compact !== '۰' &&
        compact !== 'null' &&
        compact !== 'n/a' &&
        compact !== 'none' &&
        compact !== 'ندارد' &&
        compact !== 'خالی' &&
        compact !== 'فاقداطلاعات' &&
        compact !== 'فاقداطلاعاتلازم' &&
        compact !== 'بدوناطلاعات' &&
        compact !== 'اطلاعاتیثبتنشده' &&
        compact !== 'ثبتنشده' &&
        compact !== 'نامشخص'
      ) {
        const directMatch = PROVINCE_LOOKUP.get(compact);
        if (directMatch) {
          result = directMatch;
        } else {
          const withoutAffix = trimmed
            .replace(/^استان\s+/i, '')
            .replace(/\s+استان$/i, '')
            .trim();
          const withoutAffixCompact = normalizeForSearch(withoutAffix, true).replace(/\s+/g, '');
          result = PROVINCE_LOOKUP.get(withoutAffixCompact) || withoutAffix || trimmed;
        }
      }
    }
  }

  setBoundedCache(PROVINCE_NORM_CACHE, raw, result, 1000);
  return result;
}

/**
 * پاک‌سازی و نرمال‌سازی مقدار ستون «منطقه»؛
 * مقادیر خالی، خط تیره و عبارات بدون اطلاعات را به رشته خالی تبدیل می‌کند.
 */
export function normalizeRegionName(value?: string | null): string {
  if (!value) return '';
  const raw = String(value);
  const cached = REGION_NORM_CACHE.get(raw);
  if (cached !== undefined) return cached;

  const cleaned = raw
    .replace(/€/g, ' - ')
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  let result = '';
  if (cleaned) {
    const compact = normalizeForSearch(cleaned, true).replace(/\s+/g, '');
    if (
      compact &&
      compact !== '-' &&
      compact !== '--' &&
      compact !== '—' &&
      compact !== '–' &&
      compact !== 'null' &&
      compact !== 'n/a' &&
      compact !== 'none' &&
      compact !== 'فاقداطلاعات' &&
      compact !== 'فاقداطلاعاتلازم' &&
      compact !== 'بدوناطلاعات' &&
      compact !== 'اطلاعاتیثبتنشده' &&
      compact !== 'ثبتنشده' &&
      compact !== 'نامشخص'
    ) {
      result = cleaned;
    }
  }

  setBoundedCache(REGION_NORM_CACHE, raw, result, 2000);
  return result;
}

const VETERAN_LICENSE_COMPACT_LOOKUP = new Map<string, VeteranConversionLicense>(
  VETERAN_CONVERSION_LICENSES.map(lic => [
    normalizeForSearch(lic, true)
      .replace(/[أإآ]/g, 'ا')
      .replace(/[()\[\]{}\-_–—/\\.,،؛:]/g, '')
      .replace(/\s+/g, ''),
    lic
  ])
);

/**
 * تشخیص نوع مجوز استخدام ایثارگری از متن ستون «نوع جذب محرمانه»
 * مطابق با ۶ مجوز قانونی جدول شاغلین تبدیل وضعیت یافته با شرایط ایثارگری.
 */
export function resolveVeteranConversionLicense(raw?: string | null): VeteranConversionLicense | undefined {
  if (!raw) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  if ((VETERAN_CONVERSION_LICENSES as readonly string[]).includes(trimmed)) {
    return trimmed as VeteranConversionLicense;
  }

  const compact = normalizeForSearch(trimmed, true)
    .replace(/[أإآ]/g, 'ا')
    .replace(/[()\[\]{}\-_–—/\\.,،؛:]/g, '')
    .replace(/\s+/g, '');
  if (!compact) return undefined;

  const exactMatch = VETERAN_LICENSE_COMPACT_LOOKUP.get(compact);
  if (exactMatch) return exactMatch;

  const hasCourt = compact.includes('دیوان');
  const hasTabsera20 = compact.includes('تبصره20');
  const hasBudget = compact.includes('بودجه');
  const hasVeteran = compact.includes('ایثار') || compact.includes('تبدیل');

  const hasMadeh44 =
    compact.includes('ماده44') ||
    (compact.includes('برنامهپنجم') && (compact.includes('بندو') || hasCourt || hasVeteran));
  if (hasMadeh44) {
    return hasCourt
      ? 'رای دیوان مبتنی بر بند (و) ماده ۴۴ قانون برنامه پنجم توسعه کشور'
      : 'بند (و) ماده ۴۴ قانون برنامه پنجم توسعه کشور';
  }

  if (compact.includes('1400') && (hasTabsera20 || compact.includes('بندد') || hasBudget || hasCourt || hasVeteran)) {
    return hasCourt
      ? 'رای دیوان مبتنی بر بند (د) تبصره ۲۰ قانون بودجه سال ۱۴۰۰ کل کشور'
      : 'بند (د) تبصره ۲۰ قانون بودجه سال ۱۴۰۰ کل کشور';
  }

  if (compact.includes('1401') && (hasTabsera20 || compact.includes('بندو') || hasBudget || hasCourt || hasVeteran)) {
    return hasCourt
      ? 'رای دیوان مبتنی بر بند (و) تبصره ۲۰ قانون بودجه سال ۱۴۰۱ کل کشور'
      : 'بند (و) تبصره ۲۰ قانون بودجه سال ۱۴۰۱ کل کشور';
  }

  return undefined;
}

const ELITE_CATEGORY_COMPACT_LOOKUP = new Map<string, EliteCategory>(
  ELITE_CATEGORIES.map(cat => [
    normalizeForSearch(cat, true)
      .replace(/[أإآ]/g, 'ا')
      .replace(/[()\[\]{}\-_–—/\\.,،؛:]/g, '')
      .replace(/\s+/g, ''),
    cat
  ])
);

/**
 * تشخیص مشمولین بخش نخبگان و استعدادهای درخشان و دسته‌بندی آن‌ها
 * از روی مقدار ستون «نوع جذب محرمانه» در فایل بارگذاری‌شده.
 */
export function resolveEliteInfoFromRecruitmentType(raw?: string | null): {
  isElite: boolean;
  category?: EliteCategory;
} {
  if (!raw) return { isElite: false };
  const trimmed = String(raw).trim();
  if (!trimmed) return { isElite: false };

  if ((ELITE_CATEGORIES as readonly string[]).includes(trimmed)) {
    return { isElite: true, category: trimmed as EliteCategory };
  }

  const compact = normalizeForSearch(trimmed, true)
    .replace(/[أإآ]/g, 'ا')
    .replace(/[()\[\]{}\-_–—/\\.,،؛:]/g, '')
    .replace(/\s+/g, '');
  if (
    !compact ||
    compact.includes('غیرنخبه') ||
    compact.includes('غیرنخبگ') ||
    compact.includes('غیرممتاز')
  ) {
    return { isElite: false };
  }

  const exactCat = ELITE_CATEGORY_COMPACT_LOOKUP.get(compact);
  if (exactCat) return { isElite: true, category: exactCat };

  const hasBonyad = compact.includes('بنیادملی') || compact.includes('بنیادنخب');
  const hasEliteWord =
    compact.includes('نخبگان') ||
    compact.includes('نخبگ') ||
    compact.includes('نخبه');
  const hasTalent =
    compact.includes('استعداددرخشان') ||
    compact.includes('استعدادهایدرخشان') ||
    compact.includes('رتبهبرتر') ||
    compact.includes('رتبههایبرتر');
  const hasOlympiad = compact.includes('المپیاد');
  const hasMassMomtaz =
    compact.includes('ممتازانبوه') ||
    (compact.includes('ممتاز') && compact.includes('انبوه'));
  const hasMomtaz = compact.includes('ممتاز');
  const hasTechResearch =
    hasEliteWord && (compact.includes('فناور') || compact.includes('پژوهش') || compact.includes('علمی'));

  if (!hasBonyad && !hasEliteWord && !hasTalent && !hasOlympiad && !hasMomtaz) {
    return { isElite: false };
  }

  if (hasOlympiad || hasTechResearch) {
    return { isElite: true, category: 'نخبگان فناور، پژوهشی و المپیادی' };
  }
  if (hasBonyad) {
    return { isElite: true, category: 'برگزیدگان بنیاد ملی نخبگان' };
  }
  if (hasTalent) {
    return { isElite: true, category: 'استعدادهای درخشان و رتبه‌های برتر دانشگاهی' };
  }
  if (hasMassMomtaz) {
    return { isElite: true, category: 'ممتاز انبوه' };
  }
  if (hasMomtaz) {
    return { isElite: true, category: 'ممتاز' };
  }

  return { isElite: true };
}

export function extractNumericSearchQuery(query: string | undefined | null): string | null {
  if (!query) return null;
  const cleaned = normalizePositionNumberDigits(query);
  if (!cleaned || !/^\d+$/.test(cleaned)) return null;
  return cleaned;
}

export function getDecisionAuthority(pos: Position): { authority: string; badgeClass: string } {
  const plans = pos.recruitmentPlans && pos.recruitmentPlans.length > 0 
    ? pos.recruitmentPlans 
    : pos.recruitmentPlan 
    ? [pos.recruitmentPlan] 
    : [];

  const ministryPlans = [
    'فراخوان آزمون استخدامی',
    'جذب نیروی قرارداد مدت معین',
    'جذب بند ج',
    'جذب از طریق بند ج',
    'جذب مشمولین بند (ج) ماده 87 برنامه ششم توسعه کشور-تنفیذ شده در برنامه هفتم پیشرفت کشور',
    'جذب نخبگان',
    'طرح نخبگان'
  ];

  for (const plan of plans) {
    if (ministryPlans.some(mp => plan.includes(mp) || mp.includes(plan))) {
      return { 
        authority: 'وزارت نفت', 
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold' 
      };
    }
  }

  const compName = pos.company === 'HQ' ? 'ستاد وزارت نفت' : (COMPANIES[pos.company]?.shortName || 'شرکت');
  return { 
    authority: compName, 
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' 
  };
}

/**
 * Normalizes a personnel code for cross-table matching (e.g., positions <-> standalone retirement deferral file).
 * Converts Persian/Arabic digits to English, trims whitespace, and strips leading zeros for purely numeric codes.
 */
export function normalizePersonnelCodeKey(code?: string | number | null): string {
  if (code === null || code === undefined) return '';
  const cleaned = toEnglishDigits(String(code))
    .replace(/\u200c|\u200f|\u200e/g, '')
    .trim();
  if (!cleaned) return '';
  const noTrailingDecimal = cleaned.replace(/\.0+$/, '');
  if (/^\d+$/.test(noTrailingDecimal)) {
    const stripped = noTrailingDecimal.replace(/^0+/, '');
    return stripped || '0';
  }
  return noTrailingDecimal.toLowerCase();
}

/**
 * Determines whether an occupied position is nearing retirement within `horizonYears` (default: 2 years).
 * Single source of truth across Dashboard, Analytical Report, Workforce Balance, and Excel import.
 *
 * Uses the occupant's exact Jalali `occupantRetirementDate` compared to today's Jalali date (`ty, tm, td`
 * through `ty + horizonYears, tm, td`). Falls back to `Boolean(pos.isNearRetirement)` only when no valid
 * retirement date is present.
 */
export function isPositionNearRetirement(
  pos: Pick<Position, 'occupancyStatus' | 'occupantRetirementDate' | 'isNearRetirement'>,
  horizonYears = 2,
  todayJalaliOverride?: { year: number; month: number; day: number }
): boolean {
  if (pos.occupancyStatus !== 'دارای شاغل') return false;

  const rawDate = pos.occupantRetirementDate ? pos.occupantRetirementDate.trim() : '';
  if (rawDate) {
    const parts = parsePersianDateParts(rawDate);
    const ry = Number(toEnglishDigits(parts.year || ''));
    const rm = Number(toEnglishDigits(parts.month || ''));
    const rd = Number(toEnglishDigits(parts.day || ''));
    if (Number.isFinite(ry) && ry >= 1300 && ry <= 1600) {
      const today = todayJalaliOverride || getTodayJalaliParts();
      const safeMonth = Number.isFinite(rm) && rm >= 1 && rm <= 12 ? rm : 12;
      const safeDay = Number.isFinite(rd) && rd >= 1 && rd <= 31 ? rd : 29;
      const todayKey = today.year * 10000 + today.month * 100 + today.day;
      const limitKey = (today.year + horizonYears) * 10000 + today.month * 100 + today.day;
      const retKey = ry * 10000 + safeMonth * 100 + safeDay;
      // Include already-past-due or within exact `horizonYears` from today
      return retKey <= limitKey && retKey >= todayKey - 10000 * 50;
    }
  }

  return Boolean(pos.isNearRetirement);
}

/**
 * Determines whether an occupied position has a retirement deferral, checking both the
 * position's own flag and (when available) the standalone uploaded deferral Excel personnel codes.
 */
export function hasEffectiveRetirementDeferral(
  pos: Pick<Position, 'occupancyStatus' | 'hasRetirementDeferral' | 'occupantPersonnelCode'>,
  deferredPersonnelCodes?: ReadonlySet<string>
): boolean {
  if (pos.occupancyStatus !== 'دارای شاغل') return false;
  if (pos.hasRetirementDeferral) return true;
  if (deferredPersonnelCodes && deferredPersonnelCodes.size > 0 && pos.occupantPersonnelCode) {
    const key = normalizePersonnelCodeKey(pos.occupantPersonnelCode);
    if (key && deferredPersonnelCodes.has(key)) return true;
  }
  return false;
}



