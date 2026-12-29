import {
  ApprovalLevel,
  COMPANIES,
  CompanyCode,
  Position,
  RequestStatus,
  User
} from '../types';

export const PLANNING_HEAD_CODES = ['566412', '545036', '569679', '670158', '581800'];
export const HR_MANAGER_CODES = ['615695', '510846', '537730', '559487', '593074'];
export const DEPUTY_CODES = ['563254', '552200'];
export const SUPER_ADMIN_CODES = ['100000'];

export function isSuperAdminUser(user?: User | null): boolean {
  if (!user) return false;
  return Boolean(user.isSuperAdmin || SUPER_ADMIN_CODES.includes(user.personnelCode));
}

export function getUserApprovalLevel(user: User): ApprovalLevel {
  if (user.approvalLevel) return user.approvalLevel;
  if (user.role === 'admin' || DEPUTY_CODES.includes(user.personnelCode)) {
    return 'deputy';
  }
  if (HR_MANAGER_CODES.includes(user.personnelCode)) {
    return 'hr_manager';
  }
  return 'planning_head';
}

export function getAccessibleCompaniesForScope(
  scopedCompany?: CompanyCode | string | null
): CompanyCode[] | null {
  if (!scopedCompany) return null;
  if (scopedCompany === 'HQ') return ['HQ', 'INDEP'];
  return [scopedCompany as CompanyCode];
}

export function isCompanyInScope(
  company: CompanyCode | string | undefined | null,
  scopedCompany?: CompanyCode | string | null
): boolean {
  if (!scopedCompany) return true;
  if (!company) return false;
  if (scopedCompany === 'HQ') return company === 'HQ' || company === 'INDEP';
  return company === scopedCompany;
}

export function getUserAccessibleCompanies(user: User): CompanyCode[] | null {
  if (user.role !== 'manager' || !user.company) return null;
  return getAccessibleCompaniesForScope(user.company);
}

export function canUserAccessCompany(
  user: User,
  company?: CompanyCode | string | null
): boolean {
  if (user.role !== 'manager' || !user.company) return true;
  return isCompanyInScope(company, user.company);
}

export function getUserScopeLabel(user: User, short = false): string {
  if (isSuperAdminUser(user)) {
    return short ? 'دسترسی کامل نامحدود' : 'دسترسی کامل و نامحدود به تمامی شرکت‌ها و بخش‌های سامانه';
  }
  if (user.role !== 'manager' || !user.company) {
    return short ? 'کل صنعت نفت' : 'چهار شرکت اصلی و ستاد وزارت نفت';
  }
  if (user.company === 'HQ') {
    return short
      ? 'ستاد و واحدهای مستقل'
      : 'ستاد وزارت نفت و واحدهای مستقل وابسته';
  }
  return short ? COMPANIES[user.company].shortName : COMPANIES[user.company].name;
}

export function getApprovalLevelLabel(level: ApprovalLevel): string {
  switch (level) {
    case 'planning_head':
      return 'رئیس برنامه‌ریزی شرکت';
    case 'hr_manager':
      return 'مدیر منابع انسانی شرکت';
    case 'deputy':
      return 'معاون طرح و برنامه‌ریزی نیروی انسانی';
  }
}

export function normalizeLegacyRequestStatus(status?: string): RequestStatus {
  switch (status) {
    case 'بدون درخواست':
      return 'بدون درخواست';
    case 'ثبت درخواست توسط شرکت':
    case 'در انتظار تایید رئیس برنامه‌ریزی':
      return 'در انتظار تایید رئیس برنامه‌ریزی';
    case 'تایید مدیریت تامین نیرو':
    case 'تایید رئیس برنامه‌ریزی':
      return 'تایید رئیس برنامه‌ریزی';
    case 'تایید مدیر منابع انسانی':
      return 'تایید مدیر منابع انسانی';
    case 'تایید معاونت توسعه سرمایه انسانی وزارت':
    case 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی':
      return 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی';
    case 'عدم تائید':
    case 'عدم تایید درخواست':
      return 'عدم تائید';
    case 'درخواست حذف از نیاز جذب':
      return 'درخواست حذف از نیاز جذب';
    case 'در حال اجرای فرایند جذب':
      return 'در حال اجرای فرایند جذب';
    case 'تکمیل جذب':
      return 'تکمیل جذب';
    default:
      return 'بدون درخواست';
  }
}

export interface ApprovalStageInfo {
  stageNumber: 1 | 2 | 3;
  level: ApprovalLevel;
  title: string;
  roleTitle: string;
  approverName?: string;
  approverCode?: string;
  status: 'completed' | 'current' | 'upcoming';
}

