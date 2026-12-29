import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  Database,
  Lock,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { ActiveViewMode } from './Header';
import { useApp } from '../context/AppContext';
import { COMPANIES, CompanyCode, Position, RequestStatus } from '../types';
import {
  canUserAccessCompany,
  getAvailableApprovalAction,
  getUserApprovalLevel,
  isPositionInRecruitmentNeedBank
} from '../utils/approvalWorkflow';
import { getTodayPersianDate, toPersianDigits } from '../utils/formatters';
import { isActiveRecruitmentRequest } from '../utils/mapPositionsAggregator';
import {
  getSnapshotRecordKind,
  isInternalPlanOnly
} from '../utils/requestPersistence';
import { evaluateSubmissionAccess } from '../utils/submissionControl';

interface HomeCapabilitiesSectionProps {
  isDeputy: boolean;
  onSelectView: (view: ActiveViewMode) => void;
}

const normalizeFaSearch = (value: string): string =>
  value
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const HomeCapabilitiesSection: React.FC<HomeCapabilitiesSectionProps> = ({
  isDeputy,
  onSelectView
}) => {
  const {
    currentUser,
    positions,
    requestSnapshots,
    uploadSyncReports,
    lastUploadSyncReport,
    setSelectedCompanyTab,
    setSearchQuery,
    setFilterOccupancy,
    setFilterRecruitmentPlan,
    setFilterDegree,
    setFilterAlternativeDegree,
    resetJobClassificationFilters,
    resetHierarchyFilters,
    resetPostTypeFilters,
    setFilterRotational,
    setFilterProvince,
    setFilterRegion,
    setFilterGender,
    setFilterGrade,
    setFilterBlockedStatus,
    setFilterRequestStatus,
    setRequestModalPosition,
    submissionControl
  } = useApp();

  const homeSubmissionAccess = useMemo(
    () => evaluateSubmissionAccess(submissionControl, currentUser, 'request_submission'),
    [submissionControl, currentUser]
  );

  const userLevel = getUserApprovalLevel(currentUser);
  const isDirectorGeneral = currentUser.personnelCode === '552200';
  const canSeeInternalPlans = isDeputy || userLevel === 'hr_manager';
  const isCompanyScoped = currentUser.role === 'manager' && Boolean(currentUser.company);

  const resetPositionsFilters = () => {
    setSelectedCompanyTab(
      isCompanyScoped && currentUser.company && currentUser.company !== 'HQ'
        ? currentUser.company
        : 'ALL'
    );
    setSearchQuery('');
    setFilterOccupancy('ALL');
    setFilterRecruitmentPlan('ALL');
    setFilterDegree('ALL');
    setFilterAlternativeDegree('ALL');
    resetJobClassificationFilters();
    resetHierarchyFilters();
    resetPostTypeFilters();
    setFilterRotational('ALL');
    setFilterProvince('ALL');
    setFilterRegion('ALL');
    setFilterGender('ALL');
    setFilterGrade('ALL');
    setFilterBlockedStatus('ALL');
    setFilterRequestStatus('ALL');
  };

  const [subsidiarySearch, setSubsidiarySearch] = useState('');
  const [selectedMainCompany, setSelectedMainCompany] = useState<CompanyCode | null>(null);
  const [companyCardSearch, setCompanyCardSearch] = useState('');

  useEffect(() => {
    setSubsidiarySearch('');
    setSelectedMainCompany(null);
    setCompanyCardSearch('');
  }, [currentUser.personnelCode]);

  const openPositionsWithFilter = (opts?: {
    company?: CompanyCode;
    occupancy?: 'بلاتصدی' | 'دارای شاغل';
    requestStatus?: RequestStatus;
  }) => {
    resetPositionsFilters();
    if (opts?.company) setSelectedCompanyTab(opts.company);
    if (opts?.occupancy) setFilterOccupancy(opts.occupancy);
    if (opts?.requestStatus) setFilterRequestStatus(opts.requestStatus);
    onSelectView('positions');
  };

  const metrics = useMemo(() => {
    const scoped = isCompanyScoped
      ? positions.filter(p => canUserAccessCompany(currentUser, p.company))
      : positions;

    let occupied = 0;
    let vacant = 0;
    let nearRetirement = 0;
    let activeRequests = 0;
    let completed = 0;
    let rejected = 0;
    let internalPlans = 0;
    let pendingActions = 0;
    const pendingStatusCounts = new Map<RequestStatus, number>();

    let removalPending = 0;
    const pendingList: {
      pos: Position;
      isUrgent: boolean;
      isRemoval: boolean;
    }[] = [];

    const companyMap = new Map<
      CompanyCode,
      {
        code: CompanyCode;
        total: number;
        occupied: number;
        vacant: number;
        activeRequests: number;
        pendingActions: number;
        finalApproved: number;
      }
    >();

    const mainOrder: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ', 'INDEP'];
    for (const code of mainOrder) {
      companyMap.set(code, {
        code,
        total: 0,
        occupied: 0,
        vacant: 0,
        activeRequests: 0,
        pendingActions: 0,
        finalApproved: 0
      });
    }

    const subsidiaryMap = new Map<
      string,
      {
        name: string;
        isReal: boolean;
        total: number;
        occupied: number;
        vacant: number;
        pendingActions: number;
        finalApproved: number;
      }
    >();

    const allSubsidiaryMap = new Map<
      string,
      {
        company: CompanyCode;
        name: string;
        isReal: boolean;
        total: number;
        occupied: number;
        vacant: number;
        activeRequests: number;
        pendingActions: number;
        finalApproved: number;
      }
    >();

    for (const pos of scoped) {
      const isFinalApproved = isPositionInRecruitmentNeedBank(pos);

      const bucket = companyMap.get(pos.company);
      if (bucket) {
        bucket.total += 1;
        if (pos.occupancyStatus === 'دارای شاغل') bucket.occupied += 1;
        else if (pos.occupancyStatus === 'بلاتصدی') bucket.vacant += 1;
        if (isActiveRecruitmentRequest(pos)) bucket.activeRequests += 1;
        if (isFinalApproved) bucket.finalApproved += 1;
      }

      const rawMgmt = pos.management?.trim() || '';
      const subKey = rawMgmt || 'سایر واحدها / فاقد عنوان';
      let subBucket = subsidiaryMap.get(subKey);
      if (!subBucket) {
        subBucket = {
          name: subKey,
          isReal: Boolean(rawMgmt),
          total: 0,
          occupied: 0,
          vacant: 0,
          pendingActions: 0,
          finalApproved: 0
        };
        subsidiaryMap.set(subKey, subBucket);
      }
      subBucket.total += 1;
      if (pos.occupancyStatus === 'دارای شاغل') subBucket.occupied += 1;
      else if (pos.occupancyStatus === 'بلاتصدی') subBucket.vacant += 1;
      if (isFinalApproved) subBucket.finalApproved += 1;

      const compSubKey = `${pos.company}::${subKey}`;
      let compSubBucket = allSubsidiaryMap.get(compSubKey);
      if (!compSubBucket) {
        compSubBucket = {
          company: pos.company,
          name: subKey,
          isReal: Boolean(rawMgmt),
          total: 0,
          occupied: 0,
          vacant: 0,
          activeRequests: 0,
          pendingActions: 0,
          finalApproved: 0
        };
        allSubsidiaryMap.set(compSubKey, compSubBucket);
      }
      compSubBucket.total += 1;
      if (pos.occupancyStatus === 'دارای شاغل') compSubBucket.occupied += 1;
      else if (pos.occupancyStatus === 'بلاتصدی') compSubBucket.vacant += 1;
      if (isActiveRecruitmentRequest(pos)) compSubBucket.activeRequests += 1;
      if (isFinalApproved) compSubBucket.finalApproved += 1;

      if (pos.occupancyStatus === 'دارای شاغل') occupied += 1;
      else if (pos.occupancyStatus === 'بلاتصدی') vacant += 1;

      if (pos.isNearRetirement) nearRetirement += 1;
      if (isActiveRecruitmentRequest(pos)) activeRequests += 1;
      if (pos.requestStatus === 'تکمیل جذب') completed += 1;
      if (pos.requestStatus === 'عدم تائید') rejected += 1;

      if (canSeeInternalPlans && isInternalPlanOnly(pos)) {
        internalPlans += 1;
      }

      if (getAvailableApprovalAction(pos, currentUser) !== null) {
        pendingActions += 1;
        if (bucket) bucket.pendingActions += 1;
        subBucket.pendingActions += 1;
        compSubBucket.pendingActions += 1;
        pendingStatusCounts.set(
          pos.requestStatus,
          (pendingStatusCounts.get(pos.requestStatus) || 0) + 1
        );
        const isRemoval = pos.requestStatus === 'درخواست حذف از نیاز جذب';
        if (isRemoval) removalPending += 1;
        pendingList.push({
          pos,
          isUrgent: pos.requestPriority === 'فوری',
          isRemoval
        });
      }
    }

    pendingList.sort((a, b) => {
      if (a.isRemoval !== b.isRemoval) return a.isRemoval ? -1 : 1;
      if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
      return (b.pos.requestDate || '').localeCompare(a.pos.requestDate || '');
    });

    const companySummary = mainOrder
      .map(code => companyMap.get(code)!)
      .filter(row => row.code !== 'INDEP' || row.total > 0);

    const subsidiarySummary = Array.from(subsidiaryMap.values()).sort((a, b) => {
      if (a.isReal !== b.isReal) return a.isReal ? -1 : 1;
      if (b.total !== a.total) return b.total - a.total;
      return a.name.localeCompare(b.name, 'fa');
    });

    const allSubsidiaries = Array.from(allSubsidiaryMap.values()).sort((a, b) => {
      if (a.isReal !== b.isReal) return a.isReal ? -1 : 1;
      if (b.total !== a.total) return b.total - a.total;
      return a.name.localeCompare(b.name, 'fa');
    });

    // Pick the highest-volume pending status so clicking the inbox card jumps directly to it
    let topPendingStatus: RequestStatus | undefined;
    let topPendingCount = 0;
    for (const [status, count] of pendingStatusCounts.entries()) {
      if (count > topPendingCount) {
        topPendingCount = count;
        topPendingStatus = status;
      }
    }

    const scopedSnapshots = requestSnapshots.filter(snap => {
      if (isCompanyScoped && !canUserAccessCompany(currentUser, snap.company)) {
        return false;
      }
      if (!canSeeInternalPlans && getSnapshotRecordKind(snap) === 'internal_plan') {
        return false;
      }
      return true;
    });

    const needsReviewArchive = scopedSnapshots.filter(
      s => s.syncState === 'filled_after_request' || s.syncState === 'removed_in_upload'
    ).length;

    const occupancyRate = scoped.length > 0 ? Math.round((occupied / scoped.length) * 100) : 0;

    return {
      total: scoped.length,
      occupied,
      vacant,
      nearRetirement,
      activeRequests,
      completed,
      rejected,
      internalPlans,
      pendingActions,
      topPendingStatus,
      removalPending,
      needsReviewArchive,
      occupancyRate,
      companySummary,
      subsidiarySummary,
      allSubsidiaries,
      topPendingItems: pendingList.slice(0, 6)
    };
  }, [positions, currentUser, isCompanyScoped, canSeeInternalPlans, requestSnapshots]);

  const normalizedSubsidiaryQuery = normalizeFaSearch(subsidiarySearch);
  const filteredSubsidiarySummary = useMemo(() => {
    if (!normalizedSubsidiaryQuery) return metrics.subsidiarySummary;
    return metrics.subsidiarySummary.filter(row =>
      normalizeFaSearch(row.name).includes(normalizedSubsidiaryQuery)
    );
  }, [metrics.subsidiarySummary, normalizedSubsidiaryQuery]);

  const normalizedCompanyCardQuery = normalizeFaSearch(companyCardSearch);
  const isShowingDeputySubsidiaries =
    selectedMainCompany !== null || Boolean(normalizedCompanyCardQuery);

  const deputySubsidiaryTotalForCompany = useMemo(() => {
    if (!selectedMainCompany) return metrics.allSubsidiaries.length;
    return metrics.allSubsidiaries.filter(row => row.company === selectedMainCompany).length;
  }, [metrics.allSubsidiaries, selectedMainCompany]);

  const filteredDeputySubsidiaries = useMemo(() => {
    let list = selectedMainCompany
      ? metrics.allSubsidiaries.filter(row => row.company === selectedMainCompany)
      : metrics.allSubsidiaries;
    if (normalizedCompanyCardQuery) {
      list = list.filter(row => {
        const nameMatch = normalizeFaSearch(row.name).includes(normalizedCompanyCardQuery);
        if (nameMatch) return true;
        if (!selectedMainCompany) {
          const info = COMPANIES[row.company];
          return (
            normalizeFaSearch(info.shortName).includes(normalizedCompanyCardQuery) ||
            normalizeFaSearch(info.name).includes(normalizedCompanyCardQuery)
          );
        }
        return false;
      });
    }
    return list;
  }, [metrics.allSubsidiaries, selectedMainCompany, normalizedCompanyCardQuery]);

  const latestSync = lastUploadSyncReport || uploadSyncReports[0] || null;
  const todayFa = useMemo(() => getTodayPersianDate(), []);

  const activeRequestsSubtext = canSeeInternalPlans
    ? metrics.internalPlans > 0
      ? `${toPersianDigits(metrics.internalPlans)} برنامه درون‌شرکتی`
      : `${toPersianDigits(metrics.completed)} تکمیل جذب`
    : metrics.rejected > 0
    ? `${toPersianDigits(metrics.rejected)} مورد عدم تائید`
    : `${toPersianDigits(metrics.completed)} تکمیل جذب`;

  return (
    <div className="relative z-10 w-full flex-1 flex flex-col justify-between gap-7 p-5 sm:p-8 lg:p-10 text-[#152233]">
      {/* Top Workspace Content */}
      <div className="space-y-6 lg:space-y-7">
        {/* 1. User Identity, Scope & Quick Entry */}
        <section
          aria-label="هویت کاربر و دامنه دسترسی"
          className="flex flex-col xl:flex-row xl:items-end justify-between gap-5 border-b border-[#d5d2c9] pb-6"
        >
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] font-medium text-[#566474]">
              <span className="tabular-nums">{todayFa}</span>
            </div>

            <h2 className="text-xl sm:text-2xl lg:text-[26px] font-bold tracking-tight text-[#142233] leading-snug">
              {isDeputy
                ? 'نمای کلان سازمان و نیروی انسانی'
                : currentUser.company === 'HQ'
                ? 'نمای کلی سازمان و نیروی انسانی ستاد وزارت نفت'
                : 'نمای کلی سازمان و نیروی انسانی شرکت'}
            </h2>
          </div>

          {!isDirectorGeneral && metrics.pendingActions > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  openPositionsWithFilter(
                    metrics.topPendingStatus
                      ? { requestStatus: metrics.topPendingStatus }
                      : undefined
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-[#faf6ee] border border-[#c9a363]/70 text-[#7d5414] text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b5812e]"
              >
                <span className="tabular-nums">
                  بررسی {toPersianDigits(metrics.pendingActions)} مورد منتظر اقدام
                </span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}
        </section>

        {/* Active Submission Deadline / Closure Notice for Company Users */}
        {!isDeputy &&
          (!homeSubmissionAccess.allowed ||
            Boolean(homeSubmissionAccess.activeDeadline) ||
            homeSubmissionAccess.isOverride) && (
            <section
              aria-label="وضعیت مهلت ارسال درخواست‌ها"
              className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs ${
                !homeSubmissionAccess.allowed
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50/80 border-amber-200 text-amber-950'
              }`}
            >
              <Lock
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  !homeSubmissionAccess.allowed ? 'text-rose-600' : 'text-amber-700'
                }`}
              />
              <div className="space-y-0.5 leading-relaxed">
                <div className="font-bold">
                  {!homeSubmissionAccess.allowed
                    ? `ارسال و بارگذاری درخواست جذب بسته است (${homeSubmissionAccess.statusLabel})`
                    : `وضعیت ارسال درخواست جذب: ${homeSubmissionAccess.statusLabel}`}
                </div>
                {!homeSubmissionAccess.allowed && homeSubmissionAccess.reason && (
                  <p className="text-[11.5px] opacity-90">{homeSubmissionAccess.reason}</p>
                )}
              </div>
            </section>
          )}

        {/* 2. Live Actionable KPI & Inbox Strip (Single-Elevation Hairline Grid) */}
        <section aria-label="خلاصه وضعیت کارتابل و شاخص‌های کلیدی">
          <div className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#e6e2da] overflow-hidden">

            {/* Total Scoped Positions */}
            <button
              type="button"
              onClick={() => openPositionsWithFilter()}
              className="group p-4 sm:p-5 text-right hover:bg-[#faf8f4] transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b5812e]"
            >
              <span className="text-[11.5px] font-medium text-[#526070] flex items-center justify-between gap-2">
                <span>سمت‌های مصوب در محدوده</span>
                <ChevronLeft className="w-3.5 h-3.5 text-[#9aa3ae] group-hover:text-[#1b2e44] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
              </span>
              <span className="text-2xl sm:text-[26px] font-bold tabular-nums text-[#142233] leading-none">
                {toPersianDigits(metrics.total)}
              </span>
              <span className="text-[11px] text-[#667382] tabular-nums truncate">
                {toPersianDigits(metrics.occupancyRate)}٪ تکمیل تصدی ({toPersianDigits(metrics.occupied)} شاغل)
              </span>
            </button>

            {/* Vacant Positions */}
            <button
              type="button"
              onClick={() => openPositionsWithFilter({ occupancy: 'بلاتصدی' })}
              className="group p-4 sm:p-5 text-right hover:bg-[#faf8f4] transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b5812e]"
            >
              <span className="text-[11.5px] font-medium text-[#526070] flex items-center justify-between gap-2">
                <span>سمت‌های بلاتصدی</span>
                <ChevronLeft className="w-3.5 h-3.5 text-[#9aa3ae] group-hover:text-[#1b2e44] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
              </span>
              <span className="text-2xl sm:text-[26px] font-bold tabular-nums text-[#142233] leading-none">
                {toPersianDigits(metrics.vacant)}
              </span>
              <span className="text-[11px] text-[#667382] tabular-nums truncate">
                از مجموع {toPersianDigits(metrics.total)} سمت سازمانی
              </span>
            </button>

            {/* Active Recruitment Requests */}
            <button
              type="button"
              onClick={() => openPositionsWithFilter()}
              className="group p-4 sm:p-5 text-right hover:bg-[#faf8f4] transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b5812e]"
            >
              <span className="text-[11.5px] font-medium text-[#526070] flex items-center justify-between gap-2">
                <span>درخواست‌های فعال جذب</span>
                <ChevronLeft className="w-3.5 h-3.5 text-[#9aa3ae] group-hover:text-[#1b2e44] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
              </span>
              <span className="text-2xl sm:text-[26px] font-bold tabular-nums text-[#1c4b62] leading-none">
                {toPersianDigits(metrics.activeRequests)}
              </span>
              <span className="text-[11px] text-[#667382] tabular-nums truncate">
                {activeRequestsSubtext}
              </span>
            </button>

            {/* Near Retirement */}
            <button
              type="button"
              onClick={() => onSelectView('analytics')}
              className="group p-4 sm:p-5 text-right hover:bg-[#faf8f4] transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b5812e]"
            >
              <span className="text-[11.5px] font-medium text-[#526070] flex items-center justify-between gap-2">
                <span>در آستانه بازنشستگی</span>
                <ChevronLeft className="w-3.5 h-3.5 text-[#9aa3ae] group-hover:text-[#1b2e44] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
              </span>
              <span className="text-2xl sm:text-[26px] font-bold tabular-nums text-[#142233] leading-none">
                {toPersianDigits(metrics.nearRetirement)}
              </span>
              <span className="text-[11px] text-[#667382] truncate">
                مشاهده تحلیل در داشبورد
              </span>
            </button>
          </div>
        </section>

        {/* 3. Live Executive Workspace Data (replaces duplicate capability photo cards) */}
        <section
          aria-label={
            isDirectorGeneral
              ? 'خلاصه وضعیت شرکت‌های اصلی و ستاد'
              : isDeputy
              ? 'خلاصه وضعیت شرکت‌ها و درخواست‌های منتظر اقدام'
              : 'خلاصه وضعیت شرکت‌های فرعی و درخواست‌های منتظر اقدام'
          }
          className="flex flex-col gap-5"
        >
          {/* Company Breakdown Table — Deputy & Director General (inline drill-down to subsidiaries) */}
          {isDeputy && (
            <div className="w-full rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  {selectedMainCompany && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMainCompany(null);
                        setCompanyCardSearch('');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#d8d4cb] bg-[#faf8f4] hover:bg-[#f2efe8] text-[11px] font-semibold text-[#1b2e44] transition-colors cursor-pointer shrink-0"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>بازگشت</span>
                    </button>
                  )}
                  <h3 className="text-xs sm:text-[13px] font-bold text-[#142233] truncate">
                    {selectedMainCompany
                      ? `شرکت‌های فرعی و مدیریت‌های ${COMPANIES[selectedMainCompany].shortName}`
                      : 'خلاصه وضعیت شرکت‌های اصلی و ستاد'}
                  </h3>
                  {isShowingDeputySubsidiaries && (
                    <span className="text-[11px] text-[#5e6c7c] tabular-nums whitespace-nowrap shrink-0">
                      {normalizedCompanyCardQuery
                        ? `${toPersianDigits(filteredDeputySubsidiaries.length)} از ${toPersianDigits(deputySubsidiaryTotalForCompany)} واحد`
                        : `${toPersianDigits(filteredDeputySubsidiaries.length)} واحد`}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => onSelectView('recruitment_need_bank')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>بانک نیاز استخدامی</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <div className="relative flex-1 sm:flex-none sm:w-56 shrink-0">
                  <Search className="w-3.5 h-3.5 text-[#7c8794] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={companyCardSearch}
                    onChange={e => setCompanyCardSearch(e.target.value)}
                    placeholder={
                      selectedMainCompany
                        ? 'جستجوی شرکت فرعی...'
                        : 'جستجوی شرکت یا شرکت فرعی...'
                    }
                    aria-label="جستجوی شرکت یا شرکت فرعی"
                    className="w-full pr-8 pl-7 py-1.5 rounded-lg border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-[11.5px] text-[#152233] placeholder:text-[#8692a0] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35 focus:border-[#b5812e] transition-colors"
                  />
                  {companyCardSearch && (
                    <button
                      type="button"
                      onClick={() => setCompanyCardSearch('')}
                      aria-label="پاک کردن جستجو"
                      className="absolute left-2 top-1/2 -translate-y-1/2 text-[#7c8794] hover:text-[#142233] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  </div>
                </div>
              </div>

              {isShowingDeputySubsidiaries ? (
                filteredDeputySubsidiaries.length > 0 ? (
                  <div className="overflow-x-auto overflow-y-auto max-h-[380px] flex-1">
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-[#f8f6f2]">
                        <tr className="border-b border-[#ece8e1] text-[11px] font-semibold text-[#566474]">
                          <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">شرکت فرعی / مدیریت</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">تعداد سمت</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">تعداد شاغل</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">نرخ تصدی</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">بلاتصدی</th>
                          <th
                            className="py-2.5 px-4 sm:px-5 text-left leading-tight whitespace-nowrap"
                            title="سمت‌هایی که توسط معاون طرح و برنامه‌ریزی برای جذب مورد تائید قرار گرفته‌اند"
                          >
                            تعداد سمت مورد تائید جهت جذب
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efece6]">
                        {filteredDeputySubsidiaries.map(row => {
                          const rate =
                            row.total > 0 ? Math.round((row.occupied / row.total) * 100) : 0;
                          return (
                            <tr
                              key={`${row.company}::${row.name}`}
                              className="hover:bg-[#faf8f4] transition-colors duration-150"
                            >
                              <td className="py-2.5 px-4 sm:px-5 max-w-[420px]">
                                <div className="font-semibold text-[#152233] truncate" title={row.name}>
                                  {row.name}
                                </div>
                                {!selectedMainCompany && (
                                  <div className="text-[10.5px] text-[#6b7785] truncate mt-0.5">
                                    {COMPANIES[row.company].shortName}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.total)}
                              </td>
                              <td className="py-2.5 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.occupied)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <div className="hidden sm:block w-14 h-1.5 rounded-full bg-[#e8e4dc] overflow-hidden shrink-0">
                                    <div
                                      className="h-full rounded-full bg-[#1b2e44]"
                                      style={{ width: `${rate}%` }}
                                    />
                                  </div>
                                  <span className="text-[11.5px] text-[#435365] tabular-nums">
                                    {toPersianDigits(rate)}٪
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-[#435365] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.vacant)}
                              </td>
                              <td className="py-2.5 px-4 sm:px-5 tabular-nums whitespace-nowrap text-left">
                                <span
                                  className={
                                    row.finalApproved > 0
                                      ? 'font-bold text-emerald-700'
                                      : 'text-[#8c96a2]'
                                  }
                                >
                                  {toPersianDigits(row.finalApproved)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="flex-1 px-5 py-10 flex flex-col items-center justify-center text-center gap-1.5 text-xs text-[#5e6c7c]">
                    <p className="font-medium text-[#2c3d50]">
                      شرکت فرعی یا مدیریتی با این عبارت یافت نشد.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCompanyCardSearch('')}
                      className="text-[11px] font-semibold text-[#1c4b62] hover:text-[#142233] cursor-pointer mt-1"
                    >
                      پاک کردن جستجو
                    </button>
                  </div>
                )
              ) : (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#ece8e1] bg-[#f8f6f2] text-[11px] font-semibold text-[#566474]">
                        <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">شرکت / حوزه</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">سمت مصوب</th>
                        {isDirectorGeneral && (
                          <th className="py-2.5 px-3 whitespace-nowrap">دارای شاغل</th>
                        )}
                        <th className="py-2.5 px-3 whitespace-nowrap">نرخ تصدی</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">بلاتصدی</th>
                        <th
                          className="py-2.5 px-4 sm:px-5 text-left leading-tight whitespace-nowrap"
                          title="سمت‌هایی که توسط معاون طرح و برنامه‌ریزی برای جذب مورد تائید قرار گرفته‌اند"
                        >
                          تعداد سمت مورد تائید جهت جذب
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#efece6]">
                      {metrics.companySummary.map(row => {
                        const rate =
                          row.total > 0 ? Math.round((row.occupied / row.total) * 100) : 0;
                        return (
                          <tr
                            key={row.code}
                            onClick={() => {
                              setSelectedMainCompany(row.code);
                              setCompanyCardSearch('');
                            }}
                            tabIndex={0}
                            role="button"
                            title="مشاهده آمار شرکت‌های فرعی این شرکت"
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedMainCompany(row.code);
                                setCompanyCardSearch('');
                              }
                            }}
                            className="group hover:bg-[#faf8f4] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:bg-[#faf6ee]"
                          >
                            <td className="py-3 px-4 sm:px-5 font-semibold text-[#152233] whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span>{COMPANIES[row.code].shortName}</span>
                                <ChevronLeft className="w-3.5 h-3.5 text-[#9aa3ae] group-hover:text-[#9c6a1a] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
                              </span>
                            </td>
                            <td className="py-3 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                              {toPersianDigits(row.total)}
                            </td>
                            {isDirectorGeneral && (
                              <td className="py-3 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.occupied)}
                              </td>
                            )}
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className="hidden sm:block w-16 h-1.5 rounded-full bg-[#e8e4dc] overflow-hidden shrink-0">
                                  <div
                                    className="h-full rounded-full bg-[#1b2e44]"
                                    style={{ width: `${rate}%` }}
                                  />
                                </div>
                                <span className="text-[11.5px] text-[#435365] tabular-nums">
                                  {toPersianDigits(rate)}٪
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[#435365] tabular-nums whitespace-nowrap">
                              {toPersianDigits(row.vacant)}
                            </td>
                            <td className="py-3 px-4 sm:px-5 tabular-nums whitespace-nowrap text-left">
                              <span
                                className={
                                  row.finalApproved > 0
                                    ? 'font-bold text-emerald-700'
                                    : 'text-[#8c96a2]'
                                }
                              >
                                {toPersianDigits(row.finalApproved)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Subsidiary Companies / Managements Breakdown Table — Company & HQ Users */}
          {!isDeputy && (
            <div className="w-full rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
                  <h3 className="text-xs sm:text-[13px] font-bold text-[#142233] truncate">
                    خلاصه وضعیت شرکت‌های فرعی و مدیریت‌ها
                  </h3>
                  <span className="text-[11px] text-[#5e6c7c] tabular-nums whitespace-nowrap shrink-0">
                    {metrics.subsidiarySummary.length > 0
                      ? normalizedSubsidiaryQuery
                        ? `${toPersianDigits(filteredSubsidiarySummary.length)} از ${toPersianDigits(metrics.subsidiarySummary.length)} واحد`
                        : `${toPersianDigits(metrics.subsidiarySummary.length)} واحد`
                      : 'فاقد داده'}
                  </span>
                </div>

                {metrics.subsidiarySummary.length > 0 && (
                  <div className="relative w-full sm:w-56 shrink-0">
                    <Search className="w-3.5 h-3.5 text-[#7c8794] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={subsidiarySearch}
                      onChange={e => setSubsidiarySearch(e.target.value)}
                      placeholder="جستجوی شرکت فرعی..."
                      aria-label="جستجوی شرکت فرعی یا مدیریت"
                      className="w-full pr-8 pl-7 py-1.5 rounded-lg border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-[11.5px] text-[#152233] placeholder:text-[#8692a0] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35 focus:border-[#b5812e] transition-colors"
                    />
                    {subsidiarySearch && (
                      <button
                        type="button"
                        onClick={() => setSubsidiarySearch('')}
                        aria-label="پاک کردن جستجو"
                        className="absolute left-2 top-1/2 -translate-y-1/2 text-[#7c8794] hover:text-[#142233] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {metrics.subsidiarySummary.length > 0 ? (
                filteredSubsidiarySummary.length > 0 ? (
                  <div className="overflow-x-auto overflow-y-auto max-h-[380px] flex-1">
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-[#f8f6f2]">
                        <tr className="border-b border-[#ece8e1] text-[11px] font-semibold text-[#566474]">
                          <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">شرکت فرعی / مدیریت</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">تعداد سمت</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">تعداد شاغل</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">نرخ تصدی</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">بلاتصدی</th>
                          <th
                            className="py-2.5 px-4 sm:px-5 text-left leading-tight whitespace-nowrap"
                            title="سمت‌هایی که توسط معاون طرح و برنامه‌ریزی برای جذب مورد تائید قرار گرفته‌اند"
                          >
                            تعداد سمت مورد تائید جهت جذب
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efece6]">
                        {filteredSubsidiarySummary.map(row => {
                          const rate =
                            row.total > 0 ? Math.round((row.occupied / row.total) * 100) : 0;
                          return (
                            <tr
                              key={row.name}
                              className="hover:bg-[#faf8f4] transition-colors duration-150"
                            >
                              <td className="py-3 px-4 sm:px-5 font-semibold text-[#152233] max-w-[420px] truncate" title={row.name}>
                                {row.name}
                              </td>
                              <td className="py-3 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.total)}
                              </td>
                              <td className="py-3 px-3 text-[#2c3d50] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.occupied)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <div className="hidden sm:block w-14 h-1.5 rounded-full bg-[#e8e4dc] overflow-hidden shrink-0">
                                    <div
                                      className="h-full rounded-full bg-[#1b2e44]"
                                      style={{ width: `${rate}%` }}
                                    />
                                  </div>
                                  <span className="text-[11.5px] text-[#435365] tabular-nums">
                                    {toPersianDigits(rate)}٪
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-[#435365] tabular-nums whitespace-nowrap">
                                {toPersianDigits(row.vacant)}
                              </td>
                              <td className="py-3 px-4 sm:px-5 tabular-nums whitespace-nowrap text-left">
                                <span
                                  className={
                                    row.finalApproved > 0
                                      ? 'font-bold text-emerald-700'
                                      : 'text-[#8c96a2]'
                                  }
                                >
                                  {toPersianDigits(row.finalApproved)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="flex-1 px-5 py-10 flex flex-col items-center justify-center text-center gap-1.5 text-xs text-[#5e6c7c]">
                    <p className="font-medium text-[#2c3d50]">
                      شرکت فرعی یا مدیریتی با این عبارت یافت نشد.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubsidiarySearch('')}
                      className="text-[11px] font-semibold text-[#1c4b62] hover:text-[#142233] cursor-pointer mt-1"
                    >
                      نمایش همه واحدها
                    </button>
                  </div>
                )
              ) : (
                <div className="flex-1 px-5 py-10 flex flex-col items-center justify-center text-center gap-1.5 text-xs text-[#5e6c7c]">
                  <p className="font-medium text-[#2c3d50]">
                    اطلاعاتی برای شرکت‌های فرعی ثبت نشده است.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Actionable Pending Requests Queue — hidden for Director General (macro oversight role) */}
          {!isDirectorGeneral && (
            <div className="w-full rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] flex items-center justify-between gap-3">
                <h3 className="text-xs sm:text-[13px] font-bold text-[#142233]">
                  درخواست‌های منتظر اقدام شما
                </h3>
                {metrics.pendingActions > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openPositionsWithFilter(
                        metrics.topPendingStatus
                          ? { requestStatus: metrics.topPendingStatus }
                          : undefined
                      )
                    }
                    className="text-[11px] font-semibold text-[#1c4b62] hover:text-[#142233] transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                  >
                    مشاهده همه ({toPersianDigits(metrics.pendingActions)})
                  </button>
                )}
              </div>

              {metrics.topPendingItems.length > 0 ? (
                <ul className="divide-y divide-[#efece6] flex-1">
                  {metrics.topPendingItems.map(({ pos, isUrgent, isRemoval }) => (
                    <li
                      key={pos.id}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#faf8f4] transition-colors duration-150"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-[#152233] truncate">
                          {pos.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#5c6a79]">
                          <span>{COMPANIES[pos.company]?.shortName || pos.company}</span>
                          <span aria-hidden="true" className="text-[#c5c0b7]">·</span>
                          <span className="tabular-nums">{toPersianDigits(pos.positionNumber)}</span>
                          <span aria-hidden="true" className="text-[#c5c0b7]">·</span>
                          <span
                            className={
                              isRemoval
                                ? 'text-rose-700 font-semibold'
                                : isUrgent
                                ? 'text-[#9c6a1a] font-semibold'
                                : ''
                            }
                          >
                            {isRemoval ? 'درخواست حذف' : isUrgent ? 'فوری' : pos.requestStatus}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setRequestModalPosition(pos)}
                        className="shrink-0 px-3 py-1.5 rounded-lg border border-[#c9a363]/70 bg-[#faf6ee] hover:bg-[#f3ebdb] text-[#6f4b10] text-[11.5px] font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b5812e]"
                      >
                        بررسی
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex-1 px-5 py-10 flex flex-col items-center justify-center text-center gap-1.5 text-xs text-[#5e6c7c]">
                  <p className="font-medium text-[#2c3d50]">
                    در حال حاضر درخواستی منتظر اقدام شما نیست.
                  </p>
                  <p className="text-[11px] text-[#73808e]">
                    درخواست‌های ارجاع‌شده به کارتابل شما در این بخش نمایش داده می‌شوند.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* 4. Data Source Sync Status & Confidentiality Strip */}
      <div className="border-t border-[#d5d2c9] pt-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 text-[11.5px] text-[#4c5b6c]">
        {latestSync || metrics.needsReviewArchive > 0 || metrics.rejected > 0 ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
            <Database className="w-3.5 h-3.5 text-[#1c4b62] shrink-0" />
            {latestSync && (
              <>
                <span className="text-[#233447] font-medium">
                  آخرین به‌روزرسانی داده: <span className="tabular-nums">{latestSync.timestamp}</span>
                </span>
                {latestSync.fileName && (
                  <>
                    <span aria-hidden="true" className="text-[#b8b4aa]">·</span>
                    <span className="text-[#4c5b6c] truncate max-w-[220px]" title={latestSync.fileName}>
                      {latestSync.fileName}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-[#b8b4aa]">·</span>
                <span className="tabular-nums">
                  {toPersianDigits(latestSync.preservedCount)} درخواست حفظ‌شده
                </span>
              </>
            )}

            {metrics.needsReviewArchive > 0 && (
              <>
                {latestSync && <span aria-hidden="true" className="text-[#b8b4aa]">·</span>}
                <button
                  type="button"
                  onClick={() => openPositionsWithFilter()}
                  className="text-[#8c5d12] hover:text-[#6e480d] font-medium underline underline-offset-4 cursor-pointer tabular-nums"
                >
                  {toPersianDigits(metrics.needsReviewArchive)} مورد نیازمند بازبینی بایگانی
                </button>
              </>
            )}

            {metrics.rejected > 0 && (
              <>
                {(latestSync || metrics.needsReviewArchive > 0) && (
                  <span aria-hidden="true" className="text-[#b8b4aa]">·</span>
                )}
                <button
                  type="button"
                  onClick={() => openPositionsWithFilter({ requestStatus: 'عدم تائید' })}
                  className="text-rose-700 hover:text-rose-800 font-medium underline underline-offset-4 cursor-pointer tabular-nums"
                >
                  {toPersianDigits(metrics.rejected)} مورد عدم تائید جهت بازنگری
                </button>
              </>
            )}
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-start sm:items-center gap-2 text-[11px] text-[#5c6a79] shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-[#7c8794] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            محتوای این سامانه محرمانه و ویژه بهره‌برداری مجاز وزارت نفت است؛ ورود کاربران فعلاً بدون رمز عبور فعال است.
          </span>
        </div>
      </div>
    </div>
  );
};
