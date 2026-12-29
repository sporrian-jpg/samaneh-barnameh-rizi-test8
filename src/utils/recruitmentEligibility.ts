import { Position, RecruitmentPlan } from '../types';
import { normalizeForSearch, toEnglishDigits, toPersianDigits } from './formatters';

export const RESTRICTED_RECRUITMENT_PLANS: readonly RecruitmentPlan[] = [
  'فراخوان آزمون استخدامی',
  'جذب نیروی قرارداد مدت معین',
  'جذب مشمولین بند (ج) ماده 87 برنامه ششم توسعه کشور-تنفیذ شده در برنامه هفتم پیشرفت کشور',
  'جذب نخبگان'
];

export const RESTRICTED_RECRUITMENT_PLANS_SUMMARY =
  'فراخوان عمومی (آزمون استخدامی)، جذب بند (ج) ماده ۸۷، قرارداد مدت معین و جذب نخبگان';

export function isRestrictedRecruitmentPlan(plan?: RecruitmentPlan | string | null): boolean {
  if (!plan) return false;
  const clean = String(plan).trim();
  if (!clean) return false;
  if (RESTRICTED_RECRUITMENT_PLANS.includes(clean as RecruitmentPlan)) return true;

  const norm = normalizeForSearch(clean, false);
  return (
    norm.includes('فراخوان ازمون استخدامی') ||
    norm.includes('فراخوان عمومی') ||
    norm.includes('بند (ج)') ||
    norm.includes('بند ج') ||
    norm.includes('قرارداد مدت معین') ||
    norm.includes('جذب نخبگان') ||
    norm.includes('طرح نخبگان')
  );
}

export function normalizePostTypeCode(code?: string | null): string {
  if (!code) return '';
  const cleaned = toEnglishDigits(String(code))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/کد/g, '')
    .trim();
  if (!cleaned) return '';
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly && /^\d+$/.test(cleaned)) {
    return String(Number(digitsOnly));
  }
  return cleaned;
}

export function isPostType31(pos?: Pick<Position, 'postType' | 'postTypeName'> | null): boolean {
  if (!pos) return false;
  const normCode = normalizePostTypeCode(pos.postType);
  if (normCode === '31') return true;
  if (pos.postTypeName) {
    const normName = normalizeForSearch(pos.postTypeName, false);
    if (normName.includes('کد 31') || normName.includes('کد ۳۱')) return true;
  }
  return false;
}

export type RestrictedTitleMatch =
  | { kind: 'advisor'; label: 'مشاور' }
  | { kind: 'personal_incumbent'; label: 'قائم به فرد' }
  | { kind: 'manager'; label: 'مدیر' }
  | { kind: 'deputy'; label: 'معاون' }
  | { kind: 'head'; label: 'رئیس' }
  | { kind: 'responsible'; label: 'مسئول' };

