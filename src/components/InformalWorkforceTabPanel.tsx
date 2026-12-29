import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HardHat,
  Info,
  Layers,
  Search,
  Trash2,
  Upload
} from 'lucide-react';
import { ExportActionsMenu } from './ExportActionsMenu';
import {
  COMPANIES,
  CompanyCode,
  InformalWorkforceEntry,
  MISSING_DATA_LABEL,
  Position
} from '../types';
import { matchesNormalizedSearch, toPersianDigits } from '../utils/formatters';
import {
  UploadedInformalCategory,
  downloadInformalTemplate,
  parseInformalWorkforceFile
} from '../utils/informalWorkforceParser';
import {
  clearInformalEntriesFromDb,
  loadInformalEntriesFromDb,
  saveInformalEntriesToDb
} from '../utils/positionsStorage';

interface InformalWorkforceTabPanelProps {
  positions: Position[];
  todayJalali?: { year: number; month: number; day: number };
  onSelectPosition: (pos: Position) => void;
  showCompanyBreakdown: boolean;
}

type InformalCategory = 'contractor' | 'temp_contract' | 'fixed_term';

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

const INFORMAL_META_KEYS: Record<UploadedInformalCategory, string> = {
  contractor: 'mop_informal_contractor_meta_v1',
  temp_contract: 'mop_informal_temp_contract_meta_v1'
};

export function classifyInformalEmploymentType(
  rawType?: string | null
): InformalCategory | null {
  const compact = (rawType || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\s\-–—_]+/g, '');
  if (!compact) return null;
  if (compact.includes('پیمانکاری')) return 'contractor';
  if (compact.includes('مدتموقت')) return 'temp_contract';
  if (compact.includes('مدتمعین')) return 'fixed_term';
  return null;
}

const CATEGORY_LABELS: Record<InformalCategory, string> = {
  contractor: 'پیمانکاری',
  temp_contract: 'قرارداد مدت موقت',
  fixed_term: 'قرارداد مدت معین'
};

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

interface UnifiedInformalRow {
  id: string;
  category: InformalCategory;
  source: 'main' | 'upload';
  name: string;
  code: string;
  label: string;
  activity: string;
  degree: string;
  companyCode?: CompanyCode;
  companyLabel: string;
  contractorCompany?: string;
  positionRef?: Position;
}

