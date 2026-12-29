import * as XLSX from 'xlsx';
import {
  COMPANIES,
  CompanyCode,
  DEGREE_LEVELS,
  DegreeLevel,
  GenderRequirement,
  IRAN_PROVINCES,
  Position,
  RECRUITMENT_PLANS,
  RecruitmentPlan,
  RequestPriority,
  User
} from '../types';
import { ALL_PREDEFINED_FIELDS_OF_STUDY, getFieldByCodeOrTitle } from '../data/fieldsOfStudy';
import {
  normalizeForSearch,
  normalizeIranProvince,
  normalizePositionNumberDigits,
  toEnglishDigits,
  toPersianDigits
} from './formatters';
import { isCompanyInScope } from './approvalWorkflow';
import {
  buildOrgUnitPositionCountMap,
  evaluateRecruitmentEligibility,
  getRestrictedPlanBlockMessage,
  isRestrictedRecruitmentPlan
} from './recruitmentEligibility';
import { recordUsageDownload } from './usageAnalytics';

export interface ValidBulkRecruitmentRow {
  rowNumber: number;
  positionId: string;
  positionNumber: string;
  positionTitle: string;
  company: CompanyCode;
  management?: string;
  recordKind: 'workflow' | 'internal_plan';
  recruitmentPlans: RecruitmentPlan[];
  proposedDegreeLevel?: DegreeLevel;
  proposedFieldOfStudy1?: string;
  proposedFieldOfStudyCode1?: string;
  proposedFieldOfStudy2?: string;
  proposedFieldOfStudyCode2?: string;
  proposedFieldOfStudy3?: string;
  proposedFieldOfStudyCode3?: string;
  serviceProvince?: string;
  serviceCity?: string;
  desiredGender?: GenderRequirement;
  priority: RequestPriority;
  notes: string;
  willOverwriteExisting: boolean;
  existingRequestStatus?: string;
  warnings: string[];
}

export interface BulkRecruitmentErrorRow {
  rowNumber: number;
  positionNumber: string;
  positionTitle?: string;
  reasons: string[];
}

export interface ParsedBulkRecruitmentResult {
  fileName: string;
  sheetName: string;
  totalRows: number;
  validRows: ValidBulkRecruitmentRow[];
  errorRows: BulkRecruitmentErrorRow[];
  workflowCount: number;
  internalPlanCount: number;
  warningCount: number;
}

export const BULK_RECRUITMENT_TEMPLATE_HEADERS = [
  'شماره سمت *',
  'عنوان سمت (راهنما)',
  'شرکت (راهنما)',
  'مدیریت / واحد (راهنما)',
  'پایه (راهنما)',
  'شیوه جذب اولویت ۱ *',
  'شیوه جذب اولویت ۲',
  'شیوه جذب اولویت ۳',
  'مقطع تحصیلی پیشنهادی *',
  'رشته پیشنهادی ۱ *',
  'رشته پیشنهادی ۲',
  'رشته پیشنهادی ۳',
  'استان محل خدمت *',
  'شهر / شهرستان محل خدمت *',
  'جنسیت مورد نظر *',
  'اولویت عملیاتی (عادی/فوری)',
  'توضیحات'
] as const;

export const BULK_RECRUITMENT_TEMPLATE_COL_WIDTHS = [
  { wch: 20 },
  { wch: 30 },
  { wch: 18 },
  { wch: 26 },
  { wch: 10 },
  { wch: 32 },
  { wch: 26 },
  { wch: 26 },
  { wch: 20 },
  { wch: 30 },
  { wch: 24 },
  { wch: 24 },
  { wch: 18 },
  { wch: 20 },
  { wch: 16 },
  { wch: 16 },
  { wch: 32 }
];

const TEMPLATE_HEADERS = BULK_RECRUITMENT_TEMPLATE_HEADERS;

const MIN_PROPOSED_DEGREES: DegreeLevel[] = DEGREE_LEVELS.filter(
  d => d !== 'زیر دیپلم' && d !== 'دیپلم'
);

