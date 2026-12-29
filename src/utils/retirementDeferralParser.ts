import * as XLSX from 'xlsx';
import {
  COMPANIES,
  CompanyCode,
  MISSING_DATA_LABEL,
  OIL_JOB_FAMILIES,
  RetirementDeferralEntry
} from '../types';
import {
  normalizeExcelJalaliDate,
  normalizeForSearch,
  normalizePositionGrade,
  toEnglishDigits
} from './formatters';

export interface ParsedDeferralFileResult {
  entries: RetirementDeferralEntry[];
  sheetName: string;
  hasFamilyNameColumn: boolean;
  hasCompanyColumn: boolean;
  matchedDeferredHeader?: string;
  deferredFilledCount: number;
  matchedDegreeHeader?: string;
  degreeFilledCount: number;
  detectedHeaders: string[];
}

const JOB_FAMILY_NAME_BY_CODE = new Map<string, string>();
for (const fam of OIL_JOB_FAMILIES) {
  JOB_FAMILY_NAME_BY_CODE.set(fam.familyCode, fam.familyName);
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

function cleanRawCell(val: unknown): string {
  if (val === undefined || val === null) return '';
  const str = String(val)
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (PLACEHOLDERS.has(str)) return '';
  return str;
}

function readCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z' || cell.t === 'e' || cell.v === undefined || cell.v === null) return '';
  if (cell.t === 's') {
    return cleanRawCell(cell.v);
  }
  if (typeof cell.w === 'string' && cell.w.trim()) {
    const formatted = cleanRawCell(cell.w);
    if (formatted && !/^#+$/.test(formatted)) return formatted;
  }
  const text = cleanRawCell(cell.v);
  return /^#+$/.test(text) ? '' : text;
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
    const normalized = normalizeExcelJalaliDate(cell.v);
    if (normalized) return normalized;
  }
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    if (cell.v === 0) return '';
    if (Number.isInteger(cell.v) && cell.v >= 1300 && cell.v <= 1500) {
      return String(cell.v);
    }
    const normalized = normalizeExcelJalaliDate(cell.v);
    if (normalized) return normalized;
  }
  if (typeof cell.w === 'string' && cell.w.trim()) {
    const formatted = cleanRawCell(cell.w);
    if (formatted && !/^#+$/.test(formatted)) {
      const normalizedW = normalizeExcelJalaliDate(formatted);
      if (normalizedW) return normalizedW;
      return formatted;
    }
  }
  const text = cleanRawCell(cell.v);
  if (!text || /^#+$/.test(text)) return '';
  return normalizeExcelJalaliDate(text) || text;
}

