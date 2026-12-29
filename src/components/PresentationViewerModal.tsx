import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  X
} from 'lucide-react';
import { toPersianDigits } from '../utils/formatters';
import armLogo from '../assets/arm.png';
import npcLogo from '../assets/npc-logo.png';
import heroBg from '../assets/images/oil_industry_header_1795403525580.jpg';
import unifiedPlanningImg from '../assets/images/unified_oil_planning_1798294468400.jpg';
import recruitmentDeskImg from '../assets/images/oil_hr_structure_desk_1798308579168.jpg';
import workflowImg from '../assets/images/approval_workflow_diagram_1794916999665.jpg';
import dashboardImg from '../assets/images/cap_workforce_dashboard_1797671285275.jpg';
import reportImg from '../assets/images/cap_analytical_report_1797671287535.jpg';
import balanceImg from '../assets/images/cap_workforce_balance_1797671285940.jpg';
import atlasArtImg from '../assets/images/oil_atlas_network_art_1798308580941.jpg';

interface PresentationViewerModalProps {
  onClose: () => void;
}

interface SlideMeta {
  title: string;
  notes: string;
}

const SLIDES: SlideMeta[] = [
  {
    title: 'عنوان ارائه',
    notes:
      'با سلام و احترام. در این ارائه کوتاه، سامانه برنامه‌ریزی نیروی انسانی صنعت نفت را از نگاه حوزه برنامه‌ریزی مرور می‌کنیم: هدف، تفکیک نقش‌ها، فرآیند تایید درخواست جذب، تحلیل‌های تراز نیرو و مسیر بهره‌برداری.'
  },
  {
    title: 'مسئله و ضرورت استقرار',
    notes:
      'پیش از این سامانه، پیگیری سمت‌های بلاتصدی و درخواست‌های جذب معمولاً در فایل‌های اکسل پراکنده و مکاتبات جداگانه انجام می‌شد. این سامانه یک مرجع واحد می‌سازد تا تاخیر، ناهماهنگی و از بین رفتن سابقه درخواست‌ها برطرف شود.'
  },
  {
    title: 'چشم‌انداز و دامنه پوشش',
    notes:
      'سامانه برای پوشش چهار شرکت اصلی (نفت، گاز، پالایش و پخش، پتروشیمی)، ستاد وزارت نفت و واحدهای مستقل وابسته طراحی شده و سه محور اصلی اطلاعات واحد، شفافیت گردش کار و تصمیم‌سازی تحلیلی را همزمان پشتیبانی می‌کند.'
  },
  {
    title: 'معماری دسترسی و نقش‌ها',
    notes:
      'نکته کلیدی در استقرار سازمانی، جداسازی کامل اطلاعات شرکت‌هاست. رؤسای برنامه‌ریزی و مدیران منابع انسانی فقط داده‌های شرکت محل خدمت خود را می‌بینند؛ معاونت نمای تصمیم‌گیری کل صنعت را دارد و مدیرکل با نقش حاکمیتی و نظارتی کلان وارد می‌شود.'
  },
  {
    title: 'میزکار و کارتابل زنده',
    notes:
      'پس از ورود، کاربر با یک میزکار خلاصه روبه‌رو می‌شود که نام و سمت او در منوی ثابت سمت راست قرار دارد. شاخص‌های نوار بالا همگی قابل کلیک هستند و مستقیماً به همان گروه از سمت‌ها در جدول اصلی متصل می‌شوند.'
  },
  {
    title: 'برنامه‌های جذب و فیلترها',
    notes:
      'در بخش برنامه‌های جذب، تمام ابعاد مورد نیاز حوزه برنامه‌ریزی برای جستجو و فیلتر ترکیبی در دسترس است. علاوه بر ثبت دستی و تفکیک برنامه درون‌شرکتی، سوابق درخواست‌ها هنگام بارگذاری اکسل جدید به‌صورت خودکار حفظ می‌شود.'
  },
  {
    title: 'چرخه تایید و BPMN 2.0',
    notes:
      'هر درخواست جذب در سه گام شفاف بررسی می‌شود: رئیس برنامه‌ریزی، مدیر منابع انسانی شرکت و معاون طرح و برنامه‌ریزی. در صورت عدم تائید یا بازگشت، ثبت دلیل الزامی است و تاریخچه کامل تصمیم‌ها برای پیگیری بعدی می‌ماند.'
  },
  {
    title: 'داشبورد و گزارش تحلیلی',
    notes:
      'در کنار لیست عملیاتی، دو ابزار تحلیلی مکمل داریم: داشبورد کلان برای پایش سریع نرخ تصدی و بازنشستگی و گزارش تحلیلی چندمتغیره برای ساخت ماتریس‌های متقاطع پایه سازمانی و شخصی و بررسی نیروهای بلاتصدی و غیررسمی.'
  },
  {
    title: 'تراز سه‌بعدی نیروی انسانی',
    notes:
      'ویژه معاونت و مدیرکل، صفحه تراز نیروی انسانی تعادل شاغلین در برابر ساختار مصوب را در سه محور کمی، کیفی (موارد Up Grade، Down Grade و کسری تحصیلی) و ساختاری (هرم رده‌ها، مشاغل کلیدی و سمت‌های بلوکه) تحلیل می‌کند.'
  },
  {
    title: 'اطلس تاسیسات و کارراهه شغلی',
    notes:
      'اطلس تاسیسات برای تمام نقش‌ها فعال است و ۳۱ استان و جزایر راهبردی را به آمار زنده سمت‌ها متصل می‌کند. بخش کارراهه شغلی نیز ویژه معاونت است و پلکان ارتقای عمودی و چرخش افقی را بر پایه خانواده‌های شغلی نمایش می‌دهد.'
  },
  {
    title: 'اکسل، گزارش رسمی و دستیار',
    notes:
      'چون داده واقعی شرکت‌ها معمولاً به‌صورت اکسل نگهداری می‌شود، فرآیند بارگذاری به‌گونه‌ای طراحی شده که رؤسای برنامه‌ریزی و مدیران منابع انسانی فقط داده‌های شرکت خود را به‌روزرسانی کنند، بدون امکان پاکسازی کل پایگاه. گزارش رسمی و دستیار هوشمند نیز ویژه معاونت و مدیرکل است.'
  },
  {
    title: 'دستاوردها و نقشه راه استقرار',
    notes:
      'پیشنهاد می‌کنیم استقرار را در سه گام کوتاه پیش ببریم: بارگذاری و صحه‌گذاری اکسل واقعی، پایلوت عملیاتی در شرکت‌ها و در نهایت فعال‌سازی احراز هویت رسمی سازمانی. آماده شنیدن دیدگاه‌ها و پیشنهادهای همکاران هستیم.'
  }
];

interface SlideHeaderProps {
  kicker: string;
  title: string;
  subtitle: string;
}

