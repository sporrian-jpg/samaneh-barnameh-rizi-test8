import * as XLSX from 'xlsx';
import {
  ALL_GRADE_ORDER,
  COMPANIES,
  CompanyCode,
  DEGREE_NO_INFO_LABEL,
  DegreeLevel,
  EMPLOYMENT_TYPES,
  HIRING_TYPES,
  MISSING_DATA_LABEL,
  OIL_JOB_FAMILIES,
  POST_TYPES,
  Position
} from '../types';
import type { PastRetirementRecord } from '../data/mockData';
import type { FacilityWorkforceStats } from '../data/oilFacilitiesMapData';
import { resolveRegionFromExcel } from '../data/regionsData';
import { getFieldCode } from '../data/fieldsOfStudy';
import {
  calculateNormalRetirementDate,
  computeJobFullCode,
  isPositionNearRetirement,
  normalizeExcelJalaliDate,
  normalizeForSearch,
  normalizeIranProvince,
  normalizePositionGrade,
  normalizeRotationalType,
  resolveEliteInfoFromRecruitmentType,
  resolveVeteranConversionLicense,
  toEnglishDigits
} from './formatters';

export type ImportedFacilityStatsMap = Record<string, FacilityWorkforceStats>;

export interface ParsedExcelImportResult {
  positions: Position[];
  pastRetirements: PastRetirementRecord[];
  facilityStats: ImportedFacilityStatsMap;
  facilityStatsCount: number;
  detectedSheets: string[];
  hasPastRetirementsSheet: boolean;
  hasFacilityStatsSheet: boolean;
  warnings: string[];
  missingFieldsSummary: { fieldLabel: string; missingCount: number }[];
}

export interface ExcelParseProgress {
  phase: 'reading' | 'scanning' | 'extracting';
  percent: number;
  processedRows?: number;
  totalRows?: number;
}

const EXACT_POSITION_NUMBER_HEADER = 'شماره سمت';
const EXACT_TITLE_HEADER = 'عنوان سمت';
const EXACT_GRADE_HEADER = 'پایه سمت سازمانی';
const EXACT_JOB_FAMILY_CODE_HEADER = 'کد خانواده شغلی';
const EXACT_JOB_SUB_FAMILY_CODE_HEADER = 'کد زیرخانواده شغلی';
const EXACT_JOB_LEVEL_CODE_HEADER = 'کد سطح';
const EXACT_JOB_FULL_CODE_HEADERS = new Set([
  'کد گروه بندی',
  'کد گروهبندی',
  'کد گروه بندی شغلی',
  'کد گروهبندی شغلی',
  'کد گروه بندی شغل',
  'کد گروهبندی شغل',
  'کد طبقه بندی',
  'کد طبقهبندی',
  'کد کامل شغلی',
  'کد کامل شغل',
  'کد شغلی',
  'jobfullcode',
  'job full code',
  'jobgroupingcode',
  'job grouping code'
]);
const EXACT_MANAGEMENT_HEADER = 'مدیریت شرکت فرعی';

const EXACT_COMPANY_HEADERS = new Set([
  'نام شرکت',
  'شرکت ستاد',
  'نام شرکت ستاد',
  'شرکت اصلی'
]);

const EXACT_ORGANIZATION_HEADERS = new Set([
  'سازمان',
  'نام سازمان'
]);

const EXACT_SUB_ORGANIZATION_HEADERS = new Set([
  'سازمان فرعی',
  'نام سازمان فرعی'
]);

const EXACT_LAYER5_HEADERS = new Set([
  'اداره واحد',
  'اداره یا واحد',
  'اداره و واحد',
  'واحد اداره',
  'اداره',
  'نام اداره',
  'لایه پنجم',
  'لایه 5'
]);

const EXACT_GENDER_HEADERS = new Set([
  'جنسیت',
  'جنسیت شاغل',
  'جنسیت فعلی',
  'جنس'
]);

const EXACT_COMBINED_DEGREE_HEADERS = new Set([
  'مقطع تحصیلی مبنا و جایگزین',
  'مقطع تحصیلی مبنا جایگزین',
  'مقطع تحصیلی مبنا یا جایگزین',
  'مقطع مبنا و جایگزین',
  'مقطع مبنا جایگزین',
  'مقطع مبنا یا جایگزین',
  'مدرک تحصیلی مبنا و جایگزین',
  'مدرک تحصیلی مبنا جایگزین',
  'مدرک تحصیلی مبنا یا جایگزین',
  'مدرک مبنا و جایگزین',
  'مدرک مبنا جایگزین',
  'مدرک مبنا یا جایگزین',
  'تحصیلات مبنا و جایگزین',
  'تحصیلات مبنا جایگزین'
]);

const EXACT_BASE_DEGREE_HEADERS = new Set([
  'مقطع تحصیلی مبنا',
  'مقطع مبنا',
  'مدرک تحصیلی مبنا',
  'مدرک مبنا',
  'تحصیلات مبنا',
  'مقطع تحصیلی مورد نیاز',
  'مقطع تحصیلی احراز'
]);

const EXACT_ALT_DEGREE_HEADERS = new Set([
  'مقطع تحصیلی جایگزین',
  'مقطع جایگزین',
  'مدرک تحصیلی جایگزین',
  'مدرک جایگزین',
  'تحصیلات جایگزین'
]);

const EXACT_ROTATIONAL_HEADERS = new Set([
  'نوع اقماری',
  'شرایط اقماری',
  'وضعیت اقماری',
  'اقماری',
  'جدول اقماری',
  'الگوی اقماری',
  'نوع کار اقماری',
  'شرایط کار اقماری',
  'اقماری غیر اقماری',
  'اقماری غیراقماری',
  'اقماری ساکن',
  'روتیشن',
  'rotational',
  'rotational type',
  'rotational schedule'
]);

const EXACT_SHIFT_WORK_HEADERS = new Set([
  'نوع نوبت کاری',
  'نوع نوبتکاری',
  'نوبت کاری',
  'نوبتکاری',
  'شرایط نوبت کاری',
  'شرایط نوبتکاری',
  'وضعیت نوبت کاری',
  'وضعیت نوبتکاری',
  'الگوی نوبت کاری',
  'الگوی نوبتکاری',
  'نوع کار نوبت کاری',
  'نوع کار نوبتکاری',
  'شرایط کار نوبت کاری',
  'شرایط کار نوبتکاری',
  'نوع شیفت',
  'الگوی شیفت',
  'شرایط شیفت',
  'وضعیت شیفت',
  'شیفت کاری',
  'شیفت',
  'shift',
  'shift type',
  'shift pattern',
  'shift work',
  'shiftwork'
]);

const EXACT_PROVINCE_HEADERS = new Set([
  'استان',
  'نام استان',
  'استان خدمت',
  'استان محل خدمت',
  'استان محل کار',
  'استان محل فعالیت',
  'استان سازمانی',
  'استان سمت',
  'province'
]);

const EXACT_REGION_HEADERS = new Set([
  'منطقه',
  'نام منطقه',
  'منطقه خدمت',
  'منطقه محل خدمت',
  'منطقه محل کار',
  'منطقه عملیاتی',
  'منطقه کاری',
  'منطقه سازمانی',
  'منطقه سمت',
  'region',
  'region name'
]);

const EXACT_REGION_CODE_HEADERS = new Set([
  'کد منطقه',
  'کد منطقه خدمت',
  'کد منطقه محل خدمت',
  'کد منطقه کاری',
  'شماره منطقه',
  'regioncode',
  'region code'
]);

const EXACT_OCCUPANT_FIRST_NAME_HEADERS = new Set([
  'نام',
  'نام شاغل',
  'نام کارمند',
  'نام پرسنل',
  'نام کوچک',
  'نام فرد',
  'firstname',
  'first name'
]);

const EXACT_OCCUPANT_LAST_NAME_HEADERS = new Set([
  'نام خانوادگی',
  'نامخانوادگی',
  'فامیلی',
  'فامیل',
  'نام خانوادگی شاغل',
  'نام خانوادگی کارمند',
  'نام خانوادگی پرسنل',
  'نام خانوادگی فرد',
  'شهرت',
  'lastname',
  'last name',
  'surname',
  'family name'
]);

const EXACT_OCCUPANT_PERSONNEL_CODE_HEADERS = new Set([
  'شماره پرسنلی',
  'کد پرسنلی',
  'شماره کارمندی',
  'کد کارمندی',
  'شماره پرسنلی شاغل',
  'کد پرسنلی شاغل',
  'کد پرسنل',
  'شماره پرسنل',
  'شماره پرسنلی کارمند',
  'پرسنلی',
  'personnel code',
  'personnel number',
  'personnel id',
  'employee id',
  'employee code',
  'employee number',
  'personnelcode'
]);

const EXACT_OCCUPANT_PERSONAL_GRADE_HEADERS = new Set([
  'پایه شخصی',
  'پایه شخصی شاغل',
  'پایه شخصی کارمند',
  'پایه شخصی پرسنل',
  'پایه شغلی شخصی',
  'پایه پرسنلی',
  'پایه کارمند',
  'پایه شاغل',
  'personal grade',
  'personalgrade'
]);

const VALID_GRADE_CODES = new Set<string>(ALL_GRADE_ORDER);

function isPlaceholderGradeValue(raw: string): boolean {
  const norm = fastToEnglishDigits(raw)
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
  if (!norm) return true;
  return (
    norm === '-' ||
    norm === '--' ||
    norm === '—' ||
    norm === '–' ||
    norm === '_' ||
    norm === '0' ||
    norm === '00' ||
    norm === 'null' ||
    norm === 'none' ||
    norm === 'n/a' ||
    norm === 'na' ||
    norm === 'ندارد' ||
    norm === 'نامشخص' ||
    norm === 'بدونپایه' ||
    norm === 'فاقدپایه' ||
    norm === 'فاقداطلاعات' ||
    norm === 'ثبتنشده'
  );
}

const EXACT_OCCUPANT_EMPLOYMENT_TYPE_HEADERS = new Set([
  'نوع استخدام',
  'رابطه استخدامی',
  'نوع رابطه استخدامی',
  'نوع استخدام شاغل',
  'رابطه استخدامی شاغل',
  'وضعیت استخدام',
  'وضعیت استخدامی',
  'employment type',
  'employmenttype'
]);

const EXACT_GENERAL_RECRUITMENT_TYPE_HEADERS = new Set([
  'نوع جذب محرمانه',
  'عنوان نوع جذب محرمانه',
  'شرح نوع جذب محرمانه',
  'نوع جذب',
  'نحوه جذب',
  'روش جذب',
  'نوع استخدام محرمانه',
  'نوع جذب شاغل',
  'نوع جذب کارمند',
  'نوع جذب پرسنل',
  'general recruitment type',
  'confidential recruitment type',
  'hiring type',
  'recruitment type'
]);

const EXACT_POST_TYPE_CODE_HEADERS = new Set([
  'کد نوع سمت',
  'کد نوع سمت سازمانی',
  'کد نوع پست',
  'کد نوع پست سازمانی',
  'کد سمت',
  'post type code',
  'posttypecode'
]);

const EXACT_POST_TYPE_NAME_HEADERS = new Set([
  'نوع سمت',
  'نوع سمت سازمانی',
  'نوع پست',
  'نوع پست سازمانی',
  'نام نوع سمت',
  'عنوان نوع سمت',
  'شرح نوع سمت',
  'توضیح نوع سمت',
  'توضیحات نوع سمت',
  'نام نوع پست',
  'عنوان نوع پست',
  'شرح نوع پست',
  'نام نوع سمت سازمانی',
  'عنوان نوع سمت سازمانی',
  'شرح نوع سمت سازمانی',
  'post type',
  'post type name',
  'post type title',
  'post type description',
  'posttypename'
]);

const EXACT_OCCUPANT_SERVICE_STATUS_HEADERS = new Set([
  'وضعیت شاغل',
  'وضعیت خدمت',
  'وضعیت خدمت شاغل',
  'وضعیت اشتغال شاغل',
  'وضعیت فعالیت شاغل',
  'شاغل خاتمه خدمت',
  'شاغل یا خاتمه خدمت',
  'وضعیت شاغل شاغل خاتمه خدمت',
  'وضعیت فرد',
  'وضعیت کارمند',
  'occupant status',
  'service status',
  'occupant service status'
]);

const EXACT_OCCUPANT_DEGREE_HEADERS = new Set([
  'سطح تحصیلات شاغل',
  'مقطع تحصیلی شاغل',
  'مدرک تحصیلی شاغل',
  'تحصیلات شاغل',
  'مقطع شاغل',
  'مدرک شاغل',
  'سطح تحصیلات کارمند',
  'مقطع تحصیلی کارمند',
  'مدرک تحصیلی کارمند',
  'سطح تحصیلات پرسنل',
  'مقطع تحصیلی پرسنل',
  'مدرک تحصیلی پرسنل',
  'آخرین مقطع تحصیلی',
  'آخرین مدرک تحصیلی',
  'اخرین مقطع تحصیلی',
  'اخرین مدرک تحصیلی',
  'سطح تحصیلات',
  'مقطع تحصیلی',
  'مدرک تحصیلی',
  'تحصیلات',
  'مقطع',
  'مدرک',
  'occupant degree',
  'education level',
  'degree level'
]);

const EXACT_OCCUPANT_FIELD_HEADERS = new Set([
  'رشته گرایش شاغل',
  'رشته گرایش تحصیلی شاغل',
  'رشته و گرایش تحصیلی شاغل',
  'رشته و گرایش شاغل',
  'رشته تحصیلی شاغل',
  'رشته شاغل',
  'رشته گرایش کارمند',
  'رشته و گرایش تحصیلی کارمند',
  'رشته تحصیلی کارمند',
  'رشته گرایش پرسنل',
  'رشته و گرایش پرسنل',
  'رشته تحصیلی پرسنل',
  'آخرین رشته تحصیلی',
  'اخرین رشته تحصیلی',
  'رشته گرایش تحصیلی',
  'رشته گرایش',
  'رشته و گرایش تحصیلی',
  'رشته و گرایش',
  'رشته تحصیلی',
  'رشته',
  'field of study',
  'major',
  'occupant field'
]);

const EXACT_OCCUPANT_SUBFIELD_HEADERS = new Set([
  'گرایش تحصیلی شاغل',
  'گرایش شاغل',
  'گرایش تحصیلی کارمند',
  'گرایش پرسنل',
  'گرایش تحصیلی',
  'گرایش',
  'subfield',
  'specialization',
  'orientation'
]);

const EXACT_OCCUPANT_BIRTH_DATE_HEADERS = new Set([
  'تاریخ تولد',
  'تاریخ تولد شاغل',
  'تاریخ تولد کارمند',
  'تاریخ تولد پرسنل',
  'تولد',
  'ت تولد',
  'birth date',
  'birthdate',
  'date of birth',
  'dob'
]);

const EXACT_OCCUPANT_HIRE_DATE_HEADERS = new Set([
  'تاریخ استخدام',
  'تاریخ استخدام شاغل',
  'تاریخ استخدام کارمند',
  'تاریخ استخدام پرسنل',
  'تاریخ شروع به کار',
  'تاریخ شروع بکار',
  'شروع به کار',
  'شروع بکار',
  'تاریخ جذب',
  'تاریخ ورود به صنعت',
  'تاریخ ورود',
  'استخدام',
  'ت استخدام',
  'hire date',
  'hiredate',
  'employment date',
  'start date'
]);

const EXACT_DEFERRED_RETIREMENT_DATE_HEADERS = new Set([
  'موعد بازنشستگی با احتساب مجوز تعویق بازنشستگی',
  'موعد بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی',
  'تاریخ بازنشستگی با احتساب مجوز تعویق بازنشستگی',
  'تاریخ بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی',
  'موعد بازنشستگی با احتساب تعویق بازنشستگی',
  'تاریخ بازنشستگی با احتساب تعویق بازنشستگی',
  'موعد بازنشستگی با احتساب مجوز تعویق',
  'تاریخ بازنشستگی با احتساب مجوز تعویق',
  'موعد بازنشستگی با تعویق',
  'تاریخ بازنشستگی با تعویق'
]);

const EXACT_NORMAL_RETIREMENT_DATE_HEADERS = new Set([
  'تاریخ بازنشستگی عادی',
  'تاریخ بازنشستگی عادی شاغل',
  'موعد بازنشستگی عادی',
  'موعد بازنشستگی عادی شاغل',
  'تاریخ بازنشستگی بدون تعویق',
  'موعد بازنشستگی بدون تعویق',
  'تاریخ بازنشستگی قبل از تعویق',
  'موعد بازنشستگی قبل از تعویق',
  'normal retirement date'
]);

const POSITION_NUMBER_FALLBACK_ALIASES = new Set([
  'شماره سمت',
  'کد سمت سازمانی',
  'positionnumber',
  'position_number'
]);

const TITLE_FALLBACK_ALIASES = new Set([
  'عنوان سمت',
  'عنوان سمت سازمانی',
  'title',
  'positiontitle'
]);

const GRADE_FALLBACK_ALIASES = new Set([
  'پایه سمت سازمانی',
  'پایه سمت',
  'پایه اصلی',
  'پایه',
  'grade',
  'maingrade'
]);

const JOB_FAMILY_CODE_FALLBACK_ALIASES = new Set([
  'کد خانواده شغلی',
  'کد خانواده',
  'کدخانواده شغلی',
  'کدخانواده',
  'jobfamilycode'
]);

const JOB_SUB_FAMILY_CODE_FALLBACK_ALIASES = new Set([
  'کد زیرخانواده شغلی',
  'کد زیر خانواده شغلی',
  'کد زیرخانواده',
  'کد زیر خانواده',
  'کدزیرخانواده شغلی',
  'jobsubfamilycode'
]);

const JOB_LEVEL_CODE_FALLBACK_ALIASES = new Set([
  'کد سطح',
  'کد سطح شغلی',
  'کدسطح',
  'سطح',
  'سطح شغل',
  'سطح شغلی',
  'سطح گروه بندی',
  'سطح گروهبندی',
  'joblevelcode'
]);

const MANAGEMENT_FALLBACK_ALIASES = new Set([
  'مدیریت شرکت فرعی',
  'مدیریت و شرکت فرعی',
  'مدیریت یا شرکت فرعی',
  'نام مدیریت شرکت فرعی',
  'عنوان مدیریت شرکت فرعی',
  'شرح مدیریت شرکت فرعی',
  'نام مدیریت',
  'نام شرکت فرعی',
  'مدیریت شرکت',
  'شرکت فرعی مدیریت',
  'سطح 2 مدیریت شرکت فرعی',
  'سطح دوم مدیریت شرکت فرعی',
  'سطح 2',
  'سطح دوم',
  'لایه 2',
  'لایه دوم',
  'کد مدیریت شرکت فرعی',
  'مدیریت',
  'شرکت فرعی',
  'management',
  'subsidiary'
]);

const MANAGEMENT_CODE_ALIASES = new Set([
  'کد مدیریت شرکت فرعی',
  'کد مدیریت یا شرکت فرعی',
  'کد مدیریت و شرکت فرعی',
  'کد شرکت فرعی مدیریت',
  'کد مدیریت شرکت',
  'کد مدیریت و شرکت',
  'شماره مدیریت شرکت فرعی',
  'کد مدیریت',
  'کد شرکت فرعی',
  'managementcode',
  'management code',
  'subsidiarycode',
  'subsidiary code'
]);

const COMPANY_FALLBACK_ALIASES = new Set([
  'نام شرکت',
  'شرکت',
  'شرکت اصلی',
  'شرکت ستاد',
  'نام شرکت ستاد',
  'کد شرکت',
  'کد شرکت اصلی',
  'company',
  'companyname'
]);

const ORGANIZATION_FALLBACK_ALIASES = new Set([
  'سازمان',
  'نام سازمان',
  'عنوان سازمان',
  'شرح سازمان',
  'سازمان منطقه',
  'نام سازمان منطقه',
  'سطح 3 سازمان',
  'سطح سوم سازمان',
  'سطح 3',
  'سطح سوم',
  'لایه 3',
  'لایه سوم',
  'organization',
  'org'
]);

const ORGANIZATION_CODE_ALIASES = new Set([
  'کد سازمان',
  'کد سازمان منطقه',
  'شماره سازمان',
  'کد واحد سازمان',
  'organizationcode',
  'organization code',
  'orgcode',
  'org code'
]);

const SUB_ORGANIZATION_FALLBACK_ALIASES = new Set([
  'سازمان فرعی',
  'نام سازمان فرعی',
  'عنوان سازمان فرعی',
  'شرح سازمان فرعی',
  'سازمان فرعی اداره',
  'نام سازمان فرعی اداره',
  'سطح 4 سازمان فرعی',
  'سطح چهارم سازمان فرعی',
  'سطح 4',
  'سطح چهارم',
  'لایه 4',
  'لایه چهارم',
  'suborganization',
  'suborg'
]);

const SUB_ORGANIZATION_CODE_ALIASES = new Set([
  'کد سازمان فرعی',
  'کد سازمان فرعی اداره',
  'شماره سازمان فرعی',
  'کد واحد سازمان فرعی',
  'suborganizationcode',
  'suborganization code',
  'suborgcode',
  'suborg code'
]);

const LAYER5_FALLBACK_ALIASES = new Set([
  'اداره واحد',
  'اداره یا واحد',
  'اداره و واحد',
  'واحد اداره',
  'نام اداره واحد',
  'عنوان اداره واحد',
  'شرح اداره واحد',
  'سطح 5 اداره واحد',
  'سطح پنجم اداره واحد',
  'سطح 5',
  'سطح پنجم',
  'اداره',
  'نام اداره',
  'عنوان اداره',
  'لایه پنجم',
  'لایه 5',
  'کد اداره',
  'کد لایه پنجم',
  'کد لایه 5',
  'نام واحد',
  'عنوان واحد',
  'واحد',
  'layer5',
  'department',
  'unit'
]);

const GENDER_FALLBACK_ALIASES = new Set([
  'جنسیت',
  'جنسیت شاغل',
  'جنسیت فعلی',
  'جنسیت فرد',
  'جنسیت کارمند',
  'جنسیت پرسنل',
  'جنسیت نیرو',
  'جنس',
  'جنس شاغل',
  'جنس فعلی',
  'gender',
  'sex'
]);

const NON_ASCII_DIGIT_RE = /[\u06F0-\u06F9\u0660-\u0669]/;

const JOB_FAMILY_NAME_BY_CODE = new Map<string, string>();
const JOB_SUB_FAMILY_NAME_BY_KEY = new Map<string, string>();

