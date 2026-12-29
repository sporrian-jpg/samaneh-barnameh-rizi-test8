import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlignRight, BarChart3, Layers, TrendingUp, Users } from 'lucide-react';
import { CompanyCode } from '../types';
import { toPersianDigits } from '../utils/formatters';
import { ExportActionsMenu } from './ExportActionsMenu';

export type DistributionChartType = 'column' | 'bar' | 'line';

export interface SCurveCategoryItem {
  key: string;
  label: string;
  shortLabel?: string;
  count: number;
  color: string;
  secondaryPercent?: number;
  secondaryPercentLabel?: string;
  secondaryMeta?: string;
}

export interface SCurveCompanySeries {
  code: CompanyCode;
  name: string;
  shortName: string;
  total: number;
  items: SCurveCategoryItem[];
}

export interface SCurveOverlaySeries {
  label: string;
  color: string;
  total: number;
  items: SCurveCategoryItem[];
}

export interface SCurveSubView {
  id: string;
  label: string;
  chartTitle: string;
  unitLabel: string;
  standardOrderLabel: string;
  insightLabel: string;
  insightValue: string;
  emptyMessage?: string;
  total: number;
  items: SCurveCategoryItem[];
  companySeries?: SCurveCompanySeries[];
  overlaySeries?: SCurveOverlaySeries | null;
  defaultChartType?: DistributionChartType;
  includeZeroItems?: boolean;
  secondaryRateLabel?: string;
}

export interface DomainSCurveChartProps {
  scopeTitle: string;
  subViews: SCurveSubView[];
  selectedCompanyCode: 'ALL' | CompanyCode;
  hasSubsidiaryFilter: boolean;
  isCompanyScoped: boolean;
  hasCustomScopeFilter?: boolean;
  accentColor?: 'teal' | 'indigo' | 'purple' | 'emerald' | 'amber' | 'rose' | 'blue';
}

type SortMode = 'standard' | 'desc';

const COMPANY_SERIES_COLORS: Record<CompanyCode, string> = {
  HQ: '#e11d48',
  NIOC: '#0d9488',
  NIORDC: '#d97706',
  NIGC: '#2563eb',
  NPC: '#7c3aed',
  INDEP: '#0284c7'
};

const ACCENT_THEMES = {
  teal: {
    border: 'border-teal-200/90',
    iconBg: 'bg-teal-50 text-teal-700 border-teal-200',
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
    activeTab: 'bg-white text-teal-800 shadow-2xs border border-teal-200/70',
    stroke: '#0f766e',
    gradStart: '#0d9488',
    gradMid: '#14b8a6',
    insightBg: 'bg-teal-50/70 border-teal-200/80',
    insightText: 'text-teal-700',
    hoverRow: 'bg-teal-50/60',
    barHighlight: '#0d9488'
  },
  indigo: {
    border: 'border-indigo-200/90',
    iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    activeTab: 'bg-white text-indigo-800 shadow-2xs border border-indigo-200/70',
    stroke: '#4338ca',
    gradStart: '#4f46e5',
    gradMid: '#6366f1',
    insightBg: 'bg-indigo-50/70 border-indigo-200/80',
    insightText: 'text-indigo-700',
    hoverRow: 'bg-indigo-50/60',
    barHighlight: '#4f46e5'
  },
  purple: {
    border: 'border-purple-200/90',
    iconBg: 'bg-purple-50 text-purple-700 border-purple-200',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
    activeTab: 'bg-white text-purple-800 shadow-2xs border border-purple-200/70',
    stroke: '#7e22ce',
    gradStart: '#9333ea',
    gradMid: '#a855f7',
    insightBg: 'bg-purple-50/70 border-purple-200/80',
    insightText: 'text-purple-700',
    hoverRow: 'bg-purple-50/60',
    barHighlight: '#9333ea'
  },
  emerald: {
    border: 'border-emerald-200/90',
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    activeTab: 'bg-white text-emerald-800 shadow-2xs border border-emerald-200/70',
    stroke: '#047857',
    gradStart: '#059669',
    gradMid: '#10b981',
    insightBg: 'bg-emerald-50/70 border-emerald-200/80',
    insightText: 'text-emerald-700',
    hoverRow: 'bg-emerald-50/60',
    barHighlight: '#059669'
  },
  amber: {
    border: 'border-amber-200/90',
    iconBg: 'bg-amber-50 text-amber-700 border-amber-200',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    activeTab: 'bg-white text-amber-800 shadow-2xs border border-amber-200/70',
    stroke: '#b45309',
    gradStart: '#d97706',
    gradMid: '#f59e0b',
    insightBg: 'bg-amber-50/70 border-amber-200/80',
    insightText: 'text-amber-700',
    hoverRow: 'bg-amber-50/60',
    barHighlight: '#d97706'
  },
  rose: {
    border: 'border-rose-200/90',
    iconBg: 'bg-rose-50 text-rose-700 border-rose-200',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    activeTab: 'bg-white text-rose-800 shadow-2xs border border-rose-200/70',
    stroke: '#be123c',
    gradStart: '#e11d48',
    gradMid: '#f43f5e',
    insightBg: 'bg-rose-50/70 border-rose-200/80',
    insightText: 'text-rose-700',
    hoverRow: 'bg-rose-50/60',
    barHighlight: '#e11d48'
  },
  blue: {
    border: 'border-blue-200/90',
    iconBg: 'bg-blue-50 text-blue-700 border-blue-200',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
    activeTab: 'bg-white text-blue-800 shadow-2xs border border-blue-200/70',
    stroke: '#1d4ed8',
    gradStart: '#2563eb',
    gradMid: '#3b82f6',
    insightBg: 'bg-blue-50/70 border-blue-200/80',
    insightText: 'text-blue-700',
    hoverRow: 'bg-blue-50/60',
    barHighlight: '#2563eb'
  }
} as const;

interface ChartDatum {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
  percent: number;
  color: string;
  overlayCount?: number;
  overlayPercent?: number;
  secondaryPercent?: number;
  secondaryPercentLabel?: string;
  secondaryMeta?: string;
}

const CHART_TYPE_LABELS: Record<DistributionChartType, string> = {
  column: 'ستونی',
  bar: 'میله‌ای',
  line: 'خطی'
};