export function getApprovalStagesForPosition(
  company: CompanyCode,
  requestStatus: RequestStatus,
  users: User[]
): ApprovalStageInfo[] {
  const companyInfo = COMPANIES[company];
  const companyShort = company === 'HQ' ? 'ستاد وزارت نفت' : companyInfo.shortName;

  const planningHead = users.find(
    u => u.company === company && getUserApprovalLevel(u) === 'planning_head'
  );
  const hrManager = users.find(
    u => u.company === company && getUserApprovalLevel(u) === 'hr_manager'
  );
  const deputy = users.find(u => getUserApprovalLevel(u) === 'deputy');

  const isStage1Done =
    requestStatus === 'تایید رئیس برنامه‌ریزی' ||
    requestStatus === 'تایید مدیر منابع انسانی' ||
    requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    requestStatus === 'در حال اجرای فرایند جذب' ||
    requestStatus === 'تکمیل جذب';

  const isStage2Done =
    requestStatus === 'تایید مدیر منابع انسانی' ||
    requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    requestStatus === 'در حال اجرای فرایند جذب' ||
    requestStatus === 'تکمیل جذب';

  const isStage3Done =
    requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    requestStatus === 'در حال اجرای فرایند جذب' ||
    requestStatus === 'تکمیل جذب';

  const stage1Status: ApprovalStageInfo['status'] = isStage1Done
    ? 'completed'
    : requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی'
    ? 'current'
    : 'upcoming';

  const stage2Status: ApprovalStageInfo['status'] = isStage2Done
    ? 'completed'
    : requestStatus === 'تایید رئیس برنامه‌ریزی'
    ? 'current'
    : 'upcoming';

  const stage3Status: ApprovalStageInfo['status'] = isStage3Done
    ? 'completed'
    : requestStatus === 'تایید مدیر منابع انسانی'
    ? 'current'
    : 'upcoming';

  return [
    {
      stageNumber: 1,
      level: 'planning_head',
      title: '۱. مرحله اول',
      roleTitle: `رئیس برنامه‌ریزی ${companyShort}`,
      approverName: planningHead?.name,
      approverCode: planningHead?.personnelCode,
      status: stage1Status
    },
    {
      stageNumber: 2,
      level: 'hr_manager',
      title: '۲. مرحله دوم',
      roleTitle: `مدیر منابع انسانی ${companyShort}`,
      approverName: hrManager?.name,
      approverCode: hrManager?.personnelCode,
      status: stage2Status
    },
    {
      stageNumber: 3,
      level: 'deputy',
      title: '۳. مرحله سوم (نهایی)',
      roleTitle: 'معاون طرح و برنامه‌ریزی وزارت نفت',
      approverName: deputy?.name,
      approverCode: deputy?.personnelCode,
      status: stage3Status
    }
  ];
}

export interface ApprovalAction {
  nextStatus: RequestStatus;
  buttonLabel: string;
  shortLabel: string;
  tooltip: string;
  historyAction: string;
  historyNote: string;
  returnStatus?: RequestStatus;
  returnLabel?: string;
  isDisabled?: boolean;
}

export function isAllowedRecruitmentPlanForApproval(position: Position): boolean {
  const plans = position.recruitmentPlans && position.recruitmentPlans.length > 0 
    ? position.recruitmentPlans 
    : position.recruitmentPlan 
    ? [position.recruitmentPlan] 
    : [];

  if (plans.length === 0) return false;

  const allowedPlans = [
    'فراخوان آزمون استخدامی',
    'جذب نیروی قرارداد مدت معین',
    'جذب بند ج',
    'جذب از طریق بند ج',
    'جذب مشمولین بند (ج) ماده 87 برنامه ششم توسعه کشور-تنفیذ شده در برنامه هفتم پیشرفت کشور',
    'جذب نخبگان',
    'طرح نخبگان'
  ];

  return plans.some(plan => allowedPlans.some(ap => plan.includes(ap) || ap.includes(plan)));
}

