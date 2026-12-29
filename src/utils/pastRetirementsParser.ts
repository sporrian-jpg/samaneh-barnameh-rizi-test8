import * as XLSX from 'xlsx';
import { PAST_RETIREMENT_YEARS, PastRetirementRecord } from '../data/mockData';
import { COMPANIES, CompanyCode, OIL_JOB_FAMILIES } from '../types';
import {
  formatPositionGrade,
  gregorianToJalali,
  normalizePositionGrade,
  toEnglishDigits
} from './formatters';
import { inferCompanyCode } from './waitingForPositionParser';

export interface PastRetirementsDiagnostics {
  totalDataRows: number;
  matchedRows: number;
  totalRetiredParsed: number;
  skippedEmptyDate: number;
  skippedUnparsedDate: number;
  skippedOutOfRange: number;
  skippedZeroCount: number;
  matchedDateHeader: string;
  matchedCountHeader: string;
  minYearSeen?: number;
  maxYearSeen?: number;
  sampleUnparsedDates: string[];
  availableHeaders: string[];
  dateColumnMode: 'matrix' | 'column';
  matchedGenderHeader?: string;
  matchedDegreeHeader?: string;
  matchedPersonalGradeHeader?: string;
}

export interface ParsedPastRetirementsResult {
  records: PastRetirementRecord[];
  sheetName: string;
  rowCount: number;
  totalRetired: number;
  yearsFound: number[];
  warnings: string[];
  matchedDateHeader?: string;
  diagnostics: PastRetirementsDiagnostics;
}

export interface ParsePastRetirementsOptions {
  overrideDateHeader?: string;
  overrideCountMode?: 'one_per_row' | string;
  overrideGenderHeader?: '__none__' | string;
  overrideDegreeHeader?: '__none__' | string;
  overridePersonalGradeHeader?: '__none__' | string;
}

const INVISIBLE_MARKS_RE = /[\u00A0\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF\u034F\u180E]/g;

function normalizeHeader(value: unknown): string {
  return toEnglishDigits(String(value ?? ''))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(INVISIBLE_MARKS_RE, '')
    .replace(/[\s_\-–—:/\\().,[\]]+/g, '')
    .toLowerCase()
    .trim();
}

