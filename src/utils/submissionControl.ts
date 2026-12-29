import {
  CompanyCode,
  CompanySubmissionOverride,
  SubmissionControlSettings,
  User
} from '../types';
import { getUserApprovalLevel } from './approvalWorkflow';
import { getTodayPersianDate, toEnglishDigits, toPersianDigits } from './formatters';

const STORAGE_KEY_SUBMISSION_CONTROL = 'mop_submission_control_v1';

export const DEFAULT_SUBMISSION_CONTROL_SETTINGS: SubmissionControlSettings = {
  isRequestSubmissionClosed: false,
  isDailyExcelClosed: false,
  startDate: '',
  deadlineDate: '',
  closureMessage: '',
  companyOverrides: {}
};

export type SubmissionScope = 'request_submission' | 'daily_excel';

export interface SubmissionAccessResult {
  allowed: boolean;
  isBypassedForDeputy: boolean;
  isOverride: boolean;
  statusCode:
    | 'open'
    | 'closed_manual'
    | 'not_started'
    | 'expired'
    | 'override_open'
    | 'override_closed'
    | 'override_expired';
  statusLabel: string;
  reason?: string;
  activeDeadline?: string;
}

/**
 * Converts a Jalali date string like "۱۴۰۵/۱/۵" or "1405/01/05" into zero-padded "1405/01/05"
 * so lexical comparison works reliably.
 */
export function normalizeJalaliComparable(dateStr?: string | null): string {
  if (!dateStr) return '';
  const cleaned = toEnglishDigits(String(dateStr)).trim();
  const match = cleaned.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!match) return '';
  const [, y, m, d] = match;
  return `${y}/${m.padStart(2, '0')}/${d.padStart(2, '0')}`;
}

export function loadSubmissionControlSettings(): SubmissionControlSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBMISSION_CONTROL);
    if (!raw) return { ...DEFAULT_SUBMISSION_CONTROL_SETTINGS, companyOverrides: {} };
    const parsed = JSON.parse(raw) as Partial<SubmissionControlSettings>;
    return {
      isRequestSubmissionClosed: Boolean(parsed.isRequestSubmissionClosed),
      isDailyExcelClosed: Boolean(parsed.isDailyExcelClosed),
      startDate: typeof parsed.startDate === 'string' ? parsed.startDate : '',
      deadlineDate: typeof parsed.deadlineDate === 'string' ? parsed.deadlineDate : '',
      closureMessage: typeof parsed.closureMessage === 'string' ? parsed.closureMessage : '',
      companyOverrides:
        parsed.companyOverrides && typeof parsed.companyOverrides === 'object'
          ? parsed.companyOverrides
          : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      updatedByName:
        typeof parsed.updatedByName === 'string' ? parsed.updatedByName : undefined
    };
  } catch {
    return { ...DEFAULT_SUBMISSION_CONTROL_SETTINGS, companyOverrides: {} };
  }
}

