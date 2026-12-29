import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  FileSpreadsheet,
  Filter,
  History,
  Loader2,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Table2,
  Trash2,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  COMPANIES,
  MISSING_DATA_LABEL,
  NO_POSITION_GRADE_LABEL
} from '../types';
import {
  formatPositionGrade,
  getTodayJalaliParts,
  matchesNormalizedSearch,
  normalizePositionGrade,
  toPersianDigits
} from '../utils/formatters';
import { canUserAccessCompany, getUserScopeLabel } from '../utils/approvalWorkflow';
import {
  SMART_REPORT_DIMENSION_LABELS,
  SmartReportDimension,
  SmartReportFilters,
  SmartReportPlan,
  buildAvailableOptionsMetadata,
  buildBreakdownExcelData,
  buildPivotExcelData,
  buildPositionsExcelData,
  describeAppliedFilters,
  executeSmartReportPlan
} from '../utils/smartReportEngine';
import { ExportActionsMenu } from './ExportActionsMenu';

const HISTORY_STORAGE_KEY = 'mop_smart_report_history_v1';

interface SavedReportHistoryItem {
  id: string;
  prompt: string;
  title: string;
  createdAt: string;
  plan: SmartReportPlan;
}

const SAMPLE_PROMPTS = [
  'جدول کل سمت‌ها، بلاتصدی، بازنشستگان ۳ سال آتی (۱۴۰۵، ۱۴۰۶ و ۱۴۰۷) و مجموع بلاتصدی و بازنشستگان آتی به تفکیک خانواده شغلی',
  'گزارش جامع سمت‌های بلاتصدی به تفکیک شرکت اصلی و خانواده شغلی به‌همراه جدول تقاطعی',
  'توزیع سمت‌های بلاتصدی مجاز به جذب به تفکیک استان و پایه سمت (۱۰ استان برتر)',
  'مقایسه سمت‌های کلیدی در شرکت‌های اصلی به تفکیک وضعیت تصدی و مقطع تحصیلی مبنا',
  'بررسی سمت‌های دارای شاغل با رابطه استخدامی رسمی و پیمانی به تفکیک خانواده شغلی',
  'توزیع سمت‌های اقماری و نوبتکار در کل صنعت نفت به تفکیک شرکت و استان'
];

const DIMENSION_KEYS = Object.keys(SMART_REPORT_DIMENSION_LABELS) as SmartReportDimension[];

function loadSavedHistory(): SavedReportHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedReportHistoryItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.prompt === 'string' &&
          typeof item.title === 'string' &&
          item.plan &&
          typeof item.plan === 'object'
      )
      .slice(0, 12);
  } catch {
    return [];
  }
}

function saveHistory(items: SavedReportHistoryItem[]) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

function renderFormattedInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function NarrativeText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-7 text-slate-700">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
          return (
            <h4 key={idx} className="font-extrabold text-slate-900 text-[12.5px] pt-1.5">
              {renderFormattedInline(line.replace(/^#{1,3}\s+/, ''))}
            </h4>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pr-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-2.5 shrink-0" />
              <span className="flex-1">{renderFormattedInline(line.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedInline(line)}</p>;
      })}
    </div>
  );
}

function getHeatTone(val: number, maxVal: number): string {
  if (val <= 0 || maxVal <= 0) return 'text-slate-300';
  const ratio = val / maxVal;
  if (ratio >= 0.72) return 'bg-emerald-200/85 text-emerald-950 font-extrabold';
  if (ratio >= 0.42) return 'bg-emerald-100/95 text-emerald-900 font-bold';
  if (ratio >= 0.16) return 'bg-emerald-50 text-emerald-900 font-semibold';
  return 'bg-slate-50/70 text-slate-800 font-semibold';
}

