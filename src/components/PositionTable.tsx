import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  SendHorizontal, 
  CheckCircle, 
  Clock, 
  MapPin, 
  Building2, 
  Award, 
  GraduationCap, 
  Flame,
  Check,
  AlertTriangle,
  Briefcase,
  MoveHorizontal,
  Lock,
  Maximize2,
  Minimize2,
  ChevronRight,
  ChevronLeft,
  ChevronsRight,
  ChevronsLeft,
  XCircle,
  FileSpreadsheet,
  Pencil,
  PlusCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExportActionsMenu } from './ExportActionsMenu';
import { Position, COMPANIES, MISSING_DATA_LABEL } from '../types';
import { 
  toPersianDigits, 
  getOccupancyBadgeClass, 
  getRecruitmentPlanBadgeClass,
  getRequestStatusBadgeClass,
  getPriorityBadge,
  formatPositionGrade,
  getDecisionAuthority
} from '../utils/formatters';
import { buildPostTypeNameMap, formatPostTypeDisplayLabel, getPostTypeName } from '../utils/postTypeHelpers';
import { getAvailableApprovalAction, getBulkApprovalAction, getUserApprovalLevel, isSuperAdminUser } from '../utils/approvalWorkflow';
import {
  buildOrgUnitPositionCountMap,
  evaluateRecruitmentEligibility
} from '../utils/recruitmentEligibility';
import { getPositionRequestKey, isInternalPlanOnly } from '../utils/requestPersistence';
import { evaluateSubmissionAccess } from '../utils/submissionControl';
import { SavedRequestSnapshot } from '../types';