export function saveSubmissionControlSettings(settings: SubmissionControlSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_SUBMISSION_CONTROL, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function getCompanyOverride(
  settings: SubmissionControlSettings,
  company?: CompanyCode
): CompanySubmissionOverride | undefined {
  if (!company) return undefined;
  const direct = settings.companyOverrides[company];
  if (direct) return direct;
  if (company === 'INDEP') return settings.companyOverrides.HQ;
  return undefined;
}

export function evaluateCompanyRuleAccess(
  settings: SubmissionControlSettings,
  company: CompanyCode | undefined,
  scope: SubmissionScope,
  todayRaw?: string
): Omit<SubmissionAccessResult, 'isBypassedForDeputy'> {
  const today = normalizeJalaliComparable(todayRaw || getTodayPersianDate());
  const globalMessage = (settings.closureMessage || '').trim();

  if (scope === 'daily_excel') {
    if (settings.isDailyExcelClosed) {
      return {
        allowed: false,
        isOverride: false,
        statusCode: 'closed_manual',
        statusLabel: 'بارگذاری روزانه بسته است',
        reason:
          globalMessage ||
          'بارگذاری فایل اکسل روزانه ساختار و نیروی انسانی موقتاً توسط معاونت طرح و برنامه‌ریزی بسته شده است.'
      };
    }
    return {
      allowed: true,
      isOverride: false,
      statusCode: 'open',
      statusLabel: 'باز'
    };
  }

  const override = getCompanyOverride(settings, company);
  if (override && override.mode === 'closed') {
    const overrideNote = (override.note || '').trim();
    return {
      allowed: false,
      isOverride: true,
      statusCode: 'override_closed',
      statusLabel: 'بسته (محدودیت موردی)',
      reason:
        overrideNote ||
        globalMessage ||
        'دسترسی بارگذاری و ثبت درخواست جدید برای این شرکت به‌صورت موقت بسته شده است.'
    };
  }

  if (override && override.mode === 'open') {
    const customDeadline = normalizeJalaliComparable(override.customDeadlineDate);
    if (customDeadline && today && today > customDeadline) {
      const overrideNote = (override.note || '').trim();
      return {
        allowed: false,
        isOverride: true,
        statusCode: 'override_expired',
        statusLabel: 'مهلت تمدیدشده پایان یافته',
        activeDeadline: toPersianDigits(customDeadline),
        reason:
          overrideNote ||
          `مهلت تمدیدشده برای این شرکت در تاریخ ${toPersianDigits(customDeadline)} به پایان رسیده است.`
      };
    }
    return {
      allowed: true,
      isOverride: true,
      statusCode: 'override_open',
      statusLabel: customDeadline
        ? `تمدید موردی تا ${toPersianDigits(customDeadline)}`
        : 'باز (تمدید موردی)',
      activeDeadline: customDeadline ? toPersianDigits(customDeadline) : undefined
    };
  }

  if (settings.isRequestSubmissionClosed) {
    return {
      allowed: false,
      isOverride: false,
      statusCode: 'closed_manual',
      statusLabel: 'بسته (توقف موقت)',
      reason:
        globalMessage ||
        'بارگذاری گروهی اکسل و ثبت درخواست جذب جدید موقتاً توسط معاونت طرح و برنامه‌ریزی بسته شده است.'
    };
  }

  const startDate = normalizeJalaliComparable(settings.startDate);
  if (startDate && today && today < startDate) {
    return {
      allowed: false,
      isOverride: false,
      statusCode: 'not_started',
      statusLabel: `شروع از ${toPersianDigits(startDate)}`,
      activeDeadline: normalizeJalaliComparable(settings.deadlineDate)
        ? toPersianDigits(normalizeJalaliComparable(settings.deadlineDate))
        : undefined,
      reason:
        globalMessage ||
        `زمان ارسال و بارگذاری درخواست‌های جذب هنوز آغاز نشده است (تاریخ شروع: ${toPersianDigits(startDate)}).`
    };
  }

  const deadlineDate = normalizeJalaliComparable(settings.deadlineDate);
  if (deadlineDate && today && today > deadlineDate) {
    return {
      allowed: false,
      isOverride: false,
      statusCode: 'expired',
      statusLabel: 'مهلت پایان یافته',
      activeDeadline: toPersianDigits(deadlineDate),
      reason:
        globalMessage ||
        `مهلت ارسال و بارگذاری درخواست‌های جذب در تاریخ ${toPersianDigits(deadlineDate)} به پایان رسیده است.`
    };
  }

  return {
    allowed: true,
    isOverride: false,
    statusCode: 'open',
    statusLabel: deadlineDate ? `باز تا ${toPersianDigits(deadlineDate)}` : 'باز',
    activeDeadline: deadlineDate ? toPersianDigits(deadlineDate) : undefined
  };
}

export function evaluateSubmissionAccess(
  settings: SubmissionControlSettings,
  user: User,
  scope: SubmissionScope,
  companyOverride?: CompanyCode
): SubmissionAccessResult {
  const isDeputy = user.role === 'admin' || getUserApprovalLevel(user) === 'deputy';
  const targetCompany =
    companyOverride || (user.role === 'manager' ? user.company : undefined);
  const rule = evaluateCompanyRuleAccess(settings, targetCompany, scope);

  if (isDeputy) {
    return {
      ...rule,
      allowed: true,
      isBypassedForDeputy: !rule.allowed
    };
  }

  return {
    ...rule,
    isBypassedForDeputy: false
  };
}