function normalizeStrictHeaderText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\uFEFF/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getEffectiveHeaderRowCells(headerRow: unknown[]): string[] {
  const cells = headerRow.map(cell => normalizeStrictHeaderText(cell));
  let lastNonEmpty = cells.length - 1;
  while (lastNonEmpty >= 0 && cells[lastNonEmpty] === '') {
    lastNonEmpty -= 1;
  }
  return cells.slice(0, Math.max(0, lastNonEmpty + 1));
}

function validateStrictTemplateHeaders(headerRow: unknown[]): string | null {
  const expected = BULK_RECRUITMENT_TEMPLATE_HEADERS.map(h => normalizeStrictHeaderText(h));
  const actual = getEffectiveHeaderRowCells(headerRow);
  const issues: string[] = [];

  if (actual.length === 0) {
    return 'ردیف سرستون در فایل اکسل خالی است. لطفاً فایل را دقیقاً مطابق الگوی خام دانلودشده (شامل تمام ۱۷ ستون با عناوین و ترتیب اصلی) بارگذاری کنید.';
  }

  const maxLen = Math.max(expected.length, actual.length);
  for (let i = 0; i < maxLen; i += 1) {
    const colLabel = `ستون ${toPersianDigits(i + 1)}`;
    const exp = expected[i];
    const act = actual[i];

    if (exp !== undefined && (act === undefined || act === '')) {
      issues.push(`${colLabel}: سرستون «${exp}» حذف شده یا خالی است.`);
    } else if (exp === undefined && act) {
      issues.push(`${colLabel}: ستون اضافه «${act}» مجاز نیست.`);
    } else if (exp !== act) {
      issues.push(`${colLabel}: مقدار مورد انتظار «${exp}» است، اما «${act}» ثبت شده است.`);
    }
  }

  if (issues.length === 0) return null;

  const visibleIssues = issues.slice(0, 6);
  const extraCount = issues.length - visibleIssues.length;
  const countMismatchNote =
    actual.length !== expected.length
      ? `\nتعداد ستون‌های فایل بارگذاری‌شده: ${toPersianDigits(actual.length)} | تعداد ستون‌های الزامی الگو: ${toPersianDigits(expected.length)}`
      : '';

  return [
    'ساختار سرستون‌های فایل اکسل با «الگوی خام» مطابقت ندارد و بارگذاری متوقف شد.',
    'رعایت دقیق عناوین، تعداد (۱۷ ستون) و ترتیب سرستون‌ها الزامی است؛ حتی ستون‌های خالی و بدون محتوا نیز نباید حذف یا جابه‌جا شوند.',
    countMismatchNote,
    visibleIssues.map(line => `• ${line}`).join('\n'),
    extraCount > 0 ? `• و ${toPersianDigits(extraCount)} مورد مغایرت دیگر...` : '',
    'راهنما: «الگوی خام» را دانلود کرده و اطلاعات را بدون حذف، تغییر نام یا جابه‌جایی ستون‌ها در همان فایل وارد نمایید.'
  ]
    .filter(Boolean)
    .join('\n');
}

function cleanCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim();
}

function normalizePosNumKey(raw: string): string {
  const digits = normalizePositionNumberDigits(raw);
  if (digits) return digits;
  return toEnglishDigits(raw).replace(/\s+/g, '').trim();
}