function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(INVISIBLE_MARKS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = toEnglishDigits(cleanText(value))
    .replace(/[,٬\s]/g, '')
    .replace(/٪|%/g, '')
    .trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function isMissingPlaceholder(raw: string): boolean {
  const norm = normalizeHeader(raw);
  return (
    !norm ||
    norm === 'ندارد' ||
    norm === 'نامشخص' ||
    norm === 'فاقد' ||
    norm === 'فاقداطلاعات' ||
    norm === 'ثبتنشده' ||
    norm === 'بدونپایه' ||
    norm === 'فاقدپایه' ||
    norm === 'null' ||
    norm === 'none' ||
    norm === 'na' ||
    norm === 'unknown' ||
    /^[-–—_.]+$/.test(raw.trim())
  );
}

function normalizeGender(raw?: string): string {
  const t = cleanText(raw || '');
  if (!t || isMissingPlaceholder(t)) return '';
  const norm = normalizeHeader(t);
  if (norm === 'زن' || norm === 'خانم' || norm === 'مونث' || norm === 'بانو' || norm === 'female' || norm === 'f' || norm === '2') {
    return 'زن';
  }
  if (norm === 'مرد' || norm === 'آقا' || norm === 'مذکر' || norm === 'male' || norm === 'm' || norm === '1') {
    return 'مرد';
  }
  if (norm.includes('مونث') || norm.includes('خانم') || norm.includes('زن')) return 'زن';
  if (norm.includes('مذکر') || norm.includes('آقا') || norm.includes('مرد')) return 'مرد';
  return t;
}

function normalizeDegree(raw?: string): string {
  const t = cleanText(raw || '');
  if (!t || isMissingPlaceholder(t)) return '';
  const norm = normalizeHeader(t);
  if (norm.includes('زیردیپلم') || norm.includes('سیکل') || norm.includes('ابتدایی') || norm.includes('راهنمایی')) {
    return 'زیر دیپلم';
  }
  if (norm.includes('دکترای') || norm.includes('دکترا') || norm.includes('دکتری') || norm.includes('phd')) {
    return 'دکتری';
  }
  if (norm.includes('کارشناسیارشد') || norm.includes('فوقلیسانس') || norm.includes('ارشد') || norm.includes('master')) {
    return 'کارشناسی ارشد';
  }
  if (norm.includes('کارشناسی') || norm.includes('لیسانس') || norm.includes('bachelor')) {
    return 'کارشناسی';
  }
  if (norm.includes('کاردانی') || norm.includes('فوقدیپلم') || norm.includes('associate')) {
    return 'کاردانی';
  }
  if (norm.includes('دیپلم') || norm.includes('diploma')) {
    return 'دیپلم';
  }
  return t;
}

function normalizeGradeValue(raw?: string): string {
  const t = cleanText(raw || '');
  if (!t || isMissingPlaceholder(t)) return '';
  const cleanedNumeric = toEnglishDigits(t).replace(/\.0+$/, '').trim();
  const norm = normalizePositionGrade(cleanedNumeric);
  if (norm) return formatPositionGrade(norm);
  if (isMissingPlaceholder(cleanedNumeric)) return '';
  return t;
}

/**
 * Resolves company code more accurately for past retirement datasets
 * (ensures gas refineries like "پالایش گاز ..." map to NIGC rather than NIORDC).
 */
function inferRetirementCompanyCode(raw?: string): CompanyCode | undefined {
  if (!raw) return undefined;
  const norm = cleanText(raw)
    .replace(/[آأإ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/\u200c/g, ' ');
  if (norm.includes('گاز') && (norm.includes('پالایش') || norm.includes('ملی') || norm.includes('ایران'))) {
    return 'NIGC';
  }
  return inferCompanyCode(raw);
}

/**
 * Extracts a Jalali year from any date/year representation commonly found in HR Excel files.
 */
export function extractJalaliRetirementYear(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const gy = value.getFullYear();
    const gm = value.getMonth() + 1;
    const gd = value.getDate();
    if (gy >= 1900 && gy <= 2100) {
      return gregorianToJalali(gy, gm, gd).year;
    }
    return null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const rounded = Math.round(value);
    if (rounded >= 1350 && rounded <= 1450) return rounded;
    if (rounded >= 1950 && rounded <= 2060) {
      return gregorianToJalali(rounded, 6, 1).year;
    }
    if (rounded >= 13500101 && rounded <= 14501231) {
      return Math.floor(rounded / 10000);
    }
    if (rounded >= 19500101 && rounded <= 20601231) {
      const gy = Math.floor(rounded / 10000);
      const gm = Math.floor((rounded % 10000) / 100);
      const gd = rounded % 100;
      if (gm >= 1 && gm <= 12 && gd >= 1 && gd <= 31) {
        return gregorianToJalali(gy, gm, gd).year;
      }
    }
    if (rounded >= 500101 && rounded <= 991231) {
      const yy = Math.floor(rounded / 10000);
      const mm = Math.floor((rounded % 10000) / 100);
      const dd = rounded % 100;
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        return 1300 + yy;
      }
    }
    if (rounded >= 18264 && rounded <= 73050) {
      const parsed = XLSX.SSF.parse_date_code(rounded);
      if (
        parsed &&
        parsed.y >= 1950 &&
        parsed.y <= 2100 &&
        parsed.m >= 1 &&
        parsed.m <= 12 &&
        parsed.d >= 1 &&
        parsed.d <= 31
      ) {
        return gregorianToJalali(parsed.y, parsed.m, parsed.d).year;
      }
    }
    return null;
  }

  const raw = toEnglishDigits(cleanText(value));
  if (!raw || raw === '-' || raw === '—' || raw === 'ندارد' || raw === 'نامشخص' || raw === 'null') {
    return null;
  }

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return extractJalaliRetirementYear(Number(raw));
  }

  const dmyMatch = raw.match(
    /(?:^|\s)(\d{1,4})\s*[/\\\-.,]\s*(\d{1,2})\s*[/\\\-.,]\s*(\d{1,4})(?:\s|$|T)/
  );
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    const c = Number(dmyMatch[3]);

    if (dmyMatch[1].length === 4 && a >= 1350 && a <= 1450) return a;
    if (dmyMatch[1].length === 4 && a >= 1950 && a <= 2060 && b >= 1 && b <= 12 && c >= 1 && c <= 31) {
      return gregorianToJalali(a, b, c).year;
    }
    if (dmyMatch[3].length === 4 && c >= 1350 && c <= 1450) return c;
    if (dmyMatch[3].length === 4 && c >= 1950 && c <= 2060 && b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      return gregorianToJalali(c, b, a).year;
    }
    if (dmyMatch[1].length <= 2 && dmyMatch[3].length <= 2 && b >= 1 && b <= 12) {
      if (a >= 50 && a <= 99 && c >= 1 && c <= 31) return 1300 + a;
      if (c >= 50 && c <= 99 && a >= 1 && a <= 31) return 1300 + c;
      if (a >= 0 && a <= 20 && c >= 1 && c <= 31) return 1400 + a;
      if (c >= 0 && c <= 20 && a >= 1 && a <= 31) return 1400 + c;
    }
  }

  const compactJalali = raw.match(/(?:^|\D)(13[5-9]\d|14[0-4]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/);
  if (compactJalali) return Number(compactJalali[1]);
  const compactGreg = raw.match(/(?:^|\D)(19[5-9]\d|20[0-5]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/);
  if (compactGreg) {
    return gregorianToJalali(Number(compactGreg[1]), Number(compactGreg[2]), Number(compactGreg[3])).year;
  }

  const jalaliYear = raw.match(/(?:^|\D)(13[5-9]\d|14[0-4]\d)(?:\D|$)/);
  if (jalaliYear) return Number(jalaliYear[1]);

  const gregYear = raw.match(/(?:^|\D)(19[5-9]\d|20[0-5]\d)(?:\D|$)/);
  if (gregYear) return gregorianToJalali(Number(gregYear[1]), 6, 1).year;

  return null;
}

function extractYearFromCellPair(
  pair: { v: unknown; w: string },
  allowedYears: Set<number>
): number | null {
  const fromRaw = extractJalaliRetirementYear(pair.v);
  const fromFormatted = pair.w ? extractJalaliRetirementYear(pair.w) : null;

  if (fromFormatted !== null && allowedYears.has(fromFormatted)) return fromFormatted;
  if (fromRaw !== null && allowedYears.has(fromRaw)) return fromRaw;
  return fromFormatted !== null ? fromFormatted : fromRaw;
}

function resolveJobFamily(
  rawCode?: string,
  rawName?: string
): { code: string; name: string } {
  const codeDigits = toEnglishDigits(cleanText(rawCode || '')).replace(/\D/g, '');
  if (codeDigits) {
    const padded = codeDigits.length === 1 ? `0${codeDigits}` : codeDigits;
    const exact = OIL_JOB_FAMILIES.find(
      f => f.familyCode === codeDigits || f.familyCode === padded
    );
    if (exact) return { code: exact.familyCode, name: exact.familyName };
  }

  const nameClean = cleanText(rawName || rawCode || '');
  if (nameClean) {
    const embeddedCode = toEnglishDigits(nameClean).match(/^\s*(\d{1,2})\s*[-–—:]/);
    if (embeddedCode) {
      const c = embeddedCode[1].length === 1 ? `0${embeddedCode[1]}` : embeddedCode[1];
      const byCode = OIL_JOB_FAMILIES.find(f => f.familyCode === c);
      if (byCode) return { code: byCode.familyCode, name: byCode.familyName };
    }

    const norm = normalizeHeader(nameClean);
    const exactName = OIL_JOB_FAMILIES.find(f => normalizeHeader(f.familyName) === norm);
    if (exactName) return { code: exactName.familyCode, name: exactName.familyName };

    const partial = OIL_JOB_FAMILIES.find(f => {
      const fn = normalizeHeader(f.familyName);
      return fn.length >= 4 && (norm.includes(fn) || fn.includes(norm));
    });
    if (partial) return { code: partial.familyCode, name: partial.familyName };

    return { code: codeDigits || '99', name: nameClean };
  }

  return { code: codeDigits || '99', name: 'سایر / نامشخص' };
}

function findColumnIndex(
  headers: string[],
  candidates: string[],
  excludePattern?: RegExp
): number {
  const normHeaders = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const nc = normalizeHeader(cand);
    const exactIdx = normHeaders.findIndex(
      h => h === nc && (!excludePattern || !excludePattern.test(h))
    );
    if (exactIdx !== -1) return exactIdx;
  }
  for (const cand of candidates) {
    const nc = normalizeHeader(cand);
    if (nc.length < 3) continue;
    const partialIdx = normHeaders.findIndex(
      h => h.includes(nc) && (!excludePattern || !excludePattern.test(h))
    );
    if (partialIdx !== -1) return partialIdx;
  }
  return -1;
}

