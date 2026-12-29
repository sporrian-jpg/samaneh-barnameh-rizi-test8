import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  Download,
  History,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ArchiveRecordKind, COMPANIES, RequestSyncState } from '../types';
import { matchesNormalizedSearch, toPersianDigits } from '../utils/formatters';
import {
  exportRequestSnapshotsCsv,
  getPositionPlansList,
  getSnapshotRecordKind
} from '../utils/requestPersistence';
import { canUserAccessCompany, getUserApprovalLevel } from '../utils/approvalWorkflow';

export const RequestArchiveBanner: React.FC = () => {
  const {
    currentUser,
    requestSnapshots,
    uploadSyncReports,
    lastUploadSyncReport,
    dismissLastUploadSyncReport,
    resolveArchivedRequest,
    setFilterSyncChange
  } = useApp();

  const [isOpen, setIsOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | ArchiveRecordKind>('all');
  const [stateFilter, setStateFilter] = useState<'all' | RequestSyncState>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const userApprovalLevel = getUserApprovalLevel(currentUser);
  const isCompanyScoped = currentUser.role === 'manager' && Boolean(currentUser.company);
  const isDeputy = currentUser.role === 'admin' || userApprovalLevel === 'deputy';
  const canSeeInternalPlans =
    currentUser.role === 'admin' ||
    userApprovalLevel === 'hr_manager' ||
    userApprovalLevel === 'deputy';

  const scopedSnapshots = useMemo(() => {
    const base = isCompanyScoped
      ? requestSnapshots.filter(s => canUserAccessCompany(currentUser, s.company))
      : requestSnapshots;
    return base.filter(s => {
      const kind = getSnapshotRecordKind(s);
      if (kind === 'internal_plan') {
        return canSeeInternalPlans && getPositionPlansList(s).length > 0;
      }
      return s.requestStatus !== 'بدون درخواست' || s.syncState !== 'active';
    });
  }, [requestSnapshots, isCompanyScoped, currentUser, canSeeInternalPlans]);

  const counts = useMemo(() => {
    let workflowTotal = 0;
    let internalTotal = 0;
    let active = 0;
    let filled = 0;
    let removed = 0;
    let blocked = 0;
    let changed = 0;
    let resolved = 0;
    for (const s of scopedSnapshots) {
      if (getSnapshotRecordKind(s) === 'internal_plan') internalTotal += 1;
      else workflowTotal += 1;

      if (s.syncState === 'active') active += 1;
      else if (s.syncState === 'filled_after_request') filled += 1;
      else if (s.syncState === 'removed_in_upload') removed += 1;
      else if (s.syncState === 'blocked_in_upload') blocked += 1;
      else if (s.syncState === 'details_changed') changed += 1;
      else resolved += 1;
    }
    return {
      total: scopedSnapshots.length,
      workflowTotal,
      internalTotal,
      active,
      filled,
      removed,
      blocked,
      changed,
      needsReview: filled + removed + blocked + changed,
      resolved
    };
  }, [scopedSnapshots]);

  const filteredSnapshots = useMemo(() => {
    const q = searchQuery.trim();
    return scopedSnapshots
      .filter(s => {
        const kind = getSnapshotRecordKind(s);
        if (kindFilter !== 'all' && kind !== kindFilter) return false;
        if (stateFilter !== 'all' && s.syncState !== stateFilter) return false;
        if (!q) return true;
        const plansText = getPositionPlansList(s).join(' ');
        return (
          matchesNormalizedSearch(s.positionNumber, q) ||
          matchesNormalizedSearch(s.positionTitle, q) ||
          matchesNormalizedSearch(s.requestedByName || '', q) ||
          matchesNormalizedSearch(COMPANIES[s.company]?.name || '', q) ||
          matchesNormalizedSearch(s.requestStatus, q) ||
          matchesNormalizedSearch(plansText, q)
        );
      })
      .slice(0, 100);
  }, [scopedSnapshots, kindFilter, stateFilter, searchQuery]);

  if (counts.total === 0 && !lastUploadSyncReport && uploadSyncReports.length === 0) {
    return null;
  }

  const syncBadge = (state: RequestSyncState) => {
    switch (state) {
      case 'active':
        return (
          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold whitespace-nowrap">
            فعال / حفظ‌شده
          </span>
        );
      case 'filled_after_request':
        return (
          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/70 text-[10px] font-bold whitespace-nowrap">
            پر شده در اکسل جدید
          </span>
        );
      case 'removed_in_upload':
        return (
          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[10px] font-bold whitespace-nowrap">
            حذف‌شده از فایل جدید
          </span>
        );
      case 'blocked_in_upload':
        return (
          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 text-[10px] font-bold whitespace-nowrap">
            بلوکه شده در فایل جدید
          </span>
        );
      case 'details_changed':
        return (
          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold whitespace-nowrap">
            تغییر مشخصات
          </span>
        );
      case 'resolved':
        return (
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
            تعیین‌تکلیف‌شده
          </span>
        );
    }
  };

  return (
    <div className="space-y-3">
      {/* Fresh sync report toast/banner shown right after daily Excel upload */}
      {lastUploadSyncReport && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 leading-relaxed">
              <div className="font-bold">
                گزارش حفظ خودکار درخواست‌ها پس از به‌روزرسانی روزانه
                {lastUploadSyncReport.fileName ? ` (${lastUploadSyncReport.fileName})` : ''}
              </div>
              <div className="font-vazir-fd text-[11.5px] text-emerald-900 mt-1 flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-white/80 border border-emerald-200">
                  حفظ‌شده بدون تغییر: <strong>{toPersianDigits(lastUploadSyncReport.preservedCount)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStateFilter('filled_after_request');
                    setIsOpen(true);
                  }}
                  className="px-2 py-0.5 rounded-md bg-amber-100/90 border border-amber-300 text-amber-950 hover:bg-amber-200/80 cursor-pointer"
                >
                  پر شده (شاغل گرفته): <strong>{toPersianDigits(lastUploadSyncReport.filledAfterRequestCount)}</strong>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStateFilter('removed_in_upload');
                    setIsOpen(true);
                  }}
                  className="px-2 py-0.5 rounded-md bg-rose-100/90 border border-rose-300 text-rose-950 hover:bg-rose-200/80 cursor-pointer"
                >
                  حذف‌شده: <strong>{toPersianDigits(lastUploadSyncReport.removedInUploadCount)}</strong>
                </button>
                {(lastUploadSyncReport.blockedInUploadCount || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterSyncChange('blocked_in_upload')}
                    className="px-2 py-0.5 rounded-md bg-rose-700 text-white hover:bg-rose-800 cursor-pointer"
                  >
                    بلوکه شده: <strong>{toPersianDigits(lastUploadSyncReport.blockedInUploadCount || 0)}</strong> (نمایش در جدول)
                  </button>
                )}
                {(lastUploadSyncReport.detailsChangedCount || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterSyncChange('details_changed')}
                    className="px-2 py-0.5 rounded-md bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
                  >
                    تغییر مشخصات: <strong>{toPersianDigits(lastUploadSyncReport.detailsChangedCount || 0)}</strong> (نمایش در جدول)
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold transition-colors cursor-pointer"
            >
              مشاهده آرشیو
            </button>
            <button
              type="button"
              onClick={dismissLastUploadSyncReport}
              title="بستن گزارش"
              className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Request Archive & History Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-right hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-[13px] font-bold text-slate-800">
                آرشیو درخواست‌های جذب{canSeeInternalPlans ? ' و برنامه‌های درون‌شرکتی' : ''} (حفظ‌شده مستقل از بارگذاری روزانه)
              </div>
              <div className="text-[11px] text-slate-500 font-vazir-fd">
                فرایند جذب (۴ شیوه اصلی): <strong className="text-emerald-700">{toPersianDigits(counts.workflowTotal)}</strong>
                {canSeeInternalPlans && (
                  <>
                    {' · '}برنامه‌های درون‌شرکتی (خارج از فرایند جذب):{' '}
                    <strong className="text-indigo-700">{toPersianDigits(counts.internalTotal)}</strong>
                  </>
                )}
                {counts.needsReview > 0 && (
                  <span className="text-amber-700 font-bold">
                    {' · '}نیازمند بررسی: {toPersianDigits(counts.needsReview)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {counts.needsReview > 0 && (
              <span className="text-[10.5px] font-vazir-fd font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/70">
                {toPersianDigits(counts.needsReview)} مورد آرشیو تغییریافته
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                isOpen ? 'rotate-180 text-indigo-600' : ''
              }`}
            />
          </div>
        </button>

        {isOpen && (
          <div className="p-4 pt-3 border-t border-slate-100 space-y-3">
            {canSeeInternalPlans && (
              <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-slate-100">
                <span className="text-[11px] font-bold text-slate-500 ml-1">تفکیک نوع پرونده:</span>
                {[
                  {
                    key: 'all' as const,
                    label: `همه (${toPersianDigits(counts.total)})`,
                    activeClass: 'bg-slate-800 text-white'
                  },
                  {
                    key: 'recruitment_workflow' as const,
                    label: `فرایند جذب — ۴ شیوه اصلی (${toPersianDigits(counts.workflowTotal)})`,
                    activeClass: 'bg-emerald-700 text-white'
                  },
                  {
                    key: 'internal_plan' as const,
                    label: `برنامه‌های درون‌شرکتی — خارج از فرایند جذب (${toPersianDigits(counts.internalTotal)})`,
                    activeClass: 'bg-indigo-600 text-white'
                  }
                ].map(item => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setKindFilter(item.key)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      kindFilter === item.key
                        ? item.activeClass
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all' as const, label: `همه (${toPersianDigits(counts.total)})` },
                  { key: 'active' as const, label: `فعال (${toPersianDigits(counts.active)})` },
                  {
                    key: 'filled_after_request' as const,
                    label: `پر شده (${toPersianDigits(counts.filled)})`
                  },
                  {
                    key: 'removed_in_upload' as const,
                    label: `حذف‌شده (${toPersianDigits(counts.removed)})`
                  },
                  {
                    key: 'blocked_in_upload' as const,
                    label: `بلوکه شده (${toPersianDigits(counts.blocked)})`
                  },
                  {
                    key: 'details_changed' as const,
                    label: `تغییر مشخصات (${toPersianDigits(counts.changed)})`
                  },
                  {
                    key: 'resolved' as const,
                    label: `تعیین‌تکلیف (${toPersianDigits(counts.resolved)})`
                  }
                ].map(t => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setStateFilter(t.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      stateFilter === t.key
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="جستجوی شماره سمت، عنوان، نام..."
                    className="w-full pr-8 pl-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11.5px] focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => exportRequestSnapshotsCsv(scopedSnapshots)}
                  disabled={scopedSnapshots.length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>خروجی اکسل</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">نوع پرونده</th>
                    <th className="py-2 px-3">شماره سمت</th>
                    <th className="py-2 px-3">عنوان سمت</th>
                    <th className="py-2 px-3">شرکت</th>
                    <th className="py-2 px-3">برنامه / وضعیت</th>
                    <th className="py-2 px-3">وضعیت در به‌روزرسانی</th>
                    <th className="py-2 px-3">توضیح / تاریخچه</th>
                    {isDeputy && <th className="py-2 px-2.5 text-center">اقدام</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSnapshots.length === 0 ? (
                    <tr>
                      <td colSpan={isDeputy ? 8 : 7} className="py-6 text-center text-slate-400">
                        موردی در آرشیو یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    filteredSnapshots.map(snap => {
                      const isInternal = getSnapshotRecordKind(snap) === 'internal_plan';
                      const plansText = getPositionPlansList(snap).join('، ');
                      return (
                      <tr key={snap.key} className={`hover:bg-slate-50/80 ${isInternal ? 'bg-indigo-50/20' : ''}`}>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {isInternal ? (
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                              برنامه درون‌شرکتی
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              فرایند جذب
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {toPersianDigits(snap.positionNumber)}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          {snap.positionTitle}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {COMPANIES[snap.company]?.shortName || snap.company}
                        </td>
                        <td className="py-2 px-3 text-slate-700 max-w-[220px]">
                          <div className="font-semibold text-[11px] truncate" title={isInternal ? plansText : snap.requestStatus}>
                            {isInternal ? (plansText || 'برنامه درون‌شرکتی') : snap.requestStatus}
                          </div>
                          {!isInternal && plansText && (
                            <div className="text-[10px] text-slate-500 truncate" title={plansText}>
                              {plansText}
                            </div>
                          )}
                          {isInternal && (
                            <div className="text-[10px] text-indigo-700 font-medium">
                              خارج از فرایند جذب سه‌مرحله‌ای
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3">{syncBadge(snap.syncState)}</td>
                        <td className="py-2 px-3 text-[11px] text-slate-600 max-w-xs">
                          {snap.changedFields && snap.changedFields.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-1">
                              {snap.changedFields.map(ch => (
                                <span
                                  key={ch.field}
                                  className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 text-[10px] font-medium"
                                >
                                  {ch.label}: «{ch.before}» ← «{ch.after}»
                                </span>
                              ))}
                            </div>
                          )}
                          {snap.syncNote || snap.requestNotes || (
                            <span className="text-slate-400">
                              <History className="w-3 h-3 inline ml-1" />
                              {toPersianDigits(snap.history?.length || 0)} رویداد ثبت‌شده
                            </span>
                          )}
                        </td>
                        {isDeputy && (
                          <td className="py-2 px-2.5 text-center">
                            {(snap.syncState === 'filled_after_request' ||
                              snap.syncState === 'removed_in_upload' ||
                              snap.syncState === 'blocked_in_upload' ||
                              snap.syncState === 'details_changed') ? (
                              <button
                                type="button"
                                onClick={() => resolveArchivedRequest(snap.key)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/70 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>تعیین‌تکلیف</span>
                              </button>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {uploadSyncReports.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500 font-vazir-fd">
                <span className="font-bold text-slate-600">آخرین به‌روزرسانی‌های ثبت‌شده:</span>
                {uploadSyncReports.slice(0, 4).map(r => (
                  <span
                    key={r.id}
                    className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-600"
                  >
                    {r.timestamp}
                    {r.fileName ? ` · ${r.fileName}` : ''}
                    {' '}({toPersianDigits(r.preservedCount)} حفظ‌شده)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