const LightSlideHeader: React.FC<SlideHeaderProps> = ({ kicker, title, subtitle }) => (
  <div className="shrink-0 border-b border-[#d8d4cb] pb-2.5 sm:pb-3.5 mb-3.5 sm:mb-4">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[10.5px] sm:text-xs font-bold text-[#9c6a1a]">{kicker}</div>
        <h2 className="text-base sm:text-2xl font-bold text-[#142233] leading-snug mt-0.5">
          {title}
        </h2>
        <p className="text-[11px] sm:text-xs text-[#5f6d7c] mt-0.5">{subtitle}</p>
      </div>
      <div className="hidden sm:flex items-center gap-2 shrink-0 pt-0.5">
        <span className="text-[10px] text-[#5f6d7c]">وزارت نفت | معاونت توسعه مدیریت و سرمایه انسانی</span>
        <img src={armLogo} alt="آرم وزارت نفت" className="w-8 h-8 object-contain" />
      </div>
    </div>
  </div>
);

const SlideFooter: React.FC<{ num: number; total: number }> = ({ num, total }) => (
  <div className="shrink-0 mt-3 pt-2 border-t border-[#d8d4cb] flex items-center justify-between text-[10px] text-[#5f6d7c]">
    <span>سامانه برنامه‌ریزی نیروی انسانی صنعت نفت — ارائه مدیریتی ویژه حوزه برنامه‌ریزی</span>
    <span className="px-2 py-0.5 rounded bg-[#142233] text-[#e0bc78] font-bold tabular-nums">
      {toPersianDigits(num)} / {toPersianDigits(total)}
    </span>
  </div>
);

export const PresentationViewerModal: React.FC<PresentationViewerModalProps> = ({ onClose }) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const totalSlides = SLIDES.length;

  const goNext = useCallback(() => {
    setSlideIndex(prev => (prev < totalSlides - 1 ? prev + 1 : prev));
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    setSlideIndex(prev => (prev > 0 ? prev - 1 : prev));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowRight' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === 'n') {
        setShowNotes(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose]);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside restricted iframes
    }
  };

  const handleDownloadPptx = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const response = await fetch('/api/download/presentation');
      if (!response.ok) {
        throw new Error('دریافت فایل پاورپوینت انجام نشد.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'oil-hr-planning-presentation.pptx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'خطا در دانلود فایل پاورپوینت.'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const renderSlide = () => {
    switch (slideIndex) {
      /* 1. Cover */
      case 0:
        return (
          <div className="relative w-full h-full bg-[#142233] text-white overflow-hidden flex flex-col justify-between p-6 sm:p-12">
            <img src={heroBg} alt="" className="absolute inset-0 w-full h-full object-cover opacity-35" />
            <div className="absolute inset-0 bg-gradient-to-l from-[#142233]/96 via-[#142233]/82 to-[#142233]/48" />
            <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-[#b5812e] via-[#e0bc78] to-[#1e3550]" />

            <div className="relative z-10 flex items-center gap-3.5">
              <img src={armLogo} alt="آرم رسمی وزارت نفت" className="w-12 h-12 sm:w-16 sm:h-16 object-contain" />
              <div>
                <div className="text-sm sm:text-lg font-bold text-[#e0bc78]">وزارت نفت جمهوری اسلامی ایران</div>
                <div className="text-xs sm:text-sm text-slate-200 mt-0.5">معاونت توسعه مدیریت و سرمایه انسانی</div>
              </div>
            </div>

            <div className="relative z-10 border-r-4 border-[#e0bc78] pr-5 sm:pr-7 my-auto max-w-4xl">
              <div className="inline-block px-3 py-1 rounded-md bg-[#c9a363]/20 border border-[#c9a363]/45 text-[#e5c383] text-[11px] sm:text-xs font-bold mb-4">
                ارائه تخصصی ویژه حوزه برنامه‌ریزی نیروی انسانی صنعت نفت
              </div>
              <h1 className="text-2xl sm:text-5xl font-bold leading-tight text-white">
                سامانه برنامه‌ریزی نیروی انسانی صنعت نفت
              </h1>
              <p className="text-sm sm:text-lg text-slate-200 mt-4 leading-relaxed max-w-2xl">
                مرجع یکپارچه پایش سمت‌های سازمانی، گردش کار تایید جذب، تحلیل تراز نیروی انسانی و اطلس تاسیسات
              </p>
            </div>

            <div className="relative z-10 border-t border-[#c9a363]/40 pt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
              <span className="text-[#e0bc78] font-medium">
                ۴ شرکت اصلی · ستاد · واحدهای مستقل · ۱۲ اسلاید مدیریتی همراه با یادداشت ارائه‌دهنده
              </span>
              <span className="text-slate-300">۱۴۰۵</span>
            </div>
          </div>
        );

      /* 2. Problem & Strategic Imperative */
      case 1:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="چرا این سامانه؟"
              title="از پیگیری‌های پراکنده تا برنامه‌ریزی یکپارچه و قابل اتکا"
              subtitle="مقایسه وضعیت رایج پیش از سامانه با رویکرد متمرکز و هوشمند فعلی"
            />
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0">
              <div className="bg-white rounded-xl border border-[#d8d4cb] border-t-4 border-t-rose-700 p-5 flex flex-col">
                <div className="text-sm sm:text-base font-bold text-rose-800 pb-2.5 border-b border-[#e6e2da]">
                  چالش‌های روش‌های سنتی و جزیره‌ای
                </div>
                <ul className="space-y-3 mt-4 text-xs sm:text-[13px] text-[#364759] leading-relaxed flex-1">
                  {[
                    ['فایل‌های اکسل پراکنده:', 'تفاوت ساختار ستون‌ها و نبود نسخه واحد بین شرکت‌ها و ستاد.'],
                    ['ابهام در وضعیت درخواست‌ها:', 'مشکل در ردیابی اینکه درخواست در کدام مرحله تایید یا به چه دلیل رد شده است.'],
                    ['ریسک از بین رفتن سوابق:', 'جایگزینی اکسل جدید بدون تطبیق با درخواست‌های جذب قبلاً ثبت‌شده.'],
                    ['کندی در تحلیل کلان:', 'زمان‌بر بودن تهیه آمار ترکیبی بازنشستگی، تحصیلات، پایه و تراز نیروی انسانی.']
                  ].map(([lead, desc]) => (
                    <li key={lead} className="flex items-start gap-2">
                      <span className="text-rose-700 font-bold">✕</span>
                      <span>
                        <strong className="text-[#142233]">{lead}</strong> {desc}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-white rounded-xl border border-[#b7d9ce] border-t-4 border-t-[#1c5e4b] p-5 flex flex-col">
                <div className="text-sm sm:text-base font-bold text-[#1c5e4b] pb-2.5 border-b border-[#e6e2da]">
                  دستاورد با سامانه یکپارچه فعلی
                </div>
                <ul className="space-y-3 mt-4 text-xs sm:text-[13px] text-[#364759] leading-relaxed flex-1">
                  {[
                    ['الگوی استاندارد و واحد:', 'پایش تمام سمت‌های سازمانی، بلاتصدی، شاغل و بازنشستگی در یک بستر رسمی.'],
                    ['کارتابل شفاف سه‌مرحله‌ای:', 'ثبت خودکار مسیر ارجاع، یادداشت‌ها، دلیل عدم تائید و تاریخچه تصمیم‌ها.'],
                    ['حفظ هوشمند بایگانی:', 'نگهداری سوابق درخواست‌ها هنگام بارگذاری اکسل جدید و اعلام موارد نیازمند بازبینی.'],
                    ['تحلیل و تصمیم‌سازی لحظه‌ای:', 'تولید داشبورد، جدول متقاطع، تراز سه‌بعدی نیرو و پاسخ هوشمند آماری در چند ثانیه.']
                  ].map(([lead, desc]) => (
                    <li key={lead} className="flex items-start gap-2">
                      <span className="text-[#1c5e4b] font-bold">✓</span>
                      <span>
                        <strong className="text-[#142233]">{lead}</strong> {desc}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
              {[
                { k: '۶ حوزه سازمانی', v: 'پوشش ستاد، چهار شرکت اصلی و واحدهای مستقل' },
                { k: '۳۱ استان کشور', v: 'اتصال اطلس تاسیسات و جزایر راهبردی به آمار سمت‌ها' },
                { k: '۳ سطح تایید رسمی', v: 'تفکیک دقیق نقش اجرایی، مدیریتی و نظارتی کلان' }
              ].map(s => (
                <div key={s.k} className="bg-[#142233] text-white rounded-xl px-4 py-3 flex flex-col justify-center">
                  <div className="text-sm sm:text-base font-bold text-[#e0bc78]">{s.k}</div>
                  <div className="text-[11px] text-slate-200 mt-0.5">{s.v}</div>
                </div>
              ))}
            </div>
            <SlideFooter num={2} total={totalSlides} />
          </div>
        );

      /* 3. Vision & Organizational Scope */
      case 2:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="چشم‌انداز و دامنه پوشش"
              title="یکپارچه‌سازی برنامه‌ریزی و تامین نیروی انسانی صنعت نفت"
              subtitle="سه ستون اصلی سامانه برای ایجاد مرجع واحد و قابل اتکا در سطح صنعت"
            />
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
              <div className="lg:col-span-7 flex flex-col gap-3">
                {[
                  {
                    t: '۱. مرجع واحد اطلاعات سمت‌ها',
                    d: 'ثبت و پایش وضعیت تصدی، بلاتصدی، در آستانه بازنشستگی، تحصیلات، رده و ساختار سازمانی در یک بستر یکپارچه.',
                    c: 'border-r-[#142233]'
                  },
                  {
                    t: '۲. شفافیت کامل در چرخه جذب',
                    d: 'جایگزینی پیگیری‌های پراکنده با کارتابل ساختاریافته، تاریخچه کامل اقدامات، اولویت‌بندی و تفکیک برنامه‌های درون‌شرکتی.',
                    c: 'border-r-[#9c6a1a]'
                  },
                  {
                    t: '۳. تصمیم‌سازی مبتنی بر داده',
                    d: 'ارائه داشبوردهای مدیریتی، گزارش‌ساز چندمتغیره، تراز سه‌بعدی نیرو و اطلس جغرافیایی تاسیسات در سراسر کشور.',
                    c: 'border-r-[#1c4b62]'
                  }
                ].map(item => (
                  <div
                    key={item.t}
                    className={`bg-white rounded-xl border border-[#d8d4cb] border-r-4 ${item.c} p-4 flex-1 flex flex-col justify-center`}
                  >
                    <div className="text-sm sm:text-base font-bold text-[#142233]">{item.t}</div>
                    <p className="text-xs sm:text-[13px] text-[#435365] mt-1 leading-relaxed">{item.d}</p>
                  </div>
                ))}
              </div>
              <div className="lg:col-span-5 bg-white rounded-xl border border-[#d8d4cb] p-2 overflow-hidden hidden sm:block">
                <img src={unifiedPlanningImg} alt="اتاق برنامه‌ریزی مدیریتی صنعت نفت" className="w-full h-full object-cover rounded-lg" />
              </div>
            </div>
            <div className="mt-3.5 bg-[#142233] rounded-xl p-3 sm:p-3.5 text-white">
              <div className="text-[11px] font-bold text-[#e0bc78] mb-2">دامنه پوشش سازمانی سامانه</div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[10.5px] sm:text-xs font-semibold text-center">
                {[
                  { name: 'شرکت ملی نفت', logo: null },
                  { name: 'شرکت ملی گاز', logo: null },
                  { name: 'پالایش و پخش', logo: null },
                  { name: 'صنایع پتروشیمی', logo: npcLogo },
                  { name: 'ستاد وزارت نفت', logo: armLogo },
                  { name: 'واحدهای مستقل', logo: null }
                ].map(c => (
                  <div
                    key={c.name}
                    className="bg-[#243b55] border border-[#c9a363]/40 rounded-lg py-1.5 px-2 flex items-center justify-center gap-1.5"
                  >
                    {c.logo && <img src={c.logo} alt="" className="w-4 h-4 object-contain shrink-0" />}
                    <span className="truncate">{c.name}</span>
                  </div>
                ))}
              </div>
            </div>
            <SlideFooter num={3} total={totalSlides} />
          </div>
        );

      /* 4. RBAC Permissions Matrix */
      case 3:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="مدیریت دسترسی و حاکمیت داده"
              title="ماتریس نقش‌ها، سطوح دسترسی و جداسازی اطلاعات شرکت‌ها"
              subtitle="هر کاربر دقیقاً متناسب با جایگاه سازمانی و شرکت محل خدمت خود به امکانات دسترسی دارد"
            />
            <div className="flex-1 overflow-auto">
              <table className="w-full bg-white rounded-xl overflow-hidden border border-[#d8d4cb] text-xs sm:text-[12.5px] border-collapse">
                <thead>
                  <tr className="bg-[#142233] text-white">
                    <th className="py-2.5 px-3 text-right">نقش سازمانی</th>
                    <th className="py-2.5 px-2 text-center">محدوده داده</th>
                    <th className="py-2.5 px-2 text-center">چرخه تایید درخواست</th>
                    <th className="py-2.5 px-2 text-center">بارگذاری اکسل</th>
                    <th className="py-2.5 px-2 text-center">اطلس تاسیسات</th>
                    <th className="py-2.5 px-2 text-center">تراز و مسیر شغلی</th>
                    <th className="py-2.5 px-2 text-center">گزارش رسمی و دستیار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6e2da]">
                  <tr>
                    <td className="py-3 px-3 font-bold">رئیس برنامه‌ریزی شرکت</td>
                    <td className="py-3 px-2 text-center text-[#1c4b62] font-semibold">فقط شرکت خود</td>
                    <td className="py-3 px-2 text-center">ثبت و بررسی سطح ۱</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">فقط شرکت خود</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b]">فعال</td>
                    <td className="py-3 px-2 text-center text-slate-400">—</td>
                    <td className="py-3 px-2 text-center text-slate-400">—</td>
                  </tr>
                  <tr className="bg-[#faf8f4]">
                    <td className="py-3 px-3 font-bold">مدیر منابع انسانی شرکت</td>
                    <td className="py-3 px-2 text-center text-[#1c4b62] font-semibold">فقط شرکت خود</td>
                    <td className="py-3 px-2 text-center">تایید سطح ۲ + درون‌شرکتی</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">فقط شرکت خود</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b]">فعال</td>
                    <td className="py-3 px-2 text-center text-slate-400">—</td>
                    <td className="py-3 px-2 text-center text-slate-400">—</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-3 font-bold">معاون طرح و برنامه‌ریزی</td>
                    <td className="py-3 px-2 text-center text-[#142233] font-bold">کل صنعت</td>
                    <td className="py-3 px-2 text-center text-[#9c6a1a] font-bold">تصمیم نهایی سطح ۳</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل + مدیریت</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b]">فعال</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل</td>
                  </tr>
                  <tr className="bg-[#faf8f4]">
                    <td className="py-3 px-3 font-bold">مدیرکل آموزش و تحول اداری</td>
                    <td className="py-3 px-2 text-center text-[#142233] font-bold">کل صنعت</td>
                    <td className="py-3 px-2 text-center">نقش نظارتی و کلان</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل + مدیریت</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b]">فعال</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل</td>
                    <td className="py-3 px-2 text-center text-[#1c5e4b] font-semibold">کامل</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3.5">
              <div className="bg-[#faf4e8] border border-[#c9a363] border-r-4 border-r-[#c9a363] rounded-xl p-3">
                <div className="text-xs sm:text-sm font-bold">جداسازی خودکار داده‌ها بین شرکت‌ها</div>
                <p className="text-[11px] sm:text-xs text-[#435365] mt-1">
                  مدیران هر شرکت حتی در بارگذاری اکسل و گزارش‌های تحلیلی صرفاً داده‌های شرکت خود را مشاهده و به‌روزرسانی می‌کنند و به گزینه‌های پاکسازی کل پایگاه دسترسی ندارند.
                </p>
              </div>
              <div className="bg-[#eaf5f1] border border-[#b7d9ce] border-r-4 border-r-[#1c5e4b] rounded-xl p-3">
                <div className="text-xs sm:text-sm font-bold">تفکیک نقش حاکمیتی از عملیات اجرایی</div>
                <p className="text-[11px] sm:text-xs text-[#435365] mt-1">
                  میزکار مدیرکل بدون صف رد و تایید موردی تنظیم شده و مستقیماً روی مقایسه شاخص‌های کلان شرکت‌های اصلی و ستاد تمرکز دارد.
                </p>
              </div>
            </div>
            <SlideFooter num={4} total={totalSlides} />
          </div>
        );

      /* 5. Executive Home Workspace */
      case 4:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="تجربه کاربری یکپارچه"
              title="میزکار مدیریتی و کارتابل زنده پس از ورود"
              subtitle="نمایش خلاصه وضعیت، شاخص‌های قابل کلیک و صف اقدامات فوری متناسب با نقش کاربر"
            />
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center min-h-0">
              <div className="lg:col-span-5 space-y-2.5 text-xs sm:text-[13px] text-[#364759]">
                {[
                  ['۱', 'منوی ثابت دسته‌بندی‌شده:', 'هویت کاربر، نشان رسمی شرکت، خروج/تغییر نقش و دسترسی به تمام بخش‌ها.'],
                  ['۲', 'نوار شاخص‌های زنده:', 'سمت مصوب، بلاتصدی، درخواست فعال و بازنشستگی با کلیک مستقیم به جدول فیلترشده.'],
                  ['۳', 'جدول مقایسه شرکت‌ها:', 'نرخ تصدی، بلاتصدی و درخواست‌های هر شرکت در یک نگاه برای معاونت و مدیرکل.'],
                  ['۴', 'صف اقدامات فوری:', 'اولویت‌بندی درخواست‌های حذف و فوری همراه با دکمه بررسی مستقیم.'],
                  ['۵', 'نوار همگام‌سازی و هشدار:', 'آخرین بارگذاری اکسل، موارد نیازمند بازبینی بایگانی و عدم تائید.']
                ].map(([num, lead, desc]) => (
                  <div key={num} className="flex items-start gap-2.5 bg-white border border-[#e6e2da] rounded-xl p-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#142233] text-[#e0bc78] text-[10.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {num}
                    </span>
                    <span className="leading-snug">
                      <strong className="text-[#142233]">{lead}</strong> {desc}
                    </span>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7 bg-[#eae6dd] border border-[#d8d4cb] rounded-2xl overflow-hidden shadow-xs">
                <div className="bg-[#142233] text-[#e0bc78] text-[11px] font-bold px-4 py-2 flex items-center justify-between">
                  <span>نمای شماتیک میزکار اصلی</span>
                  <span className="text-[10px] text-slate-300 font-normal">پالت هماهنگ در تمامی صفحات</span>
                </div>
                <div className="p-3 grid grid-cols-12 gap-2.5">
                  <div className="col-span-3 bg-white border border-[#d8d4cb] rounded-lg p-2 space-y-1.5 relative">
                    <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#9c6a1a] text-white text-[9px] font-bold flex items-center justify-center">۱</span>
                    <div className="bg-[#f7f5f0] border border-[#e6e2da] rounded p-1.5 text-[9px] font-bold text-center">
                      هویت کاربر و خروج
                    </div>
                    {['صفحه اصلی', 'برنامه‌های جذب', 'داشبورد', 'گزارش تحلیلی', 'نقشه تاسیسات', 'بارگذاری اکسل'].map(
                      (lbl, i) => (
                        <div
                          key={lbl}
                          className={`rounded py-1 px-1.5 text-[8.5px] text-center font-medium ${
                            i === 0 ? 'bg-[#1b2e44] text-white font-bold' : 'bg-[#f9f7f3] text-[#435365]'
                          }`}
                        >
                          {lbl}
                        </div>
                      )
                    )}
                  </div>
                  <div className="col-span-9 flex flex-col gap-2.5">
                    <div className="grid grid-cols-4 gap-2 relative">
                      <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#9c6a1a] text-white text-[9px] font-bold flex items-center justify-center z-10">۲</span>
                      {['سمت مصوب', 'بلاتصدی', 'درخواست فعال', 'بازنشستگی'].map((k, idx) => (
                        <div
                          key={k}
                          className={`bg-white border border-[#d8d4cb] border-t-2 rounded-lg p-2 text-center ${
                            idx === 0 ? 'border-t-[#9c6a1a]' : idx === 2 ? 'border-t-[#1c4b62]' : 'border-t-[#142233]'
                          }`}
                        >
                          <div className="text-[8.5px] text-[#5f6d7c]">{k}</div>
                          <div className="text-[10px] font-bold text-[#142233] mt-0.5">عدد زنده</div>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 flex-1">
                      <div className="bg-white border border-[#d8d4cb] rounded-lg p-2 space-y-1.5 relative">
                        <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#9c6a1a] text-white text-[9px] font-bold flex items-center justify-center">۳</span>
                        <div className="text-[9.5px] font-bold mb-1">جدول خلاصه شرکت‌ها</div>
                        {['نفت', 'گاز', 'پالایش و پخش', 'پتروشیمی', 'ستاد'].map((c, idx) => (
                          <div key={c} className="flex items-center justify-between gap-2 bg-[#f7f5f0] rounded px-2 py-1">
                            <span className="text-[8.5px]">{c}</span>
                            <span className="h-1.5 rounded-full bg-[#1b2e44]" style={{ width: `${70 - idx * 8}%` }} />
                          </div>
                        ))}
                      </div>
                      <div className="bg-white border border-[#d8d4cb] rounded-lg p-2 space-y-1.5 relative">
                        <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#9c6a1a] text-white text-[9px] font-bold flex items-center justify-center">۴</span>
                        <div className="text-[9.5px] font-bold mb-1">صف منتظر اقدام</div>
                        {[0, 1, 2, 3].map(i => (
                          <div key={i} className="flex items-center justify-between bg-[#faf8f4] border border-[#e6e2da] rounded px-2 py-1">
                            <span className={`text-[8.5px] ${i === 0 ? 'text-rose-700 font-bold' : ''}`}>
                              {i === 0 ? 'فوری' : 'در انتظار'}
                            </span>
                            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-[#faf4e8] border border-[#c9a363] text-[#9c6a1a]">
                              بررسی
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="bg-white border border-[#d8d4cb] rounded-lg py-1.5 px-2 text-center text-[8.5px] text-[#5f6d7c] relative">
                      <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#9c6a1a] text-white text-[9px] font-bold flex items-center justify-center">۵</span>
                      آخرین به‌روزرسانی اکسل · هشدارهای بایگانی و عدم تائید · یادداشت محرمانگی
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <SlideFooter num={5} total={totalSlides} />
          </div>
        );

      /* 6. Recruitment Programs & Filters */
      case 5:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="عملیات اصلی سامانه"
              title="مدیریت برنامه‌های جذب، سمت‌ها و فیلترهای چندلایه"
              subtitle="کنترل دقیق چرخه عمر سمت‌ها همراه با حفظ خودکار سوابق درخواست‌ها"
            />
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    t: 'فیلترهای ساختاری و شرکتی',
                    d: 'تفکیک شرکت، مدیریت، واحد، شماره سمت، نوع پست سازمانی و سمت‌های بلوکه.',
                    b: 'border-t-[#142233]'
                  },
                  {
                    t: 'فیلترهای جغرافیایی و عملیاتی',
                    d: 'استان محل خدمت، منطقه عملیاتی، نوع نوبت‌کاری و اقماری (۱-۱ و ۱-۲).',
                    b: 'border-t-[#1c4b62]'
                  },
                  {
                    t: 'فیلترهای شغلی و تحصیلی',
                    d: 'خانواده و زیرخانواده شغلی، پایه سازمانی، مقطع تحصیلی، رشته و مدرک جایگزین.',
                    b: 'border-t-[#9c6a1a]'
                  },
                  {
                    t: 'عملیات و اولویت‌بندی جذب',
                    d: 'ثبت دستی درخواست، ویرایش سمت، تفکیک برنامه درون‌شرکتی، برچسب فوری و درخواست حذف.',
                    b: 'border-t-[#1c5e4b]'
                  }
                ].map(card => (
                  <div
                    key={card.t}
                    className={`bg-white rounded-xl border border-[#d8d4cb] border-t-4 ${card.b} p-4 flex flex-col justify-center`}
                  >
                    <h3 className="text-sm sm:text-base font-bold text-[#142233]">{card.t}</h3>
                    <p className="text-xs sm:text-[12.5px] text-[#435365] mt-2 leading-relaxed">{card.d}</p>
                  </div>
                ))}
              </div>
              <div className="lg:col-span-5 flex flex-col gap-3 min-h-0">
                <div className="bg-white rounded-xl border border-[#d8d4cb] p-2 flex-1 min-h-[170px] overflow-hidden hidden sm:block">
                  <img src={recruitmentDeskImg} alt="برنامه‌ریزی ساختار سازمانی صنعت نفت" className="w-full h-full object-cover rounded-lg" />
                </div>
                <div className="bg-[#142233] text-white rounded-xl p-3.5">
                  <div className="text-xs sm:text-sm font-bold text-[#e0bc78]">حفظ خودکار بایگانی و سوابق</div>
                  <p className="text-[11px] sm:text-xs text-slate-200 mt-1 leading-relaxed">
                    هنگام بارگذاری اکسل جدید، درخواست‌های ثبت‌شده حفظ شده و موارد مغایر (پرشده پس از درخواست یا حذف‌شده در فایل جدید) جهت بازبینی مشخص می‌شوند.
                  </p>
                </div>
              </div>
            </div>
            <SlideFooter num={6} total={totalSlides} />
          </div>
        );

      /* 7. Three-Stage Workflow & BPMN */
      case 6:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="فرآیند تایید و گردش کار"
              title="چرخه سه‌مرحله‌ای تایید و استاندارد BPMN 2.0"
              subtitle="شفافیت کامل مسیر ارجاع، دلیل رد یا بازگشت و ثبت تاریخچه تصمیم‌ها در تمام سطوح"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3.5">
              {[
                {
                  step: 'گام ۱',
                  role: 'رئیس برنامه‌ریزی شرکت',
                  desc: 'بررسی اولیه نیاز، کنترل اطلاعات سمت و ارسال درخواست به مدیر منابع انسانی',
                  bg: 'bg-[#1c4b62]',
                  border: 'border-t-[#1c4b62]'
                },
                {
                  step: 'گام ۲',
                  role: 'مدیر منابع انسانی شرکت',
                  desc: 'تایید مدیریتی در سطح شرکت، تفکیک برنامه درون‌شرکتی و ارجاع به ستاد',
                  bg: 'bg-[#1b2e44]',
                  border: 'border-t-[#1b2e44]'
                },
                {
                  step: 'گام ۳',
                  role: 'معاون طرح و برنامه‌ریزی',
                  desc: 'تصمیم‌گیری و تصویب نهایی یا بازگشت برای اصلاح با ثبت دقیق دلیل',
                  bg: 'bg-[#9c6a1a]',
                  border: 'border-t-[#9c6a1a]'
                }
              ].map(s => (
                <div key={s.step} className={`bg-white rounded-xl border border-[#d8d4cb] border-t-4 ${s.border} p-3.5`}>
                  <span className={`inline-block px-2.5 py-0.5 rounded-md text-[10.5px] font-bold text-white ${s.bg}`}>
                    {s.step}
                  </span>
                  <div className="text-sm font-bold mt-2">{s.role}</div>
                  <p className="text-[11.5px] text-[#435365] mt-1 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
              <div className="lg:col-span-5 bg-white rounded-xl border border-[#d8d4cb] border-r-4 border-r-[#9c6a1a] p-4 flex flex-col justify-center">
                <div className="text-sm font-bold mb-2.5">کنترل‌های کلیدی فرآیند</div>
                <ul className="space-y-2 text-xs sm:text-[12.5px] text-[#364759] leading-relaxed">
                  {[
                    'الزام به ثبت علت در زمان عدم تائید یا بازگشت برای اصلاح',
                    'ثبت خودکار تاریخچه کامل اقدامات، نام کاربر و تاریخ',
                    'پشتیبانی از «درخواست حذف از نیاز جذب» و اولویت فوری',
                    'نمای گرافیکی استاندارد فرآیند (BPMN 2.0) ویژه معاونت'
                  ].map(line => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-[#9c6a1a] font-bold">▪</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="lg:col-span-7 bg-white rounded-xl border border-[#d8d4cb] p-2 overflow-hidden hidden sm:block">
                <img src={workflowImg} alt="نمودار فرآیند تایید درخواست‌ها" className="w-full h-full object-contain rounded-lg bg-[#0d1622]" />
              </div>
            </div>
            <SlideFooter num={7} total={totalSlides} />
          </div>
        );

      /* 8. Analytics Dashboard & Multivariate Report */
      case 7:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="هوشمندی آماری و گزارش‌سازی"
              title="داشبورد تحلیلی و گزارش‌ساز چندمتغیره نیروی انسانی"
              subtitle="تبدیل داده‌های خام سمت‌ها و کارکنان به شاخص‌های شفاف مدیریتی و جدول‌های متقاطع"
            />
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0">
              <div className="bg-white rounded-xl border border-[#d8d4cb] border-t-4 border-t-[#142233] p-4 flex flex-col">
                <div className="h-32 sm:h-40 rounded-lg overflow-hidden mb-3 shrink-0 hidden sm:block">
                  <img src={dashboardImg} alt="" className="w-full h-full object-cover" />
                </div>
                <h3 className="text-base font-bold mb-2">داشبورد سازمان و نیروی انسانی</h3>
                <ul className="space-y-2 text-xs sm:text-[12.5px] text-[#364759]">
                  {[
                    'پایش نرخ تصدی، سمت‌های بلاتصدی و ریسک بازنشستگی',
                    'تحلیل ترکیب مدارک تحصیلی، رده سازمانی و جنسیت',
                    'نمودارهای ستونی، میله‌ای و خطی حوزه‌های شغلی و نوع استخدام',
                    'اعمال خودکار محدوده دسترسی شرکت یا کل صنعت'
                  ].map(line => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-[#9c6a1a] font-bold">▪</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-white rounded-xl border border-[#d8d4cb] border-t-4 border-t-[#1c4b62] p-4 flex flex-col">
                <div className="h-32 sm:h-40 rounded-lg overflow-hidden mb-3 shrink-0 hidden sm:block">
                  <img src={reportImg} alt="" className="w-full h-full object-cover" />
                </div>
                <h3 className="text-base font-bold mb-2">گزارش تحلیلی چندمتغیره</h3>
                <ul className="space-y-2 text-xs sm:text-[12.5px] text-[#364759]">
                  {[
                    'ماتریس‌های متقاطع پایه سازمانی در برابر پایه شخصی',
                    'گزارش‌های ترکیبی بر اساس خانواده شغلی و مدرک تحصیلی',
                    'تب اختصاصی بررسی سمت‌های بلاتصدی، در انتظار و غیررسمی',
                    'مقایسه‌های آماده برای جلسات شورای برنامه‌ریزی'
                  ].map(line => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-[#1c4b62] font-bold">▪</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <SlideFooter num={8} total={totalSlides} />
          </div>
        );

      /* 9. 3-Axis Workforce Balance (Dedicated Slide!) */
      case 8:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="ماژول راهبردی (ویژه معاونت و مدیرکل)"
              title="تراز کمی، کیفی و ساختاری نیروی انسانی"
              subtitle="سنجش یکپارچه تعادل شاغلین در برابر ساختار مصوب و شناسایی دقیق عدم ترازها"
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-3.5 flex-1">
              {[
                {
                  num: 'محور ۱',
                  title: 'تراز کمی',
                  accent: 'border-t-[#142233]',
                  tagBg: 'bg-[#142233] text-[#e0bc78]',
                  items: [
                    'مقایسه ظرفیت مصوب با شاغلین فعال',
                    'محاسبه نرخ تصدی و شکاف بلاتصدی',
                    'پیش‌بینی شکاف خروج و بازنشستگی'
                  ]
                },
                {
                  num: 'محور ۲',
                  title: 'تراز کیفی',
                  accent: 'border-t-[#9c6a1a]',
                  tagBg: 'bg-[#9c6a1a] text-white',
                  items: [
                    'شناسایی موارد Up Grade (پایه سمت بالاتر)',
                    'شناسایی موارد Down Grade (پایه شخصی بالاتر)',
                    'شناسایی کسری تحصیلی و نیروهای بدون پایه'
                  ]
                },
                {
                  num: 'محور ۳',
                  title: 'تراز ساختاری',
                  accent: 'border-t-[#1c4b62]',
                  tagBg: 'bg-[#1c4b62] text-white',
                  items: [
                    'هرم سطوح (عملیاتی، کارشناسی، سرپرستی، ویژه)',
                    'رصد مشاغل کلیدی بلاتصدی یا در آستانه بازنشستگی',
                    'شناسایی سمت‌های بلوکه دارای شاغل'
                  ]
                }
              ].map(axis => (
                <div key={axis.num} className={`bg-white rounded-xl border border-[#d8d4cb] border-t-4 ${axis.accent} p-4 flex flex-col`}>
                  <span className={`self-start px-2.5 py-0.5 rounded-md text-[10.5px] font-bold ${axis.tagBg}`}>
                    {axis.num}
                  </span>
                  <h3 className="text-base font-bold mt-2.5 pb-2 border-b border-[#e6e2da]">{axis.title}</h3>
                  <ul className="space-y-2.5 mt-3 text-xs sm:text-[12.5px] text-[#364759] leading-relaxed">
                    {axis.items.map(it => (
                      <li key={it} className="flex items-start gap-2">
                        <span className="text-[#9c6a1a] font-bold">▪</span>
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-[#d8d4cb] p-3 flex items-center gap-4">
              <img src={balanceImg} alt="تراز نیروی انسانی" className="w-40 sm:w-52 h-24 object-cover rounded-lg shrink-0 hidden sm:block" />
              <div>
                <div className="text-sm font-bold text-[#142233]">فیلتر و ردیابی موردی عدم ترازها</div>
                <p className="text-xs sm:text-[12.5px] text-[#435365] mt-1 leading-relaxed">
                  امکان فیلتر سریع بر اساس شرکت اصلی، مدیریت/شرکت فرعی، خانواده شغلی و نوع عدم تراز برای تصمیم‌گیری دقیق درباره جابه‌جایی، ارتقا یا مجوز جذب.
                </p>
              </div>
            </div>
            <SlideFooter num={9} total={totalSlides} />
          </div>
        );

      /* 10. Oil Facilities Atlas & Career Path */
      case 9:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="نگاه جغرافیایی و توسعه سرمایه انسانی"
              title="اطلس تاسیسات صنعت نفت و کارراهه شغلی"
              subtitle="اتصال پراکندگی جغرافیایی تاسیسات به آمار سمت‌ها و ترسیم مسیر ارتقا و جانشینی"
            />
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0">
              <div className="bg-white rounded-xl border border-[#d8d4cb] border-t-4 border-t-[#1c4b62] p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-bold">نقشه و اطلس تاسیسات</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#eaf5f1] text-[#1c5e4b]">
                    همه نقش‌ها
                  </span>
                </div>
                <ul className="space-y-2.5 text-xs sm:text-[13px] text-[#364759] leading-relaxed flex-1">
                  {[
                    'پوشش ۳۱ استان کشور و جزایر راهبردی (خارک، قشم، کیش، لاوان، سیری)',
                    'تفکیک چهار شرکت اصلی: نفت، گاز، پالایش و پخش و پتروشیمی',
                    'اتصال مستقیم نقشه به آمار زنده سمت‌های هر استان و منطقه',
                    'امکان بررسی مسیرهای عملیاتی و صادراتی روی اطلس تعاملی'
                  ].map(line => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-[#1c4b62] font-bold">▪</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-white rounded-xl border border-[#d8d4cb] border-t-4 border-t-[#9c6a1a] p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-bold">مسیر شغلی و کارراهه شغلی</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#faf4e8] text-[#9c6a1a]">
                    ویژه معاونت و مدیرکل
                  </span>
                </div>
                <ul className="space-y-2.5 text-xs sm:text-[13px] text-[#364759] leading-relaxed flex-1">
                  {[
                    'پلکان ارتقای عمودی از سطوح پایه تا ریاست اداره و مدیریت عملیاتی',
                    'مسیرهای چرخش افقی و توسعه شغلی بین زیرخانواده‌های هم‌جوار',
                    'کلیک روی هر پله شغلی برای مشاهده سمت‌های واقعی متناظر در سامانه',
                    'پشتیبانی از برنامه‌ریزی جانشینی و مسیر رشد نیروهای کلیدی'
                  ].map(line => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-[#9c6a1a] font-bold">▪</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-3.5 relative h-24 sm:h-28 rounded-xl overflow-hidden border border-[#c9a363]/40 bg-[#142233]">
              <img src={atlasArtImg} alt="" className="w-full h-full object-cover opacity-75" />
              <div className="absolute inset-0 bg-gradient-to-l from-[#142233]/92 via-[#142233]/65 to-[#142233]/35 flex items-center px-5">
                <p className="text-xs sm:text-sm font-medium text-white max-w-3xl leading-relaxed">
                  ترکیب نگاه <span className="text-[#e0bc78] font-bold">جغرافیایی (اطلس)</span> و نگاه{' '}
                  <span className="text-[#e0bc78] font-bold">توسعه‌ای (کارراهه شغلی)</span> به حوزه برنامه‌ریزی کمک می‌کند
                  تامین نیرو را نه فقط عددی، بلکه متناسب با مکان عملیاتی و آینده شغلی صنعت برنامه‌ریزی کند.
                </p>
              </div>
            </div>
            <SlideFooter num={10} total={totalSlides} />
          </div>
        );

      /* 11. Data Pipeline, Excel, Export & Smart Assistant */
      case 10:
        return (
          <div className="w-full h-full bg-[#f4f1ea] text-[#142233] p-5 sm:p-8 flex flex-col">
            <div className="h-1.5 -mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-3.5 bg-gradient-to-l from-[#c9a363] via-[#142233] to-[#142233]" />
            <LightSlideHeader
              kicker="چرخه داده و پشتیبانی هوشمند"
              title="از بارگذاری اکسل تا گزارش رسمی و دستیار هوشمند آماری"
              subtitle="فرآیند ایمن ورود و همگام‌سازی داده‌های واقعی با حفظ کامل جداسازی شرکت‌ها"
            />

            {/* End-to-end Pipeline Bar */}
            <div className="bg-[#142233] rounded-xl p-3 sm:p-4 mb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-white">
              {[
                '۱. فایل اکسل استاندارد شرکت',
                '۲. تطبیق بر اساس شماره سمت',
                '۳. حفظ درخواست‌ها و گزارش همگام‌سازی',
                '۴. تحلیل، گزارش رسمی و دستیار هوشمند'
              ].map((step, i) => (
                <React.Fragment key={step}>
                  <div className="flex-1 w-full bg-[#243b55] border border-[#c9a363]/40 rounded-lg py-2 px-2.5 text-center text-[10.5px] sm:text-xs font-bold">
                    {step}
                  </div>
                  {i < 3 && (
                    <ArrowLeft className="w-4 h-4 text-[#e0bc78] shrink-0 hidden sm:block" />
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  num: '۰۱',
                  badge: 'همه نقش‌ها (محدود به شرکت)',
                  badgeCls: 'bg-[#eaf5f1] text-[#1c5e4b]',
                  top: 'border-t-[#1c5e4b]',
                  title: 'بارگذاری هوشمند اکسل',
                  points: [
                    'دریافت الگوی استاندارد مستقیم از سامانه',
                    'جایگزینی یا افزودن/به‌روزرسانی بر اساس شماره سمت',
                    'محدود به شرکت محل خدمت برای مدیران شرکتی',
                    'بازنشانی و پاکسازی کل پایگاه فقط برای معاونت و مدیرکل'
                  ]
                },
                {
                  num: '۰۲',
                  badge: 'ویژه معاونت و مدیرکل',
                  badgeCls: 'bg-[#faf4e8] text-[#9c6a1a]',
                  top: 'border-t-[#9c6a1a]',
                  title: 'گزارش رسمی و خروجی',
                  points: [
                    'تولید گزارش رسمی و ساختارمند به تفکیک هر شرکت',
                    'تفکیک وضعیت تایید در سطوح برنامه‌ریزی، منابع انسانی و معاونت',
                    'آماده ارائه در مکاتبات و جلسات تصمیم‌گیری',
                    'حفظ کنترل متمرکز بر انتشار خروجی‌های رسمی'
                  ]
                },
                {
                  num: '۰۳',
                  badge: 'ویژه معاونت و مدیرکل',
                  badgeCls: 'bg-[#ebf2f6] text-[#1c4b62]',
                  top: 'border-t-[#1c4b62]',
                  title: 'دستیار هوشمند آمار سمت‌ها',
                  points: [
                    'پرسش‌وپاسخ به زبان فارسی بر اساس آمار واقعی سامانه',
                    'تفکیک استان، شرکت، مقطع، پایه و وضعیت تصدی',
                    'اعلام صریح نبود اطلاعات (بدون تولید عدد فرضی)',
                    'رعایت کامل محدوده دسترسی کاربر در پاسخ‌گویی'
                  ]
                }
              ].map(b => (
                <div key={b.num} className={`bg-white rounded-xl border border-[#d8d4cb] border-t-4 ${b.top} p-4 flex flex-col`}>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.badgeCls}`}>
                      {b.badge}
                    </span>
                    <span className="text-xl font-bold text-[#142233]/25 tabular-nums">{b.num}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold pb-2.5 border-b border-[#e6e2da]">{b.title}</h3>
                  <ul className="space-y-2 mt-3 text-xs sm:text-[12.5px] text-[#364759] leading-relaxed">
                    {b.points.map(pt => (
                      <li key={pt} className="flex items-start gap-2">
                        <span className="text-[#9c6a1a] font-bold">▪</span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <SlideFooter num={11} total={totalSlides} />
          </div>
        );

      /* 12. Outcomes & Implementation Roadmap */
      case 11:
      default:
        return (
          <div className="w-full h-full bg-[#142233] text-white p-6 sm:p-10 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-[#b5812e] via-[#e0bc78] to-[#1e3550]" />
            <div className="flex items-start justify-between gap-4 border-b border-[#c9a363]/35 pb-4">
              <div>
                <div className="text-xs font-bold text-[#e0bc78]">جمع‌بندی و نقشه راه استقرار</div>
                <h2 className="text-xl sm:text-3xl font-bold mt-1">دستاوردهای کلیدی و گام‌های بهره‌برداری عملیاتی</h2>
              </div>
              <img src={armLogo} alt="آرم وزارت نفت" className="w-12 h-12 object-contain shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 my-3">
              {[
                { t: 'کاهش زمان گزارش‌گیری', d: 'دسترسی فوری به آمار و ماتریس‌های ترکیبی' },
                { t: 'انضباط در تاییدها', d: 'مسیر واحد سه‌سطحی با تاریخچه کامل' },
                { t: 'حفاظت از داده‌ها', d: 'جداسازی کامل شرکت‌ها و حفظ بایگانی' },
                { t: 'تصمیم‌گیری راهبردی', d: 'تراز کمی/کیفی/ساختاری، اطلس و کارراهه' }
              ].map(o => (
                <div key={o.t} className="bg-[#243b55]/80 border border-[#c9a363]/25 rounded-xl p-3">
                  <div className="text-xs font-bold text-[#e0bc78]">{o.t}</div>
                  <div className="text-[11px] text-slate-200 mt-1">{o.d}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 my-auto py-2">
              {[
                {
                  step: 'فاز ۱',
                  title: 'آماده‌سازی و صحه‌گذاری داده‌ها',
                  desc: 'بارگذاری فایل اکسل واقعی شرکت‌ها بر پایه قالب استاندارد، کنترل کیفیت ستون‌ها و تکمیل نواقص کلیدی.'
                },
                {
                  step: 'فاز ۲',
                  title: 'بهره‌برداری پایلوت در شرکت‌ها',
                  desc: 'اجرای واقعی چرخه ثبت و تایید توسط رؤسای برنامه‌ریزی و مدیران منابع انسانی و اعمال بازخورد تخصصی.'
                },
                {
                  step: 'فاز ۳',
                  title: 'امنیت سازمانی و استقرار نهایی',
                  desc: 'فعال‌سازی احراز هویت رسمی، یکپارچه‌سازی با سامانه‌های مرجع و ابلاغ بهره‌برداری در سطح کل صنعت.'
                }
              ].map(r => (
                <div key={r.step} className="bg-[#1b2e44] border border-[#c9a363]/40 rounded-xl p-4 sm:p-5">
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#c9a363] text-[#142233] text-[11px] font-bold">
                    {r.step}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold mt-2.5">{r.title}</h3>
                  <p className="text-xs sm:text-[12.5px] text-slate-200 mt-1.5 leading-relaxed">{r.desc}</p>
                </div>
              ))}
            </div>

            <div className="bg-[#243b55] border border-[#c9a363]/35 rounded-xl p-4 text-center">
              <div className="text-lg sm:text-2xl font-bold text-[#e0bc78]">سپاس از توجه و همراهی شما</div>
              <p className="text-xs sm:text-sm text-slate-200 mt-1">
                آماده دریافت دیدگاه‌ها و پیشنهادهای تخصصی حوزه برنامه‌ریزی جهت تکمیل و ارتقای سامانه
              </p>
            </div>
          </div>
        );
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[110] bg-[#0d1622]/96 flex flex-col font-['Vazirmatn_FD','Vazirmatn',system-ui,sans-serif]"
      role="dialog"
      aria-modal="true"
      aria-label="ارائه معرفی سامانه برنامه‌ریزی نیروی انسانی صنعت نفت"
    >
      {/* Top Toolbar */}
      <div className="shrink-0 bg-[#142233] border-b border-[#c9a363]/30 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <img src={armLogo} alt="آرم وزارت نفت" className="w-7 h-7 object-contain shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold truncate">
              ارائه معرفی سامانه ({toPersianDigits(slideIndex + 1)} از {toPersianDigits(totalSlides)})
            </div>
            <div className="text-[10.5px] text-[#e0bc78] truncate">
              {SLIDES[slideIndex].title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowNotes(prev => !prev)}
            title="نمایش یا پنهان‌کردن یادداشت ارائه‌دهنده (کلید N)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              showNotes
                ? 'bg-[#243b55] border-[#e0bc78] text-[#e0bc78]'
                : 'bg-[#1b2e44] hover:bg-[#243b55] border-[#c9a363]/30 text-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden md:inline">یادداشت ارائه</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPptx}
            disabled={isDownloading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c9a363] hover:bg-[#d6b376] disabled:opacity-60 text-[#142233] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">دانلود پاورپوینت (PPTX)</span>
            <span className="sm:hidden">PPTX</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'خروج از تمام‌صفحه' : 'نمایش تمام‌صفحه'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1b2e44] hover:bg-[#243b55] border border-[#c9a363]/30 text-slate-100 transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="بستن ارائه"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1b2e44] hover:bg-rose-900/70 border border-white/15 text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="shrink-0 bg-rose-950/90 border-b border-rose-700 text-rose-100 text-xs px-4 py-2 text-center">
          {downloadError}
        </div>
      )}

      {/* Slide Stage */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 sm:p-4 overflow-auto gap-3">
        <div className="w-full max-w-[1220px] aspect-[16/9] min-h-[380px] rounded-2xl overflow-hidden shadow-2xl border border-[#c9a363]/30">
          {renderSlide()}
        </div>

        {showNotes && (
          <div className="w-full max-w-[1220px] bg-[#142233] border border-[#c9a363]/35 rounded-xl px-4 py-3 text-slate-100 shrink-0">
            <div className="text-[11px] font-bold text-[#e0bc78] mb-1">
              یادداشت ارائه‌دهنده — اسلاید {toPersianDigits(slideIndex + 1)}
            </div>
            <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
              {SLIDES[slideIndex].notes}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="shrink-0 bg-[#142233] border-t border-[#c9a363]/25 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goPrev}
          disabled={slideIndex === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1b2e44] hover:bg-[#243b55] disabled:opacity-40 disabled:cursor-not-allowed border border-[#c9a363]/30 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
          <span>اسلاید قبلی</span>
        </button>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-[55vw] py-1">
          {SLIDES.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setSlideIndex(idx)}
              title={`${toPersianDigits(idx + 1)}. ${s.title}`}
              aria-label={`رفتن به اسلاید ${toPersianDigits(idx + 1)}`}
              className={`h-2.5 rounded-full transition-all cursor-pointer shrink-0 ${
                idx === slideIndex ? 'w-7 bg-[#e0bc78]' : 'w-2.5 bg-slate-500/70 hover:bg-slate-300'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={goNext}
          disabled={slideIndex === totalSlides - 1}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#c9a363] hover:bg-[#d6b376] disabled:opacity-40 disabled:cursor-not-allowed text-[#142233] text-xs font-bold transition-colors cursor-pointer"
        >
          <span>اسلاید بعدی</span>
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