function resolveRecruitmentPlan(raw: string): RecruitmentPlan | null {
  const cleaned = cleanCell(raw);
  if (!cleaned) return null;

  const exact = RECRUITMENT_PLANS.find(p => p === cleaned);
  if (exact) return exact;

  const norm = normalizeForSearch(cleaned, false);
  if (!norm) return null;

  for (const plan of RECRUITMENT_PLANS) {
    if (normalizeForSearch(plan, false) === norm) return plan;
  }

  if (norm.includes('ازمون') || norm.includes('فراخوان عمومی')) {
    return 'فراخوان آزمون استخدامی';
  }
  if (norm.includes('بند ج') || norm.includes('بند (ج)') || norm.includes('ماده 87') || norm.includes('ماده ۸۷')) {
    return 'جذب مشمولین بند (ج) ماده 87 برنامه ششم توسعه کشور-تنفیذ شده در برنامه هفتم پیشرفت کشور';
  }
  if (norm.includes('مدت معین')) {
    return 'جذب نیروی قرارداد مدت معین';
  }
  if (norm.includes('نخبگان') || norm.includes('نخبه')) {
    return 'جذب نخبگان';
  }
  if (norm.includes('ایثارگر')) {
    return 'جذب مشمولین ایثارگری';
  }
  if (norm.includes('جانشینی')) {
    return 'طرح جانشینی';
  }
  if (norm.includes('انتصابات')) {
    return 'در دست اقدام برنامه ریزی انتصابات';
  }
  if (norm.includes('مامور')) {
    return 'مامور از سایر سازمان های دولتی';
  }
  if (norm.includes('سطح صنعت')) {
    return 'انتقال/کاریابی در سطح صنعت نفت';
  }
  if (norm.includes('سطح شرکت') || norm.includes('انتقال') || norm.includes('کاریابی')) {
    return 'انتقال/کاریابی در سطح شرکت';
  }

  return null;
}

function resolveProposedDegree(raw: string): DegreeLevel | null {
  const cleaned = cleanCell(raw);
  if (!cleaned) return null;
  const norm = normalizeForSearch(cleaned, false);

  if (norm.includes('دکترای تخصصی درمان')) return 'دکترای تخصصی درمان';
  if (norm.includes('دکترای درمان')) return 'دکترای درمان';
  if (norm.includes('دکترای غیر پزشکی')) return 'دکترای غیر پزشکی';
  if (norm.includes('دکتری') || norm.includes('دکترا')) return 'دکتری';
  if (norm.includes('کارشناسی ارشد') || norm === 'ارشد' || norm.includes('فوق لیسانس')) {
    return 'کارشناسی ارشد';
  }
  if (norm.includes('کارشناسی') || norm.includes('لیسانس')) return 'کارشناسی';
  if (norm.includes('کاردانی') || norm.includes('فوق دیپلم')) return 'کاردانی';
  if (norm.includes('زیر دیپلم')) return 'زیر دیپلم';
  if (norm.includes('دیپلم')) return 'دیپلم';
  return null;
}

function resolveGenderRequirement(raw: string): GenderRequirement | null {
  const norm = normalizeForSearch(cleanCell(raw), false);
  if (!norm) return null;
  if (
    (norm.includes('زن') && norm.includes('مرد')) ||
    norm.includes('هردو') ||
    norm.includes('هر دو') ||
    norm.includes('فرقی نمیکند') ||
    norm.includes('تفاوت ندارد')
  ) {
    return 'زن یا مرد';
  }
  if (norm === 'مرد' || norm === 'اقا' || norm === 'آقا' || norm.includes('مذکر')) {
    return 'مرد';
  }
  if (norm === 'زن' || norm === 'خانم' || norm.includes('مونث') || norm.includes('بانو')) {
    return 'زن';
  }
  return null;
}

function resolvePriority(raw: string): RequestPriority {
  const norm = normalizeForSearch(cleanCell(raw), false);
  if (norm.includes('فوری') || norm.includes('اضطراری') || norm.includes('بالا')) {
    return 'فوری';
  }
  return 'عادی';
}

function resolveFieldOfStudy(raw: string): { code: string; title: string } | null {
  const cleaned = cleanCell(raw);
  if (!cleaned) return null;

  // Handle combined format like "102 - مهندسی نفت"
  const codePrefixMatch = toEnglishDigits(cleaned).match(/^\s*(\d{2,5})\s*[-–—_:]/);
  if (codePrefixMatch) {
    const byPrefix = getFieldByCodeOrTitle(codePrefixMatch[1]);
    if (byPrefix) return { code: byPrefix.code, title: byPrefix.title };
  }

  const direct = getFieldByCodeOrTitle(cleaned);
  if (direct) return { code: direct.code, title: direct.title };

  const norm = normalizeForSearch(cleaned, true);
  if (!norm) return null;
  const fuzzy = ALL_PREDEFINED_FIELDS_OF_STUDY.find(f => {
    const fNorm = normalizeForSearch(f.title, true);
    return fNorm === norm || fNorm.includes(norm) || norm.includes(fNorm);
  });
  if (fuzzy) return { code: fuzzy.code, title: fuzzy.title };

  return null;
}

