import React, { useId, useMemo, useRef, useState } from 'react';
import { AlignRight, BarChart3, Layers, TrendingUp, Users } from 'lucide-react';
import { CompanyCode, EMPLOYMENT_TYPES, EmploymentType } from '../types';
import { toPersianDigits } from '../utils/formatters';
import { ExportActionsMenu } from './ExportActionsMenu';

export interface EmploymentTypeCountItem {
  type: EmploymentType | (string & {});
  count: number;
}

export interface CompanyEmploymentBreakdown {
  code: CompanyCode;
  name: string;
  shortName: string;
  occupied: number;
  employmentTypes: EmploymentTypeCountItem[];
}

export interface SubsidiaryEmploymentBreakdown {
  name: string;
  occupied: number;
  employmentTypes: EmploymentTypeCountItem[];
}

interface EmploymentTypeSCurveChartProps {
  companyBreakdowns: CompanyEmploymentBreakdown[];
  selectedCompanyCode: 'ALL' | CompanyCode;
  selectedSubsidiary: SubsidiaryEmploymentBreakdown | null;
  isCompanyScoped: boolean;
  customScope?: {
    title: string;
    occupied: number;
    employmentTypes: EmploymentTypeCountItem[];
  } | null;
}

type ChartType = 'column' | 'bar' | 'line';
type SortMode = 'desc' | 'standard';

const EMPLOYMENT_TYPE_COLORS: Record<string, string> = {
  'رسمی': '#0f766e',
  'پیمانی': '#0284c7',
  'کارگر (رسمی)': '#059669',
  'قرارداد مدت معین': '#6366f1',
  'قرارداد مدت موقت': '#d97706',
  'پیمانکاری': '#64748b'
};

const EXTRA_EMPLOYMENT_COLORS = [
  '#0891b2',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#16a34a',
  '#2563eb',
  '#ca8a04',
  '#9333ea'
];

function getEmploymentTypeColor(type: string, fallbackIndex = 0): string {
  return (
    EMPLOYMENT_TYPE_COLORS[type] ||
    EXTRA_EMPLOYMENT_COLORS[fallbackIndex % EXTRA_EMPLOYMENT_COLORS.length]
  );
}

const COMPANY_SERIES_COLORS: Record<CompanyCode, string> = {
  HQ: '#e11d48',
  NIOC: '#0d9488',
  NIORDC: '#d97706',
  NIGC: '#2563eb',
  NPC: '#7c3aed',
  INDEP: '#0284c7'
};

