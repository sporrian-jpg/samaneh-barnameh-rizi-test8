import * as XLSX from 'xlsx';
import {
  COMPANIES,
  CompanyCode,
  MISSING_DATA_LABEL,
  WaitingForPositionEntry
} from '../types';
import {
  calculateExactAgeFromBirthDate,
  calculateNormalRetirementDate,
  normalizeExcelJalaliDate,
  normalizeIranProvince,
  normalizePositionGrade,
  parsePersianDateParts,
  toEnglishDigits
} from './formatters';

export interface ParsedWaitingFileResult {
  entries: WaitingForPositionEntry[];
  sheetName: string;
  detectedHeaders: string[];
  matchedColumns: string[];
}

const PLACEHOLDERS = new Set([
  '',
  '-',
  '--',
  '—',
  '–',
  'نامشخص',
  'فاقد اطلاعات',
  'فاقد اطلاعات لازم',
  'ثبت نشده',
  MISSING_DATA_LABEL
]);

function cleanText(val: unknown): string {
  if (val === undefined || val === null) return '';
  const str = String(val)
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
  if (PLACEHOLDERS.has(str)) return '';
  return str;
}

function compactHeader(val: string): string {
  return cleanText(val)
    .toLowerCase()
    .replace(/[آأإ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200c\s\-–—_./()\\:]+/g, '');
}

function readCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z' || cell.t === 'e' || cell.v === undefined || cell.v === null) return '';
  if (cell.t === 's') return cleanText(cell.v);
  if (typeof cell.w === 'string' && cell.w.trim()) {
    const w = cleanText(cell.w);
    if (w && !/^#+$/.test(w)) return w;
  }
  const v = cleanText(cell.v);
  return /^#+$/.test(v) ? '' : v;
}