function isPureYearHeader(rawHeader: string): number | null {
  const norm = normalizeHeader(rawHeader);
  const m = norm.match(/^(?:سال|بازنشستگی)?(139\d|140\d|1410)$/);
  return m ? Number(m[1]) : null;
}

function readSheetCellPair(
  sheet: XLSX.WorkSheet,
  r: number,
  c: number
): { v: unknown; w: string } {
  const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  if (!cell) return { v: '', w: '' };
  return {
    v: cell.v ?? '',
    w: cell.w !== undefined && cell.w !== null ? String(cell.w) : ''
  };
}

function parseSheet(
  sheet: XLSX.WorkSheet,
  sheetName: string,
  scopedCompany?: CompanyCode,
  options?: ParsePastRetirementsOptions
): ParsedPastRetirementsResult | null {
  const ref = sheet['!ref'];
  if (!ref) return null;
  const range = XLSX.utils.decode_range(ref);
  const totalSheetRows = range.e.r - range.s.r + 1;
  if (totalSheetRows < 2) return null;

  let headerRowAbs = range.s.r;
  let bestScore = -1;
  const maxScanRow = Math.min(range.e.r, range.s.r + 14);
  for (let r = range.s.r; r <= maxScanRow; r += 1) {
    const rowTexts: string[] = [];
    let nonEmpty = 0;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const { v, w } = readSheetCellPair(sheet, r, c);
      const t = cleanText(w || v);
      if (t) {
        nonEmpty += 1;
        rowTexts.push(normalizeHeader(t));
      }
    }
    if (nonEmpty < 2) continue;
    const joined = rowTexts.join(' ');
    let score = nonEmpty;
    if (/تاریخبازنشست|سالبازنشست|retirementdate|retirementyear/.test(joined)) score += 30;
    else if (/بازنشست|خاتمهخدمت|خروج/.test(joined)) score += 15;
    if (/شرکت|company/.test(joined)) score += 6;
    if (/خانواده|رسته|jobfamily|family/.test(joined)) score += 8;
    if (/جنسیت/.test(joined)) score += 4;
    if (/مقطعتحصیلی|مدرکتحصیلی/.test(joined)) score += 4;
    if (/پایهشخصی/.test(joined)) score += 4;
    if (/تعداد|نفر|آمار|count/.test(joined)) score += 4;
    if (/139[4-9]|140[0-4]/.test(joined)) score += 8;
    if (score > bestScore) {
      bestScore = score;
      headerRowAbs = r;
    }
  }

  const headers: string[] = [];
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    const { v, w } = readSheetCellPair(sheet, headerRowAbs, c);
    headers.push(cleanText(w || v));
  }
  const availableHeaders = headers.filter(Boolean);

  const companyIdx = findColumnIndex(headers, [
    'شرکت اصلی',
    'نام شرکت اصلی',
    'شرکت',
    'نام شرکت',
    'company'
  ]);
  const managementIdx = findColumnIndex(headers, [
    'مدیریت / شرکت فرعی',
    'شرکت فرعی',
    'مدیریت',
    'امور / مدیریت',
    'واحد سازمانی',
    'واحد',
    'management',
    'department'
  ]);
  const familyCodeIdx = findColumnIndex(headers, [
    'کد خانواده شغلی',
    'کد خانواده',
    'کد رسته',
    'jobfamilycode'
  ]);
  const familyNameIdx = findColumnIndex(headers, [
    'خانواده شغلی سمت قبل',
    'خانواده شغلی',
    'نام خانواده شغلی',
    'رسته شغلی',
    'گروه شغلی',
    'رسته',
    'jobfamily',
    'family'
  ]);

  // New Pivot dimensions: Gender, Degree, Personal Grade
  let genderIdx = -1;
  if (options?.overrideGenderHeader === '__none__') {
    genderIdx = -1;
  } else if (options?.overrideGenderHeader) {
    genderIdx = headers.findIndex(h => h === options.overrideGenderHeader);
  } else {
    genderIdx = findColumnIndex(headers, [
      'جنسیت',
      'جنسیت کارمند',
      'جنسیت شاغل',
      'جنس',
      'gender',
      'sex'
    ]);
  }

  let degreeIdx = -1;
  if (options?.overrideDegreeHeader === '__none__') {
    degreeIdx = -1;
  } else if (options?.overrideDegreeHeader) {
    degreeIdx = headers.findIndex(h => h === options.overrideDegreeHeader);
  } else {
    // Prefer explicit "مقطع تحصیلی" / "مدرک تحصیلی" even if followed by "سمت قبل" or "رشته"
    degreeIdx = findColumnIndex(
      headers,
      [
        'مقطع تحصیلی',
        'سطح تحصیلی',
        'مدرک تحصیلی',
        'مقطع تحصیلی کارمند',
        'مدرک تحصیلی کارمند',
        'مقطع تحصیلی شاغل'
      ],
      /مبنا|جایگزین|الزامی|موردنیاز|احراز/
    );
    if (degreeIdx === -1) {
      degreeIdx = findColumnIndex(
        headers,
        ['تحصیلات', 'مقطع', 'مدرک', 'degree', 'education'],
        /سمت|مبنا|جایگزین|الزامی|رشته|گرایش|دانشگاه/
      );
    }
  }

  let personalGradeIdx = -1;
  if (options?.overridePersonalGradeHeader === '__none__') {
    personalGradeIdx = -1;
  } else if (options?.overridePersonalGradeHeader) {
    personalGradeIdx = headers.findIndex(h => h === options.overridePersonalGradeHeader);
  } else {
    // Prefer explicit "پایه شخصی" even if header says "پایه شخصی سمت قبل" or "پایه شخصی هنگام بازنشستگی"
    personalGradeIdx = findColumnIndex(
      headers,
      [
        'پایه شخصی',
        'رتبه شخصی',
        'پایه فردی',
        'پایه کارمند',
        'پایه شاغل',
        'personalgrade',
        'personal_grade'
      ],
      /حداقل|حداکثر|مبنا/
    );
    if (personalGradeIdx === -1) {
      personalGradeIdx = findColumnIndex(
        headers,
        ['پایه'],
        /سمت|سازمانی|پست|مبنا|حداقل|حداکثر|شغل/
      );
    }
  }

  let yearIdx = -1;
  if (options?.overrideDateHeader) {
    yearIdx = headers.findIndex(h => h === options.overrideDateHeader);
  }
  if (yearIdx === -1) {
    yearIdx = findColumnIndex(
      headers,
      [
        'تاریخ بازنشستگی',
        'تاریخ بازنشستگی کارمند',
        'تاریخ بازنشستگی واقعی',
        'تاریخ بازنشستگی عادی',
        'تاریخ بازنشستگی حکم',
        'تاریخ بازنشسته شدن',
        'تاریخ بازنشست',
        'سال بازنشستگی',
        'سال بازنشست',
        'retirementdate',
        'retirement_date',
        'retirementyear'
      ],
      /تولد|استخدام|ورود|شروع/
    );
  }
  if (yearIdx === -1) {
    yearIdx = findColumnIndex(
      headers,
      [
        'تاریخ خاتمه خدمت',
        'تاریخ خروج از خدمت',
        'تاریخ انفکاک',
        'تاریخ خروج',
        'سال خروج',
        'تاریخ',
        'سال'
      ],
      /تولد|استخدام|ورود|شروع|انتصاب|صدور|حکم|تایید|تصویب|ثبت|سنوات|سابقه|بیمه|مقطع|مدرک/
    );
  }

  const yearCols: Array<{ idx: number; year: number }> = [];
  headers.forEach((h, idx) => {
    const y = isPureYearHeader(h);
    if (y !== null && y >= 1390 && y <= 1410) {
      yearCols.push({ idx, year: y });
    }
  });
  const isWideFormat =
    !options?.overrideDateHeader &&
    yearCols.length >= 2 &&
    (yearIdx === -1 || !/تاریخ/.test(headers[yearIdx] || ''));

  if (!isWideFormat && yearIdx === -1) return null;

  const hasPersonColumns =
    totalSheetRows > 200 ||
    headers.some(h =>
      /نامونامخانوادگی|شمارهپرسنلی|کدپرسنلی|کدملی|نامخانوادگی|نام|پرسنلی|استخدامی|fullname|personnelcode|نامشغلی|شمارهسمت/.test(
        normalizeHeader(h)
      )
    );

  let countIdx = -1;
  if (options?.overrideCountMode === 'one_per_row') {
    countIdx = -1;
  } else if (options?.overrideCountMode) {
    countIdx = headers.findIndex(h => h === options.overrideCountMode);
  } else {
    countIdx = findColumnIndex(
      headers,
      hasPersonColumns
        ? ['تعداد بازنشستگان', 'تعداد نفرات']
        : ['تعداد بازنشستگان', 'تعداد نفرات', 'تعداد', 'آمار', 'نفر', 'count'],
      /سنوات|سابقه|فرزند|روز|ماه|ساعت|عائله|تحتتکفل|کد|شماره|موبایل|تلفن|حقوق|مبلغ|پایه|سن/
    );
  }

  const allowedYears = new Set<number>(PAST_RETIREMENT_YEARS as readonly number[]);
  const warnings: string[] = [];
  const agg = new Map<string, PastRetirementRecord>();
  const yearsSet = new Set<number>();

  let totalDataRows = 0;
  let matchedRows = 0;
  let skippedEmptyDate = 0;
  let skippedUnparsedDate = 0;
  let skippedOutOfRange = 0;
  let skippedZeroCount = 0;
  let minYearSeen: number | undefined;
  let maxYearSeen: number | undefined;
  const sampleUnparsedDates: string[] = [];

  const trackYearBounds = (y: number) => {
    if (minYearSeen === undefined || y < minYearSeen) minYearSeen = y;
    if (maxYearSeen === undefined || y > maxYearSeen) maxYearSeen = y;
  };

  const addRecord = (
    company: CompanyCode,
    management: string,
    famCode: string,
    famName: string,
    year: number,
    count: number,
    gender?: string,
    degree?: string,
    personalGrade?: string
  ) => {
    if (!Number.isFinite(count) || count <= 0) return;
    const cleanMgmt = management || 'واحدهای ستادی / سایر';
    const g = gender || '';
    const d = degree || '';
    const pg = personalGrade || '';
    const key = `${company}||${cleanMgmt}||${famCode}||${famName}||${year}||${g}||${d}||${pg}`;
    const existing = agg.get(key);
    if (existing) {
      existing.count += count;
    } else {
      agg.set(key, {
        company,
        management: cleanMgmt,
        jobFamilyCode: famCode,
        jobFamilyName: famName,
        retirementYear: year,
        count,
        ...(g ? { gender: g } : {}),
        ...(d ? { degree: d } : {}),
        ...(pg ? { personalGrade: pg } : {})
      });
    }
    yearsSet.add(year);
  };

  for (let r = headerRowAbs + 1; r <= range.e.r; r += 1) {
    let hasContent = false;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const { v, w } = readSheetCellPair(sheet, r, c);
      if (cleanText(w || v) !== '') {
        hasContent = true;
        break;
      }
    }
    if (!hasContent) continue;

    const firstCell = readSheetCellPair(sheet, r, range.s.c);
    const firstNorm = normalizeHeader(firstCell.w || firstCell.v);
    if (/^(جمعکل|جمع|مجموع|total|grandtotal)$/.test(firstNorm)) {
      continue;
    }

    totalDataRows += 1;

    const getTextAt = (relIdx: number): string => {
      if (relIdx < 0) return '';
      const pair = readSheetCellPair(sheet, r, range.s.c + relIdx);
      return cleanText(pair.w || pair.v);
    };

    const rawCompany = getTextAt(companyIdx);
    const inferredCompany = inferRetirementCompanyCode(rawCompany) || scopedCompany || 'HQ';
    const rawMgmt = getTextAt(managementIdx);
    const rawFamCode = getTextAt(familyCodeIdx);
    const rawFamName = getTextAt(familyNameIdx);
    const { code: famCode, name: famName } = resolveJobFamily(rawFamCode, rawFamName);
    const gender = normalizeGender(getTextAt(genderIdx));
    const degree = normalizeDegree(getTextAt(degreeIdx));
    const personalGrade = normalizeGradeValue(getTextAt(personalGradeIdx));

    if (isWideFormat) {
      let rowHadValue = false;
      for (const yc of yearCols) {
        const pair = readSheetCellPair(sheet, r, range.s.c + yc.idx);
        const val = parseNumber(pair.v !== '' ? pair.v : pair.w);
        if (val !== null && val > 0) {
          addRecord(
            inferredCompany,
            rawMgmt,
            famCode,
            famName,
            yc.year,
            Math.round(val),
            gender,
            degree,
            personalGrade
          );
          trackYearBounds(yc.year);
          rowHadValue = true;
        }
      }
      if (rowHadValue) matchedRows += 1;
    } else {
      const datePair = readSheetCellPair(sheet, r, range.s.c + yearIdx);
      const rawDisplay = cleanText(datePair.w || datePair.v);
      if (!rawDisplay && (datePair.v === '' || datePair.v === null || datePair.v === undefined)) {
        skippedEmptyDate += 1;
        continue;
      }

      const year = extractYearFromCellPair(datePair, allowedYears);

      if (year === null) {
        skippedUnparsedDate += 1;
        if (sampleUnparsedDates.length < 3 && rawDisplay) {
          sampleUnparsedDates.push(rawDisplay);
        }
        continue;
      }

      trackYearBounds(year);

      if (!allowedYears.has(year)) {
        skippedOutOfRange += 1;
        continue;
      }

      let count = 1;
      if (countIdx >= 0) {
        const countPair = readSheetCellPair(sheet, r, range.s.c + countIdx);
        const parsedCount = parseNumber(countPair.v !== '' ? countPair.v : countPair.w);
        if (parsedCount !== null) {
          count = Math.round(parsedCount);
        }
      }
      if (count <= 0) {
        skippedZeroCount += 1;
        continue;
      }

      addRecord(
        inferredCompany,
        rawMgmt,
        famCode,
        famName,
        year,
        count,
        gender,
        degree,
        personalGrade
      );
      matchedRows += 1;
    }
  }

  const records = Array.from(agg.values());
  const totalRetired = records.reduce((s, r) => s + r.count, 0);

  if (records.length === 0 && !options?.overrideDateHeader) {
    return null;
  }

  if (skippedOutOfRange > 0) {
    warnings.push(
      `${skippedOutOfRange.toLocaleString('fa-IR')} ردیف دارای سال خارج از بازه ۱۳۹۴ تا ۱۴۰۴ بودند (بازه سال‌های موجود در ستون: ${minYearSeen ?? '؟'} تا ${maxYearSeen ?? '؟'}).`
    );
  }
  if (skippedUnparsedDate > 0) {
    warnings.push(
      `${skippedUnparsedDate.toLocaleString('fa-IR')} ردیف دارای تاریخ غیرقابل‌تشخیص بودند${sampleUnparsedDates.length > 0 ? ` (نمونه: ${sampleUnparsedDates.join(' ، ')})` : ''}.`
    );
  }
  if (skippedEmptyDate > 0) {
    warnings.push(
      `${skippedEmptyDate.toLocaleString('fa-IR')} ردیف فاقد مقدار در ستون تاریخ بودند.`
    );
  }
  if (skippedZeroCount > 0) {
    warnings.push(
      `${skippedZeroCount.toLocaleString('fa-IR')} ردیف به‌دلیل مقدار صفر در ستون شمارش لحاظ نشدند.`
    );
  }

  return {
    records,
    sheetName,
    rowCount: matchedRows,
    totalRetired,
    yearsFound: Array.from(yearsSet).sort((a, b) => a - b),
    warnings,
    matchedDateHeader: !isWideFormat && yearIdx >= 0 ? headers[yearIdx] : undefined,
    diagnostics: {
      totalDataRows,
      matchedRows,
      totalRetiredParsed: totalRetired,
      skippedEmptyDate,
      skippedUnparsedDate,
      skippedOutOfRange,
      skippedZeroCount,
      matchedDateHeader: isWideFormat ? 'ستون‌های سال (ماتریسی)' : headers[yearIdx] || 'نامشخص',
      matchedCountHeader: countIdx >= 0 ? headers[countIdx] || 'تعداد' : 'هر ردیف = ۱ نفر',
      minYearSeen,
      maxYearSeen,
      sampleUnparsedDates,
      availableHeaders,
      dateColumnMode: isWideFormat ? 'matrix' : 'column',
      matchedGenderHeader: genderIdx >= 0 ? headers[genderIdx] : undefined,
      matchedDegreeHeader: degreeIdx >= 0 ? headers[degreeIdx] : undefined,
      matchedPersonalGradeHeader: personalGradeIdx >= 0 ? headers[personalGradeIdx] : undefined
    }
  };
}