export function getAvailableApprovalAction(
  position: Position,
  currentUser: User
): ApprovalAction | null {
  const isSuper = isSuperAdminUser(currentUser);
  if (!isSuper && (position.isOrgStructureBlocked || !isAllowedRecruitmentPlanForApproval(position))) {
    return null;
  }

  const userLevel = getUserApprovalLevel(currentUser);
  const sameCompany = isSuper || isCompanyInScope(position.company, currentUser.company);
  const companyName = COMPANIES[position.company]?.name || position.company;

  let baseAction: ApprovalAction | null = null;

  if (
    isSuper &&
    (position.requestStatus === 'بدون درخواست' || position.requestStatus === 'عدم تائید')
  ) {
    baseAction = {
      nextStatus: 'در انتظار تایید رئیس برنامه‌ریزی',
      buttonLabel: 'ارسال به مرحله اول (توسط ادمین)',
      shortLabel: 'ارسال به مرحله 1',
      tooltip: 'ارسال مستقیم به مرحله اول روند تایید توسط ادمین',
      historyAction: 'ارسال به مرحله اول توسط ادمین',
      historyNote: `تغییر وضعیت توسط ${currentUser.name}`
    };
  } else if (
    position.requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی' &&
    (userLevel === 'planning_head' || isSuper) &&
    sameCompany
  ) {
    baseAction = {
      nextStatus: 'تایید رئیس برنامه‌ریزی',
      buttonLabel: 'تایید مرحله اول (رئیس برنامه‌ریزی)',
      shortLabel: 'درخواست مرحله 1',
      tooltip: `تایید مرحله اول توسط رئیس برنامه‌ریزی ${companyName} و ارسال به مدیر منابع انسانی`,
      historyAction: 'تایید مرحله اول (رئیس برنامه‌ریزی شرکت)',
      historyNote: `تایید توسط ${currentUser.name} و ارجاع به مدیر منابع انسانی ${companyName}`
    };
  } else if (
    position.requestStatus === 'تایید رئیس برنامه‌ریزی' &&
    (userLevel === 'hr_manager' || isSuper) &&
    sameCompany
  ) {
    baseAction = {
      nextStatus: 'تایید مدیر منابع انسانی',
      buttonLabel: 'تایید مرحله دوم (مدیر منابع انسانی)',
      shortLabel: 'درخواست مرحله 2',
      tooltip: `تایید مرحله دوم توسط مدیر منابع انسانی ${companyName} و ارسال به معاون طرح و برنامه‌ریزی وزارت نفت`,
      historyAction: 'تایید مرحله دوم (مدیر منابع انسانی شرکت)',
      historyNote: `تایید توسط ${currentUser.name} و ارجاع جهت تایید نهایی به معاون طرح و برنامه‌ریزی وزارت نفت`,
      returnStatus: 'در انتظار تایید رئیس برنامه‌ریزی',
      returnLabel: 'عودت به رئیس برنامه‌ریزی'
    };
  } else if (
    position.requestStatus === 'تایید مدیر منابع انسانی' &&
    userLevel === 'deputy'
  ) {
    baseAction = {
      nextStatus: 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی',
      buttonLabel: 'تایید نهایی (معاون طرح و برنامه‌ریزی وزارت نفت)',
      shortLabel: 'تائید نهایی',
      tooltip: 'تایید نهایی توسط معاون طرح و برنامه‌ریزی وزارت نفت',
      historyAction: 'تایید نهایی معاون طرح و برنامه‌ریزی وزارت نفت',
      historyNote: `تایید نهایی و صدور مجوز توسط ${currentUser.name}`,
      returnStatus: 'در انتظار تایید رئیس برنامه‌ریزی',
      returnLabel: 'عودت به مرحله اول (رئیس برنامه‌ریزی)'
    };
  } else if (
    position.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' &&
    userLevel === 'deputy'
  ) {
    baseAction = {
      nextStatus: 'در حال اجرای فرایند جذب',
      buttonLabel: 'ثبت در بانک نیاز استخدامی',
      shortLabel: 'ثبت در بانک نیاز استخدامی',
      tooltip: 'ثبت در بانک نیاز استخدامی و تغییر وضعیت به در حال اجرای فرایند جذب',
      historyAction: 'ثبت در بانک نیاز استخدامی و آغاز اجرای فرایند جذب',
      historyNote: `ثبت در بانک نیاز استخدامی و ابلاغ اجرا توسط ${currentUser.name}`
    };
  } else if (
    position.requestStatus === 'در حال اجرای فرایند جذب' &&
    userLevel === 'deputy'
  ) {
    baseAction = {
      nextStatus: 'تکمیل جذب',
      buttonLabel: 'تکمیل فرایند جذب',
      shortLabel: 'تکمیل جذب',
      tooltip: 'ثبت تکمیل جذب و پایان فرایند',
      historyAction: 'تکمیل فرایند جذب',
      historyNote: `تکمیل جذب ثبت شده توسط ${currentUser.name}`
    };
  } else if (
    position.requestStatus === 'درخواست حذف از نیاز جذب' &&
    userLevel === 'deputy'
  ) {
    baseAction = {
      nextStatus: 'بدون درخواست',
      buttonLabel: 'تائید حذف از نیاز جذب (خروج و بازگشت به مرحله اول)',
      shortLabel: 'درخواست حذف',
      tooltip: 'تائید درخواست حذف از نیاز جذب توسط معاون طرح و برنامه‌ریزی وزارت نفت، خروج سمت از نیاز جذب و بازگشت به مرحله اول',
      historyAction: 'تائید خروج از نیاز جذب و بازگشت به مرحله اول',
      historyNote: `درخواست حذف از نیاز جذب توسط ${currentUser.name} تائید شد؛ سمت از برنامه جذب خارج و به مرحله اول بازگردانده شد.`,
      returnStatus: position.preRemovalRequestStatus || 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی',
      returnLabel: 'عدم تائید حذف (ابقا در نیاز جذب)'
    };
  }

  return baseAction;
}