export const SmartReportBuilderPage: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { positions, currentUser, deferredPersonnelCodes, setDetailModalPosition } = useApp();

  const [prompt, setPrompt] = useState('');
  const [activePrompt, setActivePrompt] = useState('');
  const [activePlan, setActivePlan] = useState<SmartReportPlan | null>(null);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isWritingNarrative, setIsWritingNarrative] = useState(false);
  const [narrative, setNarrative] = useState('');
  const [narrativeError, setNarrativeError] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [history, setHistory] = useState<SavedReportHistoryItem[]>(() => loadSavedHistory());
  const [detailSearch, setDetailSearch] = useState('');
  const [showAllDetails, setShowAllDetails] = useState(false);
  const [chartLimit, setChartLimit] = useState<'ALL' | 10 | 15>('ALL');
  const [chartMetric, setChartMetric] = useState<'count' | 'vacancy_rate'>('count');

  const reportRootRef = useRef<HTMLDivElement | null>(null);
  const chartCardRef = useRef<HTMLDivElement | null>(null);
  const primaryTableRef = useRef<HTMLDivElement | null>(null);
  const pivotTableRef = useRef<HTMLDivElement | null>(null);
  const extraTableRef = useRef<HTMLDivElement | null>(null);
  const detailTableRef = useRef<HTMLDivElement | null>(null);

  const todayJalali = useMemo(() => getTodayJalaliParts(), []);
  const scopeLabel = getUserScopeLabel(currentUser, true);

  const scopedPositions = useMemo(() => {
    if (currentUser.role === 'manager' && currentUser.company) {
      return positions.filter(p => canUserAccessCompany(currentUser, p.company));
    }
    return positions;
  }, [positions, currentUser]);

  const availableOptions = useMemo(
    () => buildAvailableOptionsMetadata(scopedPositions, todayJalali.year, deferredPersonnelCodes),
    [scopedPositions, todayJalali.year, deferredPersonnelCodes]
  );

  const reportResult = useMemo(() => {
    if (!activePlan) return null;
    return executeSmartReportPlan(scopedPositions, activePlan, todayJalali, deferredPersonnelCodes);
  }, [scopedPositions, activePlan, todayJalali, deferredPersonnelCodes]);

  useEffect(() => {
    setDetailSearch('');
    setShowAllDetails(false);
  }, [activePlan]);

  const filterPills = useMemo(
    () => (activePlan ? describeAppliedFilters(activePlan.filters) : []),
    [activePlan]
  );

  const filteredSamplePositions = useMemo(() => {
    if (!reportResult) return [];
    const base = showAllDetails
      ? reportResult.totalMatchedPositions.slice(0, 250)
      : reportResult.samplePositions;
    const q = detailSearch.trim();
    if (!q) return base;
    return reportResult.totalMatchedPositions
      .filter(
        p =>
          matchesNormalizedSearch(p.title, q) ||
          matchesNormalizedSearch(p.positionNumber, q) ||
          matchesNormalizedSearch(p.department || '', q) ||
          matchesNormalizedSearch(p.management || '', q) ||
          matchesNormalizedSearch(p.province || '', q)
      )
      .slice(0, 250);
  }, [reportResult, detailSearch, showAllDetails]);

  const fetchNarrative = async (
    userPromptText: string,
    result: ReturnType<typeof executeSmartReportPlan>
  ) => {
    setIsWritingNarrative(true);
    setNarrative('');
    setNarrativeError('');
    try {
      const summaryPayload = {
        title: result.plan.title,
        scopeLabel,
        scopedTotal: result.scopedTotal,
        matchedCount: result.matchedCount,
        shareOfScopedPct: result.shareOfScopedPct,
        vacantCount: result.vacantCount,
        occupiedCount: result.occupiedCount,
        vacantPct: result.vacantPct,
        openVacantCount: result.openVacantCount,
        blockedCount: result.blockedCount,
        keyCount: result.keyCount,
        eliteCount: result.eliteCount,
        avgServiceYears: result.avgServiceYears,
        appliedFilters: describeAppliedFilters(result.plan.filters).map(p => p.label),
        primaryDimension: SMART_REPORT_DIMENSION_LABELS[result.plan.primaryDimension],
        ...(result.showRetirementColumns
          ? {
              retirementTargetYears: result.retirementTargetYears,
              retireByYearTotal: result.retireByYearTotal,
              retireTotal: result.retireTotal,
              vacantPlusRetireTotal: result.vacantPlusRetireTotal,
              deferredRetirementCount: result.deferredCount
            }
          : {}),
        topPrimaryRows: result.primaryRows.slice(0, 12).map(r => ({
          label: r.label,
          count: r.count,
          sharePct: r.sharePct,
          vacantCount: r.vacantCount,
          vacantPct: r.vacantPct,
          ...(result.showRetirementColumns
            ? {
                retireByYear: r.retireByYear,
                retireTotal: r.retireTotal,
                vacantPlusRetire: r.vacantPlusRetire,
                vacantPlusRetirePct: r.vacantPlusRetirePct
              }
            : {})
        })),
        extraBreakdown: result.plan.extraBreakdownDimension
          ? {
              dimension: SMART_REPORT_DIMENSION_LABELS[result.plan.extraBreakdownDimension],
              topRows: result.extraRows.slice(0, 8).map(r => ({
                label: r.label,
                count: r.count,
                sharePct: r.sharePct
              }))
            }
          : null
      };

      const res = await fetch('/api/ai/smart-report-narrative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: userPromptText,
          reportSummary: summaryPayload
        })
      });

      const data = (await res.json().catch(() => ({}))) as {
        narrative?: string;
        error?: string;
      };
      if (!res.ok || !data.narrative) {
        throw new Error(data.error || 'خطا در تولید تحلیل مدیریتی.');
      }
      setNarrative(data.narrative);
    } catch (err) {
      setNarrativeError(
        err instanceof Error ? err.message : 'تولید تحلیل مدیریتی ناموفق بود.'
      );
    } finally {
      setIsWritingNarrative(false);
    }
  };

  const generateReport = async (rawPrompt: string) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || isPlanning) return;

    setErrorMsg('');
    setNarrative('');
    setNarrativeError('');
    setIsPlanning(true);

    try {
      const res = await fetch('/api/ai/smart-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          accessScope: scopeLabel,
          availableOptions
        })
      });

      const data = (await res.json().catch(() => ({}))) as {
        plan?: SmartReportPlan;
        error?: string;
      };

      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'خطا در طراحی گزارش هوشمند.');
      }

      const plan = data.plan;
      // Enforce manager company scope regardless of model output
      if (currentUser.role === 'manager' && currentUser.company) {
        plan.filters = {
          ...(plan.filters || {}),
          companies: [currentUser.company]
        };
      }

      setActivePrompt(cleanPrompt);
      setActivePlan(plan);
      setPrompt(cleanPrompt);

      const newHistoryItem: SavedReportHistoryItem = {
        id: `sr-${Date.now()}`,
        prompt: cleanPrompt,
        title: plan.title,
        createdAt: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        plan
      };
      const updated = [
        newHistoryItem,
        ...history.filter(h => h.prompt !== cleanPrompt)
      ].slice(0, 12);
      setHistory(updated);
      saveHistory(updated);

      const computed = executeSmartReportPlan(scopedPositions, plan, todayJalali, deferredPersonnelCodes);
      if (plan.canFulfill !== false && computed.matchedCount > 0) {
        void fetchNarrative(cleanPrompt, computed);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرویس هوش مصنوعی.'
      );
    } finally {
      setIsPlanning(false);
    }
  };

  const handleRemoveFilter = (key: string) => {
    if (!activePlan) return;
    if (key === 'companies' && currentUser.role === 'manager' && currentUser.company) return;
    const nextFilters: SmartReportFilters = { ...(activePlan.filters || {}) };
    delete (nextFilters as Record<string, unknown>)[key];
    const nextPlan: SmartReportPlan = { ...activePlan, filters: nextFilters };
    setActivePlan(nextPlan);
    if (activePrompt) {
      const computed = executeSmartReportPlan(scopedPositions, nextPlan, todayJalali, deferredPersonnelCodes);
      if (computed.matchedCount > 0) void fetchNarrative(activePrompt, computed);
    }
  };

  const handleUpdateDimension = (
    field: 'primaryDimension' | 'secondaryDimension' | 'chartType',
    value: string
  ) => {
    if (!activePlan) return;
    const nextPlan: SmartReportPlan = {
      ...activePlan,
      [field]:
        field === 'secondaryDimension'
          ? value === 'NONE'
            ? null
            : (value as SmartReportDimension)
          : value
    };
    setActivePlan(nextPlan);
  };

  const handleToggleRetirementColumns = () => {
    if (!activePlan) return;
    const nextEnabled = !reportResult?.showRetirementColumns;
    const nextPlan: SmartReportPlan = {
      ...activePlan,
      includeRetirementColumns: nextEnabled,
      retirementTargetYears:
        nextEnabled && (!activePlan.retirementTargetYears || activePlan.retirementTargetYears.length === 0)
          ? [todayJalali.year, todayJalali.year + 1, todayJalali.year + 2]
          : activePlan.retirementTargetYears
    };
    setActivePlan(nextPlan);
  };

  const handleLoadHistoryItem = (item: SavedReportHistoryItem) => {
    setErrorMsg('');
    setActivePrompt(item.prompt);
    setPrompt(item.prompt);
    const planCopy: SmartReportPlan = {
      ...item.plan,
      filters:
        currentUser.role === 'manager' && currentUser.company
          ? { ...(item.plan.filters || {}), companies: [currentUser.company] }
          : { ...(item.plan.filters || {}) }
    };
    setActivePlan(planCopy);
    const computed = executeSmartReportPlan(scopedPositions, planCopy, todayJalali, deferredPersonnelCodes);
    if (computed.matchedCount > 0) void fetchNarrative(item.prompt, computed);
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  const isVacantOnlyFilter = useMemo(() => {
    const occ = activePlan?.filters?.occupancyStatuses;
    return Boolean(occ && occ.length === 1 && occ[0] === 'بلاتصدی');
  }, [activePlan?.filters?.occupancyStatuses]);

  const chartRows = useMemo(() => {
    if (!reportResult || reportResult.primaryRows.length === 0) return [];
    const base =
      !reportResult.showRetirementColumns && chartMetric === 'vacancy_rate'
        ? [...reportResult.primaryRows].sort(
            (a, b) => b.trueVacancyRatePct - a.trueVacancyRatePct || b.vacantCount - a.vacantCount
          )
        : reportResult.primaryRows;
    return chartLimit === 'ALL' ? base : base.slice(0, chartLimit);
  }, [reportResult, chartLimit, chartMetric]);

  const chartSvgDimensions = useMemo(() => {
    if (chartRows.length === 0) {
      return { width: 880, height: 260, rows: [] as typeof chartRows };
    }
    const isHorizontal = activePlan?.chartType !== 'bar';
    if (isHorizontal) {
      const width = 920;
      const height = Math.max(220, chartRows.length * 36 + 38);
      return { width, height, rows: chartRows };
    }
    const width = Math.max(760, chartRows.length * 64 + 60);
    return { width, height: 330, rows: chartRows };
  }, [chartRows, activePlan?.chartType]);

  const maxPrimaryCount = useMemo(() => {
    if (chartRows.length === 0) return 1;
    if (reportResult?.showRetirementColumns) {
      return Math.max(...chartRows.map(r => r.vacantPlusRetire), 1);
    }
    if (chartMetric === 'vacancy_rate') {
      return Math.max(...chartRows.map(r => r.trueVacancyRatePct), 10);
    }
    return Math.max(...chartRows.map(r => r.count), 1);
  }, [chartRows, reportResult?.showRetirementColumns, chartMetric]);

  const meaningfulUnavailableNote = useMemo(() => {
    const raw = (activePlan?.unavailableNote || '').trim();
    if (!raw) return '';
    const cleaned = raw.replace(/[.،!؟\s]/g, '');
    if (
      cleaned === 'ندارد' ||
      cleaned === 'نداریم' ||
      cleaned === 'هیچ' ||
      cleaned === 'موردینیست' ||
      cleaned === 'ناموجودنیست' ||
      cleaned === 'none' ||
      cleaned === 'null' ||
      cleaned === 'n/a'
    ) {
      return '';
    }
    return raw;
  }, [activePlan?.unavailableNote]);

  return (
    <div className="space-y-5 text-right">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت</span>
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              دامنه مجاز: {scopeLabel} ({toPersianDigits(scopedPositions.length)} سمت)
            </span>
          </div>
        </div>

        {activePlan && reportResult && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActivePlan(null);
                setNarrative('');
                setNarrativeError('');
                setErrorMsg('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>گزارش جدید</span>
            </button>

            <ExportActionsMenu
              title={activePlan.title}
              subtitle={`${activePlan.subtitle} • تعداد منطبق: ${toPersianDigits(reportResult.matchedCount)} سمت`}
              targetRef={reportRootRef}
              hasExcel={reportResult.primaryRows.length > 0}
              excelData={buildBreakdownExcelData(
                SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension],
                reportResult.primaryRows,
                reportResult.showRetirementColumns ? reportResult.retirementTargetYears : undefined
              )}
              label="خروجی گزارش"
              size="sm"
              align="left"
            />
          </div>
        )}
      </div>

      {/* Prompt Composer Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#142233] to-emerald-700 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              گزارش‌ساز هوشمند نیروی انسانی
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              درخواست گزارش مورد نظرتان را به زبان ساده فارسی بنویسید؛ سامانه فیلترها، جدول‌های آماری، جدول تقاطعی، نمودار و تحلیل مدیریتی را مستقیماً بر مبنای داده‌های واقعی موجود تولید می‌کند.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey || !e.shiftKey) && e.key === 'Enter') {
                e.preventDefault();
                void generateReport(prompt);
              }
            }}
            rows={3}
            placeholder="مثال: گزارش سمت‌های بلاتصدی مجاز به جذب در شرکت ملی نفت و شرکت ملی گاز به تفکیک استان و پایه سمت به‌همراه جدول تقاطعی و نمودار..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 px-3.5 py-3 text-xs sm:text-[13px] text-slate-900 placeholder:text-slate-400 outline-none resize-none leading-relaxed font-vazir-fd"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-[10.5px] text-slate-400">
              کلید <strong className="text-slate-600">Enter</strong> برای تولید گزارش · <strong className="text-slate-600">Shift + Enter</strong> برای رفتن به خط بعد
            </span>
            <button
              type="button"
              disabled={!prompt.trim() || isPlanning}
              onClick={() => void generateReport(prompt)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {isPlanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>در حال طراحی و محاسبه گزارش...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>تولید گزارش هوشمند</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Sample Prompts */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-bold text-slate-500">پیشنهادهای آماده برای شروع سریع:</div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map(sample => (
              <button
                key={sample}
                type="button"
                disabled={isPlanning}
                onClick={() => {
                  setPrompt(sample);
                  void generateReport(sample);
                }}
                className="text-right px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[10.5px] font-medium text-slate-700 hover:text-emerald-900 transition-colors cursor-pointer disabled:opacity-50"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* Recent Saved History */}
        {history.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>گزارش‌های اخیر ذخیره‌شده ({toPersianDigits(history.length)})</span>
              </div>
              <button
                type="button"
                onClick={handleClearHistory}
                className="inline-flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-rose-600 font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>پاک‌کردن تاریخچه</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {history.slice(0, 8).map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLoadHistoryItem(item)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/60 text-[10.5px] font-semibold text-slate-700 transition-colors cursor-pointer max-w-xs"
                  title={item.prompt}
                >
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Loading Skeleton while planning */}
      {isPlanning && (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <div className="text-sm font-bold text-slate-800">
            در حال تحلیل درخواست و تولید ساختار گزارش اختصاصی...
          </div>
          <p className="text-xs text-slate-500">
            تمام اعداد، نمودارها و جدول‌ها مستقیماً از داده‌های واقعی بارگذاری‌شده محاسبه می‌شوند.
          </p>
        </div>
      )}

      {/* Active Report Output */}
      {!isPlanning && activePlan && reportResult && (
        <div ref={reportRootRef} className="space-y-4">
          {/* Report Header & Interactive Refiners */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                  <Sparkles className="w-3 h-3" />
                  <span>گزارش اختصاصی تولیدشده بر اساس داده‌های واقعی</span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  {activePlan.title}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">{activePlan.subtitle}</p>
                {activePlan.focusNote && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1.5 inline-block mt-1">
                    {activePlan.focusNote}
                  </p>
                )}
              </div>
            </div>

            {(activePlan.canFulfill === false || meaningfulUnavailableNote) && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  {meaningfulUnavailableNote ||
                    'بخشی از اطلاعات درخواستی در داده‌های فعلی سامانه ثبت نشده است.'}
                </span>
              </div>
            )}

            {/* Applied Filters & Live Dimension Tweakers */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 ml-1">
                  <Filter className="w-3.5 h-3.5" />
                  شروط اعمال‌شده:
                </span>
                {filterPills.length === 0 ? (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                    بدون محدودیت (کل داده‌های مجاز)
                  </span>
                ) : (
                  filterPills.map(pill => {
                    const locked =
                      pill.key === 'companies' &&
                      currentUser.role === 'manager' &&
                      Boolean(currentUser.company);
                    return (
                      <span
                        key={pill.key}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10.5px] font-semibold"
                      >
                        <span>{pill.label}</span>
                        {!locked && (
                          <button
                            type="button"
                            onClick={() => handleRemoveFilter(pill.key)}
                            title="حذف این شرط"
                            className="hover:text-rose-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                <label className="inline-flex items-center gap-1 text-slate-600 font-bold">
                  <span>محور اصلی:</span>
                  <select
                    value={activePlan.primaryDimension}
                    onChange={e => handleUpdateDimension('primaryDimension', e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {DIMENSION_KEYS.map(dk => (
                      <option key={dk} value={dk}>
                        {SMART_REPORT_DIMENSION_LABELS[dk]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="inline-flex items-center gap-1 text-slate-600 font-bold">
                  <span>محور تقاطعی:</span>
                  <select
                    value={activePlan.secondaryDimension || 'NONE'}
                    onChange={e => handleUpdateDimension('secondaryDimension', e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="NONE">بدون جدول تقاطعی</option>
                    {DIMENSION_KEYS.filter(dk => dk !== activePlan.primaryDimension).map(dk => (
                      <option key={dk} value={dk}>
                        {SMART_REPORT_DIMENSION_LABELS[dk]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="inline-flex items-center gap-1 text-slate-600 font-bold">
                  <span>نمودار:</span>
                  <select
                    value={activePlan.chartType}
                    onChange={e => handleUpdateDimension('chartType', e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="horizontal_bar">میله‌ای افقی</option>
                    <option value="bar">میله‌ای عمودی</option>
                    <option value="none">مخفی</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={handleToggleRetirementColumns}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-bold transition-colors cursor-pointer ${
                    reportResult.showRetirementColumns
                      ? 'bg-amber-100 border-amber-300 text-amber-950'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-900'
                  }`}
                >
                  <span>ستون بازنشستگی آتی</span>
                  {reportResult.showRetirementColumns && (
                    <span className="font-vazir-fd">
                      ({toPersianDigits(reportResult.retirementTargetYears[0])} تا{' '}
                      {toPersianDigits(
                        reportResult.retirementTargetYears[
                          reportResult.retirementTargetYears.length - 1
                        ]
                      )}
                      )
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div
            className={`grid grid-cols-2 ${
              reportResult.showRetirementColumns ? 'md:grid-cols-6' : 'md:grid-cols-5'
            } gap-3 font-vazir-fd tabular-nums`}
          >
            <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold text-slate-500">سمت‌های منطبق با گزارش</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">
                {toPersianDigits(reportResult.matchedCount)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {toPersianDigits(reportResult.shareOfScopedPct)}٪ از {toPersianDigits(reportResult.scopedTotal)} سمت
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-200/80 p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold text-slate-500">سمت‌های بلاتصدی</div>
              <div className="text-xl font-extrabold text-rose-700 mt-1">
                {toPersianDigits(reportResult.vacantCount)}
              </div>
              <div className="text-[10px] text-rose-700/80 mt-0.5 font-semibold">
                {toPersianDigits(reportResult.vacantPct)}٪ از برش گزارش
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200/80 p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold text-slate-500">دارای شاغل</div>
              <div className="text-xl font-extrabold text-emerald-700 mt-1">
                {toPersianDigits(reportResult.occupiedCount)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {reportResult.avgServiceYears !== null
                  ? `میانگین سابقه: ${toPersianDigits(reportResult.avgServiceYears)} سال`
                  : 'فاقد داده سابقه'}
              </div>
            </div>

            {reportResult.showRetirementColumns ? (
              <>
                <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-3.5 shadow-2xs">
                  <div className="text-[10.5px] font-bold text-amber-900">
                    بازنشستگان آتی ({toPersianDigits(reportResult.retirementTargetYears[0])}–
                    {toPersianDigits(
                      reportResult.retirementTargetYears[
                        reportResult.retirementTargetYears.length - 1
                      ]
                    )}
                    )
                  </div>
                  <div className="text-xl font-extrabold text-amber-800 mt-1">
                    {toPersianDigits(reportResult.retireTotal)}
                  </div>
                  <div className="text-[9.5px] text-amber-900/80 mt-0.5 truncate">
                    {reportResult.retirementTargetYears
                      .map(yr => `${toPersianDigits(yr)}: ${toPersianDigits(reportResult.retireByYearTotal[yr] || 0)}`)
                      .join(' · ')}
                  </div>
                </div>

                <div className="bg-rose-50/70 rounded-2xl border border-rose-300/80 p-3.5 shadow-2xs">
                  <div className="text-[10.5px] font-bold text-rose-950">
                    مجموع بلاتصدی + بازنشستگان
                  </div>
                  <div className="text-xl font-extrabold text-rose-800 mt-1">
                    {toPersianDigits(reportResult.vacantPlusRetireTotal)}
                  </div>
                  <div className="text-[10px] text-rose-800/85 mt-0.5 font-semibold">
                    {reportResult.matchedCount > 0
                      ? `${toPersianDigits(Math.round((reportResult.vacantPlusRetireTotal / reportResult.matchedCount) * 1000) / 10)}٪ نیاز جایگزینی`
                      : '۰٪ نیاز جایگزینی'}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 shadow-2xs">
                  <div className="text-[10.5px] font-bold text-slate-500">مجاز / بلوکه / تعویق</div>
                  <div className="text-[11px] font-extrabold mt-2 flex flex-wrap items-center gap-1">
                    <span className="text-emerald-700">{toPersianDigits(reportResult.openVacantCount)} مجاز</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-amber-700">{toPersianDigits(reportResult.blockedCount)} بلوکه</span>
                  </div>
                  <div className="text-[9.5px] text-indigo-700 font-semibold mt-0.5">
                    دارای مجوز تعویق: {toPersianDigits(reportResult.deferredCount)} نفر
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="bg-white rounded-2xl border border-amber-200/80 p-3.5 shadow-2xs">
                  <div className="text-[10.5px] font-bold text-slate-500">بلاتصدی مجاز / بلوکه</div>
                  <div className="text-sm font-extrabold mt-2 flex items-center gap-1.5">
                    <span className="text-emerald-700">{toPersianDigits(reportResult.openVacantCount)} مجاز</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-amber-700">{toPersianDigits(reportResult.blockedCount)} بلوکه</span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 shadow-2xs col-span-2 md:col-span-1">
                  <div className="text-[10.5px] font-bold text-slate-500">سمت‌های کلیدی / نخبگان</div>
                  <div className="text-sm font-extrabold mt-2 flex items-center gap-1.5">
                    <span className="text-indigo-700">{toPersianDigits(reportResult.keyCount)} کلیدی</span>
                    <span className="text-slate-300">|</span>
                    <span className="text-violet-700">{toPersianDigits(reportResult.eliteCount)} نخبه</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Executive Narrative Card */}
          {(isWritingNarrative || narrative || narrativeError) && (
            <div className="bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 rounded-2xl border border-emerald-200/80 shadow-sm p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-emerald-950">
                <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>تحلیل مدیریتی و پیشنهادات اجرایی</span>
              </div>

              {isWritingNarrative ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>در حال نگارش تحلیل مدیریتی بر مبنای ارقام دقیق گزارش...</span>
                </div>
              ) : narrativeError ? (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {narrativeError}
                </div>
              ) : (
                <NarrativeText text={narrative} />
              )}
            </div>
          )}

          {/* No results state */}
          {reportResult.matchedCount === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <div className="text-sm font-bold text-slate-800">
                هیچ سمتی مطابق با شروط این گزارش یافت نشد.
              </div>
              <p className="text-xs text-slate-500">
                می‌توانید یکی از شروط بالا را حذف کنید یا درخواست خود را با عبارات کلی‌تری بنویسید.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {/* Primary Chart */}
              {activePlan.chartType !== 'none' && reportResult.primaryRows.length > 0 && (
                <div
                  ref={chartCardRef}
                  data-export-managed="true"
                  className={`bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3 ${
                    reportResult.showRetirementColumns ? 'xl:col-span-2' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="space-y-1">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {reportResult.showRetirementColumns
                            ? `نمودار نیاز جایگزینی (بلاتصدی + بازنشستگان آتی) بر اساس ${SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}`
                            : chartMetric === 'vacancy_rate'
                            ? `نمودار نرخ بلاتصدی درون هر دسته (٪) بر اساس ${SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}`
                            : `نمودار توزیع بر اساس ${SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}`}
                        </span>
                      </h4>
                      {reportResult.showRetirementColumns ? (
                        <div className="flex items-center gap-3 text-[10.5px] text-slate-600 pr-6">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />
                            <span>بلاتصدی فعلی</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                            <span>
                              بازنشستگان آتی ({toPersianDigits(reportResult.retirementTargetYears[0])}–
                              {toPersianDigits(
                                reportResult.retirementTargetYears[
                                  reportResult.retirementTargetYears.length - 1
                                ]
                              )}
                              )
                            </span>
                          </span>
                        </div>
                      ) : (
                        <p className="text-[10.5px] text-slate-500 pr-6">
                          {isVacantOnlyFilter
                            ? 'نرخ بلاتصدی = بلاتصدی تقسیم بر کل سمت‌های همان دسته · سهم = سهم از کل بلاتصدی‌های گزارش'
                            : 'نرخ بلاتصدی = بلاتصدی تقسیم بر کل سمت‌های همان دسته · سهم = سهم از کل سمت‌های گزارش'}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!reportResult.showRetirementColumns && (
                        <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-[10.5px] font-bold">
                          <button
                            type="button"
                            onClick={() => setChartMetric('count')}
                            className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                              chartMetric === 'count'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            تعداد
                          </button>
                          <button
                            type="button"
                            onClick={() => setChartMetric('vacancy_rate')}
                            className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                              chartMetric === 'vacancy_rate'
                                ? 'bg-rose-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-rose-700'
                            }`}
                          >
                            نرخ بلاتصدی (٪)
                          </button>
                        </div>
                      )}
                      {reportResult.primaryRows.length > 10 && (
                        <select
                          value={chartLimit === 'ALL' ? 'ALL' : String(chartLimit)}
                          onChange={e =>
                            setChartLimit(
                              e.target.value === 'ALL'
                                ? 'ALL'
                                : (Number(e.target.value) as 10 | 15)
                            )
                          }
                          aria-label="تعداد ردیف‌های نمودار"
                          className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10.5px] font-bold text-slate-700 outline-none focus:ring-1 focus:ring-emerald-500"
                        >
                          <option value="ALL">
                            همه ({toPersianDigits(reportResult.primaryRows.length)})
                          </option>
                          <option value="15">۱۵ مورد اول</option>
                          <option value="10">۱۰ مورد اول</option>
                        </select>
                      )}
                      <ExportActionsMenu
                        title={`نمودار ${activePlan.title}`}
                        subtitle={`تعداد کل: ${toPersianDigits(reportResult.matchedCount)} سمت`}
                        targetRef={chartCardRef}
                        preferChart
                        hasExcel
                        excelData={buildBreakdownExcelData(
                          SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension],
                          reportResult.primaryRows,
                          reportResult.showRetirementColumns
                            ? reportResult.retirementTargetYears
                            : undefined
                        )}
                        size="xs"
                        align="left"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    {activePlan.chartType === 'bar' ? (
                      <svg
                        viewBox={`0 0 ${chartSvgDimensions.width} ${chartSvgDimensions.height}`}
                        className="w-full h-auto min-w-[500px] font-vazir-fd"
                        direction="rtl"
                      >
                        {chartSvgDimensions.rows.map((row, idx) => {
                          const totalCols = chartSvgDimensions.rows.length;
                          const padL = 24;
                          const padR = 24;
                          const plotW = chartSvgDimensions.width - padL - padR;
                          const slotW = plotW / totalCols;
                          const barW = Math.min(48, Math.max(16, slotW * 0.56));
                          const x = chartSvgDimensions.width - padR - idx * slotW - slotW / 2 - barW / 2;
                          const barMaxH = 205;

                          if (reportResult.showRetirementColumns) {
                            const hVac = (row.vacantCount / maxPrimaryCount) * barMaxH;
                            const hRet = (row.retireTotal / maxPrimaryCount) * barMaxH;
                            const yVac = 235 - hVac;
                            const yRet = yVac - hRet;
                            return (
                              <g key={row.key}>
                                {row.vacantCount > 0 && (
                                  <rect x={x} y={yVac} width={barW} height={Math.max(2, hVac)} rx={3} fill="#e11d48" />
                                )}
                                {row.retireTotal > 0 && (
                                  <rect x={x} y={yRet} width={barW} height={Math.max(2, hRet)} rx={3} fill="#f59e0b" />
                                )}
                                <text
                                  x={x + barW / 2}
                                  y={Math.min(yVac, yRet) - 7}
                                  textAnchor="middle"
                                  fontSize="11"
                                  fontWeight="700"
                                  fill="#0f172a"
                                >
                                  {toPersianDigits(row.vacantPlusRetire)}
                                </text>
                                <text
                                  x={x + barW / 2}
                                  y={258}
                                  textAnchor="middle"
                                  fontSize="10"
                                  fill="#475569"
                                >
                                  {row.label.length > 14 ? `${row.label.slice(0, 13)}…` : row.label}
                                </text>
                              </g>
                            );
                          }

                          const metricVal =
                            chartMetric === 'vacancy_rate' ? row.trueVacancyRatePct : row.count;
                          const h = Math.max(3, (metricVal / maxPrimaryCount) * barMaxH);
                          const y = 235 - h;
                          const barFill =
                            chartMetric === 'vacancy_rate'
                              ? row.trueVacancyRatePct >= 30
                                ? '#e11d48'
                                : row.trueVacancyRatePct >= 15
                                ? '#f59e0b'
                                : '#059669'
                              : '#059669';
                          return (
                            <g key={row.key}>
                              <rect x={x} y={y} width={barW} height={h} rx={6} fill={barFill} />
                              <text
                                x={x + barW / 2}
                                y={y - 7}
                                textAnchor="middle"
                                fontSize="10.5"
                                fontWeight="700"
                                fill="#0f172a"
                              >
                                {chartMetric === 'vacancy_rate'
                                  ? `${toPersianDigits(row.trueVacancyRatePct)}٪`
                                  : toPersianDigits(row.count)}
                              </text>
                              <text
                                x={x + barW / 2}
                                y={258}
                                textAnchor="middle"
                                fontSize="9.5"
                                fill="#475569"
                              >
                                {row.label.length > 12 ? `${row.label.slice(0, 11)}…` : row.label}
                              </text>
                            </g>
                          );
                        })}
                        <line
                          x1={20}
                          y1={236}
                          x2={chartSvgDimensions.width - 20}
                          y2={236}
                          stroke="#cbd5e1"
                          strokeWidth="1"
                        />
                      </svg>
                    ) : (
                      <svg
                        viewBox={`0 0 ${chartSvgDimensions.width} ${chartSvgDimensions.height}`}
                        className="w-full h-auto min-w-[620px] font-vazir-fd"
                        direction="rtl"
                      >
                        {chartSvgDimensions.rows.map((row, idx) => {
                          const y = 18 + idx * 36;
                          const labelX = chartSvgDimensions.width - 14;
                          const barRightX = chartSvgDimensions.width - 225;
                          const barMaxW = chartSvgDimensions.width - 495;

                          if (reportResult.showRetirementColumns) {
                            const bwVac = (row.vacantCount / maxPrimaryCount) * barMaxW;
                            const bwRet = (row.retireTotal / maxPrimaryCount) * barMaxW;
                            return (
                              <g key={row.key}>
                                <text
                                  x={labelX}
                                  y={y + 15}
                                  textAnchor="end"
                                  fontSize="11"
                                  fontWeight="600"
                                  fill="#1e293b"
                                >
                                  {row.label.length > 28 ? `${row.label.slice(0, 27)}…` : row.label}
                                </text>
                                <rect
                                  x={barRightX - barMaxW}
                                  y={y + 3}
                                  width={barMaxW}
                                  height={18}
                                  rx={6}
                                  fill="#f1f5f9"
                                />
                                {row.vacantCount > 0 && (
                                  <rect
                                    x={barRightX - bwVac}
                                    y={y + 3}
                                    width={Math.max(2, bwVac)}
                                    height={18}
                                    rx={4}
                                    fill="#e11d48"
                                  />
                                )}
                                {row.retireTotal > 0 && (
                                  <rect
                                    x={barRightX - bwVac - bwRet}
                                    y={y + 3}
                                    width={Math.max(2, bwRet)}
                                    height={18}
                                    rx={4}
                                    fill="#f59e0b"
                                  />
                                )}
                                <text
                                  x={barRightX - barMaxW - 12}
                                  y={y + 15}
                                  textAnchor="end"
                                  fontSize="10.5"
                                  fontWeight="700"
                                  fill="#0f172a"
                                >
                                  {toPersianDigits(row.vacantPlusRetire)} ({toPersianDigits(row.vacantCount)} بلاتصدی + {toPersianDigits(row.retireTotal)} بازنشسته)
                                </text>
                              </g>
                            );
                          }

                          const metricVal =
                            chartMetric === 'vacancy_rate' ? row.trueVacancyRatePct : row.count;
                          const bw = Math.max(4, (metricVal / maxPrimaryCount) * barMaxW);
                          const fillColor =
                            row.trueVacancyRatePct >= 30
                              ? '#e11d48'
                              : row.trueVacancyRatePct >= 15 && chartMetric === 'vacancy_rate'
                              ? '#f59e0b'
                              : '#059669';
                          const valueLabel =
                            chartMetric === 'vacancy_rate'
                              ? `${toPersianDigits(row.trueVacancyRatePct)}٪ (${toPersianDigits(row.vacantCount)} از ${toPersianDigits(row.categoryTotalInScope)})`
                              : isVacantOnlyFilter
                              ? `${toPersianDigits(row.count)} بلاتصدی · نرخ ${toPersianDigits(row.trueVacancyRatePct)}٪ · سهم ${toPersianDigits(row.sharePct)}٪`
                              : `${toPersianDigits(row.count)} سمت · بلاتصدی ${toPersianDigits(row.trueVacancyRatePct)}٪ · سهم ${toPersianDigits(row.sharePct)}٪`;

                          return (
                            <g key={row.key}>
                              <text
                                x={labelX}
                                y={y + 15}
                                textAnchor="end"
                                fontSize="11"
                                fontWeight="600"
                                fill="#1e293b"
                              >
                                {row.label.length > 28 ? `${row.label.slice(0, 27)}…` : row.label}
                              </text>
                              <rect
                                x={barRightX - barMaxW}
                                y={y + 3}
                                width={barMaxW}
                                height={18}
                                rx={6}
                                fill="#f1f5f9"
                              />
                              <rect
                                x={barRightX - bw}
                                y={y + 3}
                                width={bw}
                                height={18}
                                rx={6}
                                fill={fillColor}
                              />
                              <text
                                x={barRightX - barMaxW - 12}
                                y={y + 15}
                                textAnchor="end"
                                fontSize="10.5"
                                fontWeight="700"
                                fill="#0f172a"
                              >
                                {valueLabel}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>
                </div>
              )}

              {/* Primary Summary Table */}
              <div
                ref={primaryTableRef}
                data-export-managed="true"
                className={`bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3 ${
                  activePlan.chartType === 'none' || reportResult.showRetirementColumns
                    ? 'xl:col-span-2'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>
                      {reportResult.showRetirementColumns
                        ? `جدول کل سمت‌ها، بلاتصدی و بازنشستگان آتی (${toPersianDigits(reportResult.retirementTargetYears[0])}–${toPersianDigits(reportResult.retirementTargetYears[reportResult.retirementTargetYears.length - 1])}) بر اساس ${SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}`
                        : `جدول خلاصه بر اساس ${SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}`}
                    </span>
                  </h4>
                  <ExportActionsMenu
                    title={`جدول خلاصه ${activePlan.title}`}
                    subtitle={`تعداد ردیف‌ها: ${toPersianDigits(reportResult.primaryRows.length)}`}
                    targetRef={primaryTableRef}
                    hasExcel
                    excelData={buildBreakdownExcelData(
                      SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension],
                      reportResult.primaryRows,
                      reportResult.showRetirementColumns
                        ? reportResult.retirementTargetYears
                        : undefined
                    )}
                    size="xs"
                    align="left"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-[28rem] overflow-y-auto">
                  <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                    <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 sticky right-0 z-20 bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                          {SMART_REPORT_DIMENSION_LABELS[activePlan.primaryDimension]}
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">کل</th>
                        {!reportResult.showRetirementColumns && (
                          <th className="py-2.5 px-2 text-center whitespace-nowrap">سهم از کل</th>
                        )}
                        <th className="py-2.5 px-2 text-center whitespace-nowrap text-rose-800">بلاتصدی</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap text-emerald-800">شاغل</th>
                        {reportResult.showRetirementColumns ? (
                          <>
                            {reportResult.retirementTargetYears.map(yr => (
                              <th
                                key={yr}
                                className="py-2.5 px-2 text-center whitespace-nowrap bg-amber-50/90 text-amber-950"
                              >
                                بازنشسته {toPersianDigits(yr)}
                              </th>
                            ))}
                            <th className="py-2.5 px-2 text-center whitespace-nowrap bg-amber-100/80 text-amber-950">
                              جمع بازنشسته
                            </th>
                            <th className="py-2.5 px-2.5 text-center whitespace-nowrap bg-rose-100/90 text-rose-950">
                              بلاتصدی + بازنشسته
                            </th>
                            <th className="py-2.5 px-2 text-center whitespace-nowrap text-rose-900">
                              ٪ نیاز
                            </th>
                          </>
                        ) : (
                          <th className="py-2.5 px-2 text-center whitespace-nowrap text-rose-800">نرخ بلاتصدی</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reportResult.primaryRows.map(row => (
                        <tr key={row.key} className="hover:bg-slate-50/90">
                          <td className="py-2 px-3 font-semibold text-slate-800 sticky right-0 bg-white border-l border-slate-100">
                            {row.label}
                          </td>
                          <td className="py-2 px-2 text-center font-bold text-slate-900">
                            {toPersianDigits(row.count)}
                          </td>
                          {!reportResult.showRetirementColumns && (
                            <td className="py-2 px-2 text-center text-slate-600">
                              {toPersianDigits(row.sharePct)}٪
                            </td>
                          )}
                          <td className="py-2 px-2 text-center font-bold text-rose-700">
                            {toPersianDigits(row.vacantCount)}
                          </td>
                          <td className="py-2 px-2 text-center text-emerald-700 font-semibold">
                            {toPersianDigits(row.occupiedCount)}
                          </td>
                          {reportResult.showRetirementColumns ? (
                            <>
                              {reportResult.retirementTargetYears.map(yr => (
                                <td
                                  key={yr}
                                  className="py-2 px-2 text-center text-amber-900 bg-amber-50/35"
                                >
                                  {toPersianDigits(row.retireByYear[yr] || 0)}
                                </td>
                              ))}
                              <td className="py-2 px-2 text-center font-bold text-amber-950 bg-amber-50/75">
                                {toPersianDigits(row.retireTotal)}
                              </td>
                              <td className="py-2 px-2.5 text-center font-extrabold text-rose-900 bg-rose-50/75">
                                {toPersianDigits(row.vacantPlusRetire)}
                              </td>
                              <td className="py-2 px-2 text-center font-semibold text-rose-800">
                                {toPersianDigits(row.vacantPlusRetirePct)}٪
                              </td>
                            </>
                          ) : (
                            <td className="py-2 px-2 text-center text-rose-700 font-bold">
                              {toPersianDigits(row.trueVacancyRatePct)}٪
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    {reportResult.showRetirementColumns && reportResult.primaryRows.length > 0 && (
                      <tfoot className="sticky bottom-0 z-10 bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900 text-[11px]">
                        <tr>
                          <td className="py-2.5 px-3 sticky right-0 z-20 bg-slate-100 border-l border-slate-200">
                            جمع کل
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            {toPersianDigits(reportResult.primaryRows.reduce((a, r) => a + r.count, 0))}
                          </td>
                          <td className="py-2.5 px-2 text-center text-rose-800">
                            {toPersianDigits(reportResult.primaryRows.reduce((a, r) => a + r.vacantCount, 0))}
                          </td>
                          <td className="py-2.5 px-2 text-center text-emerald-800">
                            {toPersianDigits(reportResult.primaryRows.reduce((a, r) => a + r.occupiedCount, 0))}
                          </td>
                          {reportResult.retirementTargetYears.map(yr => (
                            <td key={yr} className="py-2.5 px-2 text-center text-amber-950 bg-amber-100/60">
                              {toPersianDigits(
                                reportResult.primaryRows.reduce(
                                  (a, r) => a + (r.retireByYear[yr] || 0),
                                  0
                                )
                              )}
                            </td>
                          ))}
                          <td className="py-2.5 px-2 text-center text-amber-950 bg-amber-100">
                            {toPersianDigits(
                              reportResult.primaryRows.reduce((a, r) => a + r.retireTotal, 0)
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center text-rose-950 bg-rose-100">
                            {toPersianDigits(
                              reportResult.primaryRows.reduce((a, r) => a + r.vacantPlusRetire, 0)
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center text-rose-900">
                            {(() => {
                              const tot = reportResult.primaryRows.reduce((a, r) => a + r.count, 0);
                              const need = reportResult.primaryRows.reduce(
                                (a, r) => a + r.vacantPlusRetire,
                                0
                              );
                              return tot > 0
                                ? `${toPersianDigits(Math.round((need / tot) * 1000) / 10)}٪`
                                : '۰٪';
                            })()}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                {reportResult.primaryTruncatedCount > 0 && (
                  <p className="text-[10.5px] text-slate-500">
                    {toPersianDigits(reportResult.primaryTruncatedCount)} دسته دیگر با فراوانی کمتر در نمایش خلاصه شده است.
                  </p>
                )}
              </div>

              {/* Optional Cross-Tab Pivot Matrix */}
              {reportResult.pivot && (
                <div
                  ref={pivotTableRef}
                  data-export-managed="true"
                  className="xl:col-span-2 bg-white rounded-2xl border border-emerald-200/80 shadow-sm overflow-hidden"
                >
                  <div className="p-4 bg-emerald-50/50 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                      <Table2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        جدول تقاطعی: {reportResult.pivot.rowTitle} × {reportResult.pivot.colTitle}
                      </span>
                    </div>
                    <ExportActionsMenu
                      title={`ماتریس تقاطعی ${reportResult.pivot.rowTitle} × ${reportResult.pivot.colTitle}`}
                      subtitle={`مجموع: ${toPersianDigits(reportResult.pivot.grandTotal)} سمت`}
                      targetRef={pivotTableRef}
                      hasExcel
                      excelData={buildPivotExcelData(reportResult.pivot)}
                      size="xs"
                      align="left"
                    />
                  </div>
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                      <thead className="sticky top-0 z-20 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100 border-l border-slate-200 whitespace-nowrap min-w-[165px]">
                            {reportResult.pivot.rowTitle} \ {reportResult.pivot.colTitle}
                          </th>
                          {reportResult.pivot.colLabels.map((cl, ci) => (
                            <th key={ci} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                              {cl}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center whitespace-nowrap bg-emerald-50 text-emerald-950 border-r border-slate-200">
                            جمع کل
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportResult.pivot.rowLabels.map((rl, ri) => (
                          <tr key={ri} className="hover:bg-emerald-50/25">
                            <td className="py-2 px-3 font-semibold text-slate-800 sticky right-0 z-10 bg-white border-l border-slate-200/80 whitespace-nowrap">
                              {rl}
                            </td>
                            {reportResult.pivot!.values[ri].map((val, ci) => (
                              <td
                                key={ci}
                                className={`py-2 px-2 text-center whitespace-nowrap ${getHeatTone(
                                  val,
                                  reportResult.pivot!.maxCell
                                )}`}
                              >
                                {val > 0 ? toPersianDigits(val) : '—'}
                              </td>
                            ))}
                            <td className="py-2 px-3 text-center font-bold bg-slate-50 text-emerald-900 border-r border-slate-200/80 whitespace-nowrap">
                              {toPersianDigits(reportResult.pivot!.rowTotals[ri])}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 z-20 bg-slate-100 border-t border-slate-300/80 font-extrabold text-slate-900">
                        <tr>
                          <td className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100 border-l border-slate-200">
                            جمع کل
                          </td>
                          {reportResult.pivot.colTotals.map((t, ci) => (
                            <td key={ci} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                              {toPersianDigits(t)}
                            </td>
                          ))}
                          <td className="py-2.5 px-3 text-center bg-emerald-100 text-emerald-950 border-r border-slate-200 whitespace-nowrap">
                            {toPersianDigits(reportResult.pivot.grandTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Optional Extra Breakdown Table */}
              {activePlan.extraBreakdownDimension && reportResult.extraRows.length > 0 && (
                <div
                  ref={extraTableRef}
                  data-export-managed="true"
                  className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-800">
                      تحلیل تکمیلی بر اساس {SMART_REPORT_DIMENSION_LABELS[activePlan.extraBreakdownDimension]}
                    </h4>
                    <ExportActionsMenu
                      title={`تحلیل تکمیلی ${SMART_REPORT_DIMENSION_LABELS[activePlan.extraBreakdownDimension]}`}
                      targetRef={extraTableRef}
                      hasExcel
                      excelData={buildBreakdownExcelData(
                        SMART_REPORT_DIMENSION_LABELS[activePlan.extraBreakdownDimension],
                        reportResult.extraRows
                      )}
                      size="xs"
                      align="left"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 font-vazir-fd tabular-nums">
                    {reportResult.extraRows.map(row => (
                      <div
                        key={row.key}
                        className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2"
                      >
                        <div className="text-[11px] font-bold text-slate-800 truncate" title={row.label}>
                          {row.label}
                        </div>
                        <div className="flex items-baseline justify-between gap-1 mt-1">
                          <span className="text-sm font-extrabold text-slate-900">
                            {toPersianDigits(row.count)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {toPersianDigits(row.sharePct)}٪
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Positions Detail Table */}
              {(activePlan.includeSamplePositions || showAllDetails) && (
                <div
                  ref={detailTableRef}
                  data-export-managed="true"
                  className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="text-xs sm:text-sm font-bold text-slate-800">
                      فهرست سمت‌های منطبق ({toPersianDigits(filteredSamplePositions.length)} از{' '}
                      {toPersianDigits(reportResult.matchedCount)} سمت)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-52">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={detailSearch}
                          onChange={e => setDetailSearch(e.target.value)}
                          placeholder="جستجو در فهرست سمت‌ها..."
                          className="w-full pr-8 pl-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] outline-none focus:border-emerald-500"
                        />
                      </div>
                      <ExportActionsMenu
                        title={`فهرست سمت‌های ${activePlan.title}`}
                        subtitle={`کل سمت‌های منطبق: ${toPersianDigits(reportResult.matchedCount)} سمت`}
                        targetRef={detailTableRef}
                        hasExcel
                        excelData={buildPositionsExcelData(reportResult.totalMatchedPositions, todayJalali.year)}
                        size="xs"
                        align="left"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-right text-[11px] border-collapse font-vazir-fd tabular-nums">
                      <thead className="sticky top-0 bg-slate-100 font-bold text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-2.5 whitespace-nowrap">شماره سمت</th>
                          <th className="py-2 px-2.5">عنوان سمت</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">شرکت</th>
                          <th className="py-2 px-2.5">خانواده شغلی</th>
                          <th className="py-2 px-2 text-center whitespace-nowrap">پایه</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">وضعیت تصدی</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">استان</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredSamplePositions.map(p => (
                          <tr
                            key={p.id}
                            onClick={() => setDetailModalPosition(p)}
                            className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                          >
                            <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {toPersianDigits(p.positionNumber)}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-slate-800">{p.title}</td>
                            <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                              {COMPANIES[p.company]?.shortName || p.company}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-600">
                              {p.jobFamilyName || MISSING_DATA_LABEL}
                            </td>
                            <td className="py-1.5 px-2 text-center font-bold text-slate-700 whitespace-nowrap">
                              {normalizePositionGrade(p.grade)
                                ? formatPositionGrade(p.grade)
                                : NO_POSITION_GRADE_LABEL}
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  p.occupancyStatus === 'بلاتصدی'
                                    ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {p.occupancyStatus || MISSING_DATA_LABEL}
                              </span>
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                              {p.province || p.serviceProvince || MISSING_DATA_LABEL}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {reportResult.matchedCount > filteredSamplePositions.length && !detailSearch.trim() && (
                    <div className="flex items-center justify-between text-[10.5px] text-slate-500 pt-1">
                      <span>برای مشاهده جزئیات کامل سمت، روی ردیف کلیک کنید.</span>
                      {!showAllDetails && (
                        <button
                          type="button"
                          onClick={() => setShowAllDetails(true)}
                          className="font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          نمایش ردیف‌های بیشتر (تا ۲۵۰ مورد)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