export async function parsePastRetirementsFile(
  file: File,
  scopedCompany?: CompanyCode,
  options?: ParsePastRetirementsOptions
): Promise<ParsedPastRetirementsResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames.length) {
    throw new Error('فایل انتخاب‌شده هیچ برگه (Sheet) معتبری ندارد.');
  }

  const countMatchedPivotDims = (res: ParsedPastRetirementsResult) =>
    Number(Boolean(res.diagnostics.matchedGenderHeader)) +
    Number(Boolean(res.diagnostics.matchedDegreeHeader)) +
    Number(Boolean(res.diagnostics.matchedPersonalGradeHeader));

  let bestResult: ParsedPastRetirementsResult | null = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const parsed = parseSheet(sheet, sheetName, scopedCompany, options);
    if (!parsed) continue;
    if (!bestResult) {
      bestResult = parsed;
      continue;
    }
    const parsedDims = countMatchedPivotDims(parsed);
    const bestDims = countMatchedPivotDims(bestResult);
    if (
      parsed.totalRetired > bestResult.totalRetired ||
      (parsed.totalRetired === bestResult.totalRetired && parsedDims > bestDims)
    ) {
      bestResult = parsed;
    }
  }

  if (!bestResult) {
    throw new Error(
      'هیچ رکورد معتبری برای سال‌های ۱۳۹۴ تا ۱۴۰۴ یافت نشد. لطفاً وجود ستون «تاریخ بازنشستگی» یا «سال بازنشستگی» (یا ستون‌های سال ۱۳۹۴ تا ۱۴۰۴) را در فایل اکسل بررسی کنید.'
    );
  }

  return bestResult;
}