for (const fam of OIL_JOB_FAMILIES) {
  JOB_FAMILY_NAME_BY_CODE.set(fam.familyCode, fam.familyName);
  for (const sub of fam.subFamilies) {
    JOB_SUB_FAMILY_NAME_BY_KEY.set(`${fam.familyCode}::${sub.subFamilyCode}`, sub.subFamilyName);
  }
}

function cleanCell(val: unknown): string {
  if (val === undefined || val === null) return '';
  const str = String(val)
    .replace(/€/g, ' - ')
    .replace(/á/g, '، ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!str || str === MISSING_DATA_LABEL || str === '—' || str === '-') return '';
  return str;
}

function normalizeHeaderKey(header: string): string {
  return normalizeForSearch(header, true).replace(/[:()\-_/.,]/g, '').trim();
}

function normalizeSpacedHeaderKey(header: string): string {
  return normalizeForSearch(header, false)
    .replace(/[:()\-_/.,\\|،؛⁄∕／–—−*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isJobFullCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('خانواده') ||
    normSpaced.includes('زیرخانواده') ||
    normSpaced.includes('زیر خانواده') ||
    normSpaced.includes('سطح') ||
    normSpaced.includes('پایه') ||
    normSpaced.includes('سمت') ||
    normSpaced.includes('پست') ||
    normSpaced.includes('شرکت') ||
    normSpaced.includes('سازمان') ||
    normSpaced.includes('مدیریت') ||
    normSpaced.includes('اداره') ||
    normSpaced.includes('واحد') ||
    normSpaced.includes('منطقه') ||
    normSpaced.includes('استان') ||
    normSpaced.includes('پرسنلی') ||
    normSpaced.includes('ملی') ||
    normSpaced.includes('پستی') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('وضعیت') ||
    normSpaced.includes('بررسی') ||
    normSpaced.includes('جانمایی') ||
    normSpaced.includes('توضیح') ||
    normSpaced.includes('تاریخ')
  ) {
    return false;
  }
  return (
    normSpaced.includes('کد') &&
    (normSpaced.includes('گروه بندی') || normSpaced.includes('گروهبندی'))
  );
}

function isManagementLikeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (normSpaced.includes('تعداد') || normSpaced.includes('شماره')) return false;
  return (
    normSpaced.includes('مدیریت شرکت فرعی') ||
    normSpaced.includes('مدیریت یا شرکت فرعی') ||
    normSpaced.includes('مدیریت و شرکت فرعی') ||
    normSpaced.includes('شرکت فرعی مدیریت')
  );
}

function isManagementCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (MANAGEMENT_CODE_ALIASES.has(normSpaced)) return true;
  if (!normSpaced.includes('کد') && !normSpaced.includes('شماره')) return false;
  if (normSpaced.includes('نام') || normSpaced.includes('عنوان')) return false;
  return (
    normSpaced.includes('مدیریت شرکت فرعی') ||
    normSpaced.includes('مدیریت یا شرکت فرعی') ||
    normSpaced.includes('مدیریت و شرکت فرعی') ||
    normSpaced.includes('شرکت فرعی مدیریت') ||
    normSpaced.includes('مدیریت شرکت')
  );
}

function isOrganizationCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (ORGANIZATION_CODE_ALIASES.has(normSpaced)) return true;
  if (!normSpaced.includes('کد') && !normSpaced.includes('شماره')) return false;
  if (normSpaced.includes('فرعی') || normSpaced.includes('نام') || normSpaced.includes('عنوان')) return false;
  return normSpaced.includes('سازمان');
}

function isOrganizationLikeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (normSpaced.includes('فرعی') || normSpaced.includes('تعداد') || normSpaced.includes('شماره')) return false;
  return normSpaced === 'سازمان' || normSpaced.includes('سازمان منطقه');
}

function isSubOrganizationCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (SUB_ORGANIZATION_CODE_ALIASES.has(normSpaced)) return true;
  if (!normSpaced.includes('کد') && !normSpaced.includes('شماره')) return false;
  if (normSpaced.includes('نام') || normSpaced.includes('عنوان')) return false;
  return normSpaced.includes('سازمان فرعی');
}

function isSubOrganizationLikeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (normSpaced.includes('تعداد') || normSpaced.includes('شماره')) return false;
  return normSpaced === 'سازمان فرعی' || normSpaced.includes('سازمان فرعی اداره');
}

function isLayer5LikeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('سازمان') ||
    normSpaced.includes('کد')
  ) {
    return false;
  }
  return (
    normSpaced.includes('اداره واحد') ||
    normSpaced.includes('اداره یا واحد') ||
    normSpaced.includes('اداره و واحد') ||
    normSpaced.includes('واحد اداره')
  );
}

function isOccupantGenderHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('مجاز') ||
    normSpaced.includes('مورد نیاز') ||
    normSpaced.includes('موردنظر') ||
    normSpaced.includes('مورد نظر') ||
    normSpaced.includes('شرایط') ||
    normSpaced.includes('الزام') ||
    normSpaced.includes('تقاضا') ||
    normSpaced.includes('درخواست') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('کد')
  ) {
    return false;
  }
  if (GENDER_FALLBACK_ALIASES.has(normSpaced)) return true;
  return (
    normSpaced.includes('جنسیت شاغل') ||
    normSpaced.includes('جنسیت فعلی') ||
    normSpaced.includes('جنسیت کارمند') ||
    normSpaced.includes('جنسیت پرسنل') ||
    normSpaced.includes('جنس شاغل')
  );
}

function resolveOccupantGender(raw: string): 'مرد' | 'زن' | undefined {
  const norm = normalizeForSearch(raw, true);
  if (!norm) return undefined;
  // Ignore combined/required-gender labels like «زن یا مرد» or «مرد/زن»
  if (norm.includes('یا') || norm.includes('/') || norm.includes('و')) {
    if ((norm.includes('زن') && norm.includes('مرد')) || norm.includes('همه') || norm.includes('هردو')) {
      return undefined;
    }
  }
  const compact = norm.replace(/\s+/g, '');
  if (compact === 'مرد' || compact === 'اقا' || compact === 'مذکر' || compact === 'male' || compact === 'm') {
    return 'مرد';
  }
  if (compact === 'زن' || compact === 'خانم' || compact === 'مونث' || compact === 'female' || compact === 'f') {
    return 'زن';
  }
  return undefined;
}

function isRotationalHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('مبلغ') ||
    normSpaced.includes('فوق العاده') ||
    normSpaced.includes('حق ') ||
    normSpaced.includes('هزینه') ||
    normSpaced.includes('پاداش') ||
    normSpaced.includes('مرخصی') ||
    normSpaced.includes('کمک') ||
    normSpaced.includes('ساعت') ||
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو')
  ) {
    return false;
  }
  return (
    normSpaced.includes('اقماری') ||
    normSpaced.includes('rotational')
  );
}

const GENERIC_ROTATIONAL_TRUE_COMPACTS = new Set([
  'بله',
  'بلی',
  'اره',
  'yes',
  'y',
  'true',
  '1',
  'دارد',
  'دارای',
  'اقماری',
  'دارایشرایطاقماری',
  'دارایاقماری',
  'مشمولاقماری',
  'مشمول',
  'rotational'
]);

const EXPLICIT_ROTATIONAL_FALSE_COMPACTS = new Set([
  'خیر',
  'نه',
  'no',
  'n',
  'false',
  '0',
  'ندارد',
  'فاقد',
  'هیچ',
  'ساکن',
  'ثابت',
  'مستقر',
  'روزکار',
  'روزکاراداری',
  'اداری',
  'عادی',
  'غیرعملیاتی',
  'غیراقماری',
  'نااقماری',
  'بدوناقماری',
  'resident',
  'nonrotational',
  'office',
  'day',
  'daywork',
  'regular'
]);

function parseRotationalValue(raw: string): { isRotational: boolean | null; rotationalSchedule?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { isRotational: false };

  const norm = normalizeForSearch(trimmed, true);
  if (!norm) return { isRotational: false };

  const canonical = normalizeRotationalType(trimmed);
  if (canonical) {
    return { isRotational: true, rotationalSchedule: canonical };
  }

  const compact = norm.replace(/\s+/g, '');
  if (
    EXPLICIT_ROTATIONAL_FALSE_COMPACTS.has(compact) ||
    compact.includes('غیراقماری') ||
    compact.includes('نااقماری') ||
    compact.includes('بدوناقماری') ||
    compact.includes('فاقداقماری') ||
    compact.includes('فاقدشرایطاقماری') ||
    compact.includes('اقماریندارد') ||
    compact.includes('nonrotational')
  ) {
    return { isRotational: false };
  }

  if (GENERIC_ROTATIONAL_TRUE_COMPACTS.has(compact)) {
    return { isRotational: true };
  }

  if (compact.includes('اقماری') || compact.includes('rotational')) {
    return { isRotational: true, rotationalSchedule: trimmed };
  }

  return { isRotational: false };
}

function isShiftWorkHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('مبلغ') ||
    normSpaced.includes('فوق العاده') ||
    normSpaced.includes('حق ') ||
    normSpaced.includes('هزینه') ||
    normSpaced.includes('پاداش') ||
    normSpaced.includes('مرخصی') ||
    normSpaced.includes('کمک') ||
    normSpaced.includes('ساعت') ||
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو') ||
    normSpaced.includes('توضیح') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('اقماری') ||
    normSpaced.includes('rotational')
  ) {
    return false;
  }
  return (
    normSpaced.includes('نوبت کاری') ||
    normSpaced.includes('نوبتکاری') ||
    normSpaced.includes('شیفت') ||
    normSpaced.includes('shift')
  );
}

const GENERIC_SHIFT_TRUE_COMPACTS = new Set([
  'بله',
  'بلی',
  'اره',
  'yes',
  'y',
  'true',
  '1',
  'دارد',
  'دارای',
  'دارایشرایطنوبتکاری',
  'داراینوبتکاری',
  'مشمولنوبتکاری',
  'مشمول',
  'نوبتکار',
  'نوبتکاری',
  'شیفت',
  'شیفتی',
  'shift',
  'shiftwork'
]);

const EXPLICIT_SHIFT_FALSE_COMPACTS = new Set([
  'خیر',
  'نه',
  'no',
  'n',
  'false',
  '0',
  'ندارد',
  'فاقد',
  'هیچ',
  'روزکار',
  'روزکاراداری',
  'روزکارعادی',
  'اداری',
  'عادی',
  'غیرنوبتکار',
  'غیرنوبتکاری',
  'بدوننوبتکاری',
  'بدوننوبتکار',
  'فاقدنوبتکاری',
  'فاقدشرایطنوبتکاری',
  'نوبتکاریندارد',
  'نوبتکارندارد',
  'غیرشیفت',
  'غیرشیفتی',
  'بدونشیفت',
  'فاقدشیفت',
  'شیفتندارد',
  'ساکن',
  'ثابت',
  'مستقر',
  'معمولی',
  'غيرعملیاتی',
  'غیرعملیاتی',
  'روزکارمعمولی',
  'اداریعادی',
  'اداریوعادی',
  'عادیواداری',
  'nonshift',
  'office',
  'day',
  'daywork',
  'regular',
  'normal',
  'none',
  'null',
  'na'
]);

const EXPLICIT_SHIFT_UNKNOWN_COMPACTS = new Set([
  'فاقداطلاعات',
  'فاقداطلاعاتلازم',
  'نامشخص',
  'نامعلوم',
  'ناشناخته',
  'unknown',
  'na'
]);

function parseShiftWorkValue(raw: string): { isShiftWork: boolean | null; shiftPattern?: string } {
  const trimmed = raw
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    !trimmed ||
    trimmed === '-' ||
    trimmed === '--' ||
    trimmed === '—' ||
    trimmed === '–' ||
    trimmed === '_' ||
    trimmed === '/' ||
    trimmed === '\\'
  ) {
    return { isShiftWork: false };
  }

  const norm = normalizeForSearch(trimmed, true);
  if (!norm) return { isShiftWork: false };

  const compact = norm.replace(/\s+/g, '');
  if (!compact || EXPLICIT_SHIFT_UNKNOWN_COMPACTS.has(compact)) {
    return { isShiftWork: false };
  }

  if (
    EXPLICIT_SHIFT_FALSE_COMPACTS.has(compact) ||
    compact.includes('غیرنوبت') ||
    compact.includes('بدوننوبت') ||
    compact.includes('فاقدنوبت') ||
    compact.includes('نوبتکاریندارد') ||
    compact.includes('نوبتکارندارد') ||
    compact.includes('غیرشیفت') ||
    compact.includes('بدونشیفت') ||
    compact.includes('فاقدشیفت') ||
    compact.includes('شیفتندارد') ||
    compact.includes('nonshift') ||
    compact.includes('روزکار')
  ) {
    return { isShiftWork: false };
  }

  if (GENERIC_SHIFT_TRUE_COMPACTS.has(compact)) {
    return { isShiftWork: true };
  }

  return { isShiftWork: true, shiftPattern: trimmed };
}

function isProvinceHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('مرکز') ||
    normSpaced.includes('شهرستان') ||
    normSpaced.includes('شهر') ||
    normSpaced.includes('منطقه') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('ادرس') ||
    normSpaced.includes('پستی') ||
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو') ||
    normSpaced.includes('تولد') ||
    normSpaced.includes('صدور') ||
    normSpaced.includes('سکونت') ||
    normSpaced.includes('بومی')
  ) {
    return false;
  }
  return normSpaced.includes('استان') || normSpaced.includes('province');
}

function isRegionCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_REGION_CODE_HEADERS.has(normSpaced)) return true;
  if (
    normSpaced.includes('سازمان') ||
    normSpaced.includes('اداره') ||
    normSpaced.includes('مدیریت') ||
    normSpaced.includes('شرکت') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو') ||
    normSpaced.includes('تولد') ||
    normSpaced.includes('سکونت') ||
    normSpaced.includes('بومی')
  ) {
    return false;
  }
  return (
    (normSpaced.includes('منطقه') && (normSpaced.includes('کد') || normSpaced.includes('شماره'))) ||
    normSpaced.includes('region code') ||
    normSpaced.includes('regioncode')
  );
}

function isRegionHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('سازمان') ||
    normSpaced.includes('اداره') ||
    normSpaced.includes('مدیریت') ||
    normSpaced.includes('شرکت') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('ادرس') ||
    normSpaced.includes('پستی') ||
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو') ||
    normSpaced.includes('تولد') ||
    normSpaced.includes('صدور') ||
    normSpaced.includes('سکونت') ||
    normSpaced.includes('بومی') ||
    normSpaced.includes('نوع') ||
    normSpaced.includes('درصد') ||
    normSpaced.includes('فوق العاده') ||
    normSpaced.includes('حق ') ||
    normSpaced.includes('ضریب') ||
    normSpaced.includes('امتیاز') ||
    normSpaced.includes('بدی') ||
    normSpaced.includes('محرومیت') ||
    normSpaced.includes('اقماری')
  ) {
    return false;
  }
  return normSpaced.includes('منطقه') || normSpaced.includes('region');
}

function isOccupantLastNameHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('پدر') ||
    normSpaced.includes('همسر') ||
    normSpaced.includes('سرپرست') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام و نام خانوادگی')
  ) {
    return false;
  }
  return EXACT_OCCUPANT_LAST_NAME_HEADERS.has(normSpaced) || normSpaced.includes('نام خانوادگی');
}

function isOccupantPersonnelCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('سرپرست') ||
    normSpaced.includes('مدیر') ||
    normSpaced.includes('رئیس')
  ) {
    return false;
  }
  if (EXACT_OCCUPANT_PERSONNEL_CODE_HEADERS.has(normSpaced)) return true;
  return (
    (normSpaced.includes('پرسنلی') || normSpaced.includes('کارمندی')) &&
    (normSpaced.includes('شماره') || normSpaced.includes('کد'))
  );
}

function isOccupantPersonalGradeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('سمت') ||
    normSpaced.includes('سازمانی') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('سرپرست') ||
    normSpaced.includes('تفاوت') ||
    normSpaced.includes('اختلاف') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('حق ') ||
    normSpaced.includes('فوق العاده')
  ) {
    return false;
  }
  if (EXACT_OCCUPANT_PERSONAL_GRADE_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('پایه شخصی') ||
    normSpaced.includes('پایه پرسنلی') ||
    normSpaced.includes('پایه شاغل')
  );
}

function isOccupantEmploymentTypeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_OCCUPANT_EMPLOYMENT_TYPE_HEADERS.has(normSpaced)) return true;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('مجوز') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('محل') ||
    normSpaced.includes('پیشنهاد') ||
    normSpaced.includes('آزمون') ||
    normSpaced.includes('ایثار') ||
    normSpaced.includes('نخبه') ||
    normSpaced.includes('درخواست') ||
    normSpaced.includes('جذب')
  ) {
    return false;
  }
  const hasEmpKeyword =
    normSpaced.includes('نوع استخدام') ||
    normSpaced.includes('رابطه استخدامی') ||
    normSpaced.includes('وضعیت استخدام');
  if (!hasEmpKeyword) return false;
  // Reject person name columns unless the header clearly refers to the employment-type title itself
  if (
    normSpaced.includes('نام خانوادگی') ||
    normSpaced.includes('نام و نام') ||
    normSpaced.includes('نام شاغل') ||
    normSpaced.includes('نام کارمند') ||
    normSpaced.includes('نام پرسنل')
  ) {
    return false;
  }
  return true;
}

function normalizeEmploymentType(raw: string): string {
  const cleaned = raw
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if ((EMPLOYMENT_TYPES as readonly string[]).includes(cleaned)) {
    return cleaned;
  }
  const norm = normalizeForSearch(cleaned, true);
  if (!norm) return '';
  const compact = norm.replace(/\s+/g, '');
  if (
    !compact ||
    compact === '-' ||
    compact === '--' ||
    compact === '—' ||
    compact === '–' ||
    compact === 'null' ||
    compact === 'n/a' ||
    compact === 'none' ||
    compact === 'نامشخص' ||
    compact === 'فاقداطلاعات' ||
    compact === 'فاقداطلاعاتلازم' ||
    compact === 'بدوناطلاعات' ||
    compact === 'اطلاعاتیثبتنشده' ||
    compact === 'ثبتنشده'
  ) {
    return '';
  }
  if (compact.includes('کارگر') && compact.includes('رسمی')) return 'کارگر (رسمی)';
  if (compact === 'رسمی') return 'رسمی';
  if (compact === 'پیمانی') return 'پیمانی';
  if (compact === 'قراردادمدتموقت' || compact === 'مدتموقت') return 'قرارداد مدت موقت';
  if (compact === 'قراردادمدتمعین' || compact === 'مدتمعین') return 'قرارداد مدت معین';
  if (compact === 'پیمانکاری') return 'پیمانکاری';
  return cleaned;
}

function isGeneralRecruitmentTypeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_GENERAL_RECRUITMENT_TYPE_HEADERS.has(normSpaced)) return true;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('مجوز') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('محل') ||
    normSpaced.includes('پیشنهاد') ||
    normSpaced.includes('مبلغ') ||
    normSpaced.includes('درخواست') ||
    normSpaced.includes('نام خانوادگی') ||
    normSpaced.includes('نام و نام') ||
    normSpaced.includes('نام شاغل') ||
    normSpaced.includes('نام کارمند') ||
    normSpaced.includes('نام پرسنل')
  ) {
    return false;
  }
  return (
    normSpaced.includes('نوع جذب محرمانه') ||
    normSpaced.includes('نوع جذب') ||
    normSpaced.includes('نحوه جذب') ||
    normSpaced.includes('روش جذب') ||
    normSpaced.includes('نوع استخدام محرمانه')
  );
}

function isOccupantServiceStatusHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_OCCUPANT_SERVICE_STATUS_HEADERS.has(normSpaced)) return true;
  if (
    normSpaced.includes('شماره') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('درصد') ||
    normSpaced.includes('نوع استخدام') ||
    normSpaced.includes('رابطه استخدام') ||
    normSpaced.includes('تصدی') ||
    normSpaced.includes('درخواست') ||
    normSpaced.includes('سمت') ||
    normSpaced.includes('پست')
  ) {
    return false;
  }
  return (
    normSpaced.includes('وضعیت شاغل') ||
    normSpaced.includes('خاتمه خدمت') ||
    normSpaced.includes('وضعیت خدمت')
  );
}

function isActiveStatusFlagHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  const cleaned = normSpaced.replace(/[.,\-_:;()\[\]{}"'`*]+/g, ' ').replace(/\s+/g, ' ').trim();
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

function isTerminatedStatusFlagHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  const cleaned = normSpaced.replace(/[.,\-_:;()\[\]{}"'`*]+/g, ' ').replace(/\s+/g, ' ').trim();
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

function cleanStatusFlagToken(raw: string): string {
  const cleaned = raw
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .trim();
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

function normalizeOccupantServiceStatus(raw: string): string {
  const cleaned = raw.trim();
  if (
    !cleaned ||
    cleaned === '-' ||
    cleaned === '--' ||
    cleaned === '—' ||
    cleaned === '–' ||
    cleaned === MISSING_DATA_LABEL ||
    cleaned === 'نامشخص' ||
    cleaned === 'فاقد اطلاعات' ||
    cleaned === 'ثبت نشده'
  ) {
    return '';
  }
  const norm = normalizeForSearch(cleaned, true);
  if (
    norm.includes('خاتمه') ||
    norm.includes('بازنشست') ||
    norm.includes('انفصال') ||
    norm.includes('استعفا') ||
    norm.includes('فوت') ||
    norm.includes('ترککار') ||
    norm.includes('terminated') ||
    norm.includes('retired')
  ) {
    return 'خاتمه خدمت';
  }
  if (
    norm === 'شاغل' ||
    norm.includes('درحالخدمت') ||
    norm.includes('فعال') ||
    norm === 'active'
  ) {
    return 'شاغل';
  }
  return cleaned;
}

function normalizePostTypeNameKey(raw: string): string {
  return normalizeForSearch(raw, false)
    .replace(/[-–—_ـ:،,/|\\()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const POST_TYPE_BY_NORM_NAME = new Map<string, { code: string; name: string }>();
for (const pt of POST_TYPES) {
  if (pt.name && pt.name.trim()) {
    POST_TYPE_BY_NORM_NAME.set(normalizePostTypeNameKey(pt.name), { code: pt.code, name: pt.name.trim() });
  }
}

function isPostTypeCodeHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_POST_TYPE_CODE_HEADERS.has(normSpaced)) return true;
  const compact = normSpaced.replace(/\s+/g, '');
  if (
    compact === 'کدنوعسمت' ||
    compact === 'کدنوعسمتسازمانی' ||
    compact === 'کدنوعپست' ||
    compact === 'کدنوعپستسازمانی' ||
    compact === 'posttypecode'
  ) {
    return true;
  }
  if (
    normSpaced.includes('شماره') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('شرح') ||
    normSpaced.includes('توضیح') ||
    normSpaced.includes('گروه') ||
    normSpaced.includes('خانواده') ||
    normSpaced.includes('زیرخانواده') ||
    normSpaced.includes('مدیریت') ||
    normSpaced.includes('شرکت') ||
    normSpaced.includes('منطقه') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('رشته') ||
    normSpaced.includes('پایه') ||
    normSpaced.includes('تحصیل') ||
    normSpaced.includes('جذب') ||
    normSpaced.includes('استخدام')
  ) {
    return false;
  }
  return (
    normSpaced.includes('کد نوع سمت') ||
    normSpaced.includes('کد نوع پست') ||
    compact.includes('کدنوعسمت') ||
    compact.includes('کدنوعپست') ||
    normSpaced.includes('post type code')
  );
}

function isPostTypeNameHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_POST_TYPE_NAME_HEADERS.has(normSpaced)) return true;
  if (EXACT_POST_TYPE_CODE_HEADERS.has(normSpaced)) return false;
  const compact = normSpaced.replace(/\s+/g, '');
  if (
    compact === 'نوعسمت' ||
    compact === 'نوعسمتسازمانی' ||
    compact === 'نوعپست' ||
    compact === 'نوعپستسازمانی' ||
    compact === 'نامنوعسمت' ||
    compact === 'عنواننوعسمت' ||
    compact === 'شرحنوعسمت' ||
    compact === 'توضیحنوعسمت' ||
    compact === 'توضیحاتنوعسمت' ||
    compact === 'نامکدنوعسمت' ||
    compact === 'عنوانکدنوعسمت' ||
    compact === 'شرحکدنوعسمت' ||
    compact === 'توضیحکدنوعسمت' ||
    compact === 'posttypename' ||
    compact === 'posttypetitle' ||
    compact === 'posttypedescription'
  ) {
    return true;
  }
  const hasExplicitNameWord =
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('شرح') ||
    normSpaced.includes('توضیح');
  if (
    (!hasExplicitNameWord &&
      (normSpaced.includes('کد نوع سمت') ||
        normSpaced.includes('کد نوع پست') ||
        compact.includes('کدنوعسمت') ||
        compact.includes('کدنوعپست') ||
        normSpaced.includes('post type code'))) ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('گروه') ||
    normSpaced.includes('خانواده') ||
    normSpaced.includes('زیرخانواده') ||
    normSpaced.includes('مدیریت') ||
    normSpaced.includes('شرکت') ||
    normSpaced.includes('منطقه') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('رشته') ||
    normSpaced.includes('پایه') ||
    normSpaced.includes('تحصیل') ||
    normSpaced.includes('جذب') ||
    normSpaced.includes('استخدام')
  ) {
    return false;
  }
  return (
    normSpaced.includes('نوع سمت') ||
    normSpaced.includes('نوع پست') ||
    compact.includes('نوعسمت') ||
    compact.includes('نوعپست') ||
    normSpaced.includes('post type')
  );
}

function cleanPostTypeRawText(raw: string): string {
  if (!raw) return '';
  return fastToEnglishDigits(String(raw))
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlaceholderPostTypeValue(cleaned: string): boolean {
  if (!cleaned) return true;
  const lower = cleaned.toLowerCase();
  if (
    lower === '-' ||
    lower === '--' ||
    lower === '—' ||
    lower === '–' ||
    lower === '_' ||
    lower === 'null' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower === 'ندارد' ||
    lower === 'نامشخص' ||
    lower === 'فاقد' ||
    lower === 'فاقد کد' ||
    lower === 'بدون' ||
    lower === 'بدون کد' ||
    lower === 'ثبتنشده' ||
    lower === 'ثبت نشده'
  ) {
    return true;
  }
  return false;
}

function parsePostTypeValue(
  raw: string,
  options?: { allowSpaceDelimiter?: boolean; allowZeroCode?: boolean }
): { code: string; name: string; isZero?: boolean } {
  const cleaned = cleanPostTypeRawText(raw).replace(/^((?:کد\s*)?\d+)\.0+(?=$|\s|[-–—:،,/|])/, '$1');
  if (isPlaceholderPostTypeValue(cleaned)) return { code: '', name: '' };

  const allowSpace = options?.allowSpaceDelimiter !== false;
  const allowZero = options?.allowZeroCode === true;

  const pattern = allowSpace
    ? /^(?:کد\s*)?(\d+)(?:\s*[-–—:،,/|]\s*(.*)|\s+(.*))?$/
    : /^(?:کد\s*(\d+)(?:\s*[-–—:،,/|]\s*(.*)|\s+(.*))?|(\d+)(?:\s*[-–—:،,/|]\s*(.*))?)$/;

  const match = cleaned.match(pattern);
  if (match) {
    const rawDigits = match[1] ?? match[4] ?? '';
    const digits = rawDigits.replace(/^0+(?=\d)/, '');
    const rawInlineName = (match[2] ?? match[3] ?? match[5] ?? '').trim();
    const inlineName = isPlaceholderPostTypeValue(rawInlineName) ? '' : rawInlineName;
    if (!digits || digits === '0') {
      if (allowZero || inlineName) {
        return { code: '00', name: inlineName, isZero: true };
      }
      return { code: '', name: inlineName, isZero: true };
    }
    const code = digits.length === 1 ? digits.padStart(2, '0') : digits;
    return { code, name: inlineName };
  }

  const matched = POST_TYPE_BY_NORM_NAME.get(normalizePostTypeNameKey(cleaned));
  if (matched) {
    return { code: matched.code, name: cleaned };
  }

  return { code: cleaned, name: cleaned };
}

function normalizeGeneralRecruitmentType(raw: string): string {
  const cleaned = raw
    .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if ((HIRING_TYPES as readonly string[]).includes(cleaned)) {
    return cleaned;
  }
  const norm = normalizeForSearch(cleaned, true);
  if (!norm) return '';
  const compact = norm.replace(/\s+/g, '');
  if (
    !compact ||
    compact === '-' ||
    compact === '--' ||
    compact === '—' ||
    compact === '–' ||
    compact === 'null' ||
    compact === 'n/a' ||
    compact === 'none' ||
    compact === 'نامشخص' ||
    compact === 'فاقداطلاعات' ||
    compact === 'فاقداطلاعاتلازم' ||
    compact === 'بدوناطلاعات' ||
    compact === 'اطلاعاتیثبتنشده' ||
    compact === 'ثبتنشده'
  ) {
    return '';
  }
  // Preserve every real hiring type string from the uploaded file verbatim
  return cleaned;
}

function isExcludedOccupantEducationHeader(normSpaced: string): boolean {
  return (
    normSpaced.includes('مبنا') ||
    normSpaced.includes('جایگزین') ||
    normSpaced.includes('مورد نیاز') ||
    normSpaced.includes('موردنیاز') ||
    normSpaced.includes('احراز') ||
    normSpaced.includes('پیشنهاد') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('دانشگاه') ||
    normSpaced.includes('همسر') ||
    normSpaced.includes('فرزند') ||
    normSpaced.includes('پدر') ||
    normSpaced.includes('سمت') ||
    normSpaced.includes('خانواده')
  );
}

function isOccupantDegreeHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedOccupantEducationHeader(normSpaced)) return false;
  if (normSpaced.includes('رشته') || normSpaced.includes('گرایش')) return false;
  if (EXACT_OCCUPANT_DEGREE_HEADERS.has(normSpaced)) return true;
  return (
    (normSpaced.includes('تحصیلات') || normSpaced.includes('مدرک') || normSpaced.includes('مقطع')) &&
    (normSpaced.includes('شاغل') || normSpaced.includes('کارمند') || normSpaced.includes('پرسنل') || normSpaced.includes('آخرین') || normSpaced.includes('اخرین') || normSpaced.includes('سطح'))
  );
}

function isOccupantFieldHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedOccupantEducationHeader(normSpaced)) return false;
  if (normSpaced.includes('مقطع') || normSpaced.includes('مدرک') || normSpaced.includes('تراز') || normSpaced.includes('سطح')) return false;
  if (EXACT_OCCUPANT_FIELD_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('رشته') &&
    (normSpaced.includes('شاغل') || normSpaced.includes('کارمند') || normSpaced.includes('پرسنل') || normSpaced.includes('تحصیلی') || normSpaced.includes('گرایش'))
  );
}

function isExcludedPositionFieldHeader(normSpaced: string): boolean {
  return (
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('پیشنهاد') ||
    normSpaced.includes('همسر') ||
    normSpaced.includes('فرزند') ||
    normSpaced.includes('پدر') ||
    normSpaced.includes('دانشگاه') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('مقطع') ||
    normSpaced.includes('مدرک')
  );
}

function isBaseFieldHeader(normSpaced: string): boolean {
  if (!normSpaced || !normSpaced.includes('رشته') || isExcludedPositionFieldHeader(normSpaced)) {
    return false;
  }
  if (normSpaced.includes('جایگزین') || normSpaced.includes('معادل')) return false;
  if (normSpaced.includes('کد') && !normSpaced.includes('عنوان') && !normSpaced.includes('نام')) {
    return false;
  }
  return (
    normSpaced.includes('مبنا') ||
    normSpaced.includes('شرایط احراز') ||
    normSpaced.includes('مورد نیاز') ||
    normSpaced.includes('موردنیاز') ||
    normSpaced.includes('الزامی') ||
    normSpaced.includes('سمت') ||
    normSpaced.includes('شغل') ||
    normSpaced.includes('پست')
  );
}

function isAltFieldHeader(normSpaced: string): boolean {
  if (!normSpaced || !normSpaced.includes('رشته') || isExcludedPositionFieldHeader(normSpaced)) {
    return false;
  }
  if (normSpaced.includes('کد') && !normSpaced.includes('عنوان') && !normSpaced.includes('نام')) {
    return false;
  }
  return normSpaced.includes('جایگزین') || normSpaced.includes('معادل');
}

function extractRequiredFieldList(
  sheet: XLSX.WorkSheet,
  colLetters: string[],
  excelRowNumStr: string
): string[] {
  if (colLetters.length === 0) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < colLetters.length && results.length < 3; i += 1) {
    const cell = sheet[colLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
    if (!cell) continue;
    const raw = readCellRawValue(cell);
    if (!raw) continue;
    const parts = raw
      .split(/[\r\n;؛،,/|]+|\s+(?:یا)\s+/)
      .map(s => s.trim())
      .filter(s => s && s !== '-' && s !== '--' && s !== '—' && s !== '–' && s !== 'ندارد' && s !== 'فاقد جایگزین');
    for (let j = 0; j < parts.length && results.length < 3; j += 1) {
      const part = parts[j];
      const normKey = part.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ');
      if (!seen.has(normKey)) {
        seen.add(normKey);
        results.push(part);
      }
    }
  }
  return results;
}

function isOccupantSubFieldHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedOccupantEducationHeader(normSpaced)) return false;
  if (normSpaced.includes('رشته') || normSpaced.includes('مقطع') || normSpaced.includes('مدرک') || normSpaced.includes('سطح')) return false;
  if (EXACT_OCCUPANT_SUBFIELD_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('گرایش') &&
    (normSpaced.includes('شاغل') || normSpaced.includes('کارمند') || normSpaced.includes('پرسنل') || normSpaced.includes('تحصیلی'))
  );
}

function isOccupantBirthDateHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('محل') ||
    normSpaced.includes('استان') ||
    normSpaced.includes('شهر') ||
    normSpaced.includes('همسر') ||
    normSpaced.includes('فرزند') ||
    normSpaced.includes('پدر') ||
    normSpaced.includes('مادر') ||
    /(^|\s)سن(\s|$)/.test(normSpaced)
  ) {
    return false;
  }
  if (EXACT_OCCUPANT_BIRTH_DATE_HEADERS.has(normSpaced)) return true;
  return normSpaced.includes('تاریخ تولد') || normSpaced.includes('سال تولد');
}

function isOccupantHireDateHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (
    normSpaced.includes('تعداد') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('عنوان') ||
    normSpaced.includes('محل') ||
    normSpaced.includes('نوع') ||
    normSpaced.includes('رابطه') ||
    normSpaced.includes('وضعیت') ||
    normSpaced.includes('مجوز') ||
    normSpaced.includes('سن') ||
    normSpaced.includes('سابقه') ||
    normSpaced.includes('همسر') ||
    normSpaced.includes('فرزند') ||
    normSpaced.includes('آزمون') ||
    normSpaced.includes('ازمون') ||
    normSpaced.includes('درخواست')
  ) {
    return false;
  }
  if (EXACT_OCCUPANT_HIRE_DATE_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('تاریخ استخدام') ||
    normSpaced.includes('تاریخ شروع به کار') ||
    normSpaced.includes('تاریخ شروع بکار')
  );
}

function isDeferredRetirementDateHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_DEFERRED_RETIREMENT_DATE_HEADERS.has(normSpaced)) return true;
  const isStrictCountOrCode =
    normSpaced.includes('مدت') ||
    normSpaced.includes('دفعات') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('درصد') ||
    normSpaced.includes('جمع');
  if (isStrictCountOrCode) return false;
  const collapsed = normSpaced.replace(/\s+/g, '');
  if (!collapsed.includes('بازنشستگ')) return false;
  const hasDateWord =
    normSpaced.includes('موعد') ||
    normSpaced.includes('تاریخ') ||
    normSpaced.includes('پایان');
  if (collapsed.includes('بااحتساب') && hasDateWord) return true;
  if (
    normSpaced.includes('علت') ||
    normSpaced.includes('دلیل') ||
    normSpaced.includes('شرح') ||
    normSpaced.includes('توضیح') ||
    normSpaced.includes('مرجع') ||
    normSpaced.includes('موافقت') ||
    normSpaced.includes('وضعیت') ||
    normSpaced.includes('شروع') ||
    normSpaced.includes('صدور') ||
    normSpaced.includes('درخواست')
  ) {
    return false;
  }
  if (collapsed.includes('بااحتساب')) return true;
  return normSpaced.includes('تعویق') && hasDateWord;
}

function isNormalRetirementDateHeader(normSpaced: string): boolean {
  if (!normSpaced) return false;
  if (EXACT_NORMAL_RETIREMENT_DATE_HEADERS.has(normSpaced)) return true;
  if (
    normSpaced.includes('مدت') ||
    normSpaced.includes('دفعات') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('علت') ||
    normSpaced.includes('دلیل') ||
    normSpaced.includes('شرح') ||
    normSpaced.includes('توضیح') ||
    normSpaced.includes('مرجع') ||
    normSpaced.includes('موافقت') ||
    normSpaced.includes('وضعیت') ||
    normSpaced.includes('شروع') ||
    normSpaced.includes('صدور') ||
    normSpaced.includes('درخواست') ||
    normSpaced.includes('درصد') ||
    normSpaced.includes('جمع')
  ) {
    return false;
  }
  const collapsed = normSpaced.replace(/\s+/g, '');
  if (!collapsed.includes('بازنشستگ') || collapsed.includes('بااحتساب')) return false;
  return (
    normSpaced.includes('عادی') ||
    collapsed.includes('بدونتعویق') ||
    collapsed.includes('قبلازتعویق') ||
    collapsed.includes('پیشازتعویق')
  );
}

function readCellDateValue(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z' || cell.t === 'e') return '';
  if (cell.v instanceof Date && !Number.isNaN(cell.v.getTime())) {
    const y = cell.v.getFullYear();
    const m = cell.v.getMonth() + 1;
    const d = cell.v.getDate();
    if (y >= 1250 && y <= 1550) {
      return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    }
    const normalizedDate = normalizeExcelJalaliDate(cell.v);
    if (normalizedDate) return normalizedDate;
  }
  if (cell.t === 'n' && typeof cell.v === 'number') {
    if (cell.v === 0) return '';
    if (Number.isInteger(cell.v) && cell.v >= 1300 && cell.v <= 1500) {
      return String(cell.v);
    }
    const normalized = normalizeExcelJalaliDate(cell.v);
    if (normalized) return normalized;
  }
  if (cell.w !== undefined && cell.w !== null) {
    const formatted = cleanCell(cell.w);
    if (formatted && !/^#+$/.test(formatted)) {
      const normalizedW = normalizeExcelJalaliDate(formatted);
      if (normalizedW) return normalizedW;
    }
  }
  const raw = readCellRawValue(cell);
  if (!raw || /^#+$/.test(raw)) return '';
  return normalizeExcelJalaliDate(raw) || raw;
}

function isExcludedDegreeHeader(normSpaced: string): boolean {
  return (
    normSpaced.includes('شاغل') ||
    normSpaced.includes('کارمند') ||
    normSpaced.includes('پرسنل') ||
    normSpaced.includes('نیرو') ||
    normSpaced.includes('فرد') ||
    normSpaced.includes('تعداد') ||
    normSpaced.includes('شماره') ||
    normSpaced.includes('کد') ||
    normSpaced.includes('نام') ||
    normSpaced.includes('رشته') ||
    normSpaced.includes('گرایش')
  );
}

function isCombinedDegreeHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedDegreeHeader(normSpaced)) return false;
  if (EXACT_COMBINED_DEGREE_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('مبنا') &&
    normSpaced.includes('جایگزین') &&
    (normSpaced.includes('مقطع') || normSpaced.includes('مدرک') || normSpaced.includes('تحصیل'))
  );
}

function isBaseDegreeHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedDegreeHeader(normSpaced) || normSpaced.includes('جایگزین')) return false;
  if (EXACT_BASE_DEGREE_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('مبنا') &&
    (normSpaced.includes('مقطع') || normSpaced.includes('مدرک') || normSpaced.includes('تحصیل'))
  );
}

function isAltDegreeHeader(normSpaced: string): boolean {
  if (!normSpaced || isExcludedDegreeHeader(normSpaced) || normSpaced.includes('مبنا')) return false;
  if (EXACT_ALT_DEGREE_HEADERS.has(normSpaced)) return true;
  return (
    normSpaced.includes('جایگزین') &&
    (normSpaced.includes('مقطع') || normSpaced.includes('مدرک') || normSpaced.includes('تحصیل'))
  );
}

const DEGREE_TOKEN_RE =
  /(?:^|\s)(دکترای\s+تخصصی\s+درمان|دکتری\s+تخصصی\s+درمان|دکترا\s+تخصصی\s+درمان|دکترای\s+درمان|دکتری\s+درمان|دکترا\s+درمان|دکترای\s+غیر\s*پزشکی|دکتری\s+غیر\s*پزشکی|دکترا\s+غیر\s*پزشکی|دکترای\s+تخصصی\s+غیر\s*پزشکی|دکتری\s+تخصصی\s+غیر\s*پزشکی|دکترا\s+تخصصی\s+غیر\s*پزشکی|زیر\s+دیپلم|زیردیپلم|کمتر\s+از\s+دیپلم|پایین\s+تر\s+از\s+دیپلم|پائین\s+تر\s+از\s+دیپلم|دون\s+دیپلم|ناقص\s+دیپلم|دیپلم\s+اموزشگاه\s*حرفه\s*ای|اموزشگاه\s*حرفه\s*ای|دیپلم\s+کامل\s+متوسطه|دیپلم\s+متوسطه|دیپلم\s+دبیرستان|فوق\s+دیپلم|فوقدیپلم|کارشناسی\s+ارشد|کارشناس\s+ارشد|فوق\s+لیسانس|سواد\s+خواندن\s+و\s+نوشتن|خواندن\s+و\s+نوشتن|نهضت\s+سواد\s*اموزی|سواد\s+ابتدایی|فاقد\s+اطلاعات(?:\s+لازم)?|بدون\s+اطلاعات|اطلاعاتی\s+ثبت\s+نشده|ثبت\s+نشده|نامشخص|فاقد\s+مدرک|بدون\s+مدرک|بدون\s+سواد|بی\s*سواد|کم\s*سواد|با\s*سواد|(?:اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم)\s+(?:ابتدایی|دبستان|راهنمایی|متوسطه|دبیرستان)|دوره\s+(?:اول|دوم)\s+متوسطه|متوسطه\s+(?:اول|دوم)|پایان\s+(?:دوره\s+)?(?:ابتدایی|راهنمایی|متوسطه)|کلاس\s+(?:[1-9]|1[01])|کاردانی|کاردان|دکتری|دکترا|دکترای|کارشناسی|کارشناس|لیسانس|ارشد|دیپلم|ابتدایی|دبستان|راهنمایی|سیکل|متوسطه|دبیرستان|نهضت|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|زیر\s+پنجم|سواد|master|m\s*sc|msc|ma|doctorate|ph\s*d|phd|bachelor|b\s*sc|bsc|ba|associate|diploma|under\s+diploma|below\s+diploma|illiterate|elementary|primary|middle\s+school|high\s+school)(?=\s|$)/g;

const NO_ALTERNATIVE_RE =
  /(?:^|\s)(فاقد\s+جایگزین|بدون\s+جایگزین|جایگزین\s+ندارد|فاقد|ندارد|ندار|بدون|هیچ|none|no\s+alternative)(?=\s|$)/;

const NO_INFO_RE =
  /(?:^|\s)(فاقد\s+اطلاعات(?:\s+لازم)?|بدون\s+اطلاعات|اطلاعاتی\s+ثبت\s+نشده|ثبت\s+نشده|نامشخص)(?=\s|$)/;

type ParsedDegreeToken = DegreeLevel | typeof DEGREE_NO_INFO_LABEL;