function buildNiceAxis(maxValue: number, tickCount = 4): { niceMax: number; ticks: number[] } {
  if (maxValue <= 0) return { niceMax: 4, ticks: [0, 1, 2, 3, 4] };
  const roughStep = maxValue / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;
  const niceNormalized =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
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

  const tangents = new Array(n).fill(0);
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

export const EmploymentTypeSCurveChart: React.FC<EmploymentTypeSCurveChartProps> = ({
  companyBreakdowns,
  selectedCompanyCode,
  selectedSubsidiary,
  isCompanyScoped,
  customScope
}) => {
  const uid = useId().replace(/:/g, '');
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [chartType, setChartType] = useState<ChartType>('column');
  const [sortMode, setSortMode] = useState<SortMode>('desc');
  const [showCompanyComparison, setShowCompanyComparison] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const scopeData = useMemo(() => {
    if (customScope) {
      return {
        title: customScope.title,
        occupied: customScope.occupied,
        items: customScope.employmentTypes
      };
    }

    if (selectedSubsidiary) {
      return {
        title: selectedSubsidiary.name,
        occupied: selectedSubsidiary.occupied,
        items: selectedSubsidiary.employmentTypes
      };
    }

    if (selectedCompanyCode !== 'ALL') {
      const target = companyBreakdowns.find(c => c.code === selectedCompanyCode);
      if (target) {
        return {
          title: target.name,
          occupied: target.occupied,
          items: target.employmentTypes
        };
      }
    }

    const totalMap = new Map<string, number>();
    EMPLOYMENT_TYPES.forEach(t => totalMap.set(t, 0));
    let totalOccupied = 0;

    companyBreakdowns.forEach(comp => {
      totalOccupied += comp.occupied;
      comp.employmentTypes.forEach(item => {
        totalMap.set(item.type, (totalMap.get(item.type) || 0) + item.count);
      });
    });

    const knownSet = new Set<string>(EMPLOYMENT_TYPES);
    const orderedKeys: string[] = [
      ...EMPLOYMENT_TYPES,
      ...Array.from(totalMap.keys()).filter(k => !knownSet.has(k))
    ];

    return {
      title: isCompanyScoped ? 'شرکت جاری' : 'کل صنعت نفت (چهار شرکت اصلی و ستاد)',
      occupied: totalOccupied,
      items: orderedKeys.map(type => ({ type, count: totalMap.get(type) || 0 }))
    };
  }, [companyBreakdowns, selectedCompanyCode, selectedSubsidiary, isCompanyScoped, customScope]);

  const orderedItems = useMemo(() => {
    const base = scopeData.items.filter(item => item.count > 0);
    if (sortMode === 'desc') {
      return [...base].sort((a, b) => b.count - a.count);
    }
    return base;
  }, [scopeData.items, sortMode]);

  const effectiveTotal = useMemo(() => {
    const sum = orderedItems.reduce((acc, item) => acc + item.count, 0);
    return scopeData.occupied > 0 ? scopeData.occupied : sum;
  }, [orderedItems, scopeData.occupied]);

  const chartData = useMemo(() => {
    return orderedItems.map((item, idx) => {
      const pct = effectiveTotal > 0 ? (item.count / effectiveTotal) * 100 : 0;
      return {
        type: String(item.type),
        count: item.count,
        percent: Math.round(pct * 10) / 10,
        color: getEmploymentTypeColor(String(item.type), idx)
      };
    });
  }, [orderedItems, effectiveTotal]);

  const canCompareCompanies =
    !isCompanyScoped && selectedCompanyCode === 'ALL' && !selectedSubsidiary && !customScope;

  const isCompanyComparisonActive = showCompanyComparison && canCompareCompanies;

  const companyComparisonSeries = useMemo(() => {
    if (!isCompanyComparisonActive) return [];
    return companyBreakdowns
      .filter(c => c.occupied > 0)
      .map(comp => {
        const compMap = new Map<string, number>(
          comp.employmentTypes.map(item => [String(item.type), item.count])
        );
        return {
          code: comp.code,
          shortName: comp.shortName,
          color: COMPANY_SERIES_COLORS[comp.code],
          occupied: comp.occupied,
          values: chartData.map(d => {
            const count = compMap.get(d.type) || 0;
            const pct = comp.occupied > 0 ? (count / comp.occupied) * 100 : 0;
            return { type: d.type, count, pct: Math.round(pct * 10) / 10 };
          })
        };
      });
  }, [isCompanyComparisonActive, companyBreakdowns, chartData]);

  const maxCount = useMemo(
    () => chartData.reduce((m, d) => Math.max(m, d.count), 0),
    [chartData]
  );
  const countAxis = useMemo(() => buildNiceAxis(maxCount, 4), [maxCount]);

  const maxCompanySharePct = useMemo(() => {
    let m = 0;
    companyComparisonSeries.forEach(s => {
      s.values.forEach(v => {
        if (v.pct > m) m = v.pct;
      });
    });
    return Math.max(10, Math.ceil(m / 10) * 10);
  }, [companyComparisonSeries]);
  const pctAxis = useMemo(() => buildNiceAxis(maxCompanySharePct, 4), [maxCompanySharePct]);

  const dominantItem = useMemo(() => {
    if (chartData.length === 0) return null;
    return [...chartData].sort((a, b) => b.count - a.count)[0];
  }, [chartData]);

  const leastItem = useMemo(() => {
    if (chartData.length === 0) return null;
    return [...chartData].sort((a, b) => a.count - b.count)[0];
  }, [chartData]);

  const activeDatum = hoveredIdx !== null ? chartData[hoveredIdx] : null;
  const ChartIcon =
    chartType === 'bar' ? AlignRight : chartType === 'line' ? TrendingUp : BarChart3;

  return (
    <div
      ref={chartContainerRef}
      data-export-managed="true"
      className="bg-white rounded-2xl border border-teal-200/90 p-4 sm:p-5 shadow-xs space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
            <ChartIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <span>نمودار توزیع شاغلین به تفکیک رابطه استخدامی</span>
              <span className="text-[11px] font-vazir-fd tabular-nums px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                {toPersianDigits(effectiveTotal)} شاغل
              </span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              محدوده نمایش: <strong className="text-slate-700">{scopeData.title}</strong> —{' '}
              {isCompanyComparisonActive
                ? 'مقایسه سهم درصدی شرکت‌های اصلی در هر رابطه استخدامی (غیرتجمعی)'
                : 'مقایسه مستقیم تعداد و سهم هر رابطه استخدامی'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          {/* Chart Type Switcher */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            {(
              [
                { id: 'column', label: 'ستونی', Icon: BarChart3 },
                { id: 'bar', label: 'میله‌ای', Icon: AlignRight },
                { id: 'line', label: 'خطی', Icon: TrendingUp }
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChartType(opt.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  chartType === opt.id
                    ? 'bg-white text-teal-800 shadow-2xs border border-teal-200/70'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <opt.Icon className="w-3 h-3" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setSortMode('desc')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                sortMode === 'desc'
                  ? 'bg-white text-teal-800 shadow-2xs border border-teal-200/70'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              نزولی
            </button>
            <button
              type="button"
              onClick={() => setSortMode('standard')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                sortMode === 'standard'
                  ? 'bg-white text-teal-800 shadow-2xs border border-teal-200/70'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ترتیب استاندارد
            </button>
          </div>

          <ExportActionsMenu
            title="نمودار توزیع شاغلین به تفکیک رابطه استخدامی"
            subtitle={`محدوده: ${scopeData.title}`}
            targetRef={chartContainerRef}
            preferChart
            chartLegend={chartData.map(d => ({
              label: d.type,
              value: `${toPersianDigits(d.count)} شاغل (${toPersianDigits(d.percent)}٪)`,
              color: d.color
            }))}
            hasExcel={chartData.length > 0}
            excelData={{
              headers: ['نوع رابطه استخدامی', 'تعداد شاغلین', 'سهم (٪)'],
              rows: chartData.map(d => [
                d.type,
                toPersianDigits(d.count),
                `${toPersianDigits(d.percent)}٪`
              ])
            }}
            size="xs"
            variant="light"
          />
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="bg-slate-50 rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
          در این محدوده سازمانی، شاغلی برای ترسیم نمودار ثبت نشده است.
        </div>
      ) : (
        <>
          {/* Hover Readout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/90 rounded-xl border border-slate-200/70 px-3.5 py-2 min-h-[42px] text-[11px]">
            {activeDatum ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-vazir-fd tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeDatum.color }}
                  />
                  {activeDatum.type}
                </span>
                <span className="text-slate-700">
                  تعداد: <strong className="text-slate-950 font-bold">{toPersianDigits(activeDatum.count)} شاغل</strong>
                </span>
                <span className="font-bold px-2 py-0.5 rounded border text-teal-800 bg-teal-50 border-teal-200">
                  سهم: {toPersianDigits(activeDatum.percent)}٪
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between w-full gap-2 text-slate-500">
                <span>
                  {isCompanyComparisonActive
                    ? 'برای مقایسه سهم درصدی شرکت‌ها در هر نوع استخدام، نشانگر را روی محورها ببرید.'
                    : 'برای مشاهده تعداد دقیق و سهم هر رابطه استخدامی، نشانگر را روی نمودار ببرید.'}
                </span>
              </div>
            )}
          </div>

          {/* Chart Canvas */}
          <div className="overflow-x-auto pb-1">
            {isCompanyComparisonActive ? (
              (() => {
                const count = chartData.length;
                const svgW = Math.max(760, count * 115 + 120);
                const svgH = 330;
                const padL = 60;
                const padR = 36;
                const padT = 28;
                const padB = 58;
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
                    className="w-full min-w-[640px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label="مقایسه رابطه استخدامی شرکت‌های اصلی"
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
                            strokeOpacity={0.92}
                          />
                          {pts.map((pt, i) => (
                            <circle
                              key={series.values[i].type}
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

                    {chartData.map((d, idx) => {
                      const x = xFor(idx);
                      const slotW = count > 1 ? plotW / (count - 1) : plotW;
                      return (
                        <g
                          key={d.type}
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
                            y={padT + plotH + 22}
                            textAnchor="middle"
                            className={`text-[11px] font-semibold ${
                              hoveredIdx === idx ? 'fill-slate-950 font-bold' : 'fill-slate-700'
                            }`}
                          >
                            {d.type}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : chartType === 'bar' ? (
              (() => {
                const rowH = 38;
                const padT = 16;
                const padB = 34;
                const labelColW = 165;
                const valueColW = 148;
                const svgW = 820;
                const trackX = valueColW;
                const trackW = svgW - labelColW - valueColW - 18;
                const svgH = padT + chartData.length * rowH + padB;
                const labelX = svgW - 12;
                const maxVal = countAxis.niceMax || 1;

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[600px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label="نمودار میله‌ای روابط استخدامی"
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {countAxis.ticks.map(tick => {
                      const gx = trackX + trackW - (tick / maxVal) * trackW;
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
                            {toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {chartData.map((d, idx) => {
                      const rowTop = padT + idx * rowH;
                      const isHovered = hoveredIdx === idx;
                      const barW = Math.max(d.count > 0 ? 3 : 0, (d.count / maxVal) * trackW);
                      const barX = trackX + trackW - barW;
                      return (
                        <g
                          key={d.type}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={4}
                            y={rowTop + 2}
                            width={svgW - 8}
                            height={rowH - 4}
                            rx={8}
                            fill={isHovered ? '#f1f5f9' : 'transparent'}
                          />
                          <rect
                            x={trackX}
                            y={rowTop + 8}
                            width={trackW}
                            height={22}
                            rx={6}
                            fill="#f1f5f9"
                          />
                          <rect
                            x={barX}
                            y={rowTop + 8}
                            width={barW}
                            height={22}
                            rx={6}
                            fill={d.color}
                            opacity={hoveredIdx === null || isHovered ? 0.94 : 0.45}
                          />
                          <text
                            x={labelX}
                            y={rowTop + 23}
                            textAnchor="start"
                            className="fill-slate-800 text-[11.5px] font-bold"
                          >
                            {d.type}
                          </text>
                          <text
                            x={trackX - 10}
                            y={rowTop + 23}
                            textAnchor="end"
                            className="fill-slate-900 text-[10.5px] font-bold"
                          >
                            {toPersianDigits(d.count)} ({toPersianDigits(d.percent)}٪)
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : chartType === 'line' ? (
              (() => {
                const count = chartData.length;
                const svgW = Math.max(760, count * 115 + 120);
                const svgH = 330;
                const padL = 62;
                const padR = 38;
                const padT = 36;
                const padB = 56;
                const plotW = svgW - padL - padR;
                const plotH = svgH - padT - padB;
                const maxVal = countAxis.niceMax || 1;
                const xFor = (idx: number) =>
                  count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
                const yFor = (val: number) => padT + plotH - (val / maxVal) * plotH;
                const pts = chartData.map((d, i) => ({ x: xFor(i), y: yFor(d.count) }));
                const path = buildSmoothLinePath(pts);
                const areaPath =
                  pts.length > 1
                    ? `${path} L ${pts[pts.length - 1].x.toFixed(2)} ${(padT + plotH).toFixed(2)} L ${pts[0].x.toFixed(2)} ${(padT + plotH).toFixed(2)} Z`
                    : '';

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[620px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label="نمودار خطی روابط استخدامی"
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <defs>
                      <linearGradient id={`emp-line-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0d9488" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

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
                            {toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {areaPath && <path d={areaPath} fill={`url(#emp-line-area-${uid})`} />}
                    <path d={path} fill="none" stroke="#0f766e" strokeWidth={3} strokeLinecap="round" />

                    {chartData.map((d, idx) => {
                      const pt = pts[idx];
                      const isHovered = hoveredIdx === idx;
                      const slotW = count > 1 ? plotW / (count - 1) : plotW;
                      return (
                        <g
                          key={d.type}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={pt.x - slotW / 2}
                            y={padT - 12}
                            width={slotW}
                            height={plotH + padB + 12}
                            fill="transparent"
                          />
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isHovered ? 6.5 : 4.5}
                            fill={d.color}
                            stroke="#ffffff"
                            strokeWidth={2}
                          />
                          <text
                            x={pt.x}
                            y={pt.y - 12}
                            textAnchor="middle"
                            className="fill-slate-900 text-[10.5px] font-bold"
                          >
                            {toPersianDigits(d.count)} ({toPersianDigits(d.percent)}٪)
                          </text>
                          <text
                            x={pt.x}
                            y={padT + plotH + 22}
                            textAnchor="middle"
                            className="fill-slate-700 text-[11px] font-semibold"
                          >
                            {d.type}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            ) : (
              /* Default: Vertical Column Chart */
              (() => {
                const count = chartData.length;
                const svgW = Math.max(760, count * 105 + 110);
                const svgH = 330;
                const padL = 62;
                const padR = 26;
                const padT = 38;
                const padB = 58;
                const plotW = svgW - padL - padR;
                const plotH = svgH - padT - padB;
                const slotW = plotW / count;
                const barW = Math.min(60, Math.max(26, slotW * 0.56));
                const maxVal = countAxis.niceMax || 1;
                const yFor = (val: number) => padT + plotH - (val / maxVal) * plotH;

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    direction="rtl"
                    className="w-full min-w-[600px] h-auto select-none font-vazir-fd"
                    role="img"
                    aria-label="نمودار ستونی توزیع شاغلین به تفکیک رابطه استخدامی"
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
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
                            {toPersianDigits(Math.round(tick))}
                          </text>
                        </g>
                      );
                    })}

                    {chartData.map((d, idx) => {
                      const centerX = svgW - padR - idx * slotW - slotW / 2;
                      const isHovered = hoveredIdx === idx;
                      const barH = Math.max(d.count > 0 ? 3 : 0, (d.count / maxVal) * plotH);
                      const barY = padT + plotH - barH;

                      return (
                        <g
                          key={d.type}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={centerX - slotW / 2 + 4}
                            y={padT - 8}
                            width={slotW - 8}
                            height={plotH + 10}
                            rx={8}
                            fill={isHovered ? '#f1f5f9' : 'transparent'}
                          />
                          <rect
                            x={centerX - barW / 2}
                            y={barY}
                            width={barW}
                            height={barH}
                            rx={6}
                            fill={d.color}
                            opacity={hoveredIdx === null || isHovered ? 0.94 : 0.45}
                            className="transition-opacity duration-150"
                          />
                          <text
                            x={centerX}
                            y={barY - 17}
                            textAnchor="middle"
                            className="fill-slate-900 text-[11px] font-bold"
                          >
                            {toPersianDigits(d.count)}
                          </text>
                          <text
                            x={centerX}
                            y={barY - 5}
                            textAnchor="middle"
                            className="fill-slate-500 text-[9.5px] font-semibold"
                          >
                            ({toPersianDigits(d.percent)}٪)
                          </text>
                          <text
                            x={centerX}
                            y={padT + plotH + 22}
                            textAnchor="middle"
                            className={`text-[11px] font-semibold ${
                              isHovered ? 'fill-slate-950 font-bold' : 'fill-slate-700'
                            }`}
                          >
                            {d.type}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            )}
          </div>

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
                  <span className="text-slate-400">({toPersianDigits(series.occupied)})</span>
                </span>
              ))}
            </div>
          )}

          {/* Summary Insight Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            {dominantItem && (
              <div className="bg-teal-50/70 border border-teal-200/80 rounded-xl p-3 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div className="min-w-0 font-vazir-fd tabular-nums">
                  <div className="text-[10px] font-semibold text-teal-700">بیشترین فراوانی</div>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {dominantItem.type} — {toPersianDigits(dominantItem.count)} ({toPersianDigits(dominantItem.percent)}٪)
                  </div>
                </div>
              </div>
            )}

            {leastItem && (
              <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-3 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="min-w-0 font-vazir-fd tabular-nums">
                  <div className="text-[10px] font-semibold text-slate-600">کمترین فراوانی</div>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {leastItem.type} — {toPersianDigits(leastItem.count)} ({toPersianDigits(leastItem.percent)}٪)
                  </div>
                </div>
              </div>
            )}

            <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-3 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0 font-vazir-fd tabular-nums">
                <div className="text-[10px] font-semibold text-sky-800">انواع روابط استخدامی فعال</div>
                <div className="text-xs font-bold text-slate-900 truncate">
                  {toPersianDigits(chartData.length)} نوع رابطه استخدامی
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