function sanitizeChartTitle(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/نمودار\s*S-Curve\s*/gi, 'نمودار ')
    .replace(/S-Curve/gi, '')
    .replace(/منحنی\s*S\s*/gi, '')
    .replace(/تجمعی/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || 'نمودار توزیع آماری';
}

function normalizeToLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function isTimeLikeItem(item: SCurveCategoryItem): boolean {
  const normalized = normalizeToLatinDigits(`${item.key} ${item.label} ${item.shortLabel || ''}`);
  return /(?:^|\D)(13\d{2}|14\d{2})(?:\D|$)/.test(normalized);
}

function isOrdinalLikeView(view: SCurveSubView): boolean {
  const text = `${view.id} ${view.label} ${view.chartTitle}`;
  return /سن|سابقه|سنوات|پایه|مقطع|تحصیل|مدت|سال|روند/.test(text);
}

function inferChartType(view: SCurveSubView): DistributionChartType {
  if (view.defaultChartType) return view.defaultChartType;

  const activeItems = view.items.filter(item => item.count > 0);
  const sample = activeItems.length > 0 ? activeItems : view.items;
  const text = `${view.id} ${view.label} ${view.chartTitle}`;

  // 1. Sequential / time-series -> line chart
  const yearMatches = sample.filter(isTimeLikeItem).length;
  const hasTimeKeyword = /سال بازنشستگی|روند|۱۰ سال|سالانه|۱۳۹۴|۱۴۰/.test(text);
  const hasAgeOrServiceBracket = /توزیع سنی|سنوات خدمت|سابقه خدمت/.test(text);

  if (
    (sample.length >= 3 && yearMatches / sample.length >= 0.6) ||
    (hasTimeKeyword && !/خانواده|پایه|مقطع|استان/.test(text)) ||
    hasAgeOrServiceBracket
  ) {
    return 'line';
  }

  // 2. Many categories or long Persian labels -> horizontal bar chart (never hides categories)
  const maxLabelLen = sample.reduce((max, item) => Math.max(max, item.label.length), 0);
  const avgLabelLen =
    sample.length > 0
      ? sample.reduce((sum, item) => sum + item.label.length, 0) / sample.length
      : 0;
  const hasLongCategoryKeyword =
    /خانواده|زیرخانواده|استان|کد سمت|شیوه|فرایند|درخواست|گروه نخبگی|مدت زمان|مسیر شغلی|ترکیب شرایط/.test(
      text
    );

  if (sample.length > 9 || avgLabelLen > 14 || maxLabelLen > 24 || (hasLongCategoryKeyword && sample.length > 5)) {
    return 'bar';
  }

  // 3. Compact discrete or ordinal categories -> vertical column chart
  return 'column';
}

function inferDefaultSortMode(view: SCurveSubView, chartType: DistributionChartType): SortMode {
  if (chartType === 'line') return 'standard';
  if (isOrdinalLikeView(view) && chartType === 'column') return 'standard';
  if (chartType === 'bar') return 'desc';
  return 'standard';
}

function buildNiceAxis(maxValue: number, tickCount = 4): { niceMax: number; ticks: number[] } {
  if (maxValue <= 0) {
    return { niceMax: 4, ticks: [0, 1, 2, 3, 4] };
  }
  const roughStep = maxValue / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;
  let niceNormalized = 1;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = niceNormalized * magnitude;
  const niceMax = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.round(v * 10) / 10);
  }
  return { niceMax, ticks };
}

function buildSmoothLinePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const n = points.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const dxi = points[i + 1].x - points[i].x;
    const dyi = points[i + 1].y - points[i].y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dxi !== 0 ? dyi / dxi : 0);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    tangents[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const alpha = tangents[i] / slopes[i];
      const beta = tangents[i + 1] / slopes[i];
      const norm = Math.hypot(alpha, beta);
      if (norm > 3) {
        const scale = 3 / norm;
        tangents[i] = scale * alpha * slopes[i];
        tangents[i + 1] = scale * beta * slopes[i];
      }
    }
  }

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const stepX = dx[i] / 3;
    path += ` C ${(points[i].x + stepX).toFixed(2)} ${(points[i].y + tangents[i] * stepX).toFixed(2)}, ${(points[i + 1].x - stepX).toFixed(2)} ${(points[i + 1].y - tangents[i + 1] * stepX).toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return path;
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export const DomainSCurveChart: React.FC<DomainSCurveChartProps> = ({
  scopeTitle,
  subViews,
  selectedCompanyCode,
  hasSubsidiaryFilter,
  isCompanyScoped,
  hasCustomScopeFilter = false,
  accentColor = 'teal'
}) => {
  const uid = useId().replace(/:/g, '');
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [activeSubViewId, setActiveSubViewId] = useState<string>(subViews[0]?.id || '');
  const [chartTypeOverride, setChartTypeOverride] = useState<DistributionChartType | null>(null);
  const [sortModeOverride, setSortModeOverride] = useState<SortMode | null>(null);
  const [metricMode, setMetricMode] = useState<'count' | 'rate'>('count');
  const [showCompanyComparison, setShowCompanyComparison] = useState<boolean>(false);
  const [showOverlaySeries, setShowOverlaySeries] = useState<boolean>(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const theme = ACCENT_THEMES[accentColor];

  const activeView = useMemo(() => {
    return subViews.find(sv => sv.id === activeSubViewId) || subViews[0];
  }, [subViews, activeSubViewId]);

  const inferredChartType = useMemo(
    () => (activeView ? inferChartType(activeView) : 'column'),
    [activeView]
  );

  const chartType: DistributionChartType = chartTypeOverride || inferredChartType;

  const inferredSortMode = useMemo(
    () => (activeView ? inferDefaultSortMode(activeView, chartType) : 'standard'),
    [activeView, chartType]
  );

  const sortMode: SortMode = sortModeOverride || inferredSortMode;

  useEffect(() => {
    setHoveredIdx(null);
  }, [activeView?.id, chartType, sortMode, showCompanyComparison]);

  const cleanTitle = useMemo(
    () => (activeView ? sanitizeChartTitle(activeView.chartTitle) : ''),
    [activeView]
  );

  const activeItems = useMemo(() => {
    if (!activeView) return [];
    if (activeView.includeZeroItems) {
      return activeView.items;
    }
    const overlayMap = new Map(
      (activeView.overlaySeries?.items || []).map(item => [item.key, item.count])
    );
    return activeView.items.filter(item => {
      if (item.count > 0) return true;
      if (showOverlaySeries && activeView.overlaySeries && (overlayMap.get(item.key) || 0) > 0) {
        return true;
      }
      return false;
    });
  }, [activeView, showOverlaySeries]);

  const hasSecondaryRate = useMemo(
    () => activeItems.some(item => item.secondaryPercent !== undefined),
    [activeItems]
  );

  const effectiveMetricMode: 'count' | 'rate' =
    hasSecondaryRate && metricMode === 'rate' && !showCompanyComparison ? 'rate' : 'count';

  const secondaryRateLabel = useMemo(() => {
    if (activeView?.secondaryRateLabel) return activeView.secondaryRateLabel;
    const found = activeItems.find(item => item.secondaryPercentLabel);
    return found?.secondaryPercentLabel || 'نرخ';
  }, [activeView, activeItems]);

  const orderedItems = useMemo(() => {
    if (sortMode === 'desc') {
      return [...activeItems].sort((a, b) => {
        if (effectiveMetricMode === 'rate') {
          return (b.secondaryPercent ?? -1) - (a.secondaryPercent ?? -1) || b.count - a.count;
        }
        return b.count - a.count;
      });
    }
    return activeItems;
  }, [activeItems, sortMode, effectiveMetricMode]);

  const effectiveTotal = useMemo(() => {
    if (!activeView) return 0;
    const sum = activeItems.reduce((acc, item) => acc + item.count, 0);
    return activeView.total > 0 ? activeView.total : sum;
  }, [activeView, activeItems]);

  const overlayEffectiveTotal = useMemo(() => {
    if (!activeView?.overlaySeries) return 0;
    const sum = activeView.overlaySeries.items.reduce((acc, item) => acc + item.count, 0);
    return activeView.overlaySeries.total > 0 ? activeView.overlaySeries.total : sum;
  }, [activeView]);

  const canCompareCompanies = Boolean(
    activeView &&
      !isCompanyScoped &&
      selectedCompanyCode === 'ALL' &&
      !hasSubsidiaryFilter &&
      !hasCustomScopeFilter &&
      activeView.companySeries &&
      activeView.companySeries.filter(c => c.total > 0).length > 1
  );

  const hasOverlay = Boolean(
    activeView?.overlaySeries &&
      activeView.overlaySeries.items.some(item => item.count > 0) &&
      !showCompanyComparison
  );

  const isCompanyComparisonActive = Boolean(showCompanyComparison && canCompareCompanies);

  const chartData: ChartDatum[] = useMemo(() => {
    const overlayMap = new Map(
      (activeView?.overlaySeries?.items || []).map(item => [item.key, item.count])
    );

    return orderedItems.map(item => {
      const pct = effectiveTotal > 0 ? (item.count / effectiveTotal) * 100 : 0;
      const ovCount = overlayMap.get(item.key) || 0;
      const ovPct = overlayEffectiveTotal > 0 ? (ovCount / overlayEffectiveTotal) * 100 : 0;
      return {
        key: item.key,
        label: item.label,
        shortLabel: item.shortLabel || item.label,
        count: item.count,
        percent: Math.round(pct * 10) / 10,
        color: item.color || theme.gradStart,
        overlayCount: activeView?.overlaySeries ? ovCount : undefined,
        overlayPercent: activeView?.overlaySeries ? Math.round(ovPct * 10) / 10 : undefined,
        secondaryPercent: item.secondaryPercent,
        secondaryPercentLabel: item.secondaryPercentLabel,
        secondaryMeta: item.secondaryMeta
      };
    });
  }, [orderedItems, effectiveTotal, overlayEffectiveTotal, activeView, theme.gradStart]);

  const companyComparisonSeries = useMemo(() => {
    if (!isCompanyComparisonActive || !activeView?.companySeries) return [];
    return activeView.companySeries
      .filter(comp => comp.total > 0)
      .map(comp => {
        const compMap = new Map(comp.items.map(i => [i.key, i.count]));
        const values = chartData.map(d => {
          const count = compMap.get(d.key) || 0;
          const pct = comp.total > 0 ? (count / comp.total) * 100 : 0;
          return { key: d.key, count, pct: Math.round(pct * 10) / 10 };
        });
        return {
          code: comp.code,
          shortName: comp.shortName,
          color: COMPANY_SERIES_COLORS[comp.code],
          total: comp.total,
          values
        };
      });
  }, [isCompanyComparisonActive, activeView, chartData]);

  const maxCount = useMemo(() => {
    if (effectiveMetricMode === 'rate') {
      let m = 0;
      for (const d of chartData) {
        if ((d.secondaryPercent || 0) > m) m = d.secondaryPercent || 0;
      }
      return Math.min(100, Math.max(10, Math.ceil(m / 10) * 10));
    }
    let m = 0;
    for (const d of chartData) {
      if (d.count > m) m = d.count;
      if (hasOverlay && showOverlaySeries && (d.overlayCount || 0) > m) {
        m = d.overlayCount || 0;
      }
    }
    return m;
  }, [chartData, hasOverlay, showOverlaySeries, effectiveMetricMode]);

  const maxCompanySharePct = useMemo(() => {
    let m = 0;
    for (const s of companyComparisonSeries) {
      for (const v of s.values) {
        if (v.pct > m) m = v.pct;
      }
    }
    return Math.max(10, Math.ceil(m / 10) * 10);
  }, [companyComparisonSeries]);

  const dominantItem = useMemo(() => {
    if (chartData.length === 0) return null;
    return [...chartData].sort((a, b) => b.count - a.count)[0];
  }, [chartData]);

  const avgPerCategory = useMemo(() => {
    if (chartData.length === 0) return 0;
    const sum = chartData.reduce((acc, d) => acc + d.count, 0);
    return Math.round((sum / chartData.length) * 10) / 10;
  }, [chartData]);

  const activeDatum = hoveredIdx !== null ? chartData[hoveredIdx] : null;

  if (!activeView) return null;

  const isOverlayDrawn = hasOverlay && showOverlaySeries && Boolean(activeView.overlaySeries);
  const countAxis = buildNiceAxis(maxCount, 4);
  const pctAxis = buildNiceAxis(maxCompanySharePct, 4);

  const ChartIcon =
    chartType === 'bar' ? AlignRight : chartType === 'line' ? TrendingUp : BarChart3;

  return (
    <div
      ref={chartContainerRef}
      data-export-managed="true"
      className={`bg-white rounded-2xl border ${theme.border} p-4 sm:p-5 shadow-xs space-y-4`}
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBg}`}
          >
            <ChartIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <span>{cleanTitle}</span>
              <span
                className={`text-[11px] font-vazir-fd tabular-nums px-2 py-0.5 rounded-md border font-bold ${theme.badge}`}
              >
                {toPersianDigits(effectiveTotal)} {activeView.unitLabel}
              </span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              محدوده نمایش: <strong className="text-slate-700">{scopeTitle}</strong> —{' '}
              {isCompanyComparisonActive
                ? 'مقایسه سهم درصدی شرکت‌های اصلی در هر دسته (غیرتجمعی)'
                : `نمایش ${CHART_TYPE_LABELS[chartType]} تعداد و سهم هر دسته`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasOverlay && activeView.overlaySeries && (
            <button
              type="button"
              onClick={() => setShowOverlaySeries(prev => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showOverlaySeries
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeView.overlaySeries.color }}
              />
              <span>مقایسه با {activeView.overlaySeries.label}</span>
            </button>
          )}

          {canCompareCompanies && (
            <button
              type="button"
              onClick={() => setShowCompanyComparison(prev => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showCompanyComparison
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>مقایسه شرکت‌های اصلی</span>
            </button>
          )}

          {hasSecondaryRate && !showCompanyComparison && (
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setMetricMode('count')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  effectiveMetricMode === 'count' ? theme.activeTab : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تعداد
              </button>
              <button
                type="button"
                onClick={() => setMetricMode('rate')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  effectiveMetricMode === 'rate' ? theme.activeTab : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {secondaryRateLabel} (٪)
              </button>
            </div>
          )}

          {/* Chart Type Switcher */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                { id: 'column', label: 'ستونی', Icon: BarChart3 },
                { id: 'bar', label: 'میله‌ای', Icon: AlignRight },
                { id: 'line', label: 'خطی', Icon: TrendingUp }
              ] as const
            ).map(opt => {
              const active = chartType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartTypeOverride(opt.id)}
                  title={`نمایش نمودار ${opt.label}`}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    active ? theme.activeTab : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <opt.Icon className="w-3 h-3" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Sort Switcher */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setSortModeOverride('desc')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                sortMode === 'desc' ? theme.activeTab : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              نزولی
            </button>
            <button
              type="button"
              onClick={() => setSortModeOverride('standard')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                sortMode === 'standard' ? theme.activeTab : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {activeView.standardOrderLabel}
            </button>
          </div>

          <ExportActionsMenu
            title={cleanTitle}
            subtitle={`محدوده: ${scopeTitle}`}
            targetRef={chartContainerRef}
            preferChart
            chartLegend={chartData.map(d => ({
              label: d.label,
              value:
                d.secondaryPercent !== undefined
                  ? `${toPersianDigits(d.count)} (${secondaryRateLabel}: ${toPersianDigits(d.secondaryPercent)}٪)`
                  : `${toPersianDigits(d.count)} (${toPersianDigits(d.percent)}٪)`,
              color: d.color
            }))}
            hasExcel={chartData.length > 0}
            excelData={{
              headers: [
                'دسته',
                `تعداد (${activeView.unitLabel})`,
                'سهم از کل (٪)',
                ...(hasSecondaryRate ? [`${secondaryRateLabel} (٪)`, 'مقایسه درون‌دسته'] : []),
                ...(isOverlayDrawn && activeView.overlaySeries
                  ? [activeView.overlaySeries.label, `سهم ${activeView.overlaySeries.label} (٪)`]
                  : [])
              ],
              rows: chartData.map(d => [
                d.label,
                toPersianDigits(d.count),
                `${toPersianDigits(d.percent)}٪`,
                ...(hasSecondaryRate
                  ? [
                      d.secondaryPercent !== undefined ? `${toPersianDigits(d.secondaryPercent)}٪` : '—',
                      d.secondaryMeta || '—'
                    ]
                  : []),
                ...(isOverlayDrawn && activeView.overlaySeries
                  ? [
                      toPersianDigits(d.overlayCount || 0),
                      `${toPersianDigits(d.overlayPercent || 0)}٪`
                    ]
                  : [])
              ])
            }}
            size="xs"
            variant="light"
          />
        </div>
      </div>

      {/* Sub-view switcher when section has multiple analytical dimensions */}
      {subViews.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-50/90 p-2 rounded-xl border border-slate-200/80">
          <span className="text-[11px] font-bold text-slate-500 px-1.5">نمایش نمودار بر اساس:</span>
          {subViews.map(sv => {
            const isActive = sv.id === activeView.id;
            const svType = inferChartType(sv);
            const SvIcon =
              svType === 'bar' ? AlignRight : svType === 'line' ? TrendingUp : BarChart3;
            return (
              <button
                key={sv.id}
                type="button"
                onClick={() => {
                  setActiveSubViewId(sv.id);
                  setChartTypeOverride(null);
                  setSortModeOverride(null);
                  setMetricMode('count');
                  setHoveredIdx(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <SvIcon className="w-3 h-3 opacity-80" />
                <span>{sv.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {chartData.length === 0 ? (
        <div className="bg-slate-50 rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
          {activeView.emptyMessage || 'در این محدوده سازمانی، داده‌ای برای ترسیم نمودار ثبت نشده است.'}
        </div>
      ) : (
        <>
          {/* Dynamic Hover / Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/90 rounded-xl border border-slate-200/70 px-3.5 py-2 min-h-[42px] text-[11px]">
            {activeDatum ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-vazir-fd tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeDatum.color }}
                  />
                  {activeDatum.label}
                </span>
                <span className="text-slate-700">
                  تعداد: <strong className="text-slate-950 font-bold">{toPersianDigits(activeDatum.count)} {activeView.unitLabel}</strong>
                </span>
                <span className={`font-bold px-2 py-0.5 rounded border ${theme.badge}`}>
                  سهم از کل: {toPersianDigits(activeDatum.percent)}٪
                </span>
                {activeDatum.secondaryPercent !== undefined && (
                  <span className="font-bold px-2 py-0.5 rounded border bg-rose-50 text-rose-800 border-rose-200">
                    {activeDatum.secondaryPercentLabel || secondaryRateLabel}: {toPersianDigits(activeDatum.secondaryPercent)}٪
                    {activeDatum.secondaryMeta ? ` (${activeDatum.secondaryMeta})` : ''}
                  </span>
                )}
                {isOverlayDrawn && activeView.overlaySeries && (
                  <span className="font-semibold text-slate-700">
                    {activeView.overlaySeries.label}:{' '}
                    <strong className="text-slate-900">
                      {toPersianDigits(activeDatum.overlayCount || 0)}
                    </strong>{' '}
                    ({toPersianDigits(activeDatum.overlayPercent || 0)}٪)
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between w-full gap-2 text-slate-500">
                <span>
                  {isCompanyComparisonActive
                    ? 'برای مشاهده جزئیات سهم هر شرکت در هر دسته، نشانگر را روی نقاط یا محورها ببرید.'
                    : `برای مشاهده جزئیات دقیق هر دسته (${toPersianDigits(chartData.length)} دسته)، نشانگر را روی نمودار ببرید.`}
                </span>
                <div className="flex items-center gap-3 text-[10.5px] font-semibold">
                  {isCompanyComparisonActive ? (
                    <span className="inline-flex items-center gap-1.5 text-slate-700">
                      <TrendingUp className="w-3.5 h-3.5" style={{ color: theme.stroke }} />
                      <span>مقایسه سهم هر شرکت (٪)</span>
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <span
                          className="w-3 h-2.5 rounded-xs inline-block"
                          style={{ backgroundColor: theme.gradStart }}
                        />
                        <span>مقدار اصلی ({activeView.unitLabel})</span>
                      </span>
                      {isOverlayDrawn && activeView.overlaySeries && (
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <span
                            className="w-3 h-2.5 rounded-xs inline-block"
                            style={{ backgroundColor: activeView.overlaySeries.color }}
                          />
                          <span>{activeView.overlaySeries.label}</span>
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Chart Canvas */}
          <div className="overflow-x-auto pb-1">
            {isCompanyComparisonActive ? (
              /* Multi-line Company Comparison (non-cumulative share % per category) */
              (() => {
                const count = chartData.length;
                const svgW = Math.max(820, count * 92 + 120);
                const svgH = 340;
                const padL = 62;
                const padR = 36;
                const padT = 30;
                const padB = count > 8 ? 86 : 64;
                const plotW = svgW - padL - padR;
                const plotH = svgH - padT - padB;
                const xFor = (idx: number) =>
                  count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
                const yForPct = (pct: number) =>
                  padT + plotH - (pct / (pctAxis.niceMax || 1)) * plotH;

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[680px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label={`${cleanTitle} - مقایسه شرکت‌های اصلی`}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {pctAxis.ticks.map(tick => {
                      const y = yForPct(tick);
                      return (
                        <g key={tick}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                            strokeWidth={tick === 0 ? 1.4 : 1}
                            strokeDasharray={tick === 0 ? undefined : '4 4'}
                          />
                          <text
                            x={padL - 10}
                            y={y + 4}
                            textAnchor="start"
                            direction="ltr"
                            className="fill-slate-500 text-[10px] font-semibold"
                          >
                            {toPersianDigits(Math.round(tick))}٪
                          </text>
                        </g>
                      );
                    })}

                    {/* Hover guide */}
                    {hoveredIdx !== null && (
                      <line
                        x1={xFor(hoveredIdx)}
                        y1={padT}
                        x2={xFor(hoveredIdx)}
                        y2={padT + plotH}
                        stroke="#94a3b8"
                        strokeWidth={1.2}
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* Company lines */}
                    {companyComparisonSeries.map(series => {
                      const pts = series.values.map((v, i) => ({ x: xFor(i), y: yForPct(v.pct) }));
                      return (
                        <g key={series.code}>
                          <path
                            d={buildSmoothLinePath(pts)}
                            fill="none"
                            stroke={series.color}
                            strokeWidth={2.4}
                            strokeLinecap="round"
                            strokeOpacity={0.9}
                          />
                          {pts.map((pt, i) => (
                            <circle
                              key={series.values[i].key}
                              cx={pt.x}
                              cy={pt.y}
                              r={hoveredIdx === i ? 5 : 3.2}
                              fill={series.color}
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                          ))}
                        </g>
                      );
                    })}

                    {/* X-axis labels & hover hit zones */}
                    {chartData.map((d, idx) => {
                      const x = xFor(idx);
                      const slotW = count > 1 ? plotW / (count - 1) : plotW;
                      const rotate = count > 8 || d.shortLabel.length > 12;
                      return (
                        <g
                          key={d.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x - slotW / 2}
                            y={padT}
                            width={slotW}
                            height={plotH + padB}
                            fill="transparent"
                          />
                          <text
                            x={x}
                            y={padT + plotH + 18}
                            textAnchor={rotate ? 'end' : 'middle'}
                            transform={rotate ? `rotate(-28 ${x} ${padT + plotH + 18})` : undefined}
                            className={`text-[10.5px] font-semibold ${
                              hoveredIdx === idx ? 'fill-slate-950 font-bold' : 'fill-slate-600'
                            }`}
                          >
                            {truncateText(d.shortLabel, rotate ? 18 : 15)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : chartType === 'bar' ? (
              /* Horizontal Bar Chart — shows ALL items cleanly with full Persian labels */
              (() => {
                const showOverlayBar = isOverlayDrawn && effectiveMetricMode === 'count';
                const rowH = showOverlayBar ? 48 : 34;
                const padT = 18;
                const padB = 34;
                const labelColW = 225;
                const valueColW = hasSecondaryRate ? 196 : 148;
                const svgW = 900;
                const trackX = valueColW;
                const trackW = svgW - labelColW - valueColW - 18;
                const svgH = padT + chartData.length * rowH + padB;
                const labelX = svgW - 12;
                const maxBarVal = countAxis.niceMax || 1;

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[680px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label={cleanTitle}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {/* Vertical Gridlines (right = 0, left = max) */}
                    {countAxis.ticks.map(tick => {
                      const gx = trackX + trackW - (tick / maxBarVal) * trackW;
                      return (
                        <g key={tick}>
                          <line
                            x1={gx}
                            y1={padT - 4}
                            x2={gx}
                            y2={svgH - padB + 4}
                            stroke={tick === 0 ? '#cbd5e1' : '#f1f5f9'}
                            strokeWidth={tick === 0 ? 1.4 : 1}
                          />
                          <text
                            x={gx}
                            y={svgH - 12}
                            textAnchor="middle"
                            className="fill-slate-400 text-[9.5px] font-semibold"
                          >
                            {effectiveMetricMode === 'rate'
                              ? `${toPersianDigits(Math.round(tick))}٪`
                              : toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {chartData.map((d, idx) => {
                      const rowTop = padT + idx * rowH;
                      const isHovered = hoveredIdx === idx;
                      const primaryValue =
                        effectiveMetricMode === 'rate' ? d.secondaryPercent || 0 : d.count;
                      const barW = Math.max(primaryValue > 0 ? 3 : 0, (primaryValue / maxBarVal) * trackW);
                      const barX = trackX + trackW - barW;
                      const barH = showOverlayBar ? 14 : 20;
                      const barY = rowTop + 7;

                      const ovCount = d.overlayCount || 0;
                      const ovW = Math.max(ovCount > 0 ? 3 : 0, (ovCount / maxBarVal) * trackW);
                      const ovX = trackX + trackW - ovW;
                      const ovY = rowTop + 24;

                      return (
                        <g
                          key={d.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <title>
                            {d.secondaryPercent !== undefined
                              ? `${d.label}: ${toPersianDigits(d.count)} ${activeView.unitLabel} — ${d.secondaryPercentLabel || secondaryRateLabel}: ${toPersianDigits(d.secondaryPercent)}٪${d.secondaryMeta ? ` (${d.secondaryMeta})` : ''}`
                              : `${d.label}: ${toPersianDigits(d.count)} ${activeView.unitLabel} (${toPersianDigits(d.percent)}٪)`}
                          </title>

                          {/* Subtle row highlight */}
                          <rect
                            x={4}
                            y={rowTop + 2}
                            width={svgW - 8}
                            height={rowH - 4}
                            rx={8}
                            fill={isHovered ? '#f1f5f9' : idx % 2 === 1 ? '#fafbfc' : 'transparent'}
                          />

                          {/* Background track */}
                          <rect
                            x={trackX}
                            y={barY}
                            width={trackW}
                            height={barH}
                            rx={5}
                            fill="#f1f5f9"
                            opacity={0.75}
                          />

                          {/* Primary horizontal bar (grows right -> left) */}
                          <rect
                            x={barX}
                            y={barY}
                            width={barW}
                            height={barH}
                            rx={5}
                            fill={d.color || theme.gradStart}
                            opacity={hoveredIdx === null || isHovered ? 0.94 : 0.45}
                            className="transition-opacity duration-150"
                          />

                          {/* Overlay horizontal bar when enabled */}
                          {showOverlayBar && activeView.overlaySeries && (
                            <>
                              <rect
                                x={trackX}
                                y={ovY}
                                width={trackW}
                                height={12}
                                rx={4}
                                fill="#f1f5f9"
                                opacity={0.5}
                              />
                              <rect
                                x={ovX}
                                y={ovY}
                                width={ovW}
                                height={12}
                                rx={4}
                                fill={activeView.overlaySeries.color}
                                opacity={hoveredIdx === null || isHovered ? 0.85 : 0.35}
                                className="transition-opacity duration-150"
                              />
                            </>
                          )}

                          {/* Full Category Label on right */}
                          <text
                            x={labelX}
                            y={showOverlayBar ? rowTop + 22 : rowTop + 21}
                            textAnchor="start"
                            className={`text-[11px] ${
                              isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-700 font-semibold'
                            }`}
                          >
                            {truncateText(d.label, 34)}
                          </text>

                          {/* Exact count + share % or within-family vacancy % on left */}
                          <text
                            x={trackX - 10}
                            y={showOverlayBar ? rowTop + 18 : rowTop + 21}
                            textAnchor="end"
                            className={`text-[10.5px] ${
                              isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-800 font-bold'
                            }`}
                          >
                            {effectiveMetricMode === 'rate' && d.secondaryPercent !== undefined
                              ? `${toPersianDigits(d.secondaryPercent)}٪${d.secondaryMeta ? ` (${d.secondaryMeta})` : ` (${toPersianDigits(d.count)})`}`
                              : d.secondaryPercent !== undefined
                              ? `${toPersianDigits(d.count)} — ${d.secondaryPercentLabel || secondaryRateLabel}: ${toPersianDigits(d.secondaryPercent)}٪`
                              : `${toPersianDigits(d.count)} (${toPersianDigits(d.percent)}٪)`}
                          </text>

                          {showOverlayBar && activeView.overlaySeries && (
                            <text
                              x={trackX - 10}
                              y={rowTop + 34}
                              textAnchor="end"
                              className="fill-slate-500 text-[9.5px] font-semibold"
                            >
                              {toPersianDigits(ovCount)} ({toPersianDigits(d.overlayPercent || 0)}٪)
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : chartType === 'line' ? (
              /* Non-cumulative Smooth Line Chart */
              (() => {
                const count = chartData.length;
                const svgW = Math.max(820, count * 84 + 120);
                const svgH = 336;
                const padL = 62;
                const padR = 38;
                const padT = 36;
                const padB = count > 9 ? 82 : 58;
                const plotW = svgW - padL - padR;
                const plotH = svgH - padT - padB;
                const maxLineVal = countAxis.niceMax || 1;
                const xFor = (idx: number) =>
                  count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
                const yFor = (val: number) => padT + plotH - (val / maxLineVal) * plotH;

                const showOverlayLine = isOverlayDrawn && effectiveMetricMode === 'count';
                const mainLinePts = chartData.map((d, i) => ({
                  x: xFor(i),
                  y: yFor(effectiveMetricMode === 'rate' ? d.secondaryPercent || 0 : d.count)
                }));
                const mainPath = buildSmoothLinePath(mainLinePts);
                const areaPath =
                  mainLinePts.length > 1
                    ? `${mainPath} L ${mainLinePts[mainLinePts.length - 1].x.toFixed(2)} ${(padT + plotH).toFixed(2)} L ${mainLinePts[0].x.toFixed(2)} ${(padT + plotH).toFixed(2)} Z`
                    : '';

                const overlayPts =
                  showOverlayLine && activeView.overlaySeries
                    ? chartData.map((d, i) => ({ x: xFor(i), y: yFor(d.overlayCount || 0) }))
                    : [];
                const overlayPath = overlayPts.length > 0 ? buildSmoothLinePath(overlayPts) : '';

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[660px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label={cleanTitle}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <defs>
                      <linearGradient id={`line-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={theme.gradStart} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={theme.gradMid} stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Gridlines & Y-Axis Ticks (raw counts) */}
                    {countAxis.ticks.map(tick => {
                      const y = yFor(tick);
                      return (
                        <g key={tick}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                            strokeWidth={tick === 0 ? 1.5 : 1}
                            strokeDasharray={tick === 0 ? undefined : '4 4'}
                          />
                          <text
                            x={padL - 10}
                            y={y + 4}
                            textAnchor="start"
                            direction="ltr"
                            className="fill-slate-500 text-[10px] font-semibold"
                          >
                            {effectiveMetricMode === 'rate'
                              ? `${toPersianDigits(Math.round(tick))}٪`
                              : toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {/* Subtle Area Fill */}
                    {areaPath && <path d={areaPath} fill={`url(#line-area-${uid})`} />}

                    {/* Overlay Line */}
                    {overlayPath && activeView.overlaySeries && (
                      <path
                        d={overlayPath}
                        fill="none"
                        stroke={activeView.overlaySeries.color}
                        strokeWidth={2.4}
                        strokeDasharray="6 4"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Main Line */}
                    <path
                      d={mainPath}
                      fill="none"
                      stroke={theme.stroke}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />

                    {/* Hover Guide Line */}
                    {hoveredIdx !== null && (
                      <line
                        x1={xFor(hoveredIdx)}
                        y1={padT}
                        x2={xFor(hoveredIdx)}
                        y2={padT + plotH}
                        stroke="#94a3b8"
                        strokeWidth={1.2}
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* Points, labels & X-axis ticks */}
                    {chartData.map((d, idx) => {
                      const pt = mainLinePts[idx];
                      const isHovered = hoveredIdx === idx;
                      const slotW = count > 1 ? plotW / (count - 1) : plotW;
                      const rotate = count > 9 || d.shortLabel.length > 11;
                      const showValue = count <= 16 || isHovered || idx % 2 === 0;

                      return (
                        <g
                          key={d.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <title>
                            {`${d.label}: ${toPersianDigits(d.count)} ${activeView.unitLabel} (${toPersianDigits(d.percent)}٪)`}
                          </title>

                          <rect
                            x={pt.x - slotW / 2}
                            y={padT - 12}
                            width={slotW}
                            height={plotH + padB + 12}
                            fill="transparent"
                          />

                          {isOverlayDrawn && activeView.overlaySeries && overlayPts[idx] && (
                            <circle
                              cx={overlayPts[idx].x}
                              cy={overlayPts[idx].y}
                              r={isHovered ? 5 : 3.5}
                              fill={activeView.overlaySeries.color}
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                          )}

                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isHovered ? 6.5 : 4.5}
                            fill={theme.gradStart}
                            stroke="#ffffff"
                            strokeWidth={2}
                          />

                          {showValue && (
                            <text
                              x={pt.x}
                              y={pt.y - 11}
                              textAnchor="middle"
                              className={`text-[10px] font-bold ${
                                isHovered ? 'fill-slate-950 text-[11px]' : 'fill-slate-700'
                              }`}
                            >
                              {effectiveMetricMode === 'rate' && d.secondaryPercent !== undefined
                                ? `${toPersianDigits(d.secondaryPercent)}٪`
                                : toPersianDigits(d.count)}
                            </text>
                          )}

                          <text
                            x={pt.x}
                            y={padT + plotH + 19}
                            textAnchor={rotate ? 'end' : 'middle'}
                            transform={rotate ? `rotate(-28 ${pt.x} ${padT + plotH + 19})` : undefined}
                            className={`text-[10.5px] font-semibold ${
                              isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-600'
                            }`}
                          >
                            {truncateText(d.shortLabel, rotate ? 18 : 14)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : (
              /* Vertical Column Chart (default for compact / ordinal categories) */
              (() => {
                const count = chartData.length;
                const svgW = Math.max(760, count * 84 + 110);
                const svgH = 336;
                const padL = 62;
                const padR = 26;
                const padT = 38;
                const padB = count > 8 ? 82 : 58;
                const plotW = svgW - padL - padR;
                const plotH = svgH - padT - padB;
                const slotW = plotW / count;
                const maxColVal = countAxis.niceMax || 1;
                const yFor = (val: number) => padT + plotH - (val / maxColVal) * plotH;

                const singleBarW = Math.min(54, Math.max(18, slotW * 0.56));
                const groupedBarW = Math.min(28, Math.max(10, slotW * 0.34));

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[620px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label={cleanTitle}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {/* Horizontal Gridlines & Y-Axis Ticks */}
                    {countAxis.ticks.map(tick => {
                      const y = yFor(tick);
                      return (
                        <g key={tick}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                            strokeWidth={tick === 0 ? 1.5 : 1}
                            strokeDasharray={tick === 0 ? undefined : '4 4'}
                          />
                          <text
                            x={padL - 10}
                            y={y + 4}
                            textAnchor="start"
                            direction="ltr"
                            className="fill-slate-500 text-[10px] font-semibold"
                          >
                            {effectiveMetricMode === 'rate'
                              ? `${toPersianDigits(Math.round(tick))}٪`
                              : toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {chartData.map((d, idx) => {
                      // Lay out columns naturally right-to-left
                      const centerX = svgW - padR - idx * slotW - slotW / 2;
                      const isHovered = hoveredIdx === idx;
                      const showOverlayCol = isOverlayDrawn && effectiveMetricMode === 'count';
                      const primaryValue =
                        effectiveMetricMode === 'rate' ? d.secondaryPercent || 0 : d.count;
                      const barH = Math.max(primaryValue > 0 ? 3 : 0, (primaryValue / maxColVal) * plotH);
                      const barY = padT + plotH - barH;
                      const ovCount = d.overlayCount || 0;
                      const ovH = Math.max(ovCount > 0 ? 3 : 0, (ovCount / maxColVal) * plotH);
                      const ovY = padT + plotH - ovH;

                      const rotate = count > 8 || d.shortLabel.length > 12;

                      return (
                        <g
                          key={d.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <title>
                            {d.secondaryPercent !== undefined
                              ? `${d.label}: ${toPersianDigits(d.count)} ${activeView.unitLabel} — ${d.secondaryPercentLabel || secondaryRateLabel}: ${toPersianDigits(d.secondaryPercent)}٪${d.secondaryMeta ? ` (${d.secondaryMeta})` : ''}`
                              : `${d.label}: ${toPersianDigits(d.count)} ${activeView.unitLabel} (${toPersianDigits(d.percent)}٪)`}
                          </title>

                          {/* Subtle hover column band */}
                          <rect
                            x={centerX - slotW / 2 + 2}
                            y={padT - 8}
                            width={slotW - 4}
                            height={plotH + 10}
                            rx={8}
                            fill={isHovered ? '#f1f5f9' : 'transparent'}
                          />

                          {showOverlayCol && activeView.overlaySeries ? (
                            <>
                              {/* Primary column (right side of pair) */}
                              <rect
                                x={centerX + 2}
                                y={barY}
                                width={groupedBarW}
                                height={barH}
                                rx={5}
                                fill={d.color || theme.gradStart}
                                opacity={hoveredIdx === null || isHovered ? 0.94 : 0.45}
                              />
                              <text
                                x={centerX + 2 + groupedBarW / 2}
                                y={barY - 6}
                                textAnchor="middle"
                                className="fill-slate-800 text-[9.5px] font-bold"
                              >
                                {toPersianDigits(d.count)}
                              </text>

                              {/* Overlay column (left side of pair) */}
                              <rect
                                x={centerX - 2 - groupedBarW}
                                y={ovY}
                                width={groupedBarW}
                                height={ovH}
                                rx={5}
                                fill={activeView.overlaySeries.color}
                                opacity={hoveredIdx === null || isHovered ? 0.85 : 0.35}
                              />
                              <text
                                x={centerX - 2 - groupedBarW / 2}
                                y={ovY - 6}
                                textAnchor="middle"
                                className="fill-slate-500 text-[9.5px] font-bold"
                              >
                                {toPersianDigits(ovCount)}
                              </text>
                            </>
                          ) : (
                            <>
                              <rect
                                x={centerX - singleBarW / 2}
                                y={barY}
                                width={singleBarW}
                                height={barH}
                                rx={6}
                                fill={d.color || theme.gradStart}
                                opacity={hoveredIdx === null || isHovered ? 0.93 : 0.45}
                                className="transition-opacity duration-150"
                              />
                              <text
                                x={centerX}
                                y={barY - 17}
                                textAnchor="middle"
                                className={`text-[10.5px] font-bold ${
                                  isHovered ? 'fill-slate-950' : 'fill-slate-800'
                                }`}
                              >
                                {effectiveMetricMode === 'rate' && d.secondaryPercent !== undefined
                                  ? `${toPersianDigits(d.secondaryPercent)}٪`
                                  : toPersianDigits(d.count)}
                              </text>
                              <text
                                x={centerX}
                                y={barY - 5}
                                textAnchor="middle"
                                className="fill-slate-500 text-[9.5px] font-semibold"
                              >
                                {effectiveMetricMode === 'rate'
                                  ? `(${toPersianDigits(d.count)})`
                                  : d.secondaryPercent !== undefined
                                  ? `(${toPersianDigits(d.secondaryPercent)}٪)`
                                  : `(${toPersianDigits(d.percent)}٪)`}
                              </text>
                            </>
                          )}

                          {/* Category Label */}
                          <text
                            x={centerX}
                            y={padT + plotH + 19}
                            textAnchor={rotate ? 'end' : 'middle'}
                            transform={rotate ? `rotate(-26 ${centerX} ${padT + plotH + 19})` : undefined}
                            className={`text-[10.5px] font-semibold ${
                              isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-600'
                            }`}
                          >
                            {truncateText(d.shortLabel, rotate ? 18 : 15)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            )}
          </div>

          {/* Company Comparison Legend */}
          {isCompanyComparisonActive && companyComparisonSeries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-bold text-slate-600 ml-1">شرکت‌های اصلی:</span>
              {companyComparisonSeries.map(series => (
                <span
                  key={series.code}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-50 border border-slate-200 text-slate-700 font-vazir-fd"
                >
                  <span
                    className="w-3 h-1 rounded-full shrink-0"
                    style={{ backgroundColor: series.color }}
                  />
                  <span>{series.shortName}</span>
                  <span className="text-slate-400">({toPersianDigits(series.total)})</span>
                </span>
              ))}
            </div>
          )}

          {/* Key Summary Insight Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            {dominantItem && (
              <div className={`${theme.insightBg} border rounded-xl p-3 flex items-center gap-2.5`}>
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
                  <BarChart3 className={`w-4 h-4 ${theme.insightText}`} />
                </div>
                <div className="min-w-0 font-vazir-fd tabular-nums">
                  <div className={`text-[10px] font-semibold ${theme.insightText}`}>
                    {effectiveMetricMode === 'rate' ? `بیشترین ${secondaryRateLabel}` : 'بیشترین فراوانی'}
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {dominantItem.secondaryPercent !== undefined
                      ? `${dominantItem.label} — ${toPersianDigits(dominantItem.count)} (${toPersianDigits(dominantItem.secondaryPercent)}٪)`
                      : `${dominantItem.label} — ${toPersianDigits(dominantItem.count)} (${toPersianDigits(dominantItem.percent)}٪)`}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-3 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0 font-vazir-fd tabular-nums">
                <div className="text-[10px] font-semibold text-slate-600">
                  میانگین هر دسته ({toPersianDigits(chartData.length)} دسته فعال)
                </div>
                <div className="text-xs font-bold text-slate-900 truncate">
                  {toPersianDigits(avgPerCategory)} {activeView.unitLabel}
                </div>
              </div>
            </div>

            <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-3 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="min-w-0 font-vazir-fd tabular-nums">
                <div className="text-[10px] font-semibold text-sky-800">{activeView.insightLabel}</div>
                <div className="text-xs font-bold text-slate-900 truncate">{activeView.insightValue}</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
