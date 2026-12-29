import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  ChevronLeft,
  Eye,
  Filter,
  Layers,
  Lock,
  MapPin,
  Search,
  Users,
  X
} from 'lucide-react';
import { COMPANIES, CompanyCode, Position } from '../types';
import { MapCompanyCode, MAP_COMPANIES } from '../data/oilFacilitiesMapData';
import {
  computeSubsetStats,
  EnrichedMapPosition,
  isActiveRecruitmentRequest,
  LiveCountySummary,
  LiveRegionSummary,
  MapLiveAggregation
} from '../utils/mapPositionsAggregator';
import {
  formatPositionGrade,
  getOccupancyBadgeClass,
  getRequestStatusBadgeClass,
  matchesNormalizedSearch,
  toPersianDigits
} from '../utils/formatters';
import { normalizeCountyText } from '../data/iranCities';

interface MapLivePositionsPanelProps {
  aggregation: MapLiveAggregation;
  companyFilter: MapCompanyCode | 'ALL';
  selectedProvinceName: string | null; // appProvinceName
  selectedProvinceFaName: string | null;
  selectedCountyFaName: string | null;
  selectedRegionName: string | null;
  onSelectRegion: (regionName: string | null) => void;
  onSelectCountyByName: (provinceNorm: string, countyName: string) => void;
  onSelectProvinceByName: (provinceNorm: string) => void;
  onOpenPositionDetail: (pos: Position) => void;
  onNavigateToPositionsTable: (opts: {
    province?: string | null;
    regionName?: string | null;
    company?: MapCompanyCode | 'ALL';
  }) => void;
  canSeeInternalPlans: boolean;
}

type PanelTab = 'regions' | 'counties' | 'workforce' | 'positions';
type QuickPosFilter = 'all' | 'vacant' | 'active_request' | 'near_retirement' | 'blocked';

