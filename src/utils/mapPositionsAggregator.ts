import { CompanyCode, Position } from '../types';
import {
  findIranCounty,
  normalizeCountyText,
  normalizeProvinceName,
  resolvePositionCountyOptions
} from '../data/iranCities';
import { REGION_BY_CODE } from '../data/regionsData';
import { MapCompanyCode, PROVINCE_OIL_FACILITIES } from '../data/oilFacilitiesMapData';
import { isInternalPlanOnly } from './requestPersistence';

export interface LiveGeoStats {
  approved: number;
  occupied: number;
  vacant: number;
  unknownOccupancy: number;
  blocked: number;
  nearRetirement: number;
  rotational: number;
  activeRequests: number;
  internalPlans: number;
  officialAndPeymani: number;
  officialWorker: number;
  fixedTerm: number;
  tempTerm: number;
  contractor: number;
  otherEmployment: number;
  byCompany: Record<CompanyCode, number>;
  vacantByCompany: Record<CompanyCode, number>;
}

export interface LiveRegionSummary extends LiveGeoStats {
  key: string;
  regionName: string;
  regionCode: string;
  province: string;
  county: string;
}

export interface LiveCountySummary extends LiveGeoStats {
  key: string;
  county: string;
  province: string;
  regionsCount: number;
  regionNames: string[];
}

export interface LiveJobFamilyStat {
  name: string;
  total: number;
  vacant: number;
}

export interface LiveUnitStat {
  name: string;
  total: number;
  vacant: number;
}

export interface EnrichedMapPosition {
  position: Position;
  normalizedProvince: string;
  resolvedCounty: string;
  resolvedRegionName: string;
  resolvedRegionCode: string;
  isInternalArchived: boolean;
}

export interface MapLiveAggregation {
  total: LiveGeoStats;
  provincesByName: Map<string, LiveGeoStats>;
  countiesByProvince: Map<string, Map<string, LiveCountySummary>>;
  regionsByProvince: Map<string, Map<string, LiveRegionSummary>>;
  regionsByCountyKey: Map<string, LiveRegionSummary[]>;
  allRegions: LiveRegionSummary[];
  allCounties: LiveCountySummary[];
  topJobFamilies: LiveJobFamilyStat[];
  topUnits: LiveUnitStat[];
  enrichedPositions: EnrichedMapPosition[];
  provincesWithPositionsCount: number;
  countiesWithPositionsCount: number;
  regionsWithPositionsCount: number;
  unmappedProvinceCount: number;
  unmappedCountyCount: number;
}

export function createEmptyGeoStats(): LiveGeoStats {
  return {
    approved: 0,
    occupied: 0,
    vacant: 0,
    unknownOccupancy: 0,
    blocked: 0,
    nearRetirement: 0,
    rotational: 0,
    activeRequests: 0,
    internalPlans: 0,
    officialAndPeymani: 0,
    officialWorker: 0,
    fixedTerm: 0,
    tempTerm: 0,
    contractor: 0,
    otherEmployment: 0,
    byCompany: { HQ: 0, NIOC: 0, NIORDC: 0, NIGC: 0, NPC: 0, INDEP: 0 },
    vacantByCompany: { HQ: 0, NIOC: 0, NIORDC: 0, NIGC: 0, NPC: 0, INDEP: 0 }
  };
}

export function isActiveRecruitmentRequest(pos: Position): boolean {
  const s = pos.requestStatus;
  if (!s || s === 'بدون درخواست') return false;
  if (s === 'عدم تائید' || s === 'تکمیل جذب') {
    return false;
  }
  return true;
}