export function canUserApproveOrAdvance(
  position: Position,
  currentUser: User,
  targetStatus: RequestStatus
): boolean {
  if (isSuperAdminUser(currentUser)) return true;
  const available = getAvailableApprovalAction(position, currentUser);
  if (!available) return false;
  return available.nextStatus === targetStatus || available.returnStatus === targetStatus;
}

export function hasReachedDeputyApprovalStage(status: RequestStatus): boolean {
  return (
    status === 'تایید مدیر منابع انسانی' ||
    status === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    status === 'در حال اجرای فرایند جذب' ||
    status === 'تکمیل جذب' ||
    status === 'درخواست حذف از نیاز جذب'
  );
}

export function isPlanningHeadApproved(status: RequestStatus): boolean {
  return (
    status === 'تایید رئیس برنامه‌ریزی' ||
    status === 'تایید مدیر منابع انسانی' ||
    status === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    status === 'در حال اجرای فرایند جذب' ||
    status === 'تکمیل جذب' ||
    status === 'درخواست حذف از نیاز جذب'
  );
}

export function canPlanningHeadCancelRecruitmentPlan(
  position: Position,
  currentUser: User
): boolean {
  const hasAssignedPlans =
    Boolean(position.recruitmentPlan) ||
    Boolean(position.recruitmentPlans && position.recruitmentPlans.length > 0);

  if (isSuperAdminUser(currentUser)) {
    return hasAssignedPlans;
  }

  if (getUserApprovalLevel(currentUser) !== 'planning_head') return false;
  if (!isCompanyInScope(position.company, currentUser.company)) return false;
  if (!isPlanningHeadApproved(position.requestStatus)) return false;
  if (hasReachedDeputyApprovalStage(position.requestStatus)) return false;

  return hasAssignedPlans;
}

export function isPositionInRecruitmentNeedBank(position: Position): boolean {
  const isBankStatus = (status?: RequestStatus) =>
    status === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    status === 'در حال اجرای فرایند جذب' ||
    status === 'تکمیل جذب';

  return (
    isBankStatus(position.requestStatus) ||
    (position.requestStatus === 'درخواست حذف از نیاز جذب' &&
      isBankStatus(position.preRemovalRequestStatus))
  );
}

export function canUserRejectRecruitmentRequest(
  position: Position,
  currentUser: User
): boolean {
  if (isSuperAdminUser(currentUser)) {
    return position.requestStatus !== 'بدون درخواست';
  }

  if (!isPlanningHeadApproved(position.requestStatus)) return false;

  const userLevel = getUserApprovalLevel(currentUser);
  if (userLevel === 'planning_head') {
    return false;
  }

  if (userLevel === 'hr_manager' && isPositionInRecruitmentNeedBank(position)) {
    return false;
  }

  return true;
}

export function canUserSubmitOrApproveInModal(
  position: Position,
  currentUser: User
): boolean {
  if (isSuperAdminUser(currentUser)) return true;

  const userLevel = getUserApprovalLevel(currentUser);
  const status = position.requestStatus;

  if (userLevel === 'planning_head') {
    if (!isCompanyInScope(position.company, currentUser.company)) return false;
    return (
      status === 'بدون درخواست' ||
      status === 'در انتظار تایید رئیس برنامه‌ریزی' ||
      status === 'عدم تائید'
    );
  }

  if (userLevel === 'hr_manager') {
    if (!isCompanyInScope(position.company, currentUser.company)) return false;
    return status === 'تایید رئیس برنامه‌ریزی';
  }

  if (userLevel === 'deputy') {
    return status === 'تایید مدیر منابع انسانی';
  }

  return false;
}

export function getBulkApprovalAction(
  position: Position,
  currentUser: User
): ApprovalAction | null {
  const userLevel = getUserApprovalLevel(currentUser);
  const status = position.requestStatus;
  const isSuper = isSuperAdminUser(currentUser);

  const isStagePendingForUser = isSuper
    ? status === 'در انتظار تایید رئیس برنامه‌ریزی' ||
      status === 'تایید رئیس برنامه‌ریزی' ||
      status === 'تایید مدیر منابع انسانی'
    : (userLevel === 'planning_head' && status === 'در انتظار تایید رئیس برنامه‌ریزی') ||
      (userLevel === 'hr_manager' && status === 'تایید رئیس برنامه‌ریزی') ||
      (userLevel === 'deputy' && status === 'تایید مدیر منابع انسانی');

  if (!isStagePendingForUser) return null;

  return getAvailableApprovalAction(position, currentUser);
}