export function downloadBulkRecruitmentTemplate(options: {
  positions: Position[];
  scopedCompany?: CompanyCode;
  prefillEligible: boolean;
  fileLabel?: string;
}): number {
  const { positions, scopedCompany, prefillEligible, fileLabel } = options;
  const orgUnitCounts = buildOrgUnitPositionCountMap(positions);

  const eligiblePositions = prefillEligible
    ? positions.filter(p => {
        if (!isCompanyInScope(p.company, scopedCompany)) return false;
        if (p.occupancyStatus !== 'بلاتصدی') return false;
        if (p.isOrgStructureBlocked) return false;
        if (p.requestStatus !== 'بدون درخواست' && p.requestStatus !== 'عدم تائید') return false;
        return evaluateRecruitmentEligibility(p, orgUnitCounts).allowed;
      })
    : [];

  const dataRows: (string | number)[][] = [Array.from(TEMPLATE_HEADERS)];

  if (eligiblePositions.length > 0) {
    for (const p of eligiblePositions.slice(0, 1000)) {
      dataRows.push([
        p.positionNumber,
        p.title || '',
        COMPANIES[p.company]?.shortName || p.company,
        p.management || p.department || '',
        p.grade || '',
        '',
        '',
        '',
        p.degreeLevel && MIN_PROPOSED_DEGREES.includes(p.degreeLevel as DegreeLevel)
          ? p.degreeLevel
          : '',
        '',
        '',
        '',
        p.province || '',
        p.serviceCity || p.regionName || '',
        p.genderRequirement || '',
        'عادی',
        ''
      ]);
    }
  } else {
    dataRows.push([
      'مثال: 00000123456789',
      'عنوان راهنما (در زمان بارگذاری نادیده گرفته می‌شود)',
      scopedCompany ? COMPANIES[scopedCompany].shortName : 'شرکت ملی نفت',
      'مدیریت مربوطه',
      '12',
      'فراخوان آزمون استخدامی',
      '',
      '',
      'کارشناسی',
      ALL_PREDEFINED_FIELDS_OF_STUDY[0]?.title || 'مهندسی نفت',
      '',
      '',
      'خوزستان',
      'اهواز',
      'زن یا مرد',
      'عادی',
      'توضیحات اختیاری — قبل از بارگذاری این ردیف مثال را پاک کنید'
    ]);
  }

  const wsMain = XLSX.utils.aoa_to_sheet(dataRows);
  wsMain['!cols'] = BULK_RECRUITMENT_TEMPLATE_COL_WIDTHS;
  wsMain['!views'] = [{ rightToLeft: true }];

  // Guide Sheet
  const guideRows: (string | number)[][] = [
    ['راهنمای تکمیل فایل اکسل درخواست‌های جذب'],
    ['۱. ستون‌های دارای علامت (*) برای درخواست‌های فرایند جذب (۴ شیوه اصلی) الزامی هستند.'],
    ['۲. ستون‌های «راهنما» صرفاً جهت سهولت بررسی کاربر هستند و هنگام بارگذاری، اطلاعات اصلی از روی «شماره سمت» در سامانه تطبیق داده می‌شوند.'],
    ['۳. اگر ردیفی فقط دارای برنامه‌های درون‌شرکتی باشد (خارج از ۴ شیوه اصلی)، در آرشیو برنامه‌های درون‌شرکتی ذخیره می‌شود و وارد کارتابل تایید نمی‌شود.'],
    ['۴. برای شیوه «جذب نخبگان»، حداقل مقطع تحصیلی پیشنهادی باید «کارشناسی» یا بالاتر باشد.'],
    ['۵. می‌توانید در ستون «رشته پیشنهادی» هم عنوان دقیق رشته و هم کد عددی آن را (مطابق لیست پایین) وارد کنید.'],
    [''],
    ['شیوه‌های جذب مجاز (ستون‌های شیوه جذب ۱ تا ۳)', 'نوع ثبت در سامانه'],
    ...RECRUITMENT_PLANS.map(plan => [
      plan,
      isRestrictedRecruitmentPlan(plan)
        ? 'ورود به چرخه تایید سه‌مرحله‌ای'
        : 'آرشیو برنامه درون‌شرکتی (بدون تایید سه‌مرحله‌ای)'
    ]),
    [''],
    ['مقاطع تحصیلی مجاز برای درخواست جذب'],
    ...MIN_PROPOSED_DEGREES.map(deg => [deg]),
    [''],
    ['جنسیت‌های مجاز'],
    ['مرد'],
    ['زن'],
    ['زن یا مرد'],
    [''],
    ['استان‌های مجاز'],
    ...IRAN_PROVINCES.map(prov => [prov]),
    [''],
    ['کد رشته', 'عنوان رشته تحصیلی مصوب'],
    ...ALL_PREDEFINED_FIELDS_OF_STUDY.map(f => [f.code, f.title])
  ];

  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 62 }, { wch: 46 }];
  wsGuide['!views'] = [{ rightToLeft: true }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'درخواست‌های_جذب');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'راهنمای_تکمیل');

  const suffix = fileLabel ? `_${fileLabel}` : prefillEligible ? '_سمتهای_بلاتصدی_مجاز' : '_خام';
  XLSX.writeFile(wb, `الگوی_درخواست_جذب${suffix}.xlsx`);
  recordUsageDownload(
    prefillEligible ? 'دانلود الگوی درخواست جذب (دارای سمت‌های مجاز)' : 'دانلود الگوی خام درخواست جذب',
    `${eligiblePositions.length} سمت`
  );

  return eligiblePositions.length;
}