function accumulatePositionIntoStats(
  target: LiveGeoStats,
  pos: Position,
  isInternalArchived: boolean
): void {
  target.approved += 1;
  const comp: CompanyCode = pos.company || 'INDEP';
  target.byCompany[comp] = (target.byCompany[comp] || 0) + 1;

  if (pos.occupancyStatus === 'دارای شاغل') {
    target.occupied += 1;
    const emp = (pos.employmentType || '').trim();
    if (emp === 'رسمی' || emp === 'پیمانی') {
      target.officialAndPeymani += 1;
    } else if (emp === 'کارگر (رسمی)' || emp.includes('کارگر')) {
      target.officialWorker += 1;
    } else if (emp === 'قرارداد مدت معین' || emp.includes('مدت معین')) {
      target.fixedTerm += 1;
    } else if (emp === 'قرارداد مدت موقت' || emp.includes('مدت موقت')) {
      target.tempTerm += 1;
    } else if (emp === 'پیمانکاری' || emp.includes('پیمانکار')) {
      target.contractor += 1;
    } else {
      target.otherEmployment += 1;
    }
  } else if (pos.occupancyStatus === 'بلاتصدی') {
    target.vacant += 1;
    target.vacantByCompany[comp] = (target.vacantByCompany[comp] || 0) + 1;
  } else {
    target.unknownOccupancy += 1;
  }

  if (pos.isOrgStructureBlocked) target.blocked += 1;
  if (pos.isNearRetirement) target.nearRetirement += 1;
  if (pos.isRotational === true) target.rotational += 1;
  if (isActiveRecruitmentRequest(pos)) target.activeRequests += 1;
  if (isInternalArchived) target.internalPlans += 1;
}

const KNOWN_APP_PROVINCE_BY_NORM = new Map<string, string>(
  PROVINCE_OIL_FACILITIES.map(p => [normalizeProvinceName(p.appProvinceName), p.appProvinceName])
);

const KNOWN_MAP_ID_BY_NORM_PROVINCE = new Map<string, string>(
  PROVINCE_OIL_FACILITIES.map(p => [normalizeProvinceName(p.appProvinceName), p.mapId])
);

export function getMapIdForProvince(province?: string | null): string | undefined {
  const norm = normalizeProvinceName(province);
  if (!norm) return undefined;
  return KNOWN_MAP_ID_BY_NORM_PROVINCE.get(norm);
}

/**
 * Resolves and aggregates organizational positions across company, province,
 * county, and operational region with memoized county/region resolution.
 */