function readCellDate(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z' || cell.t === 'e' || cell.v === undefined || cell.v === null) return '';
  if (cell.v instanceof Date && !Number.isNaN(cell.v.getTime())) {
    const y = cell.v.getFullYear();
    const m = cell.v.getMonth() + 1;
    const d = cell.v.getDate();
    if (y >= 1250 && y <= 1550) {
      return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    }
    return normalizeExcelJalaliDate(cell.v) || '';
  }
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    if (cell.v === 0) return '';
    if (Number.isInteger(cell.v) && cell.v >= 1300 && cell.v <= 1500) {
      return String(cell.v);
    }
    return normalizeExcelJalaliDate(cell.v) || '';
  }
  if (typeof cell.w === 'string' && cell.w.trim()) {
    const w = cleanText(cell.w);
    if (w && !/^#+$/.test(w)) return normalizeExcelJalaliDate(w) || w;
  }
  const text = cleanText(cell.v);
  if (!text || /^#+$/.test(text)) return '';
  return normalizeExcelJalaliDate(text) || text;
}

function parseNumericValue(raw: string): number | undefined {
  if (!raw) return undefined;
  const eng = toEnglishDigits(raw).replace(/[,،]/g, '').trim();
  const match = eng.match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : undefined;
}

export function inferCompanyCode(raw?: string): CompanyCode | undefined {
  if (!raw) return undefined;
  const text = cleanText(raw);
  if (!text) return undefined;
  const norm = text
    .replace(/[آأإ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const compact = norm.replace(/\s+/g, '').toLowerCase();

  if (compact === '0' || compact === '00' || compact === 'hq') return 'HQ';
  if (compact === '1' || compact === '01' || compact === 'nioc') return 'NIOC';
  if (compact === '2' || compact === '02' || compact === 'niordc') return 'NIORDC';
  if (compact === '3' || compact === '03' || compact === 'nigc') return 'NIGC';
  if (compact === '4' || compact === '04' || compact === 'npc') return 'NPC';
  if (compact === '5' || compact === '05' || compact === 'indep') return 'INDEP';

  const upper = norm.toUpperCase();
  if (upper.includes('INDEP') || norm.includes('مستقل')) return 'INDEP';
  if (
    upper.includes('NIORDC') ||
    norm.includes('پالایش') ||
    norm.includes('پخش') ||
    norm.includes('فراورده')
  ) {
    return 'NIORDC';
  }
  if (
    upper.includes('NIGC') ||
    norm.includes('ملی گاز') ||
    norm.includes('گاز ایران') ||
    compact.includes('گازایران')
  ) {
    return 'NIGC';
  }
  if (upper.includes('NPC') || norm.includes('پتروشیمی')) return 'NPC';
  if (upper.includes('NIOC') || norm.includes('ملی نفت')) return 'NIOC';
  if (upper.includes('HQ') || norm.includes('ستاد') || norm.includes('وزارت نفت')) return 'HQ';

  for (const code of Object.keys(COMPANIES) as CompanyCode[]) {
    if (COMPANIES[code].name && norm.includes(COMPANIES[code].name)) {
      return code;
    }
  }
  return undefined;
}

function normalizeEmploymentLabel(raw: string): string {
  const cleaned = cleanText(raw);
  if (!cleaned) return '';
  const c = compactHeader(cleaned);
  if (c.includes('مدتمعین')) return 'قرارداد مدت معین';
  if (c.includes('کارگر') && c.includes('رسمی')) return 'کارگر (رسمی)';
  if (c.includes('پیمانی')) return 'پیمانی';
  if (c === 'رسمی' || (c.includes('رسمی') && !c.includes('غیررسمی'))) return 'رسمی';
  return cleaned;
}

function normalizeGenderLabel(raw: string): string {
  const c = compactHeader(raw);
  if (!c) return '';
  if (
    c === 'م' ||
    c === 'مرد' ||
    c === 'اقا' ||
    c === 'مذکر' ||
    c === 'm' ||
    c === 'male' ||
    c.includes('ذکور')
  ) {
    return 'مرد';
  }
  if (
    c === 'ز' ||
    c === 'زن' ||
    c === 'خانم' ||
    c === 'مونث' ||
    c === 'f' ||
    c === 'female' ||
    c.includes('اناث')
  ) {
    return 'زن';
  }
  return cleanText(raw);
}

function computeYearsDiffFromJalali(
  dateStr: string,
  todayJalali: { year: number; month: number; day: number },
  mode: 'past' | 'future'
): number | undefined {
  if (!dateStr) return undefined;
  const parts = parsePersianDateParts(dateStr);
  const y = Number(toEnglishDigits(parts.year || ''));
  const m = Number(toEnglishDigits(parts.month || ''));
  const d = Number(toEnglishDigits(parts.day || ''));
  if (!Number.isFinite(y) || y < 1300 || y > 1550) return undefined;
  const safeM = Number.isFinite(m) && m >= 1 && m <= 12 ? m : 6;
  const safeD = Number.isFinite(d) && d >= 1 && d <= 31 ? d : 15;
  const targetVal = y + (safeM - 1) / 12 + (safeD - 1) / 365;
  const todayVal = todayJalali.year + (todayJalali.month - 1) / 12 + (todayJalali.day - 1) / 365;
  const diff = mode === 'past' ? todayVal - targetVal : targetVal - todayVal;
  if (!Number.isFinite(diff) || diff < -1 || diff > 80) return undefined;
  return Math.max(0, Math.round(diff * 10) / 10);
}

/**
 * Resolve an employee's normal retirement date for waiting-for-position entries.
 * Uses the uploaded retirementDate when present; otherwise calculates from birthDate,
 * gender, and hireDate (women: +55, men hired before Mehr 1393: +60, from Mehr 1393: +65).
 * When hireDate is missing for men, falls back to tenureYears only when it clearly sits
 * outside a ±0.5-year buffer around Mehr 1393.
 */
export function resolveWaitingRetirementDate(
  entry: Pick<
    WaitingForPositionEntry,
    'retirementDate' | 'birthDate' | 'hireDate' | 'gender' | 'tenureYears'
  >,
  todayJalali: { year: number; month: number; day: number }
): string {
  const fromFile = entry.retirementDate
    ? normalizeExcelJalaliDate(entry.retirementDate) || entry.retirementDate
    : '';
  if (fromFile) return fromFile;

  const genderLabel = normalizeGenderLabel(entry.gender || '');
  const genderForCalc: 'مرد' | 'زن' | null =
    genderLabel === 'مرد' || genderLabel === 'زن' ? genderLabel : null;
  if (!genderForCalc || !entry.birthDate) return '';

  const exact = calculateNormalRetirementDate(entry.birthDate, entry.hireDate, genderForCalc);
  if (exact.retirementDate) return exact.retirementDate;

  if (
    genderForCalc === 'مرد' &&
    !entry.hireDate &&
    entry.tenureYears !== undefined &&
    Number.isFinite(entry.tenureYears)
  ) {
    const todayVal = todayJalali.year + (todayJalali.month - 1) / 12 + (todayJalali.day - 1) / 365;
    const approxHireVal = todayVal - entry.tenureYears;
    if (approxHireVal <= 1393) {
      return calculateNormalRetirementDate(entry.birthDate, '1392/01/01', 'مرد').retirementDate;
    }
    if (approxHireVal >= 1394) {
      return calculateNormalRetirementDate(entry.birthDate, '1394/01/01', 'مرد').retirementDate;
    }
  }

  return '';
}

type FieldKey =
  | 'personnelCode'
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'companyName'
  | 'management'
  | 'department'
  | 'employmentType'
  | 'personalGrade'
  | 'degree'
  | 'fieldOfStudy'
  | 'gender'
  | 'birthDate'
  | 'age'
  | 'hireDate'
  | 'tenureYears'
  | 'retirementDate'
  | 'workCondition'
  | 'province'
  | 'serviceLocation'
  | 'waitingReason'
  | 'waitingStartDate'
  | 'serviceStatus'
  | 'previousJobFamily';

const FIELD_PATTERNS: { field: FieldKey; match: (h: string) => boolean }[] = [
  {
    field: 'personnelCode',
    match: h => {
      if (
        h === 'شمارهپرسنلی' ||
        h === 'کدپرسنلی' ||
        h === 'شپرسنلی' ||
        h === 'personnelcode' ||
        h === 'empno'
      ) {
        return true;
      }
      if (
        h.includes('تاریخ') ||
        h.includes('رئیس') ||
        h.includes('سرپرست') ||
        h.includes('مدیر') ||
        h.includes('جانشین') ||
        h.includes('سابق') ||
        h.includes('قدیم') ||
        h.includes('همسر') ||
        h.includes('فرزند')
      ) {
        return false;
      }
      return (
        h.includes('شمارهپرسنلی') ||
        h.includes('کدپرسنلی') ||
        h.includes('شپرسنلی') ||
        h === 'پرسنلی' ||
        h.includes('personnelcode') ||
        h.includes('empno')
      );
    }
  },
  {
    field: 'fullName',
    match: h =>
      h.includes('نامونامخانوادگی') ||
      h.includes('نامشاغل') ||
      h.includes('نامکامل') ||
      h.includes('مشخصات') ||
      h.includes('fullname')
  },
  {
    field: 'lastName',
    match: h =>
      h === 'نامخانوادگی' ||
      h === 'فامیل' ||
      h === 'فامیلی' ||
      h === 'شهرت' ||
      h === 'lastname' ||
      h === 'lname' ||
      (h.includes('نامخانوادگی') && !h.includes('نامونام'))
  },
  {
    field: 'firstName',
    match: h =>
      h === 'نام' ||
      h === 'نامکوچک' ||
      h === 'firstname' ||
      h === 'fname'
  },
  {
    field: 'companyName',
    match: h => {
      if (
        h === 'شرکتاصلی' ||
        h === 'نامشرکتاصلی' ||
        h === 'شرحشرکتاصلی' ||
        h === 'عنوانشرکتاصلی' ||
        h === 'شرکت' ||
        h === 'company'
      ) {
        return true;
      }
      if (
        h.includes('کد') ||
        h.includes('فرعی') ||
        h.includes('پیمانکار') ||
        h.includes('شماره') ||
        h.includes('تاریخ')
      ) {
        return false;
      }
      return (
        h.includes('شرکتاصلی') ||
        h.includes('نامشرکت') ||
        h.includes('حوزهاصلی') ||
        h === 'شرکتتابع' ||
        h === 'شرکتتابعه'
      );
    }
  },
  {
    field: 'management',
    match: h => h.includes('مدیریت') || h.includes('معاونت') || h.includes('ادارهکل')
  },
  {
    field: 'department',
    match: h => h.includes('واحدسازمانی') || h.includes('واحد') || h.includes('امور') || h.includes('اداره')
  },
  {
    field: 'employmentType',
    match: h => {
      if (
        h === 'رابطهاستخدامی' ||
        h === 'نوعرابطهاستخدامی' ||
        h === 'رابطهاستخدامیشاغل' ||
        h === 'نوعاستخدام' ||
        h === 'وضعیتاستخدام' ||
        h === 'وضعیتاستخدامی' ||
        h === 'employmenttype'
      ) {
        return true;
      }
      if (
        h.includes('کد') ||
        h.includes('تاریخ') ||
        h.includes('جذب') ||
        h.includes('موردنیاز')
      ) {
        return false;
      }
      return (
        h.includes('رابطهاستخدامی') ||
        h.includes('نوعاستخدام') ||
        h.includes('وضعیتاستخدام') ||
        h === 'استخدام' ||
        h.includes('employment')
      );
    }
  },
  {
    field: 'personalGrade',
    match: h =>
      h.includes('پایهشخصی') ||
      h.includes('رتبهشخصی') ||
      h.includes('personalgrade') ||
      (h.includes('پایه') && !h.includes('پایهسمت'))
  },
  {
    field: 'degree',
    match: h => {
      if (
        h === 'سطحتحصیلی' ||
        h === 'سطحتحصیلات' ||
        h === 'مدرکتحصیلی' ||
        h === 'مقطعتحصیلی' ||
        h === 'مدرک' ||
        h === 'مقطع' ||
        h === 'تحصیلات'
      ) {
        return true;
      }
      if (
        h.includes('کد') ||
        h.includes('تاریخ') ||
        h.includes('همسر') ||
        h.includes('فرزند') ||
        h.includes('تحتتکفل')
      ) {
        return false;
      }
      return (
        h.includes('سطحتحصیلی') ||
        h.includes('سطحتحصیلات') ||
        h.includes('مدرکتحصیلی') ||
        h.includes('مقطعتحصیلی') ||
        h.includes('degree')
      );
    }
  },
  {
    field: 'fieldOfStudy',
    match: h => h.includes('رشتهتحصیلی') || h === 'رشته' || h.includes('fieldofstudy')
  },
  {
    field: 'gender',
    match: h => {
      if (h === 'جنسیت' || h === 'جنس' || h === 'gender' || h === 'sex') {
        return true;
      }
      if (
        h.includes('کد') ||
        h.includes('همسر') ||
        h.includes('فرزند') ||
        h.includes('تحتتکفل') ||
        h.includes('موردنیاز') ||
        h.includes('جذب') ||
        h.includes('شرایط')
      ) {
        return false;
      }
      return h.includes('جنسیت') || h.includes('جنسشاغل') || h.includes('gender');
    }
  },
  {
    field: 'birthDate',
    match: h => {
      if (h === 'تاریختولد' || h === 'birthdate') return true;
      if (
        h.includes('همسر') ||
        h.includes('فرزند') ||
        h.includes('تحتتکفل') ||
        h.includes('پدر') ||
        h.includes('مادر') ||
        h.includes('کد')
      ) {
        return false;
      }
      return h.includes('تاریختولد') || h.includes('birthdate');
    }
  },
  {
    field: 'age',
    match: h => h === 'سن' || h.includes('سنشاغل') || h === 'age'
  },
  {
    field: 'hireDate',
    match: h =>
      h.includes('تاریخاستخدام') ||
      h.includes('تاریخورود') ||
      h.includes('شروعبهکار') ||
      h.includes('hiredate')
  },
  {
    field: 'tenureYears',
    match: h => {
      if (
        h === 'سابقهکلرندشدهبهسال' ||
        h.includes('سابقهکلرندشده') ||
        h.includes('سابقهکلبهسال')
      ) {
        return true;
      }
      if (
        h.includes('همسر') ||
        h.includes('فرزند') ||
        h.includes('تاریخ') ||
        h.includes('توضیح') ||
        h.includes('کد')
      ) {
        return false;
      }
      return (
        h.includes('سابقهخدمت') ||
        h.includes('سنواتخدمت') ||
        h.includes('سابقه') ||
        h.includes('سنوات') ||
        h.includes('tenure')
      );
    }
  },
  {
    field: 'retirementDate',
    match: h =>
      h.includes('تاریخباونشستگی') ||
      h.includes('تاریخاحتمالیبازنشستگی') ||
      h.includes('تاریخبازنشستگی') ||
      h.includes('retirementdate')
  },
  {
    field: 'workCondition',
    match: h => h.includes('شرایطکار') || h.includes('نوبتکاری') || h.includes('اقماری')
  },
  {
    field: 'province',
    match: h => h.includes('استان') || h.includes('province')
  },
  {
    field: 'serviceLocation',
    match: h =>
      h.includes('محلخدمت') ||
      h.includes('شهر') ||
      h.includes('منطقه') ||
      h.includes('location')
  },
  {
    field: 'waitingReason',
    match: h =>
      h.includes('علتانتظار') ||
      h.includes('دلیلانتظار') ||
      h.includes('علتبلاسمتی') ||
      h.includes('دلیلبلاسمتی') ||
      h.includes('علتعدمانتصاب') ||
      h.includes('علت') ||
      h.includes('توضیحات')
  },
  {
    field: 'waitingStartDate',
    match: h =>
      h.includes('تاریخانتظار') ||
      h.includes('تاریخبلاسمتی') ||
      h.includes('تاریخخالی') ||
      h.includes('تاریخآزادشدن')
  },
  {
    field: 'serviceStatus',
    match: h => h.includes('وضعیتخدمت') || h.includes('وضعیتشاغل')
  },
  {
    field: 'previousJobFamily',
    match: h => {
      if (
        h === 'خانوادهشغلیسمتقبل' ||
        h === 'خانوادهشغلیسمتقبلی' ||
        h === 'خانوادهشغلیقبلی' ||
        h === 'خانوادهشغلی'
      ) {
        return true;
      }
      if (h.includes('کد') || h.includes('شماره') || h.includes('تاریخ')) {
        return false;
      }
      return (
        h.includes('خانوادهشغلیسمتقبل') ||
        h.includes('خانوادهشغلیسمتقبلی') ||
        h.includes('خانوادهشغلیقبلی') ||
        h.includes('خانوادهشغلی') ||
        h.includes('previousjobfamily')
      );
    }
  }
];

function getHeaderMatchPriority(field: FieldKey, compactedHeader: string): number {
  if (field === 'personnelCode') {
    if (compactedHeader === 'شمارهپرسنلی') return 4;
    if (
      compactedHeader === 'کدپرسنلی' ||
      compactedHeader === 'شپرسنلی' ||
      compactedHeader === 'personnelcode'
    ) {
      return 3;
    }
    if (compactedHeader.includes('شمارهپرسنلی') || compactedHeader.includes('کدپرسنلی')) {
      return 2;
    }
    return 1;
  }
  if (field === 'firstName') {
    return compactedHeader === 'نام' ? 4 : 2;
  }
  if (field === 'lastName') {
    return compactedHeader === 'نامخانوادگی' ? 4 : 2;
  }
  if (field === 'companyName') {
    if (compactedHeader === 'شرکتاصلی') return 4;
    if (
      compactedHeader === 'نامشرکتاصلی' ||
      compactedHeader === 'شرحشرکتاصلی' ||
      compactedHeader === 'عنوانشرکتاصلی' ||
      compactedHeader.includes('شرکتاصلی')
    ) {
      return 3;
    }
    if (compactedHeader === 'شرکت' || compactedHeader === 'نامشرکت') return 2;
    return 1;
  }
  if (field === 'employmentType') {
    if (compactedHeader === 'رابطهاستخدامی') return 3;
    if (
      compactedHeader === 'شرحرابطهاستخدامی' ||
      compactedHeader === 'عنوانرابطهاستخدامی' ||
      compactedHeader === 'رابطهاستخدامیشاغل' ||
      compactedHeader === 'نوعرابطهاستخدامی'
    ) {
      return 2;
    }
    return 1;
  }
  if (field === 'birthDate') {
    if (compactedHeader === 'تاریختولد') return 4;
    if (compactedHeader === 'تاریختولدشاغل' || compactedHeader === 'تاریختولدفرد') return 3;
    return 1;
  }
  if (field === 'tenureYears') {
    if (compactedHeader === 'سابقهکلرندشدهبهسال') return 4;
    if (
      compactedHeader.includes('سابقهکلرندشده') ||
      compactedHeader.includes('سابقهکلبهسال')
    ) {
      return 3;
    }
    if (
      compactedHeader.includes('سابقهکل') ||
      compactedHeader.includes('سابقهخدمت') ||
      compactedHeader.includes('سنواتخدمت')
    ) {
      return 2;
    }
    return 1;
  }
  if (field === 'gender') {
    if (compactedHeader === 'جنسیت') return 3;
    if (
      compactedHeader === 'جنسیتشاغل' ||
      compactedHeader === 'جنسیتفعلی' ||
      compactedHeader === 'جنس' ||
      compactedHeader === 'gender' ||
      compactedHeader === 'sex'
    ) {
      return 2;
    }
    return 1;
  }
  if (field === 'degree') {
    if (compactedHeader === 'سطحتحصیلی') return 4;
    if (
      compactedHeader === 'سطحتحصیلات' ||
      compactedHeader.includes('سطحتحصیلی') ||
      compactedHeader.includes('سطحتحصیلات')
    ) {
      return 3;
    }
    if (
      compactedHeader === 'مقطعتحصیلی' ||
      compactedHeader === 'مدرکتحصیلی' ||
      compactedHeader === 'تحصیلات'
    ) {
      return 2;
    }
    return 1;
  }
  if (field === 'previousJobFamily') {
    if (compactedHeader === 'خانوادهشغلیسمتقبل') return 4;
    if (
      compactedHeader === 'خانوادهشغلیسمتقبلی' ||
      compactedHeader === 'خانوادهشغلیقبلی' ||
      compactedHeader.includes('خانوادهشغلیسمتقبل')
    ) {
      return 3;
    }
    if (compactedHeader === 'خانوادهشغلی' || compactedHeader.includes('عنوانخانوادهشغلی')) {
      return 2;
    }
    return 1;
  }
  return 1;
}

function matchHeaderToField(header: string): FieldKey | null {
  const c = compactHeader(header);
  if (!c) return null;
  for (const item of FIELD_PATTERNS) {
    if (item.match(c)) return item.field;
  }
  return null;
}

export async function parseWaitingForPositionFile(
  file: File,
  todayJalali: { year: number; month: number; day: number }
): Promise<ParsedWaitingFileResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  if (!workbook.SheetNames.length) {
    throw new Error('فایل اکسل فاقد شیت معتبر است.');
  }

  let bestSheetName = workbook.SheetNames[0];
  let bestHeaderRowIdx = 0;
  let bestFieldColMap = new Map<FieldKey, number>();
  let bestDetectedHeaders: string[] = [];
  let bestScore = -1;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const maxScanRow = Math.min(range.e.r, range.s.r + 15);

    for (let r = range.s.r; r <= maxScanRow; r += 1) {
      const colMap = new Map<FieldKey, number>();
      const priorityMap = new Map<FieldKey, number>();
      const headers: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const txt = readCellText(sheet[addr] as XLSX.CellObject | undefined);
        if (!txt) continue;
        headers.push(txt);
        const field = matchHeaderToField(txt);
        if (field) {
          const priority = getHeaderMatchPriority(field, compactHeader(txt));
          const prevPriority = priorityMap.get(field) ?? 0;
          if (!colMap.has(field) || priority > prevPriority) {
            colMap.set(field, c);
            priorityMap.set(field, priority);
          }
        }
      }
      const score = colMap.size;
      if (score > bestScore) {
        bestScore = score;
        bestSheetName = sheetName;
        bestHeaderRowIdx = r;
        bestFieldColMap = colMap;
        bestDetectedHeaders = headers;
      }
    }
  }

  if (bestFieldColMap.size === 0) {
    throw new Error(
      'ستون‌های استاندارد (مانند شماره پرسنلی، نام، رابطه استخدامی، پایه شخصی، مدرک تحصیلی یا تاریخ تولد) در فایل شناسایی نشد.'
    );
  }

  const sheet = workbook.Sheets[bestSheetName];
  const range = XLSX.utils.decode_range(sheet['!ref']!);
  const entries: WaitingForPositionEntry[] = [];

  const getCell = (r: number, field: FieldKey): XLSX.CellObject | undefined => {
    const col = bestFieldColMap.get(field);
    if (col === undefined) return undefined;
    return sheet[XLSX.utils.encode_cell({ r, c: col })] as XLSX.CellObject | undefined;
  };

  for (let r = bestHeaderRowIdx + 1; r <= range.e.r; r += 1) {
    const rawPersonnelCode = toEnglishDigits(readCellText(getCell(r, 'personnelCode')));
    const personnelCode = rawPersonnelCode.replace(/[,،\s]/g, '');
    const firstName = readCellText(getCell(r, 'firstName'));
    const lastName = readCellText(getCell(r, 'lastName'));
    const combinedName = [firstName, lastName].filter(Boolean).join(' ').trim();
    const fullName = combinedName || readCellText(getCell(r, 'fullName'));
    const companyName = readCellText(getCell(r, 'companyName'));
    const management = readCellText(getCell(r, 'management'));
    const department = readCellText(getCell(r, 'department'));
    const rawEmp = readCellText(getCell(r, 'employmentType'));
    const employmentType = normalizeEmploymentLabel(rawEmp);
    const rawPersonalGrade = readCellText(getCell(r, 'personalGrade'));
    const personalGrade = normalizePositionGrade(rawPersonalGrade) || '';
    const degree = readCellText(getCell(r, 'degree'));
    const fieldOfStudy = readCellText(getCell(r, 'fieldOfStudy'));
    const gender = normalizeGenderLabel(readCellText(getCell(r, 'gender')));
    const birthDate = readCellDate(getCell(r, 'birthDate'));
    const rawAge = parseNumericValue(readCellText(getCell(r, 'age')));
    const ageFromBirthDate = birthDate
      ? calculateExactAgeFromBirthDate(birthDate, todayJalali) ?? undefined
      : undefined;
    const computedAge =
      ageFromBirthDate !== undefined
        ? Math.floor(ageFromBirthDate)
        : rawAge !== undefined && rawAge >= 15 && rawAge <= 80
        ? Math.floor(rawAge)
        : undefined;
    const hireDate = readCellDate(getCell(r, 'hireDate'));
    const rawTenure = parseNumericValue(readCellText(getCell(r, 'tenureYears')));
    const tenureYears =
      rawTenure !== undefined && rawTenure >= 0 && rawTenure <= 60
        ? Math.round(rawTenure * 10) / 10
        : hireDate
        ? computeYearsDiffFromJalali(hireDate, todayJalali, 'past')
        : undefined;
    const retirementDateFromFile = readCellDate(getCell(r, 'retirementDate'));
    const retirementDate = resolveWaitingRetirementDate(
      {
        retirementDate: retirementDateFromFile || undefined,
        birthDate: birthDate || undefined,
        hireDate: hireDate || undefined,
        gender: gender || undefined,
        tenureYears
      },
      todayJalali
    );
    const yearsToRetirement = retirementDate
      ? computeYearsDiffFromJalali(retirementDate, todayJalali, 'future')
      : undefined;
    const workCondition = readCellText(getCell(r, 'workCondition'));
    const rawProvince = readCellText(getCell(r, 'province'));
    const province = rawProvince ? normalizeIranProvince(rawProvince) || rawProvince : '';
    const serviceLocation = readCellText(getCell(r, 'serviceLocation'));
    const waitingReason = readCellText(getCell(r, 'waitingReason'));
    const waitingStartDate = readCellDate(getCell(r, 'waitingStartDate'));
    const serviceStatus = readCellText(getCell(r, 'serviceStatus'));
    const previousJobFamily = readCellText(getCell(r, 'previousJobFamily'));

    // Skip completely blank rows
    if (
      !personnelCode &&
      !fullName &&
      !employmentType &&
      !degree &&
      !companyName &&
      !personalGrade &&
      computedAge === undefined
    ) {
      continue;
    }

    entries.push({
      id: `wait-${r}-${personnelCode || fullName || entries.length}`,
      personnelCode: personnelCode || undefined,
      fullName: fullName || undefined,
      company: inferCompanyCode(companyName),
      companyName: companyName || undefined,
      management: management || undefined,
      department: department || undefined,
      employmentType: employmentType || undefined,
      personalGrade: personalGrade || undefined,
      degree: degree || undefined,
      fieldOfStudy: fieldOfStudy || undefined,
      gender: gender || undefined,
      birthDate: birthDate || undefined,
      age: computedAge,
      hireDate: hireDate || undefined,
      tenureYears,
      retirementDate: retirementDate || undefined,
      yearsToRetirement,
      workCondition: workCondition || undefined,
      province: province || undefined,
      serviceLocation: serviceLocation || undefined,
      waitingReason: waitingReason || undefined,
      waitingStartDate: waitingStartDate || undefined,
      serviceStatus: serviceStatus || undefined,
      previousJobFamily: previousJobFamily || undefined
    });
  }

  if (entries.length === 0) {
    throw new Error('هیچ ردیف اطلاعات معتبری در فایل یافت نشد.');
  }

  return {
    entries,
    sheetName: bestSheetName,
    detectedHeaders: bestDetectedHeaders,
    matchedColumns: Array.from(bestFieldColMap.keys())
  };
}

