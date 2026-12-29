import React from 'react';
import {
  Briefcase,
  Building2,
  Clock,
  GraduationCap,
  HardHat,
  Info,
  Layers,
  UserX
} from 'lucide-react';
import {
  COMPANIES,
  CompanyCode,
  InformalWorkforceEntry,
  MISSING_DATA_LABEL,
  Position,
  WaitingForPositionEntry
} from '../types';
import {
  comparePositionGrades,
  formatPositionGrade,
  normalizePositionGrade,
  parsePersianDateParts,
  toEnglishDigits,
  toPersianDigits
} from '../utils/formatters';
import { classifyInformalEmploymentType } from './InformalWorkforceTabPanel';

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
const STARRED_AND_PERSONAL_CODES = new Set(['07', '08', '13', '18', '20', '22', '25', '26', '28']);
const DEGREE_ORDER = [
  'زیر دیپلم',
  'دیپلم',
  'کاردانی',
  'کارشناسی',
  'کارشناسی ارشد',
  'دکتری',
  'دکترای غیر پزشکی',
  'دکترای درمان',
  'دکترای تخصصی درمان'
];

function normalizePostCode(raw?: string | null): string {
  const eng = toEnglishDigits((raw || '').trim());
  if (!eng) return '';
  const match = eng.match(/\b(\d{1,2})\b/);
  if (!match) return eng.replace(/\s+/g, '');
  return match[1].padStart(2, '0');
}

function hasActiveRequest(p: Position): boolean {
  return (
    p.requestStatus !== 'بدون درخواست' &&
    p.requestStatus !== 'عدم تائید' &&
    p.requestStatus !== 'درخواست حذف از نیاز جذب'
  );
}