export const InformalWorkforceTabPanel: React.FC<InformalWorkforceTabPanelProps> = ({
  positions,
  todayJalali = { year: 1404, month: 1, day: 1 },
  onSelectPosition,
  showCompanyBreakdown
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | InformalCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Separate uploaded Excel states for Contractor & Temporary Contract
  const contractorInputRef = useRef<HTMLInputElement | null>(null);
  const tempContractInputRef = useRef<HTMLInputElement | null>(null);
  const rosterCardRef = useRef<HTMLDivElement | null>(null);
  const companyBreakdownRef = useRef<HTMLDivElement | null>(null);
  const summaryCardRef = useRef<HTMLDivElement | null>(null);

  const [contractorEntries, setContractorEntries] = useState<InformalWorkforceEntry[]>([]);
  const [tempContractEntries, setTempContractEntries] = useState<InformalWorkforceEntry[]>([]);
  const [contractorMeta, setContractorMeta] = useState<{ fileName: string; sheetName: string } | null>(null);
  const [tempContractMeta, setTempContractMeta] = useState<{ fileName: string; sheetName: string } | null>(null);
  const [uploadingCategory, setUploadingCategory] = useState<UploadedInformalCategory | null>(null);
  const [uploadError, setUploadError] = useState<{ category: UploadedInformalCategory; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    const readMeta = (cat: UploadedInformalCategory) => {
      try {
        const raw = window.localStorage.getItem(INFORMAL_META_KEYS[cat]);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { fileName?: string; sheetName?: string };
        return parsed.fileName
          ? { fileName: parsed.fileName, sheetName: parsed.sheetName || '' }
          : null;
      } catch {
        return null;
      }
    };

    void loadInformalEntriesFromDb('contractor').then(saved => {
      if (!active || !saved || saved.length === 0) return;
      setContractorEntries(saved);
      setContractorMeta(readMeta('contractor'));
    });

    void loadInformalEntriesFromDb('temp_contract').then(saved => {
      if (!active || !saved || saved.length === 0) return;
      setTempContractEntries(saved);
      setTempContractMeta(readMeta('temp_contract'));
    });

    return () => {
      active = false;
    };
  }, []);

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    category: UploadedInformalCategory
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadingCategory(category);
    try {
      const result = await parseInformalWorkforceFile(file, category, todayJalali);
      const nextMeta = { fileName: file.name, sheetName: result.sheetName };
      if (category === 'contractor') {
        setContractorEntries(result.entries);
        setContractorMeta(nextMeta);
      } else {
        setTempContractEntries(result.entries);
        setTempContractMeta(nextMeta);
      }
      setCategoryFilter(category);
      await saveInformalEntriesToDb(category, result.entries);
      try {
        window.localStorage.setItem(INFORMAL_META_KEYS[category], JSON.stringify(nextMeta));
      } catch {
        // ignore
      }
    } catch (err) {
      setUploadError({
        category,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'خطا در خواندن فایل اکسل. لطفاً فایل معتبر (.xlsx / .xls / .csv) انتخاب کنید.'
      });
    } finally {
      setUploadingCategory(null);
    }
  };

  const handleClearCategory = async (category: UploadedInformalCategory) => {
    if (category === 'contractor') {
      setContractorEntries([]);
      setContractorMeta(null);
    } else {
      setTempContractEntries([]);
      setTempContractMeta(null);
    }
    if (uploadError?.category === category) setUploadError(null);
    await clearInformalEntriesFromDb(category);
    try {
      window.localStorage.removeItem(INFORMAL_META_KEYS[category]);
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    let totalOccupiedMain = 0;
    const rows: UnifiedInformalRow[] = [];

    const companyMap = new Map<
      CompanyCode,
      {
        code: CompanyCode;
        contractor: number;
        temp_contract: number;
        fixed_term: number;
        total: number;
      }
    >();
    const activityMap = new Map<string, number>();
    const degreeMap = new Map<string, number>();
    const contractorFirmMap = new Map<string, number>();
    const genderMap = new Map<string, number>();

    const registerCompany = (code: CompanyCode | undefined, cat: InformalCategory) => {
      if (!code) return;
      const comp = companyMap.get(code) || {
        code,
        contractor: 0,
        temp_contract: 0,
        fixed_term: 0,
        total: 0
      };
      comp[cat] += 1;
      comp.total += 1;
      companyMap.set(code, comp);
    };

    // 1. Fixed-term contract (قرارداد مدت معین) from main uploaded positions file
    let fixedTermCount = 0;
    let mainContractorCount = 0;
    let mainTempCount = 0;
    const hasUploadedContractors = contractorEntries.length > 0;
    const hasUploadedTemp = tempContractEntries.length > 0;

    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];
      if (p.occupancyStatus !== 'دارای شاغل') continue;
      totalOccupiedMain += 1;

      const cat = classifyInformalEmploymentType(p.employmentType);
      if (!cat) continue;

      if (cat === 'fixed_term') {
        fixedTermCount += 1;
      } else if (cat === 'contractor') {
        if (hasUploadedContractors) continue; // prefer dedicated uploaded file
        mainContractorCount += 1;
      } else if (cat === 'temp_contract') {
        if (hasUploadedTemp) continue; // prefer dedicated uploaded file
        mainTempCount += 1;
      }

      const displayLabel = (p.employmentType || '').trim() || CATEGORY_LABELS[cat];
      const act = (p.jobFamilyName || '').trim() || MISSING_DATA_LABEL;
      const deg = (p.occupantDegreeLevel || '').trim() || MISSING_DATA_LABEL;

      rows.push({
        id: `main-${p.id}`,
        category: cat,
        source: 'main',
        name: p.occupantName || MISSING_DATA_LABEL,
        code: p.occupantPersonnelCode || '',
        label: displayLabel,
        activity: p.title,
        degree: deg,
        companyCode: p.company,
        companyLabel: COMPANIES[p.company].shortName,
        positionRef: p
      });

      registerCompany(p.company, cat);
      activityMap.set(act, (activityMap.get(act) || 0) + 1);
      degreeMap.set(deg, (degreeMap.get(deg) || 0) + 1);
    }

    // 2. Separately uploaded Contractors (پیمانکاری)
    for (const e of contractorEntries) {
      const deg = (e.degree || '').trim() || MISSING_DATA_LABEL;
      const act = (e.jobTitle || e.department || '').trim() || MISSING_DATA_LABEL;
      rows.push({
        id: e.id,
        category: 'contractor',
        source: 'upload',
        name: e.fullName || MISSING_DATA_LABEL,
        code: e.personnelCode || '',
        label: 'پیمانکاری',
        activity: act,
        degree: deg,
        companyCode: e.company,
        companyLabel: e.company ? COMPANIES[e.company].shortName : e.companyName || MISSING_DATA_LABEL,
        contractorCompany: e.contractorCompany
      });
      registerCompany(e.company, 'contractor');
      activityMap.set(act, (activityMap.get(act) || 0) + 1);
      degreeMap.set(deg, (degreeMap.get(deg) || 0) + 1);
      if (e.contractorCompany) {
        contractorFirmMap.set(
          e.contractorCompany,
          (contractorFirmMap.get(e.contractorCompany) || 0) + 1
        );
      }
      if (e.gender) genderMap.set(e.gender, (genderMap.get(e.gender) || 0) + 1);
    }

    // 3. Separately uploaded Temporary Contracts (قرارداد مدت موقت)
    for (const e of tempContractEntries) {
      const deg = (e.degree || '').trim() || MISSING_DATA_LABEL;
      const act = (e.jobTitle || e.department || '').trim() || MISSING_DATA_LABEL;
      rows.push({
        id: e.id,
        category: 'temp_contract',
        source: 'upload',
        name: e.fullName || MISSING_DATA_LABEL,
        code: e.personnelCode || '',
        label: 'قرارداد مدت موقت',
        activity: act,
        degree: deg,
        companyCode: e.company,
        companyLabel: e.company ? COMPANIES[e.company].shortName : e.companyName || MISSING_DATA_LABEL
      });
      registerCompany(e.company, 'temp_contract');
      activityMap.set(act, (activityMap.get(act) || 0) + 1);
      degreeMap.set(deg, (degreeMap.get(deg) || 0) + 1);
      if (e.gender) genderMap.set(e.gender, (genderMap.get(e.gender) || 0) + 1);
    }

    const contractorCount = hasUploadedContractors
      ? contractorEntries.length
      : mainContractorCount;
    const tempContractCount = hasUploadedTemp
      ? tempContractEntries.length
      : mainTempCount;
    const informalTotal = rows.length;

    const companyRows = COMPANY_ORDER.map(c => companyMap.get(c)).filter(
      (r): r is NonNullable<typeof r> => Boolean(r && r.total > 0)
    );
    const activityRows = Array.from(activityMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    const degreeRows = Array.from(degreeMap.entries())
      .map(([degree, count]) => ({ degree, count }))
      .sort((a, b) => {
        const ia = DEGREE_ORDER.indexOf(a.degree);
        const ib = DEGREE_ORDER.indexOf(b.degree);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return b.count - a.count;
      });
    const topContractorFirms = Array.from(contractorFirmMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const genderRows = Array.from(genderMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    return {
      totalOccupiedMain,
      informalTotal,
      contractorCount,
      tempContractCount,
      fixedTermCount,
      hasUploadedContractors,
      hasUploadedTemp,
      rows,
      companyRows,
      activityRows,
      degreeRows,
      topContractorFirms,
      genderRows
    };
  }, [positions, contractorEntries, tempContractEntries]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim();
    return stats.rows
      .filter(item => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          matchesNormalizedSearch(item.name, q) ||
          matchesNormalizedSearch(item.code, q) ||
          matchesNormalizedSearch(item.activity, q) ||
          matchesNormalizedSearch(item.label, q) ||
          matchesNormalizedSearch(item.companyLabel, q) ||
          matchesNormalizedSearch(item.contractorCompany || '', q)
        );
      })
      .slice(0, 60);
  }, [stats.rows, categoryFilter, searchQuery]);

  return (
    <>
      <input
        ref={contractorInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={e => void handleFileUpload(e, 'contractor')}
        className="hidden"
      />
      <input
        ref={tempContractInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={e => void handleFileUpload(e, 'temp_contract')}
        className="hidden"
      />

      {/* 1. Domain Note Banner */}
      <div className="lg:col-span-2 rounded-2xl border border-cyan-200/80 bg-cyan-50/60 p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-800 flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" />
        </div>
        <div className="text-xs leading-6 text-cyan-950 space-y-1">
          <div className="font-bold">
            منابع اطلاعاتی نیروهای غیر رسمی (کارگری-غیر رسمی)
          </div>
          <p className="text-cyan-900/85">
            اطلاعات نیروهای <strong>قرارداد مدت معین</strong> به‌صورت خودکار از <strong>فایل اصلی سمت‌های سازمانی</strong> خوانده می‌شود، اما اطلاعات نیروهای <strong>پیمانکاری</strong> و <strong>قرارداد مدت موقت</strong> هرکدام باید به‌صورت مستقل و جداگانه از طریق کارت‌های بارگذاری زیر آپلود شوند.
          </p>
        </div>
      </div>

      {/* 2. Summary KPI Cards */}
      <div className="lg:col-span-2 grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="text-[11px] font-bold text-slate-500">جمع کل نیروهای غیر رسمی</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-cyan-800">
              {toPersianDigits(stats.informalTotal)}
            </span>
            <span className="text-xs text-slate-500">نفر</span>
          </div>
          <div className="text-[10.5px] text-slate-500">
            تجمیع فایل اصلی و فایل‌های مستقل
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-500">پیمانکاری</span>
            <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
              فایل مجزا
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-slate-800">
              {toPersianDigits(stats.contractorCount)}
            </span>
            <span className="text-xs text-slate-500">نفر</span>
          </div>
          <div className="text-[10.5px] text-slate-500">
            {stats.hasUploadedContractors ? 'بارگذاری‌شده از فایل مستقل' : 'منتظر بارگذاری فایل اکسل'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-500">قرارداد مدت موقت</span>
            <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-orange-50 text-orange-700">
              فایل مجزا
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-orange-700">
              {toPersianDigits(stats.tempContractCount)}
            </span>
            <span className="text-xs text-slate-500">نفر</span>
          </div>
          <div className="text-[10.5px] text-slate-500">
            {stats.hasUploadedTemp ? 'بارگذاری‌شده از فایل مستقل' : 'منتظر بارگذاری فایل اکسل'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-slate-500">قرارداد مدت معین</span>
            <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
              فایل اصلی
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-amber-700">
              {toPersianDigits(stats.fixedTermCount)}
            </span>
            <span className="text-xs text-slate-500">نفر</span>
          </div>
          <div className="text-[10.5px] text-slate-500 font-vazir-fd">
            از مجموع {toPersianDigits(stats.totalOccupiedMain)} شاغل فایل اصلی
          </div>
        </div>
      </div>

      {/* 3. Dedicated Separate Upload Panels for Contractor & Temporary Contract */}
      <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Contractor Upload Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-bold text-slate-800">
                  فایل مستقل نیروهای پیمانکاری
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {contractorMeta
                    ? `${contractorMeta.fileName} · ${toPersianDigits(contractorEntries.length)} نفر`
                    : 'هنوز فایل جداگانه‌ای بارگذاری نشده است'}
                </div>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${
                stats.hasUploadedContractors
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {stats.hasUploadedContractors ? 'بارگذاری‌شده' : 'منتظر فایل'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => contractorInputRef.current?.click()}
              disabled={uploadingCategory === 'contractor'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white text-[11.5px] font-bold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploadingCategory === 'contractor'
                  ? 'در حال پردازش...'
                  : stats.hasUploadedContractors
                  ? 'جایگزینی اکسل پیمانکاری'
                  : 'بارگذاری اکسل پیمانکاری'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => downloadInformalTemplate('contractor')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>قالب اکسل</span>
            </button>
            {stats.hasUploadedContractors && (
              <button
                type="button"
                onClick={() => void handleClearCategory('contractor')}
                title="حذف فایل پیمانکاری"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            )}
          </div>
          {uploadError?.category === 'contractor' && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{uploadError.message}</span>
            </div>
          )}
        </div>

        {/* Temporary Contract Upload Card */}
        <div className="bg-white rounded-2xl border border-orange-200/80 shadow-xs p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-bold text-slate-800">
                  فایل مستقل قرارداد مدت موقت
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {tempContractMeta
                    ? `${tempContractMeta.fileName} · ${toPersianDigits(tempContractEntries.length)} نفر`
                    : 'هنوز فایل جداگانه‌ای بارگذاری نشده است'}
                </div>
              </div>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${
                stats.hasUploadedTemp
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-orange-50 text-orange-700 border border-orange-200/70'
              }`}
            >
              {stats.hasUploadedTemp ? 'بارگذاری‌شده' : 'منتظر فایل'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => tempContractInputRef.current?.click()}
              disabled={uploadingCategory === 'temp_contract'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-[11.5px] font-bold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploadingCategory === 'temp_contract'
                  ? 'در حال پردازش...'
                  : stats.hasUploadedTemp
                  ? 'جایگزینی اکسل مدت موقت'
                  : 'بارگذاری اکسل مدت موقت'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => downloadInformalTemplate('temp_contract')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>قالب اکسل</span>
            </button>
            {stats.hasUploadedTemp && (
              <button
                type="button"
                onClick={() => void handleClearCategory('temp_contract')}
                title="حذف فایل قرارداد مدت موقت"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            )}
          </div>
          {uploadError?.category === 'temp_contract' && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{uploadError.message}</span>
            </div>
          )}
        </div>
      </div>

      {/* 4. Empty State or Combined Analytics */}
      {stats.informalTotal === 0 ? (
        <div className="lg:col-span-2 bg-white rounded-2xl border border-dashed border-cyan-300/90 p-8 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-cyan-50 text-cyan-700 flex items-center justify-center mx-auto">
            <HardHat className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-slate-800">
            هنوز رکوردی از نیروهای غیر رسمی در دسترس نیست
          </div>
          <p className="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
            نیروهای قرارداد مدت معین پس از بارگذاری فایل اصلی سمت‌ها نمایش داده می‌شوند و فایل اکسل نیروهای پیمانکاری و قرارداد مدت موقت را می‌توانید از دو کارت بالا به‌صورت مستقل بارگذاری کنید.
          </p>
        </div>
      ) : (
        <>
          {showCompanyBreakdown && stats.companyRows.length > 0 && (
            <div
              ref={companyBreakdownRef}
              data-export-managed="true"
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-cyan-700 shrink-0" />
                  <span>تفکیک نیروهای غیر رسمی بر اساس شرکت اصلی</span>
                </h3>
                <ExportActionsMenu
                  title="تفکیک نیروهای غیر رسمی بر اساس شرکت اصلی"
                  targetRef={companyBreakdownRef}
                  hasExcel
                  size="xs"
                  variant="light"
                />
              </div>
              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                  <thead className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">شرکت / ستاد</th>
                      <th className="py-2 px-2 text-center">پیمانکاری</th>
                      <th className="py-2 px-2 text-center">مدت موقت</th>
                      <th className="py-2 px-2 text-center">مدت معین</th>
                      <th className="py-2 px-2 text-center">جمع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.companyRows.map(r => (
                      <tr key={r.code} className="hover:bg-slate-50/90">
                        <td className="py-2 px-3 font-bold text-slate-800">
                          {COMPANIES[r.code].shortName}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-700">
                          {toPersianDigits(r.contractor)}
                        </td>
                        <td className="py-2 px-2 text-center text-orange-700 font-semibold">
                          {toPersianDigits(r.temp_contract)}
                        </td>
                        <td className="py-2 px-2 text-center text-amber-700 font-semibold">
                          {toPersianDigits(r.fixed_term)}
                        </td>
                        <td className="py-2 px-2 text-center font-extrabold text-cyan-800">
                          {toPersianDigits(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div
            ref={summaryCardRef}
            data-export-managed="true"
            className={`bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 ${
              showCompanyBreakdown && stats.companyRows.length > 0 ? '' : 'lg:col-span-2'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-cyan-700 shrink-0" />
                  <span>تفکیک بر اساس حوزه / عنوان فعالیت</span>
                </h3>
                <ExportActionsMenu
                  title="حوزه فعالیت و تحصیلات نیروهای غیر رسمی"
                  targetRef={summaryCardRef}
                  hasExcel
                  excelData={{
                    headers: ['دسته', 'عنوان', 'تعداد'],
                    rows: [
                      ...stats.activityRows.map(f => ['حوزه / عنوان فعالیت', f.name, toPersianDigits(f.count)]),
                      ...stats.degreeRows.map(d => ['سطح تحصیلات', d.degree, toPersianDigits(d.count)])
                    ]
                  }}
                  size="xs"
                  variant="light"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-vazir-fd">
                {stats.activityRows.map(f => (
                  <span
                    key={f.name}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700"
                  >
                    {f.name}: <strong className="text-cyan-800">{toPersianDigits(f.count)}</strong>
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-cyan-700 shrink-0" />
                <span>توزیع سطح تحصیلات نیروهای غیر رسمی</span>
              </h3>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-vazir-fd">
                {stats.degreeRows.map(d => (
                  <span
                    key={d.degree}
                    className="px-2.5 py-1 rounded-lg bg-cyan-50/70 border border-cyan-200/70 text-cyan-950"
                  >
                    {d.degree}: <strong>{toPersianDigits(d.count)}</strong>
                  </span>
                ))}
              </div>
            </div>

            {(stats.topContractorFirms.length > 0 || stats.genderRows.length > 0) && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                {stats.genderRows.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-vazir-fd">
                    <span className="font-bold text-slate-700 ml-1">جنسیت (فایل‌های مستقل):</span>
                    {stats.genderRows.map(g => (
                      <span
                        key={g.label}
                        className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200/70 text-sky-900"
                      >
                        {g.label}: <strong>{toPersianDigits(g.count)}</strong>
                      </span>
                    ))}
                  </div>
                )}
                {stats.topContractorFirms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-vazir-fd">
                    <span className="font-bold text-slate-700 ml-1">شرکت‌های پیمانکار:</span>
                    {stats.topContractorFirms.map(f => (
                      <span
                        key={f.name}
                        className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800"
                      >
                        {f.name}: <strong>{toPersianDigits(f.count)}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. Searchable Combined Roster Table */}
          <div
            ref={rosterCardRef}
            data-export-managed="true"
            className="lg:col-span-2 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all' as const, label: `همه (${toPersianDigits(stats.informalTotal)})` },
                  {
                    key: 'contractor' as const,
                    label: `پیمانکاری (${toPersianDigits(stats.contractorCount)})`
                  },
                  {
                    key: 'temp_contract' as const,
                    label: `مدت موقت (${toPersianDigits(stats.tempContractCount)})`
                  },
                  {
                    key: 'fixed_term' as const,
                    label: `مدت معین (${toPersianDigits(stats.fixedTermCount)})`
                  }
                ].map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCategoryFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      categoryFilter === tab.key
                        ? 'bg-cyan-700 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="جستجوی نام، کد، عنوان، شرکت..."
                    className="w-full pr-8 pl-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <ExportActionsMenu
                  title="فهرست نیروی انسانی غیررسمی"
                  subtitle={`تعداد کل: ${toPersianDigits(stats.informalTotal)} نفر`}
                  targetRef={rosterCardRef}
                  hasExcel
                  variant="light"
                  size="xs"
                  align="left"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-right text-xs border-collapse font-vazir-fd tabular-nums">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">نام نیرو</th>
                    <th className="py-2 px-3">کد / پرسنلی</th>
                    <th className="py-2 px-3">نوع همکاری</th>
                    <th className="py-2 px-3">منبع داده</th>
                    <th className="py-2 px-3">عنوان / فعالیت</th>
                    <th className="py-2 px-3">تحصیلات</th>
                    <th className="py-2 px-3">شرکت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        موردی با این فیلتر یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map(item => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          if (item.positionRef) onSelectPosition(item.positionRef);
                        }}
                        className={`transition-colors ${
                          item.positionRef ? 'hover:bg-cyan-50/50 cursor-pointer' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                          {item.name}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {item.code ? toPersianDigits(item.code) : '—'}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200/70 text-[10.5px] font-semibold">
                            {item.label}
                          </span>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-[10.5px] text-slate-600">
                          {item.source === 'main' ? 'فایل اصلی' : 'فایل مستقل'}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {item.activity}
                          {item.contractorCompany && (
                            <span className="text-[10.5px] text-slate-500 mr-1">
                              ({item.contractorCompany})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{item.degree}</td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{item.companyLabel}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 font-vazir-fd">
              <span>
                نمایش {toPersianDigits(filteredItems.length)} مورد از{' '}
                {toPersianDigits(stats.informalTotal)} نیروی غیر رسمی (حداکثر ۶۰ ردیف در جدول)
              </span>
              <span>ردیف‌های «فایل اصلی» برای مشاهده جزئیات کامل قابل کلیک هستند.</span>
            </div>
          </div>
        </>
      )}
    </>
  );
};