function mapDegreeToken(token: string): ParsedDegreeToken | null {
  const compact = token.replace(/\s+/g, '');
  if (
    compact === 'فاقداطلاعات' ||
    compact === 'فاقداطلاعاتلازم' ||
    compact === 'بدوناطلاعات' ||
    compact === 'اطلاعاتیثبتنشده' ||
    compact === 'ثبتنشده' ||
    compact === 'نامشخص'
  ) {
    return DEGREE_NO_INFO_LABEL;
  }
  if (
    compact === 'دکترایتخصصیدرمان' ||
    compact === 'دکتریتخصصیدرمان' ||
    compact === 'دکتراتخصصیدرمان'
  ) {
    return 'دکترای تخصصی درمان';
  }
  if (
    compact === 'دکترایدرمان' ||
    compact === 'دکتریدرمان' ||
    compact === 'دکترادرمان'
  ) {
    return 'دکترای درمان';
  }
  if (
    compact === 'دکترایغیرپزشکی' ||
    compact === 'دکتریغیرپزشکی' ||
    compact === 'دکتراغیرپزشکی' ||
    compact === 'دکترایتخصصیغیرپزشکی' ||
    compact === 'دکتریتخصصیغیرپزشکی' ||
    compact === 'دکتراتخصصیغیرپزشکی'
  ) {
    return 'دکترای غیر پزشکی';
  }
  if (
    compact === 'دکتری' ||
    compact === 'دکترا' ||
    compact === 'دکترای' ||
    compact === 'doctorate' ||
    compact === 'phd'
  ) {
    return 'دکتری';
  }
  if (
    compact === 'کارشناسیارشد' ||
    compact === 'کارشناسارشد' ||
    compact === 'فوقلیسانس' ||
    compact === 'ارشد' ||
    compact === 'master' ||
    compact === 'msc' ||
    compact === 'ma'
  ) {
    return 'کارشناسی ارشد';
  }
  if (
    compact === 'کارشناسی' ||
    compact === 'کارشناس' ||
    compact === 'لیسانس' ||
    compact === 'bachelor' ||
    compact === 'bsc' ||
    compact === 'ba'
  ) {
    return 'کارشناسی';
  }
  if (
    compact === 'فوقدیپلم' ||
    compact === 'کاردانی' ||
    compact === 'کاردان' ||
    compact === 'associate'
  ) {
    return 'کاردانی';
  }
  if (
    compact === 'دیپلم' ||
    compact === 'دیپلممتوسطه' ||
    compact === 'دیپلمکاملمتوسطه' ||
    compact === 'دیپلمدبیرستان' ||
    compact === 'دیپلماموزشگاهحرفهای' ||
    compact === 'اموزشگاهحرفهای' ||
    compact === 'آموزشگاهحرفهای' ||
    compact === 'diploma'
  ) {
    return 'دیپلم';
  }
  // Any qualification strictly below diploma
  return 'زیر دیپلم';
}

function normalizeDegreeText(raw: string): string {
  return normalizeForSearch(raw, false)
    .replace(/[:()\-_/.,\\|،؛⁄∕／–—−[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractOrderedDegrees(raw: string): ParsedDegreeToken[] {
  const norm = normalizeDegreeText(raw);
  if (!norm) return [];
  const results: ParsedDegreeToken[] = [];
  DEGREE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DEGREE_TOKEN_RE.exec(norm)) !== null) {
    const mapped = mapDegreeToken(match[1]);
    if (mapped) results.push(mapped);
  }
  return results;
}

function parseSingleBaseDegreeValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const degrees = extractOrderedDegrees(trimmed);
  if (degrees.length > 0) return degrees[0];
  const norm = normalizeDegreeText(trimmed);
  if (NO_INFO_RE.test(norm)) return DEGREE_NO_INFO_LABEL;
  return trimmed;
}

function parseAlternativeDegreeValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const norm = normalizeDegreeText(trimmed);
  if (!norm) return '';
  if (NO_INFO_RE.test(norm)) return DEGREE_NO_INFO_LABEL;
  const degrees = extractOrderedDegrees(norm);
  if (degrees.length > 0) return degrees[0];
  if (NO_ALTERNATIVE_RE.test(norm)) return 'فاقد جایگزین';
  return trimmed;
}

function parseCombinedDegreeLevels(raw: string): { base: string; alt: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { base: '', alt: '' };
  const norm = normalizeDegreeText(trimmed);
  if (!norm) return { base: '', alt: '' };

  const baseMarker = /(?:^|\s)مبنا(?=\s|$)/.exec(norm);
  const altMarker = /(?:^|\s)جایگزین(?=\s|$)/.exec(norm);

  if (baseMarker && altMarker) {
    const baseStart = baseMarker.index + baseMarker[0].length;
    const altStart = altMarker.index + altMarker[0].length;
    const baseSegment =
      baseMarker.index < altMarker.index
        ? norm.slice(baseStart, altMarker.index).trim()
        : norm.slice(baseStart).trim();
    const altSegment =
      altMarker.index < baseMarker.index
        ? norm.slice(altStart, baseMarker.index).trim()
        : norm.slice(altStart).trim();
    const base = parseSingleBaseDegreeValue(baseSegment);
    const alt = parseAlternativeDegreeValue(altSegment) || (
      base === DEGREE_NO_INFO_LABEL ? DEGREE_NO_INFO_LABEL : base ? 'فاقد جایگزین' : ''
    );
    return { base, alt };
  }

  if (altMarker) {
    const baseSegment = norm.slice(0, altMarker.index).trim();
    const altSegment = norm.slice(altMarker.index + altMarker[0].length).trim();
    const base = parseSingleBaseDegreeValue(baseSegment);
    const alt = parseAlternativeDegreeValue(altSegment) || (
      base === DEGREE_NO_INFO_LABEL ? DEGREE_NO_INFO_LABEL : base ? 'فاقد جایگزین' : ''
    );
    return { base, alt };
  }

  const degrees = extractOrderedDegrees(norm);
  if (degrees.length >= 2) {
    return { base: degrees[0], alt: degrees[1] };
  }
  if (degrees.length === 1) {
    if (degrees[0] === DEGREE_NO_INFO_LABEL) {
      return { base: DEGREE_NO_INFO_LABEL, alt: DEGREE_NO_INFO_LABEL };
    }
    return { base: degrees[0], alt: 'فاقد جایگزین' };
  }
  if (NO_INFO_RE.test(norm)) {
    return { base: DEGREE_NO_INFO_LABEL, alt: DEGREE_NO_INFO_LABEL };
  }
  if (NO_ALTERNATIVE_RE.test(norm)) {
    return { base: '', alt: 'فاقد جایگزین' };
  }

  // Fallback: split on common combined delimiters to preserve exact uploaded wording
  const parts = trimmed
    .split(/\s*(?:\/|\||-|–|—|،|\s+و\s+|\s+یا\s+)\s*/)
    .map(s => s.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return {
      base: parseSingleBaseDegreeValue(parts[0]),
      alt: parseAlternativeDegreeValue(parts[1])
    };
  }
  return { base: trimmed, alt: 'فاقد جایگزین' };
}

function looksLikeHierarchyCode(raw: string): boolean {
  const eng = fastToEnglishDigits(raw).trim();
  if (!eng) return false;
  return /^[A-Za-z0-9][A-Za-z0-9\-_./]{0,14}$/.test(eng);
}

function resolveCompanyCode(raw: string): CompanyCode | null {
  const norm = normalizeForSearch(raw, true);
  if (!norm) return null;
  const compact = norm.replace(/\s+/g, '');
  if (compact === '0' || compact === '00' || compact === 'hq') return 'HQ';
  if (compact === '1' || compact === '01' || compact === 'nioc') return 'NIOC';
  if (compact === '2' || compact === '02' || compact === 'niordc') return 'NIORDC';
  if (compact === '3' || compact === '03' || compact === 'nigc') return 'NIGC';
  if (compact === '4' || compact === '04' || compact === 'npc') return 'NPC';
  if (compact === '5' || compact === '05' || compact === 'indep') return 'INDEP';

  // Check INDEP before HQ because "واحدهای مستقل وابسته به وزارت نفت" contains "وزارت نفت"
  if (norm.includes('مستقل')) return 'INDEP';
  if (
    norm.includes('پالایش') ||
    norm.includes('پخش') ||
    norm.includes('فرآورده') ||
    norm.includes('فراورده')
  ) {
    return 'NIORDC';
  }
  if (norm.includes('ملی گاز') || norm.includes('گاز ایران') || norm.includes('گازایران')) {
    return 'NIGC';
  }
  if (norm.includes('پتروشیمی')) return 'NPC';
  if (norm.includes('ملی نفت')) return 'NIOC';
  if (norm.includes('ستاد') || norm.includes('وزارت نفت')) return 'HQ';
  return null;
}

function readCellRawValue(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z') return '';
  const raw = cell.v !== undefined && cell.v !== null ? cell.v : cell.w;
  return cleanCell(raw);
}

function readCellCodeValue(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z') return '';
  if (cell.w !== undefined && cell.w !== null) {
    const formatted = cleanCell(cell.w);
    if (formatted && looksLikeHierarchyCode(formatted)) {
      return formatted;
    }
  }
  return readCellRawValue(cell);
}

function readCellRotationalValue(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z') return '';
  if (cell.t === 'n' && cell.w !== undefined && cell.w !== null) {
    const formatted = cleanCell(cell.w);
    if (formatted && !/^\d+$/.test(formatted)) {
      return formatted;
    }
  }
  return readCellRawValue(cell);
}

function readCellShiftWorkValue(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'z') return '';
  if (cell.t === 'n' && cell.w !== undefined && cell.w !== null) {
    const formatted = cleanCell(cell.w);
    if (formatted && !/^\d+$/.test(formatted)) {
      return formatted;
    }
  }
  return readCellRawValue(cell);
}

function getHeaderRowValues(sheet: XLSX.WorkSheet, rowIdx: number, maxCol: number): string[] {
  const rowVals: string[] = new Array(maxCol + 1);
  for (let c = 0; c <= maxCol; c += 1) {
    const addr = XLSX.utils.encode_cell({ r: rowIdx, c });
    rowVals[c] = readCellRawValue(sheet[addr] as XLSX.CellObject | undefined);
  }
  return rowVals;
}