function normalizeTitleForRuleMatch(title?: string | null): string {
  if (!title) return '';
  // Base Persian normalization (handles ي/ى/ئ→ی، ك→ک، آ/أ/إ→ا، ة/ۀ→ه، ؤ→و، diacritics, ZWNJ→space)
  let str = normalizeForSearch(title, false);
  // Replace hamza with ی so variants like رءیس normalize cleanly
  str = str.replace(/\u0621/g, 'ی');
  // Replace common separators with space to ensure clean word token boundaries
  str = str.replace(/[()[\]{}\-–—_/\\,،؛;:."«»'!?+]+/g, ' ');
  return str.replace(/\s+/g, ' ').trim();
}

export function detectRestrictedTitle(title?: string | null): RestrictedTitleMatch | null {
  const norm = normalizeTitleForRuleMatch(title);
  if (!norm) return null;

  const collapsed = norm.replace(/\s+/g, '');
  const tokens = norm.split(' ').filter(Boolean);

  // ۱. قائم به فرد (including قائم‌به فرد، قائم‌به‌فرد، قائم به فرد، قایم به فرد)
  if (
    norm.includes('قایم به فرد') ||
    collapsed.includes('قایمبهفرد') ||
    norm.includes('قایم بفرد')
  ) {
    return { kind: 'personal_incumbent', label: 'قائم به فرد' };
  }

  // ۲. مشاور (whole word, avoid matching «مشاوره»)
  if (tokens.some(t => t === 'مشاور' || t === 'مشاوران')) {
    return { kind: 'advisor', label: 'مشاور' };
  }

  // ۳. مدیر (matches مدیر، مدیرکل، مدیرعامل، مدیرپروژه، مدیرمالی، ... — excludes «مدیریت»)
  const isManagerToken = (token: string): boolean => {
    if (token === 'مدیر' || token === 'مدیران') return true;
    if (token === 'مدیریت' || token.startsWith('مدیریت')) return false;
    return (
      token === 'مدیرکل' ||
      token === 'مدیرعامل' ||
      token === 'مدیرامور' ||
      token === 'مدیرپروژه' ||
      token === 'مدیرواحد' ||
      token === 'مدیرمالی' ||
      token === 'مدیرفنی' ||
      token === 'مدیرمنابع' ||
      token === 'مدیربرنامه' ||
      token === 'مدیربازرگانی' ||
      token === 'مدیرحقوقی' ||
      token === 'مدیراجرایی' ||
      token === 'مدیراداره' ||
      token === 'مدیریک' ||
      token === 'مدیرمناطق' ||
      token === 'مدیرعملیات' ||
      token === 'مدیرتوسعه' ||
      token === 'مدیرامنیت' ||
      token === 'مدیرحراست'
    );
  };
  if (tokens.some(isManagerToken)) {
    return { kind: 'manager', label: 'مدیر' };
  }

  // ۴. معاون (excludes «معاونت»)
  if (tokens.some(t => t === 'معاون' || t === 'معاونین' || t === 'معاونان')) {
    return { kind: 'deputy', label: 'معاون' };
  }

  // ۵. رئیس (after normalization: رئیس / رییس / رءیس → رییس — excludes «ریاست»)
  if (
    tokens.some(
      t =>
        t === 'رییس' ||
        t === 'روسای' ||
        t === 'رییسکل' ||
        t === 'رییساداره' ||
        t === 'رییسواحد' ||
        t === 'رییسمجموعه' ||
        t === 'رییسحوزه' ||
        t === 'رییسدفتر'
    )
  ) {
    return { kind: 'head', label: 'رئیس' };
  }

  // ۶. مسئول (after normalization: مسئول / مسؤول / مسوول / مسول)
  if (
    tokens.some(
      t =>
        t === 'مسیول' ||
        t === 'مسوول' ||
        t === 'مسول' ||
        t === 'مسیولین' ||
        t === 'مسوولین' ||
        t === 'مسیولان' ||
        t === 'مسوولان' ||
        t === 'مسیولدفتر' ||
        t === 'مسوولدفتر' ||
        t === 'مسیولفنی' ||
        t === 'مسوولفنی' ||
        t === 'مسیولواحد' ||
        t === 'مسوولواحد'
    )
  ) {
    return { kind: 'responsible', label: 'مسئول' };
  }

  return null;
}

export type OrgUnitKeyInput = Pick<
  Position,
  | 'company'
  | 'management'
  | 'managementCode'
  | 'organization'
  | 'organizationCode'
  | 'subOrganization'
  | 'subOrganizationCode'
  | 'layer5'
  | 'department'
>;

export function buildOrgUnitKey(pos: OrgUnitKeyInput): string {
  const companyPart = normalizeForSearch(pos.company || '', false);
  const hierarchyParts = [
    pos.management || pos.managementCode,
    pos.organization || pos.organizationCode,
    pos.subOrganization || pos.subOrganizationCode,
    pos.layer5
  ]
    .map(part => normalizeForSearch(part || '', false))
    .filter(Boolean);

  if (hierarchyParts.length > 0) {
    return [companyPart, ...hierarchyParts].join('||');
  }

  const deptPart = normalizeForSearch(pos.department || '', false);
  if (deptPart) {
    return `${companyPart}||__dept__||${deptPart}`;
  }

  return '';
}

export function buildOrgUnitPositionCountMap(
  positions: readonly Position[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < positions.length; i += 1) {
    const key = buildOrgUnitKey(positions[i]);
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

export type RecruitmentIneligibilityCode =
  | 'blocked_org_structure'
  | 'post_type_31'
  | 'title_advisor'
  | 'title_personal_incumbent'
  | 'title_manager'
  | 'title_deputy'
  | 'title_head_non_solo'
  | 'title_responsible_non_solo';

export interface RecruitmentEligibilityResult {
  allowed: boolean;
  code?: RecruitmentIneligibilityCode;
  /** Whether ALL recruitment methods are blocked (true for org-structure blocked) */
  blocksAllMethods?: boolean;
  shortBadge?: string;
  heading?: string;
  reason?: string;
  /** True when a رئیس / مسئول position is allowed specifically because it is single-position in its org unit */
  isSoloExceptionApplied?: boolean;
  soloExceptionLabel?: string;
  orgUnitPositionCount?: number;
}

export type EligibilityPositionInput = Pick<
  Position,
  | 'title'
  | 'isOrgStructureBlocked'
  | 'postType'
  | 'postTypeName'
  | 'company'
  | 'management'
  | 'managementCode'
  | 'organization'
  | 'organizationCode'
  | 'subOrganization'
  | 'subOrganizationCode'
  | 'layer5'
  | 'department'
>;

export function evaluateRecruitmentEligibility(
  pos: EligibilityPositionInput | null | undefined,
  orgUnitCounts?: ReadonlyMap<string, number>,
  options?: { isNewPosition?: boolean }
): RecruitmentEligibilityResult {
  if (!pos) {
    return { allowed: true };
  }

  // ۱. سمت بلوکه ساختار سازمانی
  if (pos.isOrgStructureBlocked) {
    return {
      allowed: false,
      code: 'blocked_org_structure',
      blocksAllMethods: true,
      shortBadge: 'بلوکه ساختار',
      heading: 'ثبت درخواست جذب برای سمت بلوکه مجاز نیست',
      reason:
        'این سمت در ساختار سازمانی به صورت «بلوکه» ثبت شده است و طبق ضوابط، امکان ثبت هیچ‌گونه درخواست جذب برای آن وجود ندارد.'
    };
  }

  // ۲. سمت با کد نوع سمت ۳۱
  if (isPostType31(pos)) {
    return {
      allowed: false,
      code: 'post_type_31',
      blocksAllMethods: false,
      shortBadge: 'کد ۳۱ (ممنوع)',
      heading: 'ثبت درخواست جذب برای سمت با کد ۳۱ مجاز نیست',
      reason: `این سمت دارای کد نوع سمت ۳۱ (${pos.postTypeName || 'سمت‌های ایجادشده برای ایثارگران'}) است و طبق ضوابط، امکان ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} برای آن وجود ندارد.`
    };
  }

  // ۳. بررسی عنوان سمت
  const matchedTitle = detectRestrictedTitle(pos.title);
  if (!matchedTitle) {
    return { allowed: true };
  }

  if (matchedTitle.kind === 'advisor') {
    return {
      allowed: false,
      code: 'title_advisor',
      blocksAllMethods: false,
      shortBadge: 'ممنوع (مشاور)',
      heading: 'ثبت درخواست جذب برای سمت «مشاور» مجاز نیست',
      reason: `به دلیل داشتن عنوان «مشاور» در عنوان سمت، امکان ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} وجود ندارد.`
    };
  }

  if (matchedTitle.kind === 'personal_incumbent') {
    return {
      allowed: false,
      code: 'title_personal_incumbent',
      blocksAllMethods: false,
      shortBadge: 'ممنوع (قائم به فرد)',
      heading: 'ثبت درخواست جذب برای سمت «قائم به فرد» مجاز نیست',
      reason: `به دلیل داشتن عنوان «قائم به فرد» در عنوان سمت، امکان ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} وجود ندارد.`
    };
  }

  if (matchedTitle.kind === 'manager') {
    return {
      allowed: false,
      code: 'title_manager',
      blocksAllMethods: false,
      shortBadge: 'ممنوع (مدیر)',
      heading: 'ثبت درخواست جذب برای سمت «مدیر» مجاز نیست',
      reason: `به دلیل داشتن عنوان «مدیر» در عنوان سمت، امکان ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} وجود ندارد.`
    };
  }

  if (matchedTitle.kind === 'deputy') {
    return {
      allowed: false,
      code: 'title_deputy',
      blocksAllMethods: false,
      shortBadge: 'ممنوع (معاون)',
      heading: 'ثبت درخواست جذب برای سمت «معاون» مجاز نیست',
      reason: `به دلیل داشتن عنوان «معاون» در عنوان سمت، امکان ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} وجود ندارد.`
    };
  }

  // ۴. رئیس و مسئول — مجاز فقط در صورت تک‌سمت بودن در چارت سازمانی
  const unitKey = buildOrgUnitKey(pos);
  const existingCount = unitKey && orgUnitCounts ? orgUnitCounts.get(unitKey) || 0 : 0;
  const effectiveUnitCount = options?.isNewPosition
    ? existingCount + 1
    : Math.max(existingCount, unitKey ? 1 : 0);

  if (effectiveUnitCount === 1) {
    return {
      allowed: true,
      isSoloExceptionApplied: true,
      orgUnitPositionCount: 1,
      soloExceptionLabel: `تک‌سمت در چارت سازمانی (${matchedTitle.label} — مجاز)`,
      heading: `مجاز به ثبت درخواست (${matchedTitle.label} تک‌سمت)`,
      reason: `این سمت با عنوان «${matchedTitle.label}» در چارت سازمانی واحد مربوطه به‌صورت تک‌سمت است؛ لذا ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} برای آن مجاز می‌باشد.`
    };
  }

  return {
    allowed: false,
    code:
      matchedTitle.kind === 'head' ? 'title_head_non_solo' : 'title_responsible_non_solo',
    blocksAllMethods: false,
    shortBadge: `ممنوع (${matchedTitle.label})`,
    orgUnitPositionCount: effectiveUnitCount,
    heading: `ثبت درخواست جذب برای سمت «${matchedTitle.label}» غیر تک‌سمت مجاز نیست`,
    reason: `این سمت دارای عنوان «${matchedTitle.label}» است و در این واحد از چارت سازمانی ${
      effectiveUnitCount > 1
        ? `${toPersianDigits(effectiveUnitCount)} سمت وجود دارد (تک‌سمت نیست)`
        : 'امکان احراز تک‌سمت بودن آن در چارت سازمانی وجود ندارد'
    }. طبق ضوابط، ثبت درخواست جذب از طریق ${RESTRICTED_RECRUITMENT_PLANS_SUMMARY} برای سمت‌های «${matchedTitle.label}» (بجز موارد تک‌سمت در چارت سازمانی) مجاز نمی‌باشد.`
  };
}

export function getRestrictedPlanBlockMessage(
  eligibility: RecruitmentEligibilityResult,
  plans: readonly (RecruitmentPlan | string)[]
): string | null {
  if (eligibility.allowed) return null;
  if (eligibility.blocksAllMethods) {
    return eligibility.reason || 'ثبت درخواست جذب برای این سمت مجاز نیست.';
  }
  const hasRestricted = plans.some(p => isRestrictedRecruitmentPlan(p));
  if (!hasRestricted) return null;
  return eligibility.reason || 'ثبت درخواست جذب برای این سمت از طریق چهار شیوه اصلی مجاز نیست.';
}
