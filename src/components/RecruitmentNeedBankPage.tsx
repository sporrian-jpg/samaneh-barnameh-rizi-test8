import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  Lock,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COMPANIES, CompanyCode, RequestStatus } from '../types';
import { toPersianDigits } from '../utils/formatters';
import {
  buildRecruitmentNeedBankRecords,
  exportRecruitmentNeedBankExcel,
  getBankStatusShortLabel,
  getSyncStateLabel,
  isSyncWarningState,
  NeedBankRecord
} from '../utils/recruitmentNeedBank';

interface RecruitmentNeedBankPageProps {
  onClose: () => void;
}

type BankStatusFilter =
  | 'ALL'
  | 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی'
  | 'در حال اجرای فرایند جذب'
  | 'تکمیل جذب'
  | 'درخواست حذف از نیاز جذب';

type SyncFilter = 'ALL' | 'CLEAN' | 'WARNING';

const COMPANY_ORDER: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ', 'INDEP'];
const PAGE_SIZE = 20;

const normalizeFa = (value: string): string =>
  value
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const getStatusBadgeClasses = (status: RequestStatus): string => {
  switch (status) {
    case 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'در حال اجرای فرایند جذب':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'تکمیل جذب':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'درخواست حذف از نیاز جذب':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
};

export const RecruitmentNeedBankPage: React.FC<RecruitmentNeedBankPageProps> = ({
  onClose
}) => {
  const {
    currentUser,
    positions,
    requestSnapshots,
    setRequestModalPosition,
    setEditModalPosition,
    updateRequestStatus
  } = useApp();

  const isDirectorGeneral = currentUser.personnelCode === '552200';
  const isSuperAdmin = Boolean(currentUser.isSuperAdmin || currentUser.personnelCode === '100000');

  const [selectedCompany, setSelectedCompany] = useState<CompanyCode | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<BankStatusFilter>('ALL');
  const [planFilter, setPlanFilter] = useState<string>('ALL');
  const [syncFilter, setSyncFilter] = useState<SyncFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedRecord, setSelectedRecord] = useState<NeedBankRecord | null>(null);

  const allRecords = useMemo(
    () => buildRecruitmentNeedBankRecords(requestSnapshots, positions),
    [requestSnapshots, positions]
  );

  const summary = useMemo(() => {
    const byCompany = new Map<CompanyCode, number>();
    const byPlan = new Map<string, number>();
    let finalApproved = 0;
    let inProgress = 0;
    let completed = 0;
    let removalPending = 0;
    let syncWarnings = 0;

    for (const r of allRecords) {
      byCompany.set(r.company, (byCompany.get(r.company) || 0) + 1);
      for (const plan of r.recruitmentPlans) {
        byPlan.set(plan, (byPlan.get(plan) || 0) + 1);
      }
      if (r.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی') {
        finalApproved += 1;
      } else if (r.requestStatus === 'در حال اجرای فرایند جذب') {
        inProgress += 1;
      } else if (r.requestStatus === 'تکمیل جذب') {
        completed += 1;
      } else if (r.requestStatus === 'درخواست حذف از نیاز جذب') {
        removalPending += 1;
      }
      if (isSyncWarningState(r.syncState)) {
        syncWarnings += 1;
      }
    }

    return {
      total: allRecords.length,
      finalApproved,
      inProgress,
      completed,
      removalPending,
      syncWarnings,
      byCompany,
      byPlan: Array.from(byPlan.entries()).sort((a, b) => b[1] - a[1])
    };
  }, [allRecords]);

  const filteredRecords = useMemo(() => {
    const q = normalizeFa(searchQuery);
    return allRecords.filter(r => {
      if (selectedCompany !== 'ALL' && r.company !== selectedCompany) return false;
      if (statusFilter !== 'ALL' && r.requestStatus !== statusFilter) return false;
      if (planFilter !== 'ALL' && !r.recruitmentPlans.includes(planFilter)) return false;
      if (syncFilter === 'WARNING' && !isSyncWarningState(r.syncState)) return false;
      if (syncFilter === 'CLEAN' && isSyncWarningState(r.syncState)) return false;

      if (q) {
        const haystack = normalizeFa(
          [
            r.positionNumber,
            r.positionTitle,
            r.management || '',
            r.department || '',
            COMPANIES[r.company]?.name || r.company,
            COMPANIES[r.company]?.shortName || '',
            r.province || '',
            r.serviceProvince || '',
            r.jobFamilyName || '',
            r.proposedFields.join(' '),
            r.recruitmentPlans.join(' ')
          ].join(' ')
        );
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allRecords, selectedCompany, statusFilter, planFilter, syncFilter, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [selectedCompany, statusFilter, planFilter, syncFilter, searchQuery]);

  // Keep detail modal synced if record status updates
  useEffect(() => {
    if (!selectedRecord) return;
    const latest = allRecords.find(r => r.key === selectedRecord.key);
    if (!latest) {
      setSelectedRecord(null);
    } else if (latest !== selectedRecord) {
      setSelectedRecord(latest);
    }
  }, [allRecords, selectedRecord]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, safePage]);

  const hasActiveFilters =
    selectedCompany !== 'ALL' ||
    statusFilter !== 'ALL' ||
    planFilter !== 'ALL' ||
    syncFilter !== 'ALL' ||
    Boolean(searchQuery.trim());

  const resetFilters = () => {
    setSelectedCompany('ALL');
    setStatusFilter('ALL');
    setPlanFilter('ALL');
    setSyncFilter('ALL');
    setSearchQuery('');
  };

  const handleAdvanceStatus = (record: NeedBankRecord) => {
    if (!record.livePosition || isDirectorGeneral) return;
    if (record.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی') {
      updateRequestStatus(
        record.livePosition.id,
        'در حال اجرای فرایند جذب',
        `ثبت در بانک نیاز استخدامی و آغاز اجرای فرایند جذب توسط ${currentUser.name}`
      );
    } else if (record.requestStatus === 'در حال اجرای فرایند جذب') {
      updateRequestStatus(
        record.livePosition.id,
        'تکمیل جذب',
        `تکمیل جذب ثبت شده توسط ${currentUser.name}`
      );
    }
  };

  return (
    <div className="space-y-5 text-[#152233]">
      {/* Top Executive Banner */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[#142233]">
                بانک نیاز استخدامی
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>محافظت‌شده در برابر آپلود روزانه</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportRecruitmentNeedBankExcel(filteredRecords)}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>خروجی اکسل بانک ({toPersianDigits(filteredRecords.length)})</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f7f5f0] hover:bg-[#ece8df] border border-[#d8d4cb] text-[#1b2e44] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4 shrink-0" />
            <span>بازگشت</span>
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section aria-label="آمار کلیدی بانک نیاز استخدامی">
        <div className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-x-reverse divide-[#e6e2da] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('ALL');
              setSyncFilter('ALL');
            }}
            className="p-4 text-right hover:bg-[#faf8f4] transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
          >
            <span className="text-[11.5px] font-medium text-[#526070]">
              کل سمت‌های بانک نیاز استخدامی
            </span>
            <span className="text-2xl font-bold tabular-nums text-[#142233]">
              {toPersianDigits(summary.total)}
            </span>
            <span className="text-[11px] text-[#667382] tabular-nums">
              {summary.syncWarnings > 0
                ? `${toPersianDigits(summary.syncWarnings)} مورد دارای هشدار اکسل روزانه`
                : 'همگی بدون مغایرت با اکسل روزانه'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter('تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی')
            }
            className="p-4 text-right hover:bg-[#faf8f4] transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
          >
            <span className="text-[11.5px] font-medium text-[#526070]">
              تایید نهایی معاون
            </span>
            <span className="text-2xl font-bold tabular-nums text-emerald-700">
              {toPersianDigits(summary.finalApproved)}
            </span>
            <span className="text-[11px] text-[#667382]">
              آماده آغاز اجرای فرایند جذب
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('در حال اجرای فرایند جذب')}
            className="p-4 text-right hover:bg-[#faf8f4] transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
          >
            <span className="text-[11.5px] font-medium text-[#526070]">
              در حال اجرای فرایند جذب
            </span>
            <span className="text-2xl font-bold tabular-nums text-sky-700">
              {toPersianDigits(summary.inProgress)}
            </span>
            <span className="text-[11px] text-[#667382]">
              ثبت‌شده و ابلاغ‌شده جهت اجرا
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('تکمیل جذب')}
            className="p-4 text-right hover:bg-[#faf8f4] transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
          >
            <span className="text-[11.5px] font-medium text-[#526070]">
              تکمیل جذب
            </span>
            <span className="text-2xl font-bold tabular-nums text-teal-700">
              {toPersianDigits(summary.completed)}
            </span>
            <span className="text-[11px] text-[#667382] tabular-nums">
              {summary.removalPending > 0
                ? `${toPersianDigits(summary.removalPending)} درخواست حذف معلق`
                : 'مختومه‌شده با موفقیت'}
            </span>
          </button>
        </div>
      </section>

      {/* Company Breakdown Tabs & Sync Warning Shortcut */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCompany('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border tabular-nums ${
                selectedCompany === 'ALL'
                  ? 'bg-[#1b2e44] text-white border-[#1b2e44]'
                  : 'bg-[#f8f6f2] text-[#2c3d50] border-[#e2ddd4] hover:bg-[#efebe3]'
              }`}
            >
              همه شرکت‌ها ({toPersianDigits(summary.total)})
            </button>

            {COMPANY_ORDER.map(code => {
              const count = summary.byCompany.get(code) || 0;
              if (count === 0 && code === 'INDEP') return null;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedCompany(code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border tabular-nums ${
                    selectedCompany === code
                      ? 'bg-[#1b2e44] text-white border-[#1b2e44]'
                      : 'bg-[#f8f6f2] text-[#2c3d50] border-[#e2ddd4] hover:bg-[#efebe3]'
                  }`}
                >
                  {COMPANIES[code].shortName} ({toPersianDigits(count)})
                </button>
              );
            })}
          </div>

          {summary.syncWarnings > 0 && (
            <button
              type="button"
              onClick={() =>
                setSyncFilter(prev => (prev === 'WARNING' ? 'ALL' : 'WARNING'))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                syncFilter === 'WARNING'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                هشدارهای تطبیق اکسل روزانه ({toPersianDigits(summary.syncWarnings)})
              </span>
            </button>
          )}
        </div>

        {/* Plan Distribution Quick Filter */}
        {summary.byPlan.length > 0 && (
          <div className="pt-2.5 border-t border-[#efece6] flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-semibold text-[#566474] shrink-0">تفکیک شیوه جذب:</span>
            {summary.byPlan.map(([plan, count]) => (
              <button
                key={plan}
                type="button"
                onClick={() => setPlanFilter(prev => (prev === plan ? 'ALL' : plan))}
                className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer tabular-nums ${
                  planFilter === plan
                    ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                    : 'bg-white text-[#3b4b5d] border-[#dfd9cf] hover:bg-[#f8f6f2]'
                }`}
              >
                {plan} ({toPersianDigits(count)})
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Search & Filters */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#7c8794] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="جستجو در شماره سمت، عنوان، مدیریت، استان یا رشته تحصیلی..."
              className="w-full pr-9 pl-8 py-2 rounded-xl border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-xs text-[#152233] placeholder:text-[#8692a0] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35 focus:border-[#b5812e]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7c8794] hover:text-[#142233] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as BankStatusFilter)}
              aria-label="فیلتر وضعیت بانک نیاز استخدامی"
              className="w-full px-3 py-2 rounded-xl border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-xs text-[#152233] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35"
            >
              <option value="ALL">همه وضعیت‌های بانک</option>
              <option value="تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی">
                تایید نهایی معاون
              </option>
              <option value="در حال اجرای فرایند جذب">در حال اجرای فرایند جذب</option>
              <option value="تکمیل جذب">تکمیل جذب</option>
              <option value="درخواست حذف از نیاز جذب">درخواست حذف معلق</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={syncFilter}
              onChange={e => setSyncFilter(e.target.value as SyncFilter)}
              aria-label="فیلتر وضعیت تطبیق با اکسل روزانه"
              className="w-full px-3 py-2 rounded-xl border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-xs text-[#152233] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35"
            >
              <option value="ALL">همه وضعیت‌های تطبیق</option>
              <option value="CLEAN">منطبق با اکسل روزانه</option>
              <option value="WARNING">دارای هشدار اکسل جدید</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-end">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="w-full px-3 py-2 rounded-xl border border-[#d8d4cb] bg-[#f7f5f0] hover:bg-[#ece8df] text-xs font-semibold text-[#1b2e44] transition-colors cursor-pointer"
              >
                پاک کردن فیلترها
              </button>
            ) : (
              <span className="text-[11.5px] text-[#5e6c7c] tabular-nums">
                {toPersianDigits(filteredRecords.length)} رکورد
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Main Bank Table */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden">
        {pagedRecords.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#e6e2da] bg-[#f8f6f2] text-[11px] font-semibold text-[#566474]">
                    <th className="py-3 px-4 whitespace-nowrap">شماره سمت</th>
                    <th className="py-3 px-4 whitespace-nowrap">عنوان سمت و شرکت</th>
                    <th className="py-3 px-3 whitespace-nowrap">پایه / محل خدمت</th>
                    <th className="py-3 px-3 whitespace-nowrap">شیوه جذب</th>
                    <th className="py-3 px-3 whitespace-nowrap">مقطع و رشته پیشنهادی</th>
                    <th className="py-3 px-3 whitespace-nowrap">وضعیت در بانک</th>
                    <th className="py-3 px-3 whitespace-nowrap">تطبیق با اکسل روزانه</th>
                    <th className="py-3 px-4 text-left whitespace-nowrap">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efece6]">
                  {pagedRecords.map(record => {
                    const hasWarning = isSyncWarningState(record.syncState);
                    const canAdvanceToBankExecution =
                      !isDirectorGeneral &&
                      Boolean(record.livePosition) &&
                      record.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی';
                    const canMarkComplete =
                      !isDirectorGeneral &&
                      Boolean(record.livePosition) &&
                      record.requestStatus === 'در حال اجرای فرایند جذب';

                    return (
                      <tr
                        key={record.key}
                        className="hover:bg-[#faf8f4] transition-colors align-top"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono font-bold text-[#142233] tabular-nums">
                            <span title="رکورد قفل‌شده و مستقل از آپلود روزانه اکسل">
                              <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            </span>
                            <span>{toPersianDigits(record.positionNumber)}</span>
                          </div>
                          {record.approvedAt && (
                            <div className="text-[10.5px] text-[#6b7785] mt-1 tabular-nums">
                              تایید: {record.approvedAt}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="font-bold text-[#142233] leading-snug">
                            {record.positionTitle}
                          </div>
                          <div className="text-[11px] text-[#5c6a79] mt-0.5 truncate">
                            {COMPANIES[record.company]?.shortName || record.company}
                            {record.management ? ` · ${record.management}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap text-[11.5px] text-[#3b4b5d]">
                          <div className="font-semibold">
                            {record.grade ? `پایه ${toPersianDigits(record.grade)}` : '—'}
                          </div>
                          <div className="text-[10.5px] text-[#6b7785] mt-0.5">
                            {record.serviceProvince || record.province || 'ثبت نشده'}
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[180px]">
                          <div className="flex flex-wrap gap-1">
                            {record.recruitmentPlans.length > 0 ? (
                              record.recruitmentPlans.map(plan => (
                                <span
                                  key={plan}
                                  className="px-2 py-0.5 rounded bg-[#f3f0ea] border border-[#e0dbd0] text-[10.5px] font-medium text-[#2c3d50]"
                                >
                                  {plan}
                                </span>
                              ))
                            ) : (
                              <span className="text-[#8c96a2]">—</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[200px] text-[11px] text-[#3b4b5d]">
                          <div className="font-semibold">
                            {record.proposedDegreeLevel || record.degreeLevel || '—'}
                            {record.desiredGender ? ` · ${record.desiredGender}` : ''}
                          </div>
                          {record.proposedFields.length > 0 && (
                            <div
                              className="text-[10.5px] text-[#6b7785] mt-0.5 truncate"
                              title={record.proposedFields.join(' | ')}
                            >
                              {record.proposedFields.join('، ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${getStatusBadgeClasses(
                              record.requestStatus
                            )}`}
                          >
                            {getBankStatusShortLabel(record.requestStatus)}
                          </span>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {hasWarning ? (
                            <span
                              title={
                                record.changedFields && record.changedFields.length > 0
                                  ? record.changedFields
                                      .map(c => `${c.label}: ${c.before} ← ${c.after}`)
                                      .join(' | ')
                                  : record.syncNote || getSyncStateLabel(record.syncState)
                              }
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${
                                record.syncState === 'removed_in_upload' ||
                                record.syncState === 'blocked_in_upload'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{getSyncStateLabel(record.syncState)}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50/70 text-emerald-800 border border-emerald-200/70 text-[10.5px] font-medium">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>منطبق</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-left">
                          <div className="inline-flex items-center gap-1.5">
                            {canAdvanceToBankExecution && (
                              <button
                                type="button"
                                onClick={() => handleAdvanceStatus(record)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold transition-colors cursor-pointer"
                              >
                                آغاز اجرای جذب
                              </button>
                            )}
                            {canMarkComplete && (
                              <button
                                type="button"
                                onClick={() => handleAdvanceStatus(record)}
                                className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[10.5px] font-bold transition-colors cursor-pointer"
                              >
                                تکمیل جذب
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedRecord(record)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d8d4cb] bg-white hover:bg-[#f7f5f0] text-[#1b2e44] text-[10.5px] font-semibold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>جزئیات</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-[#efece6] bg-[#faf8f4] flex items-center justify-between text-xs text-[#526070]">
                <span className="tabular-nums">
                  صفحه {toPersianDigits(safePage)} از {toPersianDigits(totalPages)} ({toPersianDigits(filteredRecords.length)} رکورد)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d8d4cb] bg-white hover:bg-[#f2efe8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span>قبلی</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d8d4cb] bg-white hover:bg-[#f2efe8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span>بعدی</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-16 px-6 text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#f7f5f0] border border-[#e4e0d8] flex items-center justify-center text-[#7c8794]">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-[#142233]">
              {allRecords.length === 0
                ? 'هنوز سمتی در بانک نیاز استخدامی ثبت نشده است'
                : 'موردی با فیلترهای انتخاب‌شده یافت نشد'}
            </h3>
            <p className="text-xs text-[#5c6a79] max-w-md mx-auto leading-relaxed">
              {allRecords.length === 0
                ? 'پس از تایید نهایی درخواست‌های جذب توسط معاون طرح و برنامه‌ریزی نیروی انسانی، سمت‌ها به‌صورت خودکار و قفل‌شده در این بانک ذخیره می‌شوند.'
                : 'عبارت جستجو یا فیلترهای وضعیت و شرکت را تغییر دهید تا موارد دیگر نمایش داده شوند.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#1b2e44] text-white text-xs font-semibold hover:bg-[#233a54] transition-colors cursor-pointer"
              >
                نمایش همه سمت‌های بانک
              </button>
            )}
          </div>
        )}
      </section>

      {/* Detail Modal (Works even for positions removed from the daily Excel file) */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0d1622]/60 backdrop-blur-xs"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-white border border-[#d8d4cb] shadow-2xl flex flex-col overflow-hidden text-right"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#e6e2da] bg-[#f8f6f2] flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold">
                    <Lock className="w-3 h-3" />
                    <span>ثبت‌شده در بانک نیاز استخدامی</span>
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${getStatusBadgeClasses(
                      selectedRecord.requestStatus
                    )}`}
                  >
                    {getBankStatusShortLabel(selectedRecord.requestStatus)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[#142233]">
                  {selectedRecord.positionTitle}
                </h3>
                <div className="text-[11.5px] text-[#5c6a79] tabular-nums">
                  شماره سمت: {toPersianDigits(selectedRecord.positionNumber)} ·{' '}
                  {COMPANIES[selectedRecord.company]?.name || selectedRecord.company}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="بستن جزئیات"
                className="p-1.5 rounded-lg hover:bg-[#eae6dc] text-[#526070] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Sync Alert Panel */}
              {isSyncWarningState(selectedRecord.syncState) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-1.5 text-amber-950">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      وضعیت تطبیق با اکسل روزانه: {getSyncStateLabel(selectedRecord.syncState)}
                    </span>
                  </div>
                  {selectedRecord.syncNote && (
                    <p className="text-[11.5px] leading-relaxed text-amber-900">
                      {selectedRecord.syncNote}
                    </p>
                  )}
                  {selectedRecord.changedFields && selectedRecord.changedFields.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedRecord.changedFields.map(ch => (
                        <span
                          key={ch.field}
                          className="px-2 py-0.5 rounded bg-white border border-amber-200 text-[10.5px]"
                        >
                          {ch.label}: <span className="line-through opacity-70">{ch.before}</span>{' '}
                          ← <span className="font-bold">{ch.after}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-[10.5px] text-amber-800 pt-1">
                    توجه: اطلاعات مصوب زیر همچنان مطابق نسخه تاییدشده معاون طرح و برنامه‌ریزی حفظ شده است.
                  </p>
                </div>
              )}

              {/* Frozen Approved Fields Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">مدیریت / واحد سازمانی</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {selectedRecord.management || '—'}
                  </div>
                  {selectedRecord.department && (
                    <div className="text-[10.5px] text-[#5c6a79] mt-0.5 leading-relaxed">
                      {selectedRecord.department}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">پایه و خانواده شغلی</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {selectedRecord.grade ? `پایه ${toPersianDigits(selectedRecord.grade)}` : '—'}
                    {selectedRecord.postType ? ` · کد سمت ${toPersianDigits(selectedRecord.postType)}` : ''}
                  </div>
                  <div className="text-[10.5px] text-[#5c6a79] mt-0.5">
                    {selectedRecord.jobFamilyName || 'ثبت نشده'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">شیوه / طرح جذب</div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {selectedRecord.recruitmentPlans.length > 0 ? (
                      selectedRecord.recruitmentPlans.map(p => (
                        <span
                          key={p}
                          className="px-2 py-0.5 rounded bg-white border border-[#dfd9cf] text-[10.5px] font-semibold"
                        >
                          {p}
                        </span>
                      ))
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">محل خدمت و جنسیت</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {[
                      selectedRecord.serviceProvince || selectedRecord.province,
                      selectedRecord.serviceCity,
                      selectedRecord.serviceCounty
                    ]
                      .filter(Boolean)
                      .join(' - ') || '—'}
                  </div>
                  <div className="text-[10.5px] text-[#5c6a79] mt-0.5">
                    جنسیت: {selectedRecord.desiredGender || 'ثبت نشده'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc] sm:col-span-2">
                  <div className="text-[10.5px] text-[#6b7785]">مقطع و رشته‌های پیشنهادی جذب</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {selectedRecord.proposedDegreeLevel || selectedRecord.degreeLevel || '—'}
                  </div>
                  <div className="text-[11px] text-[#3b4b5d] mt-1 leading-relaxed">
                    {selectedRecord.proposedFields.length > 0
                      ? selectedRecord.proposedFields.join(' | ')
                      : 'رشته‌ای ثبت نشده است.'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">تایید نهایی معاون</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {selectedRecord.approvedByName || 'معاون طرح و برنامه‌ریزی نیروی انسانی'}
                  </div>
                  <div className="text-[10.5px] text-[#5c6a79] mt-0.5 tabular-nums">
                    {selectedRecord.approvedAt || '—'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">ثبت‌کننده اولیه</div>
                  <div className="font-semibold text-[#142233] mt-0.5">
                    {selectedRecord.requestedByName || '—'}
                  </div>
                  <div className="text-[10.5px] text-[#5c6a79] mt-0.5 tabular-nums">
                    {selectedRecord.requestDate || '—'}
                    {selectedRecord.requestedByPersonnelCode
                      ? ` · کد ${toPersianDigits(selectedRecord.requestedByPersonnelCode)}`
                      : ''}
                  </div>
                </div>
              </div>

              {selectedRecord.requestNotes && (
                <div className="p-3 rounded-xl bg-[#faf8f4] border border-[#eae6dc]">
                  <div className="text-[10.5px] text-[#6b7785]">توضیحات درخواست</div>
                  <p className="text-[11.5px] text-[#2c3d50] mt-1 leading-relaxed">
                    {selectedRecord.requestNotes}
                  </p>
                </div>
              )}

              {/* History Timeline */}
              {selectedRecord.history.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-[#142233]">
                    تاریخچه کامل گردش و تایید
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pl-1">
                    {selectedRecord.history.map((h, idx) => (
                      <div
                        key={`${h.date}-${idx}`}
                        className="p-2.5 rounded-lg border border-[#efece6] bg-white space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-[#142233]">{h.action}</span>
                          <span className="text-[#6b7785] tabular-nums">{h.date}</span>
                        </div>
                        <div className="text-[10.5px] text-[#5c6a79]">{h.userName}</div>
                        {h.note && (
                          <div className="text-[11px] text-[#3b4b5d] leading-relaxed">
                            {h.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#e6e2da] bg-[#f8f6f2] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedRecord.livePosition && (
                  <button
                    type="button"
                    onClick={() => {
                      const pos = selectedRecord.livePosition!;
                      setSelectedRecord(null);
                      setRequestModalPosition(pos);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#1b2e44] hover:bg-[#233a54] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    باز کردن پرونده در سامانه
                  </button>
                )}
                {isSuperAdmin && selectedRecord.livePosition && (
                  <button
                    type="button"
                    onClick={() => {
                      const pos = selectedRecord.livePosition!;
                      setSelectedRecord(null);
                      setEditModalPosition(pos);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#1b2e44]/30 bg-white hover:bg-[#ece8df] text-[#1b2e44] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    ویرایش کامل / حذف سمت
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#d8d4cb] bg-white hover:bg-[#ece8df] text-xs font-semibold text-[#1b2e44] cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