function findPositionColumns(headerRow: string[]): {
  positionNumberCols: number[];
  titleCols: number[];
  gradeCols: number[];
  jobFamilyCodeCols: number[];
  jobSubFamilyCodeCols: number[];
  jobLevelCodeCols: number[];
  jobFullCodeCols: number[];
  managementCols: number[];
  managementCodeCols: number[];
  companyCols: number[];
  organizationCols: number[];
  organizationCodeCols: number[];
  subOrganizationCols: number[];
  subOrganizationCodeCols: number[];
  layer5Cols: number[];
  genderCols: number[];
  combinedDegreeCols: number[];
  baseDegreeCols: number[];
  altDegreeCols: number[];
  rotationalCols: number[];
  shiftWorkCols: number[];
  provinceCols: number[];
  regionCols: number[];
  regionCodeCols: number[];
  firstNameCols: number[];
  lastNameCols: number[];
  personnelCodeCols: number[];
  personalGradeCols: number[];
  employmentTypeCols: number[];
  generalRecruitmentTypeCols: number[];
  postTypeCols: number[];
  postTypeNameCols: number[];
  occupantDegreeCols: number[];
  occupantServiceStatusCols: number[];
  activeStatusFlagCols: number[];
  terminatedStatusFlagCols: number[];
  occupantFieldCols: number[];
  occupantSubFieldCols: number[];
  baseFieldCols: number[];
  altFieldCols: number[];
  birthDateCols: number[];
  hireDateCols: number[];
  normalRetirementDateCols: number[];
  deferredRetirementDateCols: number[];
  score: number;
} {
  const exactPosCols: number[] = [];
  const fallbackPosCols: number[] = [];
  const exactTitleCols: number[] = [];
  const fallbackTitleCols: number[] = [];
  const exactGradeCols: number[] = [];
  const fallbackGradeCols: number[] = [];
  const exactFamilyCols: number[] = [];
  const fallbackFamilyCols: number[] = [];
  const exactSubFamilyCols: number[] = [];
  const fallbackSubFamilyCols: number[] = [];
  const exactLevelCols: number[] = [];
  const fallbackLevelCols: number[] = [];
  const exactJobFullCodeCols: number[] = [];
  const fallbackJobFullCodeCols: number[] = [];
  const exactManagementCols: number[] = [];
  const fallbackManagementCols: number[] = [];
  const fallbackManagementCodeCols: number[] = [];
  const exactCompanyCols: number[] = [];
  const fallbackCompanyCols: number[] = [];
  const exactOrganizationCols: number[] = [];
  const fallbackOrganizationCols: number[] = [];
  const fallbackOrganizationCodeCols: number[] = [];
  const exactSubOrganizationCols: number[] = [];
  const fallbackSubOrganizationCols: number[] = [];
  const fallbackSubOrganizationCodeCols: number[] = [];
  const exactLayer5Cols: number[] = [];
  const fallbackLayer5Cols: number[] = [];
  const exactGenderCols: number[] = [];
  const fallbackGenderCols: number[] = [];
  const exactCombinedDegreeCols: number[] = [];
  const fallbackCombinedDegreeCols: number[] = [];
  const exactBaseDegreeCols: number[] = [];
  const fallbackBaseDegreeCols: number[] = [];
  const exactAltDegreeCols: number[] = [];
  const fallbackAltDegreeCols: number[] = [];
  const exactRotationalCols: number[] = [];
  const fallbackRotationalCols: number[] = [];
  const exactShiftWorkCols: number[] = [];
  const fallbackShiftWorkCols: number[] = [];
  const exactProvinceCols: number[] = [];
  const fallbackProvinceCols: number[] = [];
  const exactRegionCols: number[] = [];
  const fallbackRegionCols: number[] = [];
  const exactRegionCodeCols: number[] = [];
  const fallbackRegionCodeCols: number[] = [];
  const exactFirstNameCols: number[] = [];
  const exactLastNameCols: number[] = [];
  const fallbackLastNameCols: number[] = [];
  const exactPersonnelCodeCols: number[] = [];
  const fallbackPersonnelCodeCols: number[] = [];
  const exactPersonalGradeCols: number[] = [];
  const fallbackPersonalGradeCols: number[] = [];
  const exactEmploymentTypeCols: number[] = [];
  const fallbackEmploymentTypeCols: number[] = [];
  const exactGeneralRecruitmentTypeCols: number[] = [];
  const fallbackGeneralRecruitmentTypeCols: number[] = [];
  const exactPostTypeCodeCols: number[] = [];
  const fallbackPostTypeCodeCols: number[] = [];
  const exactPostTypeNameCols: number[] = [];
  const fallbackPostTypeNameCols: number[] = [];
  const exactOccupantDegreeCols: number[] = [];
  const fallbackOccupantDegreeCols: number[] = [];
  const exactOccupantServiceStatusCols: number[] = [];
  const fallbackOccupantServiceStatusCols: number[] = [];
  const activeStatusFlagCols: number[] = [];
  const terminatedStatusFlagCols: number[] = [];
  const exactOccupantFieldCols: number[] = [];
  const fallbackOccupantFieldCols: number[] = [];
  const exactOccupantSubFieldCols: number[] = [];
  const fallbackOccupantSubFieldCols: number[] = [];
  const baseFieldCols: number[] = [];
  const altFieldCols: number[] = [];
  const exactBirthDateCols: number[] = [];
  const fallbackBirthDateCols: number[] = [];
  const exactHireDateCols: number[] = [];
  const fallbackHireDateCols: number[] = [];
  const exactNormalRetirementDateCols: number[] = [];
  const fallbackNormalRetirementDateCols: number[] = [];
  const exactDeferredRetirementDateCols: number[] = [];
  const fallbackDeferredRetirementDateCols: number[] = [];

  for (let colIdx = 0; colIdx < headerRow.length; colIdx += 1) {
    const headerStr = headerRow[colIdx];
    if (!headerStr) continue;
    const norm = normalizeHeaderKey(headerStr);
    const normSpaced = normalizeSpacedHeaderKey(headerStr);

    if (norm === EXACT_POSITION_NUMBER_HEADER) {
      exactPosCols.push(colIdx);
    } else if (POSITION_NUMBER_FALLBACK_ALIASES.has(norm)) {
      fallbackPosCols.push(colIdx);
    }

    if (norm === EXACT_TITLE_HEADER) {
      exactTitleCols.push(colIdx);
    } else if (TITLE_FALLBACK_ALIASES.has(norm)) {
      fallbackTitleCols.push(colIdx);
    }

    if (norm === EXACT_GRADE_HEADER) {
      exactGradeCols.push(colIdx);
    } else if (GRADE_FALLBACK_ALIASES.has(norm)) {
      fallbackGradeCols.push(colIdx);
    }

    if (norm === EXACT_JOB_FAMILY_CODE_HEADER) {
      exactFamilyCols.push(colIdx);
    } else if (JOB_FAMILY_CODE_FALLBACK_ALIASES.has(norm)) {
      fallbackFamilyCols.push(colIdx);
    }

    if (norm === EXACT_JOB_SUB_FAMILY_CODE_HEADER) {
      exactSubFamilyCols.push(colIdx);
    } else if (JOB_SUB_FAMILY_CODE_FALLBACK_ALIASES.has(norm)) {
      fallbackSubFamilyCols.push(colIdx);
    }

    if (norm === EXACT_JOB_LEVEL_CODE_HEADER) {
      exactLevelCols.push(colIdx);
    } else if (JOB_LEVEL_CODE_FALLBACK_ALIASES.has(norm)) {
      fallbackLevelCols.push(colIdx);
    }

    if (EXACT_JOB_FULL_CODE_HEADERS.has(normSpaced)) {
      exactJobFullCodeCols.push(colIdx);
    } else if (isJobFullCodeHeader(normSpaced)) {
      fallbackJobFullCodeCols.push(colIdx);
    }

    if (normSpaced === EXACT_MANAGEMENT_HEADER) {
      exactManagementCols.push(colIdx);
    } else if (isManagementCodeHeader(normSpaced)) {
      fallbackManagementCodeCols.push(colIdx);
    } else if (MANAGEMENT_FALLBACK_ALIASES.has(normSpaced) || isManagementLikeHeader(normSpaced)) {
      fallbackManagementCols.push(colIdx);
    }

    if (EXACT_COMPANY_HEADERS.has(normSpaced)) {
      exactCompanyCols.push(colIdx);
    } else if (COMPANY_FALLBACK_ALIASES.has(normSpaced)) {
      fallbackCompanyCols.push(colIdx);
    }

    if (EXACT_ORGANIZATION_HEADERS.has(normSpaced)) {
      exactOrganizationCols.push(colIdx);
    } else if (isOrganizationCodeHeader(normSpaced)) {
      fallbackOrganizationCodeCols.push(colIdx);
    } else if (ORGANIZATION_FALLBACK_ALIASES.has(normSpaced) || isOrganizationLikeHeader(normSpaced)) {
      fallbackOrganizationCols.push(colIdx);
    }

    if (EXACT_SUB_ORGANIZATION_HEADERS.has(normSpaced)) {
      exactSubOrganizationCols.push(colIdx);
    } else if (isSubOrganizationCodeHeader(normSpaced)) {
      fallbackSubOrganizationCodeCols.push(colIdx);
    } else if (SUB_ORGANIZATION_FALLBACK_ALIASES.has(normSpaced) || isSubOrganizationLikeHeader(normSpaced)) {
      fallbackSubOrganizationCols.push(colIdx);
    }

    if (EXACT_LAYER5_HEADERS.has(normSpaced)) {
      exactLayer5Cols.push(colIdx);
    } else if (LAYER5_FALLBACK_ALIASES.has(normSpaced) || isLayer5LikeHeader(normSpaced)) {
      fallbackLayer5Cols.push(colIdx);
    }

    if (EXACT_GENDER_HEADERS.has(normSpaced)) {
      exactGenderCols.push(colIdx);
    } else if (isOccupantGenderHeader(normSpaced)) {
      fallbackGenderCols.push(colIdx);
    }

    if (EXACT_COMBINED_DEGREE_HEADERS.has(normSpaced)) {
      exactCombinedDegreeCols.push(colIdx);
    } else if (isCombinedDegreeHeader(normSpaced)) {
      fallbackCombinedDegreeCols.push(colIdx);
    } else if (EXACT_BASE_DEGREE_HEADERS.has(normSpaced)) {
      exactBaseDegreeCols.push(colIdx);
    } else if (isBaseDegreeHeader(normSpaced)) {
      fallbackBaseDegreeCols.push(colIdx);
    } else if (EXACT_ALT_DEGREE_HEADERS.has(normSpaced)) {
      exactAltDegreeCols.push(colIdx);
    } else if (isAltDegreeHeader(normSpaced)) {
      fallbackAltDegreeCols.push(colIdx);
    }

    if (EXACT_ROTATIONAL_HEADERS.has(normSpaced)) {
      exactRotationalCols.push(colIdx);
    } else if (isRotationalHeader(normSpaced)) {
      fallbackRotationalCols.push(colIdx);
    }

    if (EXACT_SHIFT_WORK_HEADERS.has(normSpaced)) {
      exactShiftWorkCols.push(colIdx);
    } else if (isShiftWorkHeader(normSpaced)) {
      fallbackShiftWorkCols.push(colIdx);
    }

    if (EXACT_PROVINCE_HEADERS.has(normSpaced)) {
      exactProvinceCols.push(colIdx);
    } else if (isProvinceHeader(normSpaced)) {
      fallbackProvinceCols.push(colIdx);
    }

    if (EXACT_REGION_CODE_HEADERS.has(normSpaced)) {
      exactRegionCodeCols.push(colIdx);
    } else if (isRegionCodeHeader(normSpaced)) {
      fallbackRegionCodeCols.push(colIdx);
    }

    if (EXACT_REGION_HEADERS.has(normSpaced)) {
      exactRegionCols.push(colIdx);
    } else if (isRegionHeader(normSpaced)) {
      fallbackRegionCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_FIRST_NAME_HEADERS.has(normSpaced)) {
      exactFirstNameCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_LAST_NAME_HEADERS.has(normSpaced)) {
      exactLastNameCols.push(colIdx);
    } else if (isOccupantLastNameHeader(normSpaced)) {
      fallbackLastNameCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_PERSONNEL_CODE_HEADERS.has(normSpaced)) {
      exactPersonnelCodeCols.push(colIdx);
    } else if (isOccupantPersonnelCodeHeader(normSpaced)) {
      fallbackPersonnelCodeCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_PERSONAL_GRADE_HEADERS.has(normSpaced)) {
      exactPersonalGradeCols.push(colIdx);
    } else if (isOccupantPersonalGradeHeader(normSpaced)) {
      fallbackPersonalGradeCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_EMPLOYMENT_TYPE_HEADERS.has(normSpaced)) {
      exactEmploymentTypeCols.push(colIdx);
    } else if (isOccupantEmploymentTypeHeader(normSpaced)) {
      fallbackEmploymentTypeCols.push(colIdx);
    }

    if (EXACT_GENERAL_RECRUITMENT_TYPE_HEADERS.has(normSpaced)) {
      exactGeneralRecruitmentTypeCols.push(colIdx);
    } else if (isGeneralRecruitmentTypeHeader(normSpaced)) {
      fallbackGeneralRecruitmentTypeCols.push(colIdx);
    }

    if (EXACT_POST_TYPE_CODE_HEADERS.has(normSpaced)) {
      exactPostTypeCodeCols.push(colIdx);
    } else if (isPostTypeCodeHeader(normSpaced)) {
      fallbackPostTypeCodeCols.push(colIdx);
    }

    if (EXACT_POST_TYPE_NAME_HEADERS.has(normSpaced)) {
      exactPostTypeNameCols.push(colIdx);
    } else if (isPostTypeNameHeader(normSpaced)) {
      fallbackPostTypeNameCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_DEGREE_HEADERS.has(normSpaced)) {
      exactOccupantDegreeCols.push(colIdx);
    } else if (isOccupantDegreeHeader(normSpaced)) {
      fallbackOccupantDegreeCols.push(colIdx);
    }

    if (isActiveStatusFlagHeader(normSpaced)) {
      activeStatusFlagCols.push(colIdx);
    }
    if (isTerminatedStatusFlagHeader(normSpaced)) {
      terminatedStatusFlagCols.push(colIdx);
    }
    if (EXACT_OCCUPANT_SERVICE_STATUS_HEADERS.has(normSpaced)) {
      exactOccupantServiceStatusCols.push(colIdx);
    } else if (isOccupantServiceStatusHeader(normSpaced)) {
      fallbackOccupantServiceStatusCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_FIELD_HEADERS.has(normSpaced)) {
      exactOccupantFieldCols.push(colIdx);
    } else if (isOccupantFieldHeader(normSpaced)) {
      fallbackOccupantFieldCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_SUBFIELD_HEADERS.has(normSpaced)) {
      exactOccupantSubFieldCols.push(colIdx);
    } else if (isOccupantSubFieldHeader(normSpaced)) {
      fallbackOccupantSubFieldCols.push(colIdx);
    }

    if (isAltFieldHeader(normSpaced)) {
      altFieldCols.push(colIdx);
    } else if (isBaseFieldHeader(normSpaced)) {
      baseFieldCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_BIRTH_DATE_HEADERS.has(normSpaced)) {
      exactBirthDateCols.push(colIdx);
    } else if (isOccupantBirthDateHeader(normSpaced)) {
      fallbackBirthDateCols.push(colIdx);
    }

    if (EXACT_OCCUPANT_HIRE_DATE_HEADERS.has(normSpaced)) {
      exactHireDateCols.push(colIdx);
    } else if (isOccupantHireDateHeader(normSpaced)) {
      fallbackHireDateCols.push(colIdx);
    }

    if (EXACT_NORMAL_RETIREMENT_DATE_HEADERS.has(normSpaced)) {
      exactNormalRetirementDateCols.push(colIdx);
    } else if (isNormalRetirementDateHeader(normSpaced)) {
      fallbackNormalRetirementDateCols.push(colIdx);
    } else if (EXACT_DEFERRED_RETIREMENT_DATE_HEADERS.has(normSpaced)) {
      exactDeferredRetirementDateCols.push(colIdx);
    } else if (isDeferredRetirementDateHeader(normSpaced)) {
      fallbackDeferredRetirementDateCols.push(colIdx);
    }
  }

  const positionNumberCols = exactPosCols.length > 0 ? exactPosCols : fallbackPosCols;
  const titleCols = exactTitleCols.length > 0 ? exactTitleCols : fallbackTitleCols;
  const gradeCols =
    exactGradeCols.length > 0
      ? Array.from(new Set([...exactGradeCols, ...fallbackGradeCols]))
      : fallbackGradeCols;
  const jobFamilyCodeCols = exactFamilyCols.length > 0 ? exactFamilyCols : fallbackFamilyCols;
  const jobSubFamilyCodeCols = exactSubFamilyCols.length > 0 ? exactSubFamilyCols : fallbackSubFamilyCols;
  const preferredExactLevelCols = fallbackLevelCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'سطح';
  });
  const jobLevelCodeCols =
    preferredExactLevelCols.length > 0 || exactLevelCols.length > 0
      ? Array.from(new Set([...preferredExactLevelCols, ...exactLevelCols, ...fallbackLevelCols]))
      : fallbackLevelCols;
  const preferredExactJobFullCodeCols = exactJobFullCodeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns === 'کد گروه بندی' ||
      ns === 'کد گروهبندی' ||
      ns === 'کد گروه بندی شغلی' ||
      ns === 'کد گروهبندی شغلی' ||
      ns === 'کد گروه بندی شغل' ||
      ns === 'کد گروهبندی شغل'
    );
  });
  const jobFullCodeCols =
    preferredExactJobFullCodeCols.length > 0
      ? Array.from(new Set([...preferredExactJobFullCodeCols, ...exactJobFullCodeCols]))
      : exactJobFullCodeCols.length > 0
        ? exactJobFullCodeCols
        : fallbackJobFullCodeCols;
  const managementCols = Array.from(
    new Set([...exactManagementCols, ...fallbackManagementCols])
  );
  const managementCodeCols = Array.from(new Set(fallbackManagementCodeCols));
  const companyCols = exactCompanyCols.length > 0 ? exactCompanyCols : fallbackCompanyCols;
  const organizationCols = Array.from(
    new Set([...exactOrganizationCols, ...fallbackOrganizationCols])
  );
  const organizationCodeCols = Array.from(new Set(fallbackOrganizationCodeCols));
  const subOrganizationCols = Array.from(
    new Set([...exactSubOrganizationCols, ...fallbackSubOrganizationCols])
  );
  const subOrganizationCodeCols = Array.from(new Set(fallbackSubOrganizationCodeCols));
  const preferredLayer5ExactCols = exactLayer5Cols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns === 'اداره واحد' ||
      ns === 'اداره یا واحد' ||
      ns === 'اداره و واحد' ||
      ns === 'واحد اداره'
    );
  });
  const orderedExactLayer5Cols = Array.from(
    new Set([...preferredLayer5ExactCols, ...exactLayer5Cols])
  );
  const nonCodeFallbackLayer5Cols = fallbackLayer5Cols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return !ns.includes('کد');
  });
  const layer5Cols =
    orderedExactLayer5Cols.length > 0
      ? orderedExactLayer5Cols
      : nonCodeFallbackLayer5Cols.length > 0
        ? nonCodeFallbackLayer5Cols
        : fallbackLayer5Cols;
  const genderCols = exactGenderCols.length > 0 ? exactGenderCols : fallbackGenderCols;
  const combinedDegreeCols =
    exactCombinedDegreeCols.length > 0 ? exactCombinedDegreeCols : fallbackCombinedDegreeCols;
  const baseDegreeCols =
    exactBaseDegreeCols.length > 0 ? exactBaseDegreeCols : fallbackBaseDegreeCols;
  const altDegreeCols =
    exactAltDegreeCols.length > 0 ? exactAltDegreeCols : fallbackAltDegreeCols;
  const preferredExactRotationalCols = exactRotationalCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نوع اقماری';
  });
  const rotationalCols =
    preferredExactRotationalCols.length > 0
      ? Array.from(new Set([...preferredExactRotationalCols, ...exactRotationalCols]))
      : exactRotationalCols.length > 0
        ? exactRotationalCols
        : fallbackRotationalCols;
  const preferredExactShiftWorkCols = exactShiftWorkCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نوع نوبت کاری' || ns === 'نوع نوبتکاری';
  });
  const shiftWorkCols =
    preferredExactShiftWorkCols.length > 0
      ? Array.from(new Set([...preferredExactShiftWorkCols, ...exactShiftWorkCols]))
      : exactShiftWorkCols.length > 0
        ? exactShiftWorkCols
        : fallbackShiftWorkCols;
  const preferredExactProvinceCols = exactProvinceCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'استان' || ns === 'استان محل خدمت' || ns === 'استان خدمت';
  });
  const provinceCols =
    preferredExactProvinceCols.length > 0
      ? Array.from(new Set([...preferredExactProvinceCols, ...exactProvinceCols, ...fallbackProvinceCols]))
      : exactProvinceCols.length > 0
        ? Array.from(new Set([...exactProvinceCols, ...fallbackProvinceCols]))
        : fallbackProvinceCols;
  const preferredExactRegionCols = exactRegionCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'منطقه' || ns === 'منطقه محل خدمت' || ns === 'منطقه خدمت';
  });
  const regionCols =
    preferredExactRegionCols.length > 0
      ? Array.from(new Set([...preferredExactRegionCols, ...exactRegionCols]))
      : exactRegionCols.length > 0
        ? exactRegionCols
        : fallbackRegionCols;
  const regionCodeCols =
    exactRegionCodeCols.length > 0 ? exactRegionCodeCols : fallbackRegionCodeCols;
  const preferredExactFirstNameCols = exactFirstNameCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نام' || ns === 'نام شاغل';
  });
  const firstNameCols =
    preferredExactFirstNameCols.length > 0
      ? Array.from(new Set([...preferredExactFirstNameCols, ...exactFirstNameCols]))
      : exactFirstNameCols;
  const preferredExactLastNameCols = exactLastNameCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نام خانوادگی' || ns === 'نام خانوادگی شاغل';
  });
  const lastNameCols =
    preferredExactLastNameCols.length > 0
      ? Array.from(new Set([...preferredExactLastNameCols, ...exactLastNameCols]))
      : exactLastNameCols.length > 0
        ? exactLastNameCols
        : fallbackLastNameCols;
  const preferredExactPersonnelCodeCols = exactPersonnelCodeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'شماره پرسنلی' || ns === 'کد پرسنلی';
  });
  const personnelCodeCols =
    preferredExactPersonnelCodeCols.length > 0
      ? Array.from(new Set([...preferredExactPersonnelCodeCols, ...exactPersonnelCodeCols]))
      : exactPersonnelCodeCols.length > 0
        ? exactPersonnelCodeCols
        : fallbackPersonnelCodeCols;
  const preferredExactPersonalGradeCols = exactPersonalGradeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'پایه شخصی' || ns === 'پایه شخصی شاغل';
  });
  const personalGradeCols =
    preferredExactPersonalGradeCols.length > 0
      ? Array.from(new Set([...preferredExactPersonalGradeCols, ...exactPersonalGradeCols, ...fallbackPersonalGradeCols]))
      : exactPersonalGradeCols.length > 0
        ? Array.from(new Set([...exactPersonalGradeCols, ...fallbackPersonalGradeCols]))
        : fallbackPersonalGradeCols;
  const preferredExactEmploymentTypeCols = exactEmploymentTypeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نوع استخدام' || ns === 'رابطه استخدامی';
  });
  const employmentTypeCols =
    preferredExactEmploymentTypeCols.length > 0
      ? Array.from(new Set([...preferredExactEmploymentTypeCols, ...exactEmploymentTypeCols]))
      : exactEmploymentTypeCols.length > 0
        ? exactEmploymentTypeCols
        : fallbackEmploymentTypeCols;
  const preferredExactGeneralRecruitmentTypeCols = exactGeneralRecruitmentTypeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'نوع جذب محرمانه';
  });
  const generalRecruitmentTypeCols =
    preferredExactGeneralRecruitmentTypeCols.length > 0
      ? Array.from(new Set([...preferredExactGeneralRecruitmentTypeCols, ...exactGeneralRecruitmentTypeCols]))
      : exactGeneralRecruitmentTypeCols.length > 0
        ? exactGeneralRecruitmentTypeCols
        : fallbackGeneralRecruitmentTypeCols;
  const preferredExactPostTypeCodeCols = exactPostTypeCodeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns === 'کد نوع سمت' ||
      ns === 'کد نوع سمت سازمانی' ||
      ns === 'کد نوع پست' ||
      ns === 'کد نوع پست سازمانی' ||
      ns === 'post type code' ||
      ns === 'posttypecode'
    );
  });
  const postTypeCodeCandidates =
    preferredExactPostTypeCodeCols.length > 0
      ? preferredExactPostTypeCodeCols
      : exactPostTypeCodeCols.length > 0
        ? exactPostTypeCodeCols
        : fallbackPostTypeCodeCols;

  const preferredExactPostTypeNameCols = exactPostTypeNameCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns === 'نوع سمت' ||
      ns === 'نوع سمت سازمانی' ||
      ns === 'نوع پست' ||
      ns === 'نوع پست سازمانی' ||
      ns === 'نام نوع سمت' ||
      ns === 'عنوان نوع سمت' ||
      ns === 'شرح نوع سمت'
    );
  });
  const postTypeNameCandidates =
    preferredExactPostTypeNameCols.length > 0
      ? Array.from(new Set([...preferredExactPostTypeNameCols, ...exactPostTypeNameCols]))
      : exactPostTypeNameCols.length > 0
        ? exactPostTypeNameCols
        : fallbackPostTypeNameCols;

  const postTypeCodeSet = new Set(postTypeCodeCandidates);
  const postTypeCols =
    postTypeCodeCandidates.length > 0
      ? postTypeCodeCandidates
      : postTypeNameCandidates;
  const postTypeNameCols =
    postTypeCodeCandidates.length > 0
      ? postTypeNameCandidates.filter(colIdx => !postTypeCodeSet.has(colIdx))
      : [];
  const topExactOccupantDegreeCols = exactOccupantDegreeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'مقطع تحصیلی کارمند' || ns === 'سطح تحصیلات شاغل';
  });
  const preferredExactOccupantDegreeCols = exactOccupantDegreeCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns.includes('کارمند') ||
      ns.includes('شاغل') ||
      ns.includes('سطح تحصیلات') ||
      ns.includes('آخرین') ||
      ns.includes('اخرین')
    );
  });
  const occupantDegreeCols =
    topExactOccupantDegreeCols.length > 0 || preferredExactOccupantDegreeCols.length > 0
      ? Array.from(new Set([...topExactOccupantDegreeCols, ...preferredExactOccupantDegreeCols, ...exactOccupantDegreeCols]))
      : exactOccupantDegreeCols.length > 0
        ? exactOccupantDegreeCols
        : fallbackOccupantDegreeCols;
  const occupantServiceStatusCols =
    exactOccupantServiceStatusCols.length > 0
      ? exactOccupantServiceStatusCols
      : fallbackOccupantServiceStatusCols;
  const topExactOccupantFieldCols = exactOccupantFieldCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return (
      ns === 'رشته گرایش شاغل' ||
      ns === 'رشته و گرایش شاغل' ||
      ns === 'رشته گرایش تحصیلی شاغل' ||
      ns === 'رشته و گرایش تحصیلی شاغل'
    );
  });
  const preferredExactOccupantFieldCols = exactOccupantFieldCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns.includes('شاغل') || ns.includes('رشته گرایش') || ns.includes('رشته و گرایش');
  });
  const occupantFieldCols =
    topExactOccupantFieldCols.length > 0 || preferredExactOccupantFieldCols.length > 0
      ? Array.from(new Set([...topExactOccupantFieldCols, ...preferredExactOccupantFieldCols, ...exactOccupantFieldCols]))
      : exactOccupantFieldCols.length > 0
        ? exactOccupantFieldCols
        : fallbackOccupantFieldCols;
  const preferredExactOccupantSubFieldCols = exactOccupantSubFieldCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns.includes('شاغل');
  });
  const occupantSubFieldCols =
    preferredExactOccupantSubFieldCols.length > 0
      ? Array.from(new Set([...preferredExactOccupantSubFieldCols, ...exactOccupantSubFieldCols]))
      : exactOccupantSubFieldCols.length > 0
        ? exactOccupantSubFieldCols
        : fallbackOccupantSubFieldCols;
  const preferredExactBirthDateCols = exactBirthDateCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'تاریخ تولد' || ns === 'تاریخ تولد شاغل';
  });
  const birthDateCols =
    preferredExactBirthDateCols.length > 0
      ? Array.from(new Set([...preferredExactBirthDateCols, ...exactBirthDateCols, ...fallbackBirthDateCols]))
      : exactBirthDateCols.length > 0
        ? Array.from(new Set([...exactBirthDateCols, ...fallbackBirthDateCols]))
        : fallbackBirthDateCols;
  const preferredExactHireDateCols = exactHireDateCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'تاریخ استخدام' || ns === 'تاریخ استخدام شاغل';
  });
  const hireDateCols =
    preferredExactHireDateCols.length > 0
      ? Array.from(new Set([...preferredExactHireDateCols, ...exactHireDateCols]))
      : exactHireDateCols.length > 0
        ? exactHireDateCols
        : fallbackHireDateCols;
  const preferredNormalRetirementDateCols = exactNormalRetirementDateCols.filter(colIdx => {
    const ns = normalizeSpacedHeaderKey(headerRow[colIdx] || '');
    return ns === 'تاریخ بازنشستگی عادی' || ns === 'تاریخ بازنشستگی عادی شاغل';
  });
  const normalRetirementDateCols =
    preferredNormalRetirementDateCols.length > 0
      ? Array.from(
          new Set([
            ...preferredNormalRetirementDateCols,
            ...exactNormalRetirementDateCols,
            ...fallbackNormalRetirementDateCols
          ])
        )
      : exactNormalRetirementDateCols.length > 0
        ? Array.from(new Set([...exactNormalRetirementDateCols, ...fallbackNormalRetirementDateCols]))
        : fallbackNormalRetirementDateCols;
  const preferredBaEhtesabDeferredCols = fallbackDeferredRetirementDateCols.filter(colIdx =>
    normalizeSpacedHeaderKey(headerRow[colIdx] || '').replace(/\s+/g, '').includes('بااحتساب')
  );
  const deferredRetirementDateCols =
    exactDeferredRetirementDateCols.length > 0
      ? Array.from(
          new Set([
            ...exactDeferredRetirementDateCols,
            ...preferredBaEhtesabDeferredCols,
            ...fallbackDeferredRetirementDateCols
          ])
        )
      : preferredBaEhtesabDeferredCols.length > 0
        ? Array.from(new Set([...preferredBaEhtesabDeferredCols, ...fallbackDeferredRetirementDateCols]))
        : fallbackDeferredRetirementDateCols;

  let score = 0;
  if (positionNumberCols.length > 0) score += 1;
  if (titleCols.length > 0) score += 1;
  if (gradeCols.length > 0) score += 1;
  if (jobFamilyCodeCols.length > 0) score += 1;
  if (jobSubFamilyCodeCols.length > 0) score += 1;
  if (jobLevelCodeCols.length > 0) score += 1;
  if (jobFullCodeCols.length > 0) score += 1;
  if (managementCols.length > 0 || managementCodeCols.length > 0) score += 1;
  if (managementCodeCols.length > 0) score += 1;
  if (companyCols.length > 0) score += 1;
  if (organizationCols.length > 0 || organizationCodeCols.length > 0) score += 1;
  if (organizationCodeCols.length > 0) score += 1;
  if (subOrganizationCols.length > 0 || subOrganizationCodeCols.length > 0) score += 1;
  if (subOrganizationCodeCols.length > 0) score += 1;
  if (layer5Cols.length > 0) score += 1;
  if (genderCols.length > 0) score += 1;
  if (combinedDegreeCols.length > 0 || baseDegreeCols.length > 0) score += 1;
  if (altDegreeCols.length > 0) score += 1;
  if (rotationalCols.length > 0) score += 1;
  if (shiftWorkCols.length > 0) score += 1;
  if (provinceCols.length > 0) score += 1;
  if (regionCols.length > 0) score += 1;
  if (regionCodeCols.length > 0) score += 1;
  if (firstNameCols.length > 0) score += 1;
  if (lastNameCols.length > 0) score += 1;
  if (personnelCodeCols.length > 0) score += 1;
  if (personalGradeCols.length > 0) score += 1;
  if (employmentTypeCols.length > 0) score += 1;
  if (generalRecruitmentTypeCols.length > 0) score += 1;
  if (postTypeCols.length > 0) score += 1;
  if (postTypeNameCols.length > 0) score += 1;
  if (occupantDegreeCols.length > 0) score += 1;
  if (occupantServiceStatusCols.length > 0 || activeStatusFlagCols.length > 0 || terminatedStatusFlagCols.length > 0) score += 1;
  if (occupantFieldCols.length > 0) score += 1;
  if (occupantSubFieldCols.length > 0) score += 1;
  if (birthDateCols.length > 0) score += 1;
  if (hireDateCols.length > 0) score += 1;
  if (normalRetirementDateCols.length > 0) score += 1;
  if (deferredRetirementDateCols.length > 0) score += 1;
  if (exactPosCols.length > 0) score += 2;
  if (exactTitleCols.length > 0) score += 2;
  if (exactGradeCols.length > 0) score += 2;
  if (exactFamilyCols.length > 0) score += 2;
  if (exactSubFamilyCols.length > 0) score += 2;
  if (exactLevelCols.length > 0) score += 2;
  if (exactJobFullCodeCols.length > 0) score += 2;
  if (exactManagementCols.length > 0) score += 2;
  if (exactCompanyCols.length > 0) score += 2;
  if (exactOrganizationCols.length > 0) score += 2;
  if (exactSubOrganizationCols.length > 0) score += 2;
  if (exactLayer5Cols.length > 0) score += 2;
  if (exactGenderCols.length > 0) score += 2;
  if (exactCombinedDegreeCols.length > 0) score += 2;
  if (exactBaseDegreeCols.length > 0) score += 2;
  if (exactAltDegreeCols.length > 0) score += 2;
  if (exactRotationalCols.length > 0) score += 2;
  if (exactShiftWorkCols.length > 0) score += 2;
  if (exactProvinceCols.length > 0) score += 2;
  if (exactRegionCols.length > 0) score += 2;
  if (exactRegionCodeCols.length > 0) score += 2;
  if (exactFirstNameCols.length > 0) score += 2;
  if (exactLastNameCols.length > 0) score += 2;
  if (exactPersonnelCodeCols.length > 0) score += 2;
  if (exactPersonalGradeCols.length > 0) score += 2;
  if (exactEmploymentTypeCols.length > 0) score += 2;
  if (exactPostTypeCodeCols.length > 0) score += 2;
  if (exactPostTypeNameCols.length > 0) score += 2;
  if (exactOccupantDegreeCols.length > 0) score += 2;
  if (exactOccupantFieldCols.length > 0) score += 2;
  if (exactOccupantSubFieldCols.length > 0) score += 2;
  if (exactBirthDateCols.length > 0) score += 2;
  if (exactHireDateCols.length > 0) score += 2;
  if (exactNormalRetirementDateCols.length > 0) score += 2;
  if (exactDeferredRetirementDateCols.length > 0) score += 2;

  return {
    positionNumberCols,
    titleCols,
    gradeCols,
    jobFamilyCodeCols,
    jobSubFamilyCodeCols,
    jobLevelCodeCols,
    jobFullCodeCols,
    managementCols,
    managementCodeCols,
    companyCols,
    organizationCols,
    organizationCodeCols,
    subOrganizationCols,
    subOrganizationCodeCols,
    layer5Cols,
    genderCols,
    combinedDegreeCols,
    baseDegreeCols,
    altDegreeCols,
    rotationalCols,
    shiftWorkCols,
    provinceCols,
    regionCols,
    regionCodeCols,
    firstNameCols,
    lastNameCols,
    personnelCodeCols,
    personalGradeCols,
    employmentTypeCols,
    generalRecruitmentTypeCols,
    postTypeCols,
    postTypeNameCols,
    occupantDegreeCols,
    occupantServiceStatusCols,
    activeStatusFlagCols,
    terminatedStatusFlagCols,
    occupantFieldCols,
    occupantSubFieldCols,
    baseFieldCols,
    altFieldCols,
    birthDateCols,
    hireDateCols,
    normalRetirementDateCols,
    deferredRetirementDateCols,
    score
  };
}

