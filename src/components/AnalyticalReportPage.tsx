import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportActionsMenu } from './ExportActionsMenu';
import {
  canUserAccessCompany,
  getUserAccessibleCompanies,
  getUserScopeLabel
} from '../utils/approvalWorkflow';
import {
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileText,
  Filter,
  GitBranch,
  GraduationCap,
  Layers,
  MapPin,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  UserCheck,
  Users,
  AlertTriangle,
  X
} from 'lucide-react';
import { AnalyticalReportChartsSection } from './AnalyticalReportChartsSection';
import {
  AnalyticalInformalWorkforceReportSection,
  AnalyticalVacantWaitingReportSection,
  computeInformalWorkforceReportStats,
  computeVacantAndWaitingReportStats
} from './AnalyticalReportExtraSections';
import { GradeCrossMatrix } from './GradeCrossMatrix';
import { useApp } from '../context/AppContext';
import {
  COMPANIES,
  CompanyCode,
  DegreeLevel,
  EMPLOYMENT_TYPES,
  EmploymentType,
  HIRING_TYPES,
  InformalWorkforceEntry,
  IRAN_PROVINCES,
  OIL_JOB_FAMILIES,
  OIL_POSITION_GRADES,
  ALL_GRADE_ORDER,
  MISSING_DATA_LABEL,
  NO_POSITION_GRADE_LABEL,
  NO_POSITION_GRADE_FILTER_VALUE,
  Position,
  WaitingForPositionEntry
} from '../types';
import {
  loadInformalEntriesFromDb,
  loadWaitingEntriesFromDb
} from '../utils/positionsStorage';
import {
  calculateExactAgeFromBirthDate,
  comparePositionGrades,
  formatPositionGrade,
  getTodayJalaliParts,
  getTodayPersianDate,
  hasEffectiveRetirementDeferral,
  isPositionNearRetirement,
  matchesNormalizedSearch,
  normalizePersonnelCodeKey,
  normalizePositionGrade,
  parsePersianDateParts,
  toEnglishDigits,
  toPersianDigits
} from '../utils/formatters';
import {
  buildPostTypeNameMap,
  formatPostTypeDisplayLabel,
  getPostTypeCodesFromPositions
} from '../utils/postTypeHelpers';
import { getFieldCode, getFieldTitle } from '../data/fieldsOfStudy';

const ORDERED_DEGREES: DegreeLevel[] = ['زیر دیپلم', 'دیپلم', 'کاردانی', 'کارشناسی', 'کارشناسی ارشد', 'دکتری'];
const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

type AgeBucketKey = 'UNDER_30' | '30_39' | '40_49' | '50_59' | '60_PLUS' | 'MISSING';
type ServiceBucketKey = 'UNDER_5' | '5_10' | '11_20' | '21_29' | '30_PLUS' | 'MISSING';

const AGE_BUCKET_OPTIONS: { key: AgeBucketKey; label: string }[] = [
  { key: 'UNDER_30', label: 'زیر ۳۰ سال' },
  { key: '30_39', label: '۳۰ تا ۳۹ سال' },
  { key: '40_49', label: '۴۰ تا ۴۹ سال' },
  { key: '50_59', label: '۵۰ تا ۵۹ سال' },
  { key: '60_PLUS', label: '۶۰ سال و بالاتر' }
];

const AGE_BUCKET_LABELS: Record<AgeBucketKey, string> = {
  UNDER_30: 'زیر ۳۰ سال',
  '30_39': '۳۰ تا ۳۹ سال',
  '40_49': '۴۰ تا ۴۹ سال',
  '50_59': '۵۰ تا ۵۹ سال',
  '60_PLUS': '۶۰ سال و بالاتر',
  MISSING: MISSING_DATA_LABEL
};

const SERVICE_BUCKET_OPTIONS: { key: ServiceBucketKey; label: string }[] = [
  { key: 'UNDER_5', label: 'کمتر از ۵ سال' },
  { key: '5_10', label: '۵ تا ۱۰ سال' },
  { key: '11_20', label: '۱۱ تا ۲۰ سال' },
  { key: '21_29', label: '۲۱ تا ۲۹ سال' },
  { key: '30_PLUS', label: '۳۰ سال و بالاتر' }
];

const SERVICE_BUCKET_LABELS: Record<ServiceBucketKey, string> = {
  UNDER_5: 'کمتر از ۵ سال',
  '5_10': '۵ تا ۱۰ سال',
  '11_20': '۱۱ تا ۲۰ سال',
  '21_29': '۲۱ تا ۲۹ سال',
  '30_PLUS': '۳۰ سال و بالاتر',
  MISSING: MISSING_DATA_LABEL
};

const FEMALE_NAME_KEYWORDS = [
  'خانم', 'سارا', 'مریم', 'زهرا', 'فاطمه', 'سمیه', 'نازنین',
  'لیلا', 'نگار', 'شیما', 'مینا', 'الهام', 'نیلوفر', 'مهسا', 'پریسا', 'نرگس'
];
const MALE_NAME_KEYWORDS = [
  'آقای', 'رضا', 'علی', 'حسین', 'حسن', 'محمد', 'داود', 'کامران',
  'آرین', 'مهدی', 'سعید', 'امیر', 'حمید', 'محسن', 'احمد', 'جواد'
];

function getCurrentJalaliYear(): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric' }).format(
      new Date()
    );
    const parsed = parseInt(toEnglishDigits(formatted).replace(/\D/g, ''), 10);
    if (!Number.isNaN(parsed) && parsed >= 1380 && parsed <= 1450) {
      return parsed;
    }
  } catch {
    // Fallback if Persian calendar locale is unavailable
  }
  return 1405;
}

const EXTRA_DISPLAY_EMPLOYMENT_TYPES = [
  'کارگری- قرارداد مدت موقت',
  'کارگری- پیمانکاری'
] as const;

function normalizeReportEmploymentType(value: string): string {
  const compact = value
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\s\-–—_]+/g, '');
  if (compact.includes('کارگر') && compact.includes('مدتموقت')) {
    return 'کارگری- قرارداد مدت موقت';
  }
  if (compact.includes('کارگر') && compact.includes('پیمانکاری')) {
    return 'کارگری- پیمانکاری';
  }
  return value;
}

function getReportEmploymentType(pos: Position, isUsingRealData: boolean): string {
  const raw = (pos.employmentType || '').trim();
  if (raw) {
    return normalizeReportEmploymentType(raw);
  }
  if (isUsingRealData) {
    return MISSING_DATA_LABEL;
  }
  const name = pos.occupantName || '';
  if (name.includes('کارگر') && name.includes('مدت موقت')) return 'کارگری- قرارداد مدت موقت';
  if (name.includes('کارگر') && name.includes('پیمانکاری')) return 'کارگری- پیمانکاری';
  if (name.includes('کارگر')) return 'کارگر (رسمی)';
  if (name.includes('پیمانی')) return 'پیمانی';
  if (name.includes('مدت موقت')) return 'قرارداد مدت موقت';
  if (name.includes('مدت معین')) return 'قرارداد مدت معین';
  if (name.includes('پیمانکاری')) return 'پیمانکاری';
  return 'رسمی';
}

function getReportHiringType(pos: Position, isUsingRealData: boolean): string {
  const raw = (pos.generalRecruitmentType || '').trim();
  if (raw) return raw;
  if (pos.veteranConversionLicense) return 'تبدیل وضعیت ایثارگران';
  if (isUsingRealData) return MISSING_DATA_LABEL;
  const emp = getReportEmploymentType(pos, isUsingRealData);
  if (emp === 'قرارداد مدت معین' || emp === 'قرارداد مدت موقت') {
    return 'قرارداد مدت معین / خرید خدمت';
  }
  return 'آزمون استخدامی';
}

function isStandardReportDegree(deg?: string | null): deg is DegreeLevel {
  return Boolean(deg && (ORDERED_DEGREES as readonly string[]).includes(deg));
}

function getCrossTabDegreeLabel(deg?: string | null): string {
  if (isStandardReportDegree(deg)) return deg;
  return MISSING_DATA_LABEL;
}

function getOccupantGender(
  pos: Position,
  isUsingRealData = false
): 'مرد' | 'زن' | typeof MISSING_DATA_LABEL {
  if (pos.occupantGender === 'مرد' || pos.occupantGender === 'زن') {
    return pos.occupantGender;
  }
  if (!isUsingRealData) {
    const name = pos.occupantName || '';
    if (FEMALE_NAME_KEYWORDS.some(k => name.includes(k))) return 'زن';
    if (MALE_NAME_KEYWORDS.some(k => name.includes(k))) return 'مرد';
  }
  if (pos.genderRequirement === 'زن') return 'زن';
  if (pos.genderRequirement === 'مرد') return 'مرد';
  return MISSING_DATA_LABEL;
}

function getOccupantAge(
  pos: Position,
  refDate: { year: number; month: number; day: number }
): number | null {
  if (pos.occupancyStatus !== 'دارای شاغل' || !pos.occupantBirthDate) return null;
  return calculateExactAgeFromBirthDate(pos.occupantBirthDate, refDate);
}

function getAgeBucket(age: number | null): AgeBucketKey {
  if (age === null) return 'MISSING';
  if (age < 30) return 'UNDER_30';
  if (age <= 39) return '30_39';
  if (age <= 49) return '40_49';
  if (age <= 59) return '50_59';
  return '60_PLUS';
}

function getOccupantServiceYears(pos: Position, currentJalaliYear: number): number | null {
  if (pos.occupancyStatus !== 'دارای شاغل') return null;
  if (
    typeof pos.occupantServiceYears === 'number' &&
    Number.isFinite(pos.occupantServiceYears) &&
    pos.occupantServiceYears >= 0 &&
    pos.occupantServiceYears <= 60
  ) {
    return Math.round(pos.occupantServiceYears);
  }
  if (pos.occupantHireDate) {
    const eng = toEnglishDigits(pos.occupantHireDate);
    const match = eng.match(/\b(13\d{2}|14\d{2})\b/);
    if (match) {
      const hireYear = parseInt(match[1], 10);
      if (hireYear >= 1340 && hireYear <= currentJalaliYear) {
        return currentJalaliYear - hireYear;
      }
    }
  }
  return null;
}

function getServiceBucket(years: number | null): ServiceBucketKey {
  if (years === null) return 'MISSING';
  if (years < 5) return 'UNDER_5';
  if (years <= 10) return '5_10';
  if (years <= 20) return '11_20';
  if (years <= 29) return '21_29';
  return '30_PLUS';
}

type SpecialConditionFilter =
  | 'NEAR_RETIREMENT'
  | 'DEFERRED_RETIREMENT'
  | 'VETERAN_CONVERSION'
  | 'ORG_BLOCKED'
  | 'ACTIVE_REQUEST'
  | 'KEY_POSITION';

type OccupancyFilterValue = 'دارای شاغل' | 'بلاتصدی';

type CrossTabAxisMode =
  | 'grade_vs_personal'
  | 'degree_vs_occupant_degree'
  | 'family_vs_company'
  | 'grade_vs_occupant_degree'
  | 'employment_vs_occupant_degree'
  | 'hiring_type_vs_occupant_degree'
  | 'age_vs_service'
  | 'gender_vs_degree';

interface ReportFilterState {
  companies: CompanyCode[];
  managements: string[];
  jobFamilies: string[];
  jobSubFamilies: string[];
  positionGrades: string[];
  personalGrades: string[];
  positionDegrees: DegreeLevel[];
  occupantDegrees: DegreeLevel[];
  occupancyStatuses: OccupancyFilterValue[];
  occupantGenders: string[];
  occupantAgeGroups: AgeBucketKey[];
  occupantServiceGroups: ServiceBucketKey[];
  employmentTypes: string[];
  generalRecruitmentTypes: string[];
  postTypes: string[];
  provinces: string[];
  specialConditions: SpecialConditionFilter[];
}

interface ReportSectionsConfig {
  narrative: boolean;
  visualCharts: boolean;
  gradeBalance: boolean;
  degreeBalance: boolean;
  crossTab: boolean;
  companyBreakdown: boolean;
  vacantWaiting: boolean;
  informalWorkforce: boolean;
  detailTable: boolean;
}

const DEFAULT_FILTERS: ReportFilterState = {
  companies: [],
  managements: [],
  jobFamilies: [],
  jobSubFamilies: [],
  positionGrades: [],
  personalGrades: [],
  positionDegrees: [],
  occupantDegrees: [],
  occupancyStatuses: [],
  occupantGenders: [],
  occupantAgeGroups: [],
  occupantServiceGroups: [],
  employmentTypes: [],
  generalRecruitmentTypes: [],
  postTypes: [],
  provinces: [],
  specialConditions: []
};

const DEFAULT_SECTIONS: ReportSectionsConfig = {
  narrative: true,
  visualCharts: true,
  gradeBalance: true,
  degreeBalance: true,
  crossTab: true,
  companyBreakdown: true,
  vacantWaiting: true,
  informalWorkforce: true,
  detailTable: true
};

const GRADE_RANK = new Map<string, number>(
  ALL_GRADE_ORDER.map((g, idx) => [g, idx])
);

const DEGREE_RANK = new Map<DegreeLevel, number>(
  ORDERED_DEGREES.map((d, idx) => [d, idx])
);

function resolveValidPersonalGrade(pos: Position): string {
  const direct = normalizePositionGrade(pos.occupantPersonalGrade);
  return direct && GRADE_RANK.has(direct) ? direct : '';
}

function getGradeMatchStatus(pos: Position): 'match' | 'personal_higher' | 'personal_lower' | 'unknown' {
  const perG = resolveValidPersonalGrade(pos);
  if (pos.occupancyStatus !== 'دارای شاغل' && !perG) return 'unknown';
  const posG = normalizePositionGrade(pos.grade);
  const posRank = GRADE_RANK.get(posG);
  const perRank = GRADE_RANK.get(perG);
  if (posRank === undefined || perRank === undefined) return 'unknown';
  if (perRank === posRank) return 'match';
  return perRank > posRank ? 'personal_higher' : 'personal_lower';
}

function getDegreeMatchStatus(pos: Position): 'match' | 'occupant_higher' | 'occupant_lower' | 'unknown' {
  if (pos.occupancyStatus !== 'دارای شاغل' || !pos.occupantDegreeLevel || !pos.degreeLevel) return 'unknown';
  const posRank = DEGREE_RANK.get(pos.degreeLevel as DegreeLevel);
  const occRank = DEGREE_RANK.get(pos.occupantDegreeLevel as DegreeLevel);
  if (posRank === undefined || occRank === undefined) return 'unknown';
  if (occRank === posRank) return 'match';
  return occRank > posRank ? 'occupant_higher' : 'occupant_lower';
}

const INVALID_EDU_VALUES = new Set([
  '',
  '-',
  '--',
  '—',
  '–',
  'فاقد اطلاعات',
  'فاقد اطلاعات لازم',
  'فاقد جایگزین',
  'نامشخص',
  'بدون اطلاعات',
  'ثبت نشده',
  'ندارد',
  'null',
  'n/a'
]);

function normalizeEduText(value?: string): string {
  return (value || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ');
}

function getExtendedDegreeRank(deg?: string): number | undefined {
  const norm = normalizeEduText(deg);
  if (!norm || INVALID_EDU_VALUES.has(norm)) return undefined;
  const direct = DEGREE_RANK.get(norm as DegreeLevel);
  if (direct !== undefined) return direct;
  if (
    norm === 'دکترای غیر پزشکی' ||
    norm === 'دکترای درمان' ||
    norm === 'دکترای تخصصی درمان' ||
    norm.includes('دکترا') ||
    norm.includes('دکتری')
  ) {
    return DEGREE_RANK.get('دکتری');
  }
  return undefined;
}

type DegreeQualStatus =
  | 'exact_base'
  | 'higher_than_base'
  | 'match_alt'
  | 'mismatch'
  | 'unknown';

function getDegreeQualStatus(pos: Position): DegreeQualStatus {
  if (pos.occupancyStatus !== 'دارای شاغل') return 'unknown';
  const occRank = getExtendedDegreeRank(pos.occupantDegreeLevel);
  const baseRank = getExtendedDegreeRank(pos.degreeLevel);
  if (occRank === undefined || baseRank === undefined) return 'unknown';
  if (occRank === baseRank) return 'exact_base';
  if (occRank > baseRank) return 'higher_than_base';
  const altRank = getExtendedDegreeRank(pos.alternativeDegreeLevel);
  if (altRank !== undefined && occRank >= altRank) return 'match_alt';
  return 'mismatch';
}

type FieldMatchStatus =
  | 'exact_base'
  | 'exact_alt'
  | 'related_base'
  | 'related_alt'
  | 'unrelated'
  | 'unknown';

interface NormalizedFieldRef {
  code: string;
  normTitle: string;
  core: string;
  isAllTracks: boolean;
  isNonEngineering: boolean;
  tokens: string[];
  groups: Set<string>;
}

const NON_ENGINEERING_KEYWORDS = ['حقوق', 'اقتصاد', 'مدیریت', 'فقه', 'تربیتی', 'روانشناسی'];

const FIELD_STOP_WORDS = new Set([
  'مهندسی', 'علوم', 'مدیریت', 'گرایش', 'کلیه', 'تمامی', 'همه', 'و', 'در', 'از', 'با', 'به',
  'های', 'ها', 'رشته', 'تخصصی', 'عمومی', 'کاربردی', 'نفت', 'گاز', 'انرژی', 'بین', 'الملل', 'ایران'
]);

const FIELD_DISCIPLINE_GROUPS: Array<{ key: string; engineeringOnly?: boolean; patterns: string[] }> = [
  { key: 'petroleum', engineeringOnly: true, patterns: ['مهندسی نفت', 'مخازن', 'حفاری', 'بهره برداری', 'اکتشاف'] },
  { key: 'chemical', engineeringOnly: true, patterns: ['مهندسی شیمی', 'پالایش', 'پتروشیمی', 'صنایع شیمیایی', 'پلیمر', 'کاتالیست', 'فرآورش', 'فراورش', 'صنایع گاز'] },
  { key: 'pure_chem', patterns: ['شیمی تجزیه', 'شیمی محض', 'شیمی معدنی', 'شیمی کاربردی', 'شیمی محیط زیست'] },
  { key: 'mechanical', engineeringOnly: true, patterns: ['مکانیک', 'تاسیسات', 'خطوط انتقال', 'تبدیل انرژی', 'ساخت و تولید', 'طراحی کاربردی', 'بازرسی فنی', 'هوافضا'] },
  { key: 'electrical', engineeringOnly: true, patterns: ['برق', 'الکترونیک', 'مخابرات', 'قدرت', 'مکاترونیک'] },
  { key: 'control', engineeringOnly: true, patterns: ['ابزار دقیق', 'ابزاردقیق', 'کنترل', 'میترینگ', 'مکاترونیک'] },
  { key: 'civil', engineeringOnly: true, patterns: ['عمران', 'سازه', 'نقشه برداری', 'راهسازی', 'ژئودزی', 'دریایی', 'کشتی'] },
  { key: 'materials', engineeringOnly: true, patterns: ['مواد', 'متالورژی', 'خوردگی', 'نانو'] },
  { key: 'industrial', engineeringOnly: true, patterns: ['صنایع', 'بهینه سازی سیستم', 'تحلیل سیستم', 'مدیریت پروژه', 'مدیریت سیستم'] },
  { key: 'hse', patterns: ['بهداشت', 'ایمنی', 'محیط زیست', 'hse', 'بحران', 'سوانح'] },
  { key: 'it', patterns: ['کامپیوتر', 'فناوری اطلاعات', 'نرم افزار', 'سخت افزار', 'شبکه', 'امنیت اطلاعات', 'سایبری'] },
  { key: 'geo', engineeringOnly: true, patterns: ['زمین شناسی', 'ژئوفیزیک', 'پتروفیزیک', 'لرزه شناسی', 'فیزیک زمین', 'معدن'] },
  { key: 'energy', engineeringOnly: true, patterns: ['مهندسی انرژی', 'سیستم های انرژی'] },
  { key: 'management', patterns: ['مدیریت', 'منابع انسانی', 'رفتار سازمانی', 'بازرگانی', 'فرهنگی'] },
  { key: 'economics', patterns: ['اقتصاد', 'مالی', 'بودجه'] },
  { key: 'law', patterns: ['حقوق', 'قرارداد', 'فقه'] }
];

function buildNormalizedFieldRef(rawValue?: string, rawCode?: string): NormalizedFieldRef | null {
  const cleanVal = normalizeEduText(rawValue);
  const cleanCode = normalizeEduText(rawCode);
  const valValid = cleanVal && !INVALID_EDU_VALUES.has(cleanVal);
  const codeValid = cleanCode && !INVALID_EDU_VALUES.has(cleanCode);
  if (!valValid && !codeValid) return null;

  const resolvedCode = codeValid
    ? (getFieldCode(cleanCode) || cleanCode)
    : (getFieldCode(cleanVal) || '');
  const resolvedTitleRaw = valValid
    ? getFieldTitle(cleanVal)
    : (resolvedCode ? getFieldTitle(resolvedCode) : '');
  const normTitle = normalizeEduText(resolvedTitleRaw)
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normTitle && !resolvedCode) return null;

  const isAllTracks = /کلیه\s*گرایش|تمامی\s*گرایش|همه\s*گرایش/.test(normTitle);
  const coreRaw = normTitle.split(/[-–—/]|گرایش/)[0] || normTitle;
  const core = coreRaw.replace(/\s+/g, ' ').trim();
  const isNonEngineering = NON_ENGINEERING_KEYWORDS.some(k => core.includes(k));
  const tokens = normTitle
    .replace(/[-–—/،,]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !FIELD_STOP_WORDS.has(t));

  const groups = new Set<string>();
  for (const grp of FIELD_DISCIPLINE_GROUPS) {
    if (grp.engineeringOnly && isNonEngineering) continue;
    if (grp.patterns.some(pat => normTitle.includes(pat))) {
      groups.add(grp.key);
    }
  }
  return { code: resolvedCode, normTitle, core, isAllTracks, isNonEngineering, tokens, groups };
}

function compareFieldPair(occ: NormalizedFieldRef, req: NormalizedFieldRef): 'exact' | 'related' | 'none' {
  if (occ.code && req.code && occ.code === req.code) return 'exact';
  if (occ.normTitle && req.normTitle && occ.normTitle === req.normTitle) return 'exact';
  if ((req.isAllTracks || occ.isAllTracks) && occ.core && req.core && occ.core === req.core) {
    return 'exact';
  }

  if (occ.core && req.core && occ.core === req.core) return 'related';
  if (
    occ.core &&
    req.core &&
    occ.core.length >= 4 &&
    req.core.length >= 4 &&
    (occ.core.includes(req.core) || req.core.includes(occ.core))
  ) {
    return 'related';
  }

  for (const g of occ.groups) {
    if (req.groups.has(g)) return 'related';
  }

  if (occ.isNonEngineering === req.isNonEngineering && occ.tokens.length > 0 && req.tokens.length > 0) {
    const reqSet = new Set(req.tokens);
    const shared = occ.tokens.filter(t => reqSet.has(t));
    if (shared.length >= 2) return 'related';
    if (shared.length === 1 && (occ.tokens.length === 1 || req.tokens.length === 1)) {
      return 'related';
    }
  }

  return 'none';
}

