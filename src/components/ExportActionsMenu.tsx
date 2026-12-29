import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Download,
  FileDown,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Printer,
  Check
} from 'lucide-react';
import {
  ExtractedTableData,
  exportExcelFromElement,
  exportImageFromElement,
  exportPdfFromElement,
  findPrimaryTable,
  printOrPdfFromElement
} from '../utils/exportContent';

export interface ExportActionsMenuProps {
  title: string;
  subtitle?: string;
  targetRef?: React.RefObject<HTMLElement | null>;
  getTargetElement?: () => HTMLElement | null;
  hasExcel?: boolean;
  onExportExcel?: () => void | Promise<void>;
  onExportImage?: () => void | Promise<void>;
  onPrint?: () => void;
  onSavePdf?: () => void;
  excelData?: ExtractedTableData;
  imageData?: ExtractedTableData;
  preferChart?: boolean;
  chartLegend?: { label: string; value?: string; color?: string }[];
  label?: string;
  variant?: 'light' | 'dark' | 'subtle';
  size?: 'xs' | 'sm';
  align?: 'left' | 'right';
  className?: string;
}

export const ExportActionsMenu: React.FC<ExportActionsMenuProps> = ({
  title,
  subtitle,
  targetRef,
  getTargetElement,
  hasExcel,
  onExportExcel,
  onExportImage,
  onPrint,
  onSavePdf,
  excelData,
  imageData,
  preferChart,
  chartLegend,
  label = 'خروجی',
  variant = 'light',
  size = 'xs',
  align = 'left',
  className = ''
}) => {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const resolveTarget = (): HTMLElement | null => {
    if (getTargetElement) return getTargetElement();
    if (targetRef?.current) return targetRef.current;
    return null;
  };

  const canShowExcel = (() => {
    if (hasExcel !== undefined) return hasExcel;
    if (onExportExcel || excelData) return true;
    const el = resolveTarget();
    return el ? Boolean(findPrimaryTable(el)) : false;
  })();

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      setMenuPos(null);
      return;
    }
    const updatePosition = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      const menuWidth = 188;
      const estimatedHeight = canShowExcel ? 168 : 124;
      const margin = 8;
      const openUp =
        rect.bottom + estimatedHeight + margin > window.innerHeight &&
        rect.top - estimatedHeight - margin > 0;
      const rawLeft = align === 'left' ? rect.left : rect.right - menuWidth;
      const clampedLeft = Math.max(margin, Math.min(rawLeft, window.innerWidth - menuWidth - margin));
      const top = openUp ? rect.top - 6 : rect.bottom + 6;
      setMenuPos({ top, left: clampedLeft, openUp });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align, canShowExcel]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2200);
  };

  const handleImage = async () => {
    setBusyAction('image');
    try {
      if (onExportImage) {
        await onExportImage();
        showTempFeedback('عکس ذخیره شد');
      } else {
        const el = resolveTarget();
        if (!el) {
          showTempFeedback('محتوایی برای ذخیره یافت نشد');
          return;
        }
        const ok = await exportImageFromElement(
          el,
          title,
          subtitle,
          preferChart ? undefined : imageData || excelData,
          { preferChart, chartLegend }
        );
        showTempFeedback(ok ? 'عکس ذخیره شد' : 'خطا در تهیه عکس');
      }
    } catch {
      showTempFeedback('خطا در تهیه عکس');
    } finally {
      setBusyAction(null);
      setOpen(false);
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else {
      const el = resolveTarget();
      if (el) printOrPdfFromElement(el, title, subtitle, 'print');
    }
    setOpen(false);
  };

  const handlePdf = async () => {
    setBusyAction('pdf');
    try {
      if (onSavePdf) {
        await onSavePdf();
        showTempFeedback('PDF ذخیره شد');
      } else {
        const el = resolveTarget();
        if (!el && !imageData && !excelData) {
          showTempFeedback('محتوایی برای ذخیره یافت نشد');
          return;
        }
        const ok = await exportPdfFromElement(
          el || document.body,
          title,
          subtitle,
          preferChart ? undefined : imageData || excelData,
          { preferChart, chartLegend }
        );
        showTempFeedback(ok ? 'PDF دانلود شد' : 'خطا در تهیه PDF');
      }
    } catch {
      showTempFeedback('خطا در تهیه PDF');
    } finally {
      setBusyAction(null);
      setOpen(false);
    }
  };

  const handleExcel = async () => {
    setBusyAction('excel');
    try {
      if (onExportExcel) {
        await onExportExcel();
        showTempFeedback('اکسل ذخیره شد');
      } else {
        const el = resolveTarget();
        if (!el && !excelData) {
          showTempFeedback('جدولی برای خروجی اکسل یافت نشد');
          return;
        }
        const ok = exportExcelFromElement(el || document.body, title, excelData);
        showTempFeedback(ok ? 'اکسل ذخیره شد' : 'جدولی برای خروجی اکسل یافت نشد');
      }
    } catch {
      showTempFeedback('خطا در تهیه اکسل');
    } finally {
      setBusyAction(null);
      setOpen(false);
    }
  };

  const buttonClasses =
    variant === 'dark'
      ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600'
      : variant === 'subtle'
      ? 'bg-white/90 hover:bg-slate-50 text-slate-700 border-slate-200/90 shadow-xs'
      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs';

  const sizeClasses =
    size === 'sm' ? 'px-2.5 py-1.5 text-xs gap-1.5 rounded-xl' : 'px-2 py-1 text-[10.5px] gap-1 rounded-lg';

  return (
    <div
      ref={menuRef}
      data-export-ignore="true"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
      className={`relative inline-flex items-center print:hidden ${className}`}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={e => {
          e.stopPropagation();
          setOpen(prev => !prev);
        }}
        title="خروجی، چاپ و ذخیره"
        className={`inline-flex items-center font-bold border transition-colors cursor-pointer whitespace-nowrap ${buttonClasses} ${sizeClasses}`}
      >
        {busyAction ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : feedback ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{feedback || label}</span>
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="menu"
            dir="rtl"
            data-export-ignore="true"
            data-export-popover="true"
            onClick={e => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              transform: menuPos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 9999
            }}
            className="min-w-[188px] rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 text-right font-vazir-fd print:hidden"
          >
            <button
              type="button"
              role="menuitem"
              disabled={busyAction !== null}
              onClick={handleImage}
              className="w-full px-3 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>ذخیره به‌صورت عکس (PNG)</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handlePrint}
              className="w-full px-3 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span>پرینت</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={busyAction !== null}
              onClick={handlePdf}
              className="w-full px-3 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-800 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>ذخیره به‌صورت PDF</span>
            </button>

            {canShowExcel && (
              <>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={busyAction !== null}
                  onClick={handleExcel}
                  className="w-full px-3 py-2 text-[11.5px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>ذخیره فایل اکسل (XLSX)</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