function inspectSheetHeaders(sheet: XLSX.WorkSheet): {
  headerRowIdx: number;
  positionNumberCols: number[];
  titleCols: number[];
  gradeCols: number[];
  jobFamilyCodeCols: number[];
  jobSubFamilyCodeCols: number[];
  jobLevelCodeCols: number[];
  jobFullCodeCols: number[];
  managementCols: number[];
  managementCodeCols: number[];
  companyCols: number[];
  organizationCols: number[];
  organizationCodeCols: number[];
  subOrganizationCols: number[];
  subOrganizationCodeCols: number[];
  layer5Cols: number[];
  genderCols: number[];
  combinedDegreeCols: number[];
  baseDegreeCols: number[];
  altDegreeCols: number[];
  rotationalCols: number[];
  shiftWorkCols: number[];
  provinceCols: number[];
  regionCols: number[];
  regionCodeCols: number[];
  firstNameCols: number[];
  lastNameCols: number[];
  personnelCodeCols: number[];
  personalGradeCols: number[];
  employmentTypeCols: number[];
  generalRecruitmentTypeCols: number[];
  postTypeCols: number[];
  postTypeNameCols: number[];
  occupantDegreeCols: number[];
  occupantServiceStatusCols: number[];
  activeStatusFlagCols: number[];
  terminatedStatusFlagCols: number[];
  occupantFieldCols: number[];
  occupantSubFieldCols: number[];
  baseFieldCols: number[];
  altFieldCols: number[];
  birthDateCols: number[];
  hireDateCols: number[];
  normalRetirementDateCols: number[];
  deferredRetirementDateCols: number[];
  score: number;
  startRow: number;
  endRow: number;
} {
  const ref = sheet['!ref'];
  if (!ref) {
    return {
      headerRowIdx: 0,
      positionNumberCols: [],
      titleCols: [],
      gradeCols: [],
      jobFamilyCodeCols: [],
      jobSubFamilyCodeCols: [],
      jobLevelCodeCols: [],
      jobFullCodeCols: [],
      managementCols: [],
      managementCodeCols: [],
      companyCols: [],
      organizationCols: [],
      organizationCodeCols: [],
      subOrganizationCols: [],
      subOrganizationCodeCols: [],
      layer5Cols: [],
      genderCols: [],
      combinedDegreeCols: [],
      baseDegreeCols: [],
      altDegreeCols: [],
      rotationalCols: [],
      shiftWorkCols: [],
      provinceCols: [],
      regionCols: [],
      regionCodeCols: [],
      firstNameCols: [],
      lastNameCols: [],
      personnelCodeCols: [],
      personalGradeCols: [],
      employmentTypeCols: [],
      generalRecruitmentTypeCols: [],
      postTypeCols: [],
      postTypeNameCols: [],
      occupantDegreeCols: [],
      occupantServiceStatusCols: [],
      activeStatusFlagCols: [],
      terminatedStatusFlagCols: [],
      occupantFieldCols: [],
      occupantSubFieldCols: [],
      baseFieldCols: [],
      altFieldCols: [],
      birthDateCols: [],
      hireDateCols: [],
      normalRetirementDateCols: [],
      deferredRetirementDateCols: [],
      score: 0,
      startRow: 0,
      endRow: -1
    };
  }

  const range = XLSX.utils.decode_range(ref);
  const maxCol = Math.min(range.e.c, 250);
  const maxScanRow = Math.min(range.e.r, range.s.r + 14);

  let bestRowIdx = range.s.r;
  let bestPosCols: number[] = [];
  let bestTitleCols: number[] = [];
  let bestGradeCols: number[] = [];
  let bestFamilyCols: number[] = [];
  let bestSubFamilyCols: number[] = [];
  let bestLevelCols: number[] = [];
  let bestJobFullCodeCols: number[] = [];
  let bestManagementCols: number[] = [];
  let bestManagementCodeCols: number[] = [];
  let bestCompanyCols: number[] = [];
  let bestOrganizationCols: number[] = [];
  let bestOrganizationCodeCols: number[] = [];
  let bestSubOrganizationCols: number[] = [];
  let bestSubOrganizationCodeCols: number[] = [];
  let bestLayer5Cols: number[] = [];
  let bestGenderCols: number[] = [];
  let bestCombinedDegreeCols: number[] = [];
  let bestBaseDegreeCols: number[] = [];
  let bestAltDegreeCols: number[] = [];
  let bestRotationalCols: number[] = [];
  let bestShiftWorkCols: number[] = [];
  let bestProvinceCols: number[] = [];
  let bestRegionCols: number[] = [];
  let bestRegionCodeCols: number[] = [];
  let bestFirstNameCols: number[] = [];
  let bestLastNameCols: number[] = [];
  let bestPersonnelCodeCols: number[] = [];
  let bestPersonalGradeCols: number[] = [];
  let bestEmploymentTypeCols: number[] = [];
  let bestGeneralRecruitmentTypeCols: number[] = [];
  let bestPostTypeCols: number[] = [];
  let bestPostTypeNameCols: number[] = [];
  let bestOccupantDegreeCols: number[] = [];
  let bestOccupantServiceStatusCols: number[] = [];
  let bestActiveStatusFlagCols: number[] = [];
  let bestTerminatedStatusFlagCols: number[] = [];
  let bestOccupantFieldCols: number[] = [];
  let bestOccupantSubFieldCols: number[] = [];
  let bestBaseFieldCols: number[] = [];
  let bestAltFieldCols: number[] = [];
  let bestBirthDateCols: number[] = [];
  let bestHireDateCols: number[] = [];
  let bestNormalRetirementDateCols: number[] = [];
  let bestDeferredRetirementDateCols: number[] = [];
  let bestScore = -1;

  for (let r = range.s.r; r <= maxScanRow; r += 1) {
    const rowVals = getHeaderRowValues(sheet, r, maxCol);
    const {
      positionNumberCols,
      titleCols,
      gradeCols,
      jobFamilyCodeCols,
      jobSubFamilyCodeCols,
      jobLevelCodeCols,
      jobFullCodeCols,
      managementCols,
      managementCodeCols,
      companyCols,
      organizationCols,
      organizationCodeCols,
      subOrganizationCols,
      subOrganizationCodeCols,
      layer5Cols,
      genderCols,
      combinedDegreeCols,
      baseDegreeCols,
      altDegreeCols,
      rotationalCols,
      shiftWorkCols,
      provinceCols,
      regionCols,
      regionCodeCols,
      firstNameCols,
      lastNameCols,
      personnelCodeCols,
      personalGradeCols,
      employmentTypeCols,
      generalRecruitmentTypeCols,
      postTypeCols,
      postTypeNameCols,
      occupantDegreeCols,
      occupantServiceStatusCols,
      activeStatusFlagCols,
      terminatedStatusFlagCols,
      occupantFieldCols,
      occupantSubFieldCols,
      baseFieldCols,
      altFieldCols,
      birthDateCols,
      hireDateCols,
      normalRetirementDateCols,
      deferredRetirementDateCols,
      score
    } = findPositionColumns(rowVals);
    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
      bestPosCols = positionNumberCols;
      bestTitleCols = titleCols;
      bestGradeCols = gradeCols;
      bestFamilyCols = jobFamilyCodeCols;
      bestSubFamilyCols = jobSubFamilyCodeCols;
      bestLevelCols = jobLevelCodeCols;
      bestJobFullCodeCols = jobFullCodeCols;
      bestManagementCols = managementCols;
      bestManagementCodeCols = managementCodeCols;
      bestCompanyCols = companyCols;
      bestOrganizationCols = organizationCols;
      bestOrganizationCodeCols = organizationCodeCols;
      bestSubOrganizationCols = subOrganizationCols;
      bestSubOrganizationCodeCols = subOrganizationCodeCols;
      bestLayer5Cols = layer5Cols;
      bestGenderCols = genderCols;
      bestCombinedDegreeCols = combinedDegreeCols;
      bestBaseDegreeCols = baseDegreeCols;
      bestAltDegreeCols = altDegreeCols;
      bestRotationalCols = rotationalCols;
      bestShiftWorkCols = shiftWorkCols;
      bestProvinceCols = provinceCols;
      bestRegionCols = regionCols;
      bestRegionCodeCols = regionCodeCols;
      bestFirstNameCols = firstNameCols;
      bestLastNameCols = lastNameCols;
      bestPersonnelCodeCols = personnelCodeCols;
      bestPersonalGradeCols = personalGradeCols;
      bestEmploymentTypeCols = employmentTypeCols;
      bestGeneralRecruitmentTypeCols = generalRecruitmentTypeCols;
      bestPostTypeCols = postTypeCols;
      bestPostTypeNameCols = postTypeNameCols;
      bestOccupantDegreeCols = occupantDegreeCols;
      bestOccupantServiceStatusCols = occupantServiceStatusCols;
      bestActiveStatusFlagCols = activeStatusFlagCols;
      bestTerminatedStatusFlagCols = terminatedStatusFlagCols;
      bestOccupantFieldCols = occupantFieldCols;
      bestOccupantSubFieldCols = occupantSubFieldCols;
      bestBaseFieldCols = baseFieldCols;
      bestAltFieldCols = altFieldCols;
      bestBirthDateCols = birthDateCols;
      bestHireDateCols = hireDateCols;
      bestNormalRetirementDateCols = normalRetirementDateCols;
      bestDeferredRetirementDateCols = deferredRetirementDateCols;
    }
  }

  return {
    headerRowIdx: bestRowIdx,
    positionNumberCols: bestPosCols,
    titleCols: bestTitleCols,
    gradeCols: bestGradeCols,
    jobFamilyCodeCols: bestFamilyCols,
    jobSubFamilyCodeCols: bestSubFamilyCols,
    jobLevelCodeCols: bestLevelCols,
    jobFullCodeCols: bestJobFullCodeCols,
    managementCols: bestManagementCols,
    managementCodeCols: bestManagementCodeCols,
    companyCols: bestCompanyCols,
    organizationCols: bestOrganizationCols,
    organizationCodeCols: bestOrganizationCodeCols,
    subOrganizationCols: bestSubOrganizationCols,
    subOrganizationCodeCols: bestSubOrganizationCodeCols,
    layer5Cols: bestLayer5Cols,
    genderCols: bestGenderCols,
    combinedDegreeCols: bestCombinedDegreeCols,
    baseDegreeCols: bestBaseDegreeCols,
    altDegreeCols: bestAltDegreeCols,
    rotationalCols: bestRotationalCols,
    shiftWorkCols: bestShiftWorkCols,
    provinceCols: bestProvinceCols,
    regionCols: bestRegionCols,
    regionCodeCols: bestRegionCodeCols,
    firstNameCols: bestFirstNameCols,
    lastNameCols: bestLastNameCols,
    personnelCodeCols: bestPersonnelCodeCols,
    personalGradeCols: bestPersonalGradeCols,
    employmentTypeCols: bestEmploymentTypeCols,
    generalRecruitmentTypeCols: bestGeneralRecruitmentTypeCols,
    postTypeCols: bestPostTypeCols,
    postTypeNameCols: bestPostTypeNameCols,
    occupantDegreeCols: bestOccupantDegreeCols,
    occupantServiceStatusCols: bestOccupantServiceStatusCols,
    activeStatusFlagCols: bestActiveStatusFlagCols,
    terminatedStatusFlagCols: bestTerminatedStatusFlagCols,
    occupantFieldCols: bestOccupantFieldCols,
    occupantSubFieldCols: bestOccupantSubFieldCols,
    baseFieldCols: bestBaseFieldCols,
    altFieldCols: bestAltFieldCols,
    birthDateCols: bestBirthDateCols,
    hireDateCols: bestHireDateCols,
    normalRetirementDateCols: bestNormalRetirementDateCols,
    deferredRetirementDateCols: bestDeferredRetirementDateCols,
    score: bestScore,
    startRow: range.s.r,
    endRow: range.e.r
  };
}

function fastToEnglishDigits(str: string): string {
  if (!str) return '';
  return NON_ASCII_DIGIT_RE.test(str) ? toEnglishDigits(str) : str;
}

function normalizeJobCodeTwoDigits(raw: string): string {
  if (!raw) return '';
  const eng = fastToEnglishDigits(raw).trim();
  if (!eng) return '';
  const digits = eng.replace(/\D/g, '');
  if (!digits) return eng;
  return digits.length === 1 ? digits.padStart(2, '0') : digits;
}

function normalizeJobLevelCode(raw: string): string {
  if (!raw) return '';
  const eng = fastToEnglishDigits(raw).trim();
  if (!eng) return '';
  const digits = eng.replace(/\D/g, '');
  if (!digits) return eng;
  return digits.replace(/^0+(?=\d)/, '');
}

