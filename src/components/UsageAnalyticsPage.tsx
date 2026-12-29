import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X
} from 'lucide-react';
import { COMPANIES, CompanyCode } from '../types';
import { toPersianDigits } from '../utils/formatters';
import {
  ActivePresenceSession,
  exportUsageAnalyticsCsv,
  getActivePresenceSessions,
  getEventTypeLabel,
  getSectionDisplayLabel,
  loadUsageAnalyticsState,
  resetUsageAnalytics,
  subscribeUsageAnalytics,
  UsageAnalyticsState,
  UsageEventType
} from '../utils/usageAnalytics';

interface UsageAnalyticsPageProps {
  onClose: () => void;
}

type EventFilter = 'ALL' | UsageEventType;

const getEventBadgeClasses = (type: UsageEventType): string => {
  switch (type) {
    case 'login':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'view':
      return 'bg-slate-50 text-slate-700 border-slate-200';
    case 'download':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'upload':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'workflow':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'settings':
      return 'bg-rose-50 text-rose-800 border-rose-200';
  }
};

export const UsageAnalyticsPage: React.FC<UsageAnalyticsPageProps> = ({ onClose }) => {
  const [state, setState] = useState<UsageAnalyticsState>(() => loadUsageAnalyticsState());
  const [activeSessions, setActiveSessions] = useState<ActivePresenceSession[]>(() =>
    getActivePresenceSessions()
  );
  const [eventFilter, setEventFilter] = useState<EventFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const refreshNow = () => {
    setState(loadUsageAnalyticsState());
    setActiveSessions(getActivePresenceSessions());
  };

  useEffect(() => {
    const unsubscribe = subscribeUsageAnalytics(refreshNow);
    const interval = window.setInterval(refreshNow, 10_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, []);

  const sectionBreakdown = useMemo(() => {
    const entries = Object.entries(state.viewsBySection)
      .map(([section, count]) => ({
        section,
        label: getSectionDisplayLabel(section),
        count
      }))
      .sort((a, b) => b.count - a.count);
    const max = entries[0]?.count || 1;
    return { entries, max };
  }, [state.viewsBySection]);

  const downloadBreakdown = useMemo(() => {
    const entries = Object.entries(state.downloadsByItem)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
    const max = entries[0]?.count || 1;
    return { entries, max };
  }, [state.downloadsByItem]);

  const userBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        personnelCode: string;
        userName: string;
        company?: CompanyCode;
        logins: number;
        views: number;
        downloads: number;
        uploads: number;
        workflow: number;
        lastSeenMs: number;
        lastSeenText: string;
      }
    >();

    for (const ev of state.events) {
      let row = map.get(ev.personnelCode);
      if (!row) {
        row = {
          personnelCode: ev.personnelCode,
          userName: ev.userName,
          company: ev.company,
          logins: 0,
          views: 0,
          downloads: 0,
          uploads: 0,
          workflow: 0,
          lastSeenMs: ev.timestampMs,
          lastSeenText: `${ev.dateFa} · ${ev.timeFa}`
        };
        map.set(ev.personnelCode, row);
      }
      if (ev.type === 'login') row.logins += 1;
      else if (ev.type === 'view') row.views += 1;
      else if (ev.type === 'download') row.downloads += 1;
      else if (ev.type === 'upload') row.uploads += 1;
      else if (ev.type === 'workflow') row.workflow += 1;
      if (ev.timestampMs > row.lastSeenMs) {
        row.lastSeenMs = ev.timestampMs;
        row.lastSeenText = `${ev.dateFa} · ${ev.timeFa}`;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastSeenMs - a.lastSeenMs);
  }, [state.events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.events.filter(ev => {
      if (eventFilter !== 'ALL' && ev.type !== eventFilter) return false;
      if (q) {
        const hay = [
          ev.userName,
          ev.personnelCode,
          ev.label,
          ev.detail || '',
          ev.section ? getSectionDisplayLabel(ev.section) : '',
          ev.company ? COMPANIES[ev.company]?.shortName || ev.company : 'معاونت مدیرکل'
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.events, eventFilter, searchQuery]);

  const uniqueActiveUsersCount = useMemo(() => {
    return new Set(activeSessions.map(s => s.personnelCode)).size;
  }, [activeSessions]);

  const totalVisits = state.totalLogins + state.totalViews;

  const handleConfirmReset = () => {
    resetUsageAnalytics();
    setConfirmReset(false);
    refreshNow();
  };

  return (
    <div className="space-y-5 text-[#152233]">
      {/* Header Banner */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#142233]">
              آمار بازدید، کاربران فعال و میزان استفاده از سامانه
            </h2>
            <p className="text-xs text-[#526070] leading-relaxed">
              گزارش زنده از نشست‌های باز فعلی، تعداد بازدید صفحات، دانلودها و خروجی‌ها، بارگذاری فایل‌ها و اقدامات کاربران. (در نسخه فعلی، آمار از فعالیت واقعی ثبت‌شده در همین مرورگر و تب‌های باز گردآوری می‌شود و پس از اتصال به سرور اینترانت، شامل تمام کاربران شبکه خواهد شد.)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={refreshNow}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d8d4cb] bg-white hover:bg-[#f7f5f0] text-[#1b2e44] text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>بروزرسانی</span>
          </button>

          <button
            type="button"
            onClick={() => exportUsageAnalyticsCsv(filteredEvents)}
            disabled={filteredEvents.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>خروجی اکسل گزارش</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>پاک‌سازی آمار</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-semibold text-rose-900">مطمئن هستید؟</span>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                بله
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 rounded-lg bg-white border border-rose-200 text-rose-800 text-[11px] font-semibold cursor-pointer"
              >
                لغو
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f7f5f0] hover:bg-[#ece8df] border border-[#d8d4cb] text-[#1b2e44] text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>بازگشت</span>
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section aria-label="شاخص‌های کلیدی بهره‌برداری از سامانه">
        <div className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-x-reverse divide-[#e6e2da] overflow-hidden">
          <div className="p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11.5px] font-medium text-[#526070] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>کاربر فعال در لحظه</span>
            </span>
            <span className="text-2xl font-bold tabular-nums text-emerald-700">
              {toPersianDigits(uniqueActiveUsersCount)}
            </span>
            <span className="text-[11px] text-[#667382] tabular-nums">
              {toPersianDigits(activeSessions.length)} تب / نشست باز همزمان
            </span>
          </div>

          <div className="p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11.5px] font-medium text-[#526070] flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-indigo-600" />
              <span>تعداد بازدید</span>
            </span>
            <span className="text-2xl font-bold tabular-nums text-[#142233]">
              {toPersianDigits(totalVisits)}
            </span>
            <span className="text-[11px] text-[#667382] tabular-nums">
              {toPersianDigits(state.totalLogins)} ورود · {toPersianDigits(state.totalViews)} بازدید صفحه
            </span>
          </div>

          <div className="p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11.5px] font-medium text-[#526070] flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-sky-600" />
              <span>تعداد دانلودها و خروجی‌ها</span>
            </span>
            <span className="text-2xl font-bold tabular-nums text-sky-700">
              {toPersianDigits(state.totalDownloads)}
            </span>
            <span className="text-[11px] text-[#667382]">
              اکسل، الگو، گزارش و آرشیو
            </span>
          </div>

          <div className="p-4 flex flex-col justify-between gap-1.5">
            <span className="text-[11.5px] font-medium text-[#526070] flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-amber-600" />
              <span>بارگذاری‌ها و اقدامات کارتابل</span>
            </span>
            <span className="text-2xl font-bold tabular-nums text-[#142233]">
              {toPersianDigits(state.totalUploads + state.totalWorkflowActions)}
            </span>
            <span className="text-[11px] text-[#667382] tabular-nums">
              {toPersianDigits(state.totalUploads)} بارگذاری · {toPersianDigits(state.totalWorkflowActions)} ثبت/تایید
            </span>
          </div>
        </div>
      </section>

      {/* Active Users Live List */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] bg-[#f8f6f2] flex items-center justify-between gap-2">
          <h3 className="text-xs sm:text-[13px] font-bold text-[#142233] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>افرادی که در حال حاضر در سامانه هستند</span>
          </h3>
          <span className="text-[11px] text-[#5e6c7c] tabular-nums">
            {toPersianDigits(activeSessions.length)} نشست فعال
          </span>
        </div>

        {activeSessions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#efece6] text-[11px] font-semibold text-[#566474] bg-[#faf8f4]">
                  <th className="py-2.5 px-4 whitespace-nowrap">نام کاربر</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">کد پرسنلی</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">شرکت / حوزه</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">بخش فعلی</th>
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">آخرین فعالیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece6]">
                {activeSessions.map(s => (
                  <tr key={s.sessionId} className="hover:bg-[#faf8f4]">
                    <td className="py-2.5 px-4 font-bold text-[#142233] whitespace-nowrap">
                      {s.userName}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#3b4b5d] tabular-nums whitespace-nowrap">
                      {toPersianDigits(s.personnelCode)}
                    </td>
                    <td className="py-2.5 px-3 text-[#526070] whitespace-nowrap">
                      {s.company ? COMPANIES[s.company]?.shortName || s.company : 'معاونت / مدیرکل'}
                    </td>
                    <td className="py-2.5 px-3 text-[#1c4b62] font-semibold whitespace-nowrap">
                      {getSectionDisplayLabel(s.currentView)}
                    </td>
                    <td className="py-2.5 px-4 text-left text-[#6b7785] tabular-nums whitespace-nowrap">
                      {s.lastSeenTimeFa}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-[#6b7785]">
            در حال حاضر نشست فعالی ثبت نشده است.
          </div>
        )}
      </section>

      {/* Breakdowns: Section Views & Top Downloads */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 space-y-3">
          <h3 className="text-xs sm:text-[13px] font-bold text-[#142233]">
            میزان بازدید به تفکیک بخش‌های سامانه
          </h3>
          {sectionBreakdown.entries.length > 0 ? (
            <div className="space-y-2.5">
              {sectionBreakdown.entries.map(item => {
                const pct = Math.max(4, Math.round((item.count / sectionBreakdown.max) * 100));
                return (
                  <div key={item.section} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-[#2c3d50] truncate">{item.label}</span>
                      <span className="font-bold text-[#142233] tabular-nums shrink-0">
                        {toPersianDigits(item.count)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#efece6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1b2e44]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#6b7785]">
              هنوز بازدیدی ثبت نشده است.
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 space-y-3">
          <h3 className="text-xs sm:text-[13px] font-bold text-[#142233]">
            پربازدیدترین دانلودها و خروجی‌ها
          </h3>
          {downloadBreakdown.entries.length > 0 ? (
            <div className="space-y-2.5">
              {downloadBreakdown.entries.map(item => {
                const pct = Math.max(4, Math.round((item.count / downloadBreakdown.max) * 100));
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-[#2c3d50] truncate" title={item.label}>
                        {item.label}
                      </span>
                      <span className="font-bold text-emerald-700 tabular-nums shrink-0">
                        {toPersianDigits(item.count)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#efece6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#6b7785]">
              هنوز دانلود یا خروجی‌ای ثبت نشده است.
            </div>
          )}
        </div>
      </section>

      {/* Per-User Summary Table */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] bg-[#f8f6f2]">
          <h3 className="text-xs sm:text-[13px] font-bold text-[#142233]">
            خلاصه میزان استفاده به تفکیک کاربر
          </h3>
        </div>
        {userBreakdown.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#efece6] text-[11px] font-semibold text-[#566474] bg-[#faf8f4]">
                  <th className="py-2.5 px-4 whitespace-nowrap">نام کاربر</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">شرکت / حوزه</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ورود</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">بازدید بخش</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">دانلود</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">بارگذاری</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">اقدام کارتابل</th>
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">آخرین فعالیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece6]">
                {userBreakdown.map(row => (
                  <tr key={row.personnelCode} className="hover:bg-[#faf8f4]">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-bold text-[#142233]">{row.userName}</div>
                      <div className="text-[10.5px] text-[#6b7785] font-mono tabular-nums">
                        {toPersianDigits(row.personnelCode)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#526070] whitespace-nowrap">
                      {row.company ? COMPANIES[row.company]?.shortName || row.company : 'معاونت / مدیرکل'}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">{toPersianDigits(row.logins)}</td>
                    <td className="py-2.5 px-3 tabular-nums">{toPersianDigits(row.views)}</td>
                    <td className="py-2.5 px-3 tabular-nums font-semibold text-emerald-700">
                      {toPersianDigits(row.downloads)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums font-semibold text-sky-700">
                      {toPersianDigits(row.uploads)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">{toPersianDigits(row.workflow)}</td>
                    <td className="py-2.5 px-4 text-left text-[#6b7785] tabular-nums whitespace-nowrap">
                      {row.lastSeenText}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-[#6b7785]">
            هنوز فعالیتی برای کاربران ثبت نشده است.
          </div>
        )}
      </section>

      {/* Activity Log */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#e6e2da] bg-[#f8f6f2] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h3 className="text-xs sm:text-[13px] font-bold text-[#142233]">
            تاریخچه اخیر فعالیت‌ها ({toPersianDigits(filteredEvents.length)} مورد)
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={eventFilter}
              onChange={e => setEventFilter(e.target.value as EventFilter)}
              aria-label="فیلتر نوع فعالیت"
              className="px-2.5 py-1.5 rounded-lg border border-[#d8d4cb] bg-white text-xs text-[#152233]"
            >
              <option value="ALL">همه فعالیت‌ها</option>
              <option value="login">ورود به سامانه</option>
              <option value="view">بازدید بخش</option>
              <option value="download">دانلود / خروجی</option>
              <option value="upload">بارگذاری فایل</option>
              <option value="workflow">اقدام کارتابل</option>
              <option value="settings">تغییر تنظیمات</option>
            </select>

            <div className="relative w-48">
              <Search className="w-3.5 h-3.5 text-[#7c8794] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="جستجو..."
                className="w-full pr-8 pl-7 py-1.5 rounded-lg border border-[#d8d4cb] bg-white text-xs text-[#152233]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="پاک کردن جستجو"
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-[#7c8794] hover:text-[#142233] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {filteredEvents.length > 0 ? (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="sticky top-0 bg-[#faf8f4] border-b border-[#efece6] text-[11px] font-semibold text-[#566474]">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">زمان</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">نوع</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">شرح</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">کاربر</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">جزئیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece6]">
                {filteredEvents.slice(0, 120).map(ev => (
                  <tr key={ev.id} className="hover:bg-[#faf8f4]">
                    <td className="py-2 px-4 whitespace-nowrap text-[11px] text-[#6b7785] tabular-nums">
                      {ev.dateFa} · {ev.timeFa}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${getEventBadgeClasses(
                          ev.type
                        )}`}
                      >
                        {getEventTypeLabel(ev.type)}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-semibold text-[#142233]">{ev.label}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-[#3b4b5d]">
                      {ev.userName}
                      {ev.company ? ` (${COMPANIES[ev.company]?.shortName || ev.company})` : ''}
                    </td>
                    <td className="py-2 px-4 text-[11px] text-[#5c6a79] max-w-[240px] truncate" title={ev.detail}>
                      {ev.detail || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-[#6b7785]">
            موردی برای نمایش وجود ندارد.
          </div>
        )}
      </section>
    </div>
  );
};