export function downloadWaitingForPositionTemplate(): void {
  const headers = [
    'شماره پرسنلی',
    'نام و نام خانوادگی',
    'شرکت اصلی',
    'مدیریت / واحد',
    'رابطه استخدامی',
    'پایه شخصی',
    'مدرک تحصیلی',
    'رشته تحصیلی',
    'جنسیت',
    'تاریخ تولد',
    'سن',
    'تاریخ استخدام',
    'سابقه خدمت',
    'تاریخ بازنشستگی',
    'شرایط کار',
    'استان',
    'محل خدمت',
    'علت انتظار سمت',
    'تاریخ انتظار سمت'
  ];
  const sampleRow = [
    '123456',
    'نمونه (این ردیف را حذف کنید)',
    'شرکت ملی نفت ایران',
    'مدیریت منابع انسانی',
    'رسمی',
    '10',
    'کارشناسی ارشد',
    'مهندسی نفت',
    'مرد',
    '1365/04/15',
    '',
    '1390/07/01',
    '',
    '1420/07/01',
    'اقماری',
    'خوزستان',
    'اهواز',
    'بازآرایی ساختار',
    '1404/01/15'
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'افراد منتظر سمت');
  XLSX.writeFile(wb, 'قالب_افراد_منتظر_سمت.xlsx');
}
