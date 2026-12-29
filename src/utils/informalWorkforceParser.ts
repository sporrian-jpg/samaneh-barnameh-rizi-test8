import * as XLSX from 'xlsx';
import {
  COMPANIES,
  CompanyCode,
  InformalWorkforceEntry,
  MISSING_DATA_LABEL
} from '../types';
import {
  calculateExactAgeFromBirthDate,
  normalizeExcelJalaliDate,
  normalizeIranProvince,
  parsePersianDateParts,
  toEnglishDigits
} from './formatters';

export type UploadedInformalCategory = 'contractor' | 'temp_contract';

export interface ParsedInformalFileResult {
  entries: InformalWorkforceEntry[];
  sheetName: string;
  detectedHeaders: string[];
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

function inferCompanyCode(raw?: string): CompanyCode | undefined {
  if (!raw) return undefined;
  const text = cleanText(raw);
  const upper = text.toUpperCase();
  if (upper.includes('NIORDC') || text.includes('پالایش و پخش')) return 'NIORDC';
  if (upper.includes('NIGC') || text.includes('ملی گاز')) return 'NIGC';
  if (upper.includes('NPC') || text.includes('پتروشیمی')) return 'NPC';
  if (upper.includes('NIOC') || text.includes('ملی نفت')) return 'NIOC';
  if (upper.includes('INDEP') || text.includes('مستقل') || text.includes('تابعه')) return 'INDEP';
  if (upper.includes('HQ') || text.includes('ستاد وزارت') || text === 'ستاد') return 'HQ';
  for (const code of Object.keys(COMPANIES) as CompanyCode[]) {
    if (COMPANIES[code].name && text.includes(COMPANIES[code].name)) return code;
  }
  return undefined;
}

function normalizeGenderLabel(raw: string): string {
  const c = compactHeader(raw);
  if (!c) return '';
  if (c === 'م' || c === 'مرد' || c === 'آقا' || c === 'm' || c === 'male' || c.includes('ذکور')) return 'مرد';
  if (c === 'ز' || c === 'زن' || c === 'خانم' || c === 'f' || c === 'female' || c.includes('اناث')) return 'زن';
  return cleanText(raw);
}

function computeTenureFromHireDate(
  dateStr: string,
  todayJalali: { year: number; month: number; day: number }
): number | undefined {
  if (!dateStr) return undefined;
  const parts = parsePersianDateParts(dateStr);
  const y = Number(toEnglishDigits(parts.year || ''));
  const m = Number(toEnglishDigits(parts.month || ''));
  const d = Number(toEnglishDigits(parts.day || ''));
  if (!Number.isFinite(y) || y < 1300 || y > todayJalali.year + 1) return undefined;
  const safeM = Number.isFinite(m) && m >= 1 && m <= 12 ? m : 6;
  const safeD = Number.isFinite(d) && d >= 1 && d <= 31 ? d : 15;
  const diff =
    todayJalali.year +
    (todayJalali.month - 1) / 12 +
    (todayJalali.day - 1) / 365 -
    (y + (safeM - 1) / 12 + (safeD - 1) / 365);
  if (!Number.isFinite(diff) || diff < 0 || diff > 60) return undefined;
  return Math.round(diff * 10) / 10;
}

type FieldKey =
  | 'personnelCode'
  | 'fullName'
  | 'companyName'
  | 'management'
  | 'department'
  | 'jobTitle'
  | 'contractorCompany'
  | 'degree'
  | 'fieldOfStudy'
  | 'gender'
  | 'birthDate'
  | 'age'
  | 'hireDate'
  | 'tenureYears'
  | 'workCondition'
  | 'province'
  | 'serviceLocation';

const FIELD_PATTERNS: { field: FieldKey; match: (h: string) => boolean }[] = [
  {
    field: 'personnelCode',
    match: h =>
      h.includes('شمارهپرسنلی') ||
      h.includes('کدپرسنلی') ||
      h.includes('شپرسنلی') ||
      h === 'پرسنلی' ||
      h.includes('کدملی') ||
      h.includes('personnelcode')
  },
  {
    field: 'fullName',
    match: h =>
      h.includes('نامونامخانوادگی') ||
      h.includes('نامنیرو') ||
      h.includes('نامشاغل') ||
      h === 'نام' ||
      h.includes('مشخصات') ||
      h.includes('fullname')
  },
  {
    field: 'contractorCompany',
    match: h =>
      h.includes('شرکتپیمانکار') ||
      h.includes('نامپیمانکار') ||
      h === 'پیمانکار' ||
      h.includes('پیمانکاریطرفقرارداد') ||
      h.includes('contractor')
  },
  {
    field: 'companyName',
    match: h =>
      h === 'شرکت' ||
      h.includes('شرکتاصلی') ||
      h.includes('نامشرکت') ||
      h.includes('شرکتکارفرما') ||
      h === 'company'
  },
  {
    field: 'management',
    match: h => h.includes('مدیریت') || h.includes('معاونت') || h.includes('ادارهکل')
  },
  {
    field: 'department',
    match: h => h.includes('واحدسازمانی') || h.includes('واحد') || h.includes('اداره')
  },
  {
    field: 'jobTitle',
    match: h =>
      h.includes('عنوانشغل') ||
      h.includes('عنوانفعالیت') ||
      h.includes('حوزهفعالیت') ||
      h.includes('رسته') ||
      h.includes('شغل') ||
      h === 'فعالیت' ||
      h === 'عنوان'
  },
  {
    field: 'degree',
    match: h =>
      h.includes('مدرکتحصیلی') ||
      h.includes('مقطعتحصیلی') ||
      h === 'مدرک' ||
      h === 'مقطع' ||
      h === 'تحصیلات' ||
      h.includes('degree')
  },
  {
    field: 'fieldOfStudy',
    match: h => h.includes('رشتهتحصیلی') || h === 'رشته'
  },
  {
    field: 'gender',
    match: h => h.includes('جنسیت') || h === 'جنس' || h.includes('gender')
  },
  {
    field: 'birthDate',
    match: h => h.includes('تاریختولد') || h.includes('birthdate')
  },
  {
    field: 'age',
    match: h => h === 'سن' || h.includes('سننیرو') || h === 'age'
  },
  {
    field: 'hireDate',
    match: h => h.includes('تاریخاستخدام') || h.includes('تاریخورود') || h.includes('شروعبهکار')
  },
  {
    field: 'tenureYears',
    match: h => h.includes('سابقهخدمت') || h.includes('سنواتخدمت') || h.includes('سابقه') || h.includes('سنوات')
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
    match: h => h.includes('محلخدمت') || h.includes('شهر') || h.includes('منطقه')
  }
];

function matchHeaderToField(header: string): FieldKey | null {
  const c = compactHeader(header);
  if (!c) return null;
  for (const item of FIELD_PATTERNS) {
    if (item.match(c)) return item.field;
  }
  return null;
}

export async function parseInformalWorkforceFile(
  file: File,
  category: UploadedInformalCategory,
  todayJalali: { year: number; month: number; day: number }
): Promise<ParsedInformalFileResult> {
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
      const headers: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        const txt = readCellText(sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined);
        if (!txt) continue;
        headers.push(txt);
        const field = matchHeaderToField(txt);
        if (field && !colMap.has(field)) colMap.set(field, c);
      }
      if (colMap.size > bestScore) {
        bestScore = colMap.size;
        bestSheetName = sheetName;
        bestHeaderRowIdx = r;
        bestFieldColMap = colMap;
        bestDetectedHeaders = headers;
      }
    }
  }

  if (bestFieldColMap.size === 0) {
    throw new Error(
      'ستون‌های استاندارد (مانند نام، کد ملی/شماره پرسنلی، شرکت، عنوان شغل، مدرک تحصیلی یا جنسیت) در فایل شناسایی نشد.'
    );
  }

  const sheet = workbook.Sheets[bestSheetName];
  const range = XLSX.utils.decode_range(sheet['!ref']!);
  const entries: InformalWorkforceEntry[] = [];

  const getCell = (r: number, field: FieldKey): XLSX.CellObject | undefined => {
    const col = bestFieldColMap.get(field);
    if (col === undefined) return undefined;
    return sheet[XLSX.utils.encode_cell({ r, c: col })] as XLSX.CellObject | undefined;
  };

  for (let r = bestHeaderRowIdx + 1; r <= range.e.r; r += 1) {
    const personnelCode = toEnglishDigits(readCellText(getCell(r, 'personnelCode')));
    const fullName = readCellText(getCell(r, 'fullName'));
    const companyName = readCellText(getCell(r, 'companyName'));
    const management = readCellText(getCell(r, 'management'));
    const department = readCellText(getCell(r, 'department'));
    const jobTitle = readCellText(getCell(r, 'jobTitle'));
    const contractorCompany = readCellText(getCell(r, 'contractorCompany'));
    const degree = readCellText(getCell(r, 'degree'));
    const fieldOfStudy = readCellText(getCell(r, 'fieldOfStudy'));
    const gender = normalizeGenderLabel(readCellText(getCell(r, 'gender')));
    const birthDate = readCellDate(getCell(r, 'birthDate'));
    const rawAge = parseNumericValue(readCellText(getCell(r, 'age')));
    const age =
      rawAge !== undefined && rawAge >= 15 && rawAge <= 80
        ? Math.floor(rawAge)
        : birthDate
        ? calculateExactAgeFromBirthDate(birthDate, todayJalali) ?? undefined
        : undefined;
    const hireDate = readCellDate(getCell(r, 'hireDate'));
    const rawTenure = parseNumericValue(readCellText(getCell(r, 'tenureYears')));
    const tenureYears =
      rawTenure !== undefined && rawTenure >= 0 && rawTenure <= 60
        ? Math.round(rawTenure * 10) / 10
        : hireDate
        ? computeTenureFromHireDate(hireDate, todayJalali)
        : undefined;
    const workCondition = readCellText(getCell(r, 'workCondition'));
    const rawProvince = readCellText(getCell(r, 'province'));
    const province = rawProvince ? normalizeIranProvince(rawProvince) || rawProvince : '';
    const serviceLocation = readCellText(getCell(r, 'serviceLocation'));

    if (!personnelCode && !fullName && !companyName && !jobTitle && !degree && !contractorCompany) {
      continue;
    }

    entries.push({
      id: `${category}-${r}-${personnelCode || fullName || entries.length}`,
      category,
      personnelCode: personnelCode || undefined,
      fullName: fullName || undefined,
      company: inferCompanyCode(companyName),
      companyName: companyName || undefined,
      management: management || undefined,
      department: department || undefined,
      jobTitle: jobTitle || undefined,
      contractorCompany: contractorCompany || undefined,
      degree: degree || undefined,
      fieldOfStudy: fieldOfStudy || undefined,
      gender: gender || undefined,
      birthDate: birthDate || undefined,
      age,
      hireDate: hireDate || undefined,
      tenureYears,
      workCondition: workCondition || undefined,
      province: province || undefined,
      serviceLocation: serviceLocation || undefined
    });
  }

  if (entries.length === 0) {
    throw new Error('هیچ ردیف اطلاعات معتبری در فایل یافت نشد.');
  }

  return {
    entries,
    sheetName: bestSheetName,
    detectedHeaders: bestDetectedHeaders
  };
}