function getFieldMatchStatus(pos: Position): {
  status: FieldMatchStatus;
  hasOccupantField: boolean;
  hasRequiredField: boolean;
} {
  if (pos.occupancyStatus !== 'دارای شاغل') {
    return { status: 'unknown', hasOccupantField: false, hasRequiredField: false };
  }
  const occRef = buildNormalizedFieldRef(pos.occupantFieldOfStudy, pos.occupantFieldOfStudyCode);
  const baseRefs = [
    buildNormalizedFieldRef(pos.fieldOfStudy1, pos.fieldOfStudyCode1),
    buildNormalizedFieldRef(pos.fieldOfStudy2, pos.fieldOfStudyCode2),
    buildNormalizedFieldRef(pos.fieldOfStudy3, pos.fieldOfStudyCode3)
  ].filter((r): r is NormalizedFieldRef => r !== null);
  const altRefs = [
    buildNormalizedFieldRef(pos.altFieldOfStudy1, pos.altFieldOfStudyCode1),
    buildNormalizedFieldRef(pos.altFieldOfStudy2, pos.altFieldOfStudyCode2),
    buildNormalizedFieldRef(pos.altFieldOfStudy3, pos.altFieldOfStudyCode3)
  ].filter((r): r is NormalizedFieldRef => r !== null);

  const hasOccupantField = Boolean(occRef);
  const hasRequiredField = baseRefs.length > 0 || altRefs.length > 0;
  if (!occRef || !hasRequiredField) {
    return { status: 'unknown', hasOccupantField, hasRequiredField };
  }

  let hasRelatedBase = false;
  for (const req of baseRefs) {
    const cmp = compareFieldPair(occRef, req);
    if (cmp === 'exact') return { status: 'exact_base', hasOccupantField, hasRequiredField };
    if (cmp === 'related') hasRelatedBase = true;
  }

  let hasRelatedAlt = false;
  for (const req of altRefs) {
    const cmp = compareFieldPair(occRef, req);
    if (cmp === 'exact') return { status: 'exact_alt', hasOccupantField, hasRequiredField };
    if (cmp === 'related') hasRelatedAlt = true;
  }

  if (hasRelatedBase) return { status: 'related_base', hasOccupantField, hasRequiredField };
  if (hasRelatedAlt) return { status: 'related_alt', hasOccupantField, hasRequiredField };
  return { status: 'unrelated', hasOccupantField, hasRequiredField };
}

const SUBFAMILY_FIELD_RULES: Array<{ subKeywords: string[]; fieldKeywords: string[] }> = [
  { subKeywords: ['زمین شناسی'], fieldKeywords: ['زمین شناسی', 'پتروفیزیک', 'معدن', 'نفت', 'ژئوفیزیک', 'جغرافیا'] },
  { subKeywords: ['ژئوفیزیک'], fieldKeywords: ['ژئوفیزیک', 'فیزیک زمین', 'لرزه شناسی', 'زمین شناسی', 'پتروفیزیک', 'فیزیک', 'نفت'] },
  { subKeywords: ['مهندسی مخزن', 'مهندسی حفاری', 'مهندسی بهره برداری', 'عملیات حفاری', 'عملیات چاه', 'خدمات حفاری'], fieldKeywords: ['نفت', 'مخازن', 'حفاری', 'بهره برداری', 'اکتشاف', 'پتروفیزیک', 'زمین شناسی', 'شیمی', 'مکانیک', 'معدن'] },
  { subKeywords: ['مهندسی عمران', 'سیویل', 'سازه'], fieldKeywords: ['عمران', 'سازه', 'معماری', 'نقشه برداری', 'راهسازی', 'ژئودزی', 'دریایی', 'خاک', 'زلزله'] },
  { subKeywords: ['مهندسی برق', 'نت برق', 'نگهداری و تعمیرات برق'], fieldKeywords: ['برق', 'الکترونیک', 'قدرت', 'مکاترونیک', 'کنترل', 'ابزار دقیق', 'ابزاردقیق'] },
  { subKeywords: ['ابزاردقیق', 'ابزار دقیق'], fieldKeywords: ['ابزار دقیق', 'ابزاردقیق', 'کنترل', 'میترینگ', 'برق', 'الکترونیک', 'مکاترونیک'] },
  { subKeywords: ['مخابرات'], fieldKeywords: ['مخابرات', 'برق', 'الکترونیک', 'کامپیوتر', 'فناوری اطلاعات', 'شبکه', 'فیبر'] },
  { subKeywords: ['مهندسی مکانیک', 'نگهداری و تعمیرات مکانیک', 'سرپرستی تعمیرات'], fieldKeywords: ['مکانیک', 'ساخت و تولید', 'تبدیل انرژی', 'حرارت', 'سیالات', 'جامدات', 'طراحی کاربردی', 'تاسیسات', 'مکاترونیک', 'هوافضا', 'بازرسی فنی', 'متالورژی', 'مواد', 'جوش'] },
  { subKeywords: ['فرایند', 'فرآیند', 'پالایش نفت', 'پالایش گاز'], fieldKeywords: ['مهندسی شیمی', 'فرآیند', 'فرایند', 'پالایش', 'پتروشیمی', 'گاز', 'پلیمر', 'کاتالیست', 'جداسازی', 'ترمودینامیک', 'نفت', 'شیمی'] },
  { subKeywords: ['آزمایشگاه', 'عملیات شیمیایی'], fieldKeywords: ['شیمی', 'مهندسی شیمی', 'پلیمر', 'کاتالیست', 'آزمایشگاه', 'میکروبیولوژی', 'زیست', 'بیوشیمی', 'نانو'] },
  { subKeywords: ['بازرسی فنی', 'خوردگی'], fieldKeywords: ['بازرسی فنی', 'متالورژی', 'مواد', 'خوردگی', 'مکانیک', 'جوش', 'مهندسی شیمی', 'شیمی', 'عمران', 'نانو'] },
  { subKeywords: ['مهندسی انرژی', 'مدیریت انرژی'], fieldKeywords: ['انرژی', 'مکانیک', 'مهندسی شیمی', 'برق', 'صنایع', 'اقتصاد', 'مدیریت', 'نفت', 'سیستم های انرژی'] },
  { subKeywords: ['بهداشت و درمان', 'پزشکی', 'پیراپزشکی'], fieldKeywords: ['پزشک', 'پزشکی', 'دندانپزشک', 'داروساز', 'داروسازی', 'پرستار', 'پرستاری', 'مامایی', 'پیراپزشک', 'آزمایشگاه', 'رادیولوژی', 'فیزیوتراپی', 'بیهوشی', 'اتاق عمل', 'تغذیه', 'بهداشت', 'روانشناس', 'مدارک پزشکی', 'سلامت', 'درمان', 'فوریت', 'زیست', 'بیوشیمی'] },
  { subKeywords: ['محیط زیست'], fieldKeywords: ['محیط زیست', 'شیمی', 'مهندسی شیمی', 'آب و فاضلاب', 'منابع طبیعی', 'بهداشت', 'زیست', 'میکروبیولوژی', 'کشاورزی', 'انرژی', 'اکولوژی'] },
  { subKeywords: ['ایمنی', 'آتش نشانی', 'بحران', 'پدافند'], fieldKeywords: ['ایمنی', 'hse', 'بهداشت', 'بحران', 'سوانح', 'پدافند', 'صنایع', 'شیمی', 'مکانیک', 'برق', 'عمران', 'آتش', 'محیط زیست', 'امنیت'] },
  { subKeywords: ['بهداشت'], fieldKeywords: ['بهداشت', 'hse', 'ایمنی', 'محیط زیست', 'پزشکی', 'پرستاری', 'ارگونومی', 'زیست'] },
  { subKeywords: ['حقوقی', 'قرارداد', 'شکایات'], fieldKeywords: ['حقوق', 'فقه', 'قضایی', 'قرارداد', 'علوم سیاسی', 'مدیریت قرارداد'] },
  { subKeywords: ['حسابداری', 'حسابرسی', 'مجامع و سهام', 'مالی'], fieldKeywords: ['حسابداری', 'حسابرسی', 'مالی', 'اقتصاد', 'بودجه', 'بانک', 'بیمه', 'بازرگانی', 'مدیریت مالی', 'آمار', 'ریاضی'] },
  { subKeywords: ['فناوری اطلاعات', 'سخت افزاری', 'نرم افزاری', 'فاوا', 'آمار و سیستم'], fieldKeywords: ['کامپیوتر', 'فناوری اطلاعات', 'نرم افزار', 'سخت افزار', 'شبکه', 'امنیت', 'سایبری', 'هوش مصنوعی', 'داده', 'آمار', 'ریاضی', 'برق', 'الکترونیک', 'مخابرات', 'صنایع', 'سیستم های اطلاعات'] },
  { subKeywords: ['سرمایه انسانی', 'منابع انسانی', 'آموزش و توسعه', 'امور کارکنان', 'روابط کار', 'مددکاری', 'طبقه بندی'], fieldKeywords: ['منابع انسانی', 'مدیریت', 'علوم تربیتی', 'روانشناسی', 'مشاوره', 'جامعه شناسی', 'علوم اجتماعی', 'مددکاری', 'حقوق', 'دولتی', 'اداری', 'رفتار سازمانی', 'صنایع', 'آموزش'] },
  { subKeywords: ['بازرگانی', 'بازاریابی', 'فروش', 'کالا', 'مناقصات', 'سفارشات'], fieldKeywords: ['بازرگانی', 'بازاریابی', 'تجارت', 'اقتصاد', 'مدیریت', 'صنایع', 'مالی', 'حسابداری', 'حقوق', 'قرارداد', 'گمرک', 'حمل و نقل', 'لجستیک', 'زنجیره تامین'] },
  { subKeywords: ['پروژه', 'کنترل طرح'], fieldKeywords: ['مدیریت پروژه', 'صنایع', 'عمران', 'مکانیک', 'برق', 'مهندسی شیمی', 'نفت', 'مدیریت', 'اقتصاد', 'سیستم'] },
  { subKeywords: ['بیمه'], fieldKeywords: ['بیمه', 'اقتصاد', 'مدیریت', 'مالی', 'حسابداری', 'حقوق', 'آمار'] },
  { subKeywords: ['کتابداری', 'اسناد فنی'], fieldKeywords: ['کتابداری', 'اطلاع رسانی', 'آرشیو', 'اسناد', 'کامپیوتر', 'مدیریت'] },
  { subKeywords: ['ورزش', 'تربیت بدنی'], fieldKeywords: ['ورزش', 'تربیت بدنی', 'فیزیولوژی ورزشی'] },
  { subKeywords: ['روابط عمومی', 'فرهنگی'], fieldKeywords: ['روابط عمومی', 'ارتباطات', 'رسانه', 'روزنامه نگاری', 'فرهنگی', 'علوم اجتماعی', 'مدیریت', 'ادبیات', 'زبان', 'هنر'] },
  { subKeywords: ['فضای سبز'], fieldKeywords: ['کشاورزی', 'باغبانی', 'فضای سبز', 'محیط زیست', 'منابع طبیعی', 'معماری'] },
  { subKeywords: ['فرودگاهی', 'مراقبت پرواز'], fieldKeywords: ['هوانوردی', 'خلبانی', 'هوافضا', 'مراقبت پرواز', 'الکترونیک', 'مخابرات', 'برق', 'مکانیک'] },
  { subKeywords: ['حراست'], fieldKeywords: ['حقوق', 'امنیت', 'علوم سیاسی', 'مدیریت', 'پدافند', 'کامپیوتر', 'روانشناسی', 'علوم اجتماعی', 'انتظامی'] }
];

const JOB_FAMILY_FIELD_RULES: Record<string, string[]> = {
  '10': ['مدیریت', 'صنایع', 'اقتصاد', 'مالی', 'حسابداری', 'حقوق', 'بازرگانی', 'دولتی', 'اجرایی', 'سیاسی', 'مهندسی', 'نفت', 'شیمی', 'مکانیک', 'برق', 'عمران', 'انرژی', 'کامپیوتر', 'فناوری اطلاعات', 'بهداشت', 'پزشکی', 'منابع انسانی'],
  '12': ['زمین شناسی', 'ژئوفیزیک', 'پتروفیزیک', 'فیزیک زمین', 'لرزه شناسی', 'معدن', 'نفت', 'نقشه برداری', 'جغرافیا', 'سنجش از دور'],
  '14': ['نفت', 'مخازن', 'حفاری', 'بهره برداری', 'اکتشاف', 'شیمی', 'مکانیک', 'معدن', 'پتروفیزیک', 'زمین شناسی', 'ژئوفیزیک', 'انرژی'],
  '16': ['حفاری', 'نفت', 'مخازن', 'بهره برداری', 'مکانیک', 'معدن', 'زمین شناسی', 'ژئوفیزیک', 'شیمی', 'برق', 'ابزار دقیق', 'عمران', 'ایمنی'],
  '18': ['مهندسی', 'مکانیک', 'برق', 'عمران', 'شیمی', 'نفت', 'ابزار', 'کنترل', 'مخابرات', 'متالورژی', 'مواد', 'پلیمر', 'صنایع', 'انرژی', 'معماری', 'نقشه برداری', 'دریایی', 'کشتی', 'بازرسی', 'خوردگی', 'نانو', 'هوافضا', 'مکاترونیک', 'معدن', 'الکترونیک'],
  '22': ['نفت', 'شیمی', 'مکانیک', 'برق', 'ابزار دقیق', 'ابزاردقیق', 'کنترل', 'فرایند', 'فرآیند', 'پالایش', 'پتروشیمی', 'گاز', 'انرژی', 'تاسیسات', 'مخازن', 'حفاری', 'صنایع', 'متالورژی', 'مواد', 'پلیمر', 'دریایی', 'کشتی', 'فیزیک', 'محیط زیست', 'ایمنی', 'مخابرات', 'کامپیوتر', 'خطوط انتقال'],
  '24': ['مکانیک', 'برق', 'ابزار دقیق', 'ابزاردقیق', 'کنترل', 'مخابرات', 'الکترونیک', 'مکاترونیک', 'عمران', 'سازه', 'مواد', 'متالورژی', 'خوردگی', 'بازرسی فنی', 'صنایع', 'تاسیسات', 'جوش', 'هوافضا', 'معماری', 'شیمی', 'نفت', 'کامپیوتر', 'فناوری اطلاعات'],
  '26': ['بهداشت', 'ایمنی', 'محیط زیست', 'hse', 'بحران', 'سوانح', 'پدافند', 'شیمی', 'صنایع', 'آتش', 'پزشکی', 'پرستاری', 'منابع طبیعی', 'آلودگی', 'آب و فاضلاب', 'مکانیک', 'برق', 'عمران', 'زیست', 'ارگونومی', 'میکروبیولوژی'],
  '28': ['صنایع', 'مدیریت', 'اقتصاد', 'مالی', 'حسابداری', 'انرژی', 'آمار', 'ریاضی', 'کامپیوتر', 'فناوری اطلاعات', 'برنامه ریزی', 'معماری', 'شهرسازی', 'نفت', 'شیمی', 'مکانیک', 'برق', 'عمران', 'مهندسی'],
  '32': ['صنایع', 'مدیریت', 'منابع انسانی', 'علوم تربیتی', 'روانشناسی', 'مهندسی', 'اقتصاد', 'آمار', 'ریاضی', 'اداری', 'دولتی', 'حقوق', 'حسابداری'],
  '34': ['اقتصاد', 'بازرگانی', 'تجارت', 'مدیریت', 'بازاریابی', 'حقوق', 'روابط بین الملل', 'علوم سیاسی', 'سیاسی', 'دیپلماسی', 'زبان', 'مترجمی', 'نفت', 'انرژی', 'گاز', 'صنایع', 'مالی', 'گمرک', 'حمل و نقل', 'شیمی', 'پتروشیمی'],
  '36': ['مهندسی', 'شیمی', 'فیزیک', 'ریاضی', 'زیست', 'زمین', 'نفت', 'مواد', 'پلیمر', 'نانو', 'برق', 'مکانیک', 'کامپیوتر', 'فناوری', 'صنایع', 'محیط زیست', 'مدیریت', 'اقتصاد', 'آمار', 'داروسازی'],
  '38': ['منابع انسانی', 'مدیریت', 'علوم تربیتی', 'روانشناسی', 'مشاوره', 'جامعه شناسی', 'علوم اجتماعی', 'مددکاری', 'حقوق', 'اداری', 'دولتی', 'صنایع', 'رفتار سازمانی', 'آمار', 'آموزش', 'رفاه'],
  '42': ['حسابداری', 'مالی', 'اقتصاد', 'بانک', 'بیمه', 'حسابرسی', 'ریاضی', 'آمار', 'بودجه', 'بازرگانی', 'مدیریت', 'صنایع', 'حقوق', 'تجارت'],
  '44': ['حقوق', 'فقه', 'قضایی', 'قرارداد', 'علوم سیاسی', 'مدیریت دولتی', 'الهیات', 'جزا', 'ثبت'],
  '46': ['مدیریت', 'بازرگانی', 'تجارت', 'اقتصاد', 'صنایع', 'مالی', 'حسابداری', 'گمرک', 'حمل و نقل', 'لجستیک', 'زنجیره تامین', 'حقوق', 'قرارداد', 'مهندسی', 'مکانیک', 'برق', 'مواد', 'متالورژی', 'شیمی', 'کامپیوتر', 'فناوری اطلاعات', 'انبار'],
  '48': ['کامپیوتر', 'فناوری اطلاعات', 'نرم افزار', 'سخت افزار', 'شبکه', 'امنیت', 'سایبری', 'هوش مصنوعی', 'داده', 'آمار', 'ریاضی', 'برق', 'الکترونیک', 'مخابرات', 'صنایع', 'مدیریت سیستم', 'سیستم های اطلاعات', 'فیزیک'],
  '52': ['مدیریت', 'اداری', 'علوم اجتماعی', 'روابط عمومی', 'ارتباطات', 'رسانه', 'زبان', 'حقوق', 'حسابداری', 'بیمه', 'کتابداری', 'اطلاع رسانی', 'ورزش', 'تربیت بدنی', 'کشاورزی', 'باغبانی', 'محیط زیست', 'معماری', 'عمران', 'مکانیک', 'برق', 'تاسیسات', 'حمل و نقل', 'هوانوردی', 'خلبانی', 'روانشناسی', 'تربیتی', 'فرهنگی', 'سیاسی', 'امنیت', 'پدافند', 'اقتصاد', 'کامپیوتر', 'ادبیات', 'تاریخ', 'الهیات', 'جغرافیا', 'مترجمی'],
  '54': ['پزشک', 'پزشکی', 'دندانپزشک', 'داروساز', 'داروسازی', 'پرستار', 'پرستاری', 'مامایی', 'پیراپزشک', 'آزمایشگاه', 'رادیولوژی', 'فیزیوتراپی', 'بیهوشی', 'اتاق عمل', 'تغذیه', 'بهداشت', 'روانشناس', 'مدارک پزشکی', 'مهندسی پزشکی', 'دامپزشک', 'زیست', 'میکروبیولوژی', 'شیمی', 'بیوشیمی', 'توانبخشی', 'درمان', 'سلامت', 'فوریت']
};

function getFieldToJobFamilyRelevance(pos: Position): 'subfamily' | 'family' | 'unrelated' | 'unknown' {
  if (pos.occupancyStatus !== 'دارای شاغل') return 'unknown';
  const occRef = buildNormalizedFieldRef(pos.occupantFieldOfStudy, pos.occupantFieldOfStudyCode);
  if (!occRef || !occRef.normTitle) return 'unknown';

  const famCode = normalizeEduText(pos.jobFamilyCode);
  const subName = normalizeEduText(pos.jobSubFamilyName);
  const famName = normalizeEduText(pos.jobFamilyName);

  // Special/inactive/advisory posts (56) have no fixed academic field constraint
  if (famCode === '56' || famName.includes('مشاغل ویژه')) return 'unknown';
  if (!famCode && !subName && !famName) return 'unknown';

  const fieldText = occRef.normTitle;

  if (subName) {
    const matchedRule = SUBFAMILY_FIELD_RULES.find(r =>
      r.subKeywords.some(k => subName.includes(k))
    );
    if (matchedRule) {
      if (matchedRule.fieldKeywords.some(kw => fieldText.includes(kw))) {
        return 'subfamily';
      }
    }
  }

  let familyKeywords = famCode ? JOB_FAMILY_FIELD_RULES[famCode] : undefined;
  if (!familyKeywords && famName) {
    if (famName.includes('زمین')) familyKeywords = JOB_FAMILY_FIELD_RULES['12'];
    else if (famName.includes('مهندسی نفت')) familyKeywords = JOB_FAMILY_FIELD_RULES['14'];
    else if (famName.includes('حفاری')) familyKeywords = JOB_FAMILY_FIELD_RULES['16'];
    else if (famName.includes('مهندسی ساختار')) familyKeywords = JOB_FAMILY_FIELD_RULES['32'];
    else if (famName.includes('مهندسی')) familyKeywords = JOB_FAMILY_FIELD_RULES['18'];
    else if (famName.includes('عملیات')) familyKeywords = JOB_FAMILY_FIELD_RULES['22'];
    else if (famName.includes('نگهداری')) familyKeywords = JOB_FAMILY_FIELD_RULES['24'];
    else if (famName.includes('درمان')) familyKeywords = JOB_FAMILY_FIELD_RULES['54'];
    else if (famName.includes('بهداشت') || famName.includes('ایمنی')) familyKeywords = JOB_FAMILY_FIELD_RULES['26'];
    else if (famName.includes('برنامه ریزی')) familyKeywords = JOB_FAMILY_FIELD_RULES['28'];
    else if (famName.includes('دیپلماسی') || famName.includes('بازاریابی')) familyKeywords = JOB_FAMILY_FIELD_RULES['34'];
    else if (famName.includes('پژوهش')) familyKeywords = JOB_FAMILY_FIELD_RULES['36'];
    else if (famName.includes('منابع انسانی')) familyKeywords = JOB_FAMILY_FIELD_RULES['38'];
    else if (famName.includes('مالی')) familyKeywords = JOB_FAMILY_FIELD_RULES['42'];
    else if (famName.includes('حقوقی')) familyKeywords = JOB_FAMILY_FIELD_RULES['44'];
    else if (famName.includes('تدارکات') || famName.includes('کالا')) familyKeywords = JOB_FAMILY_FIELD_RULES['46'];
    else if (famName.includes('فناوری اطلاعات')) familyKeywords = JOB_FAMILY_FIELD_RULES['48'];
    else if (famName.includes('پشتیبانی')) familyKeywords = JOB_FAMILY_FIELD_RULES['52'];
    else if (famName.includes('مدیریت')) familyKeywords = JOB_FAMILY_FIELD_RULES['10'];
  }

  if (!familyKeywords) return 'unknown';
  return familyKeywords.some(kw => fieldText.includes(kw)) ? 'family' : 'unrelated';
}

function toggleArrayItem<T>(arr: T[], item: T): T[] {
  return arr.includes(item) ? arr.filter(x => x !== item) : [...arr, item];
}

const SPECIAL_CONDITION_LABELS: Record<SpecialConditionFilter, string> = {
  NEAR_RETIREMENT: 'در آستانه بازنشستگی',
  DEFERRED_RETIREMENT: 'دارای مجوز تعویق بازنشستگی',
  VETERAN_CONVERSION: 'تبدیل وضعیت ایثارگری',
  ORG_BLOCKED: 'بلوکه ساختار سازمانی',
  ACTIVE_REQUEST: 'دارای درخواست فعال جذب',
  KEY_POSITION: 'سمت‌های کلیدی'
};

const SPECIAL_CONDITION_LIST: SpecialConditionFilter[] = [
  'NEAR_RETIREMENT',
  'DEFERRED_RETIREMENT',
  'VETERAN_CONVERSION',
  'ORG_BLOCKED',
  'ACTIVE_REQUEST',
  'KEY_POSITION'
];