export function parseExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: {
    scopedCompany?: CompanyCode;
    onProgress?: (progress: ExcelParseProgress) => void;
  }
): ParsedExcelImportResult {
  options?.onProgress?.({ phase: 'reading', percent: 15 });

  const lowerName = fileName.toLowerCase();
  const isDelimitedText =
    lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt');

  const readOpts: XLSX.ParsingOptions = {
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    cellNF: false,
    cellDates: false,
    bookProps: false,
    raw: true
  };

  const workbook = isDelimitedText
    ? XLSX.read(new TextDecoder('utf-8').decode(buffer), { ...readOpts, type: 'string' })
    : XLSX.read(buffer, { ...readOpts, type: 'array' });

  const detectedSheets = workbook.SheetNames || [];
  if (detectedSheets.length === 0) {
    throw new Error('فایل اکسل فاقد کاربرگ (Sheet) معتبر است.');
  }

  options?.onProgress?.({ phase: 'scanning', percent: 45 });

  // Identify target sheet by scanning ONLY header rows (top 15 rows), never full sheets
  const preferredSheetName = detectedSheets.find(name => {
    const n = normalizeForSearch(name, true);
    return n.includes('سمت') || n.includes('شاغل') || n.includes('position');
  });

  let selectedSheetName = preferredSheetName || detectedSheets[0];
  let selectedMeta = inspectSheetHeaders(workbook.Sheets[selectedSheetName]);

  if (
    selectedMeta.positionNumberCols.length === 0 ||
    selectedMeta.titleCols.length === 0 ||
    selectedMeta.gradeCols.length === 0 ||
    selectedMeta.jobFamilyCodeCols.length === 0 ||
    selectedMeta.jobSubFamilyCodeCols.length === 0 ||
    selectedMeta.jobLevelCodeCols.length === 0 ||
    selectedMeta.jobFullCodeCols.length === 0 ||
    selectedMeta.managementCols.length === 0 ||
    selectedMeta.managementCodeCols.length === 0 ||
    selectedMeta.companyCols.length === 0 ||
    selectedMeta.organizationCols.length === 0 ||
    selectedMeta.organizationCodeCols.length === 0 ||
    selectedMeta.subOrganizationCols.length === 0 ||
    selectedMeta.subOrganizationCodeCols.length === 0 ||
    selectedMeta.layer5Cols.length === 0 ||
    selectedMeta.genderCols.length === 0 ||
    (selectedMeta.combinedDegreeCols.length === 0 && selectedMeta.baseDegreeCols.length === 0) ||
    selectedMeta.rotationalCols.length === 0 ||
    selectedMeta.shiftWorkCols.length === 0 ||
    selectedMeta.provinceCols.length === 0 ||
    selectedMeta.regionCols.length === 0 ||
    selectedMeta.firstNameCols.length === 0 ||
    selectedMeta.lastNameCols.length === 0 ||
    selectedMeta.personnelCodeCols.length === 0 ||
    selectedMeta.personalGradeCols.length === 0 ||
    selectedMeta.employmentTypeCols.length === 0 ||
    selectedMeta.generalRecruitmentTypeCols.length === 0 ||
    selectedMeta.postTypeCols.length === 0 ||
    selectedMeta.postTypeNameCols.length === 0 ||
    selectedMeta.occupantDegreeCols.length === 0 ||
    selectedMeta.occupantFieldCols.length === 0 ||
    selectedMeta.birthDateCols.length === 0 ||
    selectedMeta.hireDateCols.length === 0
  ) {
    for (const name of detectedSheets) {
      if (name === selectedSheetName) continue;
      const meta = inspectSheetHeaders(workbook.Sheets[name]);
      if (meta.score > selectedMeta.score) {
        selectedSheetName = name;
        selectedMeta = meta;
      }
      if (
        selectedMeta.positionNumberCols.length > 0 &&
        selectedMeta.titleCols.length > 0 &&
        selectedMeta.gradeCols.length > 0 &&
        selectedMeta.jobFamilyCodeCols.length > 0 &&
        selectedMeta.jobSubFamilyCodeCols.length > 0 &&
        selectedMeta.jobLevelCodeCols.length > 0 &&
        selectedMeta.jobFullCodeCols.length > 0 &&
        selectedMeta.managementCols.length > 0 &&
        selectedMeta.managementCodeCols.length > 0 &&
        selectedMeta.companyCols.length > 0 &&
        selectedMeta.organizationCols.length > 0 &&
        selectedMeta.organizationCodeCols.length > 0 &&
        selectedMeta.subOrganizationCols.length > 0 &&
        selectedMeta.subOrganizationCodeCols.length > 0 &&
        selectedMeta.layer5Cols.length > 0 &&
        selectedMeta.genderCols.length > 0 &&
        (selectedMeta.combinedDegreeCols.length > 0 || selectedMeta.baseDegreeCols.length > 0) &&
        selectedMeta.rotationalCols.length > 0 &&
        selectedMeta.shiftWorkCols.length > 0 &&
        selectedMeta.provinceCols.length > 0 &&
        selectedMeta.regionCols.length > 0 &&
        selectedMeta.firstNameCols.length > 0 &&
        selectedMeta.lastNameCols.length > 0 &&
        selectedMeta.personnelCodeCols.length > 0 &&
        selectedMeta.personalGradeCols.length > 0 &&
        selectedMeta.employmentTypeCols.length > 0 &&
        selectedMeta.generalRecruitmentTypeCols.length > 0 &&
        selectedMeta.postTypeCols.length > 0 &&
        selectedMeta.postTypeNameCols.length > 0 &&
        selectedMeta.occupantDegreeCols.length > 0 &&
        selectedMeta.occupantFieldCols.length > 0 &&
        selectedMeta.birthDateCols.length > 0 &&
        selectedMeta.hireDateCols.length > 0
      ) {
        break;
      }
    }
  }

  if (selectedMeta.positionNumberCols.length === 0 && selectedMeta.titleCols.length === 0) {
    throw new Error(
      'ستون‌های «شماره سمت» و «عنوان سمت» در فایل اکسل یافت نشدند. لطفاً وجود سرستون‌های «شماره سمت» و «عنوان سمت» را بررسی کنید.'
    );
  }

  const posSheet = workbook.Sheets[selectedSheetName];
  const posColLetters = selectedMeta.positionNumberCols.map(c => XLSX.utils.encode_col(c));
  const titleColLetters = selectedMeta.titleCols.map(c => XLSX.utils.encode_col(c));
  const gradeColLetters = selectedMeta.gradeCols.map(c => XLSX.utils.encode_col(c));
  const jobFamilyColLetters = selectedMeta.jobFamilyCodeCols.map(c => XLSX.utils.encode_col(c));
  const jobSubFamilyColLetters = selectedMeta.jobSubFamilyCodeCols.map(c => XLSX.utils.encode_col(c));
  const jobLevelColLetters = selectedMeta.jobLevelCodeCols.map(c => XLSX.utils.encode_col(c));
  const jobFullCodeColLetters = selectedMeta.jobFullCodeCols.map(c => XLSX.utils.encode_col(c));
  const managementColLetters = selectedMeta.managementCols.map(c => XLSX.utils.encode_col(c));
  const managementCodeColLetters = selectedMeta.managementCodeCols.map(c => XLSX.utils.encode_col(c));
  const companyColLetters = selectedMeta.companyCols.map(c => XLSX.utils.encode_col(c));
  const organizationColLetters = selectedMeta.organizationCols.map(c => XLSX.utils.encode_col(c));
  const organizationCodeColLetters = selectedMeta.organizationCodeCols.map(c => XLSX.utils.encode_col(c));
  const subOrganizationColLetters = selectedMeta.subOrganizationCols.map(c => XLSX.utils.encode_col(c));
  const subOrganizationCodeColLetters = selectedMeta.subOrganizationCodeCols.map(c => XLSX.utils.encode_col(c));
  const layer5ColLetters = selectedMeta.layer5Cols.map(c => XLSX.utils.encode_col(c));
  const genderColLetters = selectedMeta.genderCols.map(c => XLSX.utils.encode_col(c));
  const combinedDegreeColLetters = selectedMeta.combinedDegreeCols.map(c => XLSX.utils.encode_col(c));
  const baseDegreeColLetters = selectedMeta.baseDegreeCols.map(c => XLSX.utils.encode_col(c));
  const altDegreeColLetters = selectedMeta.altDegreeCols.map(c => XLSX.utils.encode_col(c));
  const rotationalColLetters = selectedMeta.rotationalCols.map(c => XLSX.utils.encode_col(c));
  const shiftWorkColLetters = selectedMeta.shiftWorkCols.map(c => XLSX.utils.encode_col(c));
  const provinceColLetters = selectedMeta.provinceCols.map(c => XLSX.utils.encode_col(c));
  const regionColLetters = selectedMeta.regionCols.map(c => XLSX.utils.encode_col(c));
  const regionCodeColLetters = selectedMeta.regionCodeCols.map(c => XLSX.utils.encode_col(c));
  const firstNameColLetters = selectedMeta.firstNameCols.map(c => XLSX.utils.encode_col(c));
  const lastNameColLetters = selectedMeta.lastNameCols.map(c => XLSX.utils.encode_col(c));
  const personnelCodeColLetters = selectedMeta.personnelCodeCols.map(c => XLSX.utils.encode_col(c));
  const personalGradeColLetters = selectedMeta.personalGradeCols.map(c => XLSX.utils.encode_col(c));
  const employmentTypeColLetters = selectedMeta.employmentTypeCols.map(c => XLSX.utils.encode_col(c));
  const generalRecruitmentTypeColLetters = selectedMeta.generalRecruitmentTypeCols.map(c => XLSX.utils.encode_col(c));
  const postTypeColLetters = selectedMeta.postTypeCols.map(c => XLSX.utils.encode_col(c));
  const postTypeNameColLetters = selectedMeta.postTypeNameCols.map(c => XLSX.utils.encode_col(c));
  const occupantDegreeColLetters = selectedMeta.occupantDegreeCols.map(c => XLSX.utils.encode_col(c));
  const occupantServiceStatusColLetters = selectedMeta.occupantServiceStatusCols.map(c => XLSX.utils.encode_col(c));
  const activeStatusFlagColLetters = selectedMeta.activeStatusFlagCols.map(c => XLSX.utils.encode_col(c));
  const terminatedStatusFlagColLetters = selectedMeta.terminatedStatusFlagCols.map(c => XLSX.utils.encode_col(c));
  const occupantFieldColLetters = selectedMeta.occupantFieldCols.map(c => XLSX.utils.encode_col(c));
  const occupantSubFieldColLetters = selectedMeta.occupantSubFieldCols.map(c => XLSX.utils.encode_col(c));
  const baseFieldColLetters = selectedMeta.baseFieldCols.map(c => XLSX.utils.encode_col(c));
  const altFieldColLetters = selectedMeta.altFieldCols.map(c => XLSX.utils.encode_col(c));
  const birthDateColLetters = selectedMeta.birthDateCols.map(c => XLSX.utils.encode_col(c));
  const hireDateColLetters = selectedMeta.hireDateCols.map(c => XLSX.utils.encode_col(c));
  const normalRetirementDateColLetters = selectedMeta.normalRetirementDateCols.map(c => XLSX.utils.encode_col(c));
  const deferredRetirementDateColLetters = selectedMeta.deferredRetirementDateCols.map(c => XLSX.utils.encode_col(c));

  const firstDataRow = selectedMeta.headerRowIdx + 1;
  const lastRow = selectedMeta.endRow;
  const totalRows = Math.max(0, lastRow - firstDataRow + 1);
  const postTypeNameFreqByCode = new Map<string, Map<string, number>>();

  const defaultCompany: CompanyCode = options?.scopedCompany || 'HQ';
  const defaultCompanyName = options?.scopedCompany
    ? COMPANIES[options.scopedCompany].name
    : MISSING_DATA_LABEL;
  const batchStamp = Date.now();

  const positions: Position[] = [];
  const progressInterval = Math.max(1000, Math.floor(totalRows / 10));

  options?.onProgress?.({
    phase: 'extracting',
    percent: 55,
    processedRows: 0,
    totalRows
  });

  for (let r = firstDataRow; r <= lastRow; r += 1) {
    const excelRowNumStr = String(r + 1);

    let rawPosNum = '';
    for (let i = 0; i < posColLetters.length; i += 1) {
      const cell = posSheet[posColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawPosNum = val;
          break;
        }
      }
    }

    let title = '';
    for (let i = 0; i < titleColLetters.length; i += 1) {
      const cell = posSheet[titleColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          title = val;
          break;
        }
      }
    }

    let rawGrade = '';
    for (let i = 0; i < gradeColLetters.length; i += 1) {
      const cell = posSheet[gradeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawGrade = val;
          break;
        }
      }
    }

    let rawFamilyCode = '';
    for (let i = 0; i < jobFamilyColLetters.length; i += 1) {
      const cell = posSheet[jobFamilyColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawFamilyCode = val;
          break;
        }
      }
    }

    let rawSubFamilyCode = '';
    for (let i = 0; i < jobSubFamilyColLetters.length; i += 1) {
      const cell = posSheet[jobSubFamilyColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawSubFamilyCode = val;
          break;
        }
      }
    }

    let rawLevelCode = '';
    for (let i = 0; i < jobLevelColLetters.length; i += 1) {
      const cell = posSheet[jobLevelColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawLevelCode = val;
          break;
        }
      }
    }

    let rawJobFullCode = '';
    for (let i = 0; i < jobFullCodeColLetters.length; i += 1) {
      const cell = posSheet[jobFullCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawJobFullCode = val;
          break;
        }
      }
    }

    let rawManagement = '';
    for (let i = 0; i < managementColLetters.length; i += 1) {
      const cell = posSheet[managementColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawManagement = val;
          break;
        }
      }
    }

    let rawManagementCode = '';
    for (let i = 0; i < managementCodeColLetters.length; i += 1) {
      const cell = posSheet[managementCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawManagementCode = val;
          break;
        }
      }
    }

    let rawCompany = '';
    for (let i = 0; i < companyColLetters.length; i += 1) {
      const cell = posSheet[companyColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawCompany = val;
          break;
        }
      }
    }

    let rawOrganization = '';
    for (let i = 0; i < organizationColLetters.length; i += 1) {
      const cell = posSheet[organizationColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawOrganization = val;
          break;
        }
      }
    }

    let rawOrganizationCode = '';
    for (let i = 0; i < organizationCodeColLetters.length; i += 1) {
      const cell = posSheet[organizationCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawOrganizationCode = val;
          break;
        }
      }
    }

    let rawSubOrganization = '';
    for (let i = 0; i < subOrganizationColLetters.length; i += 1) {
      const cell = posSheet[subOrganizationColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawSubOrganization = val;
          break;
        }
      }
    }

    let rawSubOrganizationCode = '';
    for (let i = 0; i < subOrganizationCodeColLetters.length; i += 1) {
      const cell = posSheet[subOrganizationCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawSubOrganizationCode = val;
          break;
        }
      }
    }

    let rawLayer5 = '';
    for (let i = 0; i < layer5ColLetters.length; i += 1) {
      const cell = posSheet[layer5ColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawLayer5 = val;
          break;
        }
      }
    }

    let rawGender = '';
    for (let i = 0; i < genderColLetters.length; i += 1) {
      const cell = posSheet[genderColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawGender = val;
          break;
        }
      }
    }

    let rawCombinedDegree = '';
    for (let i = 0; i < combinedDegreeColLetters.length; i += 1) {
      const cell = posSheet[combinedDegreeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawCombinedDegree = val;
          break;
        }
      }
    }

    let rawBaseDegree = '';
    for (let i = 0; i < baseDegreeColLetters.length; i += 1) {
      const cell = posSheet[baseDegreeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawBaseDegree = val;
          break;
        }
      }
    }

    let rawAltDegree = '';
    for (let i = 0; i < altDegreeColLetters.length; i += 1) {
      const cell = posSheet[altDegreeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawAltDegree = val;
          break;
        }
      }
    }

    let rawRotational = '';
    for (let i = 0; i < rotationalColLetters.length; i += 1) {
      const cell = posSheet[rotationalColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRotationalValue(cell);
        if (val) {
          rawRotational = val;
          break;
        }
      }
    }

    let rawShiftWork = '';
    for (let i = 0; i < shiftWorkColLetters.length; i += 1) {
      const cell = posSheet[shiftWorkColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellShiftWorkValue(cell);
        if (val) {
          rawShiftWork = val;
          break;
        }
      }
    }

    let rawProvince = '';
    for (let i = 0; i < provinceColLetters.length; i += 1) {
      const cell = posSheet[provinceColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawProvince = val;
          break;
        }
      }
    }

    let rawRegion = '';
    for (let i = 0; i < regionColLetters.length; i += 1) {
      const cell = posSheet[regionColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawRegion = val;
          break;
        }
      }
    }

    let rawRegionCode = '';
    for (let i = 0; i < regionCodeColLetters.length; i += 1) {
      const cell = posSheet[regionCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawRegionCode = val;
          break;
        }
      }
    }

    let rawFirstName = '';
    for (let i = 0; i < firstNameColLetters.length; i += 1) {
      const cell = posSheet[firstNameColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawFirstName = val;
          break;
        }
      }
    }

    let rawLastName = '';
    for (let i = 0; i < lastNameColLetters.length; i += 1) {
      const cell = posSheet[lastNameColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawLastName = val;
          break;
        }
      }
    }

    let rawPersonnelCode = '';
    for (let i = 0; i < personnelCodeColLetters.length; i += 1) {
      const cell = posSheet[personnelCodeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawPersonnelCode = val;
          break;
        }
      }
    }

    let rawPersonalGrade = '';
    for (let i = 0; i < personalGradeColLetters.length; i += 1) {
      const cell = posSheet[personalGradeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawPersonalGrade = val;
          break;
        }
      }
    }

    let rawEmploymentType = '';
    for (let i = 0; i < employmentTypeColLetters.length; i += 1) {
      const cell = posSheet[employmentTypeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawEmploymentType = val;
          break;
        }
      }
    }

    let rawGeneralRecruitmentType = '';
    for (let i = 0; i < generalRecruitmentTypeColLetters.length; i += 1) {
      const cell = posSheet[generalRecruitmentTypeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawGeneralRecruitmentType = val;
          break;
        }
      }
    }

    let rawPostType = '';
    for (let i = 0; i < postTypeColLetters.length; i += 1) {
      const cell = posSheet[postTypeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellCodeValue(cell);
        if (val) {
          rawPostType = val;
          break;
        }
      }
    }

    let rawPostTypeName = '';
    for (let i = 0; i < postTypeNameColLetters.length; i += 1) {
      const cell = posSheet[postTypeNameColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawPostTypeName = val;
          break;
        }
      }
    }

    let rawOccupantDegree = '';
    for (let i = 0; i < occupantDegreeColLetters.length; i += 1) {
      const cell = posSheet[occupantDegreeColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawOccupantDegree = val;
          break;
        }
      }
    }

    let rawOccupantServiceStatus = '';
    for (let i = 0; i < occupantServiceStatusColLetters.length; i += 1) {
      const cell = posSheet[occupantServiceStatusColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawOccupantServiceStatus = val;
          break;
        }
      }
    }

    let hasTerminatedStatusFlag = false;
    for (let i = 0; i < terminatedStatusFlagColLetters.length; i += 1) {
      const cell = posSheet[terminatedStatusFlagColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val && isTerminatedFlagValue(val)) {
          hasTerminatedStatusFlag = true;
          break;
        }
      }
    }

    let hasActiveStatusFlag = false;
    if (!hasTerminatedStatusFlag) {
      for (let i = 0; i < activeStatusFlagColLetters.length; i += 1) {
        const cell = posSheet[activeStatusFlagColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
        if (cell) {
          const val = readCellRawValue(cell);
          if (val && isActiveFlagValue(val)) {
            hasActiveStatusFlag = true;
            break;
          }
        }
      }
    }

    let rawOccupantField = '';
    for (let i = 0; i < occupantFieldColLetters.length; i += 1) {
      const cell = posSheet[occupantFieldColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawOccupantField = val;
          break;
        }
      }
    }

    let rawOccupantSubField = '';
    for (let i = 0; i < occupantSubFieldColLetters.length; i += 1) {
      const cell = posSheet[occupantSubFieldColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellRawValue(cell);
        if (val) {
          rawOccupantSubField = val;
          break;
        }
      }
    }

    let rawBirthDate = '';
    for (let i = 0; i < birthDateColLetters.length; i += 1) {
      const cell = posSheet[birthDateColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellDateValue(cell);
        if (val) {
          rawBirthDate = val;
          break;
        }
      }
    }

    let rawHireDate = '';
    for (let i = 0; i < hireDateColLetters.length; i += 1) {
      const cell = posSheet[hireDateColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellDateValue(cell);
        if (val) {
          rawHireDate = val;
          break;
        }
      }
    }

    let rawNormalRetirementDate = '';
    for (let i = 0; i < normalRetirementDateColLetters.length; i += 1) {
      const cell = posSheet[normalRetirementDateColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellDateValue(cell);
        if (val) {
          rawNormalRetirementDate = val;
          break;
        }
      }
    }

    let rawDeferredRetirementDate = '';
    for (let i = 0; i < deferredRetirementDateColLetters.length; i += 1) {
      const cell = posSheet[deferredRetirementDateColLetters[i] + excelRowNumStr] as XLSX.CellObject | undefined;
      if (cell) {
        const val = readCellDateValue(cell);
        if (val) {
          rawDeferredRetirementDate = val;
          break;
        }
      }
    }

    if (rawPosNum || title) {
      const positionNumber = fastToEnglishDigits(rawPosNum);
      const grade = rawGrade && !isPlaceholderGradeValue(rawGrade)
        ? normalizePositionGrade(rawGrade)
        : '';
      const jobFamilyCode = rawFamilyCode ? normalizeJobCodeTwoDigits(rawFamilyCode) : '';
      const jobSubFamilyCode = rawSubFamilyCode ? normalizeJobCodeTwoDigits(rawSubFamilyCode) : '';
      const jobLevelCode = rawLevelCode ? normalizeJobLevelCode(rawLevelCode) : '';
      const isUsingNameColAsPrimary = postTypeNameColLetters.length === 0;
      const parsedPostType = rawPostType
        ? parsePostTypeValue(rawPostType, { allowSpaceDelimiter: !isUsingNameColAsPrimary })
        : { code: '', name: '' };
      const cleanedRawPostTypeName = rawPostTypeName ? cleanPostTypeRawText(rawPostTypeName) : '';
      const validRawPostTypeName = isPlaceholderPostTypeValue(cleanedRawPostTypeName) ? '' : cleanedRawPostTypeName;
      let postType = parsedPostType.code;
      let postTypeName = parsedPostType.name;
      if (validRawPostTypeName) {
        const parsedName = parsePostTypeValue(validRawPostTypeName, { allowSpaceDelimiter: false });
        if (!postType) {
          if (parsedPostType.isZero) {
            postType = '00';
            postTypeName = parsedName.name || validRawPostTypeName;
          } else {
            postType = parsedName.code;
            postTypeName = parsedName.name || validRawPostTypeName;
          }
        } else if (parsedName.code === postType && parsedName.name) {
          postTypeName = parsedName.name;
        } else {
          postTypeName = validRawPostTypeName;
        }
      }
      if (postType && postTypeName) {
        let freqMap = postTypeNameFreqByCode.get(postType);
        if (!freqMap) {
          freqMap = new Map<string, number>();
          postTypeNameFreqByCode.set(postType, freqMap);
        }
        freqMap.set(postTypeName, (freqMap.get(postTypeName) || 0) + 1);
      }
      const jobFamilyName = jobFamilyCode ? (JOB_FAMILY_NAME_BY_CODE.get(jobFamilyCode) || '') : '';
      const jobSubFamilyName =
        jobFamilyCode && jobSubFamilyCode
          ? (JOB_SUB_FAMILY_NAME_BY_KEY.get(`${jobFamilyCode}::${jobSubFamilyCode}`) || '')
          : '';
      const rawJobFullCodeClean = rawJobFullCode ? fastToEnglishDigits(rawJobFullCode).trim() : '';
      const jobFullCode =
        rawJobFullCodeClean ||
        computeJobFullCode(jobFamilyCode, jobSubFamilyCode, jobLevelCode);

      const resolvedCompany =
        companyColLetters.length > 0 && rawCompany ? resolveCompanyCode(rawCompany) : null;

      const isHqScoped = options?.scopedCompany === 'HQ';
      const isAllowedScopedCompany =
        !options?.scopedCompany ||
        !resolvedCompany ||
        (isHqScoped
          ? resolvedCompany === 'HQ' || resolvedCompany === 'INDEP'
          : resolvedCompany === options.scopedCompany);

      if (!isAllowedScopedCompany) {
        continue;
      }

      const company: CompanyCode = isHqScoped
        ? (resolvedCompany === 'INDEP' ? 'INDEP' : 'HQ')
        : options?.scopedCompany || resolvedCompany || defaultCompany;
      const companyName = isHqScoped
        ? COMPANIES[company].name
        : options?.scopedCompany
          ? COMPANIES[options.scopedCompany].name
          : resolvedCompany
            ? COMPANIES[resolvedCompany].name
            : defaultCompanyName;
      let management = rawManagement;
      let managementCode = '';
      if (rawManagementCode) {
        if (rawManagement) {
          managementCode = fastToEnglishDigits(rawManagementCode).trim();
        } else if (looksLikeHierarchyCode(rawManagementCode)) {
          managementCode = fastToEnglishDigits(rawManagementCode).trim();
        } else {
          // Backwards compatibility with files where «کد مدیریت/شرکت فرعی» stores the text name itself
          management = rawManagementCode;
        }
      }
      let organization = rawOrganization;
      let organizationCode = '';
      if (rawOrganizationCode) {
        if (rawOrganization) {
          organizationCode = fastToEnglishDigits(rawOrganizationCode).trim();
        } else if (looksLikeHierarchyCode(rawOrganizationCode)) {
          organizationCode = fastToEnglishDigits(rawOrganizationCode).trim();
        } else {
          // Backwards compatibility with files where «کد سازمان» stores the text name itself
          organization = rawOrganizationCode;
        }
      }
      let subOrganization = rawSubOrganization;
      let subOrganizationCode = '';
      if (rawSubOrganizationCode) {
        if (rawSubOrganization) {
          subOrganizationCode = fastToEnglishDigits(rawSubOrganizationCode).trim();
        } else if (looksLikeHierarchyCode(rawSubOrganizationCode)) {
          subOrganizationCode = fastToEnglishDigits(rawSubOrganizationCode).trim();
        } else {
          // Backwards compatibility with files where «کد سازمان فرعی» stores the text name itself
          subOrganization = rawSubOrganizationCode;
        }
      }
      const layer5 = rawLayer5;
      const department = [management, organization, subOrganization, layer5]
        .filter(Boolean)
        .join(' › ');

      const occupantGender = rawGender ? resolveOccupantGender(rawGender) : undefined;
      const normalizedPersonnelCode = rawPersonnelCode
        ? fastToEnglishDigits(rawPersonnelCode).trim()
        : '';
      const normalizedPersonalGrade =
        rawPersonalGrade && !isPlaceholderGradeValue(rawPersonalGrade)
          ? normalizePositionGrade(rawPersonalGrade)
          : '';
      const hasValidPersonalGrade = Boolean(
        normalizedPersonalGrade && VALID_GRADE_CODES.has(normalizedPersonalGrade)
      );
      const hasOccupantIdentity = Boolean(
        rawFirstName || rawLastName || normalizedPersonnelCode
      );
      const occupancyStatus =
        genderColLetters.length > 0
          ? (occupantGender || hasOccupantIdentity ? 'دارای شاغل' : 'بلاتصدی')
          : (hasOccupantIdentity || hasValidPersonalGrade ? 'دارای شاغل' : '');
      const isOccupied = occupancyStatus === 'دارای شاغل';
      const occupantFirstName = isOccupied ? rawFirstName : '';
      const occupantLastName = isOccupied ? rawLastName : '';
      const occupantName = isOccupied
        ? [occupantFirstName, occupantLastName].filter(Boolean).join(' ')
        : '';
      const occupantPersonnelCode = isOccupied ? normalizedPersonnelCode : '';
      const occupantPersonalGrade =
        isOccupied || hasValidPersonalGrade ? normalizedPersonalGrade : '';
      const employmentType = isOccupied && rawEmploymentType
        ? normalizeEmploymentType(rawEmploymentType)
        : '';
      const generalRecruitmentType = isOccupied && rawGeneralRecruitmentType
        ? normalizeGeneralRecruitmentType(rawGeneralRecruitmentType)
        : '';
      const veteranConversionLicense = isOccupied
        ? resolveVeteranConversionLicense(generalRecruitmentType || rawGeneralRecruitmentType)
        : undefined;
      const eliteInfo = isOccupied
        ? resolveEliteInfoFromRecruitmentType(generalRecruitmentType || rawGeneralRecruitmentType)
        : { isElite: false as const };
      const parsedOccDegree = isOccupied && rawOccupantDegree
        ? parseSingleBaseDegreeValue(rawOccupantDegree)
        : '';
      const occupantDegreeLevel =
        parsedOccDegree && parsedOccDegree !== DEGREE_NO_INFO_LABEL ? parsedOccDegree : '';
      const occupantServiceStatus = hasTerminatedStatusFlag
        ? 'خاتمه خدمت'
        : hasActiveStatusFlag
          ? 'شاغل'
          : rawOccupantServiceStatus
            ? normalizeOccupantServiceStatus(rawOccupantServiceStatus)
            : '';
      let occupantFieldOfStudy = '';
      if (isOccupied) {
        const f = rawOccupantField.trim();
        const sf = rawOccupantSubField.trim();
        if (f && sf) {
          const nf = normalizeForSearch(f, true);
          const nsf = normalizeForSearch(sf, true);
          occupantFieldOfStudy = nf && nsf && nf.includes(nsf) ? f : `${f} - ${sf}`;
        } else {
          occupantFieldOfStudy = f || sf;
        }
      }
      const occupantFieldOfStudyCode = occupantFieldOfStudy
        ? getFieldCode(occupantFieldOfStudy)
        : '';
      const rawNormalizedBirthDate = rawBirthDate
        ? normalizeExcelJalaliDate(rawBirthDate)
        : '';
      const fallbackBirthYear =
        !rawNormalizedBirthDate && rawBirthDate
          ? (() => {
              const eng = fastToEnglishDigits(rawBirthDate).trim();
              return /^(13\d{2}|14[01]\d|19[3-9]\d|20[01]\d)$/.test(eng) ? eng : '';
            })()
          : '';
      const occupantBirthDate = isOccupied
        ? (rawNormalizedBirthDate || fallbackBirthYear)
        : '';
      const occupantHireDate = isOccupied && rawHireDate
        ? normalizeExcelJalaliDate(rawHireDate)
        : '';
      const normalRetirementDateFromFile = isOccupied && rawNormalRetirementDate
        ? normalizeExcelJalaliDate(rawNormalRetirementDate) || rawNormalRetirementDate
        : '';
      const { retirementDate: calculatedRetirementDate } = isOccupied && !normalRetirementDateFromFile
        ? calculateNormalRetirementDate(occupantBirthDate, occupantHireDate, occupantGender)
        : { retirementDate: '' };
      const occupantRetirementDate = normalRetirementDateFromFile || calculatedRetirementDate;
      const deferredRetirementDate = isOccupied && rawDeferredRetirementDate
        ? normalizeExcelJalaliDate(rawDeferredRetirementDate) || rawDeferredRetirementDate
        : '';

      const parsedCombinedDegree = rawCombinedDegree
        ? parseCombinedDegreeLevels(rawCombinedDegree)
        : { base: '', alt: '' };
      const parsedBaseDegree = rawBaseDegree
        ? parseSingleBaseDegreeValue(rawBaseDegree)
        : '';
      const parsedAltDegree = rawAltDegree
        ? parseAlternativeDegreeValue(rawAltDegree)
        : '';
      const degreeLevel = parsedBaseDegree || parsedCombinedDegree.base || '';
      const alternativeDegreeLevel = parsedAltDegree || parsedCombinedDegree.alt || '';
      const parsedRotational =
        rotationalColLetters.length > 0
          ? parseRotationalValue(rawRotational)
          : { isRotational: null as boolean | null, rotationalSchedule: undefined as string | undefined };
      const parsedShiftWork =
        shiftWorkColLetters.length > 0
          ? parseShiftWorkValue(rawShiftWork)
          : { isShiftWork: null as boolean | null, shiftPattern: undefined as string | undefined };
      const province = rawProvince ? normalizeIranProvince(rawProvince) : '';
      const resolvedRegion =
        rawRegion || rawRegionCode
          ? resolveRegionFromExcel(rawRegion, rawRegionCode)
          : { code: '', name: '' };

      const parsedBaseFields = extractRequiredFieldList(posSheet, baseFieldColLetters, excelRowNumStr);
      const parsedAltFields = extractRequiredFieldList(posSheet, altFieldColLetters, excelRowNumStr);
      const fieldOfStudy1 = parsedBaseFields[0] || '';
      const fieldOfStudy2 = parsedBaseFields[1] || '';
      const fieldOfStudy3 = parsedBaseFields[2] || '';
      const altFieldOfStudy1 = parsedAltFields[0] || '';
      const altFieldOfStudy2 = parsedAltFields[1] || '';
      const altFieldOfStudy3 = parsedAltFields[2] || '';

      const rowOffset = r - firstDataRow + 1;
      positions.push({
        id: `real-pos-${rowOffset}-${positionNumber || batchStamp}`,
        positionNumber,
        title,
        company,
        companyName,
        managementCode,
        management,
        organizationCode,
        organization,
        subOrganizationCode,
        subOrganization,
        layer5,
        department,
        province,
        regionCode: resolvedRegion.code,
        regionName: resolvedRegion.name,
        genderRequirement: '',
        location: '',
        occupancyStatus,
        ...(occupantGender ? { occupantGender } : {}),
        ...(occupantFirstName ? { occupantFirstName } : {}),
        ...(occupantLastName ? { occupantLastName } : {}),
        ...(occupantName ? { occupantName } : {}),
        ...(occupantPersonnelCode ? { occupantPersonnelCode } : {}),
        ...(occupantPersonalGrade ? { occupantPersonalGrade } : {}),
        ...(employmentType ? { employmentType } : {}),
        ...(generalRecruitmentType ? { generalRecruitmentType } : {}),
        ...(veteranConversionLicense ? { veteranConversionLicense } : {}),
        ...(eliteInfo.isElite ? { isElite: true } : {}),
        ...(eliteInfo.category ? { eliteCategory: eliteInfo.category } : {}),
        ...(occupantDegreeLevel ? { occupantDegreeLevel } : {}),
        ...(occupantServiceStatus ? { occupantServiceStatus } : {}),
        ...(occupantFieldOfStudy ? { occupantFieldOfStudy } : {}),
        ...(occupantFieldOfStudyCode ? { occupantFieldOfStudyCode } : {}),
        ...(occupantBirthDate ? { occupantBirthDate } : {}),
        ...(occupantHireDate ? { occupantHireDate } : {}),
        ...(occupantRetirementDate ? { occupantRetirementDate } : {}),
        ...(isPositionNearRetirement({ occupancyStatus, occupantRetirementDate }, 2)
          ? { isNearRetirement: true }
          : {}),
        ...(deferredRetirementDate
          ? { deferredRetirementDate, hasRetirementDeferral: true }
          : {}),
        recruitmentPlan: null,
        grade,
        isRotational: parsedRotational.isRotational,
        ...(parsedRotational.rotationalSchedule
          ? { rotationalSchedule: parsedRotational.rotationalSchedule }
          : {}),
        isShiftWork: parsedShiftWork.isShiftWork,
        ...(parsedShiftWork.shiftPattern
          ? { shiftPattern: parsedShiftWork.shiftPattern }
          : {}),
        supervisorTitle: '',
        degreeLevel,
        ...(alternativeDegreeLevel ? { alternativeDegreeLevel } : {}),
        fieldOfStudy1,
        fieldOfStudyCode1: fieldOfStudy1 ? getFieldCode(fieldOfStudy1) : '',
        ...(fieldOfStudy2 ? { fieldOfStudy2, fieldOfStudyCode2: getFieldCode(fieldOfStudy2) } : {}),
        ...(fieldOfStudy3 ? { fieldOfStudy3, fieldOfStudyCode3: getFieldCode(fieldOfStudy3) } : {}),
        ...(altFieldOfStudy1 ? { altFieldOfStudy1, altFieldOfStudyCode1: getFieldCode(altFieldOfStudy1) } : {}),
        ...(altFieldOfStudy2 ? { altFieldOfStudy2, altFieldOfStudyCode2: getFieldCode(altFieldOfStudy2) } : {}),
        ...(altFieldOfStudy3 ? { altFieldOfStudy3, altFieldOfStudyCode3: getFieldCode(altFieldOfStudy3) } : {}),
        jobGroupingReview: '',
        postType,
        ...(postTypeName ? { postTypeName } : {}),
        jobFamilyCode,
        jobFamilyName,
        jobSubFamilyCode,
        jobSubFamilyName,
        jobLevelCode,
        jobFullCode,
        isOrgStructureBlocked: false,
        requestStatus: 'بدون درخواست',
        history: []
      });
    }

    if (options?.onProgress && totalRows > 0 && (r - firstDataRow + 1) % progressInterval === 0) {
      const processedRows = r - firstDataRow + 1;
      const pct = 55 + Math.round((processedRows / totalRows) * 40);
      options.onProgress({
        phase: 'extracting',
        percent: Math.min(95, pct),
        processedRows,
        totalRows
      });
    }
  }

  if (postTypeNameFreqByCode.size > 0) {
    const dominantPostTypeNameByCode = new Map<string, string>();
    const codeFreqByNormName = new Map<string, Map<string, number>>();
    postTypeNameFreqByCode.forEach((freqMap, code) => {
      let bestName = '';
      let bestCount = -1;
      freqMap.forEach((cnt, nm) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestName = nm;
        }
        if (/^\d+$/.test(code)) {
          const normNm = normalizePostTypeNameKey(nm);
          if (normNm) {
            let cf = codeFreqByNormName.get(normNm);
            if (!cf) {
              cf = new Map<string, number>();
              codeFreqByNormName.set(normNm, cf);
            }
            cf.set(code, (cf.get(code) || 0) + cnt);
          }
        }
      });
      if (bestName) dominantPostTypeNameByCode.set(code, bestName);
    });
    const dominantCodeByNormName = new Map<string, string>();
    codeFreqByNormName.forEach((cf, normNm) => {
      let bestCode = '';
      let bestCount = -1;
      cf.forEach((cnt, code) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestCode = code;
        }
      });
      if (bestCode) dominantCodeByNormName.set(normNm, bestCode);
    });
    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];
      if (p.postType && !/^\d+$/.test(p.postType) && p.postTypeName) {
        const mappedCode = dominantCodeByNormName.get(normalizePostTypeNameKey(p.postTypeName));
        if (mappedCode) {
          p.postType = mappedCode;
        }
      }
      if (p.postType && !p.postTypeName) {
        const backfilled = dominantPostTypeNameByCode.get(p.postType);
        if (backfilled) p.postTypeName = backfilled;
      }
    }
  }

  options?.onProgress?.({
    phase: 'extracting',
    percent: 100,
    processedRows: totalRows,
    totalRows
  });

  const warnings: string[] = [];
  if (managementColLetters.length === 0 && managementCodeColLetters.length === 0) {
    warnings.push(
      'ستون «مدیریت/شرکت فرعی» در کاربرگ شناسایی‌شده یافت نشد. لطفاً عنوان سرستون سطح ۲ را در فایل اکسل بررسی کنید.'
    );
  } else if (managementCodeColLetters.length === 0) {
    warnings.push(
      'ستون «کد مدیریت/شرکت فرعی» در فایل اکسل یافت نشد؛ فقط عناوین سطح ۲ نمایش داده می‌شوند.'
    );
  }
  if (organizationColLetters.length === 0 && organizationCodeColLetters.length === 0) {
    warnings.push(
      'ستون «سازمان» در کاربرگ شناسایی‌شده یافت نشد. لطفاً عنوان سرستون سطح ۳ را در فایل اکسل بررسی کنید.'
    );
  } else if (organizationCodeColLetters.length === 0) {
    warnings.push(
      'ستون «کد سازمان» در فایل اکسل یافت نشد؛ فقط عناوین سطح ۳ نمایش داده می‌شوند.'
    );
  }
  if (subOrganizationColLetters.length === 0 && subOrganizationCodeColLetters.length === 0) {
    warnings.push(
      'ستون «سازمان فرعی» در کاربرگ شناسایی‌شده یافت نشد. لطفاً عنوان سرستون سطح ۴ را در فایل اکسل بررسی کنید.'
    );
  } else if (subOrganizationCodeColLetters.length === 0) {
    warnings.push(
      'ستون «کد سازمان فرعی» در فایل اکسل یافت نشد؛ فقط عناوین سطح ۴ نمایش داده می‌شوند.'
    );
  }
  if (layer5ColLetters.length === 0) {
    warnings.push(
      'ستون «اداره/ واحد» در کاربرگ شناسایی‌شده یافت نشد. لطفاً عنوان سرستون سطح ۵ را در فایل اکسل بررسی کنید.'
    );
  }
  if (genderColLetters.length === 0) {
    warnings.push(
      'ستون «جنسیت» در کاربرگ شناسایی‌شده یافت نشد؛ وضعیت تصدی سمت‌ها (دارای شاغل / بلاتصدی) قابل تشخیص نبود.'
    );
  }
  const hasAnyDegreeCol =
    combinedDegreeColLetters.length > 0 ||
    baseDegreeColLetters.length > 0 ||
    altDegreeColLetters.length > 0;
  if (!hasAnyDegreeCol) {
    warnings.push(
      'ستون «مقطع تحصیلی مبنا و جایگزین» در کاربرگ شناسایی‌شده یافت نشد؛ شرایط تحصیلی احراز سمت‌ها تکمیل نشد.'
    );
  }
  if (rotationalColLetters.length === 0) {
    warnings.push(
      'ستون «نوع اقماری» در کاربرگ شناسایی‌شده یافت نشد؛ شرایط اقماری سمت‌ها تکمیل نشد.'
    );
  }
  if (shiftWorkColLetters.length === 0) {
    warnings.push(
      'ستون «نوع نوبت کاری» در کاربرگ شناسایی‌شده یافت نشد؛ الگوی نوبتکاری سمت‌ها تکمیل نشد.'
    );
  }
  if (jobLevelColLetters.length === 0) {
    warnings.push(
      'ستون «سطح» (یا «کد سطح») در کاربرگ شناسایی‌شده یافت نشد؛ سطح شغلی سمت‌ها تکمیل نشد.'
    );
  }
  if (jobFullCodeColLetters.length === 0) {
    warnings.push(
      'ستون «کد گروه بندی» در کاربرگ شناسایی‌شده یافت نشد؛ کد گروهبندی از ترکیب کد خانواده، زیرخانواده و سطح محاسبه شد.'
    );
  }
  if (provinceColLetters.length === 0) {
    warnings.push(
      'ستون «استان» در کاربرگ شناسایی‌شده یافت نشد؛ استان محل خدمت سمت‌ها تکمیل نشد.'
    );
  }
  if (regionColLetters.length === 0 && regionCodeColLetters.length === 0) {
    warnings.push(
      'ستون «منطقه» در کاربرگ شناسایی‌شده یافت نشد؛ منطقه محل خدمت سمت‌ها تکمیل نشد.'
    );
  }
  if (firstNameColLetters.length === 0) {
    warnings.push(
      'ستون «نام» شاغل در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (lastNameColLetters.length === 0) {
    warnings.push(
      'ستون «نام خانوادگی» شاغل در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (personnelCodeColLetters.length === 0) {
    warnings.push(
      'ستون «شماره پرسنلی» شاغل در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (personalGradeColLetters.length === 0) {
    warnings.push(
      'ستون «پایه شخصی» شاغل در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (employmentTypeColLetters.length === 0) {
    warnings.push(
      'ستون «نوع استخدام» شاغل در کاربرگ شناسایی‌شده یافت نشد؛ رابطه استخدامی شاغلین تکمیل نشد.'
    );
  }
  if (generalRecruitmentTypeColLetters.length === 0) {
    warnings.push(
      'ستون «نوع جذب محرمانه» در کاربرگ شناسایی‌شده یافت نشد؛ نوع استخدام شاغلین تکمیل نشد.'
    );
  }
  if (postTypeColLetters.length === 0 && postTypeNameColLetters.length === 0) {
    warnings.push(
      'ستون‌های «کد نوع سمت» و «نوع سمت» در کاربرگ شناسایی‌شده یافت نشدند؛ تفکیک سمت‌ها بر اساس نوع سمت تکمیل نشد.'
    );
  } else if (postTypeNameColLetters.length === 0) {
    warnings.push(
      'ستون مجزای «نوع سمت» در کاربرگ شناسایی‌شده یافت نشد؛ فقط از ستون شناسایی‌شده برای نوع/کد سمت استفاده شد.'
    );
  }
  if (occupantDegreeColLetters.length === 0) {
    warnings.push(
      'ستون «سطح تحصیلات شاغل» در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (occupantFieldColLetters.length === 0 && occupantSubFieldColLetters.length === 0) {
    warnings.push(
      'ستون «رشته و گرایش شاغل» در کاربرگ شناسایی‌شده یافت نشد.'
    );
  }
  if (birthDateColLetters.length === 0) {
    warnings.push(
      'ستون «تاریخ تولد» شاغل در کاربرگ شناسایی‌شده یافت نشد؛ تاریخ بازنشستگی محاسبه نشد.'
    );
  }
  if (hireDateColLetters.length === 0) {
    warnings.push(
      'ستون «تاریخ استخدام» شاغل در کاربرگ شناسایی‌شده یافت نشد؛ برای آقایان تاریخ بازنشستگی محاسبه نشد.'
    );
  }

  let missingCompanyCount = 0;
  let missingManagementCodeCount = 0;
  let missingManagementCount = 0;
  let missingOrganizationCodeCount = 0;
  let missingOrganizationCount = 0;
  let missingSubOrganizationCodeCount = 0;
  let missingSubOrganizationCount = 0;
  let missingLayer5Count = 0;
  let missingBaseDegreeCount = 0;
  let missingRotationalCount = 0;
  let missingShiftWorkCount = 0;
  let missingJobLevelCount = 0;
  let missingJobFullCodeCount = 0;
  let missingProvinceCount = 0;
  let missingRegionCount = 0;
  let missingOccupantFirstNameCount = 0;
  let missingOccupantLastNameCount = 0;
  let missingOccupantPersonnelCodeCount = 0;
  let missingOccupantPersonalGradeCount = 0;
  let missingOccupantEmploymentTypeCount = 0;
  let missingOccupantGeneralRecruitmentTypeCount = 0;
  let missingOccupantDegreeCount = 0;
  let missingOccupantFieldCount = 0;
  let missingOccupantRetirementCount = 0;
  for (let i = 0; i < positions.length; i += 1) {
    const p = positions[i];
    if (!p.companyName || p.companyName === MISSING_DATA_LABEL) missingCompanyCount += 1;
    if (!p.managementCode) missingManagementCodeCount += 1;
    if (!p.management) missingManagementCount += 1;
    if (!p.organizationCode) missingOrganizationCodeCount += 1;
    if (!p.organization) missingOrganizationCount += 1;
    if (!p.subOrganizationCode) missingSubOrganizationCodeCount += 1;
    if (!p.subOrganization) missingSubOrganizationCount += 1;
    if (!p.layer5) missingLayer5Count += 1;
    if (!p.degreeLevel || p.degreeLevel === DEGREE_NO_INFO_LABEL) missingBaseDegreeCount += 1;
    if (p.isRotational === null) missingRotationalCount += 1;
    if (p.isShiftWork === null) missingShiftWorkCount += 1;
    if (!p.jobLevelCode) missingJobLevelCount += 1;
    if (!p.jobFullCode) missingJobFullCodeCount += 1;
    if (!p.province) missingProvinceCount += 1;
    if (!p.regionName && !p.regionCode) missingRegionCount += 1;
    if (p.occupancyStatus === 'دارای شاغل') {
      if (!p.occupantFirstName) missingOccupantFirstNameCount += 1;
      if (!p.occupantLastName) missingOccupantLastNameCount += 1;
      if (!p.occupantPersonnelCode) missingOccupantPersonnelCodeCount += 1;
      if (!p.occupantPersonalGrade) missingOccupantPersonalGradeCount += 1;
      if (!p.employmentType) missingOccupantEmploymentTypeCount += 1;
      if (!p.generalRecruitmentType) missingOccupantGeneralRecruitmentTypeCount += 1;
      if (!p.occupantDegreeLevel) missingOccupantDegreeCount += 1;
      if (!p.occupantFieldOfStudy) missingOccupantFieldCount += 1;
      if (!p.occupantRetirementDate) missingOccupantRetirementCount += 1;
    }
  }

  const missingFieldsSummary: { fieldLabel: string; missingCount: number }[] = [];
  if (missingCompanyCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح ۱: نام شرکت / ستاد', missingCount: missingCompanyCount });
  }
  if (managementCodeColLetters.length > 0 && missingManagementCodeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'کد مدیریت/شرکت فرعی', missingCount: missingManagementCodeCount });
  }
  if (missingManagementCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح ۲: مدیریت/شرکت فرعی', missingCount: missingManagementCount });
  }
  if (organizationCodeColLetters.length > 0 && missingOrganizationCodeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'کد سازمان', missingCount: missingOrganizationCodeCount });
  }
  if (missingOrganizationCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح ۳: سازمان', missingCount: missingOrganizationCount });
  }
  if (subOrganizationCodeColLetters.length > 0 && missingSubOrganizationCodeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'کد سازمان فرعی', missingCount: missingSubOrganizationCodeCount });
  }
  if (missingSubOrganizationCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح ۴: سازمان فرعی', missingCount: missingSubOrganizationCount });
  }
  if (missingLayer5Count > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح ۵: اداره/ واحد', missingCount: missingLayer5Count });
  }
  if ((combinedDegreeColLetters.length > 0 || baseDegreeColLetters.length > 0) && missingBaseDegreeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'مقطع تحصیلی مبنا', missingCount: missingBaseDegreeCount });
  }
  if (rotationalColLetters.length > 0 && missingRotationalCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نوع اقماری', missingCount: missingRotationalCount });
  }
  if (shiftWorkColLetters.length > 0 && missingShiftWorkCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نوع نوبت کاری', missingCount: missingShiftWorkCount });
  }
  if (jobLevelColLetters.length > 0 && missingJobLevelCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح شغلی', missingCount: missingJobLevelCount });
  }
  if (jobFullCodeColLetters.length > 0 && missingJobFullCodeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'کد گروه بندی', missingCount: missingJobFullCodeCount });
  }
  if (provinceColLetters.length > 0 && missingProvinceCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'استان خدمت', missingCount: missingProvinceCount });
  }
  if ((regionColLetters.length > 0 || regionCodeColLetters.length > 0) && missingRegionCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'منطقه خدمت', missingCount: missingRegionCount });
  }
  if (firstNameColLetters.length > 0 && missingOccupantFirstNameCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نام شاغل (دارای شاغل)', missingCount: missingOccupantFirstNameCount });
  }
  if (lastNameColLetters.length > 0 && missingOccupantLastNameCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نام خانوادگی شاغل (دارای شاغل)', missingCount: missingOccupantLastNameCount });
  }
  if (personnelCodeColLetters.length > 0 && missingOccupantPersonnelCodeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'شماره پرسنلی (دارای شاغل)', missingCount: missingOccupantPersonnelCodeCount });
  }
  if (personalGradeColLetters.length > 0 && missingOccupantPersonalGradeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'پایه شخصی (دارای شاغل)', missingCount: missingOccupantPersonalGradeCount });
  }
  if (employmentTypeColLetters.length > 0 && missingOccupantEmploymentTypeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نوع استخدام / رابطه استخدامی (دارای شاغل)', missingCount: missingOccupantEmploymentTypeCount });
  }
  if (generalRecruitmentTypeColLetters.length > 0 && missingOccupantGeneralRecruitmentTypeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'نوع جذب محرمانه / نوع استخدام (دارای شاغل)', missingCount: missingOccupantGeneralRecruitmentTypeCount });
  }
  if (occupantDegreeColLetters.length > 0 && missingOccupantDegreeCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'سطح تحصیلات شاغل (دارای شاغل)', missingCount: missingOccupantDegreeCount });
  }
  if ((occupantFieldColLetters.length > 0 || occupantSubFieldColLetters.length > 0) && missingOccupantFieldCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'رشته و گرایش شاغل (دارای شاغل)', missingCount: missingOccupantFieldCount });
  }
  if (birthDateColLetters.length > 0 && missingOccupantRetirementCount > 0) {
    missingFieldsSummary.push({ fieldLabel: 'تاریخ بازنشستگی (دارای شاغل)', missingCount: missingOccupantRetirementCount });
  }

  return {
    positions,
    pastRetirements: [],
    facilityStats: {},
    facilityStatsCount: 0,
    detectedSheets,
    hasPastRetirementsSheet: false,
    hasFacilityStatsSheet: false,
    warnings,
    missingFieldsSummary
  };
}