export function downloadInformalTemplate(category: UploadedInformalCategory): void {
  const isContractor = category === 'contractor';
  const headers = [
    isContractor ? 'کد ملی / شماره پرسنلی' : 'شماره پرسنلی',
    'نام و نام خانوادگی',
    'شرکت اصلی',
    ...(isContractor ? ['نام شرکت پیمانکار'] : []),
    'مدیریت / واحد',
    'عنوان شغل / فعالیت',
    'مدرک تحصیلی',
    'رشته تحصیلی',
    'جنسیت',
    'تاریخ تولد',
    'تاریخ شروع به کار',
    'شرایط کار',
    'استان',
    'محل خدمت'
  ];
  const sampleRow = [
    '123456',
    'نمونه (این ردیف را حذف کنید)',
    'شرکت ملی نفت ایران',
    ...(isContractor ? ['شرکت پیمانکار نمونه'] : []),
    'مدیریت عملیات',
    'اپراتور / تکنسین',
    'کاردانی',
    'مکانیک',
    'مرد',
    '1370/05/12',
    '1398/02/01',
    'اقماری',
    'خوزستان',
    'اهواز'
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    isContractor ? 'نیروهای پیمانکاری' : 'قرارداد مدت موقت'
  );
  XLSX.writeFile(
    wb,
    isContractor ? 'قالب_نیروهای_پیمانکاری.xlsx' : 'قالب_قرارداد_مدت_موقت.xlsx'
  );
}