function matchesSpecialCondition(
  p: Position,
  cond: SpecialConditionFilter,
  deferredPersonnelCodes?: ReadonlySet<string>
): boolean {
  switch (cond) {
    case 'NEAR_RETIREMENT':
      return isPositionNearRetirement(p, 2);
    case 'DEFERRED_RETIREMENT':
      return hasEffectiveRetirementDeferral(p, deferredPersonnelCodes);
    case 'VETERAN_CONVERSION':
      return p.occupancyStatus === 'دارای شاغل' && Boolean(p.veteranConversionLicense);
    case 'ORG_BLOCKED':
      return Boolean(p.isOrgStructureBlocked);
    case 'ACTIVE_REQUEST':
      return (
        p.requestStatus !== 'بدون درخواست' &&
        p.requestStatus !== 'عدم تائید' &&
        p.requestStatus !== 'درخواست حذف از نیاز جذب'
      );
    case 'KEY_POSITION':
      return Boolean(p.isKeyPosition);
  }
}

interface ComboOption {
  value: string;
  label: string;
  subtitle?: string;
  code?: string;
}

interface ReportMultiSelectComboProps {
  comboKey: string;
  label: string;
  icon?: React.ReactNode;
  options: ComboOption[];
  selectedValues: string[];
  onToggle: (value: string) => void;
  onSelectAll: () => void;
  onSelectValues?: (values: string[]) => void;
  allLabel: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  emptyMessage?: string;
  alignLeftOnLg?: boolean;
}

