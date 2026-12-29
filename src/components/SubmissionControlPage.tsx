import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  Unlock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  COMPANIES,
  CompanyCode,
  CompanySubmissionOverride,
  CompanySubmissionOverrideMode,
  SubmissionControlSettings
} from '../types';
import { getTodayPersianDate, toPersianDigits } from '../utils/formatters';
import {
  DEFAULT_SUBMISSION_CONTROL_SETTINGS,
  evaluateCompanyRuleAccess,
  normalizeJalaliComparable
} from '../utils/submissionControl';
import { PersianDatePicker } from './PersianDatePicker';

interface SubmissionControlPageProps {
  onClose: () => void;
}

const MANAGED_COMPANIES: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ'];

export const SubmissionControlPage: React.FC<SubmissionControlPageProps> = ({
  onClose
}) => {
  const { submissionControl, updateSubmissionControl } = useApp();
  const [draft, setDraft] = useState<SubmissionControlSettings>(() => ({
    ...submissionControl,
    companyOverrides: { ...(submissionControl.companyOverrides || {}) }
  }));

  const todayPersian = useMemo(() => getTodayPersianDate(), []);

  const globalStatus = useMemo(
    () => evaluateCompanyRuleAccess(draft, undefined, 'request_submission', todayPersian),
    [draft, todayPersian]
  );

  const hasDateOrderError = useMemo(() => {
    const start = normalizeJalaliComparable(draft.startDate);
    const end = normalizeJalaliComparable(draft.deadlineDate);
    return Boolean(start && end && start > end);
  }, [draft.startDate, draft.deadlineDate]);

  const setCompanyOverrideField = (
    code: CompanyCode,
    patch: Partial<CompanySubmissionOverride>
  ) => {
    setDraft(prev => {
      const current: CompanySubmissionOverride = prev.companyOverrides[code] || {
        mode: 'default'
      };
      const next: CompanySubmissionOverride = {
        ...current,
        ...patch
      };
      const nextOverrides = { ...prev.companyOverrides };
      if (next.mode === 'default' && !next.note && !next.customDeadlineDate) {
        delete nextOverrides[code];
      } else {
        nextOverrides[code] = next;
      }
      return {
        ...prev,
        companyOverrides: nextOverrides
      };
    });
  };

  const handleSave = () => {
    if (hasDateOrderError) return;
    updateSubmissionControl(draft);
  };

  const handleResetAll = () => {
    setDraft({
      ...DEFAULT_SUBMISSION_CONTROL_SETTINGS,
      companyOverrides: {}
    });
  };

  return (
    <div className="space-y-5 text-[#152233]">
      {/* Header Banner */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
              globalStatus.allowed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {globalStatus.allowed ? (
              <Unlock className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[#142233]">
                مدیریت مهلت و قفل بارگذاری اطلاعات
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                  globalStatus.allowed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span>وضعیت کل صنعت: {globalStatus.statusLabel}</span>
              </span>
            </div>
            {submissionControl.updatedAt && (
              <div className="text-[11px] text-[#6b7785] tabular-nums">
                آخرین ذخیره: {submissionControl.updatedAt}
                {submissionControl.updatedByName ? ` · توسط ${submissionControl.updatedByName}` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d8d4cb] bg-white hover:bg-[#f7f5f0] text-[#526070] text-xs font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>بازکردن همه</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={hasDateOrderError}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>ذخیره تنظیمات</span>
          </button>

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

      {/* Instant Switches */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
            draft.isRequestSubmissionClosed
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-white border-[#d8d4cb]'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#142233]">
                بارگذاری گروهی و ثبت درخواست جذب
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setDraft(prev => ({
                ...prev,
                isRequestSubmissionClosed: !prev.isRequestSubmissionClosed
              }))
            }
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors border ${
              draft.isRequestSubmissionClosed
                ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
            }`}
          >
            {draft.isRequestSubmissionClosed ? 'بسته (باز کن)' : 'باز (ببند)'}
          </button>
        </div>

        <div
          className={`rounded-2xl border p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
            draft.isDailyExcelClosed
              ? 'bg-amber-50/70 border-amber-200'
              : 'bg-white border-[#d8d4cb]'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#142233]">
                بارگذاری اکسل روزانه ساختار و نیروی انسانی
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setDraft(prev => ({
                ...prev,
                isDailyExcelClosed: !prev.isDailyExcelClosed
              }))
            }
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors border ${
              draft.isDailyExcelClosed
                ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-600'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
            }`}
          >
            {draft.isDailyExcelClosed ? 'بسته (باز کن)' : 'باز (ببند)'}
          </button>
        </div>
      </section>

      {/* Global Jalali Deadline & Message */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#9c6a1a]" />
          <h3 className="text-sm font-bold text-[#142233]">
            بازه زمانی مجاز ارسال درخواست‌های جذب (تاریخ امروز: {toPersianDigits(todayPersian)})
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-[#2c3d50]">
                تاریخ شروع ارسال (اختیاری)
              </label>
              {draft.startDate && (
                <button
                  type="button"
                  onClick={() => setDraft(prev => ({ ...prev, startDate: '' }))}
                  className="text-[11px] text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  پاک کردن
                </button>
              )}
            </div>
            <PersianDatePicker
              value={draft.startDate || ''}
              onChange={date => setDraft(prev => ({ ...prev, startDate: date }))}
              placeholder="انتخاب تاریخ شروع..."
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-[#2c3d50]">
                مهلت پایان ارسال (اختیاری)
              </label>
              {draft.deadlineDate && (
                <button
                  type="button"
                  onClick={() => setDraft(prev => ({ ...prev, deadlineDate: '' }))}
                  className="text-[11px] text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  پاک کردن
                </button>
              )}
            </div>
            <PersianDatePicker
              value={draft.deadlineDate || ''}
              onChange={date => setDraft(prev => ({ ...prev, deadlineDate: date }))}
              placeholder="انتخاب تاریخ مهلت پایان..."
            />
          </div>
        </div>

        {hasDateOrderError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>تاریخ شروع ارسال نباید از تاریخ مهلت پایان بزرگ‌تر باشد.</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-[#2c3d50]">
            پیام نمایشی به کاربران هنگام بسته بودن یا اتمام مهلت (اختیاری)
          </label>
          <textarea
            rows={2}
            value={draft.closureMessage || ''}
            onChange={e => setDraft(prev => ({ ...prev, closureMessage: e.target.value }))}
            placeholder="مثال: مهلت ارسال درخواست‌های جذب به پایان رسیده است؛ برای درخواست تمدید موردی با معاونت طرح و برنامه‌ریزی هماهنگ فرمایید."
            className="w-full rounded-xl border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white px-3 py-2 text-xs text-[#152233] placeholder:text-[#8692a0] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35 focus:border-[#b5812e]"
          />
        </div>
      </section>

      {/* Per-Company Overrides */}
      <section className="rounded-2xl bg-white border border-[#d8d4cb] shadow-[0_1px_2px_rgba(20,34,51,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e6e2da] bg-[#f8f6f2] space-y-0.5">
          <h3 className="text-sm font-bold text-[#142233]">
            استثنا و تمدید موردی به تفکیک شرکت و ستاد
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#efece6] bg-[#faf8f4] text-[11px] font-semibold text-[#566474]">
                <th className="py-2.5 px-4 whitespace-nowrap">شرکت / حوزه</th>
                <th className="py-2.5 px-3 whitespace-nowrap">وضعیت نهایی فعلی</th>
                <th className="py-2.5 px-3 whitespace-nowrap">حالت دسترسی</th>
                <th className="py-2.5 px-3 whitespace-nowrap">مهلت تمدید اختصاصی</th>
                <th className="py-2.5 px-4 whitespace-nowrap">توضیح / پیام اختصاصی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efece6]">
              {MANAGED_COMPANIES.map(code => {
                const override = draft.companyOverrides[code];
                const mode: CompanySubmissionOverrideMode = override?.mode || 'default';
                const effective = evaluateCompanyRuleAccess(
                  draft,
                  code,
                  'request_submission',
                  todayPersian
                );

                return (
                  <tr key={code} className="hover:bg-[#faf8f4]/70 align-middle">
                    <td className="py-3 px-4 font-bold text-[#142233] whitespace-nowrap">
                      {code === 'HQ' ? 'ستاد و واحدهای مستقل' : COMPANIES[code].shortName}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${
                          effective.allowed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {effective.allowed ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : (
                          <Lock className="w-3 h-3 shrink-0" />
                        )}
                        <span>{effective.statusLabel}</span>
                      </span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        value={mode}
                        onChange={e =>
                          setCompanyOverrideField(code, {
                            mode: e.target.value as CompanySubmissionOverrideMode
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#d8d4cb] bg-white text-xs text-[#152233] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35"
                      >
                        <option value="default">مطابق قانون کلی</option>
                        <option value="open">باز (تمدید موردی)</option>
                        <option value="closed">بسته (قفل اختصاصی)</option>
                      </select>
                    </td>

                    <td className="py-3 px-3 min-w-[180px]">
                      {mode === 'open' ? (
                        <div className="flex items-center gap-1.5">
                          <PersianDatePicker
                            value={override?.customDeadlineDate || ''}
                            onChange={date =>
                              setCompanyOverrideField(code, { customDeadlineDate: date })
                            }
                            placeholder="بدون محدودیت"
                          />
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#9aa3ae]">—</span>
                      )}
                    </td>

                    <td className="py-3 px-4 min-w-[220px]">
                      <input
                        type="text"
                        value={override?.note || ''}
                        onChange={e =>
                          setCompanyOverrideField(code, { note: e.target.value })
                        }
                        placeholder={
                          mode === 'closed'
                            ? 'دلیل قفل برای این شرکت...'
                            : mode === 'open'
                            ? 'توضیح تمدید...'
                            : 'اختیاری'
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#d8d4cb] bg-[#faf8f4] focus:bg-white text-[11.5px] text-[#152233] placeholder:text-[#9aa3ae] focus:outline-none focus:ring-2 focus:ring-[#b5812e]/35"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  );
};