export const PositionTable: React.FC = () => {
  const { 
    positions,
    visiblePositions, 
    isUsingRealData,
    currentUser, 
    setRequestModalPosition, 
    setDetailModalPosition, 
    setEditModalPosition,
    setIsImportModalOpen,
    setIsBulkRequestImportModalOpen,
    requestSnapshots,
    filterSyncChange,
    setFilterSyncChange,
    updateRequestStatus,
    bulkApproveAndSendRequests,
    submissionControl
  } = useApp();

  const userApprovalLevel = getUserApprovalLevel(currentUser);
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isDeputy = userApprovalLevel === 'deputy' || currentUser.role === 'admin';
  const canBulkImportRequests = isDeputy || userApprovalLevel === 'planning_head';
  const requestSubmissionAccess = useMemo(
    () => evaluateSubmissionAccess(submissionControl, currentUser, 'request_submission'),
    [submissionControl, currentUser]
  );
  const canSeeInternalPlans =
    isDeputy || userApprovalLevel === 'hr_manager';
  const postTypeNameMap = useMemo(() => buildPostTypeNameMap(positions), [positions]);
  const orgUnitCounts = useMemo(
    () => buildOrgUnitPositionCountMap(positions),
    [positions]
  );

  const syncSnapshotByKey = useMemo(() => {
    const map = new Map<string, SavedRequestSnapshot>();
    for (let i = 0; i < requestSnapshots.length; i += 1) {
      const s = requestSnapshots[i];
      if (
        s.syncState === 'blocked_in_upload' ||
        s.syncState === 'details_changed' ||
        s.syncState === 'filled_after_request'
      ) {
        map.set(s.key, s);
      }
    }
    return map;
  }, [requestSnapshots]);

  const displayedPositions = useMemo(() => {
    if (filterSyncChange === 'ALL') return visiblePositions;
    return visiblePositions.filter(p => {
      const snap = syncSnapshotByKey.get(getPositionRequestKey(p.company, p.positionNumber));
      if (!snap) return false;
      if (filterSyncChange === 'ANY_CHANGED') return true;
      return snap.syncState === filterSyncChange;
    });
  }, [visiblePositions, filterSyncChange, syncSnapshotByKey]);

  // حالت نمایش در صفحه (پیش‌فرض کادر اسکرول برای ثابت ماندن سرستون‌ها)
  const [viewMode, setViewMode] = useState<'full' | 'scroll'>('scroll');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const totalItems = displayedPositions.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [displayedPositions]);

  const paginatedPositions = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return displayedPositions.slice(startIdx, startIdx + pageSize);
  }, [displayedPositions, safePage, pageSize]);

  const pageStartDisplay = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const pageEndDisplay = Math.min(safePage * pageSize, totalItems);

  // انتخاب گروهی درخواست‌های تائیدشده مرحله قبل برای تائید و ارسال یکجا
  const [selectedBulkIds, setSelectedBulkIds] = useState<Set<string>>(new Set());
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkSuccessMessage, setBulkSuccessMessage] = useState<string | null>(null);
  const selectAllPageCheckboxRef = useRef<HTMLInputElement>(null);

  const eligiblePositions = useMemo(
    () => displayedPositions.filter(p => getBulkApprovalAction(p, currentUser) !== null),
    [displayedPositions, currentUser]
  );

  const eligibleIdSet = useMemo(
    () => new Set(eligiblePositions.map(p => p.id)),
    [eligiblePositions]
  );

  const pageEligibleIds = useMemo(
    () => paginatedPositions.filter(p => eligibleIdSet.has(p.id)).map(p => p.id),
    [paginatedPositions, eligibleIdSet]
  );

  const validSelectedIds = useMemo(() => {
    const next: string[] = [];
    selectedBulkIds.forEach(id => {
      if (eligibleIdSet.has(id)) next.push(id);
    });
    return next;
  }, [selectedBulkIds, eligibleIdSet]);

  const allPageEligibleSelected =
    pageEligibleIds.length > 0 && pageEligibleIds.every(id => selectedBulkIds.has(id));
  const somePageEligibleSelected =
    pageEligibleIds.some(id => selectedBulkIds.has(id)) && !allPageEligibleSelected;
  const allFilteredEligibleSelected =
    eligiblePositions.length > 0 && validSelectedIds.length === eligiblePositions.length;
  const someFilteredEligibleSelected =
    validSelectedIds.length > 0 && !allFilteredEligibleSelected;

  useEffect(() => {
    setSelectedBulkIds(new Set());
    setShowBulkConfirm(false);
    setBulkNote('');
    setBulkSuccessMessage(null);
  }, [currentUser.personnelCode]);

  useEffect(() => {
    if (selectAllPageCheckboxRef.current) {
      selectAllPageCheckboxRef.current.indeterminate = someFilteredEligibleSelected;
    }
  }, [someFilteredEligibleSelected]);

  useEffect(() => {
    if (!bulkSuccessMessage) return;
    const timer = window.setTimeout(() => setBulkSuccessMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [bulkSuccessMessage]);

  const toggleBulkRow = (id: string) => {
    setSelectedBulkIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    setSelectedBulkIds(prev => {
      const next = new Set(prev);
      if (allPageEligibleSelected) {
        pageEligibleIds.forEach(id => next.delete(id));
      } else {
        pageEligibleIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    if (allFilteredEligibleSelected) {
      setSelectedBulkIds(new Set());
      setShowBulkConfirm(false);
    } else {
      setSelectedBulkIds(new Set(eligiblePositions.map(p => p.id)));
    }
  };

  const handleConfirmBulkApprove = () => {
    if (validSelectedIds.length === 0) return;
    const countToApprove = validSelectedIds.length;
    bulkApproveAndSendRequests(validSelectedIds, bulkNote);
    setSelectedBulkIds(new Set());
    setShowBulkConfirm(false);
    setBulkNote('');
    setBulkSuccessMessage(
      `${toPersianDigits(countToApprove)} درخواست با موفقیت تائید و به مرحله بعدی فرایند ارسال شد.`
    );
  };

  const bulkQueueLabel =
    userApprovalLevel === 'deputy'
      ? 'تائیدشده‌های مدیر منابع انسانی (آماده تائید نهایی)'
      : userApprovalLevel === 'hr_manager'
      ? 'تائیدشده‌های رئیس برنامه‌ریزی (آماده تائید مرحله دوم)'
      : 'درخواست‌های در انتظار تائید رئیس برنامه‌ریزی (مرحله اول)';

  const bulkNextStageLabel =
    userApprovalLevel === 'deputy'
      ? 'تائید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی'
      : userApprovalLevel === 'hr_manager'
      ? 'مرحله سوم (معاون طرح و برنامه‌ریزی نیروی انسانی)'
      : 'مرحله دوم (مدیر منابع انسانی شرکت)';

  // Horizontal Drag-to-Scroll implementation
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableCardRef = useRef<HTMLDivElement>(null);

  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(clamped);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const dragState = useRef({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    hasMoved: false,
  });

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only drag with primary (left) mouse button
    if (e.button !== 0) return;
    if (!scrollRef.current) return;

    dragState.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: scrollRef.current.scrollLeft,
      hasMoved: false,
    };

    const handleWindowMouseMove = (moveEvent: MouseEvent) => {
      if (!dragState.current.isDown || !scrollRef.current) return;
      const dx = moveEvent.clientX - dragState.current.startX;
      if (Math.abs(dx) > 3) {
        if (!dragState.current.hasMoved) {
          dragState.current.hasMoved = true;
          isDraggingRef.current = true;
          setIsDragging(true);
        }
        scrollRef.current.scrollLeft = dragState.current.scrollLeft - dx;
      }
    };

    const handleWindowMouseUp = () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      if (dragState.current.isDown) {
        dragState.current.isDown = false;
        setTimeout(() => {
          dragState.current.hasMoved = false;
          isDraggingRef.current = false;
          setIsDragging(false);
        }, 50);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (isDraggingRef.current || dragState.current.hasMoved) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  if (visiblePositions.length === 0) {
    const isRealEmpty = isUsingRealData && positions.length === 0;
    return (
      <div className="bg-white rounded-xl p-12 text-center border border-slate-200/90 shadow-sm space-y-3">
        <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center text-2xl">
          🔍
        </div>
        <h3 className="text-base font-bold text-slate-800">
          {isRealEmpty ? MISSING_DATA_LABEL : 'هیچ سمتی با این مشخصات یافت نشد'}
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {isRealEmpty
            ? 'در حال حاضر هیچ فایل اکسل داده‌های واقعی در سامانه بارگذاری نشده است. برای مشاهده و تحلیل، فایل اکسل سازمان و نیروی انسانی را بارگذاری کنید.'
            : 'لطفاً فیلترهای جستجو، وضعیت تصدی یا برنامه جذب را تغییر دهید.'}
        </p>
        {isRealEmpty && isDeputy && (
          <div>
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="px-4 py-2 bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
            >
              بارگذاری فایل اکسل واقعی
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={tableCardRef}
      data-export-managed="true"
      className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden"
    >
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* سمت راست: عنوان و تعداد سمت‌ها */}
        <div className="flex items-center flex-wrap gap-2 text-slate-700 font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>فهرست سمت‌های سازمانی</span>
          <span className="text-[11px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full border border-emerald-200 font-vazir-fd">
            {toPersianDigits(displayedPositions.length)} سمت
          </span>
          {totalItems > pageSize && (
            <span className="text-[11px] text-slate-500 font-vazir-fd">
              (نمایش {toPersianDigits(pageStartDisplay)} تا {toPersianDigits(pageEndDisplay)})
            </span>
          )}
        </div>

        {/* سمت چپ: بارگذاری گروهی درخواست، خروجی و انتخاب تعداد ردیف در هر صفحه */}
        <div className="flex items-center flex-wrap gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setEditModalPosition('NEW')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[#1b2e44] hover:bg-[#132233] text-white transition-colors cursor-pointer shadow-xs whitespace-nowrap"
              title="افزودن سمت سازمانی جدید توسط ادمین"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>افزودن سمت جدید</span>
            </button>
          )}
          {canBulkImportRequests && (
            <button
              type="button"
              onClick={() => setIsBulkRequestImportModalOpen(true)}
              title={
                !requestSubmissionAccess.allowed
                  ? requestSubmissionAccess.reason || 'بارگذاری گروهی درخواست جذب هم‌اکنون بسته است'
                  : 'بارگذاری گروهی درخواست جذب از فایل اکسل'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shadow-xs whitespace-nowrap ${
                !requestSubmissionAccess.allowed
                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
                  : 'bg-indigo-700 hover:bg-indigo-800 text-white'
              }`}
            >
              {!requestSubmissionAccess.allowed ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>
                {!requestSubmissionAccess.allowed
                  ? 'بارگذاری گروهی (بسته)'
                  : 'بارگذاری گروهی درخواست جذب'}
              </span>
            </button>
          )}
          <ExportActionsMenu
            title="فهرست سمت‌های سازمانی"
            subtitle={`تعداد کل: ${toPersianDigits(displayedPositions.length)} سمت`}
            targetRef={tableCardRef}
            hasExcel
            variant="light"
            size="xs"
            align="left"
          />
          <label className="text-[11px] text-slate-500 font-medium">تعداد در صفحه:</label>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              goToPage(1);
            }}
            className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 font-vazir-fd focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value={50}>{toPersianDigits(50)}</option>
            <option value={100}>{toPersianDigits(100)}</option>
            <option value={250}>{toPersianDigits(250)}</option>
            <option value={500}>{toPersianDigits(500)}</option>
          </select>
        </div>
      </div>

      {/* پیام فیلتر فعال مغایرت‌های به‌روزرسانی روزانه */}
      {filterSyncChange !== 'ALL' && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-950">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              فیلتر فعال مغایرت‌های اکسل روزانه:{' '}
              {filterSyncChange === 'blocked_in_upload'
                ? 'سمت‌های درخواست‌شده‌ای که بلوکه شده‌اند'
                : filterSyncChange === 'details_changed'
                ? 'سمت‌های درخواست‌شده‌ای که مشخصات آن‌ها تغییر کرده است'
                : filterSyncChange === 'filled_after_request'
                ? 'سمت‌های دارای شاغل شده پس از درخواست'
                : 'همه سمت‌های دارای تغییر در اکسل روزانه'}
              {' '}({toPersianDigits(displayedPositions.length)} سمت)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilterSyncChange('ALL')}
            className="px-2.5 py-1 rounded-lg bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 text-[11px] font-bold cursor-pointer"
          >
            نمایش همه سمت‌ها
          </button>
        </div>
      )}

      {/* پیام موفقیت تائید گروهی */}
      {bulkSuccessMessage && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bulkSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setBulkSuccessMessage(null)}
            className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* نوار عملیات تائید و ارسال گروهی */}
      {eligiblePositions.length > 0 && (
        <div className="bg-emerald-50/70 border-b border-emerald-200 px-4 py-2.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{bulkQueueLabel}:</span>
              </span>
              <span className="text-[11px] font-bold bg-white text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-vazir-fd">
                {toPersianDigits(eligiblePositions.length)} سمت
              </span>
              {validSelectedIds.length > 0 && (
                <span className="text-[11px] font-bold bg-emerald-700 text-white px-2.5 py-0.5 rounded-full font-vazir-fd">
                  {toPersianDigits(validSelectedIds.length)} مورد انتخاب شده
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-100 transition-colors cursor-pointer font-vazir-fd"
              >
                {allFilteredEligibleSelected
                  ? 'لغو انتخاب همه'
                  : `انتخاب همه (${toPersianDigits(eligiblePositions.length)})`}
              </button>
              {validSelectedIds.length > 0 && !allFilteredEligibleSelected && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBulkIds(new Set());
                    setShowBulkConfirm(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  پاک کردن انتخاب
                </button>
              )}
              <button
                type="button"
                disabled={validSelectedIds.length === 0}
                onClick={() => setShowBulkConfirm(prev => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors font-vazir-fd ${
                  validSelectedIds.length > 0
                    ? 'bg-emerald-700 hover:bg-emerald-600 text-white shadow-sm cursor-pointer'
                    : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                }`}
              >
                <SendHorizontal className="w-3.5 h-3.5" />
                <span>
                  {validSelectedIds.length > 0
                    ? `تائید و ارسال گروهی (${toPersianDigits(validSelectedIds.length)})`
                    : 'تائید و ارسال گروهی'}
                </span>
              </button>
            </div>
          </div>

          {showBulkConfirm && validSelectedIds.length > 0 && (
            <div className="p-3 rounded-xl bg-white border border-emerald-300 space-y-2.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 font-bold">
                <span>
                  آیا از تائید و ارسال{' '}
                  <strong className="font-vazir-fd text-emerald-700">
                    {toPersianDigits(validSelectedIds.length)}
                  </strong>{' '}
                  درخواست انتخاب‌شده به «{bulkNextStageLabel}» اطمینان دارید؟
                </span>
                <button
                  type="button"
                  onClick={() => setShowBulkConfirm(false)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  بستن
                </button>
              </div>
              <textarea
                rows={2}
                value={bulkNote}
                onChange={(e) => setBulkNote(e.target.value)}
                placeholder="توضیح یا هامش مشترک برای این گروه از درخواست‌ها (اختیاری)..."
                className="w-full py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs text-slate-800"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkConfirm(false)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  بازگشت
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkApprove}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[11px] font-bold text-white bg-emerald-700 hover:bg-emerald-600 shadow-xs cursor-pointer font-vazir-fd"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>تائید نهایی و ارسال {toPersianDigits(validSelectedIds.length)} درخواست</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div 
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onClickCapture={handleClickCapture}
        className={`w-full overflow-x-auto ${
          viewMode === 'full' 
            ? 'max-h-none overflow-y-visible' 
            : 'max-h-[calc(100vh-250px)] min-h-[420px] overflow-y-auto'
        } transition-all relative ${
          isDragging ? 'cursor-grabbing select-none' : ''
        }`}
        style={{ userSelect: isDragging ? 'none' : 'auto' }}
      >
        <table className="w-full text-right border-collapse text-xs table-auto">
          <thead className="sticky top-0 z-20 shadow-md">
            <tr className="bg-slate-900 text-slate-200 border-b border-slate-700 text-[11px] font-bold">
              {eligiblePositions.length > 0 && (
                <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-2.5 text-center w-10 border-b border-slate-700 shadow-xs">
                  <input
                    ref={selectAllPageCheckboxRef}
                    type="checkbox"
                    checked={allFilteredEligibleSelected}
                    disabled={eligiblePositions.length === 0}
                    onChange={handleSelectAllFiltered}
                    title={
                      allFilteredEligibleSelected
                        ? 'لغو انتخاب همه موارد قابل تائید'
                        : `انتخاب همه ${toPersianDigits(eligiblePositions.length)} مورد قابل تائید در تمام صفحات`
                    }
                    className="w-4 h-4 rounded border-slate-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed accent-emerald-600"
                  />
                </th>
              )}
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-3 min-w-[170px] w-[22%] border-b border-slate-700 shadow-xs">عنوان و شماره سمت</th>
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-1.5 text-center min-w-[48px] w-[6%] whitespace-nowrap border-b border-slate-700 shadow-xs">پایه</th>
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-3 min-w-[190px] w-[25%] border-b border-slate-700 shadow-xs">سطوح سازمانی</th>
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-2.5 min-w-[130px] w-[13%] border-b border-slate-700 shadow-xs">برنامه جذب و مرجع تصمیم‌گیری</th>
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-2.5 text-center min-w-[105px] w-[10%] border-b border-slate-700 shadow-xs">وضعیت درخواست</th>
              <th className="sticky top-0 z-20 bg-slate-900 py-3.5 px-2.5 text-center min-w-[115px] w-[11%] border-b border-slate-700 shadow-xs">برنامه‌های تامین نیروی انسانی</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedPositions.map((pos) => {
              const comp = COMPANIES[pos.company];
              const occupancyBadge = getOccupancyBadgeClass(pos.occupancyStatus);
              const planBadge = getRecruitmentPlanBadgeClass(pos.recruitmentPlan);
              const statusBadge = getRequestStatusBadgeClass(pos.requestStatus);
              const priorityBadge = getPriorityBadge(pos.requestPriority);
              const isVacant = pos.occupancyStatus === 'بلاتصدی';
              const isOccupied = pos.occupancyStatus === 'دارای شاغل';
              const isBulkEligible = eligibleIdSet.has(pos.id);
              const isBulkSelected = isBulkEligible && selectedBulkIds.has(pos.id);
              const rowEligibility = evaluateRecruitmentEligibility(pos, orgUnitCounts);
              const isInternalArchived = canSeeInternalPlans && isInternalPlanOnly(pos);
              const syncSnap = syncSnapshotByKey.get(getPositionRequestKey(pos.company, pos.positionNumber));

              return (
                <tr key={pos.id} className={`hover:bg-slate-50/90 transition-colors ${
                    isBulkSelected ? 'bg-emerald-50/80' : isVacant ? 'bg-emerald-50/20' : ''
                  }`}>
                    {eligiblePositions.length > 0 && (
                      <td className="py-3 px-2.5 text-center align-middle">
                        <input
                          type="checkbox"
                          checked={isBulkSelected}
                          disabled={!isBulkEligible}
                          onChange={() => {
                            if (!isBulkEligible) return;
                            toggleBulkRow(pos.id);
                          }}
                          title={
                            isBulkEligible
                              ? 'انتخاب این سمت برای تائید و ارسال گروهی'
                              : 'این سمت در مرحله فعلی قابل تائید گروهی توسط شما نیست'
                          }
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed accent-emerald-600"
                        />
                      </td>
                    )}
                    {/* عنوان و شماره سمت (شماره سمت در قسمت بالای عنوان قرار دارد) */}
                    <td className="py-3 px-3">
                      <div className="flex flex-col items-start gap-1">
                        {/* شماره سمت */}
                        <div className="relative inline-block group">
                          <span 
                            className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-xs font-bold font-vazir-fd whitespace-nowrap transition-all shadow-xs cursor-help select-none ${
                              isVacant 
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200 hover:border-emerald-400' 
                                : isOccupied
                                ? 'bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-200 hover:border-rose-400'
                                : 'bg-slate-100 text-slate-700 border border-slate-300'
                            }`}
                            title={`وضعیت تصدی: ${pos.occupancyStatus || MISSING_DATA_LABEL}${pos.occupantName ? ` (شاغل: ${pos.occupantName})` : ''}`}
                          >
                            {pos.positionNumber ? toPersianDigits(pos.positionNumber) : MISSING_DATA_LABEL}
                          </span>
                          
                          {/* تولتیپ شناور سریع هنگام بردن موس روی شماره سمت */}
                          <div className="pointer-events-none absolute bottom-full mb-1.5 right-0 hidden group-hover:flex flex-col items-start z-40 whitespace-nowrap drop-shadow-md">
                            <div className="bg-slate-900 text-white text-[11px] py-1.5 px-3 rounded-lg border border-slate-700 text-right font-normal">
                              <span className="font-bold block text-amber-300">
                                وضعیت تصدی: {occupancyBadge.label}
                              </span>
                              {pos.occupantName && (
                                <span className="text-slate-300 text-[10px] block mt-0.5 max-w-[200px] truncate">
                                  شاغل: {pos.occupantName}
                                </span>
                              )}
                              {pos.occupantGender && (
                                <span className="text-sky-300 text-[10px] block mt-0.5">
                                  جنسیت شاغل: {pos.occupantGender}
                                </span>
                              )}
                              {pos.postType && (
                                <span className="text-purple-300 text-[10px] block mt-0.5">
                                  نوع سمت: {formatPostTypeDisplayLabel(pos.postType, getPostTypeName(pos.postType, postTypeNameMap, pos.postTypeName))}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-300 block mt-0.5">
                                {pos.isOrgStructureBlocked ? '🔒 بلوکه ساختار سازمانی' : '🔓 ساختار غیر بلوکه'}
                              </span>
                            </div>
                            <div className="w-2 h-2 -mt-1 mr-3 bg-slate-900 rotate-45 border-r border-b border-slate-700" />
                          </div>
                        </div>

                        {/* عنوان سمت و نشان‌های وضعیت */}
                        <div className="flex items-center flex-wrap gap-1.5">
                          <div className="relative inline-block group/title">
                            <span 
                              onClick={() => setDetailModalPosition(pos)}
                              className="font-bold text-slate-900 hover:text-emerald-700 cursor-pointer transition-colors duration-150 inline-block border-b border-dashed border-slate-300 hover:border-emerald-600 pb-0.5"
                            >
                              {pos.title || MISSING_DATA_LABEL}
                            </span>

                            {/* تولتیپ شکیل برای نمایش سمت سرپرست */}
                            {pos.supervisorTitle && (
                              <div className="pointer-events-none absolute bottom-full mb-2 right-0 hidden group-hover/title:flex flex-col z-50 whitespace-nowrap drop-shadow-md">
                                <div className="bg-amber-50/95 backdrop-blur-xs text-slate-800 border border-amber-200/90 rounded-xl px-3 py-2 shadow-lg text-right min-w-[210px] max-w-sm">
                                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-800 border-b border-amber-200/70 pb-1 mb-1">
                                    <span className="text-amber-600 text-xs">👔</span>
                                    <span>سمت سرپرست مستقیم:</span>
                                  </div>
                                  <div className="text-xs font-bold text-slate-900 leading-normal">
                                    {pos.supervisorTitle}
                                  </div>
                                </div>
                                <div className="w-2.5 h-2.5 -mt-1.5 mr-4 bg-amber-50/95 rotate-45 border-r border-b border-amber-200/90" />
                              </div>
                            )}
                          </div>

                          {pos.isOrgStructureBlocked ? (
                            <span className="text-[10px] bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1" title="بلوکه ساختار سازمانی - ثبت درخواست جذب مسدود است">
                              <Lock className="w-2.5 h-2.5 text-rose-600" />
                              <span>بلوکه ساختار</span>
                            </span>
                          ) : !rowEligibility.allowed && rowEligibility.shortBadge ? (
                            <span
                              className="text-[10px] bg-amber-50 text-amber-800 border border-amber-300 px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1 cursor-help"
                              title={rowEligibility.reason}
                            >
                              <Lock className="w-2.5 h-2.5 text-amber-600" />
                              <span>{rowEligibility.shortBadge}</span>
                            </span>
                          ) : rowEligibility.isSoloExceptionApplied ? (
                            <span
                              className="text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded font-semibold inline-flex items-center gap-1 cursor-help"
                              title={rowEligibility.reason}
                            >
                              <CheckCircle className="w-2.5 h-2.5 text-emerald-600" />
                              <span>تک‌سمت (مجاز)</span>
                            </span>
                          ) : null}

                          {syncSnap && syncSnap.syncState === 'blocked_in_upload' && (
                            <span
                              className="text-[10px] bg-rose-700 text-white px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1 cursor-help"
                              title={syncSnap.syncNote || 'این سمت در فایل روزانه جدید بلوکه شده است'}
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>بلوکه در اکسل جدید</span>
                            </span>
                          )}

                          {syncSnap && syncSnap.syncState === 'details_changed' && (
                            <span
                              className="text-[10px] bg-sky-100 text-sky-900 border border-sky-300 px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1 cursor-help"
                              title={
                                (syncSnap.changedFields || [])
                                  .map(c => `${c.label}: «${c.before}» ← «${c.after}»`)
                                  .join(' | ') || syncSnap.syncNote
                              }
                            >
                              <AlertTriangle className="w-2.5 h-2.5 text-sky-700" />
                              <span>تغییر در اکسل جدید</span>
                            </span>
                          )}

                          {pos.requestPriority === 'فوری' && (
                            <span className="text-[10px] bg-rose-600 text-white px-1.5 py-0.2 rounded font-medium shadow-2xs">
                              فوری
                            </span>
                          )}

                          {pos.wasRejectedByDeputy && (
                            <div className="relative inline-block group/deputy-reject">
                              <span className="text-[10px] bg-rose-50 text-rose-800 border border-rose-300 px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1 cursor-help">
                                <XCircle className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                                <span>سابقه عدم تائید معاون</span>
                              </span>
                              <div className="pointer-events-none absolute bottom-full mb-2 right-0 hidden group-hover/deputy-reject:flex flex-col z-50 drop-shadow-md">
                                <div className="bg-rose-950 text-white border border-rose-800 rounded-xl px-3 py-2 shadow-lg text-right min-w-[230px] max-w-xs whitespace-normal">
                                  <div className="text-[10px] font-bold text-rose-200 border-b border-rose-800 pb-1 mb-1">
                                    سابقه عدم تائید معاون برنامه‌ریزی
                                    {pos.deputyRejectionDate ? ` (${toPersianDigits(pos.deputyRejectionDate)})` : ''}
                                  </div>
                                  {pos.deputyRejectedByName && (
                                    <div className="text-[10px] text-rose-200/90 mb-1">
                                      ثبت‌شده توسط: {pos.deputyRejectedByName}
                                    </div>
                                  )}
                                  <div className="text-[11px] font-medium text-white leading-relaxed">
                                    دلیل: {pos.deputyRejectionReason || 'دلیلی ثبت نشده است'}
                                  </div>
                                  {pos.resubmissionJustification && (
                                    <div className="text-[10px] text-amber-200 border-t border-rose-800/80 pt-1 mt-1 leading-relaxed">
                                      توضیحات شروع مجدد{pos.resubmissionDate ? ` (${toPersianDigits(pos.resubmissionDate)})` : ''}: {pos.resubmissionJustification}
                                    </div>
                                  )}
                                </div>
                                <div className="w-2.5 h-2.5 -mt-1.5 mr-4 bg-rose-950 rotate-45 border-r border-b border-rose-800" />
                              </div>
                            </div>
                          )}

                          {pos.requestStatus !== 'درخواست حذف از نیاز جذب' && pos.removalRequestOutcome && (
                            <div className="relative inline-block group/removal-outcome">
                              <span
                                className={`text-[10px] px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-1 cursor-help border ${
                                  pos.removalRequestOutcome === 'approved'
                                    ? 'bg-teal-50 text-teal-800 border-teal-300'
                                    : 'bg-orange-50 text-orange-900 border-orange-300'
                                }`}
                              >
                                {pos.removalRequestOutcome === 'approved' ? (
                                  <CheckCircle className="w-2.5 h-2.5 text-teal-600 shrink-0" />
                                ) : (
                                  <XCircle className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                                )}
                                <span>
                                  {pos.removalRequestOutcome === 'approved'
                                    ? 'حذف شرکت تائید شده'
                                    : 'حذف شرکت رد شده'}
                                </span>
                              </span>
                              <div className="pointer-events-none absolute bottom-full mb-2 right-0 hidden group-hover/removal-outcome:flex flex-col z-50 drop-shadow-md">
                                <div
                                  className={`text-white border rounded-xl px-3 py-2 shadow-lg text-right min-w-[240px] max-w-xs whitespace-normal ${
                                    pos.removalRequestOutcome === 'approved'
                                      ? 'bg-teal-950 border-teal-800'
                                      : 'bg-slate-900 border-orange-700'
                                  }`}
                                >
                                  <div className="text-[10px] font-bold text-slate-200 border-b border-white/15 pb-1 mb-1">
                                    {pos.removalRequestOutcome === 'approved'
                                      ? 'درخواست حذف شرکت تائید شد'
                                      : 'درخواست حذف شرکت تائید نشد (ابقا)'}
                                    {pos.removalDecisionDate ? ` (${toPersianDigits(pos.removalDecisionDate)})` : ''}
                                  </div>
                                  {pos.removalDecidedByName && (
                                    <div className="text-[10px] text-slate-300 mb-1">
                                      تصمیم‌گیرنده: {pos.removalDecidedByName}
                                    </div>
                                  )}
                                  {pos.removalRequestReasonHistory && (
                                    <div className="text-[10px] text-slate-200 mb-1 leading-relaxed">
                                      دلیل درخواست شرکت: {pos.removalRequestReasonHistory}
                                    </div>
                                  )}
                                  {(pos.removalDecisionNote || pos.removalRequestOutcome === 'rejected') && (
                                    <div className="text-[11px] font-medium text-white leading-relaxed">
                                      {pos.removalRequestOutcome === 'approved' ? 'توضیح معاون: ' : 'دلیل عدم تائید معاون: '}
                                      {pos.removalDecisionNote || 'توضیحی ثبت نشده است'}
                                    </div>
                                  )}
                                </div>
                                <div
                                  className={`w-2.5 h-2.5 -mt-1.5 mr-4 rotate-45 border-r border-b ${
                                    pos.removalRequestOutcome === 'approved'
                                      ? 'bg-teal-950 border-teal-800'
                                      : 'bg-slate-900 border-orange-700'
                                  }`}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* اطلاعات موقعیت مکانی */}
                        <div className="text-[10px] text-slate-400 flex items-center flex-wrap gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          {!pos.province && !pos.regionName && !pos.location ? (
                            <span className="text-slate-400">{MISSING_DATA_LABEL}</span>
                          ) : (
                            <>
                              {pos.province && (
                                <span className="text-emerald-800 font-semibold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                  استان {pos.province}
                                </span>
                              )}
                              {pos.regionName && (
                                <span className="text-blue-800 font-semibold bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200" title={`کد منطقه: ${pos.regionCode}`}>
                                  منطقه {pos.regionName} ({toPersianDigits(pos.regionCode || '')})
                                </span>
                              )}
                              <span>{pos.location || MISSING_DATA_LABEL}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* پایه سمت */}
                    <td className="py-3 px-2 text-center font-vazir-fd font-bold text-slate-800 whitespace-nowrap">
                      <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700 border border-slate-200">
                        {(() => {
                          const raw = (pos.grade || '').trim();
                          if (
                            !raw ||
                            raw === '-' ||
                            raw === '—' ||
                            raw === '–' ||
                            raw === 'نامشخص' ||
                            raw === 'فاقد اطلاعات' ||
                            raw === MISSING_DATA_LABEL ||
                            raw === 'بدون پایه' ||
                            raw === 'فاقد پایه'
                          ) {
                            return 'بدون پایه';
                          }
                          const formatted = formatPositionGrade(pos.grade);
                          return formatted === MISSING_DATA_LABEL ? 'بدون پایه' : formatted;
                        })()}
                      </span>
                    </td>

                    {/* شرکت و تمام ۵ مرحله سلسله‌مراتب سازمانی */}
                    <td className="py-3 px-3">
                      <div className="flex flex-col gap-1 text-[11px] text-right min-w-[210px] max-w-[270px]">
                        {/* سطح ۱: شرکت / ستاد - فقط برای معاون برنامه‌ریزی نمایش داده می‌شود و برای کاربران شرکت‌ها مخفی است */}
                        {isDeputy && (
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded border shadow-2xs ${comp.bgLight} ${comp.color}`}>
                              {pos.companyName || comp.shortName}
                            </span>
                          </div>
                        )}

                        {/* مراحل ۲ تا ۵ سلسله‌مراتب سازمانی صنعت نفت (فقط نمایش لایه‌های دارای مقدار) */}
                        {(() => {
                          const hasVal = (v?: string | null) => {
                            const t = (v || '').trim();
                            return Boolean(t && t !== '-' && t !== '—' && t !== '–' && t !== MISSING_DATA_LABEL && t !== 'فاقد اطلاعات' && t !== 'نامشخص');
                          };
                          const mgmtText = hasVal(pos.management)
                            ? `${hasVal(pos.managementCode) ? `کد ${toPersianDigits(pos.managementCode)} — ` : ''}${pos.management}`
                            : hasVal(pos.managementCode)
                              ? `کد ${toPersianDigits(pos.managementCode)}`
                              : '';
                          const orgText = hasVal(pos.organization)
                            ? `${hasVal(pos.organizationCode) ? `کد ${toPersianDigits(pos.organizationCode)} — ` : ''}${pos.organization}`
                            : hasVal(pos.organizationCode)
                              ? `کد ${toPersianDigits(pos.organizationCode)}`
                              : '';
                          const subOrgText = hasVal(pos.subOrganization)
                            ? `${hasVal(pos.subOrganizationCode) ? `کد ${toPersianDigits(pos.subOrganizationCode)} — ` : ''}${pos.subOrganization}`
                            : hasVal(pos.subOrganizationCode)
                              ? `کد ${toPersianDigits(pos.subOrganizationCode)}`
                              : '';
                          const layer5Text = hasVal(pos.layer5) ? pos.layer5 : '';

                          if (!mgmtText && !orgText && !subOrgText && !layer5Text) {
                            return null;
                          }

                          return (
                            <div className="bg-slate-50/90 p-1.5 rounded-lg border border-slate-200/90 space-y-0.5 text-[10px] leading-tight">
                              {mgmtText && (
                                <div
                                  className="flex items-center gap-1"
                                  title={`سطح ۲ (مدیریت / شرکت فرعی): ${mgmtText}`}
                                >
                                  <span className="text-slate-400 font-medium shrink-0">مدیریت:</span>
                                  <span className="truncate font-semibold text-slate-800">
                                    {mgmtText}
                                  </span>
                                </div>
                              )}

                              {orgText && (
                                <div
                                  className="flex items-center gap-1"
                                  title={`سطح ۳ (سازمان / منطقه): ${orgText}`}
                                >
                                  <span className="text-slate-400 font-medium shrink-0">سازمان:</span>
                                  <span className="truncate text-slate-700">
                                    {orgText}
                                  </span>
                                </div>
                              )}

                              {subOrgText && (
                                <div
                                  className="flex items-center gap-1"
                                  title={`سطح ۴ (سازمان فرعی / اداره): ${subOrgText}`}
                                >
                                  <span className="text-slate-400 font-medium shrink-0">اداره:</span>
                                  <span className="truncate text-slate-700">
                                    {subOrgText}
                                  </span>
                                </div>
                              )}

                              {layer5Text && (
                                <div
                                  className="flex items-center gap-1"
                                  title={`سطح ۵ (اداره/ واحد): ${layer5Text}`}
                                >
                                  <span className="text-slate-400 font-medium shrink-0">اداره/ واحد:</span>
                                  <span className="truncate font-semibold text-emerald-800">
                                    {layer5Text}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </td>

                    {/* برنامه جذب و مرجع تصمیم‌گیری */}
                    <td className="py-3 px-3">
                      {pos.isOrgStructureBlocked ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                          <Lock className="w-3 h-3 text-rose-600 shrink-0" />
                          <span>فاقد امکان جذب (بلوکه ساختار)</span>
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {pos.recruitmentPlans && pos.recruitmentPlans.length > 0 ? (
                            <div className="flex flex-col gap-1">
                              {pos.recruitmentPlans.map((pl, pIdx) => {
                                const bCls = getRecruitmentPlanBadgeClass(pl);
                                return (
                                  <span key={pIdx} className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${bCls.bg} border-slate-200 truncate`} title={pl}>
                                    {pl}
                                  </span>
                                );
                              })}
                            </div>
                          ) : pos.recruitmentPlan ? (
                            <span className={`inline-block text-[11px] font-semibold px-2 py-1 rounded-lg border ${planBadge.bg} border-slate-200`}>
                              {pos.recruitmentPlan}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">{MISSING_DATA_LABEL}</span>
                          )}

                          {/* مرجع تصمیم‌گیری */}
                          {(() => {
                            const decision = getDecisionAuthority(pos);
                            return (
                              <div className="flex items-center gap-1 text-[10px] mt-0.5 pt-1 border-t border-slate-200/60 font-semibold">
                                <span className={`px-1.5 py-0.5 rounded border ${decision.badgeClass}`}>
                                  {decision.authority}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </td>

                    {/* وضعیت درخواست جذب */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {pos.isOrgStructureBlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded-lg">
                          <Lock className="w-3 h-3 text-rose-600 shrink-0" />
                          <span>غیرفعال (بلوکه ساختار)</span>
                        </span>
                      ) : isInternalArchived ? (
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200"
                            title="برنامه درون‌شرکتی ذخیره‌شده در آرشیو — خارج از فرایند سه‌مرحله‌ای جذب"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                            <span>برنامه درون‌شرکتی</span>
                          </span>
                          <span className="text-[9.5px] text-indigo-600 font-medium">
                            خارج از فرایند جذب
                          </span>
                          {pos.requestDate && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              تاریخ: {toPersianDigits(pos.requestDate)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusBadge.bg}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                            <span>{pos.requestStatus}</span>
                          </span>
                          {pos.requestDate && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              تاریخ: {toPersianDigits(pos.requestDate)}
                            </span>
                          )}
                          {pos.wasRejectedByDeputy && pos.requestStatus !== 'عدم تائید' && (
                            <span
                              className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded-full"
                              title={`دلیل عدم تائید قبلی معاون: ${pos.deputyRejectionReason || 'دلیلی ثبت نشده است'}`}
                            >
                              <XCircle className="w-2.5 h-2.5 shrink-0" />
                              <span>
                                {pos.requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی'
                                  ? 'برگشت به مرحله اول (عدم تائید معاون)'
                                  : 'ورود مجدد پس از عدم تائید معاون'}
                              </span>
                            </span>
                          )}
                          {pos.requestStatus !== 'درخواست حذف از نیاز جذب' && pos.removalRequestOutcome && (
                            <span
                              className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full border ${
                                pos.removalRequestOutcome === 'approved'
                                  ? 'text-teal-800 bg-teal-50 border-teal-200'
                                  : 'text-orange-900 bg-orange-50 border-orange-200'
                              }`}
                              title={
                                pos.removalRequestOutcome === 'approved'
                                  ? `درخواست حذف از نیاز جذب تائید شد${pos.removalDecisionNote ? ` — توضیح معاون: ${pos.removalDecisionNote}` : ''}`
                                  : `درخواست حذف از نیاز جذب تائید نشد${pos.removalDecisionNote ? ` — دلیل معاون: ${pos.removalDecisionNote}` : ''}`
                              }
                            >
                              {pos.removalRequestOutcome === 'approved' ? (
                                <CheckCircle className="w-2.5 h-2.5 text-teal-600 shrink-0" />
                              ) : (
                                <XCircle className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                              )}
                              <span>
                                {pos.removalRequestOutcome === 'approved'
                                  ? 'درخواست حذف شرکت تائید شده'
                                  : 'درخواست حذف شرکت رد شده'}
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* اقدامات و ثبت جذب */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        
                        {/* ثبت یا ویرایش درخواست جذب (For Manager & Admin) */}
                        {pos.isOrgStructureBlocked && !isSuperAdmin ? (
                          <button
                            disabled
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 text-slate-400 border border-slate-300 cursor-not-allowed shadow-none"
                            title="این سمت توسط ساختار سازمانی بلوکه شده است و امکان ثبت درخواست جذب برای آن وجود ندارد"
                          >
                            <Lock className="w-3 h-3 text-rose-500" />
                            <span>بلوکه سازمانی</span>
                          </button>
                        ) : !rowEligibility.allowed && !isSuperAdmin ? (
                          <button
                            onClick={() => setRequestModalPosition(pos)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition-colors shadow-2xs cursor-pointer"
                            title={rowEligibility.reason || 'ثبت درخواست جذب از چهار شیوه اصلی برای این سمت مجاز نیست'}
                          >
                            <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>محدودیت جذب</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => setRequestModalPosition(pos)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 transition-colors shadow-sm cursor-pointer"
                            title="ثبت یا به‌روزرسانی درخواست جذب"
                          >
                            <SendHorizontal className="w-3 h-3" />
                            <span>{pos.requestStatus === 'بدون درخواست' ? 'درخواست جذب' : 'ویرایش درخواست'}</span>
                          </button>
                        )}

                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => setEditModalPosition(pos)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition-colors cursor-pointer"
                            title="ویرایش کامل اطلاعات سمت یا حذف توسط ادمین"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>ویرایش</span>
                          </button>
                        )}



                        {/* Role-based 3-stage Approval Action */}
                        {(() => {
                          const approvalAction = getAvailableApprovalAction(pos, currentUser);
                          if (!approvalAction) return null;
                          return (
                            <button
                              onClick={() =>
                                updateRequestStatus(pos.id, approvalAction.nextStatus, approvalAction.historyNote)
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors border border-emerald-300 shadow-2xs"
                              title={approvalAction.tooltip}
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>{approvalAction.shortLabel}</span>
                            </button>
                          );
                        })()}
                      </div>
                    </td>

                  </tr>


              );
            })}
          </tbody>
        </table>
      </div>

      {/* Table Footer & Pagination */}
      <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex flex-col lg:flex-row items-center justify-between text-xs text-slate-500 gap-3">
        <div className="flex items-center flex-wrap gap-2.5">
          <div className="font-vazir-fd">
            نمایش{' '}
            <strong className="font-bold text-slate-800">
              {toPersianDigits(pageStartDisplay)} تا {toPersianDigits(pageEndDisplay)}
            </strong>{' '}
            از{' '}
            <strong className="font-bold text-slate-800">
              {toPersianDigits(visiblePositions.length)}
            </strong>{' '}
            سمت سازمانی
          </div>
          <span className="text-[11px] bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full border border-emerald-200 font-semibold inline-flex items-center gap-1 font-vazir-fd">
            <span>صفحه {toPersianDigits(safePage)} از {toPersianDigits(totalPages)}</span>
          </span>
        </div>

        {/* کنترل‌های صفحه‌بندی */}
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5 font-vazir-fd">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => goToPage(1)}
              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="صفحه اول"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => goToPage(safePage - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>قبلی</span>
            </button>
            <span className="px-2.5 py-1 text-[11px] font-bold text-slate-800 bg-white border border-slate-200 rounded-lg">
              {toPersianDigits(safePage)} / {toPersianDigits(totalPages)}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(safePage + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold cursor-pointer"
            >
              <span>بعدی</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(totalPages)}
              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="صفحه آخر"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* راهنمای رنگ‌ها */}
        <div className="flex items-center flex-wrap gap-3 text-[11px]">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
            <span>شماره سمت سبز: بلاتصدی</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
            <span>شماره سمت قرمز: دارای شاغل</span>
          </span>
          <span className="flex items-center gap-1.5 text-rose-700 font-medium">
            <Lock className="w-3 h-3" />
            <span>بلوکه ساختار سازمانی</span>
          </span>
        </div>
      </div>
    </div>
  );
};