export function downloadPastRetirementsTemplate(): void {
  const sampleRows = [
    [
      'شرکت اصلی',
      'مدیریت / شرکت فرعی',
      'کد خانواده شغلی',
      'خانواده شغلی',
      'جنسیت',
      'مقطع تحصیلی',
      'پایه شخصی',
      'تاریخ بازنشستگی',
      'تعداد'
    ],
    [
      COMPANIES.NIOC.name,
      'مناطق نفتخیز جنوب',
      '10',
      OIL_JOB_FAMILIES[0]?.familyName || 'تولید و عملیات',
      'مرد',
      'کارشناسی',
      '16',
      '1403/05/15',
      1
    ],
    [
      COMPANIES.NIGC.name,
      'پالایش گاز پارس جنوبی',
      '14',
      OIL_JOB_FAMILIES[4]?.familyName || 'فناوری اطلاعات',
      'زن',
      'کارشناسی ارشد',
      '14',
      '1404/01/20',
      1
    ]
  ];

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws['!views'] = [{ RTL: true }];
  ws['!cols'] = [
    { wch: 28 },
    { wch: 26 },
    { wch: 16 },
    { wch: 26 },
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
    { wch: 16 },
    { wch: 10 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'بازنشستگان ۱۰ سال گذشته');

  const matrixHeader = [
    'شرکت اصلی',
    'مدیریت / شرکت فرعی',
    'خانواده شغلی',
    'جنسیت',
    'مقطع تحصیلی',
    'پایه شخصی',
    ...PAST_RETIREMENT_YEARS.map(y => String(y))
  ];
  const matrixSample = [
    matrixHeader,
    [
      COMPANIES.NIOC.name,
      'مناطق نفتخیز جنوب',
      OIL_JOB_FAMILIES[0]?.familyName || 'تولید و عملیات',
      'مرد',
      'کارشناسی',
      '16',
      ...PAST_RETIREMENT_YEARS.map(() => 0)
    ]
  ];
  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixSample);
  wsMatrix['!views'] = [{ RTL: true }];
  wsMatrix['!cols'] = [
    { wch: 28 },
    { wch: 26 },
    { wch: 26 },
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
    ...PAST_RETIREMENT_YEARS.map(() => ({ wch: 8 }))
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'قالب ماتریسی (اختیاری)');

  XLSX.writeFile(wb, 'قالب_بازنشستگان_۱۰_سال_گذشته.xlsx');
}