function sortedCounts(values: (string | undefined)[], fallback = MISSING_DATA_LABEL) {
  const map = new Map<string, number>();
  for (const raw of values) {
    const label = (raw || '').trim() || fallback;
    map.set(label, (map.get(label) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      if (a.label === fallback && b.label !== fallback) return 1;
      if (b.label === fallback && a.label !== fallback) return -1;
      return b.count - a.count;
    });
}

export interface VacantWaitingReportStats {
  totalPositions: number;
  vacantTotal: number;
  vacantPct: number;
  vacantWithReq: number;
  vacantWithoutReq: number;
  vacantBlocked: number;
  vacantKey: number;
  hasValidDates: boolean;
  durationRows: { key: string; label: string; count: number }[];
  topReasons: { label: string; count: number }[];
  specialFamily56: number;
  trainee02: number;
  floatingAdvisor0304: number;
  starredPersonal: number;
  code31Veteran: number;
  terminatedStatus: number;
  waitingUploaded: boolean;
  waitingTotal: number;
  waitingAvgAge: number | null;
  waitingAvgTenure: number | null;
  waitingNearRet2y: number;
  waitingHasRetHorizon: boolean;
  waitingEmpTypes: { label: string; count: number }[];
  waitingPersonalGrades: { grade: string; count: number }[];
  waitingDegrees: { label: string; count: number }[];
  waitingReasons: { label: string; count: number }[];
}

export function computeVacantAndWaitingReportStats(
  positions: Position[],
  waitingEntries: WaitingForPositionEntry[],
  todayJalali: { year: number; month: number; day: number }
): VacantWaitingReportStats {
  const todayTotalDays = todayJalali.year * 365 + todayJalali.month * 30 + todayJalali.day;
  let vacantTotal = 0;
  let vacantWithReq = 0;
  let vacantWithoutReq = 0;
  let vacantBlocked = 0;
  let vacantKey = 0;
  let u6m = 0;
  let m6to12 = 0;
  let y1to2 = 0;
  let o2y = 0;
  let noDate = 0;
  const reasonValues: string[] = [];

  let specialFamily56 = 0;
  let trainee02 = 0;
  let floatingAdvisor0304 = 0;
  let starredPersonal = 0;
  let code31Veteran = 0;
  let terminatedStatus = 0;

  for (let i = 0; i < positions.length; i += 1) {
    const p = positions[i];
    if (p.occupancyStatus === 'بلاتصدی') {
      vacantTotal += 1;
      if (hasActiveRequest(p)) vacantWithReq += 1;
      else vacantWithoutReq += 1;
      if (p.isOrgStructureBlocked) vacantBlocked += 1;
      if (p.isKeyPosition) vacantKey += 1;

      const reason = (p.vacantReason || '').trim();
      if (reason && reason !== MISSING_DATA_LABEL && reason !== '-' && reason !== '—') {
        reasonValues.push(reason);
      }

      const rawDate = (p.vacantDate || '').trim();
      if (rawDate) {
        const parts = parsePersianDateParts(rawDate);
        const vy = Number(toEnglishDigits(parts.year || ''));
        const vm = Number(toEnglishDigits(parts.month || ''));
        const vd = Number(toEnglishDigits(parts.day || ''));
        if (Number.isFinite(vy) && vy >= 1300 && vy <= todayJalali.year + 1) {
          const safeM = Number.isFinite(vm) && vm >= 1 && vm <= 12 ? vm : 6;
          const safeD = Number.isFinite(vd) && vd >= 1 && vd <= 31 ? vd : 15;
          const diffDays = Math.max(0, todayTotalDays - (vy * 365 + safeM * 30 + safeD));
          if (diffDays < 180) u6m += 1;
          else if (diffDays < 365) m6to12 += 1;
          else if (diffDays < 730) y1to2 += 1;
          else o2y += 1;
        } else {
          noDate += 1;
        }
      } else {
        noDate += 1;
      }
    } else if (p.occupancyStatus === 'دارای شاغل') {
      const famCode = (p.jobFamilyCode || '').trim();
      const famName = (p.jobFamilyName || '').trim();
      if (famCode === '56' || famName.includes('مشاغل ویژه')) specialFamily56 += 1;

      const pCode = normalizePostCode(p.postType);
      if (pCode === '02') trainee02 += 1;
      else if (pCode === '03' || pCode === '04') floatingAdvisor0304 += 1;
      else if (pCode === '31') code31Veteran += 1;
      else if (pCode && STARRED_AND_PERSONAL_CODES.has(pCode)) starredPersonal += 1;

      if ((p.occupantServiceStatus || '').trim() === 'خاتمه خدمت') terminatedStatus += 1;
    }
  }

  let ageSum = 0;
  let ageCount = 0;
  let tenureSum = 0;
  let tenureCount = 0;
  let nearRet2y = 0;
  let hasRetHorizon = false;
  const pgMap = new Map<string, number>();

  for (const e of waitingEntries) {
    if (e.age !== undefined && Number.isFinite(e.age)) {
      ageSum += e.age;
      ageCount += 1;
    }
    if (e.tenureYears !== undefined && Number.isFinite(e.tenureYears)) {
      tenureSum += e.tenureYears;
      tenureCount += 1;
    }
    if (e.yearsToRetirement !== undefined && Number.isFinite(e.yearsToRetirement)) {
      hasRetHorizon = true;
      if (e.yearsToRetirement <= 2) nearRet2y += 1;
    }
    const pg = normalizePositionGrade(e.personalGrade) || 'فاقد پایه شخصی';
    pgMap.set(pg, (pgMap.get(pg) || 0) + 1);
  }

  const waitingPersonalGrades = Array.from(pgMap.entries())
    .map(([grade, count]) => ({ grade, count }))
    .sort((a, b) => {
      if (a.grade === 'فاقد پایه شخصی') return 1;
      if (b.grade === 'فاقد پایه شخصی') return -1;
      return comparePositionGrades(a.grade, b.grade);
    });

  return {
    totalPositions: positions.length,
    vacantTotal,
    vacantPct: positions.length > 0 ? Math.round((vacantTotal / positions.length) * 1000) / 10 : 0,
    vacantWithReq,
    vacantWithoutReq,
    vacantBlocked,
    vacantKey,
    hasValidDates: u6m + m6to12 + y1to2 + o2y > 0,
    durationRows: [
      { key: 'u6m', label: 'کمتر از ۶ ماه', count: u6m },
      { key: '6to12', label: '۶ تا ۱۲ ماه', count: m6to12 },
      { key: '1to2y', label: '۱ تا ۲ سال', count: y1to2 },
      { key: 'o2y', label: 'بیش از ۲ سال', count: o2y },
      { key: 'none', label: 'فاقد تاریخ', count: noDate }
    ],
    topReasons: sortedCounts(reasonValues).slice(0, 6),
    specialFamily56,
    trainee02,
    floatingAdvisor0304,
    starredPersonal,
    code31Veteran,
    terminatedStatus,
    waitingUploaded: waitingEntries.length > 0,
    waitingTotal: waitingEntries.length,
    waitingAvgAge: ageCount > 0 ? Math.round((ageSum / ageCount) * 10) / 10 : null,
    waitingAvgTenure: tenureCount > 0 ? Math.round((tenureSum / tenureCount) * 10) / 10 : null,
    waitingNearRet2y: nearRet2y,
    waitingHasRetHorizon: hasRetHorizon,
    waitingEmpTypes: sortedCounts(waitingEntries.map(e => e.employmentType)),
    waitingPersonalGrades,
    waitingDegrees: sortedCounts(waitingEntries.map(e => e.degree)),
    waitingReasons: sortedCounts(waitingEntries.map(e => e.waitingReason)).slice(0, 6)
  };
}

export interface InformalReportStats {
  total: number;
  fixedTermCount: number;
  contractorCount: number;
  tempContractCount: number;
  hasUploadedContractors: boolean;
  hasUploadedTemp: boolean;
  companyRows: {
    code: CompanyCode;
    contractor: number;
    temp_contract: number;
    fixed_term: number;
    total: number;
  }[];
  degrees: { label: string; count: number }[];
  activities: { label: string; count: number }[];
  contractorFirms: { label: string; count: number }[];
}

export function computeInformalWorkforceReportStats(
  positions: Position[],
  contractorEntries: InformalWorkforceEntry[],
  tempContractEntries: InformalWorkforceEntry[]
): InformalReportStats {
  const hasUploadedContractors = contractorEntries.length > 0;
  const hasUploadedTemp = tempContractEntries.length > 0;

  let fixedTermCount = 0;
  let mainContractorCount = 0;
  let mainTempCount = 0;

  const companyMap = new Map<
    CompanyCode,
    { code: CompanyCode; contractor: number; temp_contract: number; fixed_term: number; total: number }
  >();
  const registerComp = (code: CompanyCode | undefined, key: 'contractor' | 'temp_contract' | 'fixed_term') => {
    if (!code) return;
    const row = companyMap.get(code) || {
      code,
      contractor: 0,
      temp_contract: 0,
      fixed_term: 0,
      total: 0
    };
    row[key] += 1;
    row.total += 1;
    companyMap.set(code, row);
  };

  const degreeValues: (string | undefined)[] = [];
  const activityValues: (string | undefined)[] = [];

  for (let i = 0; i < positions.length; i += 1) {
    const p = positions[i];
    if (p.occupancyStatus !== 'دارای شاغل') continue;
    const cat = classifyInformalEmploymentType(p.employmentType);
    if (!cat) continue;
    if (cat === 'fixed_term') {
      fixedTermCount += 1;
    } else if (cat === 'contractor') {
      if (hasUploadedContractors) continue;
      mainContractorCount += 1;
    } else if (cat === 'temp_contract') {
      if (hasUploadedTemp) continue;
      mainTempCount += 1;
    }
    registerComp(p.company, cat);
    degreeValues.push(p.occupantDegreeLevel);
    activityValues.push(p.jobFamilyName || p.title);
  }

  for (const e of contractorEntries) {
    registerComp(e.company, 'contractor');
    degreeValues.push(e.degree);
    activityValues.push(e.jobTitle || e.department);
  }

  for (const e of tempContractEntries) {
    registerComp(e.company, 'temp_contract');
    degreeValues.push(e.degree);
    activityValues.push(e.jobTitle || e.department);
  }

  const contractorCount = hasUploadedContractors ? contractorEntries.length : mainContractorCount;
  const tempContractCount = hasUploadedTemp ? tempContractEntries.length : mainTempCount;
  const total = fixedTermCount + contractorCount + tempContractCount;

  const degrees = sortedCounts(degreeValues).sort((a, b) => {
    const ia = DEGREE_ORDER.indexOf(a.label);
    const ib = DEGREE_ORDER.indexOf(b.label);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return b.count - a.count;
  });

  return {
    total,
    fixedTermCount,
    contractorCount,
    tempContractCount,
    hasUploadedContractors,
    hasUploadedTemp,
    companyRows: COMPANY_ORDER.map(c => companyMap.get(c)).filter(
      (r): r is NonNullable<typeof r> => Boolean(r && r.total > 0)
    ),
    degrees,
    activities: sortedCounts(activityValues).slice(0, 10),
    contractorFirms: sortedCounts(
      contractorEntries.map(e => e.contractorCompany).filter(Boolean)
    ).slice(0, 6)
  };
}

export const AnalyticalVacantWaitingReportSection: React.FC<{
  stats: VacantWaitingReportStats;
}> = ({ stats }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <UserX className="w-4 h-4 text-violet-600" />
          <span>وضعیت سمت‌های بلاتصدی، افراد منتظر سمت و سمت‌های ویژه</span>
        </h4>
        <span className="text-[11px] font-vazir-fd text-slate-500">
          تلفیق فایل اصلی سمت‌ها و فایل مجزای افراد منتظر سمت
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-vazir-fd tabular-nums">
        <div className="rounded-xl bg-rose-50/60 border border-rose-200/70 p-3">
          <div className="text-[10.5px] font-bold text-rose-800">سمت‌های بلاتصدی</div>
          <div className="flex items-baseline gap-1.5 mt-0.5">
            <span className="text-xl font-extrabold text-rose-700">{toPersianDigits(stats.vacantTotal)}</span>
            <span className="text-[11px] font-bold text-rose-600">({toPersianDigits(stats.vacantPct)}٪)</span>
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            با درخواست: {toPersianDigits(stats.vacantWithReq)} · بدون درخواست: {toPersianDigits(stats.vacantWithoutReq)}
          </div>
        </div>
        <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-3">
          <div className="text-[10.5px] font-bold text-amber-800">بلوکه ساختار و سمت کلیدی بلاتصدی</div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-xl font-extrabold text-amber-700">{toPersianDigits(stats.vacantBlocked)}</span>
            <span className="text-[10.5px] text-slate-600">کلیدی: {toPersianDigits(stats.vacantKey)}</span>
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">از مجموع سمت‌های بلاتصدی برش فعلی</div>
        </div>
        <div className="rounded-xl bg-violet-50/60 border border-violet-200/70 p-3">
          <div className="text-[10.5px] font-bold text-violet-900">افراد منتظر سمت (فایل مجزا)</div>
          <div className="text-xl font-extrabold text-violet-800 mt-0.5">
            {stats.waitingUploaded ? `${toPersianDigits(stats.waitingTotal)} نفر` : 'منتظر بارگذاری'}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            {stats.waitingUploaded && stats.waitingAvgAge !== null
              ? `میانگین سن: ${toPersianDigits(stats.waitingAvgAge)} سال`
              : 'رسمی، پیمانی، کارگر رسمی و مدت معین'}
          </div>
        </div>
        <div className="rounded-xl bg-purple-50/60 border border-purple-200/70 p-3">
          <div className="text-[10.5px] font-bold text-purple-900">سمت‌های ویژه و خاتمه خدمت</div>
          <div className="text-xl font-extrabold text-purple-800 mt-0.5">
            {toPersianDigits(
              stats.specialFamily56 +
                stats.trainee02 +
                stats.floatingAdvisor0304 +
                stats.starredPersonal +
                stats.code31Veteran
            )}
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">
            خاتمه خدمت: {toPersianDigits(stats.terminatedStatus)} نفر
          </div>
        </div>
      </div>

      {/* Details 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Vacant Details */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-3">
          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-rose-600" />
            <span>جزئیات سمت‌های بلاتصدی و شاخص‌های ویژه</span>
          </div>

          {stats.hasValidDates && (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-semibold text-slate-600 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>قدمت بلاتصدی</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-center font-vazir-fd tabular-nums">
                {stats.durationRows.map(d => (
                  <div key={d.key} className="rounded-lg bg-white border border-slate-200 py-1.5 px-1">
                    <div className="text-[9.5px] text-slate-500">{d.label}</div>
                    <div className="text-xs font-extrabold text-slate-900">{toPersianDigits(d.count)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {stats.topReasons.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[10.5px] font-vazir-fd">
              {stats.topReasons.map(r => (
                <span key={r.label} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  {r.label}: <strong>{toPersianDigits(r.count)}</strong>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 text-[10.5px] font-vazir-fd pt-1 border-t border-slate-200/70">
            <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200/70">
              مشاغل ویژه ۵۶: <strong>{toPersianDigits(stats.specialFamily56)}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200/70">
              کارآموز ۰۲: <strong>{toPersianDigits(stats.trainee02)}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-900 border border-indigo-200/70">
              مشاور/شناور ۰۳ و ۰۴: <strong>{toPersianDigits(stats.floatingAdvisor0304)}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200/70">
              ستاره‌دار: <strong>{toPersianDigits(stats.starredPersonal)}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200/70">
              ایثارگری ۳۱: <strong>{toPersianDigits(stats.code31Veteran)}</strong>
            </span>
          </div>
        </div>

        {/* Waiting-for-position Details */}
        <div className="rounded-xl border border-violet-200/80 bg-violet-50/40 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-violet-950 flex items-center gap-1.5">
            <UserX className="w-3.5 h-3.5 text-violet-700" />
            <span>وضعیت افراد منتظر سمت (بدون پایه سمت)</span>
          </div>

          {!stats.waitingUploaded ? (
            <div className="flex items-start gap-2 text-[11px] text-violet-950/85 bg-white/80 border border-violet-200/70 rounded-lg p-3 leading-relaxed">
              <Info className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
              <span>
                فایل اکسل مجزای افراد منتظر سمت هنوز در بخش داشبورد («وضعیت سمتهای بلاتصدی و شاغلین منتظر/ بلاسمت») بارگذاری نشده است. پس از بارگذاری آن فایل، آمار سن، سابقه، پایه شخصی، تحصیلات و علت انتظار سمت به‌صورت خودکار در این گزارش تحلیلی لحاظ خواهد شد.
              </span>
            </div>
          ) : (
            <div className="space-y-2 text-[10.5px] font-vazir-fd">
              <div className="flex flex-wrap gap-1.5">
                {stats.waitingAvgAge !== null && (
                  <span className="px-2 py-0.5 rounded bg-white border border-violet-200 text-slate-800">
                    میانگین سن: <strong>{toPersianDigits(stats.waitingAvgAge)} سال</strong>
                  </span>
                )}
                {stats.waitingAvgTenure !== null && (
                  <span className="px-2 py-0.5 rounded bg-white border border-violet-200 text-slate-800">
                    میانگین سابقه: <strong>{toPersianDigits(stats.waitingAvgTenure)} سال</strong>
                  </span>
                )}
                {stats.waitingHasRetHorizon && (
                  <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800">
                    آستانه بازنشستگی (۲ سال): <strong>{toPersianDigits(stats.waitingNearRet2y)} نفر</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {stats.waitingEmpTypes.map(item => (
                  <span key={item.label} className="px-2 py-0.5 rounded bg-white border border-violet-200/70 text-violet-900">
                    {item.label}: <strong>{toPersianDigits(item.count)}</strong>
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-1">
                {stats.waitingPersonalGrades.slice(0, 10).map(g => (
                  <span key={g.grade} className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200/70 text-amber-900">
                    {g.grade === 'فاقد پایه شخصی' ? g.grade : `پایه شخصی ${formatPositionGrade(g.grade)}`}:{' '}
                    <strong>{toPersianDigits(g.count)}</strong>
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-1">
                {stats.waitingDegrees.slice(0, 6).map(d => (
                  <span key={d.label} className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200/70 text-emerald-900">
                    {d.label}: <strong>{toPersianDigits(d.count)}</strong>
                  </span>
                ))}
              </div>

              {stats.waitingReasons.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {stats.waitingReasons.map(r => (
                    <span key={r.label} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                      علت ({r.label}): <strong>{toPersianDigits(r.count)}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const AnalyticalInformalWorkforceReportSection: React.FC<{
  stats: InformalReportStats;
}> = ({ stats }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <HardHat className="w-4 h-4 text-cyan-700" />
          <span>نیروهای غیر رسمی (کارگری-غیر رسمی)</span>
        </h4>
        <span className="text-[11px] font-vazir-fd text-slate-500">
          مدت معین (فایل اصلی) · پیمانکاری و مدت موقت (فایل‌های مستقل)
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-vazir-fd tabular-nums">
        <div className="rounded-xl bg-cyan-50/60 border border-cyan-200/70 p-3">
          <div className="text-[10.5px] font-bold text-cyan-900">جمع کل نیروهای غیر رسمی</div>
          <div className="text-xl font-extrabold text-cyan-800 mt-0.5">
            {toPersianDigits(stats.total)} <span className="text-xs font-semibold">نفر</span>
          </div>
          <div className="text-[10px] text-slate-600 mt-0.5">تجمیع داده‌های موجود</div>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
          <div className="text-[10.5px] font-bold text-slate-700">پیمانکاری</div>
          <div className="text-xl font-extrabold text-slate-800 mt-0.5">
            {toPersianDigits(stats.contractorCount)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {stats.hasUploadedContractors ? 'از فایل مستقل اکسل' : 'فایل مستقل هنوز بارگذاری نشده'}
          </div>
        </div>
        <div className="rounded-xl bg-orange-50/60 border border-orange-200/70 p-3">
          <div className="text-[10.5px] font-bold text-orange-800">قرارداد مدت موقت</div>
          <div className="text-xl font-extrabold text-orange-700 mt-0.5">
            {toPersianDigits(stats.tempContractCount)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {stats.hasUploadedTemp ? 'از فایل مستقل اکسل' : 'فایل مستقل هنوز بارگذاری نشده'}
          </div>
        </div>
        <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-3">
          <div className="text-[10.5px] font-bold text-amber-800">قرارداد مدت معین</div>
          <div className="text-xl font-extrabold text-amber-700 mt-0.5">
            {toPersianDigits(stats.fixedTermCount)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">مستخرج از فایل اصلی</div>
        </div>
      </div>

      {stats.total === 0 ? (
        <div className="flex items-start gap-2 text-[11px] text-cyan-950 bg-cyan-50/50 border border-cyan-200/70 rounded-xl p-3.5 leading-relaxed">
          <Info className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
          <span>
            در حال حاضر رکوردی از نیروهای غیر رسمی در برش انتخاب‌شده ثبت نشده است. اطلاعات نیروهای قرارداد مدت معین از فایل اصلی سمت‌ها خوانده می‌شود و فایل‌های اکسل پیمانکاری و قرارداد مدت موقت را می‌توانید در بخش داشبورد («نیروهای غیر رسمی») بارگذاری کنید.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stats.companyRows.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-cyan-700" />
                <span>تفکیک بر اساس شرکت اصلی</span>
              </div>
              <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                <thead className="bg-slate-100/70 text-[10.5px] font-bold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-3">شرکت</th>
                    <th className="py-1.5 px-2 text-center">پیمانکاری</th>
                    <th className="py-1.5 px-2 text-center">مدت موقت</th>
                    <th className="py-1.5 px-2 text-center">مدت معین</th>
                    <th className="py-1.5 px-2 text-center">جمع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.companyRows.map(r => (
                    <tr key={r.code}>
                      <td className="py-1.5 px-3 font-semibold text-slate-800">{COMPANIES[r.code].shortName}</td>
                      <td className="py-1.5 px-2 text-center text-slate-700">{toPersianDigits(r.contractor)}</td>
                      <td className="py-1.5 px-2 text-center text-orange-700">{toPersianDigits(r.temp_contract)}</td>
                      <td className="py-1.5 px-2 text-center text-amber-700">{toPersianDigits(r.fixed_term)}</td>
                      <td className="py-1.5 px-2 text-center font-bold text-cyan-800">{toPersianDigits(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-cyan-700" />
                <span>سطح تحصیلات نیروهای غیر رسمی</span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-vazir-fd">
                {stats.degrees.map(d => (
                  <span key={d.label} className="px-2 py-0.5 rounded bg-cyan-50 border border-cyan-200/70 text-cyan-950">
                    {d.label}: <strong>{toPersianDigits(d.count)}</strong>
                  </span>
                ))}
              </div>
            </div>

            {stats.activities.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/70">
                <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-cyan-700" />
                  <span>حوزه‌ها / فعالیت‌های پرتکرار</span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10.5px] font-vazir-fd">
                  {stats.activities.map(a => (
                    <span key={a.label} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                      {a.label}: <strong>{toPersianDigits(a.count)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {stats.contractorFirms.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/70">
                <div className="text-[11px] font-bold text-slate-700">شرکت‌های پیمانکار</div>
                <div className="flex flex-wrap gap-1.5 text-[10.5px] font-vazir-fd">
                  {stats.contractorFirms.map(f => (
                    <span key={f.label} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                      {f.label}: <strong>{toPersianDigits(f.count)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