function normHeader(raw: string): string {
  return normalizeForSearch(raw, false)
    .replace(/[:()\-_/.,\\|،؛⁄∕／–—−*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTrueSheetRange(sheet: XLSX.WorkSheet): XLSX.Range | null {
  let range: XLSX.Range | null = null;
  if (sheet['!ref']) {
    try {
      range = XLSX.utils.decode_range(sheet['!ref']);
    } catch {
      range = null;
    }
  }
  const keys = Object.keys(sheet);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!key || key[0] === '!') continue;
    try {
      const addr = XLSX.utils.decode_cell(key);
      if (!range) {
        range = { s: { r: addr.r, c: addr.c }, e: { r: addr.r, c: addr.c } };
      } else {
        if (addr.r < range.s.r) range.s.r = addr.r;
        if (addr.c < range.s.c) range.s.c = addr.c;
        if (addr.r > range.e.r) range.e.r = addr.r;
        if (addr.c > range.e.c) range.e.c = addr.c;
      }
    } catch {
      // ignore non-cell keys
    }
  }
  return range;
}

function getHeaderRow(sheet: XLSX.WorkSheet, rowIdx: number, maxCol: number): string[] {
  const rowStr = String(rowIdx + 1);
  const out: string[] = [];
  for (let c = 0; c <= maxCol; c += 1) {
    const cell = sheet[XLSX.utils.encode_col(c) + rowStr] as XLSX.CellObject | undefined;
    out.push(readCellText(cell));
  }
  // Propagate text from sub-group merged header cells (skip wide full-table title banners)
  const merges = sheet['!merges'];
  if (Array.isArray(merges)) {
    for (let i = 0; i < merges.length; i += 1) {
      const m = merges[i];
      if (rowIdx < m.s.r || rowIdx > m.e.r) continue;
      if (m.s.c > maxCol) continue;
      if (m.e.c - m.s.c >= 6) continue;
      const originCell = sheet[XLSX.utils.encode_col(m.s.c) + String(m.s.r + 1)] as XLSX.CellObject | undefined;
      const originText = readCellText(originCell);
      if (!originText) continue;
      const endC = Math.min(m.e.c, maxCol);
      for (let c = m.s.c; c <= endC; c += 1) {
        if (!out[c]) out[c] = originText;
      }
    }
  }
  return out;
}

function resolveCompanyCode(raw: string): CompanyCode | undefined {
  if (!raw) return undefined;
  const n = normalizeForSearch(raw, true);
  if (!n) return undefined;
  if (n.includes('ستاد') || n === 'hq' || n.includes('وزارتنفت')) return 'HQ';
  if (n.includes('ملی نفت') || n.includes('ملینفت') || n === 'nioc') return 'NIOC';
  if (n.includes('پالایشوپخش') || n.includes('پالایش') || n === 'niordc') return 'NIORDC';
  if (n.includes('ملیگاز') || n.includes('گاز') || n === 'nigc') return 'NIGC';
  if (n.includes('پتروشیمی') || n === 'npc') return 'NPC';
  if (n.includes('مستقل') || n.includes('تابعه') || n === 'indep') return 'INDEP';

  const codes: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
  for (const code of codes) {
    const info = COMPANIES[code];
    if (normalizeForSearch(info.name, true) === n || normalizeForSearch(info.shortName, true) === n) {
      return code;
    }
  }
  return undefined;
}

function normalizeServiceStatus(raw: string): string {
  const cleaned = cleanRawCell(raw);
  if (!cleaned) return '';
  const n = normalizeForSearch(cleaned, true);
  if (
    n.includes('خاتمه') ||
    n.includes('بازنشست') ||
    n.includes('انفصال') ||
    n.includes('استعفا') ||
    n.includes('فوت') ||
    n.includes('ترککار') ||
    n.includes('terminated') ||
    n.includes('retired')
  ) {
    return 'خاتمه خدمت';
  }
  if (n === 'شاغل' || n.includes('درحالخدمت') || n.includes('فعال') || n === 'active') {
    return 'شاغل';
  }
  return cleaned;
}

function cleanStatusFlagToken(raw: string): string {
  const cleaned = cleanRawCell(raw);
  if (!cleaned) return '';
  return normalizeForSearch(cleaned, true).replace(/[.,\-_:;()\[\]{}"'`\/\\]+/g, '');
}

function isTerminatedFlagValue(raw: string): boolean {
  const token = cleanStatusFlagToken(raw);
  if (!token) return false;
  if (token === 'خیر' || token === 'نه' || token === 'no' || token === 'false' || token === '0') {
    return false;
  }
  if (token === 'خ') return true;
  if (
    token.includes('خاتمه') ||
    token.includes('بازنشست') ||
    token.includes('انفصال') ||
    token.includes('استعفا') ||
    token.includes('فوت') ||
    token.includes('ترککار') ||
    token.includes('terminated') ||
    token.includes('retired')
  ) {
    return true;
  }
  return (
    token === 'بله' ||
    token === 'yes' ||
    token === 'true' ||
    token === '1' ||
    token === 'x' ||
    token === '×' ||
    token === '*' ||
    token === '✓' ||
    token === '✔' ||
    token === '☑'
  );
}

function isActiveFlagValue(raw: string): boolean {
  const token = cleanStatusFlagToken(raw);
  if (!token) return false;
  if (token === 'خیر' || token === 'نه' || token === 'no' || token === 'false' || token === '0') {
    return false;
  }
  if (token === 'ج') return true;
  if (
    token.includes('شاغل') ||
    token.includes('درحالخدمت') ||
    token.includes('فعال') ||
    token.includes('جاری') ||
    token.includes('active')
  ) {
    return true;
  }
  return (
    token === 'بله' ||
    token === 'yes' ||
    token === 'true' ||
    token === '1' ||
    token === 'x' ||
    token === '×' ||
    token === '*' ||
    token === '✓' ||
    token === '✔' ||
    token === '☑'
  );
}

function isActiveStatusFlagHeader(ns: string): boolean {
  if (!ns) return false;
  const cleaned = ns.replace(/[.,\-_:;()\[\]{}"'`*]+/g, ' ').replace(/\s+/g, ' ').trim();
  const compact = cleaned.replace(/\s+/g, '');
  if (
    cleaned === 'جاری' ||
    cleaned === 'وضعیت جاری' ||
    cleaned === 'شاغل جاری' ||
    cleaned === 'وضعیت شاغل جاری' ||
    cleaned === 'ستون جاری' ||
    cleaned === 'فرد جاری' ||
    cleaned === 'درحال خدمت جاری' ||
    compact === 'جاری'
  ) {
    return true;
  }
  if (!cleaned.includes('جاری')) return false;
  if (
    cleaned.includes('تاریخ') ||
    cleaned.includes('تعداد') ||
    cleaned.includes('جمع') ||
    cleaned.includes('درصد') ||
    cleaned.includes('کد') ||
    cleaned.includes('شماره') ||
    cleaned.includes('علت') ||
    cleaned.includes('دلیل') ||
    cleaned.includes('شرح') ||
    cleaned.includes('توضیح') ||
    cleaned.includes('مدت') ||
    cleaned.includes('مبلغ') ||
    cleaned.includes('نحوه') ||
    cleaned.includes('نوع') ||
    cleaned.includes('میزان') ||
    cleaned.includes('سال') ||
    cleaned.includes('ماه') ||
    cleaned.includes('روز') ||
    cleaned.includes('دوره') ||
    cleaned.includes('حساب') ||
    cleaned.includes('هزینه') ||
    cleaned.includes('بودجه') ||
    cleaned.includes('اعتبار') ||
    cleaned.includes('حقوق') ||
    cleaned.includes('پاداش') ||
    cleaned.includes('بدهی') ||
    cleaned.includes('مانده') ||
    cleaned.includes('بازنشستگ')
  ) {
    return false;
  }
  return true;
}

function isTerminatedStatusFlagHeader(ns: string): boolean {
  if (!ns) return false;
  const cleaned = ns.replace(/[.,\-_:;()\[\]{}"'`*]+/g, ' ').replace(/\s+/g, ' ').trim();
  const compact = cleaned.replace(/\s+/g, '');
  if (
    cleaned === 'خاتمه' ||
    cleaned === 'خاتمه خدمت' ||
    cleaned === 'وضعیت خاتمه' ||
    cleaned === 'وضعیت خاتمه خدمت' ||
    cleaned === 'شاغل خاتمه' ||
    cleaned === 'ستون خاتمه' ||
    cleaned === 'خاتمه یافته' ||
    compact === 'خاتمه' ||
    compact === 'خاتمهخدمت' ||
    compact === 'خاتمهیافته'
  ) {
    return true;
  }
  if (!cleaned.includes('خاتمه')) return false;
  if (
    cleaned.includes('تاریخ') ||
    cleaned.includes('تعداد') ||
    cleaned.includes('جمع') ||
    cleaned.includes('درصد') ||
    cleaned.includes('کد') ||
    cleaned.includes('شماره') ||
    cleaned.includes('علت') ||
    cleaned.includes('دلیل') ||
    cleaned.includes('شرح') ||
    cleaned.includes('توضیح') ||
    cleaned.includes('مدت') ||
    cleaned.includes('مبلغ') ||
    cleaned.includes('نحوه') ||
    cleaned.includes('نوع') ||
    cleaned.includes('میزان') ||
    cleaned.includes('سال') ||
    cleaned.includes('ماه') ||
    cleaned.includes('روز') ||
    cleaned.includes('ساعت') ||
    cleaned.includes('زمان') ||
    cleaned.includes('موعد') ||
    cleaned.includes('مهلت') ||
    cleaned.includes('پروژه') ||
    cleaned.includes('قرارداد') ||
    cleaned.includes('طرح') ||
    cleaned.includes('مناقصه') ||
    cleaned.includes('دوره') ||
    cleaned.includes('آموزش') ||
    cleaned.includes('ماموریت') ||
    cleaned.includes('مأموریت')
  ) {
    return false;
  }
  return true;
}

function isFamilyNameHeader(ns: string): boolean {
  if (!ns) return false;
  if (
    ns === 'خانواده شغلی' ||
    ns === 'نام خانواده شغلی' ||
    ns === 'عنوان خانواده شغلی' ||
    ns === 'شرح خانواده شغلی' ||
    ns === 'خانواده شغل' ||
    ns === 'نام خانواده شغل' ||
    ns === 'عنوان خانواده شغل' ||
    ns === 'خانواده' ||
    ns === 'نام خانواده' ||
    ns === 'عنوان خانواده' ||
    ns === 'job family' ||
    ns === 'job family name'
  ) {
    return true;
  }
  if (
    ns.includes('کد') ||
    ns.includes('زیرخانواده') ||
    ns.includes('زیر خانواده') ||
    ns.includes('تعداد') ||
    ns.includes('درصد') ||
    ns.includes('جمع')
  ) {
    return false;
  }
  return ns.includes('خانواده شغلی') || ns.includes('خانواده شغل') || ns.includes('job family');
}

function isPersonnelCodeHeader(ns: string): boolean {
  if (!ns) return false;
  const cleaned = ns.replace(/[.,\-_:;()\[\]{}"'`*]+/g, ' ').replace(/\s+/g, ' ').trim();
  const compact = cleaned.replace(/\s+/g, '');
  if (
    cleaned === 'شماره کارمندی' ||
    cleaned === 'کد کارمندی' ||
    cleaned === 'شماره کارمند' ||
    cleaned === 'کد کارمند' ||
    cleaned === 'شماره پرسنلی' ||
    cleaned === 'کد پرسنلی' ||
    cleaned === 'شماره پرسنل' ||
    cleaned === 'کد پرسنل' ||
    cleaned === 'شماره استخدامی' ||
    cleaned === 'شماره مستخدم' ||
    cleaned === 'کد استخدامی' ||
    cleaned === 'کد مستخدم' ||
    cleaned === 'personnel code' ||
    cleaned === 'personnel number' ||
    cleaned === 'personnel id' ||
    cleaned === 'employee code' ||
    cleaned === 'employee number' ||
    cleaned === 'employee id' ||
    cleaned === 'emp id' ||
    cleaned === 'emp code' ||
    compact === 'شمارهکارمندی' ||
    compact === 'کدکارمندی' ||
    compact === 'شمارهپرسنلی' ||
    compact === 'کدپرسنلی' ||
    compact === 'شمارهاستخدامی' ||
    compact === 'شمارهمستخدم'
  ) {
    return true;
  }
  if (
    cleaned.includes('کد ملی') ||
    cleaned.includes('شماره ملی') ||
    cleaned.includes('سمت') ||
    cleaned.includes('پست') ||
    cleaned.includes('سازمان') ||
    cleaned.includes('مدیریت') ||
    cleaned.includes('خانواده') ||
    cleaned.includes('پایه') ||
    cleaned.includes('ردیف') ||
    cleaned.includes('تاریخ') ||
    cleaned.includes('تلفن') ||
    cleaned.includes('همراه') ||
    cleaned.includes('موبایل') ||
    cleaned.includes('مجوز') ||
    cleaned.includes('نامه') ||
    cleaned.includes('تعداد') ||
    cleaned.includes('جمع') ||
    cleaned.includes('درصد') ||
    cleaned.includes('نام')
  ) {
    return false;
  }
  return (
    cleaned.includes('شماره کارمند') ||
    cleaned.includes('کد کارمند') ||
    cleaned.includes('شماره پرسنل') ||
    cleaned.includes('کد پرسنل') ||
    cleaned.includes('شماره مستخدم') ||
    cleaned.includes('شماره استخدام') ||
    cleaned.includes('کد استخدام') ||
    cleaned.includes('personnel code') ||
    cleaned.includes('personnel number') ||
    cleaned.includes('employee id') ||
    cleaned.includes('employee code')
  );
}

interface DeferralCols {
  personnelCodeCols: number[];
  familyNameCols: number[];
  familyCodeCols: number[];
  gradeCols: number[];
  personalGradeCols: number[];
  serviceStatusCols: number[];
  activeStatusCols: number[];
  terminatedStatusCols: number[];
  degreeCols: number[];
  durationCols: number[];
  normalDateCols: number[];
  deferredDateCols: number[];
  countCols: number[];
  companyCols: number[];
  managementCols: number[];
  score: number;
}

function detectDeferralColumns(headers: string[]): DeferralCols {
  const personnelCodeCols: number[] = [];
  const familyNameCols: number[] = [];
  const familyCodeCols: number[] = [];
  const gradeCols: number[] = [];
  const personalGradeCols: number[] = [];
  const serviceStatusCols: number[] = [];
  const activeStatusCols: number[] = [];
  const terminatedStatusCols: number[] = [];
  const exactEmployeeDegreeCols: number[] = [];
  const occupantDegreeCols: number[] = [];
  const genericDegreeCols: number[] = [];
  const durationCols: number[] = [];
  const exactNormalDateCols: number[] = [];
  const normalDateCols: number[] = [];
  const exactDeferredDateCols: number[] = [];
  const strongDeferredDateCols: number[] = [];
  const fallbackDeferredDateCols: number[] = [];
  const genericRetDateCols: number[] = [];
  const countCols: number[] = [];
  const companyCols: number[] = [];
  const managementCols: number[] = [];

  for (let c = 0; c < headers.length; c += 1) {
    const raw = headers[c];
    if (!raw) continue;
    const ns = normHeader(raw);
    if (!ns) continue;

    if (isPersonnelCodeHeader(ns)) {
      personnelCodeCols.push(c);
    }

    if (isFamilyNameHeader(ns)) {
      familyNameCols.push(c);
    } else if (
      ns.includes('کد خانواده') ||
      ns === 'کدخانواده' ||
      ns === 'family code' ||
      ns === 'job family code'
    ) {
      familyCodeCols.push(c);
    }

    if (ns.includes('پایه شخصی') || ns === 'personal grade') {
      personalGradeCols.push(c);
    } else if (
      ns === 'پایه سمت' ||
      ns === 'پایه سمت سازمانی' ||
      ns === 'پایه شغلی' ||
      ns === 'پایه سازمانی' ||
      ns === 'پایه' ||
      (ns.includes('پایه') && !ns.includes('شخصی'))
    ) {
      gradeCols.push(c);
    }

    const isActiveFlagHeader = isActiveStatusFlagHeader(ns);
    const isTerminatedFlagHeader = isTerminatedStatusFlagHeader(ns);
    if (isActiveFlagHeader) {
      activeStatusCols.push(c);
    }
    if (isTerminatedFlagHeader) {
      terminatedStatusCols.push(c);
    }
    if (
      !isActiveFlagHeader &&
      !isTerminatedFlagHeader &&
      (ns.includes('وضعیت شاغل') ||
        ns.includes('خاتمه خدمت') ||
        ns.includes('وضعیت خدمت') ||
        ns.includes('وضعیت اشتغال') ||
        ns.includes('وضعیت فعالیت') ||
        ns === 'وضعیت کارمند' ||
        ns === 'وضعیت فرد' ||
        ns === 'service status' ||
        ns === 'occupant status')
    ) {
      serviceStatusCols.push(c);
    }

    const ncDeg = ns.replace(/\s+/g, '');
    const isExactEmployeeDegree =
      ncDeg === 'مقطعتحصیلیکارمند' ||
      ncDeg === 'مقطعتحصیلاتکارمند' ||
      ncDeg === 'سطحتحصیلیکارمند' ||
      ncDeg === 'سطحتحصیلاتکارمند' ||
      ncDeg === 'مدرکتحصیلیکارمند' ||
      ncDeg === 'مدرکتحصیلاتکارمند' ||
      ncDeg === 'مقطعکارمند' ||
      ncDeg === 'مدرککارمند' ||
      ncDeg === 'تحصیلاتکارمند' ||
      ((ncDeg.includes('مقطعتحصیل') ||
        ncDeg.includes('مقطعتحصل') ||
        ncDeg.includes('مقطهتحصیل') ||
        ncDeg.includes('سطحتحصیل') ||
        ncDeg.includes('مدرکتحصیل') ||
        ncDeg.includes('تحصیلات')) &&
        ncDeg.includes('کارمند') &&
        !ns.includes('کد') &&
        !ns.includes('شماره') &&
        !ns.includes('تعداد') &&
        !ns.includes('جمع') &&
        !ns.includes('درصد') &&
        !ns.includes('تاریخ') &&
        !ns.includes('دانشگاه'));

    if (isExactEmployeeDegree) {
      exactEmployeeDegreeCols.push(c);
    } else {
      const isDegreeExcluded =
        ns.includes('کد') ||
        ns.includes('شماره') ||
        ns.includes('تعداد') ||
        ns.includes('جمع') ||
        ns.includes('درصد') ||
        ns.includes('تاریخ') ||
        ns.includes('دانشگاه') ||
        ns.includes('رشته') ||
        ns.includes('گرایش') ||
        ns.includes('مبنا') ||
        ns.includes('جایگزین') ||
        ns.includes('مورد نیاز') ||
        ns.includes('موردنیاز') ||
        ns.includes('احراز') ||
        ns.includes('پیشنهاد') ||
        ns.includes('سمت') ||
        ns.includes('پست') ||
        ns.includes('همسر') ||
        ns.includes('فرزند') ||
        ns.includes('پدر') ||
        ns.includes('مادر');
      if (
        !isDegreeExcluded &&
        (ns.includes('سطح تحصیل') ||
          ns.includes('مقطع تحصیل') ||
          ns.includes('مدرک تحصیل') ||
          ns.includes('تحصیلات') ||
          ns.includes('مقطع شاغل') ||
          ns.includes('مدرک شاغل') ||
          ns.includes('آخرین مقطع') ||
          ns.includes('اخرین مقطع') ||
          ns.includes('آخرین مدرک') ||
          ns.includes('اخرین مدرک') ||
          ns === 'مقطع' ||
          ns === 'مدرک' ||
          ns === 'education' ||
          ns === 'degree' ||
          ns === 'education level' ||
          ns === 'degree level' ||
          ns === 'occupant degree')
      ) {
        if (
          ns.includes('شاغل') ||
          ns.includes('کارمند') ||
          ns.includes('پرسنل') ||
          ns.includes('آخرین') ||
          ns.includes('اخرین') ||
          ns.includes('فرد') ||
          ns.includes('occupant')
        ) {
          occupantDegreeCols.push(c);
        } else {
          genericDegreeCols.push(c);
        }
      }
    }

    if (
      (ns.includes('مدت') && (ns.includes('تعویق') || ns.includes('مجوز') || ns.includes('بازنشستگ'))) ||
      ns === 'مدت' ||
      ns === 'مدت زمان' ||
      ns.includes('duration')
    ) {
      durationCols.push(c);
    }

    const nc = ns.replace(/\s+/g, '');
    const isRet =
      nc.includes('بازنشستگ') ||
      nc.includes('بازنشتگ') ||
      ns.includes('retirement');
    const hasBaEhtesab =
      nc.includes('بااحتساب') ||
      nc.includes('بااحستاب') ||
      nc.includes('بااحتصاب') ||
      nc.includes('احتسابمجوز');
    const isPreDeferralPhrase =
      nc.includes('بدونتعویق') ||
      nc.includes('قبلازتعویق') ||
      nc.includes('پیشازتعویق') ||
      nc.includes('قبلتعویق');
    const isNormalKw =
      ns.includes('عادی') ||
      ns.includes('normal') ||
      isPreDeferralPhrase;
    const isDeferredKw =
      hasBaEhtesab ||
      (!isPreDeferralPhrase && ns.includes('تعویق')) ||
      ns.includes('تجدید') ||
      ns.includes('جدید') ||
      ns.includes('تمدید') ||
      ns.includes('پایان تعویق') ||
      ns.includes('deferred');
    const isExactNormalHeader =
      ns === 'تاریخ بازنشستگی عادی' ||
      ns === 'تاریخ بازنشستگی عادی شاغل' ||
      ns === 'موعد بازنشستگی عادی' ||
      ns === 'موعد بازنشستگی عادی شاغل' ||
      ns === 'normal retirement date';
    const isStrictCountOrCode =
      ns.includes('مدت') ||
      ns.includes('دفعات') ||
      ns.includes('تعداد') ||
      ns.includes('شماره') ||
      ns.includes('کد') ||
      ns.includes('درصد') ||
      ns.includes('جمع');
    const isNonDateDeferral =
      isStrictCountOrCode ||
      ns.includes('علت') ||
      ns.includes('دلیل') ||
      ns.includes('شرح') ||
      ns.includes('توضیح') ||
      ns.includes('مرجع') ||
      ns.includes('موافقت') ||
      ns.includes('وضعیت') ||
      ns.includes('شروع') ||
      ns.includes('صدور') ||
      ns.includes('درخواست');
    const hasDateWord =
      ns.includes('موعد') ||
      ns.includes('تاریخ') ||
      ns.includes('پایان') ||
      nc.includes('تاتاریخ');

    if (
      (isRet && hasBaEhtesab && (hasDateWord ? !isStrictCountOrCode : !isNonDateDeferral)) ||
      (hasBaEhtesab && hasDateWord && (ns.includes('تعویق') || ns.includes('مجوز')) && !isStrictCountOrCode)
    ) {
      exactDeferredDateCols.push(c);
    } else if (isExactNormalHeader) {
      exactNormalDateCols.push(c);
    } else if (isRet && isNormalKw && !hasBaEhtesab && !isNonDateDeferral) {
      normalDateCols.push(c);
    } else if (isRet && isDeferredKw && hasDateWord && !isNonDateDeferral) {
      strongDeferredDateCols.push(c);
    } else if (
      hasDateWord &&
      nc.includes('تعویق') &&
      !isPreDeferralPhrase &&
      !isNonDateDeferral
    ) {
      strongDeferredDateCols.push(c);
    } else if (isRet && isDeferredKw && !isNonDateDeferral) {
      fallbackDeferredDateCols.push(c);
    } else if (isRet && (ns.includes('موعد') || ns.includes('تاریخ')) && !isNonDateDeferral) {
      genericRetDateCols.push(c);
    } else if (
      (ns.includes('تا تاریخ') || ns.includes('تاریخ پایان') || ns.includes('پایان مجوز')) &&
      !isNonDateDeferral
    ) {
      fallbackDeferredDateCols.push(c);
    }

    if (
      ns.includes('دفعات') ||
      ns.includes('مرتبه') ||
      ns.includes('نوبت تعویق') ||
      (ns.includes('تعداد') && ns.includes('تعویق'))
    ) {
      countCols.push(c);
    }

    if (
      (ns === 'شرکت' || ns === 'نام شرکت' || ns === 'شرکت اصلی' || ns === 'نام شرکت اصلی' || ns === 'company') &&
      !ns.includes('فرعی')
    ) {
      companyCols.push(c);
    }
    if (
      ns === 'مدیریت شرکت فرعی' ||
      ns === 'شرکت فرعی' ||
      ns === 'نام شرکت فرعی' ||
      ns === 'مدیریت' ||
      ns === 'نام مدیریت' ||
      ns === 'سازمان' ||
      ns === 'نام سازمان'
    ) {
      managementCols.push(c);
    }
  }

  const deferredDateCols = Array.from(
    new Set([...exactDeferredDateCols, ...strongDeferredDateCols, ...fallbackDeferredDateCols])
  );
  const finalNormalDates =
    exactNormalDateCols.length > 0 || normalDateCols.length > 0
      ? Array.from(new Set([...exactNormalDateCols, ...normalDateCols]))
      : genericRetDateCols;
  const degreeCols = Array.from(
    new Set([...exactEmployeeDegreeCols, ...occupantDegreeCols, ...genericDegreeCols])
  );
  let score = 0;
  if (familyNameCols.length > 0) score += 5;
  if (familyCodeCols.length > 0) score += 1;
  if (gradeCols.length > 0) score += 2;
  if (personalGradeCols.length > 0) score += 2;
  if (activeStatusCols.length > 0 && terminatedStatusCols.length > 0) score += 4;
  else if (activeStatusCols.length > 0 || terminatedStatusCols.length > 0 || serviceStatusCols.length > 0) score += 2;
  if (exactEmployeeDegreeCols.length > 0) score += 5;
  else if (occupantDegreeCols.length > 0) score += 3;
  else if (genericDegreeCols.length > 0) score += 2;
  if (durationCols.length > 0) score += 3;
  if (exactNormalDateCols.length > 0) score += 5;
  else if (normalDateCols.length > 0) score += 3;
  else if (genericRetDateCols.length > 0) score += 2;
  if (exactDeferredDateCols.length > 0) score += 5;
  else if (strongDeferredDateCols.length > 0) score += 4;
  else if (fallbackDeferredDateCols.length > 0) score += 3;
  if (countCols.length > 0) score += 3;
  if (companyCols.length > 0) score += 1;
  if (managementCols.length > 0) score += 1;
  if (personnelCodeCols.length > 0) score += 2;

  return {
    personnelCodeCols,
    familyNameCols,
    familyCodeCols,
    gradeCols,
    personalGradeCols,
    serviceStatusCols,
    activeStatusCols,
    terminatedStatusCols,
    degreeCols,
    durationCols,
    normalDateCols: finalNormalDates,
    deferredDateCols,
    countCols,
    companyCols,
    managementCols,
    score
  };
}

function findBestHeader(sheet: XLSX.WorkSheet): { headerRowIdx: number; cols: DeferralCols } | null {
  const range = getTrueSheetRange(sheet);
  if (!range) return null;
  const maxCol = Math.min(range.e.c, 500);
  const maxScanRow = Math.min(range.e.r, range.s.r + 29);

  let bestRowIdx = range.s.r;
  let bestCols: DeferralCols | null = null;

  const looksLikeDataRow = (vals: string[]): boolean => {
    let dateOrNumCount = 0;
    for (let i = 0; i < vals.length; i += 1) {
      const eng = toEnglishDigits(vals[i]).trim();
      if (!eng) continue;
      if (/^(13|14|19|20)\d{2}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}/.test(eng)) return true;
      if (/^\d{1,2}(\.\d+)?$/.test(eng)) dateOrNumCount += 1;
    }
    return dateOrNumCount >= 2;
  };

  for (let r = range.s.r; r <= maxScanRow; r += 1) {
    const rowVals = getHeaderRow(sheet, r, maxCol);
    const single = detectDeferralColumns(rowVals);
    if (!bestCols || single.score > bestCols.score) {
      bestCols = single;
      bestRowIdx = r;
    }
    if (r + 1 <= maxScanRow) {
      const nextVals = getHeaderRow(sheet, r + 1, maxCol);
      if (!looksLikeDataRow(nextVals)) {
        const merged = rowVals.map((v, i) => [v, nextVals[i]].filter(Boolean).join(' '));
        const pair = detectDeferralColumns(merged);
        if (pair.score > bestCols.score + 1) {
          bestCols = pair;
          bestRowIdx = r + 1;
        }
      }
    }
  }

  if (!bestCols || bestCols.score < 3) return null;
  return { headerRowIdx: bestRowIdx, cols: bestCols };
}

function isSummaryRow(text: string): boolean {
  const t = normHeader(text);
  return t === 'جمع' || t === 'جمع کل' || t === 'مجموع' || t === 'مجموع کل' || t === 'total';
}

export async function parseRetirementDeferralFile(
  file: File,
  scopedCompany?: CompanyCode
): Promise<ParsedDeferralFileResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('فایل انتخاب‌شده فاقد کاربرگ (Sheet) معتبر است.');
  }

  let bestSheetName = '';
  let bestHeader: { headerRowIdx: number; cols: DeferralCols } | null = null;
  let bestSheetScore = -1;

  const sheetMeta = workbook.Workbook?.Sheets || [];
  for (let sIdx = 0; sIdx < sheetNames.length; sIdx += 1) {
    const name = sheetNames[sIdx];
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const header = findBestHeader(sheet);
    if (!header) continue;
    const normName = normalizeForSearch(toEnglishDigits(name), true).replace(/\s+/g, '');
    const isHidden = Boolean(sheetMeta[sIdx]?.Hidden);
    const sheetBonus =
      (isHidden ? -3 : 0) +
      (normName.includes('تعویق') || normName.includes('deferral')
        ? 4
        : normName.includes('کل4') || normName.includes('کل(4)')
          ? 2
          : 0);
    const totalScore = header.cols.score + sheetBonus;
    if (totalScore > bestSheetScore) {
      bestSheetScore = totalScore;
      bestSheetName = name;
      bestHeader = header;
    }
  }

  if (!bestHeader || !bestSheetName) {
    throw new Error(
      'ستون «خانواده شغلی» یا ستون‌های تعویق بازنشستگی در فایل انتخاب‌شده یافت نشد.'
    );
  }

  const sheet = workbook.Sheets[bestSheetName];
  const range = getTrueSheetRange(sheet)!;
  const { cols, headerRowIdx } = bestHeader;
  const toLetters = (arr: number[]) => arr.map(c => XLSX.utils.encode_col(c));

  const personnelCodeL = toLetters(cols.personnelCodeCols);
  const famNameL = toLetters(cols.familyNameCols);
  const famCodeL = toLetters(cols.familyCodeCols);
  const gradeL = toLetters(cols.gradeCols);
  const pGradeL = toLetters(cols.personalGradeCols);
  const statusL = toLetters(cols.serviceStatusCols);
  const activeStatusL = toLetters(cols.activeStatusCols);
  const terminatedStatusL = toLetters(cols.terminatedStatusCols);
  const degreeL = toLetters(cols.degreeCols);
  const durL = toLetters(cols.durationCols);
  const normDateL = toLetters(cols.normalDateCols);
  const scanColCount = Math.min(range.e.c, 500);
  const headerRowTexts = getHeaderRow(sheet, headerRowIdx, scanColCount);
  const prevRowTexts =
    headerRowIdx > range.s.r
      ? getHeaderRow(sheet, headerRowIdx - 1, scanColCount)
      : [];
  const combinedHeaderTexts = headerRowTexts.map((v, i) =>
    [prevRowTexts[i] || '', v || ''].filter(Boolean).join(' ')
  );
  const detectedHeaders = headerRowTexts
    .map((v, i) => v || combinedHeaderTexts[i] || '')
    .filter(Boolean);

  // Build ordered deferred date column list with direct fallback scan across headerRow & combined row
  const extraDeferredCols: number[] = [];
  const candidateDateContentCols: number[] = [];
  for (let c = 0; c <= scanColCount; c += 1) {
    if (cols.deferredDateCols.includes(c)) continue;
    const ns = normHeader(headerRowTexts[c] || '') || normHeader(combinedHeaderTexts[c] || '');
    if (!ns) continue;
    const nc = ns.replace(/\s+/g, '');
    const isCountOrCode =
      ns.includes('مدت') ||
      ns.includes('دفعات') ||
      ns.includes('تعداد') ||
      ns.includes('شماره') ||
      ns.includes('کد') ||
      ns.includes('درصد') ||
      ns.includes('جمع');
    if (isCountOrCode) continue;

    const isNormal =
      ns.includes('عادی') ||
      nc.includes('بدونتعویق') ||
      nc.includes('قبلازتعویق') ||
      nc.includes('پیشازتعویق');
    if (isNormal) continue;

    if (
      nc.includes('بااحتساب') ||
      nc.includes('بااحستاب') ||
      nc.includes('بااحتصاب') ||
      nc.includes('احتسابمجوز') ||
      (nc.includes('تعویق') && (ns.includes('موعد') || ns.includes('تاریخ') || ns.includes('پایان'))) ||
      ((nc.includes('بازنشستگ') || nc.includes('بازنشتگ')) &&
        (nc.includes('تعویق') || nc.includes('تمدید') || ns.includes('جدید')))
    ) {
      extraDeferredCols.push(c);
    } else if (
      (nc.includes('بازنشستگ') ||
        nc.includes('بازنشتگ') ||
        ns.includes('موعد') ||
        nc.includes('تعویق') ||
        nc.includes('تمدید') ||
        ns.includes('مجوز') ||
        ns.includes('پایان')) &&
      !cols.normalDateCols.includes(c)
    ) {
      candidateDateContentCols.push(c);
    }
  }

  const orderedDeferredCols = Array.from(new Set([...cols.deferredDateCols, ...extraDeferredCols]));
  const defDateL = toLetters(orderedDeferredCols);
  const countL = toLetters(cols.countCols);
  const compL = toLetters(cols.companyCols);
  const mgmtL = toLetters(cols.managementCols);

  const isJalaliDateLike = (val: string): boolean => {
    const eng = toEnglishDigits(val).trim();
    return /^(13|14)\d{2}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}$/.test(eng);
  };

  // If primary/extra deferred columns yield zero dates in a sample scan, check candidate date-like columns
  const sampleEndRow = Math.min(range.e.r, headerRowIdx + 25);
  let hasAnyPrimaryDefDate = false;
  for (let r = headerRowIdx + 1; r <= sampleEndRow && !hasAnyPrimaryDefDate; r += 1) {
    const rStr = String(r + 1);
    for (let i = 0; i < defDateL.length; i += 1) {
      const val = readCellDate(sheet[defDateL[i] + rStr] as XLSX.CellObject | undefined);
      if (val) {
        hasAnyPrimaryDefDate = true;
        break;
      }
    }
  }
  if (!hasAnyPrimaryDefDate && candidateDateContentCols.length > 0) {
    for (let i = 0; i < candidateDateContentCols.length; i += 1) {
      const c = candidateDateContentCols[i];
      const letter = XLSX.utils.encode_col(c);
      let dateHits = 0;
      for (let r = headerRowIdx + 1; r <= sampleEndRow; r += 1) {
        const val = readCellDate(sheet[letter + String(r + 1)] as XLSX.CellObject | undefined);
        if (val && isJalaliDateLike(val)) dateHits += 1;
      }
      if (dateHits > 0) {
        orderedDeferredCols.push(c);
        defDateL.push(letter);
      }
    }
  }

  // Build ordered degree column list with direct fallback scan across headerRow, prevRow & combined row
  const fallbackExactEmployeeDegreeCols: number[] = [];
  const fallbackOccupantDegreeCols: number[] = [];
  const fallbackGenericDegreeCols: number[] = [];
  for (let c = 0; c <= scanColCount; c += 1) {
    if (cols.degreeCols.includes(c)) continue;
    const candidates = [
      normHeader(headerRowTexts[c] || ''),
      normHeader(combinedHeaderTexts[c] || ''),
      normHeader(prevRowTexts[c] || '')
    ].filter(Boolean);
    for (let k = 0; k < candidates.length; k += 1) {
      const ns = candidates[k];
      const nc = ns.replace(/\s+/g, '');
      const isEmployeeHardExcluded =
        ns.includes('کد') ||
        ns.includes('شماره') ||
        ns.includes('تعداد') ||
        ns.includes('جمع') ||
        ns.includes('درصد') ||
        ns.includes('تاریخ') ||
        ns.includes('دانشگاه');
      if (isEmployeeHardExcluded) continue;

      if (
        (nc.includes('مقطعتحصیل') ||
          nc.includes('مقطعتحصل') ||
          nc.includes('مقطهتحصیل') ||
          nc.includes('سطحتحصیل') ||
          nc.includes('مدرکتحصیل') ||
          nc.includes('تحصیلات') ||
          nc.includes('مقطعکارمند') ||
          nc.includes('مدرککارمند')) &&
        nc.includes('کارمند')
      ) {
        fallbackExactEmployeeDegreeCols.push(c);
        break;
      }
      if (ns.includes('رشته') || ns.includes('گرایش')) continue;
      const isSoftExcluded =
        ns.includes('مبنا') ||
        ns.includes('جایگزین') ||
        ns.includes('مورد نیاز') ||
        ns.includes('موردنیاز') ||
        ns.includes('احراز') ||
        ns.includes('پیشنهاد') ||
        ns.includes('سمت') ||
        ns.includes('پست') ||
        ns.includes('همسر') ||
        ns.includes('فرزند') ||
        ns.includes('پدر') ||
        ns.includes('مادر');
      if (isSoftExcluded) continue;

      if (
        nc.includes('مقطعتحصیل') ||
        nc.includes('مقطعتحصل') ||
        nc.includes('مقطهتحصیل') ||
        nc.includes('سطحتحصیل') ||
        nc.includes('مدرکتحصیل') ||
        nc.includes('تحصیلات') ||
        nc.includes('مقطعشاغل') ||
        nc.includes('مدرکشاغل') ||
        nc.includes('اخرینمقطع') ||
        nc.includes('آخرینمقطع') ||
        nc.includes('اخرینمدرک') ||
        nc.includes('آخرینمدرک') ||
        ns === 'مقطع' ||
        ns === 'مدرک'
      ) {
        if (
          nc.includes('شاغل') ||
          nc.includes('کارمند') ||
          nc.includes('پرسنل') ||
          nc.includes('فرد') ||
          nc.includes('اخرین') ||
          nc.includes('آخرین')
        ) {
          fallbackOccupantDegreeCols.push(c);
        } else {
          fallbackGenericDegreeCols.push(c);
        }
        break;
      }
    }
  }

  const orderedDegreeCols = Array.from(
    new Set([
      ...cols.degreeCols,
      ...fallbackExactEmployeeDegreeCols,
      ...fallbackOccupantDegreeCols,
      ...fallbackGenericDegreeCols
    ])
  );
  // Prefer the first column in priority order that actually has non-empty cells across the sheet
  const populatedDegreeCols: number[] = [];
  const emptyDegreeCols: number[] = [];
  for (let i = 0; i < orderedDegreeCols.length; i += 1) {
    const c = orderedDegreeCols[i];
    const letter = XLSX.utils.encode_col(c);
    let hasVal = false;
    for (let r = headerRowIdx + 1; r <= range.e.r; r += 1) {
      if (readCellText(sheet[letter + String(r + 1)] as XLSX.CellObject | undefined)) {
        hasVal = true;
        break;
      }
    }
    if (hasVal) populatedDegreeCols.push(c);
    else emptyDegreeCols.push(c);
  }
  const finalDegreeCols = [...populatedDegreeCols, ...emptyDegreeCols];
  degreeL.length = 0;
  degreeL.push(...toLetters(finalDegreeCols));

  const matchedDegreeHeader =
    finalDegreeCols.length > 0
      ? headerRowTexts[finalDegreeCols[0]] ||
        combinedHeaderTexts[finalDegreeCols[0]] ||
        prevRowTexts[finalDegreeCols[0]] ||
        undefined
      : undefined;

  const matchedDeferredHeader =
    orderedDeferredCols.length > 0
      ? headerRowTexts[orderedDeferredCols[0]] || combinedHeaderTexts[orderedDeferredCols[0]] || undefined
      : undefined;

  const readFirst = (letters: string[], rowStr: string): string => {
    for (let i = 0; i < letters.length; i += 1) {
      const val = readCellText(sheet[letters[i] + rowStr] as XLSX.CellObject | undefined);
      if (val) return val;
    }
    return '';
  };

  const readFirstDate = (letters: string[], rowStr: string): string => {
    for (let i = 0; i < letters.length; i += 1) {
      const val = readCellDate(sheet[letters[i] + rowStr] as XLSX.CellObject | undefined);
      if (val) return val;
    }
    return '';
  };

  const entries: RetirementDeferralEntry[] = [];
  for (let r = headerRowIdx + 1; r <= range.e.r; r += 1) {
    const rowStr = String(r + 1);
    const rawFamName = readFirst(famNameL, rowStr);
    const rawFamCode = readFirst(famCodeL, rowStr);
    const rawGrade = readFirst(gradeL, rowStr);
    const rawPGrade = readFirst(pGradeL, rowStr);
    const rawStatus = readFirst(statusL, rowStr);
    const hasTerminatedFlag = terminatedStatusL.some(letter =>
      isTerminatedFlagValue(readCellText(sheet[letter + rowStr] as XLSX.CellObject | undefined))
    );
    const hasActiveFlag = activeStatusL.some(letter =>
      isActiveFlagValue(readCellText(sheet[letter + rowStr] as XLSX.CellObject | undefined))
    );
    const rawDegree = readFirst(degreeL, rowStr);
    const rawDur = readFirst(durL, rowStr);
    const rawNormDate = readFirstDate(normDateL, rowStr);
    const rawPersonnelCode = readFirst(personnelCodeL, rowStr);
    const rawDefDate = readFirstDate(defDateL, rowStr);
    const rawCount = readFirst(countL, rowStr);
    const rawComp = readFirst(compL, rowStr);
    const rawMgmt = readFirst(mgmtL, rowStr);

    if (
      !rawPersonnelCode &&
      !rawFamName &&
      !rawFamCode &&
      !rawGrade &&
      !rawPGrade &&
      !rawStatus &&
      !hasTerminatedFlag &&
      !hasActiveFlag &&
      !rawDegree &&
      !rawDur &&
      !rawNormDate &&
      !rawDefDate &&
      !rawCount
    ) {
      continue;
    }

    if (isSummaryRow(rawFamName) || isSummaryRow(rawComp) || isSummaryRow(rawMgmt)) {
      continue;
    }

    let familyCode = rawFamCode ? toEnglishDigits(rawFamCode).trim().padStart(2, '0') : '';
    let familyName = rawFamName;
    if (!familyName && familyCode) {
      familyName = JOB_FAMILY_NAME_BY_CODE.get(familyCode) || '';
    } else if (familyName && /^\d{1,2}$/.test(toEnglishDigits(familyName))) {
      const padded = toEnglishDigits(familyName).padStart(2, '0');
      familyCode = familyCode || padded;
      familyName = JOB_FAMILY_NAME_BY_CODE.get(padded) || familyName;
    }

    const grade = rawGrade ? normalizePositionGrade(rawGrade) || rawGrade : '';
    const personalGrade = rawPGrade ? normalizePositionGrade(rawPGrade) || rawPGrade : '';
    const flagServiceStatus = hasTerminatedFlag
      ? 'خاتمه خدمت'
      : hasActiveFlag
        ? 'شاغل'
        : '';
    const serviceStatus = flagServiceStatus || (rawStatus ? normalizeServiceStatus(rawStatus) : '');

    let deferralCount: number | undefined;
    if (rawCount) {
      const match = toEnglishDigits(rawCount).match(/\d+/);
      if (match) {
        const parsed = parseInt(match[0], 10);
        if (Number.isFinite(parsed) && parsed > 0) deferralCount = parsed;
      }
    }

    const personnelCode = rawPersonnelCode
      ? toEnglishDigits(rawPersonnelCode).replace(/\s+/g, '').trim()
      : '';
    const company = rawComp ? resolveCompanyCode(rawComp) : scopedCompany;

    entries.push({
      id: `ret-def-file-${r - headerRowIdx}`,
      ...(personnelCode ? { personnelCode } : {}),
      ...(company ? { company } : {}),
      ...(rawComp ? { companyName: rawComp } : {}),
      ...(rawMgmt ? { management: rawMgmt } : {}),
      familyName,
      ...(familyCode ? { familyCode } : {}),
      ...(grade ? { grade } : {}),
      ...(personalGrade ? { personalGrade } : {}),
      ...(serviceStatus ? { serviceStatus } : {}),
      ...(rawDegree ? { occupantDegree: rawDegree } : {}),
      ...(rawDur ? { deferralDuration: rawDur } : {}),
      ...(rawNormDate ? { normalRetirementDate: rawNormDate } : {}),
      ...(rawDefDate ? { deferredRetirementDate: rawDefDate } : {}),
      ...(deferralCount !== undefined ? { deferralCount } : {}),
      ...(rawCount ? { deferralCountRaw: rawCount } : {})
    });
  }

  if (entries.length === 0) {
    throw new Error('هیچ ردیف معتبری در فایل تعویق بازنشستگی یافت نشد.');
  }

  const deferredFilledCount = entries.reduce(
    (acc, entry) => acc + (entry.deferredRetirementDate?.trim() ? 1 : 0),
    0
  );
  const degreeFilledCount = entries.reduce(
    (acc, entry) => acc + (entry.occupantDegree?.trim() ? 1 : 0),
    0
  );

  return {
    entries,
    sheetName: bestSheetName,
    hasFamilyNameColumn: cols.familyNameCols.length > 0,
    hasCompanyColumn: cols.companyCols.length > 0,
    ...(matchedDeferredHeader ? { matchedDeferredHeader } : {}),
    deferredFilledCount,
    ...(matchedDegreeHeader ? { matchedDegreeHeader } : {}),
    degreeFilledCount,
    detectedHeaders
  };
}