const STRICT_COL_INDEX = {
  positionNumber: 0,
  positionTitle: 1,
  company: 2,
  management: 3,
  grade: 4,
  plan1: 5,
  plan2: 6,
  plan3: 7,
  degree: 8,
  field1: 9,
  field2: 10,
  field3: 11,
  province: 12,
  city: 13,
  gender: 14,
  priority: 15,
  notes: 16
} as const;

export async function parseBulkRecruitmentExcel(
  file: File,
  context: {
    positions: Position[];
    currentUser: User;
  }
): Promise<ParsedBulkRecruitmentResult> {
  const { positions, currentUser } = context;
  const scopedCompany =
    currentUser.role === 'manager' && currentUser.company ? currentUser.company : undefined;

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const sheetName =
    workbook.SheetNames.find(n => n.includes('درخواست')) || workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('هیچ کاربرگی در فایل اکسل یافت نشد.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false
  });

  if (rawRows.length === 0) {
    throw new Error('فایل اکسل خالی است.');
  }

  const headerRowIdx = 0;
  const headerValidationError = validateStrictTemplateHeaders(rawRows[headerRowIdx]);
  if (headerValidationError) {
    throw new Error(headerValidationError);
  }

  if (rawRows.length < 2) {
    throw new Error('فایل اکسل ردیف داده‌ای برای بارگذاری ندارد.');
  }

  const colMap = STRICT_COL_INDEX;

  // Build position lookup within user scope
  const posByNormalizedNum = new Map<string, Position>();
  const posByRawNum = new Map<string, Position>();
  for (const p of positions) {
    if (!isCompanyInScope(p.company, scopedCompany)) continue;
    const rawKey = toEnglishDigits((p.positionNumber || '').trim()).replace(/\s+/g, '');
    const normKey = normalizePosNumKey(p.positionNumber || '');
    if (rawKey && !posByRawNum.has(rawKey)) posByRawNum.set(rawKey, p);
    if (normKey && !posByNormalizedNum.has(normKey)) posByNormalizedNum.set(normKey, p);
  }

  const orgUnitCounts = buildOrgUnitPositionCountMap(positions);
  const seenPosKeys = new Set<string>();

  const validRows: ValidBulkRecruitmentRow[] = [];
  const errorRows: BulkRecruitmentErrorRow[] = [];
  let workflowCount = 0;
  let internalPlanCount = 0;
  let warningCount = 0;
  let totalDataRows = 0;

  for (let i = headerRowIdx + 1; i < rawRows.length; i += 1) {
    const row = rawRows[i];
    if (!row || row.every(c => cleanCell(c) === '')) continue;

    const rawPosNum = cleanCell(row[colMap.positionNumber]);
    const rawTitle = colMap.positionTitle !== undefined ? cleanCell(row[colMap.positionTitle]) : '';
    const rawPlan1 = cleanCell(row[colMap.plan1]);
    const rawPlan2 = colMap.plan2 !== undefined ? cleanCell(row[colMap.plan2]) : '';
    const rawPlan3 = colMap.plan3 !== undefined ? cleanCell(row[colMap.plan3]) : '';
    const rawDegree = colMap.degree !== undefined ? cleanCell(row[colMap.degree]) : '';
    const rawField1 = colMap.field1 !== undefined ? cleanCell(row[colMap.field1]) : '';
    const rawField2 = colMap.field2 !== undefined ? cleanCell(row[colMap.field2]) : '';
    const rawField3 = colMap.field3 !== undefined ? cleanCell(row[colMap.field3]) : '';
    const rawProvince = colMap.province !== undefined ? cleanCell(row[colMap.province]) : '';
    const rawCity = colMap.city !== undefined ? cleanCell(row[colMap.city]) : '';
    const rawGender = colMap.gender !== undefined ? cleanCell(row[colMap.gender]) : '';
    const rawPriority = colMap.priority !== undefined ? cleanCell(row[colMap.priority]) : '';
    const rawNotes = colMap.notes !== undefined ? cleanCell(row[colMap.notes]) : '';

    // Skip unfilled pre-populated rows where user hasn't entered any recruitment plan
    if (!rawPlan1 && !rawPlan2 && !rawPlan3) {
      continue;
    }

    // Skip example row if left intact
    if (rawPosNum.includes('مثال')) {
      continue;
    }

    totalDataRows += 1;
    const rowNumber = i + 1;
    const reasons: string[] = [];
    const warnings: string[] = [];

    if (!rawPosNum) {
      errorRows.push({
        rowNumber,
        positionNumber: '—',
        positionTitle: rawTitle,
        reasons: ['شماره سمت خالی است.']
      });
      continue;
    }

    const rawKey = toEnglishDigits(rawPosNum).replace(/\s+/g, '');
    const normKey = normalizePosNumKey(rawPosNum);
    const matchedPos = posByRawNum.get(rawKey) || posByNormalizedNum.get(normKey);

    if (!matchedPos) {
      errorRows.push({
        rowNumber,
        positionNumber: rawPosNum,
        positionTitle: rawTitle,
        reasons: ['شماره سمت در داده‌های مجاز شرکت شما یافت نشد.']
      });
      continue;
    }

    const dedupeKey = `${matchedPos.company}::${matchedPos.positionNumber}`;
    if (seenPosKeys.has(dedupeKey)) {
      errorRows.push({
        rowNumber,
        positionNumber: matchedPos.positionNumber,
        positionTitle: matchedPos.title,
        reasons: ['شماره سمت در همین فایل اکسل بیش از یک‌بار تکرار شده است.']
      });
      continue;
    }
    seenPosKeys.add(dedupeKey);

    if (matchedPos.occupancyStatus === 'دارای شاغل') {
      reasons.push(
        `این سمت دارای شاغل است${matchedPos.occupantName ? ` (${matchedPos.occupantName})` : ''} و امکان ثبت درخواست جذب ندارد.`
      );
    }

    // Resolve recruitment plans (1..3)
    const plans: RecruitmentPlan[] = [];
    [
      { label: 'شیوه جذب اولویت ۱', val: rawPlan1 },
      { label: 'شیوه جذب اولویت ۲', val: rawPlan2 },
      { label: 'شیوه جذب اولویت ۳', val: rawPlan3 }
    ].forEach(({ label, val }) => {
      if (!val) return;
      const resolved = resolveRecruitmentPlan(val);
      if (!resolved) {
        reasons.push(`مقدار «${val}» در ستون ${label} معتبر نیست.`);
      } else if (!plans.includes(resolved)) {
        plans.push(resolved);
      }
    });

    if (plans.length === 0) {
      reasons.push('حداقل یک شیوه جذب معتبر باید وارد شود.');
    }

    // Eligibility checks
    const eligibility = evaluateRecruitmentEligibility(matchedPos, orgUnitCounts);
    const blockMsg = getRestrictedPlanBlockMessage(eligibility, plans);
    if (blockMsg) {
      reasons.push(blockMsg);
    }

    const isWorkflow = plans.some(p => isRestrictedRecruitmentPlan(p));
    const isEliteRequest = plans.includes('جذب نخبگان');

    // Degree validation
    let proposedDegree: DegreeLevel | undefined;
    if (rawDegree) {
      const parsedDeg = resolveProposedDegree(rawDegree);
      if (!parsedDeg) {
        reasons.push(`مقطع تحصیلی «${rawDegree}» معتبر نیست.`);
      } else if (isWorkflow && !MIN_PROPOSED_DEGREES.includes(parsedDeg)) {
        reasons.push('مقطع تحصیلی پیشنهادی نباید کمتر از کاردانی باشد.');
      } else if (isEliteRequest && parsedDeg === 'کاردانی') {
        reasons.push('برای شیوه «جذب نخبگان»، حداقل مقطع تحصیلی پیشنهادی باید کارشناسی باشد.');
      } else {
        proposedDegree = parsedDeg;
      }
    } else if (isWorkflow) {
      reasons.push('مقطع تحصیلی پیشنهادی برای فرایند جذب الزامی است.');
    }

    // Field of study 1..3 validation
    const f1 = rawField1 ? resolveFieldOfStudy(rawField1) : null;
    const f2 = rawField2 ? resolveFieldOfStudy(rawField2) : null;
    const f3 = rawField3 ? resolveFieldOfStudy(rawField3) : null;

    if (isWorkflow && !rawField1) {
      reasons.push('رشته تحصیلی پیشنهادی ۱ برای فرایند جذب الزامی است.');
    } else if (rawField1 && !f1) {
      reasons.push(`رشته پیشنهادی ۱ («${rawField1}») در فهرست رشته‌های مصوب یافت نشد.`);
    }
    if (rawField2 && !f2) {
      reasons.push(`رشته پیشنهادی ۲ («${rawField2}») در فهرست رشته‌های مصوب یافت نشد.`);
    }
    if (rawField3 && !f3) {
      reasons.push(`رشته پیشنهادی ۳ («${rawField3}») در فهرست رشته‌های مصوب یافت نشد.`);
    }

    // Location & gender
    let serviceProvince: string | undefined;
    if (rawProvince) {
      const normProv = normalizeIranProvince(rawProvince);
      const validProv = IRAN_PROVINCES.find(
        p => normalizeForSearch(p, true) === normalizeForSearch(normProv, true)
      );
      if (!validProv) {
        reasons.push(`استان محل خدمت «${rawProvince}» معتبر نیست.`);
      } else {
        serviceProvince = validProv;
      }
    } else if (isWorkflow) {
      reasons.push('استان محل خدمت برای فرایند جذب الزامی است.');
    }

    const serviceCity = rawCity || undefined;
    if (isWorkflow && !serviceCity) {
      reasons.push('شهر / شهرستان محل خدمت برای فرایند جذب الزامی است.');
    }

    let desiredGender: GenderRequirement | undefined;
    if (rawGender) {
      const parsedGender = resolveGenderRequirement(rawGender);
      if (!parsedGender) {
        reasons.push(`جنسیت مورد نظر «${rawGender}» معتبر نیست (مجاز: مرد، زن، زن یا مرد).`);
      } else {
        desiredGender = parsedGender;
      }
    } else if (isWorkflow) {
      reasons.push('جنسیت مورد نظر برای فرایند جذب الزامی است.');
    }

    // Check existing workflow state
    const alreadyBeyondStage1 =
      matchedPos.requestStatus === 'تایید مدیر منابع انسانی' ||
      matchedPos.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
      matchedPos.requestStatus === 'در حال اجرای فرایند جذب' ||
      matchedPos.requestStatus === 'تکمیل جذب' ||
      matchedPos.requestStatus === 'درخواست حذف از نیاز جذب';

    if (alreadyBeyondStage1) {
      reasons.push(
        `این سمت هم‌اکنون در وضعیت «${matchedPos.requestStatus}» قرار دارد و از طریق فایل اکسل قابل بازنویسی نیست.`
      );
    }

    const willOverwriteExisting =
      matchedPos.requestStatus !== 'بدون درخواست' && !alreadyBeyondStage1;
    if (willOverwriteExisting) {
      warnings.push(
        `درخواست قبلی با وضعیت «${matchedPos.requestStatus}» به‌روزرسانی می‌شود.`
      );
    }

    if (reasons.length > 0) {
      errorRows.push({
        rowNumber,
        positionNumber: matchedPos.positionNumber,
        positionTitle: matchedPos.title,
        reasons
      });
      continue;
    }

    if (isWorkflow) workflowCount += 1;
    else internalPlanCount += 1;
    if (warnings.length > 0) warningCount += 1;

    validRows.push({
      rowNumber,
      positionId: matchedPos.id,
      positionNumber: matchedPos.positionNumber,
      positionTitle: matchedPos.title,
      company: matchedPos.company,
      management: matchedPos.management,
      recordKind: isWorkflow ? 'workflow' : 'internal_plan',
      recruitmentPlans: plans,
      proposedDegreeLevel: proposedDegree,
      proposedFieldOfStudy1: f1?.title,
      proposedFieldOfStudyCode1: f1?.code,
      proposedFieldOfStudy2: f2?.title,
      proposedFieldOfStudyCode2: f2?.code,
      proposedFieldOfStudy3: f3?.title,
      proposedFieldOfStudyCode3: f3?.code,
      serviceProvince,
      serviceCity,
      desiredGender,
      priority: resolvePriority(rawPriority),
      notes: rawNotes,
      willOverwriteExisting,
      existingRequestStatus: matchedPos.requestStatus,
      warnings
    });
  }

  if (totalDataRows === 0) {
    throw new Error(
      'هیچ ردیف تکمیل‌شده‌ای (دارای شیوه جذب) در فایل اکسل یافت نشد. لطفاً حداقل ستون «شیوه جذب اولویت ۱» را برای سمت‌های مورد نظر تکمیل کنید.'
    );
  }

  return {
    fileName: file.name,
    sheetName,
    totalRows: totalDataRows,
    validRows,
    errorRows,
    workflowCount,
    internalPlanCount,
    warningCount
  };
}

export function exportBulkValidationErrorsCsv(errorRows: BulkRecruitmentErrorRow[]): void {
  const headers = ['شماره ردیف در اکسل', 'شماره سمت', 'عنوان سمت', 'دلایل خطا'];
  const escapeCsv = (val?: string | number | null) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (str.includes(',') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = errorRows.map(err =>
    [
      toPersianDigits(err.rowNumber),
      err.positionNumber,
      err.positionTitle || '',
      err.reasons.join(' | ')
    ]
      .map(escapeCsv)
      .join(',')
  );
  const csvContent = `\uFEFF${headers.map(escapeCsv).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'گزارش_خطاهای_بارگذاری_درخواست_جذب.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  recordUsageDownload('دانلود گزارش خطاهای بارگذاری درخواست جذب', `${errorRows.length} ردیف`);
}