export function aggregatePositionsForMap(
  positions: Position[],
  options?: {
    companyFilter?: MapCompanyCode | 'ALL';
    includeInternalPlans?: boolean;
  }
): MapLiveAggregation {
  const companyFilter = options?.companyFilter ?? 'ALL';
  const includeInternalPlans = options?.includeInternalPlans ?? false;

  const total = createEmptyGeoStats();
  const provincesByName = new Map<string, LiveGeoStats>();
  const countiesByProvince = new Map<string, Map<string, LiveCountySummary>>();
  const regionsByProvince = new Map<string, Map<string, LiveRegionSummary>>();
  const regionsByCountyTemp = new Map<string, Map<string, LiveRegionSummary>>();
  const countyRegionNames = new Map<string, Set<string>>();
  const jobFamilyMap = new Map<string, LiveJobFamilyStat>();
  const unitMap = new Map<string, LiveUnitStat>();
  const enrichedPositions: EnrichedMapPosition[] = [];

  const resolutionCache = new Map<
    string,
    { province: string; county: string }
  >();

  let unmappedProvinceCount = 0;
  let unmappedCountyCount = 0;

  for (const pos of positions) {
    if (companyFilter !== 'ALL' && pos.company !== companyFilter) {
      continue;
    }

    const regionCode = (pos.regionCode || '').trim();
    const regionName =
      (pos.regionName || '').trim() ||
      (regionCode ? REGION_BY_CODE.get(regionCode)?.[0]?.name || '' : '');
    const rawProv = (pos.serviceProvince || pos.province || '').trim();
    const rawCounty = (pos.serviceCounty || '').trim();
    const rawLocation = (pos.location || pos.serviceCity || '').trim();

    const cacheKey = `${rawProv}::${rawCounty}::${regionName}::${rawLocation}`;
    let resolved = resolutionCache.get(cacheKey);

    if (!resolved) {
      let resolvedCounty = '';
      let resolvedProvince = normalizeProvinceName(rawProv);

      if (rawCounty) {
        const directCounty = findIranCounty(rawCounty);
        if (directCounty) {
          resolvedCounty = directCounty.county;
          if (!resolvedProvince) {
            resolvedProvince = normalizeProvinceName(directCounty.province);
          }
        } else {
          resolvedCounty = rawCounty;
        }
      }

      if (!resolvedCounty || !resolvedProvince) {
        const countyRes = resolvePositionCountyOptions({
          province: resolvedProvince || rawProv,
          regionName,
          location: rawLocation
        });
        if (!resolvedProvince && countyRes.effectiveProvince) {
          resolvedProvince = normalizeProvinceName(countyRes.effectiveProvince);
        }
        if (!resolvedCounty && countyRes.matchedCounties.length > 0) {
          resolvedCounty = countyRes.matchedCounties[0].county;
        }
      }

      // Canonicalize to app province naming when recognized
      if (resolvedProvince && KNOWN_APP_PROVINCE_BY_NORM.has(resolvedProvince)) {
        resolvedProvince = normalizeProvinceName(
          KNOWN_APP_PROVINCE_BY_NORM.get(resolvedProvince)!
        );
      }

      resolved = {
        province: resolvedProvince,
        county: resolvedCounty
      };
      resolutionCache.set(cacheKey, resolved);
    }

    const normProv = resolved.province;
    const resolvedCounty = resolved.county;
    const isInternalArchived = includeInternalPlans && isInternalPlanOnly(pos);

    if (!normProv) unmappedProvinceCount += 1;
    if (!resolvedCounty) unmappedCountyCount += 1;

    accumulatePositionIntoStats(total, pos, isInternalArchived);

    enrichedPositions.push({
      position: pos,
      normalizedProvince: normProv,
      resolvedCounty,
      resolvedRegionName: regionName,
      resolvedRegionCode: regionCode,
      isInternalArchived
    });

    // Job families
    const famName = (pos.jobFamilyName || '').trim() || 'نامشخص';
    const famEntry = jobFamilyMap.get(famName) || { name: famName, total: 0, vacant: 0 };
    famEntry.total += 1;
    if (pos.occupancyStatus === 'بلاتصدی') famEntry.vacant += 1;
    jobFamilyMap.set(famName, famEntry);

    // Management / unit
    const unitName = (pos.management || pos.organization || '').trim() || 'نامشخص';
    const unitEntry = unitMap.get(unitName) || { name: unitName, total: 0, vacant: 0 };
    unitEntry.total += 1;
    if (pos.occupancyStatus === 'بلاتصدی') unitEntry.vacant += 1;
    unitMap.set(unitName, unitEntry);

    // Province aggregation
    if (normProv) {
      let provStats = provincesByName.get(normProv);
      if (!provStats) {
        provStats = createEmptyGeoStats();
        provincesByName.set(normProv, provStats);
      }
      accumulatePositionIntoStats(provStats, pos, isInternalArchived);

      // County aggregation inside province
      if (resolvedCounty) {
        let pCounties = countiesByProvince.get(normProv);
        if (!pCounties) {
          pCounties = new Map();
          countiesByProvince.set(normProv, pCounties);
        }
        const cKey = normalizeCountyText(resolvedCounty);
        let cEntry = pCounties.get(cKey);
        if (!cEntry) {
          cEntry = {
            ...createEmptyGeoStats(),
            key: `${normProv}::${cKey}`,
            county: resolvedCounty,
            province: normProv,
            regionsCount: 0,
            regionNames: []
          };
          pCounties.set(cKey, cEntry);
          countyRegionNames.set(cEntry.key, new Set());
        }
        accumulatePositionIntoStats(cEntry, pos, isInternalArchived);
        if (regionName) {
          countyRegionNames.get(cEntry.key)?.add(regionName);
        }

        // Region aggregation inside county
        if (regionName) {
          let rMap = regionsByCountyTemp.get(cEntry.key);
          if (!rMap) {
            rMap = new Map();
            regionsByCountyTemp.set(cEntry.key, rMap);
          }
          const rKey = `${regionCode}::${regionName}`;
          let rEntry = rMap.get(rKey);
          if (!rEntry) {
            rEntry = {
              ...createEmptyGeoStats(),
              key: `${cEntry.key}::${rKey}`,
              regionName,
              regionCode,
              province: normProv,
              county: resolvedCounty
            };
            rMap.set(rKey, rEntry);
          }
          accumulatePositionIntoStats(rEntry, pos, isInternalArchived);
        }
      }

      // Region aggregation inside province
      if (regionName) {
        let pRegions = regionsByProvince.get(normProv);
        if (!pRegions) {
          pRegions = new Map();
          regionsByProvince.set(normProv, pRegions);
        }
        const rKey = `${regionCode}::${regionName}`;
        let rEntry = pRegions.get(rKey);
        if (!rEntry) {
          rEntry = {
            ...createEmptyGeoStats(),
            key: `${normProv}::${rKey}`,
            regionName,
            regionCode,
            province: normProv,
            county: resolvedCounty
          };
          pRegions.set(rKey, rEntry);
        } else if (!rEntry.county && resolvedCounty) {
          rEntry.county = resolvedCounty;
        }
        accumulatePositionIntoStats(rEntry, pos, isInternalArchived);
      }
    }
  }

  // Finalize county region sets & flatten sorted lists
  const allCounties: LiveCountySummary[] = [];
  for (const pCounties of countiesByProvince.values()) {
    for (const cEntry of pCounties.values()) {
      const rNames = Array.from(countyRegionNames.get(cEntry.key) || []);
      cEntry.regionsCount = rNames.length;
      cEntry.regionNames = rNames;
      allCounties.push(cEntry);
    }
  }
  allCounties.sort((a, b) => b.approved - a.approved || b.vacant - a.vacant);

  const allRegions: LiveRegionSummary[] = [];
  for (const pRegions of regionsByProvince.values()) {
    for (const rEntry of pRegions.values()) {
      allRegions.push(rEntry);
    }
  }
  allRegions.sort((a, b) => b.approved - a.approved || b.vacant - a.vacant);

  const regionsByCountyKey = new Map<string, LiveRegionSummary[]>();
  for (const [cKey, rMap] of regionsByCountyTemp.entries()) {
    const list = Array.from(rMap.values()).sort(
      (a, b) => b.approved - a.approved || b.vacant - a.vacant
    );
    regionsByCountyKey.set(cKey, list);
  }

  const topJobFamilies = Array.from(jobFamilyMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  const topUnits = Array.from(unitMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  return {
    total,
    provincesByName,
    countiesByProvince,
    regionsByProvince,
    regionsByCountyKey,
    allRegions,
    allCounties,
    topJobFamilies,
    topUnits,
    enrichedPositions,
    provincesWithPositionsCount: provincesByName.size,
    countiesWithPositionsCount: allCounties.length,
    regionsWithPositionsCount: allRegions.length,
    unmappedProvinceCount,
    unmappedCountyCount
  };
}

export function computeSubsetStats(
  items: EnrichedMapPosition[],
  includeInternalPlans: boolean
): {
  stats: LiveGeoStats;
  topJobFamilies: LiveJobFamilyStat[];
  topUnits: LiveUnitStat[];
} {
  const stats = createEmptyGeoStats();
  const famMap = new Map<string, LiveJobFamilyStat>();
  const unitMap = new Map<string, LiveUnitStat>();

  for (const item of items) {
    const pos = item.position;
    accumulatePositionIntoStats(
      stats,
      pos,
      includeInternalPlans && item.isInternalArchived
    );

    const famName = (pos.jobFamilyName || '').trim() || 'نامشخص';
    const fam = famMap.get(famName) || { name: famName, total: 0, vacant: 0 };
    fam.total += 1;
    if (pos.occupancyStatus === 'بلاتصدی') fam.vacant += 1;
    famMap.set(famName, fam);

    const unitName = (pos.management || pos.organization || '').trim() || 'نامشخص';
    const unit = unitMap.get(unitName) || { name: unitName, total: 0, vacant: 0 };
    unit.total += 1;
    if (pos.occupancyStatus === 'بلاتصدی') unit.vacant += 1;
    unitMap.set(unitName, unit);
  }

  return {
    stats,
    topJobFamilies: Array.from(famMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6),
    topUnits: Array.from(unitMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
  };
}

export function liveStatsToFacilityWorkforce(
  stats: LiveGeoStats
): {
  approvedPositions: number;
  vacantPositions: number;
  occupiedPositions: number;
  officialAndPeymani: number;
  officialWorker: number;
  fixedTerm: number;
  tempTerm: number;
  contractor: number;
} {
  return {
    approvedPositions: stats.approved,
    vacantPositions: stats.vacant,
    occupiedPositions: stats.occupied,
    officialAndPeymani: stats.officialAndPeymani,
    officialWorker: stats.officialWorker,
    fixedTerm: stats.fixedTerm,
    tempTerm: stats.tempTerm,
    contractor: stats.contractor
  };
}

const FACILITY_STOPWORDS = new Set([
  'شرکت', 'ملی', 'ایران', 'استان', 'استانی', 'منطقه', 'مناطق', 'عملیات', 'عملیاتی',
  'واحد', 'واحدهای', 'مرکز', 'مرکزی', 'اداره', 'کل', 'سازمان', 'مجتمع',
  'مجتمعهای', 'مجتمع‌های', 'طرح', 'طرحهای', 'طرح‌های', 'تاسیسات', 'تأسیسات',
  'بخش', 'شامل', 'ویژه', 'اقتصادی', 'توسعه', 'تولید', 'توزیع', 'صنعت',
  'صنایع', 'میادین', 'میدان', 'سراسر', 'سراسری', 'انبار', 'انبارهای', 'پایگاه',
  'نفت', 'گاز', 'پتروشیمی', 'پالایش', 'پالایشگاه', 'پالایشگاهی', 'پالایشگاه‌های',
  'فرآورده', 'فرآورده‌های', 'نفتی', 'گازی', 'بهره', 'برداری', 'بهره‌برداری',
  'انتقال', 'خط', 'خطوط', 'لوله', 'مخابرات', 'گازرسانی', 'ذخیره', 'سازی',
  'ذخیره‌سازی', 'پایانه', 'صادرات', 'صادراتی', 'قطب', 'هاب', 'پشتیبانی',
  'خدمات', 'فناوری', 'پژوهش', 'محصولات', 'پلیمری', 'شیمیایی', 'اوره', 'آمونیاک',
  'میعانات', 'مخازن', 'طبیعی', 'خام', 'تقویت', 'فشار', 'ایستگاه', 'ایستگاه‌های',
  'انرژی', 'دریایی', 'سکوهای', 'مشترک', 'منطقه', 'دفتر', 'مهندسی', 'مدیریت',
  'تخصصی', 'ستاد', 'راهبری', 'کشور', 'شمال', 'جنوب', 'شرق', 'غرب',
  'های', 'ها', 'در', 'از', 'به', 'با', 'و', 'یا', 'را', 'تا', 'برای', 'ره', 'امام', 'شهید'
]);

function normalizeFacilityText(text?: string | null): string {
  return (text || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/[()\[\]{}،,;:|•·\-–—/\\_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFacilityKeywords(facilityName: string): string[] {
  const norm = normalizeFacilityText(facilityName);
  const tokens = norm.split(' ').filter(t => t.length >= 3 && !FACILITY_STOPWORDS.has(t));
  const phrases: string[] = [];
  if (norm.includes('پارس جنوبی')) phrases.push('پارس جنوبی');
  if (norm.includes('مناطق نفت خیز جنوب')) phrases.push('مناطق نفت خیز جنوب');
  if (norm.includes('نفت فلات قاره')) phrases.push('فلات قاره');
  if (norm.includes('ستاره خلیج فارس')) phrases.push('ستاره خلیج فارس');
  if (norm.includes('نفت خزر')) phrases.push('نفت خزر');
  if (norm.includes('ملی حفاری')) phrases.push('ملی حفاری', 'حفاری');
  if (norm.includes('خطوط لوله و مخابرات')) phrases.push('خطوط لوله');
  if (norm.includes('منطقه پخش') || norm.includes('مناطق پخش')) phrases.push('پخش');
  if (norm.includes('انتقال گاز')) phrases.push('انتقال گاز');
  if (norm.includes('گاز استان')) phrases.push('گاز استان');
  if (norm.includes('پژوهشگاه')) phrases.push('پژوهشگاه');
  if (norm.includes('دیسپچینگ')) phrases.push('دیسپچینگ');
  if (norm.includes('ستاد مرکزی')) phrases.push('ستاد مرکزی', 'ستاد');
  if (norm.includes('فجر جم')) phrases.push('فجر جم');
  if (norm.includes('بیدبلند')) phrases.push('بیدبلند');
  if (norm.includes('تندگویان')) phrases.push('تندگویان');
  if (norm.includes('هاشمی نژاد') || norm.includes('خانگیران')) phrases.push('هاشمی نژاد', 'خانگیران');
  if (norm.includes('شوریجه')) phrases.push('شوریجه');
  if (norm.includes('زاگرس جنوبی')) phrases.push('زاگرس جنوبی');
  if (norm.includes('نفت و گاز غرب')) phrases.push('نفت و گاز غرب');
  if (norm.includes('نفت و گاز شرق')) phrases.push('نفت و گاز شرق');
  if (norm.includes('نفت و گاز پارس')) phrases.push('نفت و گاز پارس');
  if (norm.includes('نفت و گاز اروندان') || norm.includes('اروندان')) phrases.push('اروندان');

  const unique = new Set<string>([...phrases, ...tokens]);
  return Array.from(unique);
}

/**
 * Computes real FacilityWorkforceStats directly from uploaded/live organizational positions
 * for a given company, province, facility name, and city/region hint.
 */
export function matchFacilityWorkforceFromPositions(params: {
  enrichedPositions: EnrichedMapPosition[];
  companyCode: MapCompanyCode;
  provinceNorm: string;
  facilityName: string;
  facilityCity: string;
  countyName?: string | null;
}): {
  stats: {
    approvedPositions: number;
    vacantPositions: number;
    occupiedPositions: number;
    officialAndPeymani: number;
    officialWorker: number;
    fixedTerm: number;
    tempTerm: number;
    contractor: number;
  };
  matchType: 'name' | 'location';
} | null {
  const {
    enrichedPositions,
    companyCode,
    provinceNorm,
    facilityName,
    facilityCity,
    countyName
  } = params;

  const provCompItems = enrichedPositions.filter(
    item =>
      item.position.company === companyCode &&
      item.normalizedProvince === provinceNorm
  );
  if (provCompItems.length === 0) return null;

  // 1) Try matching organizational unit / management / location / title keywords
  const keywords = extractFacilityKeywords(facilityName);
  const nameMatched: EnrichedMapPosition[] = [];
  if (keywords.length > 0) {
    for (const item of provCompItems) {
      const p = item.position;
      const haystack = normalizeFacilityText(
        `${p.management || ''} ${p.organization || ''} ${p.subOrganization || ''} ${p.department || ''} ${p.title || ''} ${p.location || ''} ${item.resolvedRegionName || ''}`
      );
      if (!haystack) continue;
      const matched = keywords.some(kw => haystack.includes(kw));
      if (matched) {
        nameMatched.push(item);
      }
    }
  }

  // If facility city specifies particular cities/counties, narrow name-matches when possible
  const cityParts = facilityCity
    .split('/')
    .map(part =>
      normalizeFacilityText(
        part.replace(/^بندر\s+/, '').replace(/^جزیره\s+/, '').replace(/^شهر\s+/, '')
      )
    )
    .filter(p => p.length >= 2);
  const normCountyTarget = countyName ? normalizeCountyText(countyName) : '';

  const filterByLocation = (list: EnrichedMapPosition[]) => {
    if (cityParts.length === 0 && !normCountyTarget) return list;
    return list.filter(item => {
      const cNorm = normalizeCountyText(item.resolvedCounty);
      if (normCountyTarget && cNorm === normCountyTarget) return true;
      const locHay = normalizeFacilityText(
        `${item.resolvedCounty} ${item.resolvedRegionName} ${item.position.location || ''} ${item.position.serviceCity || ''}`
      );
      return cityParts.some(cp => {
        const cpNorm = normalizeCountyText(cp);
        return (cNorm && cpNorm && (cNorm === cpNorm || cNorm.includes(cpNorm))) || locHay.includes(cp);
      });
    });
  };

  if (nameMatched.length > 0) {
    const narrowed = filterByLocation(nameMatched);
    const chosen = narrowed.length > 0 ? narrowed : nameMatched;
    const stats = createEmptyGeoStats();
    for (const item of chosen) {
      accumulatePositionIntoStats(stats, item.position, item.isInternalArchived);
    }
    return {
      stats: liveStatsToFacilityWorkforce(stats),
      matchType: 'name'
    };
  }

  // 2) Fallback: match by county / city / region inside the same company & province
  const locMatched = filterByLocation(provCompItems);
  if (locMatched.length > 0) {
    const stats = createEmptyGeoStats();
    for (const item of locMatched) {
      accumulatePositionIntoStats(stats, item.position, item.isInternalArchived);
    }
    return {
      stats: liveStatsToFacilityWorkforce(stats),
      matchType: 'location'
    };
  }

  return null;
}