const ReportMultiSelectCombo: React.FC<ReportMultiSelectComboProps> = ({
  comboKey,
  label,
  icon,
  options,
  selectedValues,
  onToggle,
  onSelectAll,
  onSelectValues,
  allLabel,
  searchPlaceholder = 'جستجو...',
  searchable,
  isOpen,
  onToggleOpen,
  onClose,
  emptyMessage = 'موردی با این عبارت یافت نشد',
  alignLeftOnLg = false
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const showSearch = searchable ?? options.length > 6;

  useEffect(() => {
    if (!isOpen && searchQuery) {
      setSearchQuery('');
    }
  }, [isOpen, searchQuery]);

  const filteredOptions = useMemo(() => {
    if (!showSearch || !searchQuery.trim()) return options;
    return options.filter(
      opt =>
        matchesNormalizedSearch(opt.label, searchQuery) ||
        (opt.subtitle && matchesNormalizedSearch(opt.subtitle, searchQuery)) ||
        (opt.code && matchesNormalizedSearch(opt.code, searchQuery))
    );
  }, [options, showSearch, searchQuery]);

  const selectedLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    options.forEach(opt => map.set(opt.value, opt.label));
    return map;
  }, [options]);

  const summaryText = useMemo(() => {
    if (selectedValues.length === 0) return allLabel;
    if (selectedValues.length === 1) {
      return selectedLabelMap.get(selectedValues[0]) || selectedValues[0];
    }
    const firstLabel = selectedLabelMap.get(selectedValues[0]) || selectedValues[0];
    return `${firstLabel} و ${toPersianDigits(selectedValues.length - 1)} مورد دیگر`;
  }, [selectedValues, selectedLabelMap, allLabel]);

  const hasSelection = selectedValues.length > 0;

  return (
    <div className="relative" data-combo-key={comboKey}>
      <div className="flex items-center justify-between gap-1 mb-1 px-0.5">
        <span
          title={label}
          className="text-[11px] font-bold text-slate-700 flex items-center gap-1 min-w-0"
        >
          {icon && <span className="shrink-0 flex items-center [&>svg]:w-3 [&>svg]:h-3">{icon}</span>}
          <span className="truncate">{label}</span>
        </span>
        {hasSelection && (
          <span className="text-[9px] font-vazir-fd tabular-nums px-1 py-0.5 rounded shrink-0 bg-indigo-100 text-indigo-800 font-bold leading-none">
            {toPersianDigits(selectedValues.length)} انتخاب
          </span>
        )}
      </div>

      <div
        className={`flex items-center h-8 rounded-lg border bg-white transition-all ${
          isOpen
            ? 'border-indigo-500 ring-2 ring-indigo-500/15'
            : hasSelection
            ? 'border-indigo-300 bg-indigo-50/20'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          title={summaryText}
          className="flex-1 min-w-0 h-full px-2 flex items-center justify-between gap-1 text-right text-[11px] cursor-pointer"
        >
          <span
            className={`truncate ${
              hasSelection ? 'text-slate-900 font-semibold' : 'text-slate-500 font-medium'
            }`}
          >
            {summaryText}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-indigo-600' : ''
            }`}
          />
        </button>

        {hasSelection && (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onSelectAll();
            }}
            title="بازگشت به همه موارد"
            className="h-full px-1.5 text-slate-400 hover:text-rose-600 border-r border-slate-100 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          className={`absolute top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden min-w-[240px] ${
            alignLeftOnLg ? 'right-0 lg:right-auto lg:left-0' : 'right-0'
          }`}
        >
          {showSearch && (
            <div className="p-2 border-b border-slate-100 bg-slate-50/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pr-8 pl-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="px-2 py-1.5 border-b border-slate-100 bg-slate-50/40 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSelectAll}
              className={`flex items-center gap-2 px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !hasSelection
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Check className={`w-3.5 h-3.5 ${!hasSelection ? 'opacity-100' : 'opacity-30'}`} />
              <span>{allLabel} (بدون محدودیت)</span>
            </button>

            {onSelectValues && filteredOptions.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const merged = new Set(selectedValues);
                  filteredOptions.forEach(o => merged.add(o.value));
                  onSelectValues(Array.from(merged));
                }}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 px-1.5 py-1 rounded hover:bg-indigo-50 cursor-pointer shrink-0"
              >
                انتخاب {searchQuery.trim() ? 'نتایج' : 'همه'} ({toPersianDigits(filteredOptions.length)})
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto p-1.5 divide-y divide-slate-50">
            {filteredOptions.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-slate-400">{emptyMessage}</div>
            ) : (
              filteredOptions.map(opt => {
                const selected = selectedValues.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onToggle(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-right transition-colors cursor-pointer ${
                      selected
                        ? 'bg-indigo-50/80 text-indigo-950 font-bold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          selected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{opt.label}</div>
                        {opt.subtitle && (
                          <div className="text-[10px] text-slate-400 font-normal truncate">
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    {opt.code && (
                      <span className="text-[10px] font-vazir-fd tabular-nums text-slate-400 shrink-0">
                        {toPersianDigits(opt.code)}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-vazir-fd tabular-nums">
              {hasSelection
                ? `${toPersianDigits(selectedValues.length)} مورد انتخاب شده`
                : `همه ${toPersianDigits(options.length)} مورد`}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer"
            >
              تأیید و بستن
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const AnalyticalReportPage: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    positions,
    currentUser,
    isUsingRealData,
    setDetailModalPosition,
    deferredPersonnelCodes,
    retirementDeferralEntries
  } = useApp();

  const reportContentRef = useRef<HTMLDivElement | null>(null);
  const crossTabCardRef = useRef<HTMLDivElement | null>(null);
  const companyBreakdownCardRef = useRef<HTMLDivElement | null>(null);

  const isCompanyScoped = currentUser.role === 'manager' && Boolean(currentUser.company);
  const scopedCompanyInfo = isCompanyScoped && currentUser.company ? COMPANIES[currentUser.company] : null;
  const scopedCompanyLabel = isCompanyScoped ? getUserScopeLabel(currentUser) : '';

  const scopedBasePositions = useMemo(() => {
    if (isCompanyScoped) {
      return positions.filter(p => canUserAccessCompany(currentUser, p.company));
    }
    return positions;
  }, [positions, isCompanyScoped, currentUser]);

  const [draftFilters, setDraftFilters] = useState<ReportFilterState>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<ReportFilterState>(DEFAULT_FILTERS);
  const [sections, setSections] = useState<ReportSectionsConfig>(DEFAULT_SECTIONS);
  const [crossTabMode, setCrossTabMode] = useState<CrossTabAxisMode>('grade_vs_personal');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [openComboKey, setOpenComboKey] = useState<string | null>(null);
  const [copiedNarrative, setCopiedNarrative] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string>(() => getTodayPersianDate());
  const [waitingEntries, setWaitingEntries] = useState<WaitingForPositionEntry[]>([]);
  const [contractorEntries, setContractorEntries] = useState<InformalWorkforceEntry[]>([]);
  const [tempContractEntries, setTempContractEntries] = useState<InformalWorkforceEntry[]>([]);

  useEffect(() => {
    let active = true;
    void loadWaitingEntriesFromDb().then(saved => {
      if (active && saved && Array.isArray(saved)) setWaitingEntries(saved);
    });
    void loadInformalEntriesFromDb('contractor').then(saved => {
      if (active && saved && Array.isArray(saved)) setContractorEntries(saved);
    });
    void loadInformalEntriesFromDb('temp_contract').then(saved => {
      if (active && saved && Array.isArray(saved)) setTempContractEntries(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
    setOpenComboKey(null);
  }, [currentUser.personnelCode]);

  useEffect(() => {
    if (!openComboKey) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(`[data-combo-key="${openComboKey}"]`)) {
        setOpenComboKey(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenComboKey(null);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openComboKey]);

  // Available options extracted from scoped data
  const availableManagements = useMemo(() => {
    const source = draftFilters.companies.length > 0
      ? scopedBasePositions.filter(p => draftFilters.companies.includes(p.company))
      : scopedBasePositions;
    const set = new Set<string>();
    source.forEach(p => {
      if (p.management && p.management.trim()) set.add(p.management.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [scopedBasePositions, draftFilters.companies]);

  const availableProvinces = useMemo(() => {
    const baseSet = new Set<string>(IRAN_PROVINCES);
    const extraProvinces = new Set<string>();
    scopedBasePositions.forEach(p => {
      const prov = p.province?.trim();
      if (prov && !baseSet.has(prov)) {
        extraProvinces.add(prov);
      }
    });
    return [
      ...IRAN_PROVINCES,
      ...Array.from(extraProvinces).sort((a, b) => a.localeCompare(b, 'fa'))
    ];
  }, [scopedBasePositions]);

  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    scopedBasePositions.forEach(p => {
      const g = normalizePositionGrade(p.grade);
      if (g) set.add(g);
      const pg = normalizePositionGrade(p.occupantPersonalGrade);
      if (pg) set.add(pg);
    });
    return ALL_GRADE_ORDER.filter(g => set.has(g));
  }, [scopedBasePositions]);

  const availablePositionGrades = useMemo(() => {
    const set = new Set<string>();
    let hasNoGrade = false;
    scopedBasePositions.forEach(p => {
      const g = normalizePositionGrade(p.grade);
      if (g) set.add(g);
      else hasNoGrade = true;
    });
    const list: string[] = ALL_GRADE_ORDER.filter(g => set.has(g));
    if (hasNoGrade) list.push(NO_POSITION_GRADE_FILTER_VALUE);
    return list;
  }, [scopedBasePositions]);

  const postTypeNameMap = useMemo(() => buildPostTypeNameMap(positions), [positions]);

  const availablePostTypes = useMemo(
    () => getPostTypeCodesFromPositions(scopedBasePositions),
    [scopedBasePositions]
  );

  const availableEmploymentTypes = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < scopedBasePositions.length; i += 1) {
      const p = scopedBasePositions[i];
      if (p.occupancyStatus !== 'دارای شاغل') continue;
      const emp = getReportEmploymentType(p, isUsingRealData);
      if (emp && emp !== MISSING_DATA_LABEL) set.add(emp);
    }
    const baseStandardList: string[] = [...EMPLOYMENT_TYPES, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES];
    const standardSet = new Set<string>(baseStandardList);
    if (set.size === 0) return baseStandardList;
    const presentStandard = EMPLOYMENT_TYPES.filter(e => set.has(e));
    const extras = Array.from(set)
      .filter(e => !standardSet.has(e))
      .sort((a, b) => a.localeCompare(b, 'fa'));
    return isUsingRealData
      ? [...presentStandard, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES, ...extras]
      : [...baseStandardList, ...extras];
  }, [scopedBasePositions, isUsingRealData]);

  const availableHiringTypes = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < scopedBasePositions.length; i += 1) {
      const ht = (scopedBasePositions[i].generalRecruitmentType || '').trim();
      if (ht) set.add(ht);
    }
    if (set.size === 0) return [...HIRING_TYPES];
    const standardSet = new Set<string>(HIRING_TYPES);
    return [
      ...HIRING_TYPES.filter(h => set.has(h)),
      ...Array.from(set)
        .filter(h => !standardSet.has(h))
        .sort((a, b) => a.localeCompare(b, 'fa'))
    ];
  }, [scopedBasePositions]);

  const availableSubFamilyOptions = useMemo(() => {
    const targetFamilies =
      draftFilters.jobFamilies.length > 0
        ? OIL_JOB_FAMILIES.filter(f => draftFilters.jobFamilies.includes(f.familyCode))
        : OIL_JOB_FAMILIES;
    return targetFamilies.flatMap(fam =>
      fam.subFamilies.map(sf => ({
        key: `${fam.familyCode}:${sf.subFamilyCode}`,
        familyCode: fam.familyCode,
        familyName: fam.familyName,
        subFamilyCode: sf.subFamilyCode,
        subFamilyName: sf.subFamilyName
      }))
    );
  }, [draftFilters.jobFamilies]);

  const todayJalali = useMemo(() => getTodayJalaliParts(), []);
  const currentJalaliYear = useMemo(() => getCurrentJalaliYear(), []);

  const availableGenderOptions = useMemo<ComboOption[]>(() => {
    let hasMissing = false;
    scopedBasePositions.forEach(p => {
      if (p.occupancyStatus === 'دارای شاغل' && getOccupantGender(p, isUsingRealData) === MISSING_DATA_LABEL) {
        hasMissing = true;
      }
    });
    const opts: ComboOption[] = [
      { value: 'مرد', label: 'مرد' },
      { value: 'زن', label: 'زن' }
    ];
    if (hasMissing) {
      opts.push({ value: MISSING_DATA_LABEL, label: MISSING_DATA_LABEL });
    }
    return opts;
  }, [scopedBasePositions, isUsingRealData]);

  const availableAgeOptions = useMemo<ComboOption[]>(() => {
    let hasMissing = false;
    scopedBasePositions.forEach(p => {
      if (p.occupancyStatus === 'دارای شاغل' && getOccupantAge(p, todayJalali) === null) {
        hasMissing = true;
      }
    });
    const opts: ComboOption[] = AGE_BUCKET_OPTIONS.map(item => ({
      value: item.key,
      label: item.label
    }));
    if (hasMissing) {
      opts.push({ value: 'MISSING', label: MISSING_DATA_LABEL });
    }
    return opts;
  }, [scopedBasePositions, todayJalali]);

  const availableServiceOptions = useMemo<ComboOption[]>(() => {
    let hasMissing = false;
    scopedBasePositions.forEach(p => {
      if (p.occupancyStatus === 'دارای شاغل' && getOccupantServiceYears(p, currentJalaliYear) === null) {
        hasMissing = true;
      }
    });
    const opts: ComboOption[] = SERVICE_BUCKET_OPTIONS.map(item => ({
      value: item.key,
      label: item.label
    }));
    if (hasMissing) {
      opts.push({ value: 'MISSING', label: MISSING_DATA_LABEL });
    }
    return opts;
  }, [scopedBasePositions, currentJalaliYear]);

  const filterPositions = (source: Position[], filters: ReportFilterState): Position[] => {
    return source.filter(p => {
      if (filters.companies.length > 0 && !filters.companies.includes(p.company)) return false;
      if (filters.managements.length > 0 && !filters.managements.includes((p.management || '').trim())) return false;
      if (filters.jobFamilies.length > 0 && !filters.jobFamilies.includes(p.jobFamilyCode)) return false;
      if (
        filters.jobSubFamilies.length > 0 &&
        !filters.jobSubFamilies.includes(`${p.jobFamilyCode}:${p.jobSubFamilyCode}`)
      ) {
        return false;
      }

      if (filters.positionGrades.length > 0) {
        const g = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_FILTER_VALUE;
        if (!filters.positionGrades.includes(g)) return false;
      }

      if (filters.personalGrades.length > 0) {
        const pg = normalizePositionGrade(p.occupantPersonalGrade);
        if (!pg || !filters.personalGrades.includes(pg)) return false;
      }

      if (filters.positionDegrees.length > 0 && (!p.degreeLevel || !filters.positionDegrees.includes(p.degreeLevel as DegreeLevel))) return false;

      if (filters.occupantDegrees.length > 0) {
        if (!p.occupantDegreeLevel || !filters.occupantDegrees.includes(p.occupantDegreeLevel as DegreeLevel)) return false;
      }

      if (filters.occupancyStatuses.length > 0) {
        if (!p.occupancyStatus || !filters.occupancyStatuses.includes(p.occupancyStatus)) {
          return false;
        }
      }

      if (filters.occupantGenders.length > 0) {
        if (p.occupancyStatus !== 'دارای شاغل') return false;
        const gender = getOccupantGender(p, isUsingRealData);
        if (!filters.occupantGenders.includes(gender)) return false;
      }

      if (filters.occupantAgeGroups.length > 0) {
        if (p.occupancyStatus !== 'دارای شاغل') return false;
        const ageBucket = getAgeBucket(getOccupantAge(p, todayJalali));
        if (!filters.occupantAgeGroups.includes(ageBucket)) return false;
      }

      if (filters.occupantServiceGroups.length > 0) {
        if (p.occupancyStatus !== 'دارای شاغل') return false;
        const serviceBucket = getServiceBucket(getOccupantServiceYears(p, currentJalaliYear));
        if (!filters.occupantServiceGroups.includes(serviceBucket)) return false;
      }

      if (filters.employmentTypes.length > 0) {
        if (p.occupancyStatus !== 'دارای شاغل') return false;
        const emp = getReportEmploymentType(p, isUsingRealData);
        if (!emp || !(filters.employmentTypes as string[]).includes(emp)) return false;
      }

      if (filters.generalRecruitmentTypes.length > 0) {
        if (!p.generalRecruitmentType || !filters.generalRecruitmentTypes.includes(p.generalRecruitmentType)) return false;
      }

      if (filters.postTypes.length > 0) {
        const pt = (p.postType || '').trim();
        if (!pt || !filters.postTypes.includes(pt)) return false;
      }

      if (filters.provinces.length > 0) {
        if (!p.province || !filters.provinces.includes(p.province)) return false;
      }

      if (
        filters.specialConditions.length > 0 &&
        !filters.specialConditions.some(cond => matchesSpecialCondition(p, cond, deferredPersonnelCodes))
      ) {
        return false;
      }

      return true;
    });
  };

  const draftPreviewPositions = useMemo(
    () => filterPositions(scopedBasePositions, draftFilters),
    [scopedBasePositions, draftFilters, currentJalaliYear, todayJalali, isUsingRealData, deferredPersonnelCodes]
  );

  const reportPositions = useMemo(
    () => filterPositions(scopedBasePositions, appliedFilters),
    [scopedBasePositions, appliedFilters, currentJalaliYear, todayJalali, isUsingRealData, deferredPersonnelCodes]
  );

  const hasPendingFilterChanges = useMemo(
    () => JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters),
    [draftFilters, appliedFilters]
  );

  const handleGenerateReport = () => {
    setOpenComboKey(null);
    setAppliedFilters(draftFilters);
    setGeneratedAt(getTodayPersianDate());
  };

  const handleResetFilters = () => {
    setOpenComboKey(null);
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
    setGeneratedAt(getTodayPersianDate());
  };


  // Core analytical aggregations on reportPositions
  const analytics = useMemo(() => {
    const total = reportPositions.length;
    const occupiedList = reportPositions.filter(p => p.occupancyStatus === 'دارای شاغل');
    const vacantList = reportPositions.filter(p => p.occupancyStatus === 'بلاتصدی');
    const occupied = occupiedList.length;
    const vacant = vacantList.length;
    const occupiedPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
    const vacantPct = total > 0 ? Math.round((vacant / total) * 100) : 0;

    let totalWithPersonalGrade = 0;
    let personalWithNoPosGrade = 0;
    let gradeMatch = 0;
    let gradePersonalHigher = 0;
    let gradePersonalLower = 0;
    let gradeLowerOver4 = 0;
    let gradeUnknown = 0;

    let degreeMatch = 0;
    let degreeOccupantHigher = 0;
    let degreeOccupantLower = 0;
    let degreeUnknown = 0;

    let degreeQualExactBase = 0;
    let degreeQualHigher = 0;
    let degreeQualMatchAlt = 0;
    let degreeQualMismatch = 0;

    let fieldExactBase = 0;
    let fieldExactAlt = 0;
    let fieldRelatedBase = 0;
    let fieldRelatedAlt = 0;
    let fieldUnrelated = 0;
    let fieldMissingOccupant = 0;
    let fieldMissingRequired = 0;
    let occBothEduCount = 0;
    let posBothReqCount = 0;

    let fullQualComparedTotal = 0;
    let fullQualMatchCount = 0;

    let famRelSubFamilyCount = 0;
    let famRelFamilyCount = 0;
    let famRelUnrelatedCount = 0;

    let nearRetirementCount = 0;
    let retire3Count = 0;
    let retire5Count = 0;
    let retire10Count = 0;
    let deferredCount = 0;
    let veteranCount = 0;
    let blockedCount = 0;
    let activeReqCount = 0;
    let vacantWithReqCount = 0;
    let vacantWithoutReqCount = 0;
    let keyPositionCount = 0;

    const retirementBaseYear = (() => {
      const parsed = parseInt(parsePersianDateParts(getTodayPersianDate()).year, 10);
      return Number.isNaN(parsed) ? currentJalaliYear : parsed;
    })();

    const posGradeCounts = new Map<string, number>();
    const personalGradeCounts = new Map<string, number>();
    const posDegreeCounts = new Map<DegreeLevel, number>();
    const occDegreeCounts = new Map<DegreeLevel, number>();
    const employmentCounts = new Map<string, number>();
    const subFamilyCounts = new Map<string, number>();
    const familyCounts = new Map<
      string,
      {
        code: string;
        name: string;
        total: number;
        occupied: number;
        vacant: number;
        degreeMismatch: number;
        fieldMismatch: number;
        familyFieldMismatch: number;
        gradeSame: number;
        gradeDown: number;
        gradeLowerOver4: number;
        retire3: number;
        retire5: number;
        retire10: number;
      }
    >();

    reportPositions.forEach(p => {
      const famEntry = familyCounts.get(p.jobFamilyCode) || {
        code: p.jobFamilyCode,
        name: p.jobFamilyName,
        total: 0,
        occupied: 0,
        vacant: 0,
        degreeMismatch: 0,
        fieldMismatch: 0,
        familyFieldMismatch: 0,
        gradeSame: 0,
        gradeDown: 0,
        gradeLowerOver4: 0,
        retire3: 0,
        retire5: 0,
        retire10: 0
      };
      famEntry.total += 1;
      if (p.occupancyStatus === 'دارای شاغل') famEntry.occupied += 1;
      else if (p.occupancyStatus === 'بلاتصدی') famEntry.vacant += 1;
      familyCounts.set(p.jobFamilyCode, famEntry);

      const normPosG = normalizePositionGrade(p.grade);
      const validPosG = normPosG && GRADE_RANK.has(normPosG) ? normPosG : '';
      const g = validPosG || NO_POSITION_GRADE_LABEL;
      posGradeCounts.set(g, (posGradeCounts.get(g) || 0) + 1);

      const directPersonalGrade = resolveValidPersonalGrade(p);
      if (directPersonalGrade) {
        totalWithPersonalGrade += 1;
        personalGradeCounts.set(
          directPersonalGrade,
          (personalGradeCounts.get(directPersonalGrade) || 0) + 1
        );
        if (!validPosG) {
          personalWithNoPosGrade += 1;
        }
      }

      const gm = getGradeMatchStatus(p);
      if (gm === 'match') {
        gradeMatch += 1;
        famEntry.gradeSame += 1;
      } else if (gm === 'personal_higher') {
        gradePersonalHigher += 1;
        famEntry.gradeDown += 1;
      } else if (gm === 'personal_lower') {
        gradePersonalLower += 1;
        const posRank = GRADE_RANK.get(validPosG);
        const perRank = GRADE_RANK.get(directPersonalGrade);
        if (posRank !== undefined && perRank !== undefined && posRank - perRank > 4) {
          gradeLowerOver4 += 1;
          famEntry.gradeLowerOver4 += 1;
        }
      } else if (p.occupancyStatus === 'دارای شاغل') {
        gradeUnknown += 1;
      }

      if (p.degreeLevel && DEGREE_RANK.has(p.degreeLevel as DegreeLevel)) {
        const d = p.degreeLevel as DegreeLevel;
        posDegreeCounts.set(d, (posDegreeCounts.get(d) || 0) + 1);
      }

      if (p.jobSubFamilyName) {
        subFamilyCounts.set(p.jobSubFamilyName, (subFamilyCounts.get(p.jobSubFamilyName) || 0) + 1);
      }

      if (p.isKeyPosition) keyPositionCount += 1;
      if (p.isOrgStructureBlocked) blockedCount += 1;
      const hasActiveReq =
        p.requestStatus !== 'بدون درخواست' &&
        p.requestStatus !== 'عدم تائید' &&
        p.requestStatus !== 'درخواست حذف از نیاز جذب';
      if (hasActiveReq) {
        activeReqCount += 1;
      }

      if (p.occupancyStatus === 'دارای شاغل') {
        if (p.occupantDegreeLevel) {
          const occDeg = p.occupantDegreeLevel as DegreeLevel;
          occDegreeCounts.set(occDeg, (occDegreeCounts.get(occDeg) || 0) + 1);
        }

        const empType = getReportEmploymentType(p, isUsingRealData);
        if (empType && empType !== MISSING_DATA_LABEL) {
          employmentCounts.set(empType, (employmentCounts.get(empType) || 0) + 1);
        }

        const dm = getDegreeMatchStatus(p);
        if (dm === 'match') degreeMatch += 1;
        else if (dm === 'occupant_higher') degreeOccupantHigher += 1;
        else if (dm === 'occupant_lower') degreeOccupantLower += 1;
        else degreeUnknown += 1;

        const dq = getDegreeQualStatus(p);
        if (dq === 'exact_base') degreeQualExactBase += 1;
        else if (dq === 'higher_than_base') degreeQualHigher += 1;
        else if (dq === 'match_alt') degreeQualMatchAlt += 1;
        else if (dq === 'mismatch') {
          degreeQualMismatch += 1;
          famEntry.degreeMismatch += 1;
        }

        const fm = getFieldMatchStatus(p);
        const occHasDegree = getExtendedDegreeRank(p.occupantDegreeLevel) !== undefined;
        const posHasDegree = getExtendedDegreeRank(p.degreeLevel) !== undefined;
        if (occHasDegree && fm.hasOccupantField) occBothEduCount += 1;
        if (posHasDegree && fm.hasRequiredField) posBothReqCount += 1;
        if (!fm.hasOccupantField) fieldMissingOccupant += 1;
        if (!fm.hasRequiredField) fieldMissingRequired += 1;

        if (dq !== 'unknown' && fm.status !== 'unknown') {
          fullQualComparedTotal += 1;
          if (fm.status === 'exact_base') fieldExactBase += 1;
          else if (fm.status === 'exact_alt') fieldExactAlt += 1;
          else if (fm.status === 'related_base') fieldRelatedBase += 1;
          else if (fm.status === 'related_alt') fieldRelatedAlt += 1;
          else if (fm.status === 'unrelated') {
            fieldUnrelated += 1;
            famEntry.fieldMismatch += 1;
          }
          const degOk = dq === 'exact_base' || dq === 'higher_than_base' || dq === 'match_alt';
          const fieldExact = fm.status === 'exact_base' || fm.status === 'exact_alt';
          if (degOk && fieldExact) fullQualMatchCount += 1;
        }

        const famRel = getFieldToJobFamilyRelevance(p);
        if (famRel === 'subfamily') famRelSubFamilyCount += 1;
        else if (famRel === 'family') famRelFamilyCount += 1;
        else if (famRel === 'unrelated') {
          famRelUnrelatedCount += 1;
          famEntry.familyFieldMismatch += 1;
        }

        if (isPositionNearRetirement(p, 2)) nearRetirementCount += 1;
        let retYear = p.occupantRetirementDate
          ? parseInt(parsePersianDateParts(p.occupantRetirementDate).year, 10)
          : NaN;
        if (p.isNearRetirement && (Number.isNaN(retYear) || retYear < retirementBaseYear)) {
          retYear = retirementBaseYear;
        }
        if (!Number.isNaN(retYear) && retYear >= retirementBaseYear) {
          if (retYear <= retirementBaseYear + 2) {
            retire3Count += 1;
            famEntry.retire3 += 1;
          }
          if (retYear <= retirementBaseYear + 4) {
            retire5Count += 1;
            famEntry.retire5 += 1;
          }
          if (retYear <= retirementBaseYear + 9) {
            retire10Count += 1;
            famEntry.retire10 += 1;
          }
        }
        if (hasEffectiveRetirementDeferral(p, deferredPersonnelCodes)) deferredCount += 1;
        if (p.veteranConversionLicense) veteranCount += 1;
      } else {
        if (hasActiveReq) vacantWithReqCount += 1;
        else vacantWithoutReqCount += 1;
      }
    });

    const gradeComparedTotal = gradeMatch + gradePersonalHigher + gradePersonalLower;
    const degreeComparedTotal = degreeMatch + degreeOccupantHigher + degreeOccupantLower;
    const degreeQualComparedTotal =
      degreeQualExactBase + degreeQualHigher + degreeQualMatchAlt + degreeQualMismatch;
    const fieldExactTotal = fieldExactBase + fieldExactAlt;
    const fieldRelatedTotal = fieldRelatedBase + fieldRelatedAlt;
    const fieldComparedTotal = fieldExactTotal + fieldRelatedTotal + fieldUnrelated;
    const familyFieldRelatedTotal = famRelSubFamilyCount + famRelFamilyCount;
    const familyFieldComparedTotal = familyFieldRelatedTotal + famRelUnrelatedCount;

    // Grade comparison rows
    const allSeenGrades: string[] = ALL_GRADE_ORDER.filter(
      g => posGradeCounts.has(g) || personalGradeCounts.has(g)
    );
    if (posGradeCounts.has(NO_POSITION_GRADE_LABEL)) {
      allSeenGrades.push(NO_POSITION_GRADE_LABEL);
    }
    const gradeComparisonRows = allSeenGrades.map(g => ({
      grade: g,
      posCount: posGradeCounts.get(g) || 0,
      personalCount: personalGradeCounts.get(g) || 0
    }));

    // Degree comparison rows
    const degreeComparisonRows = ORDERED_DEGREES.map(deg => ({
      degree: deg,
      posCount: posDegreeCounts.get(deg) || 0,
      occCount: occDegreeCounts.get(deg) || 0
    }));

    // Most frequent grades, degrees, employment types & subfamilies
    const topPosGrade = [...posGradeCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const topPersonalGrade = [...personalGradeCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const topPosDegree = [...posDegreeCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const topOccDegree = [...occDegreeCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const familyList = [...familyCounts.values()];
    const topFamily = familyList.slice().sort((a, b) => b.total - a.total)[0];
    const topOccupiedFamily = familyList
      .filter(f => f.occupied > 0)
      .sort((a, b) => b.occupied - a.occupied)[0];
    const topVacantFamily = familyList
      .filter(f => f.vacant > 0)
      .sort((a, b) => b.vacant - a.vacant)[0];
    const topDegreeMismatchFamily = familyList
      .filter(f => f.degreeMismatch > 0)
      .sort((a, b) => b.degreeMismatch - a.degreeMismatch)[0];
    const topFieldMismatchFamily = familyList
      .filter(f => f.fieldMismatch > 0)
      .sort((a, b) => b.fieldMismatch - a.fieldMismatch)[0];
    const topFamilyFieldMismatchFamily = familyList
      .filter(f => f.familyFieldMismatch > 0)
      .sort((a, b) => b.familyFieldMismatch - a.familyFieldMismatch)[0];
    const topGradeSameFamily = familyList
      .filter(f => f.gradeSame > 0)
      .sort((a, b) => b.gradeSame - a.gradeSame)[0];
    const topGradeDownFamily = familyList
      .filter(f => f.gradeDown > 0)
      .sort((a, b) => b.gradeDown - a.gradeDown)[0];
    const topGradeLowerOver4Family = familyList
      .filter(f => f.gradeLowerOver4 > 0)
      .sort((a, b) => b.gradeLowerOver4 - a.gradeLowerOver4)[0];
    const familiesWithVacancyRate = familyList
      .filter(f => f.total > 0 && f.vacant > 0)
      .map(f => ({
        code: f.code,
        name: f.name || MISSING_DATA_LABEL,
        total: f.total,
        vacant: f.vacant,
        vacantPct: (f.vacant / f.total) * 100
      }))
      .sort((a, b) => b.vacantPct - a.vacantPct || b.vacant - a.vacant);
    const highVacancyFamiliesOver40 = familiesWithVacancyRate.filter(f => f.vacantPct > 40);
    const highVacancyFamilies30To40 = familiesWithVacancyRate.filter(
      f => f.vacantPct > 30 && f.vacantPct <= 40
    );
    const highVacancyFamilies20To30 = familiesWithVacancyRate.filter(
      f => f.vacantPct > 20 && f.vacantPct <= 30
    );
    const topRetire3Family = familyList
      .filter(f => f.retire3 > 0)
      .sort((a, b) => b.retire3 - a.retire3)[0];
    const topRetire5Family = familyList
      .filter(f => f.retire5 > 0)
      .sort((a, b) => b.retire5 - a.retire5)[0];
    const topRetire10Family = familyList
      .filter(f => f.retire10 > 0)
      .sort((a, b) => b.retire10 - a.retire10)[0];
    const topSubFamily = [...subFamilyCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const topEmploymentTypes = [...employmentCounts.entries()].sort((a, b) => b[1] - a[1]);

    // Company breakdown
    const companyRows = (getUserAccessibleCompanies(currentUser) || COMPANY_ORDER)
      .map(code => {
        const list = reportPositions.filter(p => p.company === code);
        const occList = list.filter(p => p.occupancyStatus === 'دارای شاغل');
        const gMatch = list.filter(p => getGradeMatchStatus(p) === 'match').length;
        const gHigh = list.filter(p => getGradeMatchStatus(p) === 'personal_higher').length;
        const gLow = list.filter(p => getGradeMatchStatus(p) === 'personal_lower').length;
        const dMatch = occList.filter(p => getDegreeMatchStatus(p) === 'match').length;
        const dLow = occList.filter(p => getDegreeMatchStatus(p) === 'occupant_lower').length;
        const nearRet = occList.filter(p => isPositionNearRetirement(p, 2)).length;
        return {
          code,
          name: COMPANIES[code].name,
          shortName: COMPANIES[code].shortName,
          total: list.length,
          occupied: occList.length,
          vacant: list.length - occList.length,
          gMatch,
          gHigh,
          gLow,
          dMatch,
          dLow,
          nearRet
        };
      })
      .filter(r => r.total > 0);

    const occHealthyCount = Math.max(0, occupied - nearRetirementCount);
    const familyRows = [...familyCounts.values()]
      .map(fam => ({
        code: fam.code,
        name: fam.name,
        total: fam.total,
        occupied: fam.occupied,
        vacant: Math.max(0, fam.total - fam.occupied)
      }))
      .sort((a, b) => b.total - a.total);

    // Occupant Gender, Age & Service Years Breakdown
    const genderCounts = { male: 0, female: 0, missing: 0 };
    const ageBucketsMap = new Map<
      AgeBucketKey,
      { male: number; female: number; missing: number; total: number }
    >();
    const serviceBucketsMap = new Map<ServiceBucketKey, number>();

    let ageSum = 0;
    let ageValidCount = 0;
    let serviceSum = 0;
    let serviceValidCount = 0;

    occupiedList.forEach(p => {
      const gender = getOccupantGender(p, isUsingRealData);
      if (gender === 'مرد') genderCounts.male += 1;
      else if (gender === 'زن') genderCounts.female += 1;
      else genderCounts.missing += 1;

      const age = getOccupantAge(p, todayJalali);
      if (age !== null) {
        ageSum += age;
        ageValidCount += 1;
      }
      const ageBucket = getAgeBucket(age);
      const ageEntry = ageBucketsMap.get(ageBucket) || { male: 0, female: 0, missing: 0, total: 0 };
      ageEntry.total += 1;
      if (gender === 'مرد') ageEntry.male += 1;
      else if (gender === 'زن') ageEntry.female += 1;
      else ageEntry.missing += 1;
      ageBucketsMap.set(ageBucket, ageEntry);

      const svcYears = getOccupantServiceYears(p, currentJalaliYear);
      if (svcYears !== null) {
        serviceSum += svcYears;
        serviceValidCount += 1;
      }
      const svcBucket = getServiceBucket(svcYears);
      serviceBucketsMap.set(svcBucket, (serviceBucketsMap.get(svcBucket) || 0) + 1);
    });

    const ageGenderRows = [
      ...AGE_BUCKET_OPTIONS.map(item => {
        const entry = ageBucketsMap.get(item.key) || { male: 0, female: 0, missing: 0, total: 0 };
        return { key: item.key, label: item.label, ...entry };
      }),
      ...(ageBucketsMap.has('MISSING')
        ? [
            {
              key: 'MISSING',
              label: MISSING_DATA_LABEL,
              ...(ageBucketsMap.get('MISSING') || { male: 0, female: 0, missing: 0, total: 0 })
            }
          ]
        : [])
    ];

    const serviceBracketRows = [
      ...SERVICE_BUCKET_OPTIONS.map(item => ({
        key: item.key,
        label: item.label,
        count: serviceBucketsMap.get(item.key) || 0
      })),
      ...(serviceBucketsMap.has('MISSING')
        ? [
            {
              key: 'MISSING',
              label: MISSING_DATA_LABEL,
              count: serviceBucketsMap.get('MISSING') || 0
            }
          ]
        : [])
    ];

    const avgAge = ageValidCount > 0 ? Math.round((ageSum / ageValidCount) * 10) / 10 : null;
    const avgServiceYears =
      serviceValidCount > 0 ? Math.round((serviceSum / serviceValidCount) * 10) / 10 : null;

    return {
      total,
      occupied,
      vacant,
      occupiedPct,
      vacantPct,
      occHealthyCount,
      vacantWithReqCount,
      vacantWithoutReqCount,
      totalWithPersonalGrade,
      personalWithNoPosGrade,
      gradeMatch,
      gradePersonalHigher,
      gradePersonalLower,
      gradeLowerOver4,
      gradeUnknown,
      gradeComparedTotal,
      degreeMatch,
      degreeOccupantHigher,
      degreeOccupantLower,
      degreeUnknown,
      degreeComparedTotal,
      degreeQualExactBase,
      degreeQualHigher,
      degreeQualMatchAlt,
      degreeQualMismatch,
      degreeQualComparedTotal,
      fieldExactBase,
      fieldExactAlt,
      fieldExactTotal,
      fieldRelatedBase,
      fieldRelatedAlt,
      fieldRelatedTotal,
      fieldUnrelated,
      fieldComparedTotal,
      fieldMissingOccupant,
      fieldMissingRequired,
      occBothEduCount,
      posBothReqCount,
      fullQualComparedTotal,
      fullQualMatchCount,
      famRelSubFamilyCount,
      famRelFamilyCount,
      famRelUnrelatedCount,
      familyFieldRelatedTotal,
      familyFieldComparedTotal,
      nearRetirementCount,
      retire3Count,
      retire5Count,
      retire10Count,
      topRetire3Family,
      topRetire5Family,
      topRetire10Family,
      deferredCount,
      veteranCount,
      blockedCount,
      activeReqCount,
      keyPositionCount,
      gradeComparisonRows,
      degreeComparisonRows,
      topPosGrade,
      topPersonalGrade,
      topPosDegree,
      topOccDegree,
      topFamily,
      topOccupiedFamily,
      topVacantFamily,
      topDegreeMismatchFamily,
      topFieldMismatchFamily,
      topFamilyFieldMismatchFamily,
      topGradeSameFamily,
      topGradeDownFamily,
      topGradeLowerOver4Family,
      highVacancyFamiliesOver40,
      highVacancyFamilies30To40,
      highVacancyFamilies20To30,
      topSubFamily,
      topEmploymentTypes,
      companyRows,
      familyRows,
      genderCounts,
      ageGenderRows,
      serviceBracketRows,
      avgAge,
      avgServiceYears
    };
  }, [reportPositions, isCompanyScoped, currentUser.company, currentJalaliYear, todayJalali, isUsingRealData, deferredPersonnelCodes]);

  // Retirement deferral authorization stats (matching AnalyticsDashboard logic)
  const retirementDeferralStats = useMemo(() => {
    const useImported = retirementDeferralEntries.length > 0;
    let sourceRows: { personnelCodeKey: string; familyName: string }[] = [];

    if (useImported) {
      const hasCompanyField = retirementDeferralEntries.some(e => Boolean(e.company));
      const selectedFamilyNames =
        appliedFilters.jobFamilies.length > 0
          ? new Set(
              appliedFilters.jobFamilies
                .map(code => OIL_JOB_FAMILIES.find(f => f.familyCode === code)?.familyName || '')
                .filter(Boolean)
            )
          : null;
      const filteredEntries = retirementDeferralEntries.filter(e => {
        if (isCompanyScoped && hasCompanyField && !canUserAccessCompany(currentUser, e.company)) {
          return false;
        }
        if (
          appliedFilters.companies.length > 0 &&
          hasCompanyField &&
          (!e.company || !appliedFilters.companies.includes(e.company))
        ) {
          return false;
        }
        if (appliedFilters.jobFamilies.length > 0) {
          const matchesCode = Boolean(e.familyCode && appliedFilters.jobFamilies.includes(e.familyCode));
          const matchesName = Boolean(selectedFamilyNames && selectedFamilyNames.has((e.familyName || '').trim()));
          if (!matchesCode && !matchesName) return false;
        }
        return true;
      });
      sourceRows = filteredEntries.map(e => ({
        personnelCodeKey: normalizePersonnelCodeKey(e.personnelCode),
        familyName: (e.familyName || '').trim() || MISSING_DATA_LABEL
      }));
    } else {
      sourceRows = reportPositions
        .filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral)
        .map(p => ({
          personnelCodeKey: normalizePersonnelCodeKey(p.occupantPersonnelCode),
          familyName:
            p.jobFamilyName ||
            OIL_JOB_FAMILIES.find(f => f.familyCode === p.jobFamilyCode)?.familyName ||
            MISSING_DATA_LABEL
        }));
    }

    const allCodes = new Set<string>();
    let rowsWithCode = 0;
    const familyMap = new Map<string, { name: string; total: number; codes: Set<string> }>();

    sourceRows.forEach(r => {
      const fam = familyMap.get(r.familyName) || {
        name: r.familyName,
        total: 0,
        codes: new Set<string>()
      };
      fam.total += 1;
      if (r.personnelCodeKey) {
        rowsWithCode += 1;
        allCodes.add(r.personnelCodeKey);
        fam.codes.add(r.personnelCodeKey);
      }
      familyMap.set(r.familyName, fam);
    });

    const topFamilies = [...familyMap.values()]
      .map(f => ({
        name: f.name,
        total: f.total,
        unique: f.codes.size
      }))
      .sort((a, b) => b.total - a.total || b.unique - a.unique);

    return {
      totalRecords: sourceRows.length,
      uniquePeopleCount: allCodes.size,
      rowsWithCode,
      missingCodeCount: sourceRows.length - rowsWithCode,
      duplicateRecordsCount: rowsWithCode - allCodes.size,
      hasPersonnelCodes: rowsWithCode > 0,
      topFamilies
    };
  }, [
    retirementDeferralEntries,
    isCompanyScoped,
    currentUser.company,
    appliedFilters.companies,
    appliedFilters.jobFamilies,
    reportPositions
  ]);

  // Dynamic Cross-Tab Matrix computation
  const crossTab = useMemo(() => {
    let rowTitle = '';
    let colTitle = '';
    let rowKeys: string[] = [];
    let colKeys: string[] = [];
    const matrix = new Map<string, Map<string, number>>();
    let highlightDiagonal = false;

    const addCell = (r: string, c: string) => {
      if (!matrix.has(r)) matrix.set(r, new Map());
      const rowMap = matrix.get(r)!;
      rowMap.set(c, (rowMap.get(c) || 0) + 1);
    };

    if (crossTabMode === 'grade_vs_personal') {
      rowTitle = 'پایه سمت سازمانی';
      colTitle = 'پایه شخصی شاغل';
      highlightDiagonal = true;
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        const perG = resolveValidPersonalGrade(p);
        if (p.occupancyStatus !== 'دارای شاغل' && !perG) return;
        const rg = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
        const cg = perG || 'بدون پایه شخصی';
        rSet.add(rg);
        cSet.add(cg);
        addCell(rg, cg);
      });
      rowKeys = Array.from(rSet).sort(comparePositionGrades);
      colKeys = Array.from(cSet).sort(comparePositionGrades);
    } else if (crossTabMode === 'degree_vs_occupant_degree') {
      rowTitle = 'تحصیلات مبنای سمت';
      colTitle = 'تحصیلات شاغل';
      highlightDiagonal = true;
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const rd = getCrossTabDegreeLabel(p.degreeLevel);
        const cd = getCrossTabDegreeLabel(p.occupantDegreeLevel);
        rSet.add(rd);
        cSet.add(cd);
        addCell(rd, cd);
      });
      rowKeys = [
        ...ORDERED_DEGREES.filter(d => rSet.has(d)),
        ...(rSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
      colKeys = [
        ...ORDERED_DEGREES.filter(d => cSet.has(d)),
        ...(cSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
    } else if (crossTabMode === 'family_vs_company') {
      rowTitle = 'خانواده شغلی';
      colTitle = 'شرکت اصلی';
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        const rf = p.jobFamilyName ? `${p.jobFamilyName} (${toPersianDigits(p.jobFamilyCode)})` : MISSING_DATA_LABEL;
        const cc = COMPANIES[p.company].shortName;
        rSet.add(rf);
        cSet.add(cc);
        addCell(rf, cc);
      });
      rowKeys = Array.from(rSet).sort((a, b) => a.localeCompare(b, 'fa'));
      colKeys = COMPANY_ORDER.map(c => COMPANIES[c].shortName).filter(name => cSet.has(name));
    } else if (crossTabMode === 'grade_vs_occupant_degree') {
      rowTitle = 'پایه سمت سازمانی';
      colTitle = 'تحصیلات شاغل';
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const rg = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
        const cd = getCrossTabDegreeLabel(p.occupantDegreeLevel);
        rSet.add(rg);
        cSet.add(cd);
        addCell(rg, cd);
      });
      rowKeys = Array.from(rSet).sort(comparePositionGrades);
      colKeys = [
        ...ORDERED_DEGREES.filter(d => cSet.has(d)),
        ...(cSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
    } else if (crossTabMode === 'age_vs_service') {
      rowTitle = 'گروه سنی شاغلین';
      colTitle = 'سابقه خدمت';
      const rSet = new Set<AgeBucketKey>();
      const cSet = new Set<ServiceBucketKey>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const rk = getAgeBucket(getOccupantAge(p, todayJalali));
        const ck = getServiceBucket(getOccupantServiceYears(p, currentJalaliYear));
        rSet.add(rk);
        cSet.add(ck);
        addCell(AGE_BUCKET_LABELS[rk], SERVICE_BUCKET_LABELS[ck]);
      });
      const orderedAges: AgeBucketKey[] = [
        ...AGE_BUCKET_OPTIONS.map(o => o.key),
        'MISSING'
      ];
      const orderedSvc: ServiceBucketKey[] = [
        ...SERVICE_BUCKET_OPTIONS.map(o => o.key),
        'MISSING'
      ];
      rowKeys = orderedAges.filter(k => rSet.has(k)).map(k => AGE_BUCKET_LABELS[k]);
      colKeys = orderedSvc.filter(k => cSet.has(k)).map(k => SERVICE_BUCKET_LABELS[k]);
    } else if (crossTabMode === 'gender_vs_degree') {
      rowTitle = 'جنسیت شاغلین';
      colTitle = 'تحصیلات شاغل';
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const rg = getOccupantGender(p, isUsingRealData);
        const cd = getCrossTabDegreeLabel(p.occupantDegreeLevel);
        rSet.add(rg);
        cSet.add(cd);
        addCell(rg, cd);
      });
      rowKeys = ['مرد', 'زن', MISSING_DATA_LABEL].filter(g => rSet.has(g));
      colKeys = [
        ...ORDERED_DEGREES.filter(d => cSet.has(d)),
        ...(cSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
    } else if (crossTabMode === 'hiring_type_vs_occupant_degree') {
      rowTitle = 'نوع استخدام (نوع جذب محرمانه)';
      colTitle = 'تحصیلات شاغل';
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const rh = getReportHiringType(p, isUsingRealData);
        const cd = getCrossTabDegreeLabel(p.occupantDegreeLevel);
        rSet.add(rh);
        cSet.add(cd);
        addCell(rh, cd);
      });
      const htStandardSet = new Set<string>(HIRING_TYPES);
      const extraHts = Array.from(rSet)
        .filter(h => h !== MISSING_DATA_LABEL && !htStandardSet.has(h))
        .sort((a, b) => a.localeCompare(b, 'fa'));
      rowKeys = [
        ...HIRING_TYPES.filter(h => rSet.has(h)),
        ...extraHts,
        ...(rSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
      colKeys = [
        ...ORDERED_DEGREES.filter(d => cSet.has(d)),
        ...(cSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
    } else {
      rowTitle = 'رابطه استخدامی';
      colTitle = 'تحصیلات شاغل';
      const rSet = new Set<string>();
      const cSet = new Set<string>();
      reportPositions.forEach(p => {
        if (p.occupancyStatus !== 'دارای شاغل') return;
        const re = getReportEmploymentType(p, isUsingRealData);
        const cd = getCrossTabDegreeLabel(p.occupantDegreeLevel);
        rSet.add(re);
        cSet.add(cd);
        addCell(re, cd);
      });
      const baseStandardList: string[] = [...EMPLOYMENT_TYPES, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES];
      const empStandardSet = new Set<string>(baseStandardList);
      const presentStandard = EMPLOYMENT_TYPES.filter(e => rSet.has(e));
      const extraEmps = Array.from(rSet)
        .filter(e => e !== MISSING_DATA_LABEL && !empStandardSet.has(e))
        .sort((a, b) => a.localeCompare(b, 'fa'));
      rowKeys = [
        ...(rSet.size === 0
          ? baseStandardList
          : isUsingRealData
          ? [...presentStandard, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES, ...extraEmps]
          : [...baseStandardList, ...extraEmps]),
        ...(rSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
      colKeys = [
        ...ORDERED_DEGREES.filter(d => cSet.has(d)),
        ...(cSet.has(MISSING_DATA_LABEL) ? [MISSING_DATA_LABEL] : [])
      ];
    }

    const rowTotals = rowKeys.map(r =>
      colKeys.reduce((acc, c) => acc + (matrix.get(r)?.get(c) || 0), 0)
    );
    const colTotals = colKeys.map(c =>
      rowKeys.reduce((acc, r) => acc + (matrix.get(r)?.get(c) || 0), 0)
    );
    const grandTotal = rowTotals.reduce((a, b) => a + b, 0);

    return { rowTitle, colTitle, rowKeys, colKeys, matrix, rowTotals, colTotals, grandTotal, highlightDiagonal };
  }, [reportPositions, crossTabMode, currentJalaliYear, todayJalali, isUsingRealData]);

  // Active filter summary labels
  const activeFilterTags = useMemo(() => {
    const tags: { label: string; value: string }[] = [];
    if (appliedFilters.companies.length > 0) {
      tags.push({
        label: 'شرکت',
        value: appliedFilters.companies.map(c => COMPANIES[c].shortName).join('، ')
      });
    }
    if (appliedFilters.managements.length > 0) {
      tags.push({ label: 'شرکت فرعی', value: appliedFilters.managements.join('، ') });
    }
    if (appliedFilters.jobFamilies.length > 0) {
      const names = appliedFilters.jobFamilies.map(
        code => OIL_JOB_FAMILIES.find(f => f.familyCode === code)?.familyName || code
      );
      tags.push({ label: 'خانواده شغلی', value: names.join('، ') });
    }
    if (appliedFilters.jobSubFamilies.length > 0) {
      const names = appliedFilters.jobSubFamilies.map(key => {
        const [famCode, subCode] = key.split(':');
        const fam = OIL_JOB_FAMILIES.find(f => f.familyCode === famCode);
        const sf = fam?.subFamilies.find(s => s.subFamilyCode === subCode);
        if (!sf) return key;
        return appliedFilters.jobFamilies.length === 1
          ? sf.subFamilyName
          : `${sf.subFamilyName} (${fam?.familyName || famCode})`;
      });
      tags.push({ label: 'زیرخانواده شغلی', value: names.join('، ') });
    }
    if (appliedFilters.positionGrades.length > 0) {
      tags.push({
        label: 'پایه سازمانی',
        value: appliedFilters.positionGrades
          .map(g => (g === NO_POSITION_GRADE_FILTER_VALUE || g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : formatPositionGrade(g)))
          .join('، ')
      });
    }
    if (appliedFilters.personalGrades.length > 0) {
      tags.push({
        label: 'پایه شخصی',
        value: appliedFilters.personalGrades.map(g => formatPositionGrade(g)).join('، ')
      });
    }
    if (appliedFilters.positionDegrees.length > 0) {
      tags.push({ label: 'تحصیلات سمت', value: appliedFilters.positionDegrees.join('، ') });
    }
    if (appliedFilters.occupantDegrees.length > 0) {
      tags.push({ label: 'تحصیلات شاغل', value: appliedFilters.occupantDegrees.join('، ') });
    }
    if (appliedFilters.occupancyStatuses.length > 0) {
      tags.push({ label: 'تصدی', value: appliedFilters.occupancyStatuses.join('، ') });
    }
    if (appliedFilters.occupantGenders.length > 0) {
      tags.push({ label: 'جنسیت شاغلین', value: appliedFilters.occupantGenders.join('، ') });
    }
    if (appliedFilters.occupantAgeGroups.length > 0) {
      tags.push({
        label: 'سن شاغلین',
        value: appliedFilters.occupantAgeGroups.map(k => AGE_BUCKET_LABELS[k]).join('، ')
      });
    }
    if (appliedFilters.occupantServiceGroups.length > 0) {
      tags.push({
        label: 'سابقه خدمت شاغلین',
        value: appliedFilters.occupantServiceGroups.map(k => SERVICE_BUCKET_LABELS[k]).join('، ')
      });
    }
    if (appliedFilters.employmentTypes.length > 0) {
      tags.push({ label: 'رابطه استخدامی', value: appliedFilters.employmentTypes.join('، ') });
    }
    if (appliedFilters.generalRecruitmentTypes.length > 0) {
      tags.push({ label: 'نوع استخدام', value: appliedFilters.generalRecruitmentTypes.join('، ') });
    }
    if (appliedFilters.postTypes.length > 0) {
      tags.push({
        label: 'کد سمت',
        value: appliedFilters.postTypes
          .map(code => formatPostTypeDisplayLabel(code, postTypeNameMap.get(code) || ''))
          .join('، ')
      });
    }
    if (appliedFilters.provinces.length > 0) {
      tags.push({ label: 'استان', value: appliedFilters.provinces.join('، ') });
    }
    if (appliedFilters.specialConditions.length > 0) {
      tags.push({
        label: 'وضعیت ویژه',
        value: appliedFilters.specialConditions.map(c => SPECIAL_CONDITION_LABELS[c]).join('، ')
      });
    }
    return tags;
  }, [appliedFilters, postTypeNameMap]);

  const scopedWaitingEntries = useMemo(() => {
    return waitingEntries.filter(e => {
      if (isCompanyScoped && e.company && !canUserAccessCompany(currentUser, e.company)) {
        return false;
      }
      if (appliedFilters.companies.length > 0 && e.company && !appliedFilters.companies.includes(e.company)) {
        return false;
      }
      return true;
    });
  }, [waitingEntries, isCompanyScoped, currentUser, appliedFilters.companies]);

  const scopedContractorEntries = useMemo(() => {
    return contractorEntries.filter(e => {
      if (isCompanyScoped && e.company && !canUserAccessCompany(currentUser, e.company)) {
        return false;
      }
      if (appliedFilters.companies.length > 0 && e.company && !appliedFilters.companies.includes(e.company)) {
        return false;
      }
      return true;
    });
  }, [contractorEntries, isCompanyScoped, currentUser, appliedFilters.companies]);

  const scopedTempContractEntries = useMemo(() => {
    return tempContractEntries.filter(e => {
      if (isCompanyScoped && e.company && !canUserAccessCompany(currentUser, e.company)) {
        return false;
      }
      if (appliedFilters.companies.length > 0 && e.company && !appliedFilters.companies.includes(e.company)) {
        return false;
      }
      return true;
    });
  }, [tempContractEntries, isCompanyScoped, currentUser, appliedFilters.companies]);

  const reportTodayJalali = useMemo(() => getTodayJalaliParts(), []);

  const vacantWaitingReportStats = useMemo(
    () => computeVacantAndWaitingReportStats(reportPositions, scopedWaitingEntries, reportTodayJalali),
    [reportPositions, scopedWaitingEntries, reportTodayJalali]
  );

  const informalReportStats = useMemo(
    () =>
      computeInformalWorkforceReportStats(
        reportPositions,
        scopedContractorEntries,
        scopedTempContractEntries
      ),
    [reportPositions, scopedContractorEntries, scopedTempContractEntries]
  );

  // Cohesive formal narrative report synthesized from current filtered dataset
  const cohesiveNarrativeParagraphs = useMemo(() => {
    if (reportPositions.length === 0) return [];

    const scopeLabel = scopedCompanyInfo
      ? scopedCompanyInfo.name
      : 'وزارت نفت و شرکت‌های اصلی تابعه';
    const filterSummaryText =
      activeFilterTags.length > 0
        ? `با اعمال فیلترهای «${activeFilterTags.map(t => `${t.label}: ${t.value}`).join('؛ ')}»`
        : 'در نمای جامع کل جامعه آماری بدون محدودیت فیلتر';

    const sortedCompanies = [...analytics.companyRows].sort((a, b) => b.total - a.total);
    const companyLeadText =
      sortedCompanies.length > 1
        ? `از منظر توزیع سازمانی، بیشترین سهم سمت‌های این برش در ${sortedCompanies[0].name} (${toPersianDigits(sortedCompanies[0].total)} سمت معادل ${toPersianDigits(Math.round((sortedCompanies[0].total / analytics.total) * 100))}٪) و پس از آن در ${sortedCompanies[1].name} (${toPersianDigits(sortedCompanies[1].total)} سمت) متمرکز است.`
        : sortedCompanies.length === 1
        ? `تمامی سمت‌های این برش در حوزه ${sortedCompanies[0].name} قرار دارند.`
        : '';

    const knownGenderTotal = analytics.genderCounts.male + analytics.genderCounts.female;
    const demographicBits: string[] = [];
    if (knownGenderTotal > 0) {
      const malePct = Math.round((analytics.genderCounts.male / knownGenderTotal) * 100);
      const femalePct = 100 - malePct;
      demographicBits.push(
        `ترکیب جنسیتی شاغلین شامل ${toPersianDigits(analytics.genderCounts.male)} مرد (${toPersianDigits(malePct)}٪) و ${toPersianDigits(analytics.genderCounts.female)} زن (${toPersianDigits(femalePct)}٪) است`
      );
    }
    if (analytics.avgAge !== null) {
      demographicBits.push(`میانگین سنی شاغلین ${toPersianDigits(analytics.avgAge)} سال`);
    }
    if (analytics.avgServiceYears !== null) {
      demographicBits.push(`میانگین سابقه خدمت ${toPersianDigits(analytics.avgServiceYears)} سال`);
    }
    const demographicSummaryText =
      demographicBits.length > 0 ? `از نظر مشخصات فردی، ${demographicBits.join(' و ')}.` : '';

    const employmentSummaryText =
      analytics.topEmploymentTypes.length > 0
        ? `در ترکیب رابطه استخدامی شاغلین، سهم اصلی به ترتیب مربوط به ${analytics.topEmploymentTypes
            .slice(0, 3)
            .map(
              ([emp, cnt]) =>
                `«${emp}» (${toPersianDigits(cnt)} نفر، ${toPersianDigits(
                  analytics.occupied > 0 ? Math.round((cnt / analytics.occupied) * 100) : 0
                )}٪)`
            )
            .join('، ')} است.`
        : '';

    const p1 = `بر اساس داده‌های ثبت‌شده در ${scopeLabel} ${filterSummaryText}، مجموعاً ${toPersianDigits(
      analytics.total
    )} سمت سازمانی شناسایی شد که از این تعداد، ${toPersianDigits(
      analytics.occupied
    )} سمت (${toPersianDigits(analytics.occupiedPct)}٪) دارای شاغل و ${toPersianDigits(
      analytics.vacant
    )} سمت (${toPersianDigits(analytics.vacantPct)}٪) در وضعیت بلاتصدی قرار دارد. ${
      analytics.topFamily
        ? `بیشترین تمرکز ساختاری در خانواده شغلی «${analytics.topFamily.name}» با ${toPersianDigits(
            analytics.topFamily.total
          )} سمت${
            analytics.topSubFamily
              ? ` و به‌طور ویژه در زیرخانواده «${analytics.topSubFamily[0]}» (${toPersianDigits(
                  analytics.topSubFamily[1]
                )} سمت)`
              : ''
          } مشاهده می‌شود. `
        : ''
    }${companyLeadText} ${demographicSummaryText} ${employmentSummaryText}`.trim();

    let p2 = '';
    if (analytics.gradeComparedTotal > 0) {
      const matchPct = Math.round((analytics.gradeMatch / analytics.gradeComparedTotal) * 100);
      const highPct = Math.round((analytics.gradePersonalHigher / analytics.gradeComparedTotal) * 100);
      const lowOver4Pct = Math.round((analytics.gradeLowerOver4 / analytics.gradeComparedTotal) * 100);
      const noPosGradeNote =
        analytics.personalWithNoPosGrade > 0
          ? `؛ همچنین ${toPersianDigits(analytics.personalWithNoPosGrade)} نفر دیگر دارای پایه شخصی در سمت‌های فاقد پایه سازمانی هستند`
          : '';
      const famParts: string[] = [];
      if (analytics.topGradeSameFamily) {
        famParts.push(
          `بیشترین هم‌پایه (Same) در خانواده شغلی «${analytics.topGradeSameFamily.name || MISSING_DATA_LABEL}» (${toPersianDigits(analytics.topGradeSameFamily.gradeSame)} نفر)`
        );
      }
      if (analytics.topGradeDownFamily) {
        famParts.push(
          `بیشترین Down Grade در خانواده شغلی «${analytics.topGradeDownFamily.name || MISSING_DATA_LABEL}» (${toPersianDigits(analytics.topGradeDownFamily.gradeDown)} نفر)`
        );
      }
      if (analytics.topGradeLowerOver4Family) {
        famParts.push(
          `بیشترین انتصاب در سمت‌های با پایه بیش از ۴ پایه بالاتر از پایه شخصی (Up > ۴) در خانواده شغلی «${analytics.topGradeLowerOver4Family.name || MISSING_DATA_LABEL}» (${toPersianDigits(analytics.topGradeLowerOver4Family.gradeLowerOver4)} نفر)`
        );
      }
      const famText = famParts.length > 0 ? ` ${famParts.join('، ')} ثبت شده است.` : '';
      p2 = `در مجموع ${toPersianDigits(
        analytics.totalWithPersonalGrade
      )} نفر دارای پایه شخصی ثبت‌شده هستند. در ارزیابی هم‌ترازی پایه شخصی با پایه سمت‌های سازمانی (مجموع ${toPersianDigits(
        analytics.gradeComparedTotal
      )} نفر دارای داده کامل${noPosGradeNote})، ${toPersianDigits(analytics.gradeMatch)} نفر (${toPersianDigits(
        matchPct
      )}٪) هم‌پایه با جایگاه سازمانی (Same)، ${toPersianDigits(
        analytics.gradePersonalHigher
      )} نفر (${toPersianDigits(
        highPct
      )}٪) دارای پایه شخصی بالاتر از پایه سمت (Down Grade) و ${toPersianDigits(
        analytics.gradeLowerOver4
      )} نفر (${toPersianDigits(
        lowOver4Pct
      )}٪) — با توجه به اینکه مطابق مقررات جاری پایه سمت حداکثر می‌تواند ۴ پایه بالاتر از پایه شخصی باشد — در سمت‌هایی انتصاب دارند که پایه سمت بیش از ۴ پایه از پایه شخصی شاغل بالاتر است (Up > ۴).${
        analytics.topPosGrade && analytics.topPersonalGrade
          ? ` بیشترین فراوانی در پایه‌های سازمانی مربوط به ${
              analytics.topPosGrade[0] === NO_POSITION_GRADE_LABEL
                ? `گروه «${NO_POSITION_GRADE_LABEL}»`
                : `پایه ${formatPositionGrade(analytics.topPosGrade[0])}`
            } (${toPersianDigits(
              analytics.topPosGrade[1]
            )} سمت) و در پایه‌های شخصی مربوط به پایه ${formatPositionGrade(
              analytics.topPersonalGrade[0]
            )} (${toPersianDigits(analytics.topPersonalGrade[1])} نفر) است.`
          : ''
      }${famText}`;
    } else if (analytics.totalWithPersonalGrade > 0) {
      p2 = `در مجموع ${toPersianDigits(
        analytics.totalWithPersonalGrade
      )} نفر دارای پایه شخصی ثبت‌شده هستند، اما در برش انتخاب‌شده پایه سازمانی معتبری برای مقایسه تراز پایه‌ها ثبت نشده است.`;
    } else {
      p2 =
        'در برش انتخاب‌شده، اطلاعات هم‌زمان پایه سمت سازمانی و پایه شخصی شاغل برای تحلیل مقایسه پایه‌ها موجود نیست یا سمت‌ها بلاتصدی هستند.';
    }

    let p3 = '';
    if (analytics.degreeComparedTotal > 0) {
      const degMatchPct = Math.round((analytics.degreeMatch / analytics.degreeComparedTotal) * 100);
      p3 = `از حیث تطابق سطح تحصیلات شاغلین با شرایط احراز مبنای سمت، از میان ${toPersianDigits(
        analytics.degreeComparedTotal
      )} شاغل ارزیابی‌شده، ${toPersianDigits(analytics.degreeMatch)} نفر (${toPersianDigits(
        degMatchPct
      )}٪) دارای مدرک منطبق با سطح مبنای سمت هستند. همچنین ${toPersianDigits(
        analytics.degreeOccupantHigher
      )} نفر دارای مدرک تحصیلی بالاتر از سطح مبنای سمت هستند که نشان‌دهنده سرمایه علمی مازاد در این گروه است و ${toPersianDigits(
        analytics.degreeOccupantLower
      )} نفر دارای مدرک پایین‌تر از سطح مبنا می‌باشند.${
        analytics.topPosDegree && analytics.topOccDegree
          ? ` مقطع تحصیلی غالب در شرایط احراز سمت‌ها «${analytics.topPosDegree[0]}» (${toPersianDigits(
              analytics.topPosDegree[1]
            )} سمت) و در میان شاغلین «${analytics.topOccDegree[0]}» (${toPersianDigits(
              analytics.topOccDegree[1]
            )} نفر) است.`
          : ''
      }`;
    } else {
      p3 =
        'در این محدوده، داده مقایسه‌ای برای تطابق مدرک تحصیلی شاغل با مقطع مبنای سمت وجود ندارد.';
    }

    const retPct =
      analytics.occupied > 0 ? Math.round((analytics.nearRetirementCount / analytics.occupied) * 100) : 0;
    const recommendations: string[] = [];
    if (analytics.vacantPct >= 25) {
      recommendations.push(
        `با توجه به نرخ قابل‌توجه بلاتصدی (${toPersianDigits(analytics.vacantPct)}٪)، تسریع در تعیین‌تکلیف شیوه‌های جذب و فعال‌سازی درخواست‌های استخدامی برای سمت‌های بلاتصدی اولویت دارد`
      );
    }
    if (analytics.gradePersonalLower > analytics.gradePersonalHigher && analytics.gradePersonalLower > 0) {
      recommendations.push(
        'سهم بیشتر شاغلین با پایه شخصی پایین‌تر از سمت، بازنگری مسیر کارراهه و تسریع فرآیند ارزیابی و ارتقاء پایه را ایجاب می‌کند'
      );
    } else if (analytics.gradePersonalHigher > 0) {
      recommendations.push(
        'بهره‌گیری از شاغلین با پایه شخصی بالاتر از پایه سمت به‌عنوان ذخیره مدیریتی و کاندیدای جانشینی سمت‌های بلاتصدی توصیه می‌شود'
      );
    }
    if (analytics.degreeOccupantLower > 0) {
      recommendations.push(
        'برای شاغلین با شکاف تحصیلی نسبت به شرایط احراز مبنا، استفاده از سازوکار رشته/مقطع جایگزین یا توانمندسازی علمی در دستور کار قرار گیرد'
      );
    }
    if (analytics.nearRetirementCount > 0) {
      recommendations.push(
        `به‌دلیل قرار داشتن ${toPersianDigits(analytics.nearRetirementCount)} شاغل (${toPersianDigits(
          retPct
        )}٪ از شاغلین این برش) در آستانه بازنشستگی، تدوین برنامه جانشین‌پروری و انتقال دانش پیش از خروج ضروری است`
      );
    }

    const p4 = `در ارزیابی ریسک‌های نگهداشت، ${toPersianDigits(
      analytics.nearRetirementCount
    )} نفر (${toPersianDigits(retPct)}٪ شاغلین) در آستانه بازنشستگی، ${toPersianDigits(
      analytics.deferredCount
    )} نفر دارای مجوز تعویق بازنشستگی و ${toPersianDigits(
      analytics.veteranCount
    )} نفر مشمول تبدیل وضعیت ایثارگری شناسایی شدند. از نظر وضعیت ساختاری نیز ${toPersianDigits(
      analytics.keyPositionCount
    )} سمت ماهیت کلیدی، ${toPersianDigits(analytics.activeReqCount)} سمت دارای درخواست فعال جذب و ${toPersianDigits(
      analytics.blockedCount
    )} سمت در وضعیت بلوکه ساختار ثبت شده است. جمع‌بندی پیشنهادی: ${
      recommendations.length > 0
        ? recommendations.join('؛ ') + '.'
        : 'توازن کلی شاخص‌های این برش در وضعیت مطلوب و متعادل ارزیابی می‌شود.'
    }`;

    const waitingNarrativeText = vacantWaitingReportStats.waitingUploaded
      ? `همچنین بر اساس فایل مجزای بارگذاری‌شده، ${toPersianDigits(
          vacantWaitingReportStats.waitingTotal
        )} نفر به عنوان افراد منتظر سمت (بدون پایه سمت)${
          vacantWaitingReportStats.waitingAvgAge !== null
            ? ` با میانگین سنی ${toPersianDigits(vacantWaitingReportStats.waitingAvgAge)} سال`
            : ''
        }${
          vacantWaitingReportStats.waitingAvgTenure !== null
            ? ` و میانگین سابقه ${toPersianDigits(vacantWaitingReportStats.waitingAvgTenure)} سال`
            : ''
        } شناسایی شده‌اند.`
      : 'فایل اکسل مجزای افراد منتظر سمت هنوز بارگذاری نشده است.';

    const informalNarrativeText = `در بخش نیروهای غیر رسمی (کارگری-غیر رسمی)، مجموعاً ${toPersianDigits(
      informalReportStats.total
    )} نفر شامل ${toPersianDigits(
      informalReportStats.fixedTermCount
    )} نفر قرارداد مدت معین (از فایل اصلی)، ${toPersianDigits(
      informalReportStats.contractorCount
    )} نفر پیمانکاری (${
      informalReportStats.hasUploadedContractors ? 'از فایل مستقل' : 'منتظر بارگذاری فایل مستقل'
    }) و ${toPersianDigits(informalReportStats.tempContractCount)} نفر قرارداد مدت موقت (${
      informalReportStats.hasUploadedTemp ? 'از فایل مستقل' : 'منتظر بارگذاری فایل مستقل'
    }) ثبت شده است.`;

    const p5 = `در بررسی وضعیت سمت‌های بلاتصدی، ${toPersianDigits(
      vacantWaitingReportStats.vacantTotal
    )} سمت (${toPersianDigits(vacantWaitingReportStats.vacantPct)}٪ از کل برش) بلاتصدی است که از این تعداد ${toPersianDigits(
      vacantWaitingReportStats.vacantWithReq
    )} سمت دارای درخواست فعال جذب، ${toPersianDigits(
      vacantWaitingReportStats.vacantWithoutReq
    )} سمت فاقد درخواست جذب، ${toPersianDigits(
      vacantWaitingReportStats.vacantBlocked
    )} سمت بلوکه ساختار و ${toPersianDigits(
      vacantWaitingReportStats.vacantKey
    )} سمت کلیدی می‌باشد. ${waitingNarrativeText} ${informalNarrativeText}`;

    return [
      { title: '۱. ساختار کلی، تصدی و توزیع سازمانی', text: p1 },
      { title: '۲. تراز پایه شخصی شاغلین و پایه سازمانی سمت‌ها', text: p2 },
      { title: '۳. انطباق سطح تحصیلات و سرمایه علمی', text: p3 },
      { title: '۴. ریسک‌های بازنشستگی، ساختار و جمع‌بندی راهبردی', text: p4 },
      { title: '۵. وضعیت سمت‌های بلاتصدی، افراد منتظر سمت و نیروهای غیر رسمی', text: p5 }
    ];
  }, [
    reportPositions.length,
    scopedCompanyInfo,
    activeFilterTags,
    analytics,
    vacantWaitingReportStats,
    informalReportStats
  ]);

  const handleCopyNarrative = async () => {
    if (cohesiveNarrativeParagraphs.length === 0) return;
    const fullText = [
      `گزارش تحلیلی وضعیت نیروی انسانی (${generatedAt})`,
      ...cohesiveNarrativeParagraphs.map(p => `${p.title}\n${p.text}`)
    ].join('\n\n');
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedNarrative(true);
      setTimeout(() => setCopiedNarrative(false), 2500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  // CSV Export for analytical report
  const handleExportCsv = () => {
    const headers = [
      'شماره سمت',
      'عنوان سمت',
      'شرکت اصلی',
      'شرکت فرعی / مدیریت',
      'خانواده شغلی',
      'زیرخانواده شغلی',
      'وضعیت تصدی',
      'نام شاغل',
      'جنسیت شاغل',
      'سن شاغل',
      'سابقه خدمت شاغل (سال)',
      'رابطه استخدامی',
      'نوع استخدام (نوع جذب محرمانه)',
      'پایه سمت سازمانی',
      'پایه شخصی شاغل',
      'تراز پایه شخصی و سازمانی',
      'تحصیلات مبنای سمت',
      'تحصیلات شاغل',
      'تراز تحصیلی',
      'در آستانه بازنشستگی',
      'دارای تعویق بازنشستگی',
      'تبدیل وضعیت ایثارگری',
      'وضعیت درخواست جذب'
    ];

    const gradeMatchLabel = (p: Position) => {
      const st = getGradeMatchStatus(p);
      if (st === 'match') return 'منطبق';
      if (st === 'personal_higher') return 'پایه شخصی بالاتر از سمت';
      if (st === 'personal_lower') return 'پایه شخصی پایین‌تر از سمت';
      return '—';
    };

    const degreeMatchLabel = (p: Position) => {
      const st = getDegreeMatchStatus(p);
      if (st === 'match') return 'منطبق';
      if (st === 'occupant_higher') return 'تحصیلات شاغل بالاتر از مبنا';
      if (st === 'occupant_lower') return 'تحصیلات شاغل پایین‌تر از مبنا';
      return '—';
    };

    const rows = reportPositions.map(p => {
      const occAge = getOccupantAge(p, todayJalali);
      const occSvc = getOccupantServiceYears(p, currentJalaliYear);
      const occGender = p.occupancyStatus === 'دارای شاغل' ? getOccupantGender(p, isUsingRealData) : '—';
      const empType = p.occupancyStatus === 'دارای شاغل' ? getReportEmploymentType(p, isUsingRealData) : '—';
      const hiringType = p.occupancyStatus === 'دارای شاغل' ? getReportHiringType(p, isUsingRealData) : '—';
      return [
        `"${p.positionNumber}"`,
        `"${p.title.replace(/"/g, '""')}"`,
        `"${COMPANIES[p.company].name}"`,
        `"${(p.management || '').replace(/"/g, '""')}"`,
        `"${p.jobFamilyName}"`,
        `"${p.jobSubFamilyName}"`,
        `"${p.occupancyStatus}"`,
        `"${(p.occupantName || '—').replace(/"/g, '""')}"`,
        `"${occGender}"`,
        `"${occAge !== null ? occAge : '—'}"`,
        `"${occSvc !== null ? occSvc : '—'}"`,
        `"${empType}"`,
        `"${hiringType.replace(/"/g, '""')}"`,
        `"${normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL}"`,
        `"${normalizePositionGrade(p.occupantPersonalGrade) || '—'}"`,
        `"${gradeMatchLabel(p)}"`,
        `"${p.degreeLevel}"`,
        `"${p.occupantDegreeLevel || '—'}"`,
        `"${degreeMatchLabel(p)}"`,
        `"${isPositionNearRetirement(p, 2) ? 'بله' : 'خیر'}"`,
        `"${hasEffectiveRetirementDeferral(p, deferredPersonnelCodes) ? 'بله' : 'خیر'}"`,
        `"${p.veteranConversionLicense || '—'}"`,
        `"${p.requestStatus}"`
      ];
    });

    const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `analytical-hr-report-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Indicator & Filter Builder */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-visible print:hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 rounded-t-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-[13px] font-bold text-slate-900">انتخاب شاخص‌ها و فیلتر متغیرهای گزارش</h3>
            </div>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
          {/* Primary 12 Indicators in Compact 6-Column Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {/* 1. Companies (or Scoped Company Badge) */}
            {isCompanyScoped && scopedCompanyInfo ? (
              <div>
                <div className="flex items-center justify-between gap-1 mb-1 px-0.5">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1 min-w-0">
                    <Building2 className="w-3 h-3 text-slate-700 shrink-0" />
                    <span className="truncate">شرکت اصلی / ستاد</span>
                  </span>
                  <span className="text-[9px] px-1 py-0.5 rounded bg-slate-100 text-slate-500 font-medium shrink-0 leading-none">
                    محدوده
                  </span>
                </div>
                <div
                  title={scopedCompanyLabel}
                  className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 flex items-center text-[11px] font-bold text-slate-800 truncate"
                >
                  {scopedCompanyLabel}
                </div>
              </div>
            ) : (
              <ReportMultiSelectCombo
                comboKey="companies"
                label="شرکت اصلی / ستاد"
                icon={<Building2 className="w-3.5 h-3.5 text-slate-700" />}
                options={COMPANY_ORDER.map(code => ({
                  value: code,
                  label: COMPANIES[code].shortName,
                  subtitle: COMPANIES[code].name
                }))}
                selectedValues={draftFilters.companies}
                onToggle={val =>
                  setDraftFilters(f => ({
                    ...f,
                    companies: toggleArrayItem(f.companies, val as CompanyCode),
                    managements: []
                  }))
                }
                onSelectValues={vals =>
                  setDraftFilters(f => ({
                    ...f,
                    companies: vals as CompanyCode[],
                    managements: []
                  }))
                }
                onSelectAll={() =>
                  setDraftFilters(f => ({ ...f, companies: [], managements: [] }))
                }
                allLabel="همه شرکت‌های اصلی و ستاد"
                searchable={false}
                isOpen={openComboKey === 'companies'}
                onToggleOpen={() =>
                  setOpenComboKey(k => (k === 'companies' ? null : 'companies'))
                }
                onClose={() => setOpenComboKey(null)}
              />
            )}

            {/* 2. Job Family */}
            <ReportMultiSelectCombo
              comboKey="jobFamilies"
              label="خانواده شغلی"
              icon={<Briefcase className="w-3.5 h-3.5 text-indigo-600" />}
              options={OIL_JOB_FAMILIES.map(f => ({
                value: f.familyCode,
                label: f.familyName,
                code: f.familyCode
              }))}
              selectedValues={draftFilters.jobFamilies}
              onToggle={code =>
                setDraftFilters(f => {
                  const nextFamilies = toggleArrayItem(f.jobFamilies, code);
                  const nextSubFamilies =
                    nextFamilies.length > 0
                      ? f.jobSubFamilies.filter(k => nextFamilies.includes(k.split(':')[0]))
                      : f.jobSubFamilies;
                  return {
                    ...f,
                    jobFamilies: nextFamilies,
                    jobSubFamilies: nextSubFamilies
                  };
                })
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  jobFamilies: vals,
                  jobSubFamilies:
                    vals.length > 0
                      ? f.jobSubFamilies.filter(k => vals.includes(k.split(':')[0]))
                      : f.jobSubFamilies
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, jobFamilies: [], jobSubFamilies: [] }))
              }
              allLabel="همه خانواده‌های شغلی"
              searchPlaceholder="جستجو در خانواده‌های شغلی..."
              searchable
              isOpen={openComboKey === 'jobFamilies'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'jobFamilies' ? null : 'jobFamilies'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 3. Job Sub-Family */}
            <ReportMultiSelectCombo
              comboKey="jobSubFamilies"
              label="زیرخانواده شغلی"
              icon={<GitBranch className="w-3.5 h-3.5 text-amber-600" />}
              options={availableSubFamilyOptions.map(sf => ({
                value: sf.key,
                label: sf.subFamilyName,
                subtitle: draftFilters.jobFamilies.length !== 1 ? sf.familyName : undefined,
                code: `${sf.familyCode}${sf.subFamilyCode}`
              }))}
              selectedValues={draftFilters.jobSubFamilies}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  jobSubFamilies: toggleArrayItem(f.jobSubFamilies, val)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({ ...f, jobSubFamilies: vals }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, jobSubFamilies: [] }))
              }
              allLabel="همه زیرخانواده‌های شغلی"
              searchPlaceholder="جستجو در زیرخانواده‌ها..."
              searchable
              isOpen={openComboKey === 'jobSubFamilies'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'jobSubFamilies' ? null : 'jobSubFamilies'))
              }
              onClose={() => setOpenComboKey(null)}
              emptyMessage="زیرخانواده‌ای با این عبارت یافت نشد"
            />

            {/* 4. Province */}
            <ReportMultiSelectCombo
              comboKey="provinces"
              label="استان محل خدمت"
              icon={<MapPin className="w-3.5 h-3.5 text-emerald-700" />}
              options={availableProvinces.map(prov => ({
                value: prov,
                label: prov
              }))}
              selectedValues={draftFilters.provinces}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  provinces: toggleArrayItem(f.provinces, val)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({ ...f, provinces: vals }))
              }
              onSelectAll={() => setDraftFilters(f => ({ ...f, provinces: [] }))}
              allLabel={`همه استان‌ها (${toPersianDigits(availableProvinces.length)})`}
              searchPlaceholder="جستجوی استان..."
              searchable
              isOpen={openComboKey === 'provinces'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'provinces' ? null : 'provinces'))
              }
              onClose={() => setOpenComboKey(null)}
              emptyMessage="استانی با این نام یافت نشد"
            />

            {/* 5. Position Grade */}
            <ReportMultiSelectCombo
              comboKey="positionGrades"
              label="پایه سمت سازمانی"
              icon={<Layers className="w-3.5 h-3.5 text-blue-600" />}
              options={availablePositionGrades.map(g => ({
                value: g,
                label: g === NO_POSITION_GRADE_FILTER_VALUE ? NO_POSITION_GRADE_LABEL : `پایه ${formatPositionGrade(g)}`
              }))}
              selectedValues={draftFilters.positionGrades}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  positionGrades: toggleArrayItem(f.positionGrades, val)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({ ...f, positionGrades: vals }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, positionGrades: [] }))
              }
              allLabel="همه پایه‌های سازمانی"
              searchPlaceholder="جستجوی پایه..."
              searchable={availablePositionGrades.length > 8}
              isOpen={openComboKey === 'positionGrades'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'positionGrades' ? null : 'positionGrades'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 6. Personal Grade */}
            <ReportMultiSelectCombo
              comboKey="personalGrades"
              label="پایه شخصی شاغل"
              icon={<UserCheck className="w-3.5 h-3.5 text-emerald-600" />}
              options={availableGrades.map(g => ({
                value: g,
                label: `پایه ${formatPositionGrade(g)}`
              }))}
              selectedValues={draftFilters.personalGrades}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  personalGrades: toggleArrayItem(f.personalGrades, val)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({ ...f, personalGrades: vals }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, personalGrades: [] }))
              }
              allLabel="همه پایه‌های شخصی"
              searchPlaceholder="جستجوی پایه..."
              searchable={availableGrades.length > 8}
              isOpen={openComboKey === 'personalGrades'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'personalGrades' ? null : 'personalGrades'))
              }
              onClose={() => setOpenComboKey(null)}
              alignLeftOnLg
            />

            {/* 7. Position Base Degree */}
            <ReportMultiSelectCombo
              comboKey="positionDegrees"
              label="سطح تحصیلات سمت (مبنا)"
              icon={<GraduationCap className="w-3.5 h-3.5 text-violet-600" />}
              options={ORDERED_DEGREES.map(deg => ({
                value: deg,
                label: deg
              }))}
              selectedValues={draftFilters.positionDegrees}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  positionDegrees: toggleArrayItem(f.positionDegrees, val as DegreeLevel)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  positionDegrees: vals as DegreeLevel[]
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, positionDegrees: [] }))
              }
              allLabel="همه مقاطع مبنای سمت"
              searchable={false}
              isOpen={openComboKey === 'positionDegrees'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'positionDegrees' ? null : 'positionDegrees'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 8. Occupant Degree */}
            <ReportMultiSelectCombo
              comboKey="occupantDegrees"
              label="سطح تحصیلات شاغل"
              icon={<GraduationCap className="w-3.5 h-3.5 text-teal-600" />}
              options={ORDERED_DEGREES.map(deg => ({
                value: deg,
                label: deg
              }))}
              selectedValues={draftFilters.occupantDegrees}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  occupantDegrees: toggleArrayItem(f.occupantDegrees, val as DegreeLevel)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  occupantDegrees: vals as DegreeLevel[]
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, occupantDegrees: [] }))
              }
              allLabel="همه مقاطع شاغلین"
              searchable={false}
              isOpen={openComboKey === 'occupantDegrees'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'occupantDegrees' ? null : 'occupantDegrees'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 9. Occupancy Status */}
            <ReportMultiSelectCombo
              comboKey="occupancyStatuses"
              label="وضعیت تصدی"
              icon={<UserCheck className="w-3.5 h-3.5 text-slate-700" />}
              options={[
                { value: 'دارای شاغل', label: 'دارای شاغل' },
                { value: 'بلاتصدی', label: 'بلاتصدی' }
              ]}
              selectedValues={draftFilters.occupancyStatuses}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  occupancyStatuses: toggleArrayItem(
                    f.occupancyStatuses,
                    val as OccupancyFilterValue
                  )
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  occupancyStatuses: vals as OccupancyFilterValue[]
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, occupancyStatuses: [] }))
              }
              allLabel="همه وضعیت‌های تصدی"
              searchable={false}
              isOpen={openComboKey === 'occupancyStatuses'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'occupancyStatuses' ? null : 'occupancyStatuses'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 10. Occupant Gender */}
            <ReportMultiSelectCombo
              comboKey="occupantGenders"
              label="جنسیت شاغلین"
              icon={<Users className="w-3.5 h-3.5 text-pink-600" />}
              options={availableGenderOptions}
              selectedValues={draftFilters.occupantGenders}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  occupantGenders: toggleArrayItem(f.occupantGenders, val)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({ ...f, occupantGenders: vals }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, occupantGenders: [] }))
              }
              allLabel="همه شاغلین (زن و مرد)"
              searchable={false}
              isOpen={openComboKey === 'occupantGenders'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'occupantGenders' ? null : 'occupantGenders'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 11. Occupant Age Groups */}
            <ReportMultiSelectCombo
              comboKey="occupantAgeGroups"
              label="سن شاغلین"
              icon={<Calendar className="w-3.5 h-3.5 text-sky-600" />}
              options={availableAgeOptions}
              selectedValues={draftFilters.occupantAgeGroups}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  occupantAgeGroups: toggleArrayItem(f.occupantAgeGroups, val as AgeBucketKey)
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  occupantAgeGroups: vals as AgeBucketKey[]
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, occupantAgeGroups: [] }))
              }
              allLabel="همه رده‌های سنی"
              searchable={false}
              isOpen={openComboKey === 'occupantAgeGroups'}
              onToggleOpen={() =>
                setOpenComboKey(k => (k === 'occupantAgeGroups' ? null : 'occupantAgeGroups'))
              }
              onClose={() => setOpenComboKey(null)}
            />

            {/* 12. Occupant Service Tenure Groups */}
            <ReportMultiSelectCombo
              comboKey="occupantServiceGroups"
              label="سابقه خدمت شاغلین"
              icon={<Clock className="w-3.5 h-3.5 text-amber-600" />}
              options={availableServiceOptions}
              selectedValues={draftFilters.occupantServiceGroups}
              onToggle={val =>
                setDraftFilters(f => ({
                  ...f,
                  occupantServiceGroups: toggleArrayItem(
                    f.occupantServiceGroups,
                    val as ServiceBucketKey
                  )
                }))
              }
              onSelectValues={vals =>
                setDraftFilters(f => ({
                  ...f,
                  occupantServiceGroups: vals as ServiceBucketKey[]
                }))
              }
              onSelectAll={() =>
                setDraftFilters(f => ({ ...f, occupantServiceGroups: [] }))
              }
              allLabel="همه بازه‌های سابقه خدمت"
              searchable={false}
              isOpen={openComboKey === 'occupantServiceGroups'}
              onToggleOpen={() =>
                setOpenComboKey(k =>
                  k === 'occupantServiceGroups' ? null : 'occupantServiceGroups'
                )
              }
              onClose={() => setOpenComboKey(null)}
              alignLeftOnLg
            />
          </div>

          {/* Toggle for Additional Indicators */}
          <div className="border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters(v => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 hover:text-indigo-800 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>شاخص‌های تکمیلی (شرکت فرعی / مدیریت، رابطه استخدامی، کد سمت و وضعیت ویژه)</span>
              {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showAdvancedFilters && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 mt-2.5 pt-2.5 border-t border-slate-100">
                {/* 10. Subsidiary / Management */}
                <ReportMultiSelectCombo
                  comboKey="managements"
                  label="شرکت فرعی / مدیریت"
                  options={availableManagements.map(m => ({
                    value: m,
                    label: m
                  }))}
                  selectedValues={draftFilters.managements}
                  onToggle={val =>
                    setDraftFilters(f => ({
                      ...f,
                      managements: toggleArrayItem(f.managements, val)
                    }))
                  }
                  onSelectValues={vals =>
                    setDraftFilters(f => ({ ...f, managements: vals }))
                  }
                  onSelectAll={() =>
                    setDraftFilters(f => ({ ...f, managements: [] }))
                  }
                  allLabel="همه شرکت‌های فرعی / مدیریت‌ها"
                  searchPlaceholder="جستجوی مدیریت یا شرکت فرعی..."
                  searchable={availableManagements.length > 5}
                  isOpen={openComboKey === 'managements'}
                  onToggleOpen={() =>
                    setOpenComboKey(k => (k === 'managements' ? null : 'managements'))
                  }
                  onClose={() => setOpenComboKey(null)}
                />

                {/* 11. Employment Type */}
                <ReportMultiSelectCombo
                  comboKey="employmentTypes"
                  label="رابطه استخدامی شاغل"
                  options={availableEmploymentTypes.map(emp => ({
                    value: emp,
                    label: emp
                  }))}
                  selectedValues={draftFilters.employmentTypes}
                  onToggle={val =>
                    setDraftFilters(f => ({
                      ...f,
                      employmentTypes: toggleArrayItem(
                        f.employmentTypes,
                        val
                      )
                    }))
                  }
                  onSelectValues={vals =>
                    setDraftFilters(f => ({
                      ...f,
                      employmentTypes: vals
                    }))
                  }
                  onSelectAll={() =>
                    setDraftFilters(f => ({ ...f, employmentTypes: [] }))
                  }
                  allLabel="همه روابط استخدامی"
                  searchable={false}
                  isOpen={openComboKey === 'employmentTypes'}
                  onToggleOpen={() =>
                    setOpenComboKey(k => (k === 'employmentTypes' ? null : 'employmentTypes'))
                  }
                  onClose={() => setOpenComboKey(null)}
                />

                {/* 11B. Hiring Type (نوع جذب محرمانه / نوع استخدام) */}
                <ReportMultiSelectCombo
                  comboKey="generalRecruitmentTypes"
                  label="نوع استخدام (نوع جذب محرمانه)"
                  options={availableHiringTypes.map(ht => ({
                    value: ht,
                    label: ht
                  }))}
                  selectedValues={draftFilters.generalRecruitmentTypes}
                  onToggle={val =>
                    setDraftFilters(f => ({
                      ...f,
                      generalRecruitmentTypes: toggleArrayItem(
                        f.generalRecruitmentTypes,
                        val
                      )
                    }))
                  }
                  onSelectValues={vals =>
                    setDraftFilters(f => ({
                      ...f,
                      generalRecruitmentTypes: vals
                    }))
                  }
                  onSelectAll={() =>
                    setDraftFilters(f => ({ ...f, generalRecruitmentTypes: [] }))
                  }
                  allLabel="همه انواع استخدام"
                  searchable={availableHiringTypes.length > 8}
                  isOpen={openComboKey === 'generalRecruitmentTypes'}
                  onToggleOpen={() =>
                    setOpenComboKey(k => (k === 'generalRecruitmentTypes' ? null : 'generalRecruitmentTypes'))
                  }
                  onClose={() => setOpenComboKey(null)}
                />

                {/* 12. Post Type */}
                <ReportMultiSelectCombo
                  comboKey="postTypes"
                  label="کد سمت (Post Type)"
                  options={availablePostTypes.map(pt => ({
                    value: pt,
                    label: formatPostTypeDisplayLabel(pt, postTypeNameMap.get(pt) || ''),
                    code: pt
                  }))}
                  selectedValues={draftFilters.postTypes}
                  onToggle={val =>
                    setDraftFilters(f => ({
                      ...f,
                      postTypes: toggleArrayItem(f.postTypes, val)
                    }))
                  }
                  onSelectValues={vals =>
                    setDraftFilters(f => ({ ...f, postTypes: vals }))
                  }
                  onSelectAll={() =>
                    setDraftFilters(f => ({ ...f, postTypes: [] }))
                  }
                  allLabel="همه کدهای سمت"
                  searchPlaceholder="جستجوی کد یا عنوان سمت..."
                  searchable={availablePostTypes.length > 5}
                  isOpen={openComboKey === 'postTypes'}
                  onToggleOpen={() =>
                    setOpenComboKey(k => (k === 'postTypes' ? null : 'postTypes'))
                  }
                  onClose={() => setOpenComboKey(null)}
                />

                {/* 13. Special Conditions */}
                <ReportMultiSelectCombo
                  comboKey="specialConditions"
                  label="وضعیت ویژه نیروی انسانی / ساختار"
                  options={SPECIAL_CONDITION_LIST.map(key => ({
                    value: key,
                    label: SPECIAL_CONDITION_LABELS[key]
                  }))}
                  selectedValues={draftFilters.specialConditions}
                  onToggle={val =>
                    setDraftFilters(f => ({
                      ...f,
                      specialConditions: toggleArrayItem(
                        f.specialConditions,
                        val as SpecialConditionFilter
                      )
                    }))
                  }
                  onSelectValues={vals =>
                    setDraftFilters(f => ({
                      ...f,
                      specialConditions: vals as SpecialConditionFilter[]
                    }))
                  }
                  onSelectAll={() =>
                    setDraftFilters(f => ({ ...f, specialConditions: [] }))
                  }
                  allLabel="همه وضعیت‌های ویژه"
                  searchable={false}
                  isOpen={openComboKey === 'specialConditions'}
                  onToggleOpen={() =>
                    setOpenComboKey(k => (k === 'specialConditions' ? null : 'specialConditions'))
                  }
                  onClose={() => setOpenComboKey(null)}
                />
              </div>
            )}
          </div>

          {/* Report Sections Selector & Primary CTA */}
          <div className="pt-2.5 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[11px] font-bold text-slate-700">بخش‌های گزارش:</span>
              {([
                ['narrative', 'تحلیل متنی مدیریتی'],
                ['visualCharts', 'گزارش نمودار و تفسیر مبتنی بر نمودار'],
                ['gradeBalance', 'تراز پایه شخصی و سازمانی'],
                ['degreeBalance', 'تراز تحصیلات'],
                ['crossTab', 'جدول تقاطعی'],
                ['companyBreakdown', 'تفکیک شرکت‌ها'],
                ['vacantWaiting', 'سمت‌های بلاتصدی و منتظر سمت'],
                ['informalWorkforce', 'نیروهای غیر رسمی'],
                ['detailTable', 'گزارش متنی منسجم']
              ] as [keyof ReportSectionsConfig, string][]).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sections[key]}
                    onChange={() => setSections(s => ({ ...s, [key]: !s[key] }))}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg font-vazir-fd tabular-nums">
                جامعه منطبق فعلی: <strong className="text-slate-900">{toPersianDigits(draftPreviewPositions.length)}</strong> سمت
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازنشانی</span>
              </button>
              <button
                type="button"
                onClick={handleGenerateReport}
                className={`px-4 py-1.5 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-sm ${
                  hasPendingFilterChanges
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white ring-2 ring-indigo-500/25'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{hasPendingFilterChanges ? 'به‌روزرسانی و تهیه گزارش تحلیلی' : 'تهیه گزارش تحلیلی'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* GENERATED REPORT OUTPUT */}
      <div ref={reportContentRef} className="space-y-5">
        {/* Report Certificate Header */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
              <h3 className="text-base font-bold text-slate-900">
                گزارش تحلیلی وضعیت نیروی انسانی
              </h3>
              <span className="text-xs text-slate-400">|</span>
              <span className="text-xs font-vazir-fd tabular-nums text-slate-500">
                تاریخ تهیه: {generatedAt}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="text-slate-500 font-medium">متغیرهای اعمال‌شده:</span>
              {activeFilterTags.length === 0 ? (
                <span className="text-slate-700 font-semibold">کل جامعه آماری (بدون محدودیت فیلتر)</span>
              ) : (
                activeFilterTags.map(tag => (
                  <span
                    key={`${tag.label}-${tag.value}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[11px]"
                  >
                    <span className="text-slate-500">{tag.label}:</span>
                    <strong className="font-semibold">{tag.value}</strong>
                  </span>
                ))
              )}
            </div>
          </div>

          {reportPositions.length > 0 && (
            <div className="flex items-center gap-2 shrink-0 print:hidden" data-export-managed="true">
              <ExportActionsMenu
                title="گزارش تحلیلی وضعیت نیروی انسانی"
                subtitle={`تاریخ تهیه: ${generatedAt}`}
                targetRef={reportContentRef}
                hasExcel
                onExportExcel={handleExportCsv}
                onPrint={() => window.print()}
                onSavePdf={() => window.print()}
                label="خروجی گزارش"
                variant="light"
                size="sm"
                align="left"
              />
            </div>
          )}
        </div>

        {reportPositions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
            <div className="text-sm font-bold text-slate-800">
              هیچ سمت یا شاغلی با ترکیب فیلترهای انتخاب‌شده یافت نشد
            </div>
            <p className="text-xs text-slate-500">
              لطفاً یکی از فیلترهای پایه شخصی، پایه سازمانی یا تحصیلات را تعدیل کرده و مجدداً گزارش بگیرید.
            </p>
          </div>
        ) : (
          <>
            {/* 4 Executive Analytical KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* KPI 1: Population & Occupancy */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="h-1 bg-indigo-600" />
                <div className="p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700">حجم جامعه بررسی‌شده</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-slate-900">
                      {toPersianDigits(analytics.total)}
                    </span>
                    <span className="text-xs text-slate-500">سمت سازمانی</span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs font-vazir-fd tabular-nums">
                    <div>
                      <span className="text-slate-500 text-[11px] block">دارای شاغل</span>
                      <span className="font-bold text-emerald-700">
                        {toPersianDigits(analytics.occupied)} ({toPersianDigits(analytics.occupiedPct)}٪)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px] block">بلاتصدی</span>
                      <span className="font-bold text-rose-700">
                        {toPersianDigits(analytics.vacant)} ({toPersianDigits(analytics.vacantPct)}٪)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* KPI 2: Grade Balance (Personal vs Position) */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="h-1 bg-blue-600" />
                <div className="p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700">تراز پایه شخصی و پایه سازمانی</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-blue-700">
                      {analytics.gradeComparedTotal > 0
                        ? `${toPersianDigits(Math.round((analytics.gradeMatch / analytics.gradeComparedTotal) * 100))}٪`
                        : '—'}
                    </span>
                    <span className="text-xs text-slate-500">انطباق پایه</span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 space-y-1 text-[11px] font-vazir-fd tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-600"><span dir="ltr">Same Grade</span> (هم‌تراز):</span>
                      <span className="font-bold text-emerald-700">{toPersianDigits(analytics.gradeMatch)} نفر</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">پایه سمت پایین‌تر از شخصی (Down Grade):</span>
                      <span className="font-bold text-rose-700">{toPersianDigits(analytics.gradePersonalHigher)} نفر</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">انتصاب در برابر سمت‌های بیش از ۴ پایه بالاتر:</span>
                      <span className="font-bold text-amber-700 shrink-0">{toPersianDigits(analytics.gradeLowerOver4)} نفر</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* KPI 3: Education Balance */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="h-1 bg-emerald-600" />
                <div className="p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700">تراز سطح تحصیلات شاغل و سمت</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-emerald-700">
                      {analytics.degreeQualComparedTotal > 0
                        ? `${toPersianDigits(
                            Math.round(
                              ((analytics.degreeQualExactBase +
                                analytics.degreeQualHigher +
                                analytics.degreeQualMatchAlt) /
                                analytics.degreeQualComparedTotal) *
                                100
                            )
                          )}٪`
                        : '—'}
                    </span>
                    <span className="text-xs text-slate-500">انطباق مقطع (مبنا و جایگزین)</span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 space-y-1 text-[11px] font-vazir-fd tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-600">هم‌سطح با مقطع مبنا:</span>
                      <span className="font-bold text-emerald-700">{toPersianDigits(analytics.degreeQualExactBase)} نفر</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">بالاتر از نیاز مبنا:</span>
                      <span className="font-bold text-indigo-700">{toPersianDigits(analytics.degreeQualHigher)} نفر</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">منطبق با مقطع جایگزین:</span>
                      <span className="font-bold text-teal-700">{toPersianDigits(analytics.degreeQualMatchAlt)} نفر</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">پایین‌تر از شرایط احراز:</span>
                      <span className="font-bold text-rose-700">{toPersianDigits(analytics.degreeQualMismatch)} نفر</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* KPI 4: Retirement & Structural Status */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="h-1 bg-amber-500" />
                <div className="p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700">پویایی، ریسک بازنشستگی</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-rose-700">
                      {toPersianDigits(analytics.nearRetirementCount)}
                    </span>
                    <span className="text-xs text-slate-500">در آستانه بازنشستگی</span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 space-y-1 text-[11px] font-vazir-fd tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-600">درخواست فعال جذب:</span>
                      <span className="font-bold text-amber-700">{toPersianDigits(analytics.activeReqCount)} سمت</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 1: Narrative Executive Analysis */}
            {sections.narrative && (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                  <TrendingUp className="w-4 h-4 text-indigo-600" />
                  <h4 className="text-sm font-bold text-slate-900">تحلیل متنی مدیریتی و یافته‌های کلیدی</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed text-slate-700">
                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1">
                    <div className="font-bold text-slate-900">۱. وضعیت تصدی و تمرکز سازمانی</div>
                    <p>
                      در برش انتخاب‌شده مجموعاً <strong className="font-vazir-fd">{toPersianDigits(analytics.total)}</strong> سمت وجود دارد که{' '}
                      <strong className="text-emerald-700 font-vazir-fd">{toPersianDigits(analytics.occupiedPct)}٪</strong> (
                      <span className="font-vazir-fd">{toPersianDigits(analytics.occupied)}</span> سمت) دارای شاغل و{' '}
                      <strong className="text-rose-700 font-vazir-fd">{toPersianDigits(analytics.vacantPct)}٪</strong> (
                      <span className="font-vazir-fd">{toPersianDigits(analytics.vacant)}</span> سمت) بلاتصدی است.
                    </p>
                    {(analytics.topFamily || analytics.topOccupiedFamily || analytics.topVacantFamily) && (
                      <p>
                        {analytics.topFamily ? (
                          <>
                            بیشترین تعداد سمت سازمانی در خانواده شغلی{' '}
                            <strong>{analytics.topFamily.name || MISSING_DATA_LABEL}</strong> با{' '}
                            <strong className="text-slate-900 font-vazir-fd">{toPersianDigits(analytics.topFamily.total)}</strong> سمت
                          </>
                        ) : null}
                        {analytics.topOccupiedFamily ? (
                          <>
                            {analytics.topFamily ? '، ' : ''}بیشترین شاغل در خانواده شغلی{' '}
                            <strong>{analytics.topOccupiedFamily.name || MISSING_DATA_LABEL}</strong> با{' '}
                            <strong className="text-emerald-700 font-vazir-fd">{toPersianDigits(analytics.topOccupiedFamily.occupied)}</strong> نفر
                          </>
                        ) : null}
                        {analytics.topVacantFamily ? (
                          <>
                            {analytics.topFamily || analytics.topOccupiedFamily ? ' و ' : ''}بیشترین بلاسمت در خانواده شغلی{' '}
                            <strong>{analytics.topVacantFamily.name || MISSING_DATA_LABEL}</strong> با{' '}
                            <strong className="text-rose-700 font-vazir-fd">{toPersianDigits(analytics.topVacantFamily.vacant)}</strong> سمت
                          </>
                        ) : null}{' '}
                        ثبت شده است.
                      </p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1.5">
                    <div className="font-bold text-slate-900">۲. تحلیل تراز پایه شخصی و پایه سازمانی</div>
                    {analytics.gradeComparedTotal > 0 ? (
                      <>
                        <p>
                          در مجموع{' '}
                          <strong className="text-slate-900 font-vazir-fd">
                            {toPersianDigits(analytics.totalWithPersonalGrade)}
                          </strong>{' '}
                          نفر دارای پایه شخصی ثبت‌شده هستند. از{' '}
                          <span className="font-vazir-fd">
                            {toPersianDigits(analytics.gradeComparedTotal)}
                          </span>{' '}
                          نفر دارای هم‌زمان پایه شخصی و پایه سازمانی مشخص
                          {analytics.personalWithNoPosGrade > 0 ? (
                            <>
                              {' '}
                              (و{' '}
                              <span className="font-vazir-fd">
                                {toPersianDigits(analytics.personalWithNoPosGrade)}
                              </span>{' '}
                              نفر دیگر در سمت‌های فاقد پایه سازمانی)
                            </>
                          ) : null}
                          ،{' '}
                          <strong className="text-emerald-700 font-vazir-fd">
                            {toPersianDigits(analytics.gradeMatch)}
                          </strong>{' '}
                          نفر (
                          <strong className="text-emerald-700 font-vazir-fd">
                            {toPersianDigits(Math.round((analytics.gradeMatch / analytics.gradeComparedTotal) * 100))}٪
                          </strong>
                          ) هم‌پایه با سمت سازمانی (<span dir="ltr">Same</span>)،{' '}
                          <strong className="text-blue-700 font-vazir-fd">
                            {toPersianDigits(analytics.gradePersonalHigher)}
                          </strong>{' '}
                          نفر (
                          <span className="text-blue-700 font-vazir-fd">
                            {toPersianDigits(Math.round((analytics.gradePersonalHigher / analytics.gradeComparedTotal) * 100))}٪
                          </span>
                          ) دارای پایه شخصی بالاتر از پایه سمت (<span dir="ltr">Down Grade</span>) و{' '}
                          <strong className="text-amber-700 font-vazir-fd">
                            {toPersianDigits(analytics.gradeLowerOver4)}
                          </strong>{' '}
                          نفر (
                          <span className="text-amber-700 font-vazir-fd">
                            {toPersianDigits(Math.round((analytics.gradeLowerOver4 / analytics.gradeComparedTotal) * 100))}٪
                          </span>
                          ) در سمت‌هایی انتصاب دارند که پایه سمت بیش از ۴ پایه بالاتر از پایه شخصی شاغل است (<span dir="ltr">Up &gt; 4</span>؛ فراتر از سقف مجاز ۴ پایه مطابق مقررات جاری)
                          {analytics.topPosGrade && analytics.topPersonalGrade
                            ? ` (پربسامدترین پایه سازمانی: ${
                                analytics.topPosGrade[0] === NO_POSITION_GRADE_LABEL
                                  ? NO_POSITION_GRADE_LABEL
                                  : formatPositionGrade(analytics.topPosGrade[0])
                              } با ${toPersianDigits(analytics.topPosGrade[1])} سمت و پربسامدترین پایه شخصی: ${formatPositionGrade(
                                analytics.topPersonalGrade[0]
                              )} با ${toPersianDigits(analytics.topPersonalGrade[1])} نفر).`
                            : '.'}
                        </p>
                        {(analytics.topGradeSameFamily ||
                          analytics.topGradeDownFamily ||
                          analytics.topGradeLowerOver4Family) && (
                          <p>
                            {analytics.topGradeSameFamily ? (
                              <>
                                بیشترین هم‌پایه (<span dir="ltr">Same</span>) در خانواده شغلی{' '}
                                <strong>{analytics.topGradeSameFamily.name || MISSING_DATA_LABEL}</strong> با{' '}
                                <strong className="text-emerald-700 font-vazir-fd">
                                  {toPersianDigits(analytics.topGradeSameFamily.gradeSame)}
                                </strong>{' '}
                                نفر
                              </>
                            ) : null}
                            {analytics.topGradeDownFamily ? (
                              <>
                                {analytics.topGradeSameFamily ? '، ' : ''}بیشترین <span dir="ltr">Down Grade</span> در خانواده شغلی{' '}
                                <strong>{analytics.topGradeDownFamily.name || MISSING_DATA_LABEL}</strong> با{' '}
                                <strong className="text-blue-700 font-vazir-fd">
                                  {toPersianDigits(analytics.topGradeDownFamily.gradeDown)}
                                </strong>{' '}
                                نفر
                              </>
                            ) : null}
                            {analytics.topGradeLowerOver4Family ? (
                              <>
                                {analytics.topGradeSameFamily || analytics.topGradeDownFamily ? ' و ' : ''}بیشترین انتصاب با پایه سمت بیش از ۴ پایه بالاتر از پایه شخصی (<span dir="ltr">Up &gt; 4</span>) در خانواده شغلی{' '}
                                <strong>{analytics.topGradeLowerOver4Family.name || MISSING_DATA_LABEL}</strong> با{' '}
                                <strong className="text-amber-700 font-vazir-fd">
                                  {toPersianDigits(analytics.topGradeLowerOver4Family.gradeLowerOver4)}
                                </strong>{' '}
                                نفر
                              </>
                            ) : null}{' '}
                            ثبت شده است.
                          </p>
                        )}
                      </>
                    ) : analytics.totalWithPersonalGrade > 0 ? (
                      <p>
                        در مجموع{' '}
                        <strong className="text-slate-900 font-vazir-fd">
                          {toPersianDigits(analytics.totalWithPersonalGrade)}
                        </strong>{' '}
                        نفر دارای پایه شخصی ثبت‌شده هستند، اما پایه سازمانی معتبری برای مقایسه تراز پایه‌ها در این برش ثبت نشده است
                        {analytics.topPersonalGrade
                          ? ` (پربسامدترین پایه شخصی: ${formatPositionGrade(analytics.topPersonalGrade[0])} با ${toPersianDigits(analytics.topPersonalGrade[1])} نفر).`
                          : '.'}
                      </p>
                    ) : (
                      <p>در این برش، شاغلی با اطلاعات هم‌زمان پایه سازمانی و پایه شخصی ثبت نشده است.</p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2">
                    <div className="font-bold text-slate-900">۳. تحلیل انطباق مدرک و رشته تحصیلی</div>
                    {analytics.degreeQualComparedTotal > 0 || analytics.fieldComparedTotal > 0 || analytics.familyFieldComparedTotal > 0 ? (
                      <>
                        {analytics.degreeQualComparedTotal > 0 && (
                          <p>
                            <strong className="text-slate-800">سطح و مقطع تحصیلی (مبنا و جایگزین):</strong>{' '}
                            از مجموع <span className="font-vazir-fd">{toPersianDigits(analytics.degreeQualComparedTotal)}</span> شاغل دارای اطلاعات مقطع،{' '}
                            <strong className="text-emerald-700 font-vazir-fd">
                              {toPersianDigits(analytics.degreeQualExactBase)}
                            </strong>{' '}
                            نفر هم‌سطح با مقطع مبنا،{' '}
                            <strong className="text-indigo-700 font-vazir-fd">
                              {toPersianDigits(analytics.degreeQualHigher)}
                            </strong>{' '}
                            نفر بالاتر از نیاز مبنا،{' '}
                            <strong className="text-teal-700 font-vazir-fd">
                              {toPersianDigits(analytics.degreeQualMatchAlt)}
                            </strong>{' '}
                            نفر منطبق با مقطع جایگزین و{' '}
                            <strong className="text-rose-700 font-vazir-fd">
                              {toPersianDigits(analytics.degreeQualMismatch)}
                            </strong>{' '}
                            نفر پایین‌تر از شرایط احراز (عدم انطباق مقطع) هستند
                            {analytics.topOccDegree ? ` (مقطع غالب شاغلین: ${analytics.topOccDegree[0]}).` : '.'}
                            {analytics.topDegreeMismatchFamily && (
                              <>
                                {' '}بیشترین عدم انطباق مقطع تحصیلی در خانواده شغلی{' '}
                                <strong>{analytics.topDegreeMismatchFamily.name || MISSING_DATA_LABEL}</strong>{' '}
                                با{' '}
                                <strong className="text-rose-700 font-vazir-fd">
                                  {toPersianDigits(analytics.topDegreeMismatchFamily.degreeMismatch)}
                                </strong>{' '}
                                نفر ثبت شده است.
                              </>
                            )}
                          </p>
                        )}

                        <p className="space-y-1.5">
                          <span className="block">
                            {analytics.fullQualComparedTotal > 0 ? (
                              <>
                                <strong className="text-slate-800">رشته تحصیلی و انطباق کامل (مبنا و جایگزین):</strong>{' '}
                                در بررسی{' '}
                                <strong className="font-vazir-fd">{toPersianDigits(analytics.fullQualComparedTotal)}</strong>{' '}
                                شاغل دارای مقطع و رشته تحصیلی در سمت‌های دارای شرایط احراز (مقطع و رشته)،{' '}
                                <strong className="text-emerald-700 font-vazir-fd">
                                  {toPersianDigits(analytics.fieldExactTotal)} نفر ({toPersianDigits(Math.round((analytics.fieldExactTotal / analytics.fullQualComparedTotal) * 100))}٪)
                                </strong>{' '}
                                دارای انطباق رشته
                                <span className="font-vazir-fd"> (مبنا: {toPersianDigits(analytics.fieldExactBase)}، جایگزین: {toPersianDigits(analytics.fieldExactAlt)})</span>،{' '}
                                <strong className="text-amber-700 font-vazir-fd">
                                  {toPersianDigits(analytics.fieldRelatedTotal)} نفر ({toPersianDigits(Math.round((analytics.fieldRelatedTotal / analytics.fullQualComparedTotal) * 100))}٪)
                                </strong>{' '}
                                دارای ارتباط رشته‌ای
                                <span className="font-vazir-fd"> (مبنا: {toPersianDigits(analytics.fieldRelatedBase)}، جایگزین: {toPersianDigits(analytics.fieldRelatedAlt)})</span> و{' '}
                                <strong className="text-rose-700 font-vazir-fd">
                                  {toPersianDigits(analytics.fieldUnrelated)} نفر ({toPersianDigits(Math.round((analytics.fieldUnrelated / analytics.fullQualComparedTotal) * 100))}٪)
                                </strong>{' '}
                                غیر مرتبط هستند. انطباق کامل هم‌زمان (مقطع و رشته) در{' '}
                                <strong className="text-emerald-800 font-vazir-fd">
                                  {toPersianDigits(analytics.fullQualMatchCount)} نفر ({toPersianDigits(Math.round((analytics.fullQualMatchCount / analytics.fullQualComparedTotal) * 100))}٪)
                                </strong>{' '}
                                احراز شده است.
                                {analytics.topFieldMismatchFamily && (
                                  <>
                                    {' '}بیشترین عدم انطباق رشته تحصیلی در خانواده شغلی{' '}
                                    <strong>{analytics.topFieldMismatchFamily.name || MISSING_DATA_LABEL}</strong>{' '}
                                    با{' '}
                                    <strong className="text-rose-700 font-vazir-fd">
                                      {toPersianDigits(analytics.topFieldMismatchFamily.fieldMismatch)}
                                    </strong>{' '}
                                    نفر غیرمرتبط است.
                                  </>
                                )}
                                {analytics.occupied > analytics.fullQualComparedTotal && (
                                  <>
                                    {' '}(<span className="font-vazir-fd">{toPersianDigits(analytics.occupied - analytics.fullQualComparedTotal)}</span> شاغل به‌دلیل نقص داده مقطع/رشته یا شرایط احراز سمت از این محاسبه مستثنی شدند.)
                                  </>
                                )}
                              </>
                            ) : (
                              <span className="text-amber-800/90">
                                <strong className="text-slate-800">رشته تحصیلی و انطباق کامل (مبنا و جایگزین):</strong>{' '}
                                در این برش هیچ شاغلی که هم‌زمان دارای مقطع و رشته تحصیلی در سمت دارای شرایط احراز (مقطع و رشته) باشد وجود ندارد
                                {' '}(شاغل دارای مقطع و رشته: <span className="font-vazir-fd">{toPersianDigits(analytics.occBothEduCount)}</span> نفر، سمت شاغل‌دار دارای شرایط احراز مقطع و رشته: <span className="font-vazir-fd">{toPersianDigits(analytics.posBothReqCount)}</span> مورد)؛
                                بنابراین تایید «انطباق کامل» صرفاً بر اساس سطح و مقطع تحصیلی ممکن نیست.
                              </span>
                            )}
                          </span>

                          {analytics.familyFieldComparedTotal > 0 ? (
                            <span className="block pt-1.5 border-t border-slate-200/70">
                              <strong className="text-slate-800">ارتباط رشته تحصیلی با خانواده و زیرخانواده شغلی سمت:</strong>{' '}
                              در ارزیابی{' '}
                              <strong className="font-vazir-fd">{toPersianDigits(analytics.familyFieldComparedTotal)}</strong>{' '}
                              شاغل دارای رشته تحصیلی،{' '}
                              <strong className="text-emerald-700 font-vazir-fd">
                                {toPersianDigits(analytics.familyFieldRelatedTotal)} نفر ({toPersianDigits(Math.round((analytics.familyFieldRelatedTotal / analytics.familyFieldComparedTotal) * 100))}٪)
                              </strong>{' '}
                              دارای رشته مرتبط
                              <span className="font-vazir-fd"> (زیرخانواده: {toPersianDigits(analytics.famRelSubFamilyCount)}، خانواده شغلی: {toPersianDigits(analytics.famRelFamilyCount)})</span> و{' '}
                              <strong className="text-rose-700 font-vazir-fd">
                                {toPersianDigits(analytics.famRelUnrelatedCount)} نفر ({toPersianDigits(Math.round((analytics.famRelUnrelatedCount / analytics.familyFieldComparedTotal) * 100))}٪)
                              </strong>{' '}
                              دارای رشته غیرمرتبط با خانواده و زیرخانواده شغلی سمت تحت تصدی هستند.
                              {analytics.topFamilyFieldMismatchFamily && (
                                <>
                                  {' '}بیشترین عدم ارتباط در خانواده شغلی{' '}
                                  <strong>{analytics.topFamilyFieldMismatchFamily.name || MISSING_DATA_LABEL}</strong>{' '}
                                  با{' '}
                                  <strong className="text-rose-700 font-vazir-fd">
                                    {toPersianDigits(analytics.topFamilyFieldMismatchFamily.familyFieldMismatch)}
                                  </strong>{' '}
                                  نفر ثبت شده است.
                                </>
                              )}
                            </span>
                          ) : (
                            <span className="block pt-1.5 border-t border-slate-200/70 text-slate-500">
                              <strong className="text-slate-700">ارتباط رشته تحصیلی با خانواده و زیرخانواده شغلی سمت:</strong>{' '}
                              داده‌ای از رشته تحصیلی شاغلین برای تطبیق با خانواده و زیرخانواده شغلی ثبت نشده است.
                            </span>
                          )}
                        </p>
                      </>
                    ) : (
                      <p>در این برش، داده‌ای برای مقایسه مقطع و رشته تحصیلی شاغل با شرایط احراز مبنا و جایگزین سمت وجود ندارد.</p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-3">
                    <div className="font-bold text-slate-900">۴. ریسک بازنشستگی و مجوزهای تعویق</div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700">
                        پیش‌بینی بازنشستگان در افق‌های زمانی آینده:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          {
                            key: 'r3',
                            title: '۳ سال آینده',
                            count: analytics.retire3Count,
                            topFamily: analytics.topRetire3Family
                              ? {
                                  name: analytics.topRetire3Family.name || MISSING_DATA_LABEL,
                                  count: analytics.topRetire3Family.retire3
                                }
                              : null,
                            cls: 'border-rose-200/80 bg-rose-50/50',
                            numCls: 'text-rose-700'
                          },
                          {
                            key: 'r5',
                            title: '۵ سال آینده',
                            count: analytics.retire5Count,
                            topFamily: analytics.topRetire5Family
                              ? {
                                  name: analytics.topRetire5Family.name || MISSING_DATA_LABEL,
                                  count: analytics.topRetire5Family.retire5
                                }
                              : null,
                            cls: 'border-orange-200/80 bg-orange-50/50',
                            numCls: 'text-orange-700'
                          },
                          {
                            key: 'r10',
                            title: '۱۰ سال آینده',
                            count: analytics.retire10Count,
                            topFamily: analytics.topRetire10Family
                              ? {
                                  name: analytics.topRetire10Family.name || MISSING_DATA_LABEL,
                                  count: analytics.topRetire10Family.retire10
                                }
                              : null,
                            cls: 'border-amber-200/80 bg-amber-50/50',
                            numCls: 'text-amber-700'
                          }
                        ].map(item => (
                          <div key={item.key} className={`rounded-lg border p-2.5 space-y-1 ${item.cls}`}>
                            <div className="flex items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold text-slate-700">{item.title}</span>
                              <span className={`font-vazir-fd tabular-nums font-extrabold ${item.numCls}`}>
                                {toPersianDigits(item.count)} نفر
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-600 leading-snug">
                              {item.topFamily ? (
                                <>
                                  بیشترین خانواده:{' '}
                                  <strong className="text-slate-800">{item.topFamily.name}</strong>{' '}
                                  <span className="font-vazir-fd text-slate-500">
                                    ({toPersianDigits(item.topFamily.count)} نفر)
                                  </span>
                                </>
                              ) : (
                                <span className="text-slate-400">فاقد بازنشسته در این افق</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 space-y-2">
                      <div className="text-[11px] font-bold text-slate-700">تعویق بازنشستگی (مجوزهای صادره):</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5">
                          <span className="text-slate-600">با تکرار شماره پرسنلی:</span>
                          <strong className="font-vazir-fd tabular-nums text-slate-900">
                            {toPersianDigits(retirementDeferralStats.totalRecords)} مجوز
                          </strong>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-indigo-200/80 bg-indigo-50/50 px-2.5 py-1.5">
                          <span className="text-indigo-900">بدون تکرار شماره پرسنلی:</span>
                          <strong className="font-vazir-fd tabular-nums text-indigo-700">
                            {retirementDeferralStats.hasPersonnelCodes
                              ? `${toPersianDigits(retirementDeferralStats.uniquePeopleCount)} نفر`
                              : 'نامشخص'}
                          </strong>
                        </div>
                      </div>
                      {(retirementDeferralStats.duplicateRecordsCount > 0 ||
                        retirementDeferralStats.missingCodeCount > 0) && (
                        <p className="text-[10.5px] text-slate-500 font-vazir-fd">
                          {retirementDeferralStats.duplicateRecordsCount > 0
                            ? `${toPersianDigits(retirementDeferralStats.duplicateRecordsCount)} مجوز تکراری (تمدید مجدد)`
                            : ''}
                          {retirementDeferralStats.duplicateRecordsCount > 0 &&
                          retirementDeferralStats.missingCodeCount > 0
                            ? ' · '
                            : ''}
                          {retirementDeferralStats.missingCodeCount > 0
                            ? `${toPersianDigits(retirementDeferralStats.missingCodeCount)} مورد فاقد شماره پرسنلی`
                            : ''}
                        </p>
                      )}
                      {retirementDeferralStats.topFamilies.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-[10.5px] font-semibold text-slate-600">
                            خانواده‌های شغلی با بیشترین مجوز تعویق:
                          </div>
                          <div className="space-y-1">
                            {retirementDeferralStats.topFamilies.slice(0, 3).map(fam => (
                              <div
                                key={fam.name}
                                className="flex items-center justify-between gap-2 text-[11px] rounded-md bg-white/80 border border-slate-100 px-2.5 py-1"
                              >
                                <span className="font-semibold text-slate-800">{fam.name}</span>
                                <span className="font-vazir-fd tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                                  <strong className="text-slate-900">{toPersianDigits(fam.total)}</strong> مجوز
                                  {retirementDeferralStats.hasPersonnelCodes && fam.unique > 0
                                    ? ` (${toPersianDigits(fam.unique)} نفر یکتا)`
                                    : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400">مجوز تعویق بازنشستگی در این برش ثبت نشده است.</p>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-2 p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-3">
                    <div className="font-bold text-slate-900">
                      ۵. خانواده‌های شغلی با نرخ بلاتصدی بالا (بیش از ۴۰٪، ۳۰ تا ۴۰٪ و ۲۰ تا ۳۰٪)
                    </div>
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-2.5 items-start">
                      {[
                        {
                          key: 'over40',
                          title: 'بیش از ۴۰٪ بلاتصدی',
                          list: analytics.highVacancyFamiliesOver40,
                          wrapCls: 'border-rose-200/80 bg-rose-50/40',
                          headCls: 'text-rose-800 bg-rose-50 border-rose-200/70',
                          pctCls: 'text-rose-700'
                        },
                        {
                          key: '30to40',
                          title: 'بیش از ۳۰٪ تا ۴۰٪ بلاتصدی',
                          list: analytics.highVacancyFamilies30To40,
                          wrapCls: 'border-orange-200/80 bg-orange-50/40',
                          headCls: 'text-orange-800 bg-orange-50 border-orange-200/70',
                          pctCls: 'text-orange-700'
                        },
                        {
                          key: '20to30',
                          title: 'بیش از ۲۰٪ تا ۳۰٪ بلاتصدی',
                          list: analytics.highVacancyFamilies20To30,
                          wrapCls: 'border-amber-200/80 bg-amber-50/40',
                          headCls: 'text-amber-800 bg-amber-50 border-amber-200/70',
                          pctCls: 'text-amber-700'
                        }
                      ].map(bucket => (
                        <div key={bucket.key} className={`rounded-xl border overflow-hidden ${bucket.wrapCls}`}>
                          <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-bold border-b ${bucket.headCls}`}>
                            <span>{bucket.title}</span>
                            <span className="font-vazir-fd">{toPersianDigits(bucket.list.length)} خانواده</span>
                          </div>
                          {bucket.list.length > 0 ? (
                            <div className="max-h-56 overflow-y-auto overflow-x-auto bg-white/85">
                              <table className="w-full text-[10.5px] border-collapse">
                                <thead className="sticky top-0 z-10">
                                  <tr className="border-b border-slate-200/80 bg-slate-50 text-slate-600 font-bold">
                                    <th className="py-1.5 px-2 text-right">خانواده شغلی</th>
                                    <th className="py-1.5 px-1.5 text-center whitespace-nowrap">کل سمت</th>
                                    <th className="py-1.5 px-1.5 text-center whitespace-nowrap">بلاتصدی</th>
                                    <th className="py-1.5 px-1.5 text-center whitespace-nowrap">درصد</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {bucket.list.map(fam => (
                                    <tr key={fam.code || fam.name} className="hover:bg-slate-50/80">
                                      <td className="py-1.5 px-2 font-semibold text-slate-800 leading-snug">{fam.name}</td>
                                      <td className="py-1.5 px-1.5 text-center font-vazir-fd tabular-nums text-slate-700 whitespace-nowrap">
                                        {toPersianDigits(fam.total)}
                                      </td>
                                      <td className="py-1.5 px-1.5 text-center font-vazir-fd tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                        {toPersianDigits(fam.vacant)}
                                      </td>
                                      <td className={`py-1.5 px-1.5 text-center font-vazir-fd tabular-nums font-bold whitespace-nowrap ${bucket.pctCls}`}>
                                        {toPersianDigits(Math.round(fam.vacantPct * 10) / 10)}٪
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="px-3 py-3 text-[10.5px] text-slate-400 bg-white/75 text-center">
                              موردی در این بازه ثبت نشده است.
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Visual Charts & Chart-Based Interpretation Section */}
            {sections.visualCharts && <AnalyticalReportChartsSection data={analytics} />}

            {/* Section 2 & 3: Grade Balance + Degree Balance */}
            {(sections.gradeBalance || sections.degreeBalance) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {sections.gradeBalance && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-blue-600" />
                        <span>مقایسه توزیع پایه سازمانی سمت و پایه شخصی شاغل</span>
                      </h4>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      <div className="grid grid-cols-12 text-[11px] font-bold text-slate-500 pb-2 px-1">
                        <div className="col-span-3">پایه</div>
                        <div className="col-span-4 text-center">تعداد سمت (سازمانی)</div>
                        <div className="col-span-5 text-center">تعداد شاغل (پایه شخصی)</div>
                      </div>
                      {analytics.gradeComparisonRows.map(row => {
                        const diff = row.personalCount - row.posCount;
                        return (
                          <div key={row.grade} className="grid grid-cols-12 items-center py-2 px-1 text-xs font-vazir-fd tabular-nums">
                            <div className="col-span-3 font-bold text-slate-800">
                              {row.grade === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : `پایه ${formatPositionGrade(row.grade)}`}
                            </div>
                            <div className="col-span-4 text-center font-semibold text-blue-700">
                              {toPersianDigits(row.posCount)}
                            </div>
                            <div className="col-span-5 flex items-center justify-center gap-2">
                              <span className="font-semibold text-emerald-700">{toPersianDigits(row.personalCount)}</span>
                              {diff !== 0 && (
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded ${
                                    diff > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {diff > 0 ? `+${toPersianDigits(diff)}` : toPersianDigits(diff)}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sections.degreeBalance && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <GraduationCap className="w-4 h-4 text-emerald-600" />
                        <span>مقایسه توزیع سطح تحصیلات سمت و شاغل</span>
                      </h4>
                    </div>
                    <div className="divide-y divide-slate-100">
                      <div className="grid grid-cols-12 text-[11px] font-bold text-slate-500 pb-2 px-1">
                        <div className="col-span-4">مقطع تحصیلی</div>
                        <div className="col-span-4 text-center">مبنای سمت</div>
                        <div className="col-span-4 text-center">مدرک شاغلین</div>
                      </div>
                      {analytics.degreeComparisonRows.map(row => {
                        const posPct = analytics.total > 0 ? Math.round((row.posCount / analytics.total) * 100) : 0;
                        const occPct = analytics.occupied > 0 ? Math.round((row.occCount / analytics.occupied) * 100) : 0;
                        return (
                          <div key={row.degree} className="grid grid-cols-12 items-center py-2.5 px-1 text-xs">
                            <div className="col-span-4 font-bold text-slate-800">{row.degree}</div>
                            <div className="col-span-4 text-center font-vazir-fd tabular-nums">
                              <span className="font-bold text-violet-700">{toPersianDigits(row.posCount)}</span>
                              <span className="text-[10px] text-slate-400 mr-1">({toPersianDigits(posPct)}٪)</span>
                            </div>
                            <div className="col-span-4 text-center font-vazir-fd tabular-nums">
                              <span className="font-bold text-teal-700">{toPersianDigits(row.occCount)}</span>
                              <span className="text-[10px] text-slate-400 mr-1">({toPersianDigits(occPct)}٪)</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {sections.gradeBalance && (
              <GradeCrossMatrix
                positions={reportPositions}
                isUsingRealData={isUsingRealData}
                onSelectPosition={pos => setDetailModalPosition(pos)}
              />
            )}

            {/* Section 4: Dynamic Cross-Tabulation Matrix */}
            {sections.crossTab && (
              <div
                ref={crossTabCardRef}
                data-export-managed="true"
                className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      ماتریس تحلیل تقاطعی متغیرها: {crossTab.rowTitle} × {crossTab.colTitle}
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      سطرها و ستون‌ها را متناسب با زاویه تحلیل دلخواه خود تغییر دهید.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <select
                      value={crossTabMode}
                      onChange={e => setCrossTabMode(e.target.value as CrossTabAxisMode)}
                      className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-400"
                    >
                      <option value="grade_vs_personal">پایه سازمانی سمت × پایه شخصی شاغل</option>
                      <option value="degree_vs_occupant_degree">تحصیلات سمت × تحصیلات شاغل</option>
                      <option value="family_vs_company">خانواده شغلی × شرکت اصلی</option>
                      <option value="grade_vs_occupant_degree">پایه سازمانی × تحصیلات شاغل</option>
                      <option value="employment_vs_occupant_degree">رابطه استخدامی × تحصیلات شاغل</option>
                      <option value="hiring_type_vs_occupant_degree">نوع استخدام × تحصیلات شاغل</option>
                      <option value="age_vs_service">گروه سنی شاغلین × سابقه خدمت</option>
                      <option value="gender_vs_degree">جنسیت شاغلین × تحصیلات شاغل</option>
                    </select>
                    <ExportActionsMenu
                      title={`ماتریس تقاطعی: ${crossTab.rowTitle} × ${crossTab.colTitle}`}
                      targetRef={crossTabCardRef}
                      hasExcel={crossTab.rowKeys.length > 0 && crossTab.colKeys.length > 0}
                      variant="light"
                      size="xs"
                      align="left"
                    />
                  </div>
                </div>

                {crossTab.rowKeys.length === 0 || crossTab.colKeys.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    داده‌ای برای نمایش ماتریس تقاطعی در این محور وجود ندارد.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse font-vazir-fd tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-3 text-right font-bold border-l border-slate-200 sticky right-0 bg-slate-50">
                            {crossTab.rowTitle} \ {crossTab.colTitle}
                          </th>
                          {crossTab.colKeys.map(col => (
                            <th key={col} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                              {crossTabMode === 'grade_vs_personal' ? formatPositionGrade(col) : col}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center font-bold bg-slate-100 text-slate-800">جمع</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {crossTab.rowKeys.map((row, rIdx) => (
                          <tr key={row} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-bold text-slate-800 border-l border-slate-200 sticky right-0 bg-white whitespace-nowrap">
                              {crossTabMode === 'grade_vs_personal' || crossTabMode === 'grade_vs_occupant_degree'
                                ? (row === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : formatPositionGrade(row))
                                : row}
                            </td>
                            {crossTab.colKeys.map(col => {
                              const val = crossTab.matrix.get(row)?.get(col) || 0;
                              const isDiag = crossTab.highlightDiagonal && row === col && val > 0;
                              return (
                                <td
                                  key={`${row}-${col}`}
                                  className={`py-2 px-2.5 text-center ${
                                    isDiag
                                      ? 'bg-emerald-50 text-emerald-800 font-extrabold'
                                      : val > 0
                                      ? 'text-slate-800 font-semibold'
                                      : 'text-slate-300'
                                  }`}
                                >
                                  {val > 0 ? toPersianDigits(val) : '—'}
                                </td>
                              );
                            })}
                            <td className="py-2 px-3 text-center font-extrabold bg-slate-50 text-slate-900">
                              {toPersianDigits(crossTab.rowTotals[rIdx])}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100/80 border-t border-slate-200 font-extrabold text-slate-900">
                          <td className="py-2.5 px-3 border-l border-slate-200 sticky right-0 bg-slate-100">جمع کل</td>
                          {crossTab.colTotals.map((t, idx) => (
                            <td key={idx} className="py-2.5 px-2.5 text-center">
                              {toPersianDigits(t)}
                            </td>
                          ))}
                          <td className="py-2.5 px-3 text-center bg-indigo-50 text-indigo-900">
                            {toPersianDigits(crossTab.grandTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Section 5: Company Breakdown */}
            {sections.companyBreakdown && analytics.companyRows.length > 0 && (
              <div
                ref={companyBreakdownCardRef}
                data-export-managed="true"
                className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-slate-700" />
                    <h4 className="text-sm font-bold text-slate-900">تفکیک شاخص‌های تحلیلی بر اساس شرکت اصلی</h4>
                  </div>
                  <ExportActionsMenu
                    title="تفکیک شاخص‌های تحلیلی بر اساس شرکت اصلی"
                    targetRef={companyBreakdownCardRef}
                    hasExcel
                    variant="light"
                    size="xs"
                    align="left"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-vazir-fd tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                        <th className="py-2.5 px-3 text-right font-bold">شرکت / ستاد</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">کل سمت‌ها</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">دارای شاغل</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">بلاتصدی</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">پایه منطبق</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">پایه سمت پایین‌تر (Down Grade)</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">پایه شخصی پایین‌تر</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">تحصیلات منطبق</th>
                        <th className="py-2.5 px-2.5 text-center font-bold">شکاف تحصیلی</th>
                        <th
                          className="py-2.5 px-2.5 text-center font-bold"
                          title="شاغلین با تاریخ بازنشستگی تا ۲ سال آینده نسبت به تاریخ امروز (یا دارای علامت در آستانه بازنشستگی در نبود تاریخ معتبر)"
                        >
                          <div>آستانه بازنشستگی</div>
                          <div className="text-[10px] font-medium text-slate-400 font-vazir-fd mt-0.5">
                            (تا ۲ سال آینده)
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.companyRows.map(row => (
                        <tr key={row.code} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-800">{row.name}</td>
                          <td className="py-2.5 px-2.5 text-center font-bold text-slate-900">{toPersianDigits(row.total)}</td>
                          <td className="py-2.5 px-2.5 text-center text-emerald-700 font-semibold">{toPersianDigits(row.occupied)}</td>
                          <td className="py-2.5 px-2.5 text-center text-rose-700 font-semibold">{toPersianDigits(row.vacant)}</td>
                          <td className="py-2.5 px-2.5 text-center text-emerald-700">{toPersianDigits(row.gMatch)}</td>
                          <td className="py-2.5 px-2.5 text-center text-blue-700">{toPersianDigits(row.gHigh)}</td>
                          <td className="py-2.5 px-2.5 text-center text-amber-700">{toPersianDigits(row.gLow)}</td>
                          <td className="py-2.5 px-2.5 text-center text-teal-700">{toPersianDigits(row.dMatch)}</td>
                          <td className="py-2.5 px-2.5 text-center text-rose-700">{toPersianDigits(row.dLow)}</td>
                          <td className="py-2.5 px-2.5 text-center text-rose-700 font-semibold">{toPersianDigits(row.nearRet)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {sections.vacantWaiting && (
              <AnalyticalVacantWaitingReportSection stats={vacantWaitingReportStats} />
            )}

            {sections.informalWorkforce && (
              <AnalyticalInformalWorkforceReportSection stats={informalReportStats} />
            )}

            {/* Section 6: Cohesive Textual Analytical Report */}
            {sections.detailTable && (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">گزارش متنی منسجم وضعیت نیروی انسانی</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        تحلیل یکپارچه و مستند استخراج‌شده از داده‌های برش انتخاب‌شده (آماده استفاده در مکاتبات و گزارش‌های مدیریتی)
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyNarrative}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer print:hidden"
                  >
                    {copiedNarrative ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">متن گزارش کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی متن گزارش</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-slate-50/60 border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-5 text-xs sm:text-[13px] leading-8 text-slate-800 text-justify">
                  {cohesiveNarrativeParagraphs.map(section => (
                    <div key={section.title} className="space-y-1.5">
                      <h5 className="text-xs sm:text-sm font-extrabold text-slate-900">
                        {section.title}
                      </h5>
                      <p className="text-slate-700 font-vazir-fd">{section.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
