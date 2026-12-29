import React, { useMemo } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarClock,
  Landmark,
  MapPinned,
  Menu,
  Route,
  Scale,
  Sparkles,
  UserCog,
  Wand2,
  Workflow
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COMPANIES } from '../types';
import { getTodayPersianDate, toPersianDigits } from '../utils/formatters';
import { canUserAccessCompany, getUserApprovalLevel, isSuperAdminUser } from '../utils/approvalWorkflow';
import armLogo from '../assets/arm.png';
import oilIndustryHeaderBg from '../assets/images/oil_industry_header_1795403525580.jpg';

export type ActiveViewMode =
  | 'home'
  | 'positions'
  | 'recruitment_need_bank'
  | 'submission_control'
  | 'usage_stats'
  | 'user_management'
  | 'analytics'
  | 'analytical_report'
  | 'smart_report'
  | 'workforce_balance'
  | 'facilities_map'
  | 'bpmn'
  | 'help'
  | 'career';

export const Header: React.FC<{
  activeView: ActiveViewMode;
  onSelectView: (view: ActiveViewMode) => void;
  onOpenMobileMenu?: () => void;
  onOpenAnalytics?: () => void;
  isAnalyticsOpen?: boolean;
}> = ({ activeView, onSelectView, onOpenMobileMenu }) => {
  const {
    currentUser,
    positions,
    isUsingRealData
  } = useApp();

  const currentCompany = currentUser.company ? COMPANIES[currentUser.company] : null;
  const isCompanyScoped = currentUser.role === 'manager' && Boolean(currentUser.company);
  const scopedPositionsCount = useMemo(() => {
    if (isCompanyScoped) {
      return positions.filter(p => canUserAccessCompany(currentUser, p.company)).length;
    }
    return positions.length;
  }, [positions, isCompanyScoped, currentUser]);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isDeputy = currentUser.role === 'admin' || getUserApprovalLevel(currentUser) === 'deputy';

  const effectiveView: ActiveViewMode = useMemo(() => {
    if (
      !isSuperAdmin &&
      (activeView === 'user_management' ||
        activeView === 'usage_stats' ||
        activeView === 'submission_control')
    ) {
      return 'home';
    }
    if (
      !isDeputy &&
      (activeView === 'bpmn' ||
        activeView === 'career' ||
        activeView === 'workforce_balance' ||
        activeView === 'recruitment_need_bank')
    ) {
      return 'home';
    }
    return activeView;
  }, [activeView, isDeputy, isSuperAdmin]);

  const activeSectionMeta = useMemo(() => {
    const scopeLabel = currentCompany
      ? currentCompany.name
      : 'وزارت نفت و شرکت‌های تابعه (نمای جامع کل صنعت)';

    switch (effectiveView) {
      case 'positions':
        return {
          icon: Briefcase,
          iconColorClass: 'text-emerald-300',
          badge: 'مدیریت جذب و تامین نیروی انسانی',
          meta: scopeLabel,
          title: 'برنامه‌های جذب و تامین نیروی انسانی',
          description:
            'مدیریت سمت‌های بلاتصدی و شاغل، پایش ساختار سازمانی و پیگیری درخواست‌های جذب'
        };
      case 'recruitment_need_bank':
        return {
          icon: Landmark,
          iconColorClass: 'text-emerald-300',
          badge: 'ویژه معاون طرح و برنامه‌ریزی و مدیرکل',
          meta: 'محافظت‌شده و مستقل از بارگذاری روزانه اکسل',
          title: 'بانک نیاز استخدامی صنعت نفت',
          description:
            'فهرست قفل‌شده سمت‌های تایید نهایی‌شده برای جذب از سوی معاون طرح و برنامه‌ریزی نیروی انسانی همراه با پایش تطبیقی اکسل روزانه و خروجی رسمی'
        };
      case 'submission_control':
        return {
          icon: CalendarClock,
          iconColorClass: 'text-amber-300',
          badge: 'ویژه ادمین سامانه',
          meta: 'کنترل دسترسی و بازه زمانی ارسال درخواست‌ها',
          title: 'مدیریت مهلت و قفل بارگذاری اطلاعات',
          description:
            'بستن و بازکردن فوری ارسال درخواست جذب و آپلود اکسل، تعیین مهلت شمسی و تعریف تمدید موردی به تفکیک هر شرکت'
        };
      case 'usage_stats':
        return {
          icon: Activity,
          iconColorClass: 'text-sky-300',
          badge: 'ویژه ادمین سامانه',
          meta: 'پایش زنده بازدید، کاربران فعال و دانلودها',
          title: 'آمار بازدید و میزان استفاده از سامانه',
          description:
            'مشاهده کاربران فعال در لحظه، تعداد بازدیدها، دانلودها، بارگذاری فایل‌ها و تاریخچه فعالیت کاربران'
        };
      case 'user_management':
        return {
          icon: UserCog,
          iconColorClass: 'text-amber-300',
          badge: 'ویژه ادمین سامانه',
          meta: 'مدیریت کامل حساب‌های کاربری و سطوح دسترسی',
          title: 'مدیریت کاربران و دسترسی‌ها',
          description:
            'افزودن، ویرایش، تغییر نقش و حوزه سازمانی و حذف کاربران سامانه بدون محدودیت'
        };
      case 'analytics':
        return {
          icon: Sparkles,
          iconColorClass: 'text-emerald-300',
          badge: currentUser.role === 'admin' ? 'داشبورد سازمان و نیروی انسانی' : 'داشبورد تحلیلی جذب',
          meta: scopeLabel,
          title: 'گزارش آماری وضعیت سمتهای سازمانی و نیروی انسانی شاغل در صنعت نفت',
          description:
            'پایش شاخص‌های کلیدی سمت‌های سازمانی، وضعیت تصدی، بازنشستگی، تحصیلات و ترکیب نیروی انسانی'
        };
      case 'analytical_report':
        return {
          icon: BarChart3,
          iconColorClass: 'text-indigo-300',
          badge: 'گزارش‌ساز و تحلیل چندمتغیره سرمایه انسانی',
          meta: scopeLabel,
          title: 'گزارش تحلیلی وضعیت نیروی انسانی بر اساس شاخص‌های انتخابی',
          description:
            'تولید گزارش‌های ترکیبی و جدول‌های متقاطع بر اساس خانواده شغلی، پایه سازمانی، پایه شخصی و مدارک تحصیلی'
        };
      case 'smart_report':
        return {
          icon: Wand2,
          iconColorClass: 'text-emerald-300',
          badge: 'تولید گزارش اختصاصی بر اساس متن درخواست',
          meta: scopeLabel,
          title: 'گزارش‌ساز هوشمند نیروی انسانی',
          description:
            'درخواست خود را به زبان فارسی بنویسید تا جدول‌های آماری، جدول تقاطعی، نمودار و تحلیل مدیریتی مستقیماً از داده‌های واقعی سامانه تولید شود'
        };
      case 'workforce_balance':
        return {
          icon: Scale,
          iconColorClass: 'text-emerald-300',
          badge: `تاریخ گزارش: ${getTodayPersianDate()}`,
          meta: `دامنه بررسی: ${toPersianDigits(scopedPositionsCount)} سمت · ${scopeLabel}`,
          title: 'تراز کمی، کیفی و ساختاری نیروی انسانی',
          description:
            'پایش یکپارچه تعادل نیروی انسانی شاغل در برابر ساختار سازمانی مصوب در سه محور کمی (ظرفیت، تصدی و ریسک بازنشستگی)، کیفی (انطباق پایه شخصی و شرایط احراز تحصیلی) و ساختاری (هرم سطوح شغلی، سمت‌های بلوکه و مشاغل کلیدی)'
        };
      case 'facilities_map':
        return {
          icon: MapPinned,
          iconColorClass: 'text-amber-300',
          badge: 'اطلس جغرافیایی صنعت نفت',
          meta: '۳۱ استان کشور · چهار شرکت اصلی',
          title: 'نقشه پراکندگی و اطلس تاسیسات صنعت نفت ایران',
          description:
            'نمایش تاسیسات در ۳۱ استان به تفکیک چهار شرکت اصلی نفت، گاز، پالایش و پخش و پتروشیمی'
        };
      case 'bpmn':
        return {
          icon: Workflow,
          iconColorClass: 'text-amber-300',
          badge: 'استاندارد مدل‌سازی فرآیندهای کسب‌وکار (OMG BPMN 2.0)',
          meta: 'نسخه مصوب ۱۴۰۴',
          title: 'فرآیند جامع گردش و تایید درخواست‌های تامین نیروی انسانی صنعت نفت',
          description:
            'نمودار ۴ شناسه سازمانی (Swimlanes)، وظایف کاربری، گیت‌وی‌های انحصاری (XOR)، شروط اعتبارسنجی چارت و اتصال زنده به وضعیت درخواست‌های فعال سامانه.'
        };
      case 'career':
        return {
          icon: Route,
          iconColorClass: 'text-indigo-300',
          badge: 'ویژه معاون طرح و برنامه‌ریزی نیروی انسانی',
          meta: 'چارچوب رسمی مشاغل و رده‌های سازمانی صنعت نفت',
          title: 'مسیر شغلی و کارراهه شغلی (Career Path & Ladder)',
          description:
            'طراحی و پایش پلکان ارتقای عمودی، چرخش افقی بین زیرخانواده‌های شغلی، الزامات شایستگی و آمادگی جانشینی در سطح صنعت نفت'
        };
      case 'help':
        return {
          icon: BookOpen,
          iconColorClass: 'text-amber-300',
          badge: 'راهنمای جامع سامانه',
          meta: 'مستندات و آموزش کاربری',
          title: 'آموزش سامانه برنامه‌ریزی نیروی انسانی صنعت نفت',
          description:
            'آشنایی گام‌به‌گام با سطوح دسترسی، فیلترهای جستجو، قواعد فرم درخواست جذب، چرخه سه‌مرحله‌ای تایید و داشبورد تحلیلی'
        };
      case 'home':
      default:
        return null;
    }
  }, [effectiveView, currentCompany, currentUser.role, scopedPositionsCount]);


  return (
    <header className="text-white border-b sticky top-0 z-30 bg-[#142233] border-[#c9a363]/25 shadow-sm">
      {/* Top Ministry Accent Bar */}
      <div className="relative z-10 w-full h-1 bg-gradient-to-r from-[#b5812e] via-[#d2a556] to-[#1e3550]" />

      <div className="relative z-10 max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between py-2 gap-3">
          {/* System Title with Official Ministry Emblem */}
          <div className="flex items-center gap-2.5 min-w-0">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#1b2e44]/90 border border-[#c9a363]/30 text-slate-200 hover:bg-[#233a54] transition-colors cursor-pointer shrink-0"
                aria-label="باز کردن منوی قابلیت‌ها"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}

            <div
              onClick={() => onSelectView('home')}
              className="flex items-center gap-3 cursor-pointer select-none group transition-opacity hover:opacity-95 min-w-0"
              title="بازگشت به صفحه اصلی ورود سامانه"
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  onSelectView('home');
                }
              }}
            >
              <div className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                <img
                  src={armLogo}
                  alt="نشان رسمی وزارت نفت جمهوری اسلامی ایران"
                  className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(255,255,255,0.2)]"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold tracking-tight text-white drop-shadow-[0_1px_4px_rgba(2,6,23,0.9)] group-hover:text-amber-300 transition-colors flex items-center gap-2 flex-wrap">
                  <span className="truncate">سامانه برنامه‌ریزی نیروی انسانی صنعت نفت</span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                      isUsingRealData
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                        : 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                    }`}
                  >
                    {isUsingRealData ? 'داده‌های واقعی' : 'نسخه آزمایشی'}
                  </span>
                </h1>
                <div className="text-[11px] sm:text-xs font-bold text-slate-300 mt-0.5 truncate">
                  وزارت نفت جمهوری اسلامی ایران — معاونت توسعه مدیریت و سرمایه انسانی
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Active Section Information Bar (shown when inside any section) */}
        {activeSectionMeta && (() => {
          const SectionIcon = activeSectionMeta.icon;
          return (
            <div className="border-t border-white/15 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#142233]/75 border border-[#c9a363]/30 flex items-center justify-center shrink-0 mt-0.5 backdrop-blur-xs text-[#e0bc78]">
                  <SectionIcon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#142233]/75 text-[#e5c383] border border-[#c9a363]/35 font-semibold">
                      {activeSectionMeta.badge}
                    </span>
                    <span className="text-[11px] text-slate-200 font-medium truncate">
                      {activeSectionMeta.meta}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-white leading-snug drop-shadow-[0_1px_3px_rgba(2,6,23,0.9)]">
                    {activeSectionMeta.title}
                  </h2>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Oil Industry Header Background Image */}
      <div
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
      >
        <img
          src={oilIndustryHeaderBg}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-[50%_64%] opacity-75 contrast-105"
        />
        <div className="absolute inset-0 bg-gradient-to-l from-[#142233]/92 via-[#142233]/58 to-[#142233]/28" />
      </div>
    </header>
  );
};
