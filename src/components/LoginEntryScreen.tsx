import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Info,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COMPANIES, CompanyCode, User } from '../types';
import { getUserApprovalLevel, isSuperAdminUser } from '../utils/approvalWorkflow';
import { getTodayPersianDate, toEnglishDigits, toPersianDigits } from '../utils/formatters';
import armLogo from '../assets/arm.png';
import oilIndustryBg from '../assets/images/oil_industry_header_1795403525580.jpg';

interface LoginEntryScreenProps {
  onEnter: (user: User) => void;
}

type ScopeKey = 'ADMIN' | 'DEPUTY' | CompanyCode;

const SCOPE_ORDER: ScopeKey[] = ['ADMIN', 'DEPUTY', 'HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

const getScopeLabel = (scope: ScopeKey): string => {
  if (scope === 'ADMIN') return 'ادمین سامانه (دسترسی کامل و نامحدود)';
  if (scope === 'DEPUTY') return 'اداره کل آموزش، برنامه‌ریزی و تحول اداری';
  return COMPANIES[scope].name;
};

const getUserRoleLabel = (u: User): string => {
  if (isSuperAdminUser(u)) return 'ادمین (دسترسی کامل و بدون محدودیت)';
  if (u.personnelCode === '563254') return 'معاون طرح و برنامه‌ریزی نیروی انسانی';
  if (u.personnelCode === '552200') return 'مدیرکل آموزش، برنامه‌ریزی و تحول اداری';
  if (u.role === 'admin') return 'راهبر سامانه';
  if (u.personnelCode === '615695') return 'مدیر منابع انسانی شرکت ملی نفت ایران';
  if (u.personnelCode === '510846') return 'مدیر منابع انسانی شرکت ملی گاز ایران';
  if (u.personnelCode === '537730') return 'مدیر منابع انسانی شرکت ملی صنایع پتروشیمی';
  if (u.personnelCode === '559487') return 'مدیر منابع انسانی شرکت ملی پالایش و پخش فرآورده‌های نفتی';
  if (u.personnelCode === '593074') return 'مدیر کل منابع انسانی ستاد';
  if (u.company === 'NIGC') return 'رئیس برنامه‌ریزی شرکت ملی گاز ایران';
  if (u.company === 'NIOC') return 'رئیس برنامه‌ریزی شرکت ملی نفت ایران';
  if (u.company === 'NPC') return 'رئیس برنامه‌ریزی شرکت ملی صنایع پتروشیمی';
  if (u.company === 'NIORDC') return 'رئیس برنامه‌ریزی شرکت ملی پالایش و پخش';
  if (u.company === 'HQ') return 'رئیس برنامه‌ریزی ستاد وزارت نفت';
  if (u.company === 'INDEP') return 'رئیس برنامه‌ریزی واحدهای مستقل وابسته';
  return u.title || 'کاربر سامانه';
};

const getUserSortOrder = (u: User): number => {
  if (isSuperAdminUser(u)) return -2;
  if (u.personnelCode === '552200') return -1;
  if (u.personnelCode === '563254') return 0;
  const level = getUserApprovalLevel(u);
  if (level === 'deputy') return 0;
  if (level === 'hr_manager') return 1;
  if (level === 'planning_head') return 2;
  return 3;
};

export const LoginEntryScreen: React.FC<LoginEntryScreenProps> = ({ onEnter }) => {
  const { users } = useApp();

  const [entryMethod, setEntryMethod] = useState<'role' | 'code'>('role');
  const [selectedScope, setSelectedScope] = useState<ScopeKey | ''>('');
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [bgFailed, setBgFailed] = useState(false);

  const todayFa = useMemo(() => getTodayPersianDate(), []);

  const scopeGroups = useMemo(() => {
    const map = new Map<ScopeKey, User[]>();
    for (const u of users) {
      const key: ScopeKey = isSuperAdminUser(u)
        ? 'ADMIN'
        : u.role === 'admin'
        ? 'DEPUTY'
        : (u.company || 'HQ');
      const existing = map.get(key) || [];
      existing.push(u);
      map.set(key, existing);
    }
    return SCOPE_ORDER
      .filter(k => (map.get(k) || []).length > 0)
      .map(key => ({
        key,
        label: getScopeLabel(key),
        users: (map.get(key) || []).sort((a, b) => getUserSortOrder(a) - getUserSortOrder(b))
      }));
  }, [users]);

  const activeScopeUsers = useMemo(() => {
    if (!selectedScope) return [];
    return scopeGroups.find(g => g.key === selectedScope)?.users || [];
  }, [scopeGroups, selectedScope]);

  const selectedUser = useMemo(() => {
    if (!selectedCode) return null;
    return users.find(u => u.personnelCode === selectedCode) || null;
  }, [users, selectedCode]);

  const handleScopeChange = (val: string) => {
    const nextScope = val as ScopeKey | '';
    setSelectedScope(nextScope);
    setErrorMessage('');
    if (!nextScope) {
      setSelectedCode('');
      return;
    }
    const groupUsers = scopeGroups.find(g => g.key === nextScope)?.users || [];
    if (groupUsers.length === 1) {
      setSelectedCode(groupUsers[0].personnelCode);
    } else {
      setSelectedCode('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (entryMethod === 'role') {
      if (!selectedScope) {
        setErrorMessage('لطفاً ابتدا حوزه سازمانی را انتخاب کنید.');
        return;
      }
      if (!selectedUser) {
        setErrorMessage('لطفاً جایگاه سازمانی یا کاربر مورد نظر را انتخاب کنید.');
        return;
      }
      onEnter(selectedUser);
      return;
    }

    const normalized = toEnglishDigits(manualCode.trim()).replace(/\s+/g, '');
    if (!normalized) {
      setErrorMessage('لطفاً کد پرسنلی را وارد کنید.');
      return;
    }
    const found = users.find(
      u => toEnglishDigits(u.personnelCode).trim() === normalized
    );
    if (!found) {
      setErrorMessage('کد پرسنلی واردشده در فهرست کاربران مجاز یافت نشد.');
      return;
    }
    onEnter(found);
  };

  const isSubmitDisabled =
    entryMethod === 'role' ? !selectedUser : manualCode.trim().length === 0;

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#eef0f3] text-[#172230] font-['Vazirmatn_FD','Vazirmatn',system-ui,sans-serif]">
      {/* Right Brand & Visual Panel (RTL First Column) */}
      <aside className="relative lg:w-[54%] xl:w-[56%] min-h-[280px] lg:min-h-screen bg-[#0d1622] text-white flex flex-col justify-between overflow-hidden shrink-0 lg:border-l lg:border-[#c9a363]/25">
        {!bgFailed ? (
          <img
            src={oilIndustryBg}
            alt="تاسیسات و صنعت نفت جمهوری اسلامی ایران"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/15 to-slate-950/48 pointer-events-none"
        />

        {/* Official Emblem Header */}
        <div className="relative z-10 px-6 sm:px-10 lg:px-12 pt-7 sm:pt-10 flex items-center gap-3.5 drop-shadow-[0_1px_6px_rgba(2,6,23,0.75)]">
          <div className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0">
            <img
              src={armLogo}
              alt="نشان رسمی وزارت نفت جمهوری اسلامی ایران"
              className="w-full h-full object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-[15px] font-bold text-white leading-snug">
              وزارت نفت جمهوری اسلامی ایران
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 leading-snug">
              <span className="text-xs text-slate-300">
                معاونت توسعه مدیریت و سرمایه انسانی
              </span>
              <span aria-hidden="true" className="text-xs text-slate-300/70">
                -
              </span>
              <span className="text-[11.5px] text-slate-300/85">
                اداره کل آموزش، برنامه‌ریزی و تحول اداری
              </span>
            </div>
          </div>
        </div>

        {/* Main Identity & Concise System Scope */}
        <div className="relative z-10 px-6 sm:px-10 lg:px-10 xl:px-12 py-8 lg:py-12 w-full">
          <div className="space-y-3 drop-shadow-[0_1px_8px_rgba(2,6,23,0.8)]">
            <h1 className="text-xl sm:text-2xl lg:text-[22px] xl:text-[26px] 2xl:text-[30px] font-bold tracking-tight text-white leading-snug lg:whitespace-nowrap">
              سامانه برنامه‌ریزی نیروی انسانی صنعت نفت
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-100/95 leading-relaxed max-w-2xl">
              بستر یکپارچه مدیریت جذب و تامین نیرو و پایش تحلیلی سرمایه انسانی در سطح صنعت نفت.
            </p>
          </div>
        </div>
      </aside>

      {/* Left Clean Authentication Column */}
      <main className="flex-1 flex flex-col justify-between px-6 sm:px-10 lg:px-12 xl:px-16 py-8 sm:py-10 bg-gradient-to-br from-[#eef1f5] via-[#f4f1ea] to-[#ebe6dd]">
        {/* Spacer for balanced vertical centering on desktop */}
        <div className="hidden lg:block" aria-hidden="true" />

        <div className="w-full max-w-[420px] mx-auto space-y-7 my-auto py-4">
          <header className="space-y-2 text-right">
            <h2 className="text-xl sm:text-2xl font-bold text-[#152233] tracking-tight">
              ورود به سامانه
            </h2>
            <p className="text-xs sm:text-sm text-[#4a596a] leading-relaxed">
              برای ورود به میزکار، حوزه سازمانی و جایگاه کاربری خود را انتخاب کنید.
            </p>
          </header>

          {/* Clean Mode Switcher */}
          <div
            role="tablist"
            aria-label="روش ورود به سامانه"
            className="flex border-b border-[#d5d2c9] gap-6 text-xs sm:text-[13px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={entryMethod === 'role'}
              onClick={() => {
                setEntryMethod('role');
                setErrorMessage('');
              }}
              className={`pb-2.5 font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                entryMethod === 'role'
                  ? 'border-[#b5812e] text-[#18283a]'
                  : 'border-transparent text-[#5e6b7a] hover:text-[#18283a]'
              }`}
            >
              انتخاب جایگاه سازمانی
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMethod === 'code'}
              onClick={() => {
                setEntryMethod('code');
                setErrorMessage('');
              }}
              className={`pb-2.5 font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                entryMethod === 'code'
                  ? 'border-[#b5812e] text-[#18283a]'
                  : 'border-transparent text-[#5e6b7a] hover:text-[#18283a]'
              }`}
            >
              ورود با کد پرسنلی
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {entryMethod === 'role' ? (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="entry-scope-select"
                    className="block text-xs font-semibold text-[#1e2f42]"
                  >
                    حوزه سازمانی / شرکت
                  </label>
                  <div className="relative">
                    <select
                      id="entry-scope-select"
                      value={selectedScope}
                      onChange={e => handleScopeChange(e.target.value)}
                      className="w-full appearance-none rounded-xl bg-white/95 border border-[#c8ced6] hover:border-[#8e9aa8] focus:border-[#1c3047] focus:ring-2 focus:ring-[#1c3047]/15 px-3.5 pl-10 py-3 text-sm text-[#152233] outline-none transition-colors cursor-pointer"
                    >
                      <option value="">انتخاب حوزه سازمانی...</option>
                      {scopeGroups.map(group => (
                        <option key={group.key} value={group.key}>
                          {group.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="w-4 h-4 text-[#5a6878] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="entry-user-select"
                    className="block text-xs font-semibold text-[#1e2f42]"
                  >
                    جایگاه سازمانی / کاربر
                  </label>
                  <div className="relative">
                    <select
                      id="entry-user-select"
                      value={selectedCode}
                      disabled={!selectedScope}
                      onChange={e => {
                        setSelectedCode(e.target.value);
                        setErrorMessage('');
                      }}
                      className="w-full appearance-none rounded-xl bg-white/95 border border-[#c8ced6] hover:border-[#8e9aa8] disabled:bg-[#e8e7e2] disabled:text-[#78828e] disabled:border-[#d5d2c9] disabled:cursor-not-allowed focus:border-[#1c3047] focus:ring-2 focus:ring-[#1c3047]/15 px-3.5 pl-10 py-3 text-sm text-[#152233] outline-none transition-colors cursor-pointer"
                    >
                      <option value="">
                        {selectedScope
                          ? 'انتخاب جایگاه سازمانی...'
                          : 'ابتدا حوزه سازمانی را انتخاب کنید'}
                      </option>
                      {activeScopeUsers.map(u => {
                        const roleLabel = getUserRoleLabel(u);
                        const trimmedName = (u.name || '').trim();
                        const optionLabel =
                          trimmedName && trimmedName !== roleLabel
                            ? `${roleLabel} — ${trimmedName}`
                            : roleLabel;
                        return (
                          <option key={u.personnelCode} value={u.personnelCode}>
                            {optionLabel}
                          </option>
                        );
                      })}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="w-4 h-4 text-[#5a6878] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="entry-personnel-code"
                  className="block text-xs font-semibold text-[#1e2f42]"
                >
                  کد پرسنلی
                </label>
                <input
                  id="entry-personnel-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  placeholder="کد پرسنلی خود را وارد کنید"
                  value={manualCode}
                  onChange={e => {
                    setManualCode(e.target.value);
                    setErrorMessage('');
                  }}
                  className="w-full rounded-xl bg-white/95 border border-[#c8ced6] hover:border-[#8e9aa8] focus:border-[#1c3047] focus:ring-2 focus:ring-[#1c3047]/15 px-3.5 py-3 text-sm text-[#152233] outline-none transition-colors tabular-nums"
                />
              </div>
            )}

            {/* Selected User Summary Line (only when chosen) */}
            {entryMethod === 'role' && selectedUser && (
              <div className="flex items-center justify-between gap-3 text-xs text-[#3b4b5c] border-t border-[#d5d2c9] pt-3.5">
                <span className="truncate font-semibold text-[#152233]">
                  {selectedUser.name}
                </span>
                <span className="text-[#5e6b7a] tabular-nums shrink-0">
                  کد پرسنلی: {toPersianDigits(selectedUser.personnelCode)}
                </span>
              </div>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-700 leading-relaxed"
              >
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1b2e44] hover:bg-[#132233] disabled:bg-[#d8d9d4] disabled:text-[#667280] disabled:cursor-not-allowed text-white text-sm font-bold py-3 px-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b5812e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe8]"
            >
              <span>ورود به سامانه</span>
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </button>

            <div className="flex items-start gap-2 text-[11.5px] text-[#556372] leading-relaxed pt-1">
              <Info className="w-4 h-4 text-[#7c8794] shrink-0 mt-0.5" />
              <span>
                ورود در نسخه فعلی بدون نیاز به رمز عبور فعال است و با انتخاب کاربر، مستقیماً به میزکار همان جایگاه سازمانی وارد می‌شوید.
              </span>
            </div>
          </form>
        </div>

        {/* Clean Institutional Footer (No internal actions, no data badges) */}
        <footer className="border-t border-[#d5d2c9] pt-5 mt-8 text-[11px] text-[#556372] flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-[420px] lg:max-w-none mx-auto w-full">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#7c8794] shrink-0" />
            <span>
              محتوای سامانه محرمانه و ویژه بهره‌برداری مجاز وزارت نفت و شرکت‌های تابعه است.
            </span>
          </div>
          <span className="tabular-nums shrink-0 text-[#6c7886]">{todayFa}</span>
        </footer>
      </main>
    </div>
  );
};