export const MapLivePositionsPanel: React.FC<MapLivePositionsPanelProps> = ({
  aggregation,
  companyFilter,
  selectedProvinceName,
  selectedProvinceFaName,
  selectedCountyFaName,
  selectedRegionName,
  onSelectRegion,
  onSelectCountyByName,
  onSelectProvinceByName,
  onOpenPositionDetail,
  onNavigateToPositionsTable,
  canSeeInternalPlans
}) => {
  const [activeTab, setActiveTab] = useState<PanelTab>('regions');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickPosFilter>('all');

  const normSelectedCounty = selectedCountyFaName ? normalizeCountyText(selectedCountyFaName) : '';

  // Filter enriched positions according to active map selection (province / county / region)
  const scopedEnriched = useMemo<EnrichedMapPosition[]>(() => {
    return aggregation.enrichedPositions.filter(item => {
      if (selectedProvinceName && item.normalizedProvince !== selectedProvinceName) {
        return false;
      }
      if (normSelectedCounty) {
        const itemCountyNorm = normalizeCountyText(item.resolvedCounty);
        if (itemCountyNorm !== normSelectedCounty) return false;
      }
      if (selectedRegionName && item.resolvedRegionName !== selectedRegionName) {
        return false;
      }
      return true;
    });
  }, [aggregation.enrichedPositions, selectedProvinceName, normSelectedCounty, selectedRegionName]);

  const subset = useMemo(
    () => computeSubsetStats(scopedEnriched, canSeeInternalPlans),
    [scopedEnriched, canSeeInternalPlans]
  );

  // Scoped regions list
  const scopedRegions = useMemo<LiveRegionSummary[]>(() => {
    let base: LiveRegionSummary[] = [];
    if (selectedProvinceName && normSelectedCounty) {
      base =
        aggregation.regionsByCountyKey.get(`${selectedProvinceName}::${normSelectedCounty}`) || [];
    } else if (selectedProvinceName) {
      const map = aggregation.regionsByProvince.get(selectedProvinceName);
      base = map
        ? Array.from(map.values()).sort((a, b) => b.approved - a.approved || b.vacant - a.vacant)
        : [];
    } else {
      base = aggregation.allRegions;
    }
    const q = searchQuery.trim();
    if (!q) return base;
    return base.filter(
      r =>
        matchesNormalizedSearch(r.regionName, q) ||
        matchesNormalizedSearch(r.regionCode, q) ||
        matchesNormalizedSearch(r.county, q) ||
        matchesNormalizedSearch(r.province, q)
    );
  }, [aggregation, selectedProvinceName, normSelectedCounty, searchQuery]);

  // Scoped counties list
  const scopedCounties = useMemo<LiveCountySummary[]>(() => {
    let base: LiveCountySummary[] = [];
    if (selectedProvinceName) {
      const map = aggregation.countiesByProvince.get(selectedProvinceName);
      base = map
        ? Array.from(map.values()).sort((a, b) => b.approved - a.approved || b.vacant - a.vacant)
        : [];
    } else {
      base = aggregation.allCounties;
    }
    if (normSelectedCounty) {
      base = base.filter(c => normalizeCountyText(c.county) === normSelectedCounty);
    }
    const q = searchQuery.trim();
    if (!q) return base;
    return base.filter(
      c =>
        matchesNormalizedSearch(c.county, q) ||
        matchesNormalizedSearch(c.province, q) ||
        c.regionNames.some(rn => matchesNormalizedSearch(rn, q))
    );
  }, [aggregation, selectedProvinceName, normSelectedCounty, searchQuery]);

  // Filtered position rows
  const filteredPositions = useMemo(() => {
    const q = searchQuery.trim();
    return scopedEnriched.filter(item => {
      const p = item.position;
      if (quickFilter === 'vacant' && p.occupancyStatus !== 'بلاتصدی') return false;
      if (quickFilter === 'active_request' && !isActiveRecruitmentRequest(p)) {
        return false;
      }
      if (quickFilter === 'near_retirement' && !p.isNearRetirement) return false;
      if (quickFilter === 'blocked' && !p.isOrgStructureBlocked) return false;
      if (!q) return true;
      return (
        matchesNormalizedSearch(p.title, q) ||
        matchesNormalizedSearch(p.positionNumber, q) ||
        matchesNormalizedSearch(p.management || '', q) ||
        matchesNormalizedSearch(p.organization || '', q) ||
        matchesNormalizedSearch(item.resolvedCounty, q) ||
        matchesNormalizedSearch(item.resolvedRegionName, q) ||
        matchesNormalizedSearch(p.occupantName || '', q) ||
        matchesNormalizedSearch(p.jobFamilyName || '', q)
      );
    });
  }, [scopedEnriched, quickFilter, searchQuery]);

  const stats = subset.stats;
  const vacancyPct = stats.approved > 0 ? Math.round((stats.vacant / stats.approved) * 100) : 0;

  const employmentBreakdown = useMemo(
    () => [
      { label: 'رسمی و پیمانی', count: stats.officialAndPeymani, barClass: 'bg-blue-600' },
      { label: 'کارگر (رسمی)', count: stats.officialWorker, barClass: 'bg-indigo-500' },
      { label: 'قرارداد مدت معین', count: stats.fixedTerm, barClass: 'bg-emerald-600' },
      { label: 'قرارداد مدت موقت', count: stats.tempTerm, barClass: 'bg-amber-500' },
      { label: 'پیمانکاری', count: stats.contractor, barClass: 'bg-slate-500' },
      ...(stats.otherEmployment > 0
        ? [{ label: 'سایر / نامشخص', count: stats.otherEmployment, barClass: 'bg-slate-300' }]
        : [])
    ],
    [stats]
  );

  const companyBreakdown = useMemo(() => {
    const order: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ', 'INDEP'];
    return order
      .map(code => ({
        code,
        name: COMPANIES[code].shortName,
        accent: COMPANIES[code].accentColor,
        total: stats.byCompany[code] || 0,
        vacant: stats.vacantByCompany[code] || 0
      }))
      .filter(c => c.total > 0);
  }, [stats]);

  const scopeTitle = useMemo(() => {
    const parts: string[] = [];
    if (companyFilter !== 'ALL') parts.push(MAP_COMPANIES[companyFilter].fullTitle);
    else parts.push('کل شرکت‌ها و ستاد');
    if (selectedProvinceFaName) parts.push(`استان ${selectedProvinceFaName}`);
    else parts.push('سراسر کشور');
    if (selectedCountyFaName) parts.push(`شهرستان ${selectedCountyFaName}`);
    if (selectedRegionName) parts.push(`منطقه ${selectedRegionName}`);
    return parts.join(' · ');
  }, [companyFilter, selectedProvinceFaName, selectedCountyFaName, selectedRegionName]);

  const renderCompanyMiniBadges = (byCompany: Record<CompanyCode, number>) => {
    const order: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ', 'INDEP'];
    const active = order.filter(c => (byCompany[c] || 0) > 0);
    return (
      <div className="flex flex-wrap gap-1">
        {active.map(code => (
          <span
            key={code}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 text-[10px] font-semibold text-slate-700 whitespace-nowrap"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: COMPANIES[code].accentColor }}
            />
            <span>{COMPANIES[code].shortName}</span>
            <span className="font-vazir-fd text-slate-500">{toPersianDigits(byCompany[code])}</span>
          </span>
        ))}
      </div>
    );
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-amber-300 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              تحلیل زنده سمت‌های سازمانی بر اساس شرکت، استان، شهرستان و منطقه
            </h3>
            <p className="text-[11.5px] text-slate-600 mt-0.5 truncate" title={scopeTitle}>
              محدوده فعال: <strong className="text-slate-900">{scopeTitle}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedRegionName && (
            <button
              type="button"
              onClick={() => onSelectRegion(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold hover:bg-blue-100 cursor-pointer"
            >
              <span>منطقه: {selectedRegionName}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigateToPositionsTable({
                province: selectedProvinceName,
                regionName: selectedRegionName,
                company: companyFilter
              })
            }
            disabled={stats.approved === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <span>مشاهده در جدول سمت‌ها ({toPersianDigits(stats.approved)})</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live KPI Strip */}
      <div className="p-4 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 font-vazir-fd tabular-nums">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
          <div className="text-[10.5px] text-slate-500 font-semibold">سمت‌های مصوب</div>
          <div className="text-base font-extrabold text-slate-900 mt-0.5">
            {toPersianDigits(stats.approved)}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-3 py-2">
          <div className="text-[10.5px] text-emerald-800 font-semibold">دارای شاغل</div>
          <div className="text-base font-extrabold text-emerald-900 mt-0.5">
            {toPersianDigits(stats.occupied)}
          </div>
        </div>
        <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2">
          <div className="text-[10.5px] text-amber-800 font-semibold">
            بلاتصدی ({toPersianDigits(vacancyPct)}٪)
          </div>
          <div className="text-base font-extrabold text-amber-900 mt-0.5">
            {toPersianDigits(stats.vacant)}
          </div>
        </div>
        <div className="rounded-lg border border-blue-200/80 bg-blue-50/50 px-3 py-2">
          <div className="text-[10.5px] text-blue-800 font-semibold">درخواست فعال جذب</div>
          <div className="text-base font-extrabold text-blue-900 mt-0.5">
            {toPersianDigits(stats.activeRequests)}
          </div>
        </div>
        <div className="rounded-lg border border-orange-200/80 bg-orange-50/50 px-3 py-2">
          <div className="text-[10.5px] text-orange-800 font-semibold">آستانه بازنشستگی</div>
          <div className="text-base font-extrabold text-orange-900 mt-0.5">
            {toPersianDigits(stats.nearRetirement)}
          </div>
        </div>
        <div className="rounded-lg border border-rose-200/80 bg-rose-50/50 px-3 py-2">
          <div className="text-[10.5px] text-rose-800 font-semibold">بلوکه ساختار</div>
          <div className="text-base font-extrabold text-rose-900 mt-0.5">
            {toPersianDigits(stats.blocked)}
          </div>
        </div>
        <div className="rounded-lg border border-cyan-200/80 bg-cyan-50/50 px-3 py-2">
          <div className="text-[10.5px] text-cyan-800 font-semibold">سمت اقماری</div>
          <div className="text-base font-extrabold text-cyan-900 mt-0.5">
            {toPersianDigits(stats.rotational)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10.5px] text-slate-500 font-semibold">
            {canSeeInternalPlans ? 'برنامه درون‌شرکتی' : 'مناطق فعال'}
          </div>
          <div className="text-base font-extrabold text-slate-900 mt-0.5">
            {canSeeInternalPlans
              ? toPersianDigits(stats.internalPlans)
              : toPersianDigits(scopedRegions.length)}
          </div>
        </div>
      </div>

      {/* Tabs + Search Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-white">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 text-xs">
          {[
            {
              key: 'regions' as const,
              label: `مناطق محل خدمت (${toPersianDigits(scopedRegions.length)})`,
              icon: MapPin
            },
            {
              key: 'counties' as const,
              label: `شهرستان‌ها (${toPersianDigits(scopedCounties.length)})`,
              icon: Building2
            },
            {
              key: 'workforce' as const,
              label: 'ترکیب استخدامی و مشاغل',
              icon: Users
            },
            {
              key: 'positions' as const,
              label: `فهرست سمت‌ها (${toPersianDigits(scopedEnriched.length)})`,
              icon: Briefcase
            }
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab !== 'workforce' && (
          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'regions'
                  ? 'جستجوی نام یا کد منطقه، شهرستان، استان...'
                  : activeTab === 'counties'
                  ? 'جستجوی شهرستان، استان یا منطقه...'
                  : 'جستجوی عنوان سمت، شماره، شاغل، واحد...'
              }
              className="w-full pr-9 pl-7 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white text-xs focus:outline-none focus:border-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tab Content */}
      <div className="p-4">
        {activeTab === 'regions' && (
          <div className="overflow-x-auto max-h-96 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200 z-10">
                <tr>
                  <th className="py-2.5 px-3">منطقه محل خدمت</th>
                  <th className="py-2.5 px-3">کد</th>
                  <th className="py-2.5 px-3">استان</th>
                  <th className="py-2.5 px-3">شهرستان مرتبط</th>
                  <th className="py-2.5 px-3">شرکت‌ها</th>
                  <th className="py-2.5 px-2.5 text-center">مصوب</th>
                  <th className="py-2.5 px-2.5 text-center">شاغل</th>
                  <th className="py-2.5 px-2.5 text-center">بلاتصدی</th>
                  <th className="py-2.5 px-2.5 text-center">درخواست فعال</th>
                  <th className="py-2.5 px-2.5 text-center">آستانه بازنشستگی</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedRegions.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-400">
                      منطقه محل خدمتی با سمت‌های ثبت‌شده در این محدوده یافت نشد.
                    </td>
                  </tr>
                ) : (
                  scopedRegions.slice(0, 120).map(r => {
                    const isSelected = selectedRegionName === r.regionName;
                    return (
                      <tr
                        key={r.key}
                        className={`hover:bg-slate-50/90 transition-colors ${
                          isSelected ? 'bg-blue-50/60' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectRegion(isSelected ? null : r.regionName)
                            }
                            className="text-right hover:text-blue-700 cursor-pointer"
                          >
                            {r.regionName}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {r.regionCode ? toPersianDigits(r.regionCode) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectProvinceByName(r.province)}
                            className="hover:text-blue-700 hover:underline cursor-pointer"
                          >
                            {r.province || '—'}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {r.county ? (
                            <button
                              type="button"
                              onClick={() => onSelectCountyByName(r.province, r.county)}
                              className="hover:text-amber-700 hover:underline cursor-pointer"
                            >
                              {r.county}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{renderCompanyMiniBadges(r.byCompany)}</td>
                        <td className="py-2.5 px-2.5 text-center font-bold text-slate-900">
                          {toPersianDigits(r.approved)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center text-emerald-700 font-semibold">
                          {toPersianDigits(r.occupied)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center text-amber-700 font-bold">
                          {toPersianDigits(r.vacant)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center text-blue-700 font-semibold">
                          {toPersianDigits(r.activeRequests)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center text-orange-700 font-semibold">
                          {toPersianDigits(r.nearRetirement)}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectRegion(r.regionName);
                                setActiveTab('positions');
                              }}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-bold cursor-pointer"
                            >
                              سمت‌ها
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigateToPositionsTable({
                                  province: r.province,
                                  regionName: r.regionName,
                                  company: companyFilter
                                })
                              }
                              className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[10.5px] font-bold cursor-pointer"
                            >
                              جدول
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'counties' && (
          <div className="overflow-x-auto max-h-96 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200 z-10">
                <tr>
                  <th className="py-2.5 px-3">شهرستان</th>
                  <th className="py-2.5 px-3">استان</th>
                  <th className="py-2.5 px-3">مناطق تحت پوشش</th>
                  <th className="py-2.5 px-3">شرکت‌ها</th>
                  <th className="py-2.5 px-2.5 text-center">مصوب</th>
                  <th className="py-2.5 px-2.5 text-center">شاغل</th>
                  <th className="py-2.5 px-2.5 text-center">بلاتصدی</th>
                  <th className="py-2.5 px-2.5 text-center">بلوکه</th>
                  <th className="py-2.5 px-2.5 text-center">درخواست فعال</th>
                  <th className="py-2.5 px-3 text-center">اقدام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedCounties.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      شهرستانی با سمت‌های ثبت‌شده در این محدوده یافت نشد.
                    </td>
                  </tr>
                ) : (
                  scopedCounties.slice(0, 120).map(c => (
                    <tr key={c.key} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        <button
                          type="button"
                          onClick={() => onSelectCountyByName(c.province, c.county)}
                          className="hover:text-amber-700 hover:underline cursor-pointer"
                        >
                          {c.county}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {c.province}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                        {c.regionsCount > 0 ? (
                          <div className="truncate" title={c.regionNames.join('، ')}>
                            <span className="font-bold text-slate-800 ml-1">
                              {toPersianDigits(c.regionsCount)} منطقه:
                            </span>
                            {c.regionNames.slice(0, 2).join('، ')}
                            {c.regionNames.length > 2 ? ' و...' : ''}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{renderCompanyMiniBadges(c.byCompany)}</td>
                      <td className="py-2.5 px-2.5 text-center font-bold text-slate-900">
                        {toPersianDigits(c.approved)}
                      </td>
                      <td className="py-2.5 px-2.5 text-center text-emerald-700 font-semibold">
                        {toPersianDigits(c.occupied)}
                      </td>
                      <td className="py-2.5 px-2.5 text-center text-amber-700 font-bold">
                        {toPersianDigits(c.vacant)}
                      </td>
                      <td className="py-2.5 px-2.5 text-center text-rose-700 font-semibold">
                        {toPersianDigits(c.blocked)}
                      </td>
                      <td className="py-2.5 px-2.5 text-center text-blue-700 font-semibold">
                        {toPersianDigits(c.activeRequests)}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectCountyByName(c.province, c.county)}
                          className="px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10.5px] font-bold cursor-pointer"
                        >
                          نمایش روی نقشه
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'workforce' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 font-vazir-fd tabular-nums">
            {/* Employment type distribution */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
              <div className="text-xs font-bold text-slate-900">ترکیب رابطه استخدامی شاغلین</div>
              <div className="space-y-2">
                {employmentBreakdown.map(row => {
                  const pct =
                    stats.occupied > 0 ? Math.round((row.count / stats.occupied) * 100) : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-700">{row.label}</span>
                        <span className="font-bold text-slate-900">
                          {toPersianDigits(row.count)} ({toPersianDigits(pct)}٪)
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Company distribution */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
              <div className="text-xs font-bold text-slate-900">توزیع سمت‌ها در شرکت‌ها</div>
              {companyBreakdown.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">موردی ثبت نشده است.</div>
              ) : (
                <div className="space-y-2">
                  {companyBreakdown.map(c => {
                    const pct = stats.approved > 0 ? Math.round((c.total / stats.approved) * 100) : 0;
                    return (
                      <div key={c.code} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] gap-2">
                          <span className="text-slate-800 font-semibold truncate">{c.name}</span>
                          <span className="font-bold text-slate-900 whitespace-nowrap">
                            {toPersianDigits(c.total)}
                            {c.vacant > 0 && (
                              <span className="text-amber-700 font-semibold mr-1">
                                ({toPersianDigits(c.vacant)} بلاتصدی)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: c.accent }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top job families */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
              <div className="text-xs font-bold text-slate-900">خانواده‌های شغلی اصلی</div>
              {subset.topJobFamilies.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">موردی ثبت نشده است.</div>
              ) : (
                <ul className="space-y-1.5">
                  {subset.topJobFamilies.map(f => (
                    <li
                      key={f.name}
                      className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-200/70 last:border-b-0"
                    >
                      <span className="text-slate-700 truncate" title={f.name}>
                        {f.name}
                      </span>
                      <span className="whitespace-nowrap shrink-0">
                        <strong className="text-slate-900">{toPersianDigits(f.total)}</strong>
                        {f.vacant > 0 && (
                          <span className="text-amber-700 mr-1">
                            ({toPersianDigits(f.vacant)} ب)
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Top units/managements */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
              <div className="text-xs font-bold text-slate-900">مدیریت‌ها و سازمان‌های اصلی</div>
              {subset.topUnits.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">موردی ثبت نشده است.</div>
              ) : (
                <ul className="space-y-1.5">
                  {subset.topUnits.map(u => (
                    <li
                      key={u.name}
                      className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-200/70 last:border-b-0"
                    >
                      <span className="text-slate-700 truncate" title={u.name}>
                        {u.name}
                      </span>
                      <span className="whitespace-nowrap shrink-0">
                        <strong className="text-slate-900">{toPersianDigits(u.total)}</strong>
                        {u.vacant > 0 && (
                          <span className="text-amber-700 mr-1">
                            ({toPersianDigits(u.vacant)} ب)
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'positions' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <Filter className="w-3.5 h-3.5 text-slate-400 ml-0.5" />
              {[
                { key: 'all' as const, label: 'همه سمت‌ها' },
                { key: 'vacant' as const, label: 'بلاتصدی' },
                { key: 'active_request' as const, label: 'درخواست فعال جذب' },
                { key: 'near_retirement' as const, label: 'آستانه بازنشستگی' },
                { key: 'blocked' as const, label: 'بلوکه ساختار' }
              ].map(f => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setQuickFilter(f.key)}
                  className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                    quickFilter === f.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              {filteredPositions.length > 50 && (
                <span className="text-slate-500 mr-auto font-vazir-fd">
                  نمایش ۵۰ مورد اول از {toPersianDigits(filteredPositions.length)} سمت
                </span>
              )}
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200 z-10">
                  <tr>
                    <th className="py-2.5 px-3">شماره سمت</th>
                    <th className="py-2.5 px-3">عنوان سمت</th>
                    <th className="py-2.5 px-3">شرکت</th>
                    <th className="py-2.5 px-3">استان / شهرستان / منطقه</th>
                    <th className="py-2.5 px-2.5 text-center">پایه</th>
                    <th className="py-2.5 px-2.5 text-center">تصدی</th>
                    <th className="py-2.5 px-3 text-center">وضعیت درخواست</th>
                    <th className="py-2.5 px-2.5 text-center">جزئیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPositions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        سمتی با فیلتر انتخاب‌شده یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    filteredPositions.slice(0, 50).map(item => {
                      const p = item.position;
                      const occCls = getOccupancyBadgeClass(p.occupancyStatus);
                      const reqCls = getRequestStatusBadgeClass(p.requestStatus);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/90 transition-colors">
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {toPersianDigits(p.positionNumber)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{p.title}</div>
                            <div className="text-[10.5px] text-slate-500 truncate max-w-xs">
                              {p.management || p.organization || p.department}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 font-semibold">
                            {COMPANIES[p.company]?.shortName || p.company}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-700">
                            <div>
                              {item.normalizedProvince || '—'}
                              {item.resolvedCounty ? ` / ${item.resolvedCounty}` : ''}
                            </div>
                            {item.resolvedRegionName && (
                              <div className="text-[10px] text-blue-700 font-medium">
                                منطقه: {item.resolvedRegionName}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center text-slate-700 whitespace-nowrap">
                            {formatPositionGrade(p.grade)}
                          </td>
                          <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${occCls.bg}`}
                            >
                              {p.occupancyStatus || 'نامشخص'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {p.isOrgStructureBlocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                <Lock className="w-2.5 h-2.5" />
                                <span>بلوکه ساختار</span>
                              </span>
                            ) : item.isInternalArchived ? (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                                برنامه درون‌شرکتی
                              </span>
                            ) : (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${reqCls.bg}`}
                              >
                                {p.requestStatus}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => onOpenPositionDetail(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 text-[10.5px] font-bold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>مشاهده</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Footer note if any positions lacked province/county */}
      {(aggregation.unmappedProvinceCount > 0 || aggregation.unmappedCountyCount > 0) && (
        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 text-[10.5px] text-slate-500 font-vazir-fd flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            پوشش جغرافیایی داده زنده: <strong>{toPersianDigits(aggregation.provincesWithPositionsCount)}</strong> استان ·{' '}
            <strong>{toPersianDigits(aggregation.countiesWithPositionsCount)}</strong> شهرستان ·{' '}
            <strong>{toPersianDigits(aggregation.regionsWithPositionsCount)}</strong> منطقه
          </span>
          {aggregation.unmappedProvinceCount > 0 && (
            <span>
              سمت‌های بدون استان مشخص: <strong>{toPersianDigits(aggregation.unmappedProvinceCount)}</strong>
            </span>
          )}
          {aggregation.unmappedCountyCount > 0 && (
            <span>
              سمت‌های بدون شهرستان قابل تطبیق: <strong>{toPersianDigits(aggregation.unmappedCountyCount)}</strong>
            </span>
          )}
        </div>
      )}
    </section>
  );
};
