import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ExportActionsMenu } from './ExportActionsMenu';
import {
  canUserAccessCompany,
  getUserAccessibleCompanies
} from '../utils/approvalWorkflow';
import { 
  BarChart3, 
  PieChart, 
  TrendingUp, 
  Users, 
  Building2,
  GraduationCap, 
  Briefcase, 
  Compass,
  ShieldCheck,
  MapPin,
  Tag,
  Lock,
  UserCheck,
  Maximize2,
  X,
  Eye,
  RotateCcw,
  Layers,
  AlertTriangle,
  Clock,
  ChevronDown,
  Download,
  Award,
  Search,
  Upload,
  Trash2,
  UserX,
  HardHat
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAST_RETIREMENT_YEARS, PastRetirementRecord } from '../data/mockData';
import { ALL_GRADE_ORDER, CompanyCode, DegreeLevel, ELITE_CATEGORIES, ELITE_TRACK_STATUSES, EMPLOYMENT_TYPES, EmploymentType, HIRING_TYPES, MISSING_DATA_LABEL, NO_POSITION_GRADE_LABEL, RECRUITMENT_PLANS, COMPANIES, OIL_JOB_FAMILIES, OIL_POSITION_GRADES, IRAN_PROVINCES, RetirementDeferralEntry, VETERAN_CONVERSION_LICENSES, REQUEST_STATUSES, hasPersonalGrade } from '../types';
import { toPersianDigits, toEnglishDigits, getOccupancyBadgeClass, getRequestStatusBadgeClass, normalizePositionGrade, normalizePersonalGradeForEmployment, formatPositionGrade, comparePositionGrades, getTodayPersianDate, getTodayJalaliParts, formatJalaliYMD, calculateExactAgeFromBirthDate, normalizeIranProvince, resolveVeteranConversionLicense, resolveEliteInfoFromRecruitmentType, parsePersianDateParts, matchesNormalizedSearch } from '../utils/formatters';
import { buildPostTypeNameMap, buildPostTypeStatsFromCounts, formatPostTypeDisplayLabel, formatPostTypePercentText, isNumericPostTypeCode } from '../utils/postTypeHelpers';
import { EmploymentTypeSCurveChart } from './EmploymentTypeSCurveChart';
import { DomainSCurveChart, SCurveCategoryItem, SCurveCompanySeries, SCurveSubView } from './DomainSCurveChart';
import { GradeCrossMatrix } from './GradeCrossMatrix';
import { parseRetirementDeferralFile } from '../utils/retirementDeferralParser';
import {
  ParsePastRetirementsOptions,
  PastRetirementsDiagnostics,
  downloadPastRetirementsTemplate,
  parsePastRetirementsFile
} from '../utils/pastRetirementsParser';
import {
  loadDeferralEntriesFromDb,
  saveDeferralEntriesToDb,
  clearDeferralEntriesFromDb,
  savePastRetirementsRawFile,
  loadPastRetirementsRawFile,
  clearPastRetirementsRawFile
} from '../utils/positionsStorage';
import { VacantAndWaitingTabPanel } from './VacantAndWaitingTabPanel';
import { InformalWorkforceTabPanel, classifyInformalEmploymentType } from './InformalWorkforceTabPanel';
import { PastRetirementsPivotMatrix } from './PastRetirementsPivotMatrix';

type KpiModalType = 'total' | 'occupied' | 'vacant' | 'requests_blocked' | null;
type SectionModalType = 'plans' | 'degrees' | 'work_conditions' | 'gender' | 'provinces' | 'employment_type' | 'hiring_type' | 'grades' | 'post_types' | 'retirement_past_10_years' | 'retirement_10_years' | 'retirement_deferrals' | 'education_matrix' | 'occupants_demographics' | 'veteran_conversions' | 'veteran_demographics' | 'elites_overview' | 'elites_families' | 'elites_grades' | 'elites_demographics' | 'elites_roster' | null;
type DashboardSectionTab = 'positions_occupants' | 'retirement' | 'veterans' | 'elites' | 'vacant_waiting' | 'informal_workforce' | null;

const COMPANY_ORDER: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];
const ORDERED_DEGREES: DegreeLevel[] = ['زیر دیپلم', 'دیپلم', 'کاردانی', 'کارشناسی', 'کارشناسی ارشد', 'دکتری'];
const ELITE_AGE_BUCKETS = [
  { key: 'UNDER_30', label: 'زیر ۳۰ سال', match: (age: number) => age < 30 },
  { key: '30_39', label: '۳۰ تا ۳۹ سال', match: (age: number) => age >= 30 && age <= 39 },
  { key: '40_49', label: '۴۰ تا ۴۹ سال', match: (age: number) => age >= 40 && age <= 49 },
  { key: '50_59', label: '۵۰ تا ۵۹ سال', match: (age: number) => age >= 50 && age <= 59 },
  { key: '60_PLUS', label: '۶۰ سال و بالاتر', match: (age: number) => age >= 60 }
] as const;
const ELITE_SERVICE_BUCKETS = [
  { key: 'UNDER_5', label: 'کمتر از ۵ سال', match: (yrs: number) => yrs < 5 },
  { key: '5_10', label: '۵ تا ۱۰ سال', match: (yrs: number) => yrs >= 5 && yrs <= 10 },
  { key: '11_20', label: '۱۱ تا ۲۰ سال', match: (yrs: number) => yrs >= 11 && yrs <= 20 },
  { key: '21_29', label: '۲۱ تا ۲۹ سال', match: (yrs: number) => yrs >= 21 && yrs <= 29 },
  { key: '30_PLUS', label: '۳۰ سال و بالاتر', match: (yrs: number) => yrs >= 30 }
] as const;
const isValidDegreeLevel = (deg?: string | null): deg is DegreeLevel =>
  Boolean(deg && (ORDERED_DEGREES as readonly string[]).includes(deg));

export const AnalyticsDashboard: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    positions,
    currentUser,
    setDetailModalPosition,
    isUsingRealData,
    pastRetirementRecords,
    replacePastRetirements,
    clearPastRetirements,
    setRetirementDeferralEntries
  } = useApp();
  const isCompanyScoped = currentUser.role === 'manager' && Boolean(currentUser.company);
  const scopedCompanyInfo = isCompanyScoped && currentUser.company ? COMPANIES[currentUser.company] : null;
  const scopedCompanyOrder = useMemo<CompanyCode[]>(() => {
    const allowed = getUserAccessibleCompanies(currentUser);
    return allowed || COMPANY_ORDER;
  }, [currentUser]);

  const dashboardPositions = useMemo(() => {
    if (isCompanyScoped) {
      return positions.filter(p => canUserAccessCompany(currentUser, p.company));
    }
    return positions;
  }, [positions, isCompanyScoped, currentUser]);

  const [activeKpiModal, setActiveKpiModal] = useState<KpiModalType>(null);
  const [activeSectionModal, setActiveSectionModal] = useState<SectionModalType>(null);
  const [modalCompanyCode, setModalCompanyCode] = useState<'ALL' | CompanyCode>('ALL');
  const [modalManagement, setModalManagement] = useState<'ALL' | string>('ALL');
  const [modalSectionManagement, setModalSectionManagement] = useState<'ALL' | string>('ALL');
  const [modalFamilyCode, setModalFamilyCode] = useState<string>('ALL');
  const [box4Filter, setBox4Filter] = useState<'ALL' | 'ACTIVE_REQUESTS' | 'BLOCKED'>('ALL');
  const [activePlanSlice, setActivePlanSlice] = useState<string | null>(null);
  const [activePostTypeSlice, setActivePostTypeSlice] = useState<string | null>(null);
  const [eduMatrixViewMode, setEduMatrixViewMode] = useState<'BOTH' | 'COMPANIES' | 'FAMILIES'>('BOTH');
  const [activeDashboardTab, setActiveDashboardTab] = useState<DashboardSectionTab>(null);
  const [eliteRosterSearch, setEliteRosterSearch] = useState('');
  const [eliteCategoryFilter, setEliteCategoryFilter] = useState<'ALL' | string>('ALL');
  const [kpiModalPage, setKpiModalPage] = useState(1);
  const KPI_PAGE_SIZE = 100;

  // Standalone state for the dedicated retirement deferral Excel file (isolated from main positions import)
  const DEFERRAL_META_KEY = 'mop_hr_deferral_file_meta_v1';
  const DEFERRAL_PARSER_VERSION = 5;
  const deferralFileInputRef = useRef<HTMLInputElement | null>(null);
  const cardExportRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const sectionModalBodyRef = useRef<HTMLDivElement | null>(null);
  const setCardExportRef = (key: string) => (el: HTMLDivElement | null) => {
    cardExportRefs.current[key] = el;
  };
  const buildDemographicsExcelData = (summary: {
    genderStats: { maleCount: number; femaleCount: number; missingGenderCount: number; malePct: number; femalePct: number };
    ageBucketRows: { label: string; count: number; percent: number }[];
    serviceBucketRows: { label: string; count: number; percent: number }[];
  }) => ({
    headers: ['بخش', 'گروه / دسته', 'تعداد (نفر)', 'درصد'],
    rows: [
      ['جنسیت', 'مرد', toPersianDigits(summary.genderStats.maleCount), `${toPersianDigits(summary.genderStats.malePct)}٪`],
      ['جنسیت', 'زن', toPersianDigits(summary.genderStats.femaleCount), `${toPersianDigits(summary.genderStats.femalePct)}٪`],
      ...(summary.genderStats.missingGenderCount > 0
        ? [['جنسیت', MISSING_DATA_LABEL, toPersianDigits(summary.genderStats.missingGenderCount), '—']]
        : []),
      ...summary.ageBucketRows.map(r => ['رده سنی', r.label, toPersianDigits(r.count), `${toPersianDigits(r.percent)}٪`]),
      ...summary.serviceBucketRows.map(r => ['سنوات خدمت', r.label, toPersianDigits(r.count), `${toPersianDigits(r.percent)}٪`])
    ]
  });
  const [importedDeferralEntries, setImportedDeferralEntries] = useState<RetirementDeferralEntry[] | null>(null);
  const [importedDeferralsFileName, setImportedDeferralsFileName] = useState<string>('');
  const [importedDeferralsSheetName, setImportedDeferralsSheetName] = useState<string>('');
  const [importedDeferralsMeta, setImportedDeferralsMeta] = useState<{
    parserVersion?: number;
    matchedDeferredHeader?: string;
    matchedDegreeHeader?: string;
    detectedHeaders?: string[];
  }>({});
  const [deferralUploadError, setDeferralUploadError] = useState<string>('');
  const [isDeferralUploading, setIsDeferralUploading] = useState<boolean>(false);
  const [deferralTableViewMode, setDeferralTableViewMode] = useState<'detail' | 'grouped'>('detail');

  // Standalone state for uploading Past 10 Years Retirements (۱۳۹۴ تا ۱۴۰۴)
  const PAST_RET_META_KEY = 'mop_hr_past_retirements_meta_v1';
  const pastRetFileInputRef = useRef<HTMLInputElement | null>(null);
  const pastRetLastFileRef = useRef<File | null>(null);
  const [isPastRetUploading, setIsPastRetUploading] = useState(false);
  const [hasPastRetRawFile, setHasPastRetRawFile] = useState(false);
  const [pastRetUploadError, setPastRetUploadError] = useState('');
  const [pastRetWarnings, setPastRetWarnings] = useState<string[]>([]);
  const [pastRetMeta, setPastRetMeta] = useState<{
    fileName: string;
    sheetName: string;
    diagnostics?: PastRetirementsDiagnostics;
  } | null>(() => {
    try {
      const raw = window.localStorage.getItem('mop_hr_past_retirements_meta_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        fileName?: string;
        sheetName?: string;
        diagnostics?: PastRetirementsDiagnostics;
      };
      return parsed.fileName
        ? {
            fileName: parsed.fileName,
            sheetName: parsed.sheetName || '',
            diagnostics: parsed.diagnostics
          }
        : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let active = true;
    void loadDeferralEntriesFromDb().then((saved) => {
      if (!active || !Array.isArray(saved) || saved.length === 0) return;
      setImportedDeferralEntries(saved);
      setRetirementDeferralEntries(saved);
      try {
        const rawMeta = window.localStorage.getItem(DEFERRAL_META_KEY);
        if (rawMeta) {
          const parsed = JSON.parse(rawMeta) as {
            fileName?: string;
            sheetName?: string;
            parserVersion?: number;
            matchedDeferredHeader?: string;
            matchedDegreeHeader?: string;
            detectedHeaders?: string[];
          };
          if (parsed.fileName) setImportedDeferralsFileName(parsed.fileName);
          if (parsed.sheetName) setImportedDeferralsSheetName(parsed.sheetName);
          setImportedDeferralsMeta({
            parserVersion: parsed.parserVersion,
            matchedDeferredHeader: parsed.matchedDeferredHeader,
            matchedDegreeHeader: parsed.matchedDegreeHeader,
            detectedHeaders: parsed.detectedHeaders
          });
        }
      } catch {
        // ignore localStorage read errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDeferralFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDeferralUploadError('');
    setIsDeferralUploading(true);
    try {
      const scopedCode = isCompanyScoped && currentUser.company ? currentUser.company : undefined;
      const result = await parseRetirementDeferralFile(file, scopedCode);
      setImportedDeferralEntries(result.entries);
      setRetirementDeferralEntries(result.entries);
      setImportedDeferralsFileName(file.name);
      setImportedDeferralsSheetName(result.sheetName);
      setImportedDeferralsMeta({
        parserVersion: DEFERRAL_PARSER_VERSION,
        matchedDeferredHeader: result.matchedDeferredHeader,
        matchedDegreeHeader: result.matchedDegreeHeader,
        detectedHeaders: result.detectedHeaders
      });
      await saveDeferralEntriesToDb(result.entries);
      try {
        window.localStorage.setItem(
          DEFERRAL_META_KEY,
          JSON.stringify({
            fileName: file.name,
            sheetName: result.sheetName,
            parserVersion: DEFERRAL_PARSER_VERSION,
            matchedDeferredHeader: result.matchedDeferredHeader,
            matchedDegreeHeader: result.matchedDegreeHeader,
            detectedHeaders: result.detectedHeaders
          })
        );
      } catch {
        // ignore localStorage write errors
      }
    } catch (err) {
      setDeferralUploadError(
        err instanceof Error && err.message
          ? err.message
          : 'خطا در خواندن فایل تعویق بازنشستگی. لطفاً فایل اکسل معتبر انتخاب کنید.'
      );
    } finally {
      setIsDeferralUploading(false);
    }
  };

  const handleClearDeferralFile = async () => {
    setImportedDeferralEntries(null);
    setRetirementDeferralEntries([]);
    setImportedDeferralsFileName('');
    setImportedDeferralsSheetName('');
    setImportedDeferralsMeta({});
    setDeferralUploadError('');
    await clearDeferralEntriesFromDb();
    try {
      window.localStorage.removeItem(DEFERRAL_META_KEY);
    } catch {
      // ignore localStorage remove errors
    }
  };

  const runParsePastRetFile = async (
    file: File,
    overrides?: ParsePastRetirementsOptions
  ) => {
    setPastRetUploadError('');
    setPastRetWarnings([]);
    setIsPastRetUploading(true);
    try {
      const scopedCode = isCompanyScoped && currentUser.company ? currentUser.company : undefined;
      const hasAnyOverride =
        overrides &&
        Object.values(overrides).some(v => v !== undefined && v !== '');
      const result = await parsePastRetirementsFile(
        file,
        scopedCode,
        hasAnyOverride ? overrides : undefined
      );
      replacePastRetirements(result.records);
      const meta = {
        fileName: file.name,
        sheetName: result.sheetName,
        diagnostics: result.diagnostics
      };
      setPastRetMeta(meta);
      setPastRetWarnings(result.warnings);
      try {
        window.localStorage.setItem(PAST_RET_META_KEY, JSON.stringify(meta));
      } catch {
        // ignore localStorage write errors
      }
    } catch (err) {
      setPastRetUploadError(
        err instanceof Error && err.message
          ? err.message
          : 'خطا در خواندن فایل بازنشستگان ۱۰ سال گذشته. لطفاً فایل اکسل معتبر انتخاب کنید.'
      );
    } finally {
      setIsPastRetUploading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void loadPastRetirementsRawFile().then((cachedFile) => {
      if (!active || !cachedFile) return;
      pastRetLastFileRef.current = cachedFile;
      setHasPastRetRawFile(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const buildCurrentPastRetOverrides = (
    patch: ParsePastRetirementsOptions
  ): ParsePastRetirementsOptions => {
    const diag = pastRetMeta?.diagnostics;
    return {
      overrideDateHeader:
        diag?.dateColumnMode === 'column' ? diag.matchedDateHeader : undefined,
      overrideCountMode:
        diag?.matchedCountHeader === 'هر ردیف = ۱ نفر'
          ? 'one_per_row'
          : diag?.matchedCountHeader,
      overrideGenderHeader: diag?.matchedGenderHeader ?? '__none__',
      overrideDegreeHeader: diag?.matchedDegreeHeader ?? '__none__',
      overridePersonalGradeHeader: diag?.matchedPersonalGradeHeader ?? '__none__',
      ...patch
    };
  };

  const handlePastRetFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    pastRetLastFileRef.current = file;
    setHasPastRetRawFile(true);
    void savePastRetirementsRawFile(file);
    await runParsePastRetFile(file);
  };

  const handleClearPastRetFile = () => {
    pastRetLastFileRef.current = null;
    setHasPastRetRawFile(false);
    void clearPastRetirementsRawFile();
    clearPastRetirements();
    setPastRetMeta(null);
    setPastRetUploadError('');
    setPastRetWarnings([]);
    try {
      window.localStorage.removeItem(PAST_RET_META_KEY);
    } catch {
      // ignore localStorage remove errors
    }
  };

  useEffect(() => {
    setModalCompanyCode('ALL');
    setModalManagement('ALL');
    setModalSectionManagement('ALL');
    setModalFamilyCode('ALL');
    setBox4Filter('ALL');
    setActivePlanSlice(null);
    setActivePostTypeSlice(null);
    setEduMatrixViewMode('BOTH');
    setActiveDashboardTab(null);
    setEliteRosterSearch('');
    setEliteCategoryFilter('ALL');
    setKpiModalPage(1);
  }, [currentUser.personnelCode]);

  useEffect(() => {
    setKpiModalPage(1);
  }, [activeKpiModal, modalCompanyCode, modalManagement, modalFamilyCode, box4Filter]);

  const openKpiModal = (type: Exclude<KpiModalType, null>) => {
    setActiveSectionModal(null);
    setActiveKpiModal(type);
    setModalCompanyCode('ALL');
    setModalManagement('ALL');
    setModalFamilyCode('ALL');
    setBox4Filter('ALL');
  };

  const openSectionModal = (type: Exclude<SectionModalType, null>) => {
    setActiveKpiModal(null);
    setActiveSectionModal(type);
    setModalCompanyCode('ALL');
    setModalSectionManagement('ALL');
    setModalFamilyCode('ALL');
    setEduMatrixViewMode('BOTH');
  };

  useEffect(() => {
    if (!activeKpiModal && !activeSectionModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveKpiModal(null);
        setActiveSectionModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeKpiModal, activeSectionModal]);

  const normalizeProvinceName = (name?: string) => normalizeIranProvince(name);

  // Distribution by Provinces from uploaded "استان" column — single-pass memoized
  const { provinceStats, missingProvinceStats } = useMemo(() => {
    const countsByNorm = new Map<string, { total: number; occupied: number; vacant: number }>();
    const missing = { total: 0, occupied: 0, vacant: 0 };

    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      const norm = normalizeProvinceName(p.province);
      if (!norm) {
        missing.total += 1;
        if (p.occupancyStatus === 'دارای شاغل') missing.occupied += 1;
        else if (p.occupancyStatus === 'بلاتصدی') missing.vacant += 1;
        continue;
      }
      let entry = countsByNorm.get(norm);
      if (!entry) {
        entry = { total: 0, occupied: 0, vacant: 0 };
        countsByNorm.set(norm, entry);
      }
      entry.total += 1;
      if (p.occupancyStatus === 'دارای شاغل') entry.occupied += 1;
      else if (p.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
    }

    const stats: { province: string; total: number; occupied: number; vacant: number }[] = [];
    countsByNorm.forEach((entry, provKey) => {
      if (entry.total === 0 && entry.occupied === 0 && entry.vacant === 0) return;
      stats.push({
        province: provKey === 'کهگیلویه بویر احمد' ? 'کهگیلویه و بویراحمد' : provKey,
        total: entry.total,
        occupied: entry.occupied,
        vacant: entry.vacant
      });
    });

    stats.sort((a, b) => (b.total - a.total) || a.province.localeCompare(b.province, 'fa'));
    return { provinceStats: stats, missingProvinceStats: missing };
  }, [dashboardPositions]);

  const provinceColumns = useMemo(() => {
    const cols: { items: typeof provinceStats; startIndex: number }[] = [];
    if (provinceStats.length > 0) {
      const colCount = Math.min(3, provinceStats.length);
      const baseSize = Math.floor(provinceStats.length / colCount);
      const remainder = provinceStats.length % colCount;
      let cursor = 0;
      for (let c = 0; c < colCount; c++) {
        const size = baseSize + (c < remainder ? 1 : 0);
        cols.push({
          items: provinceStats.slice(cursor, cursor + size),
          startIndex: cursor
        });
        cursor += size;
      }
    }
    return cols;
  }, [provinceStats]);

  // Distribution by 9 Active Recruitment Plans (شیوه‌ها و برنامه‌های نه‌گانه جذب)
  const PLAN_COLORS = [
    '#059669',
    '#2563eb',
    '#d97706',
    '#7c3aed',
    '#0891b2',
    '#db2777',
    '#ea580c',
    '#4f46e5',
    '#65a30d'
  ];

  const activeRecruitmentPlans = useMemo(
    () => RECRUITMENT_PLANS.filter(plan => plan !== 'جذب مشمولین ایثارگری'),
    []
  );

  const getPrimaryPlan = (p: (typeof dashboardPositions)[number]) =>
    p.recruitmentPlans && p.recruitmentPlans.length > 0 ? p.recruitmentPlans[0] : p.recruitmentPlan;

  const { planCounts, totalPlannedPositions, unplannedPositionsCount } = useMemo(() => {
    const primaryMap = new Map<string, number>();
    const priorityMap = new Map<string, number>();
    const activeSet = new Set<string>(activeRecruitmentPlans);
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      const primary = getPrimaryPlan(p);
      if (primary && activeSet.has(primary)) {
        primaryMap.set(primary, (primaryMap.get(primary) || 0) + 1);
      }
      if (p.recruitmentPlans && p.recruitmentPlans.length > 0) {
        const seen = new Set<string>();
        for (let j = 0; j < p.recruitmentPlans.length; j += 1) {
          const pl = p.recruitmentPlans[j];
          if (pl && !seen.has(pl) && activeSet.has(pl)) {
            seen.add(pl);
            priorityMap.set(pl, (priorityMap.get(pl) || 0) + 1);
          }
        }
        if (p.recruitmentPlan && !seen.has(p.recruitmentPlan) && activeSet.has(p.recruitmentPlan)) {
          priorityMap.set(p.recruitmentPlan, (priorityMap.get(p.recruitmentPlan) || 0) + 1);
        }
      } else if (p.recruitmentPlan && activeSet.has(p.recruitmentPlan)) {
        priorityMap.set(p.recruitmentPlan, (priorityMap.get(p.recruitmentPlan) || 0) + 1);
      }
    }
    const counts = activeRecruitmentPlans
      .map((plan, index) => ({
        plan,
        count: primaryMap.get(plan) || 0,
        priorityMatchCount: priorityMap.get(plan) || 0,
        color: PLAN_COLORS[index % PLAN_COLORS.length]
      }))
      .sort((a, b) => b.count - a.count);
    const totalPlanned = counts.reduce((sum, item) => sum + item.count, 0);
    return {
      planCounts: counts,
      totalPlannedPositions: totalPlanned,
      unplannedPositionsCount: Math.max(0, dashboardPositions.length - totalPlanned)
    };
  }, [dashboardPositions, activeRecruitmentPlans]);

  // Distribution by Job Family (کل، دارای شاغل، بلاتصدی، درخواست فعال، بلوکه) — single-pass memoized
  const jobFamilyBreakdown = useMemo(() => {
    const famMap = new Map<string, { total: number; occupied: number; vacant: number; activeRequests: number; blocked: number }>();
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      const code = p.jobFamilyCode;
      if (!code) continue;
      let entry = famMap.get(code);
      if (!entry) {
        entry = { total: 0, occupied: 0, vacant: 0, activeRequests: 0, blocked: 0 };
        famMap.set(code, entry);
      }
      entry.total += 1;
      if (p.occupancyStatus === 'دارای شاغل') entry.occupied += 1;
      else if (p.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
      if (p.requestStatus !== 'بدون درخواست') entry.activeRequests += 1;
      if (p.isOrgStructureBlocked) entry.blocked += 1;
    }
    return OIL_JOB_FAMILIES.map(fam => {
      const entry = famMap.get(fam.familyCode);
      const total = entry ? entry.total : 0;
      return {
        fam,
        count: total,
        total,
        occupied: entry ? entry.occupied : 0,
        vacant: entry ? entry.vacant : 0,
        activeRequests: entry ? entry.activeRequests : 0,
        blocked: entry ? entry.blocked : 0
      };
    })
      .filter(f => f.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [dashboardPositions]);

  // Base & Alternative Degree breakdowns (مقطع تحصیلی مبنا و جایگزین) — always include زیر دیپلم و دیپلم
  const {
    degreeLevels,
    degreeCounts,
    missingBaseDegreeCount,
    altDegrees,
    altDegreeCounts,
    missingAltDegreeCount
  } = useMemo(() => {
    const coreBase: string[] = ['زیر دیپلم', 'دیپلم', 'کاردانی', 'کارشناسی', 'کارشناسی ارشد'];
    const coreAlt: string[] = ['فاقد جایگزین', 'زیر دیپلم', 'دیپلم', 'کاردانی', 'کارشناسی', 'کارشناسی ارشد'];
    const extraBaseOrder: string[] = ['دکتری', 'دکترای غیر پزشکی', 'دکترای درمان', 'دکترای تخصصی درمان'];

    const baseMap = new Map<string, number>();
    const altMap = new Map<string, number>();
    let missingBase = 0;
    let missingAlt = 0;

    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      const bd = (p.degreeLevel || '').trim();
      if (!bd || bd === MISSING_DATA_LABEL) {
        missingBase += 1;
      } else {
        baseMap.set(bd, (baseMap.get(bd) || 0) + 1);
      }

      const ad = isUsingRealData
        ? (p.alternativeDegreeLevel || '').trim()
        : ((p.alternativeDegreeLevel || 'فاقد جایگزین').trim());
      if (!ad || ad === MISSING_DATA_LABEL) {
        if (isUsingRealData) missingAlt += 1;
      } else {
        altMap.set(ad, (altMap.get(ad) || 0) + 1);
      }
    }

    const coreBaseSet = new Set(coreBase);
    const presentExtraBase = [
      ...extraBaseOrder.filter(d => baseMap.has(d)),
      ...Array.from(baseMap.keys())
        .filter(d => !coreBaseSet.has(d) && !extraBaseOrder.includes(d))
        .sort((a, b) => a.localeCompare(b, 'fa'))
    ];
    const resolvedBaseLevels = [...coreBase, ...presentExtraBase];

    const coreAltSet = new Set(coreAlt);
    const presentExtraAlt = [
      ...extraBaseOrder.filter(d => altMap.has(d)),
      ...Array.from(altMap.keys())
        .filter(d => !coreAltSet.has(d) && !extraBaseOrder.includes(d))
        .sort((a, b) => a.localeCompare(b, 'fa'))
    ];
    const resolvedAltLevels = [...coreAlt, ...presentExtraAlt];

    return {
      degreeLevels: resolvedBaseLevels,
      degreeCounts: resolvedBaseLevels.map(degree => ({
        degree,
        count: baseMap.get(degree) || 0
      })),
      missingBaseDegreeCount: missingBase,
      altDegrees: resolvedAltLevels,
      altDegreeCounts: resolvedAltLevels.map(degree => ({
        degree,
        count: altMap.get(degree) || 0
      })),
      missingAltDegreeCount: missingAlt
    };
  }, [dashboardPositions, isUsingRealData]);

  // Work conditions breakdown (دسته‌بندی کاملاً مجزا و بدون همپوشانی از ستون‌های «نوع اقماری» و «نوع نوبت کاری»؛ غیر از این دو = «ساکن»)
  const {
    rotationalCount,
    rotationalOnlyCount,
    shiftWorkCount,
    shiftWorkOnlyCount,
    bothRotShiftCount,
    residentCount
  } = useMemo(() => {
    let rot = 0;
    let rotOnly = 0;
    let shift = 0;
    let shiftOnly = 0;
    let both = 0;
    let res = 0;
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      const isRot = p.isRotational === true;
      const isShift = p.isShiftWork === true;
      if (isRot) rot += 1;
      if (isShift) shift += 1;
      if (isRot && isShift) both += 1;
      else if (isRot) rotOnly += 1;
      else if (isShift) shiftOnly += 1;
      else res += 1;
    }
    return {
      rotationalCount: rot,
      rotationalOnlyCount: rotOnly,
      shiftWorkCount: shift,
      shiftWorkOnlyCount: shiftOnly,
      bothRotShiftCount: both,
      residentCount: res
    };
  }, [dashboardPositions]);

  // Gender breakdown: 1. All organizational positions & 2. All current occupants (memoized single-pass)
  const getOccupantGender = (p: (typeof dashboardPositions)[number]): 'مرد' | 'زن' | typeof MISSING_DATA_LABEL => {
    if (p.occupantGender === 'مرد' || p.occupantGender === 'زن') return p.occupantGender;
    if (!isUsingRealData) {
      const name = (p.occupantName || '').trim();
      const femaleKeywords = ['خانم', 'سارا', 'مریم', 'زهرا', 'فاطمه', 'سمیه', 'نازنین', 'لیلا', 'نگار', 'شیما', 'مینا', 'الهام', 'نیلوفر', 'مهسا', 'پریسا', 'نرگس'];
      const maleKeywords = ['آقای', 'رضا', 'علی', 'حسین', 'حسن', 'محمد', 'داود', 'کامران', 'آرین', 'مهدی', 'سعید', 'امیر', 'حمید', 'محسن', 'احمد', 'جواد'];
      if (femaleKeywords.some(k => name.includes(k))) return 'زن';
      if (maleKeywords.some(k => name.includes(k))) return 'مرد';
    }
    if (p.genderRequirement === 'زن') return 'زن';
    if (p.genderRequirement === 'مرد') return 'مرد';
    return MISSING_DATA_LABEL;
  };

  const {
    maleCount,
    femaleCount,
    anyGenderCount,
    unspecifiedPosGenderCount,
    occupiedPositionsList,
    occupiedMaleCount,
    occupiedFemaleCount,
    occupiedUnspecifiedCount
  } = useMemo(() => {
    let male = 0;
    let female = 0;
    let anyG = 0;
    let unspec = 0;
    const occList: typeof dashboardPositions = [];
    let occMale = 0;
    let occFemale = 0;
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      if (p.genderRequirement === 'مرد') male += 1;
      else if (p.genderRequirement === 'زن') female += 1;
      else if (p.genderRequirement === 'زن یا مرد' || (!isUsingRealData && !p.genderRequirement)) anyG += 1;
      else if (isUsingRealData && !p.genderRequirement) unspec += 1;

      if (p.occupancyStatus === 'دارای شاغل') {
        occList.push(p);
        const og = getOccupantGender(p);
        if (og === 'مرد') occMale += 1;
        else if (og === 'زن') occFemale += 1;
      }
    }
    return {
      maleCount: male,
      femaleCount: female,
      anyGenderCount: anyG,
      unspecifiedPosGenderCount: unspec,
      occupiedPositionsList: occList,
      occupiedMaleCount: occMale,
      occupiedFemaleCount: occFemale,
      occupiedUnspecifiedCount: occList.length - occMale - occFemale
    };
  }, [dashboardPositions, isUsingRealData]);

  // Employment Type distribution among occupied positions
  // Preserves any employment relationship value from the uploaded file's «نوع استخدام» column,
  // even if it is not in the initial hardcoded EMPLOYMENT_TYPES list.
  const EXTRA_DISPLAY_EMPLOYMENT_TYPES = [
    'کارگری- قرارداد مدت موقت',
    'کارگری- پیمانکاری'
  ] as const;

  const normalizeDashboardEmploymentType = (value: string): string => {
    const compact = value
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\u200c\s\-–—_]+/g, '');
    if (compact.includes('کارگر') && compact.includes('مدتموقت')) {
      return 'کارگری- قرارداد مدت موقت';
    }
    if (compact.includes('کارگر') && compact.includes('پیمانکاری')) {
      return 'کارگری- پیمانکاری';
    }
    return value;
  };

  const getPositionEmploymentType = (p: (typeof dashboardPositions)[number]): string => {
    const raw = (p.employmentType || '').trim();
    if (raw) {
      return normalizeDashboardEmploymentType(raw);
    }
    if (isUsingRealData) {
      return MISSING_DATA_LABEL;
    }
    const name = p.occupantName || '';
    if (name.includes('کارگر') && name.includes('مدت موقت')) return 'کارگری- قرارداد مدت موقت';
    if (name.includes('کارگر') && name.includes('پیمانکاری')) return 'کارگری- پیمانکاری';
    if (name.includes('کارگر')) return 'کارگر (رسمی)';
    if (name.includes('پیمانی')) return 'پیمانی';
    if (name.includes('مدت موقت')) return 'قرارداد مدت موقت';
    if (name.includes('مدت معین')) return 'قرارداد مدت معین';
    if (name.includes('پیمانکاری')) return 'پیمانکاری';
    return 'رسمی';
  };

  const { allEmploymentTypeCategories, employmentTypeStats, missingEmploymentTypeCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let missingCount = 0;
    for (let i = 0; i < occupiedPositionsList.length; i += 1) {
      const t = getPositionEmploymentType(occupiedPositionsList[i]);
      if (t === MISSING_DATA_LABEL) {
        missingCount += 1;
      } else {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }

    const baseStandardList: string[] = [...EMPLOYMENT_TYPES, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES];
    const standardSet = new Set<string>(baseStandardList);
    const presentStandard = EMPLOYMENT_TYPES.filter(t => counts.has(t));
    const extras = Array.from(counts.keys())
      .filter(t => !standardSet.has(t))
      .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b, 'fa'));

    const categories: string[] = isUsingRealData
      ? (counts.size > 0
          ? [...presentStandard, ...EXTRA_DISPLAY_EMPLOYMENT_TYPES, ...extras]
          : baseStandardList)
      : [...baseStandardList, ...extras];

    const stats = categories.map(type => {
      const count = counts.get(type) || 0;
      const percent = occupiedPositionsList.length > 0
        ? Math.round((count / occupiedPositionsList.length) * 100)
        : 0;
      return { type, count, percent };
    });

    return {
      allEmploymentTypeCategories: categories,
      employmentTypeStats: stats,
      missingEmploymentTypeCount: missingCount
    };
  }, [occupiedPositionsList, isUsingRealData]);

  // Hiring Type (نوع استخدام / نحوه جذب) distribution among occupied positions
  const getPositionHiringType = (p: (typeof dashboardPositions)[number]): string => {
    const raw = (p.generalRecruitmentType || '').trim();
    if (raw) return raw;
    if (p.veteranConversionLicense) return 'تبدیل وضعیت ایثارگران';
    if (isUsingRealData) return MISSING_DATA_LABEL;
    const emp = getPositionEmploymentType(p);
    if (emp === 'قرارداد مدت معین' || emp === 'قرارداد مدت موقت') {
      return 'قرارداد مدت معین / خرید خدمت';
    }
    return 'آزمون استخدامی';
  };

  const { allHiringTypeCategories, hiringTypeStats, missingHiringTypeCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let missingCount = 0;
    for (let i = 0; i < occupiedPositionsList.length; i += 1) {
      const ht = getPositionHiringType(occupiedPositionsList[i]);
      if (ht === MISSING_DATA_LABEL) {
        missingCount += 1;
      } else {
        counts.set(ht, (counts.get(ht) || 0) + 1);
      }
    }

    const standardSet = new Set<string>(HIRING_TYPES);
    const presentStandard = HIRING_TYPES.filter(t => counts.has(t));
    const extras = Array.from(counts.keys())
      .filter(t => !standardSet.has(t))
      .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b, 'fa'));

    const categories: string[] = isUsingRealData
      ? (counts.size > 0 ? [...presentStandard, ...extras] : [...HIRING_TYPES])
      : [...HIRING_TYPES, ...extras];

    const stats = categories
      .map(type => {
        const count = counts.get(type) || 0;
        const percent = occupiedPositionsList.length > 0
          ? Math.round((count / occupiedPositionsList.length) * 100)
          : 0;
        return { type, count, percent };
      })
      .sort((a, b) => b.count - a.count);

    return {
      allHiringTypeCategories: categories,
      hiringTypeStats: stats,
      missingHiringTypeCount: missingCount
    };
  }, [occupiedPositionsList, isUsingRealData]);

  const VALID_GRADE_SET = useMemo(() => new Set<string>(ALL_GRADE_ORDER), []);

  const resolveUploadedPersonalGrade = (p: typeof dashboardPositions[number]): string => {
    const direct = normalizePositionGrade(p.occupantPersonalGrade);
    return direct && VALID_GRADE_SET.has(direct) ? direct : '';
  };

  // Grade breakdown across all visible positions (based on official oil industry grades)
  const buildGradeStats = (list: typeof dashboardPositions, includeAllOfficial = true) => {
    const map = new Map<string, { gradeEn: string; total: number; occupied: number; personalOccupied: number; vacant: number }>();
    if (includeAllOfficial) {
      OIL_POSITION_GRADES.forEach(g => {
        map.set(g, { gradeEn: g, total: 0, occupied: 0, personalOccupied: 0, vacant: 0 });
      });
      map.set('بدون پایه شخصی', { gradeEn: 'بدون پایه شخصی', total: 0, occupied: 0, personalOccupied: 0, vacant: 0 });
    }
    list.forEach(p => {
      const normPosGrade = normalizePositionGrade(p.grade);
      const gradeEn = normPosGrade && VALID_GRADE_SET.has(normPosGrade) ? normPosGrade : NO_POSITION_GRADE_LABEL;
      const entry = map.get(gradeEn) || { gradeEn, total: 0, occupied: 0, personalOccupied: 0, vacant: 0 };
      entry.total += 1;

      const directPersonalGrade = resolveUploadedPersonalGrade(p);
      const isOccupiedRecord = p.occupancyStatus === 'دارای شاغل' || Boolean(directPersonalGrade);

      if (isOccupiedRecord) {
        entry.occupied += 1;
        let personalGradeEn = directPersonalGrade;
        if (!personalGradeEn) {
          const empType = getPositionEmploymentType(p);
          personalGradeEn =
            empType === MISSING_DATA_LABEL
              ? (isUsingRealData ? MISSING_DATA_LABEL : 'بدون پایه شخصی')
              : hasPersonalGrade(empType)
              ? (
                  (isUsingRealData ? '' : normalizePersonalGradeForEmployment(p.grade, empType)) ||
                  (isUsingRealData ? MISSING_DATA_LABEL : 'بدون پایه شخصی')
                )
              : 'بدون پایه شخصی';
        }
        const personalEntry = map.get(personalGradeEn) || { gradeEn: personalGradeEn, total: 0, occupied: 0, personalOccupied: 0, vacant: 0 };
        personalEntry.personalOccupied += 1;
        map.set(personalGradeEn, personalEntry);
      } else {
        entry.vacant += 1;
      }
      map.set(gradeEn, entry);
    });
    return Array.from(map.values()).sort((a, b) => comparePositionGrades(a.gradeEn, b.gradeEn));
  };

  const { gradeStats, totalPersonalOccupiedCount } = useMemo(() => {
    const stats = buildGradeStats(dashboardPositions, true);
    return {
      gradeStats: stats,
      totalPersonalOccupiedCount: stats.reduce((sum, g) => sum + g.personalOccupied, 0)
    };
  }, [dashboardPositions, isUsingRealData]);

  const getGradeAlignmentCounts = (occupiedList: typeof dashboardPositions) => {
    let sameGradeCount = 0;
    let downGradeCount = 0;
    let officialPersonalCount = 0;
    let noPersonalGradeCount = 0;
    occupiedList.forEach(p => {
      const normPosGrade = normalizePositionGrade(p.grade);
      const posGrade = normPosGrade && VALID_GRADE_SET.has(normPosGrade) ? normPosGrade : '';

      let personalGrade = resolveUploadedPersonalGrade(p);
      if (!personalGrade) {
        const empType = getPositionEmploymentType(p);
        if (empType === MISSING_DATA_LABEL || !hasPersonalGrade(empType)) {
          noPersonalGradeCount += 1;
          return;
        }
        if (!isUsingRealData) {
          const fallback = normalizePersonalGradeForEmployment(p.grade, empType);
          if (fallback && VALID_GRADE_SET.has(fallback)) personalGrade = fallback;
        }
      }

      if (!posGrade || !personalGrade) {
        noPersonalGradeCount += 1;
        return;
      }
      officialPersonalCount += 1;
      const cmp = comparePositionGrades(posGrade, personalGrade);
      if (cmp === 0) sameGradeCount += 1;
      else if (cmp < 0) downGradeCount += 1;
    });
    return { sameGradeCount, downGradeCount, officialPersonalCount, noPersonalGradeCount };
  };

  const alignmentSourceList = useMemo(
    () =>
      dashboardPositions.filter(
        p => p.occupancyStatus === 'دارای شاغل' || Boolean(resolveUploadedPersonalGrade(p))
      ),
    [dashboardPositions, VALID_GRADE_SET]
  );

  const { sameGradeCount, downGradeCount, officialPersonalCount, noPersonalGradeCount } = useMemo(
    () => getGradeAlignmentCounts(alignmentSourceList),
    [alignmentSourceList, isUsingRealData]
  );

  const calcRetirementHorizonInfo = (pos: typeof dashboardPositions[number]) => {
    const calcJalaliDiff = (sy: number, sm: number, sd: number, ry: number, rm: number, rd: number) => {
      let years = ry - sy;
      let months = rm - sm;
      let days = rd - sd;
      if (days < 0) {
        months -= 1;
        const prevMonth = rm - 1 <= 0 ? 12 : rm - 1;
        const prevMonthDays = prevMonth <= 6 ? 31 : prevMonth <= 11 ? 30 : 29;
        days += prevMonthDays;
      }
      if (months < 0) {
        years -= 1;
        months += 12;
      }
      const totalDays = years * 365 + months * 30 + days;
      return { years, months, days, totalDays };
    };

    const formatRemainingDuration = (years: number, months: number, days: number) => {
      if (years > 0 && months > 0) {
        return `${toPersianDigits(years)} سال و ${toPersianDigits(months)} ماه`;
      }
      if (years > 0) {
        return `${toPersianDigits(years)} سال`;
      }
      if (months > 0 && days > 0) {
        return `${toPersianDigits(months)} ماه و ${toPersianDigits(days)} روز`;
      }
      if (months > 0) {
        return `${toPersianDigits(months)} ماه`;
      }
      if (days > 0) {
        return `${toPersianDigits(days)} روز`;
      }
      return 'کمتر از ۱ روز';
    };

    if (pos.occupancyStatus !== 'دارای شاغل') {
      return { sortDays: 99999, remainingText: '' };
    }

    const todayParts = parsePersianDateParts(getTodayPersianDate());
    const ty = parseInt(todayParts.year, 10);
    const tm = parseInt(todayParts.month, 10);
    const td = parseInt(todayParts.day, 10);

    let remainingText = pos.isNearRetirement ? 'کمتر از ۳ سال' : MISSING_DATA_LABEL;
    let sortDays = pos.isNearRetirement ? 365 : 99999;

    if (pos.occupantRetirementDate) {
      const retParts = parsePersianDateParts(pos.occupantRetirementDate);
      const ry = parseInt(retParts.year, 10);
      const rm = parseInt(retParts.month, 10);
      const rd = parseInt(retParts.day, 10);

      const liveDiff = calcJalaliDiff(ty, tm, td, ry, rm, rd);
      if (liveDiff.totalDays >= 0) {
        remainingText = formatRemainingDuration(liveDiff.years, liveDiff.months, liveDiff.days);
        sortDays = liveDiff.totalDays;
      } else if (pos.isNearRetirement) {
        const baseDiff = calcJalaliDiff(1403, 8, 15, ry, rm, rd);
        if (baseDiff.totalDays >= 0) {
          remainingText = formatRemainingDuration(baseDiff.years, baseDiff.months, baseDiff.days);
          sortDays = baseDiff.totalDays;
        } else {
          remainingText = 'در شرف بازنشستگی (فوری)';
          sortDays = 0;
        }
      } else {
        sortDays = -1;
      }
    }

    return { sortDays, remainingText };
  };

  const todayJalali = useMemo(() => getTodayJalaliParts(), []);
  const todayJalaliDisplay = useMemo(
    () => formatJalaliYMD(todayJalali.year, todayJalali.month, todayJalali.day),
    [todayJalali]
  );

  const retirementBaseYear = useMemo(() => {
    const parsed = parseInt(parsePersianDateParts(getTodayPersianDate()).year, 10);
    return Number.isNaN(parsed) ? todayJalali.year : parsed;
  }, [todayJalali.year]);

  const getRetirementMatrixYear = (
    pos: typeof dashboardPositions[number],
    maxYears: 3 | 5 | 10
  ): number | null => {
    if (pos.occupancyStatus !== 'دارای شاغل') return null;
    const endYear = retirementBaseYear + maxYears - 1;
    let retYear = pos.occupantRetirementDate
      ? parseInt(parsePersianDateParts(pos.occupantRetirementDate).year, 10)
      : NaN;

    if (pos.isNearRetirement && (Number.isNaN(retYear) || retYear < retirementBaseYear)) {
      retYear = retirementBaseYear;
    }

    if (!Number.isNaN(retYear) && retYear >= retirementBaseYear && retYear <= endYear) {
      return retYear;
    }
    return null;
  };

  const isWithinRetirementHorizon = (pos: typeof dashboardPositions[number], maxYears: 3 | 5 | 10) => {
    return getRetirementMatrixYear(pos, maxYears) !== null;
  };

  type RetirementYearMatrixRow = {
    familyKey: string;
    familyName: string;
    countsByYear: Record<number, number>;
    total: number;
  };

  type RetirementYearMatrix = {
    years: number[];
    rows: RetirementYearMatrixRow[];
    totalsByYear: Record<number, number>;
    grandTotal: number;
  };

  const buildRetirementYearMatrix = (
    list: typeof dashboardPositions,
    maxYears: 3 | 5 | 10
  ): RetirementYearMatrix => {
    const years = Array.from({ length: maxYears }, (_, i) => retirementBaseYear + i);
    const totalsByYear: Record<number, number> = {};
    years.forEach((y) => {
      totalsByYear[y] = 0;
    });

    const rowMap = new Map<string, RetirementYearMatrixRow>();

    list.forEach((pos) => {
      const retYear = getRetirementMatrixYear(pos, maxYears);
      if (retYear === null) return;

      const familyKey = pos.jobFamilyCode || 'UNKNOWN';
      const familyName =
        pos.jobFamilyName ||
        OIL_JOB_FAMILIES.find((f) => f.familyCode === pos.jobFamilyCode)?.familyName ||
        MISSING_DATA_LABEL;

      let row = rowMap.get(familyKey);
      if (!row) {
        const countsByYear: Record<number, number> = {};
        years.forEach((y) => {
          countsByYear[y] = 0;
        });
        row = { familyKey, familyName, countsByYear, total: 0 };
        rowMap.set(familyKey, row);
      }

      row.countsByYear[retYear] = (row.countsByYear[retYear] || 0) + 1;
      row.total += 1;
      totalsByYear[retYear] = (totalsByYear[retYear] || 0) + 1;
    });

    const rows = Array.from(rowMap.values()).sort(
      (a, b) => b.total - a.total || a.familyName.localeCompare(b.familyName, 'fa')
    );

    const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);

    return { years, rows, totalsByYear, grandTotal };
  };

  const renderRetirementYearMatrix = (
    matrix: RetirementYearMatrix,
    accent: 'rose' | 'indigo' | 'blue',
    totalLabel: string,
    emptyMessage: string,
    maxHeightClass = 'max-h-64'
  ) => {
    const accentStyles =
      accent === 'indigo'
        ? {
            rowHover: 'hover:bg-indigo-50/40',
            cellBadge: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
            totalText: 'text-indigo-800'
          }
        : accent === 'blue'
        ? {
            rowHover: 'hover:bg-blue-50/40',
            cellBadge: 'bg-blue-50 text-blue-800 border-blue-200/80',
            totalText: 'text-blue-800'
          }
        : {
            rowHover: 'hover:bg-rose-50/40',
            cellBadge: 'bg-rose-50 text-rose-800 border-rose-200/80',
            totalText: 'text-rose-800'
          };

    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white flex-1 flex flex-col">
        <div className={`overflow-x-auto ${maxHeightClass} overflow-y-auto flex-1`}>
          <table className="w-full text-right border-collapse text-xs">
            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                <th className="py-2.5 px-3 sticky right-0 z-30 bg-slate-100/95 border-l border-slate-200 min-w-[170px] whitespace-nowrap">
                  خانواده شغلی
                </th>
                {matrix.years.map((year) => (
                  <th
                    key={year}
                    className="py-2.5 px-2.5 text-center font-vazir-fd tabular-nums whitespace-nowrap min-w-[64px]"
                  >
                    {toPersianDigits(year)}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap border-r border-slate-200 min-w-[68px]">
                  جمع
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrix.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={matrix.years.length + 2}
                    className="py-6 px-3 text-center text-slate-500"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                matrix.rows.map((row) => (
                  <tr key={row.familyKey} className={`${accentStyles.rowHover} transition-colors`}>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 sticky right-0 z-10 bg-white border-l border-slate-100 whitespace-nowrap">
                      {row.familyName}
                    </td>
                    {matrix.years.map((year) => {
                      const count = row.countsByYear[year] || 0;
                      return (
                        <td
                          key={year}
                          className="py-2.5 px-2.5 text-center font-vazir-fd tabular-nums whitespace-nowrap"
                        >
                          {count > 0 ? (
                            <span
                              className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md border font-bold text-[11px] ${accentStyles.cellBadge}`}
                            >
                              {toPersianDigits(count)}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td
                      className={`py-2.5 px-3 text-center font-vazir-fd tabular-nums font-bold border-r border-slate-100 whitespace-nowrap ${accentStyles.totalText}`}
                    >
                      {toPersianDigits(row.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {matrix.rows.length > 0 && (
              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                  <td className="py-2.5 px-3 sticky right-0 z-20 bg-slate-50 border-l border-slate-200 whitespace-nowrap">
                    {totalLabel}
                  </td>
                  {matrix.years.map((year) => {
                    const colTotal = matrix.totalsByYear[year] || 0;
                    return (
                      <td
                        key={year}
                        className="py-2.5 px-2.5 text-center font-vazir-fd tabular-nums whitespace-nowrap text-slate-700"
                      >
                        {colTotal > 0 ? toPersianDigits(colTotal) : '۰'}
                      </td>
                    );
                  })}
                  <td
                    className={`py-2.5 px-3 text-center font-vazir-fd tabular-nums border-r border-slate-200 whitespace-nowrap ${accentStyles.totalText}`}
                  >
                    {toPersianDigits(matrix.grandTotal)} نفر
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  };

  const scopedPastRetirements = useMemo(() => {
    if (isCompanyScoped) {
      return pastRetirementRecords.filter(r => canUserAccessCompany(currentUser, r.company));
    }
    return pastRetirementRecords;
  }, [pastRetirementRecords, isCompanyScoped, currentUser]);

  const buildPastRetirementYearMatrix = (records: PastRetirementRecord[]): RetirementYearMatrix => {
    const years = [...PAST_RETIREMENT_YEARS];
    const totalsByYear: Record<number, number> = {};
    years.forEach((y) => {
      totalsByYear[y] = 0;
    });

    const rowMap = new Map<string, RetirementYearMatrixRow>();

    records.forEach((rec) => {
      if (!years.includes(rec.retirementYear as (typeof PAST_RETIREMENT_YEARS)[number])) return;

      const familyKey = rec.jobFamilyCode || 'UNKNOWN';
      const familyName =
        rec.jobFamilyName ||
        OIL_JOB_FAMILIES.find((f) => f.familyCode === rec.jobFamilyCode)?.familyName ||
        MISSING_DATA_LABEL;

      let row = rowMap.get(familyKey);
      if (!row) {
        const countsByYear: Record<number, number> = {};
        years.forEach((y) => {
          countsByYear[y] = 0;
        });
        row = { familyKey, familyName, countsByYear, total: 0 };
        rowMap.set(familyKey, row);
      }

      row.countsByYear[rec.retirementYear] = (row.countsByYear[rec.retirementYear] || 0) + rec.count;
      row.total += rec.count;
      totalsByYear[rec.retirementYear] = (totalsByYear[rec.retirementYear] || 0) + rec.count;
    });

    const rows = Array.from(rowMap.values()).sort(
      (a, b) => b.total - a.total || a.familyName.localeCompare(b.familyName, 'fa')
    );

    const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);

    return { years, rows, totalsByYear, grandTotal };
  };

  const isRetirementTabOrModal =
    activeDashboardTab === 'retirement' ||
    activeSectionModal === 'retirement_past_10_years' ||
    activeSectionModal === 'retirement_10_years' ||
    activeSectionModal === 'retirement_deferrals';

  const isPositionsTabOrModal =
    activeDashboardTab === 'positions_occupants' ||
    activeSectionModal === 'education_matrix' ||
    activeSectionModal === 'occupants_demographics';

  const isVeteransTabOrModal =
    activeDashboardTab === 'veterans' ||
    activeSectionModal === 'veteran_conversions' ||
    activeSectionModal === 'veteran_demographics';

  const isElitesTabOrModal =
    activeDashboardTab === 'elites' ||
    activeSectionModal === 'elites_overview' ||
    activeSectionModal === 'elites_families' ||
    activeSectionModal === 'elites_grades' ||
    activeSectionModal === 'elites_demographics' ||
    activeSectionModal === 'elites_roster';

  const past10YearsRetirementMatrix = useMemo(
    () =>
      isRetirementTabOrModal
        ? buildPastRetirementYearMatrix(scopedPastRetirements)
        : { years: [], rows: [], totalsByYear: {}, grandTotal: 0 },
    [isRetirementTabOrModal, scopedPastRetirements]
  );

  const retirement10YearsList = useMemo(() => {
    if (!isRetirementTabOrModal) return [];
    return dashboardPositions.filter(p => isWithinRetirementHorizon(p, 10));
  }, [isRetirementTabOrModal, dashboardPositions, retirementBaseYear]);

  const retirement10YearsMatrix = useMemo(
    () =>
      isRetirementTabOrModal
        ? buildRetirementYearMatrix(retirement10YearsList, 10)
        : { years: [], rows: [], totalsByYear: {}, grandTotal: 0 },
    [isRetirementTabOrModal, retirement10YearsList, retirementBaseYear]
  );

  const resolveDeferralServiceStatus = (pos: typeof dashboardPositions[number]): string => {
    const raw = (pos.occupantServiceStatus || '').trim();
    if (raw) return raw;
    return isUsingRealData ? MISSING_DATA_LABEL : 'شاغل';
  };

  const resolveDeferralOccupantDegree = (pos: typeof dashboardPositions[number]): string => {
    const raw = isUsingRealData
      ? pos.occupantDegreeLevel
      : pos.occupantDegreeLevel || pos.degreeLevel;
    const cleaned = (raw || '').trim();
    if (!cleaned || cleaned === 'فاقد اطلاعات') return MISSING_DATA_LABEL;
    return cleaned;
  };

  const normalizePersonnelCodeKey = (raw?: string): string => {
    if (!raw) return '';
    const cleaned = toEnglishDigits(raw)
      .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E\s\-_]/g, '')
      .trim();
    if (
      !cleaned ||
      cleaned === MISSING_DATA_LABEL ||
      cleaned === 'نامشخص' ||
      cleaned === 'فاقداطلاعات'
    ) {
      return '';
    }
    return /^\d+$/.test(cleaned) ? cleaned.replace(/^0+(?=\d)/, '') : cleaned;
  };

  type RetirementDeferralRow = {
    id: string;
    personnelCode: string;
    personnelCodeKey: string;
    familyName: string;
    grade: string;
    gradeLabel: string;
    personalGrade: string;
    personalGradeLabel: string;
    hasValidPersonalGrade: boolean;
    serviceStatus: string;
    occupantDegree: string;
    deferralDuration: string;
    normalRetirementDate: string;
    deferredRetirementDate: string;
    deferralCount: number;
    deferralCountText: string;
    personRecordCount: number;
    personRecordCountText: string;
    sortDate: number;
  };

  const enrichDeferralRowsWithPersonCounts = (
    rows: Omit<RetirementDeferralRow, 'personRecordCount' | 'personRecordCountText'>[]
  ): RetirementDeferralRow[] => {
    const counts = new Map<string, number>();
    for (let i = 0; i < rows.length; i += 1) {
      const key = rows[i].personnelCodeKey;
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return rows.map(row => {
      const personRecordCount = row.personnelCodeKey ? (counts.get(row.personnelCodeKey) || 0) : 0;
      return {
        ...row,
        personRecordCount,
        personRecordCountText:
          personRecordCount > 0 ? `${toPersianDigits(personRecordCount)} بار` : MISSING_DATA_LABEL
      };
    });
  };

  const summarizeDeferralRows = (rows: RetirementDeferralRow[]) => {
    const counts = new Map<string, number>();
    const maxFileCountByCode = new Map<string, number>();
    let rowsWithCode = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (!r.personnelCodeKey) continue;
      rowsWithCode += 1;
      counts.set(r.personnelCodeKey, (counts.get(r.personnelCodeKey) || 0) + 1);
      const prevMax = maxFileCountByCode.get(r.personnelCodeKey) || 0;
      if (r.deferralCount > prevMax) {
        maxFileCountByCode.set(r.personnelCodeKey, r.deferralCount);
      }
    }
    let repeatedPeopleCount = 0;
    let repeatedByRowsCount = 0;
    counts.forEach((rowCnt, key) => {
      const maxFileCnt = maxFileCountByCode.get(key) || 0;
      if (rowCnt > 1) repeatedByRowsCount += 1;
      if (rowCnt > 1 || maxFileCnt > 1) repeatedPeopleCount += 1;
    });
    const uniquePeopleCount = counts.size;
    return {
      totalRecords: rows.length,
      rowsWithCode,
      missingCodeCount: rows.length - rowsWithCode,
      hasPersonnelCodes: rowsWithCode > 0,
      uniquePeopleCount,
      duplicateRecordsCount: rowsWithCode - uniquePeopleCount,
      repeatedPeopleCount,
      repeatedByRowsCount
    };
  };

  const calculateDeferralDurationYearsMonths = (
    normalDateStr?: string,
    deferredDateStr?: string
  ): string => {
    const parseStrictJalali = (
      raw?: string
    ): { y: number; m: number; d: number; yearOnly: boolean } | null => {
      if (!raw || raw === MISSING_DATA_LABEL) return null;
      const eng = toEnglishDigits(raw)
        .replace(/[\u061C\u200B\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u034F\u180E]/g, '')
        .trim();
      if (!eng) return null;

      const ymdMatch = eng.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
      if (ymdMatch) {
        const y = parseInt(ymdMatch[1], 10);
        const m = parseInt(ymdMatch[2], 10);
        const d = parseInt(ymdMatch[3], 10);
        if (y >= 1300 && y <= 1500 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return { y, m, d, yearOnly: false };
        }
      }

      const compact = eng.replace(/\D/g, '');
      if (/^\d{8}$/.test(compact)) {
        const y = parseInt(compact.slice(0, 4), 10);
        const m = parseInt(compact.slice(4, 6), 10);
        const d = parseInt(compact.slice(6, 8), 10);
        if (y >= 1300 && y <= 1500 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return { y, m, d, yearOnly: false };
        }
      }

      if (/^1[34]\d{2}$/.test(eng)) {
        const y = parseInt(eng, 10);
        return { y, m: 1, d: 1, yearOnly: true };
      }

      return null;
    };

    const isLeapJalali = (y: number): boolean => {
      const rem = ((y % 33) + 33) % 33;
      return rem === 1 || rem === 5 || rem === 9 || rem === 13 || rem === 17 || rem === 22 || rem === 26 || rem === 30;
    };

    const jalaliMonthLen = (y: number, m: number): number => {
      if (m <= 6) return 31;
      if (m <= 11) return 30;
      return isLeapJalali(y) ? 30 : 29;
    };

    const start = parseStrictJalali(normalDateStr);
    const end = parseStrictJalali(deferredDateStr);
    if (!start || !end) return '';

    if (start.yearOnly || end.yearOnly) {
      const yearsDiff = end.y - start.y;
      if (yearsDiff < 0) return '';
      return yearsDiff === 0 ? '۰ ماه' : `${toPersianDigits(yearsDiff)} سال`;
    }

    const startVal = start.y * 10000 + start.m * 100 + start.d;
    const endVal = end.y * 10000 + end.m * 100 + end.d;
    if (endVal < startVal) return '';

    let totalMonths = (end.y - start.y) * 12 + (end.m - start.m);
    const isStartEndOfMonth = start.d >= jalaliMonthLen(start.y, start.m);
    const isEndEndOfMonth = end.d >= jalaliMonthLen(end.y, end.m);

    if (start.d === 1 && isEndEndOfMonth) {
      totalMonths += 1;
    } else if (end.d < start.d && !(isStartEndOfMonth && isEndEndOfMonth)) {
      totalMonths -= 1;
    }

    if (totalMonths < 0) return '';
    const years = Math.floor(totalMonths / 12);
    const months = totalMonths % 12;

    if (years > 0 && months > 0) {
      return `${toPersianDigits(years)} سال و ${toPersianDigits(months)} ماه`;
    }
    if (years > 0) {
      return `${toPersianDigits(years)} سال`;
    }
    if (months > 0) {
      return `${toPersianDigits(months)} ماه`;
    }
    return endVal > startVal ? 'کمتر از ۱ ماه' : '۰ ماه';
  };

  const groupDeferralRowsByPerson = (rows: RetirementDeferralRow[]): RetirementDeferralRow[] => {
    const groups = new Map<string, RetirementDeferralRow[]>();
    const withoutCode: RetirementDeferralRow[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (!r.personnelCodeKey) {
        withoutCode.push(r);
        continue;
      }
      const existing = groups.get(r.personnelCodeKey);
      if (existing) existing.push(r);
      else groups.set(r.personnelCodeKey, [r]);
    }

    const grouped: RetirementDeferralRow[] = [];
    groups.forEach((items, key) => {
      const sorted = [...items].sort((a, b) => {
        const ad = a.sortDate >= 99999999 ? -1 : a.sortDate;
        const bd = b.sortDate >= 99999999 ? -1 : b.sortDate;
        return bd - ad;
      });
      const latest = sorted[0];
      const earliestNormal = sorted
        .filter(i => i.normalRetirementDate && i.normalRetirementDate !== MISSING_DATA_LABEL)
        .sort((a, b) => a.normalRetirementDate.localeCompare(b.normalRetirementDate, 'en'))[0];
      const latestDeferred = sorted.find(
        i => i.deferredRetirementDate && i.deferredRetirementDate !== MISSING_DATA_LABEL
      );
      const durations = Array.from(
        new Set(
          items
            .map(i => i.deferralDuration)
            .filter(d => d && d !== MISSING_DATA_LABEL)
        )
      );
      const maxFileCount = items.reduce((max, i) => (i.deferralCount > max ? i.deferralCount : max), 0);
      const firstRawFileCountText = items.find(i => i.deferralCountText !== MISSING_DATA_LABEL)?.deferralCountText;
      const personRecordCount = items.length;

      const normalRetirementDate = earliestNormal?.normalRetirementDate || latest.normalRetirementDate;
      const deferredRetirementDate = latestDeferred?.deferredRetirementDate || latest.deferredRetirementDate;
      const calculatedGroupDuration = calculateDeferralDurationYearsMonths(
        normalRetirementDate,
        deferredRetirementDate
      );

      const firstValidDegree = items.find(
        i => i.occupantDegree && i.occupantDegree !== MISSING_DATA_LABEL
      )?.occupantDegree;

      grouped.push({
        ...latest,
        id: `grouped-${key}`,
        occupantDegree: firstValidDegree || latest.occupantDegree,
        deferralDuration:
          calculatedGroupDuration ||
          (durations.length > 0 ? durations.join(' ، ') : MISSING_DATA_LABEL),
        normalRetirementDate,
        deferredRetirementDate,
        deferralCount: maxFileCount,
        deferralCountText:
          maxFileCount > 0
            ? `${toPersianDigits(maxFileCount)} بار`
            : firstRawFileCountText || MISSING_DATA_LABEL,
        personRecordCount,
        personRecordCountText: `${toPersianDigits(personRecordCount)} بار`
      });
    });

    grouped.sort(
      (a, b) =>
        b.personRecordCount - a.personRecordCount ||
        b.deferralCount - a.deferralCount ||
        a.sortDate - b.sortDate ||
        a.familyName.localeCompare(b.familyName, 'fa') ||
        comparePositionGrades(a.grade, b.grade)
    );

    return [...grouped, ...withoutCode];
  };

  const buildRetirementDeferralRows = (list: typeof dashboardPositions): RetirementDeferralRow[] => {
    const parseDateSortValue = (dateStr?: string) => {
      if (!dateStr) return 99999999;
      const { year, month, day } = parsePersianDateParts(dateStr);
      return parseInt(`${year}${month}${day}`, 10) || 99999999;
    };

    const resolveDeferralPersonalGrade = (pos: typeof dashboardPositions[number]): string => {
      const directPersonalGrade = resolveUploadedPersonalGrade(pos);
      if (directPersonalGrade) return directPersonalGrade;
      const empType = getPositionEmploymentType(pos);
      if (empType === MISSING_DATA_LABEL) {
        return isUsingRealData ? MISSING_DATA_LABEL : 'بدون پایه شخصی';
      }
      if (hasPersonalGrade(empType)) {
        return (
          (isUsingRealData ? '' : normalizePersonalGradeForEmployment(pos.grade, empType)) ||
          (isUsingRealData ? MISSING_DATA_LABEL : 'بدون پایه شخصی')
        );
      }
      return 'بدون پایه شخصی';
    };

    const rawRows = list
      .filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral)
      .map(pos => {
        const personnelCodeRaw = (pos.occupantPersonnelCode || '').trim();
        const personnelCodeKey = normalizePersonnelCodeKey(personnelCodeRaw);
        const personnelCode = personnelCodeKey ? toPersianDigits(personnelCodeRaw) : MISSING_DATA_LABEL;
        const familyName =
          pos.jobFamilyName ||
          OIL_JOB_FAMILIES.find(f => f.familyCode === pos.jobFamilyCode)?.familyName ||
          MISSING_DATA_LABEL;
        const gradeLabel = normalizePositionGrade(pos.grade) ? formatPositionGrade(pos.grade) : NO_POSITION_GRADE_LABEL;
        const personalGradeEn = resolveDeferralPersonalGrade(pos);
        const personalGradeLabel =
          personalGradeEn === MISSING_DATA_LABEL || personalGradeEn === 'بدون پایه شخصی'
            ? personalGradeEn
            : formatPositionGrade(personalGradeEn);
        const hasValidPersonalGrade =
          personalGradeEn !== MISSING_DATA_LABEL && personalGradeEn !== 'بدون پایه شخصی';
        const serviceStatus = resolveDeferralServiceStatus(pos);
        const occupantDegree = resolveDeferralOccupantDegree(pos);
        const deferralCount = pos.retirementDeferralCount ?? 1;

        return {
          id: pos.id,
          personnelCode,
          personnelCodeKey,
          familyName,
          grade: pos.grade,
          gradeLabel,
          personalGrade: personalGradeEn,
          personalGradeLabel,
          hasValidPersonalGrade,
          serviceStatus,
          occupantDegree,
          deferralDuration:
            calculateDeferralDurationYearsMonths(
              pos.occupantRetirementDate,
              pos.deferredRetirementDate
            ) ||
            (pos.retirementDeferralDuration
              ? toPersianDigits(pos.retirementDeferralDuration)
              : MISSING_DATA_LABEL),
          normalRetirementDate: pos.occupantRetirementDate
            ? toPersianDigits(pos.occupantRetirementDate)
            : MISSING_DATA_LABEL,
          deferredRetirementDate: pos.deferredRetirementDate
            ? toPersianDigits(pos.deferredRetirementDate)
            : MISSING_DATA_LABEL,
          deferralCount,
          deferralCountText: `${toPersianDigits(deferralCount)} بار`,
          sortDate: parseDateSortValue(pos.deferredRetirementDate || pos.occupantRetirementDate)
        };
      })
      .sort(
        (a, b) =>
          a.sortDate - b.sortDate ||
          a.familyName.localeCompare(b.familyName, 'fa') ||
          comparePositionGrades(a.grade, b.grade)
      );

    return enrichDeferralRowsWithPersonCounts(rawRows);
  };

  const useImportedDeferrals = Boolean(importedDeferralEntries && importedDeferralEntries.length > 0);
  const importedDeferralsHaveCompany = useMemo(
    () => Boolean(useImportedDeferrals && importedDeferralEntries!.some(e => Boolean(e.company))),
    [useImportedDeferrals, importedDeferralEntries]
  );
  const scopedImportedDeferrals = useMemo<RetirementDeferralEntry[]>(() => {
    if (!useImportedDeferrals || !importedDeferralEntries) return [];
    if (isCompanyScoped && importedDeferralsHaveCompany) {
      return importedDeferralEntries.filter(e => canUserAccessCompany(currentUser, e.company));
    }
    return importedDeferralEntries;
  }, [useImportedDeferrals, importedDeferralEntries, isCompanyScoped, currentUser, importedDeferralsHaveCompany]);

  const buildDeferralRowsFromEntries = (entries: RetirementDeferralEntry[]): RetirementDeferralRow[] => {
    const parseDateSortValue = (dateStr?: string) => {
      if (!dateStr) return 99999999;
      const { year, month, day } = parsePersianDateParts(dateStr);
      return parseInt(`${year}${month}${day}`, 10) || 99999999;
    };

    const rawRows = entries
      .map(entry => {
        const personnelCodeRaw = entry.personnelCode?.trim() || '';
        const personnelCodeKey = normalizePersonnelCodeKey(personnelCodeRaw);
        const personnelCode = personnelCodeKey ? toPersianDigits(personnelCodeRaw) : MISSING_DATA_LABEL;
        const familyName = entry.familyName?.trim() || MISSING_DATA_LABEL;
        const gradeRaw = entry.grade?.trim() || '';
        const gradeLabel = normalizePositionGrade(gradeRaw) ? formatPositionGrade(gradeRaw) : NO_POSITION_GRADE_LABEL;
        const pGradeRaw = entry.personalGrade?.trim() || '';
        const personalGradeEn = pGradeRaw || MISSING_DATA_LABEL;
        const hasValidPersonalGrade = Boolean(pGradeRaw && pGradeRaw !== MISSING_DATA_LABEL && pGradeRaw !== 'بدون پایه شخصی');
        const personalGradeLabel = hasValidPersonalGrade
          ? formatPositionGrade(pGradeRaw)
          : personalGradeEn;
        const serviceStatus = entry.serviceStatus?.trim() || MISSING_DATA_LABEL;
        const occupantDegree = entry.occupantDegree?.trim() || MISSING_DATA_LABEL;
        const deferralDuration =
          calculateDeferralDurationYearsMonths(
            entry.normalRetirementDate,
            entry.deferredRetirementDate
          ) ||
          (entry.deferralDuration?.trim()
            ? toPersianDigits(entry.deferralDuration.trim())
            : MISSING_DATA_LABEL);
        const normalRetirementDate = entry.normalRetirementDate?.trim()
          ? toPersianDigits(entry.normalRetirementDate.trim())
          : MISSING_DATA_LABEL;
        const deferredRetirementDate = entry.deferredRetirementDate?.trim()
          ? toPersianDigits(entry.deferredRetirementDate.trim())
          : MISSING_DATA_LABEL;
        const hasCountNum = typeof entry.deferralCount === 'number' && Number.isFinite(entry.deferralCount) && entry.deferralCount > 0;
        const deferralCount = hasCountNum ? entry.deferralCount! : 0;
        const deferralCountText = hasCountNum
          ? `${toPersianDigits(entry.deferralCount!)} بار`
          : entry.deferralCountRaw?.trim()
            ? toPersianDigits(entry.deferralCountRaw.trim())
            : MISSING_DATA_LABEL;

        return {
          id: entry.id,
          personnelCode,
          personnelCodeKey,
          familyName,
          grade: gradeRaw || MISSING_DATA_LABEL,
          gradeLabel,
          personalGrade: personalGradeEn,
          personalGradeLabel,
          hasValidPersonalGrade,
          serviceStatus,
          occupantDegree,
          deferralDuration,
          normalRetirementDate,
          deferredRetirementDate,
          deferralCount,
          deferralCountText,
          sortDate: parseDateSortValue(entry.deferredRetirementDate || entry.normalRetirementDate)
        };
      })
      .sort(
        (a, b) =>
          a.sortDate - b.sortDate ||
          a.familyName.localeCompare(b.familyName, 'fa') ||
          comparePositionGrades(a.grade, b.grade)
      );

    return enrichDeferralRowsWithPersonCounts(rawRows);
  };

  const retirementDeferralRows = useMemo(
    () =>
      isRetirementTabOrModal
        ? useImportedDeferrals
          ? buildDeferralRowsFromEntries(scopedImportedDeferrals)
          : buildRetirementDeferralRows(dashboardPositions)
        : [],
    [isRetirementTabOrModal, useImportedDeferrals, scopedImportedDeferrals, dashboardPositions, isUsingRealData]
  );

  const retirementDeferralSummary = useMemo(
    () => summarizeDeferralRows(retirementDeferralRows),
    [retirementDeferralRows]
  );

  const displayedRetirementDeferralRows = useMemo(
    () =>
      deferralTableViewMode === 'grouped'
        ? groupDeferralRowsByPerson(retirementDeferralRows)
        : retirementDeferralRows,
    [deferralTableViewMode, retirementDeferralRows]
  );

  // Education Level Cross-Tabulation Matrix (Occupants degree rows vs Organizational Positions base degree columns)
  const buildEducationMatrix = (list: typeof dashboardPositions) => {
    const emptyRow = (): Record<DegreeLevel, number> => ({
      'زیر دیپلم': 0,
      'دیپلم': 0,
      'کاردانی': 0,
      'کارشناسی': 0,
      'کارشناسی ارشد': 0,
      'دکتری': 0,
      'دکترای غیر پزشکی': 0,
      'دکترای درمان': 0,
      'دکترای تخصصی درمان': 0
    });

    const matrixMap = new Map<DegreeLevel, Record<DegreeLevel, number>>();
    const occRowMap = new Map<DegreeLevel, Record<DegreeLevel, number>>();
    ORDERED_DEGREES.forEach(deg => {
      matrixMap.set(deg, emptyRow());
      occRowMap.set(deg, emptyRow());
    });

    const unrecordedOccByPosDeg = emptyRow();
    const unrecordedPosByOccDeg = emptyRow();
    const vacantByPosDeg = emptyRow();
    const occColTotals = emptyRow();
    let occupiedGrandTotal = 0;
    let vacantGrandTotal = 0;
    let exactMatchCount = 0;
    let higherDegreeCount = 0;
    let lowerDegreeCount = 0;
    let unrecordedPosDegreeCount = 0;
    let unrecordedOccDegreeCount = 0;
    let unrecordedPosAndOccCount = 0;
    let unrecordedPosVacantCount = 0;
    let maxCellCount = 0;

    list.forEach(pos => {
      if (!isValidDegreeLevel(pos.degreeLevel)) {
        unrecordedPosDegreeCount += 1;
        if (pos.occupancyStatus === 'دارای شاغل') {
          const rawOccDeg = pos.occupantDegreeLevel;
          if (isValidDegreeLevel(rawOccDeg)) {
            unrecordedPosByOccDeg[rawOccDeg] += 1;
            occColTotals[rawOccDeg] += 1;
          } else {
            unrecordedPosAndOccCount += 1;
            unrecordedOccDegreeCount += 1;
          }
        } else {
          unrecordedPosVacantCount += 1;
        }
        return;
      }
      const posDeg: DegreeLevel = pos.degreeLevel;

      if (pos.occupancyStatus === 'دارای شاغل') {
        const rawOccDeg = isUsingRealData
          ? pos.occupantDegreeLevel
          : pos.occupantDegreeLevel || pos.degreeLevel;
        if (!isValidDegreeLevel(rawOccDeg)) {
          unrecordedOccDegreeCount += 1;
          unrecordedOccByPosDeg[posDeg] += 1;
          occupiedGrandTotal += 1;
          return;
        }
        const occDeg: DegreeLevel = rawOccDeg;
        const rowCells = matrixMap.get(posDeg)!;
        rowCells[occDeg] += 1;
        const occCells = occRowMap.get(occDeg)!;
        occCells[posDeg] += 1;
        if (occCells[posDeg] > maxCellCount) maxCellCount = occCells[posDeg];
        occColTotals[occDeg] += 1;
        occupiedGrandTotal += 1;

        const occIdx = ORDERED_DEGREES.indexOf(occDeg);
        const posIdx = ORDERED_DEGREES.indexOf(posDeg);
        if (occIdx === posIdx) exactMatchCount += 1;
        else if (occIdx > posIdx) higherDegreeCount += 1;
        else lowerDegreeCount += 1;
      } else {
        vacantByPosDeg[posDeg] += 1;
        vacantGrandTotal += 1;
      }
    });

    const rows = ORDERED_DEGREES.map(posDeg => {
      const cells = matrixMap.get(posDeg)!;
      const knownOccTotal = ORDERED_DEGREES.reduce((sum, occDeg) => sum + cells[occDeg], 0);
      const unrecordedOccCount = unrecordedOccByPosDeg[posDeg];
      const occupiedTotal = knownOccTotal + unrecordedOccCount;
      const vacantTotal = vacantByPosDeg[posDeg];
      return {
        positionDegree: posDeg,
        cells,
        unrecordedOccCount,
        occupiedTotal,
        vacantTotal,
        rowTotal: occupiedTotal + vacantTotal
      };
    });

    const occRows = ORDERED_DEGREES.map((occDeg, occIdx) => {
      const cells = occRowMap.get(occDeg)!;
      let total = 0;
      let exact = 0;
      let lower = 0;
      let higher = 0;
      ORDERED_DEGREES.forEach((posDeg, posIdx) => {
        const val = cells[posDeg];
        total += val;
        if (occIdx === posIdx) exact += val;
        else if (occIdx < posIdx) lower += val;
        else higher += val;
      });
      const unrecordedPos = unrecordedPosByOccDeg[occDeg];
      return {
        occupantDegree: occDeg,
        cells,
        unrecordedPos,
        total: total + unrecordedPos,
        comparableTotal: total,
        exact,
        lower,
        higher
      };
    });

    const posColStats = emptyRow();
    const posColExact = emptyRow();
    const posColLower = emptyRow();
    const posColHigher = emptyRow();
    ORDERED_DEGREES.forEach((posDeg, posIdx) => {
      let occupied = unrecordedOccByPosDeg[posDeg];
      let exact = 0;
      let lower = 0;
      let higher = 0;
      ORDERED_DEGREES.forEach((occDeg, occIdx) => {
        const val = matrixMap.get(posDeg)![occDeg];
        occupied += val;
        if (occIdx === posIdx) exact += val;
        else if (occIdx < posIdx) lower += val;
        else higher += val;
      });
      posColStats[posDeg] = occupied;
      posColExact[posDeg] = exact;
      posColLower[posDeg] = lower;
      posColHigher[posDeg] = higher;
    });

    return {
      degrees: ORDERED_DEGREES,
      rows,
      occRows,
      posColStats,
      posColExact,
      posColLower,
      posColHigher,
      unrecordedOccByPosDeg,
      unrecordedPosByOccDeg,
      vacantByPosDeg,
      unrecordedPosAndOccCount,
      unrecordedPosVacantCount,
      maxCellCount,
      occColTotals,
      occupiedGrandTotal,
      vacantGrandTotal,
      grandTotal: occupiedGrandTotal + vacantGrandTotal,
      exactMatchCount,
      higherDegreeCount,
      lowerDegreeCount,
      unrecordedPosDegreeCount,
      unrecordedOccDegreeCount
    };
  };

  type EducationMatrixData = ReturnType<typeof buildEducationMatrix>;

  const educationMatrix = useMemo(
    () => (isPositionsTabOrModal ? buildEducationMatrix(dashboardPositions) : buildEducationMatrix([])),
    [isPositionsTabOrModal, dashboardPositions, isUsingRealData]
  );

  const renderEducationMatrixTable = (matrix: EducationMatrixData, compact = false) => {
    const cellPad = compact ? 'py-1.5 px-1.5' : 'py-2 px-2';
    const headerPad = compact ? 'py-1.5 px-1.5' : 'py-2 px-2';
    const showUnrecordedOccRow =
      matrix.unrecordedOccDegreeCount > 0 &&
      (Object.values(matrix.unrecordedOccByPosDeg).some(v => v > 0) || matrix.unrecordedPosAndOccCount > 0);
    const hasUnrecordedPosCol = matrix.unrecordedPosDegreeCount > 0;
    const hasVacantRow = matrix.vacantGrandTotal > 0 || matrix.unrecordedPosVacantCount > 0;
    const unrecordedOccRowTotal =
      ORDERED_DEGREES.reduce((sum, deg) => sum + matrix.unrecordedOccByPosDeg[deg], 0) +
      matrix.unrecordedPosAndOccCount;
    const unrecordedPosOccupiedTotal =
      ORDERED_DEGREES.reduce((sum, deg) => sum + matrix.unrecordedPosByOccDeg[deg], 0) +
      matrix.unrecordedPosAndOccCount;
    const comparableTotal = matrix.exactMatchCount + matrix.lowerDegreeCount + matrix.higherDegreeCount;
    const pct = (count: number) =>
      comparableTotal > 0 ? Math.round((count / comparableTotal) * 1000) / 10 : 0;

    const getEduCellClass = (val: number, occIdx: number, posIdx: number) => {
      const ratio =
        val > 0 && matrix.maxCellCount > 0
          ? Math.min(1, Math.log1p(val) / Math.log1p(matrix.maxCellCount))
          : 0;
      if (occIdx === posIdx) {
        if (val === 0) return 'bg-emerald-50/60 text-slate-300';
        if (ratio > 0.72) return 'bg-emerald-600 text-white font-extrabold';
        if (ratio > 0.4) return 'bg-emerald-400/90 text-emerald-950 font-extrabold';
        return 'bg-emerald-200/90 text-emerald-950 font-bold';
      }
      if (occIdx < posIdx) {
        // مدرک شاغل پایین‌تر از مبنای سمت
        if (val === 0) return 'bg-rose-50/45 text-slate-300';
        if (ratio > 0.72) return 'bg-rose-400 text-white font-bold';
        if (ratio > 0.4) return 'bg-rose-200/90 text-rose-950 font-bold';
        return 'bg-rose-100/90 text-rose-900 font-semibold';
      }
      // مدرک شاغل بالاتر از مبنای سمت
      if (val === 0) return 'bg-sky-50/45 text-slate-300';
      if (ratio > 0.72) return 'bg-sky-500 text-white font-bold';
      if (ratio > 0.4) return 'bg-sky-200/90 text-sky-950 font-bold';
      return 'bg-sky-100/90 text-sky-900 font-semibold';
    };

    return (
      <div className="space-y-2.5">
        {!compact && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-400 border border-emerald-600/40" />
                <span>منطبق با مبنا</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-rose-200 border border-rose-400/60" />
                <span>مدرک شاغل پایین‌تر از مبنا</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-200 border border-sky-400/60" />
                <span>مدرک شاغل بالاتر از مبنا</span>
              </span>
            </div>
            <span className="font-vazir-fd text-slate-500">
              مبنای مقایسه: <strong className="text-slate-700">{toPersianDigits(comparableTotal)}</strong> شاغل دارای مدرک و مبنای ثبت‌شده
            </span>
          </div>
        )}

        <div className="rounded-xl border border-slate-300/90 overflow-x-auto bg-white">
          <table className="w-full border-collapse text-center font-vazir-fd tabular-nums text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className={`sticky right-0 z-20 bg-slate-100 border-b-2 border-l-2 border-slate-300 ${headerPad} text-right font-sans text-[10px] font-bold text-slate-700 whitespace-nowrap min-w-[156px]`}>
                  <div className="flex flex-col leading-tight">
                    <span className="text-indigo-800">← سطح تحصیلی مبنای سمت (ستون)</span>
                    <span className="text-slate-600 mt-0.5">↓ سطح تحصیلی شاغلین (سطر)</span>
                  </div>
                </th>
                {matrix.degrees.map(posDeg => (
                  <th
                    key={posDeg}
                    className={`border-b-2 border-l border-slate-300/80 ${headerPad} font-sans font-bold text-[11px] bg-slate-100 text-slate-800 whitespace-nowrap`}
                  >
                    {posDeg}
                  </th>
                ))}
                {hasUnrecordedPosCol && (
                  <th
                    className={`border-b-2 border-l border-slate-300 bg-slate-200/80 ${headerPad} font-sans text-[10px] font-bold text-slate-700 whitespace-nowrap`}
                    title="سمت‌های فاقد سطح تحصیلی مبنای ثبت‌شده"
                  >
                    ثبت‌نشده
                  </th>
                )}
                <th className={`border-b-2 border-r-2 border-l border-slate-300 bg-slate-100 ${headerPad} font-sans text-[10px] font-bold text-slate-800 whitespace-nowrap`}>
                  جمع
                </th>
                <th className={`border-b-2 border-l border-slate-300 bg-emerald-50 ${headerPad} font-sans text-[10px] font-bold text-emerald-800 whitespace-nowrap`}>
                  منطبق
                </th>
                <th className={`border-b-2 border-l border-slate-300 bg-rose-50 ${headerPad} font-sans text-[10px] font-bold text-rose-800 whitespace-nowrap`}>
                  پایین‌تر
                </th>
                <th className={`border-b-2 border-slate-300 bg-sky-50 ${headerPad} font-sans text-[10px] font-bold text-sky-900 whitespace-nowrap`}>
                  بالاتر
                </th>
              </tr>
            </thead>
            <tbody>
              {matrix.occRows.map((row, occIdx) => (
                <tr key={row.occupantDegree} className="group hover:brightness-[0.98] transition-all">
                  <th className={`sticky right-0 z-10 border-b border-l-2 border-slate-300 bg-slate-50 ${cellPad} text-right font-sans text-[11px] font-bold text-slate-800 whitespace-nowrap`}>
                    {row.occupantDegree}
                  </th>
                  {matrix.degrees.map((posDeg, posIdx) => {
                    const val = row.cells[posDeg];
                    const isExact = occIdx === posIdx;
                    return (
                      <td
                        key={posDeg}
                        className={`border-b border-l border-slate-200/80 ${cellPad} whitespace-nowrap ${getEduCellClass(val, occIdx, posIdx)}`}
                        title={
                          isExact
                            ? `انطباق کامل: شاغل ${row.occupantDegree} در سمت ${posDeg} (${toPersianDigits(val)} نفر)`
                            : occIdx < posIdx
                            ? `پایین‌تر از مبنا: شاغل ${row.occupantDegree} در سمت ${posDeg} (${toPersianDigits(val)} نفر)`
                            : `بالاتر از مبنا: شاغل ${row.occupantDegree} در سمت ${posDeg} (${toPersianDigits(val)} نفر)`
                        }
                      >
                        {val > 0 ? toPersianDigits(val) : isExact ? '·' : ''}
                      </td>
                    );
                  })}
                  {hasUnrecordedPosCol && (
                    <td
                      className={`border-b border-l border-slate-200 bg-slate-50/70 ${cellPad} whitespace-nowrap ${
                        row.unrecordedPos > 0 ? 'font-semibold text-slate-800' : 'text-slate-300'
                      }`}
                    >
                      {row.unrecordedPos > 0 ? toPersianDigits(row.unrecordedPos) : '—'}
                    </td>
                  )}
                  <td className={`border-b border-r-2 border-l border-slate-300 bg-slate-50/90 ${cellPad} font-bold text-slate-900 whitespace-nowrap`}>
                    {row.total > 0 ? toPersianDigits(row.total) : '—'}
                  </td>
                  <td className={`border-b border-l border-slate-200 bg-emerald-50/40 ${cellPad} font-semibold text-emerald-700 whitespace-nowrap`}>
                    {row.exact > 0 ? toPersianDigits(row.exact) : '—'}
                  </td>
                  <td className={`border-b border-l border-slate-200 bg-rose-50/40 ${cellPad} font-semibold text-rose-700 whitespace-nowrap`}>
                    {row.lower > 0 ? toPersianDigits(row.lower) : '—'}
                  </td>
                  <td className={`border-b border-slate-200 bg-sky-50/40 ${cellPad} font-semibold text-sky-800 whitespace-nowrap`}>
                    {row.higher > 0 ? toPersianDigits(row.higher) : '—'}
                  </td>
                </tr>
              ))}

              {showUnrecordedOccRow && (
                <tr className="bg-amber-50/40 border-t-2 border-slate-300">
                  <th className={`sticky right-0 z-10 bg-amber-50 border-b border-l-2 border-slate-300 ${cellPad} text-right font-sans text-[10px] font-bold text-amber-900 whitespace-nowrap`}>
                    مدرک شاغل ثبت‌نشده
                  </th>
                  {matrix.degrees.map(posDeg => {
                    const val = matrix.unrecordedOccByPosDeg[posDeg];
                    return (
                      <td
                        key={posDeg}
                        className={`border-b border-l border-slate-200 ${cellPad} ${
                          val > 0 ? 'font-semibold text-amber-900' : 'text-slate-300'
                        }`}
                      >
                        {val > 0 ? toPersianDigits(val) : '—'}
                      </td>
                    );
                  })}
                  {hasUnrecordedPosCol && (
                    <td
                      className={`border-b border-l border-slate-200 bg-amber-50/60 ${cellPad} ${
                        matrix.unrecordedPosAndOccCount > 0 ? 'font-semibold text-amber-900' : 'text-slate-300'
                      }`}
                    >
                      {matrix.unrecordedPosAndOccCount > 0 ? toPersianDigits(matrix.unrecordedPosAndOccCount) : '—'}
                    </td>
                  )}
                  <td className={`border-b border-r-2 border-l border-slate-300 ${cellPad} font-bold text-amber-900`}>
                    {toPersianDigits(unrecordedOccRowTotal)}
                  </td>
                  <td colSpan={3} className={`border-b border-slate-200 ${cellPad} text-[10px] font-sans text-amber-800`}>
                    خارج از مقایسه تطابق
                  </td>
                </tr>
              )}

              {hasVacantRow && (
                <tr className="bg-rose-50/35">
                  <th className={`sticky right-0 z-10 bg-rose-50 border-b border-l-2 border-slate-300 ${cellPad} text-right font-sans text-[10px] font-bold text-rose-900 whitespace-nowrap`}>
                    سمت‌های بلاتصدی
                  </th>
                  {matrix.degrees.map(posDeg => {
                    const val = matrix.vacantByPosDeg[posDeg];
                    return (
                      <td
                        key={posDeg}
                        className={`border-b border-l border-slate-200 ${cellPad} ${
                          val > 0 ? 'font-semibold text-rose-700' : 'text-slate-300'
                        }`}
                      >
                        {val > 0 ? toPersianDigits(val) : '—'}
                      </td>
                    );
                  })}
                  {hasUnrecordedPosCol && (
                    <td
                      className={`border-b border-l border-slate-200 bg-rose-50/50 ${cellPad} ${
                        matrix.unrecordedPosVacantCount > 0 ? 'font-semibold text-rose-700' : 'text-slate-300'
                      }`}
                    >
                      {matrix.unrecordedPosVacantCount > 0 ? toPersianDigits(matrix.unrecordedPosVacantCount) : '—'}
                    </td>
                  )}
                  <td className={`border-b border-r-2 border-l border-slate-300 ${cellPad} font-bold text-rose-800`}>
                    {toPersianDigits(matrix.vacantGrandTotal + matrix.unrecordedPosVacantCount)}
                  </td>
                  <td colSpan={3} className={`border-b border-slate-200 ${cellPad} text-[10px] font-sans text-rose-700`}>
                    بدون شاغل
                  </td>
                </tr>
              )}
            </tbody>

            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                <th className={`sticky right-0 z-10 bg-slate-100 border-b border-l-2 border-slate-300 ${cellPad} text-right font-sans text-[10px] whitespace-nowrap`}>
                  جمع کل سمت‌ها
                </th>
                {matrix.degrees.map(posDeg => {
                  const total = matrix.posColStats[posDeg] + matrix.vacantByPosDeg[posDeg];
                  return (
                    <td key={posDeg} className={`border-b border-l border-slate-300/80 ${cellPad}`}>
                      {total > 0 ? toPersianDigits(total) : '—'}
                    </td>
                  );
                })}
                {hasUnrecordedPosCol && (
                  <td className={`border-b border-l border-slate-300/80 bg-slate-200/60 ${cellPad}`}>
                    {toPersianDigits(unrecordedPosOccupiedTotal + matrix.unrecordedPosVacantCount)}
                  </td>
                )}
                <td className={`border-b border-r-2 border-l border-slate-300 bg-slate-200/70 ${cellPad}`}>
                  {toPersianDigits(matrix.grandTotal + matrix.unrecordedPosDegreeCount)}
                </td>
                <td className={`border-b border-l border-slate-300 bg-emerald-50 text-emerald-800 ${cellPad}`}>
                  {toPersianDigits(matrix.exactMatchCount)}
                </td>
                <td className={`border-b border-l border-slate-300 bg-rose-50 text-rose-800 ${cellPad}`}>
                  {toPersianDigits(matrix.lowerDegreeCount)}
                </td>
                <td className={`border-b border-slate-300 bg-sky-50 text-sky-900 ${cellPad}`}>
                  {toPersianDigits(matrix.higherDegreeCount)}
                </td>
              </tr>

              <tr className="bg-emerald-50/40 text-emerald-800 text-[10px] font-semibold">
                <th className="sticky right-0 z-10 bg-emerald-50 border-b border-l-2 border-slate-300 px-2 py-1 text-right font-sans whitespace-nowrap">
                  تعداد منطبق
                </th>
                {matrix.degrees.map(posDeg => {
                  const v = matrix.posColExact[posDeg];
                  return (
                    <td key={posDeg} className="border-b border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {hasUnrecordedPosCol && (
                  <td className="border-b border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-b border-r-2 border-slate-300 bg-emerald-50/60 px-2 py-1 font-sans text-emerald-800">
                  {toPersianDigits(pct(matrix.exactMatchCount))}٪ منطبق با مبنا
                </td>
              </tr>

              <tr className="bg-rose-50/40 text-rose-800 text-[10px] font-semibold">
                <th className="sticky right-0 z-10 bg-rose-50 border-b border-l-2 border-slate-300 px-2 py-1 text-right font-sans whitespace-nowrap">
                  پایین‌تر از مبنا
                </th>
                {matrix.degrees.map(posDeg => {
                  const v = matrix.posColLower[posDeg];
                  return (
                    <td key={posDeg} className="border-b border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {hasUnrecordedPosCol && (
                  <td className="border-b border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-b border-r-2 border-slate-300 bg-rose-50/60 px-2 py-1 font-sans text-rose-800">
                  {toPersianDigits(pct(matrix.lowerDegreeCount))}٪ پایین‌تر از مبنا
                </td>
              </tr>

              <tr className="bg-sky-50/50 text-sky-900 text-[10px] font-bold">
                <th className="sticky right-0 z-10 bg-sky-50 border-l-2 border-slate-300 px-2 py-1 text-right font-sans whitespace-nowrap">
                  بالاتر از مبنا
                </th>
                {matrix.degrees.map(posDeg => {
                  const v = matrix.posColHigher[posDeg];
                  return (
                    <td key={posDeg} className="border-l border-slate-200 px-1 py-1">
                      {v > 0 ? toPersianDigits(v) : '—'}
                    </td>
                  );
                })}
                {hasUnrecordedPosCol && (
                  <td className="border-l border-slate-200 px-1 py-1 text-slate-400">—</td>
                )}
                <td colSpan={4} className="border-r-2 border-slate-300 bg-sky-50/70 px-2 py-1 font-sans text-sky-900">
                  {toPersianDigits(pct(matrix.higherDegreeCount))}٪ بالاتر از مبنا
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  };

  const getOccupantGenderResolved = (p: (typeof dashboardPositions)[number]): 'مرد' | 'زن' | typeof MISSING_DATA_LABEL => {
    if (p.occupantGender === 'مرد' || p.occupantGender === 'زن') return p.occupantGender;
    return getOccupantGender(p);
  };

  const extractJalaliYearFast = (raw?: string): number | null => {
    if (!raw) return null;
    let run = 0;
    let val = 0;
    for (let i = 0; i < raw.length; i += 1) {
      const code = raw.charCodeAt(i);
      let d = -1;
      if (code >= 48 && code <= 57) d = code - 48;
      else if (code >= 0x06F0 && code <= 0x06F9) d = code - 0x06F0;
      else if (code >= 0x0660 && code <= 0x0669) d = code - 0x0660;

      if (d >= 0) {
        val = val * 10 + d;
        run += 1;
        if (run === 4) {
          if (val >= 1300 && val <= 1499) return val;
          val = val % 1000;
          run = 3;
        }
      } else {
        run = 0;
        val = 0;
      }
    }
    return null;
  };

  const getOccupantAgeYears = (p: (typeof dashboardPositions)[number]): number | null =>
    calculateExactAgeFromBirthDate(p.occupantBirthDate, todayJalali);

  const getOccupantServiceYearsCount = (p: (typeof dashboardPositions)[number]): number | null => {
    if (
      typeof p.occupantServiceYears === 'number' &&
      Number.isFinite(p.occupantServiceYears) &&
      p.occupantServiceYears >= 0 &&
      p.occupantServiceYears <= 60
    ) {
      return Math.round(p.occupantServiceYears);
    }
    const hireYear = extractJalaliYearFast(p.occupantHireDate);
    if (hireYear !== null && hireYear >= 1340 && hireYear <= retirementBaseYear) {
      return retirementBaseYear - hireYear;
    }
    return null;
  };

  const buildOccupantDemographics = (items: typeof dashboardPositions) => {
    const total = items.length;
    let maleCount = 0;
    let femaleCount = 0;
    let knownAgeCount = 0;
    let ageSum = 0;
    const ageCounts = new Array<number>(ELITE_AGE_BUCKETS.length).fill(0);
    let knownServiceCount = 0;
    let serviceSum = 0;
    const serviceCounts = new Array<number>(ELITE_SERVICE_BUCKETS.length).fill(0);

    for (let i = 0; i < total; i += 1) {
      const p = items[i];
      const g = getOccupantGenderResolved(p);
      if (g === 'مرد') maleCount += 1;
      else if (g === 'زن') femaleCount += 1;

      const age = getOccupantAgeYears(p);
      if (age !== null) {
        knownAgeCount += 1;
        ageSum += age;
        for (let b = 0; b < ELITE_AGE_BUCKETS.length; b += 1) {
          if (ELITE_AGE_BUCKETS[b].match(age)) {
            ageCounts[b] += 1;
            break;
          }
        }
      }

      const yrs = getOccupantServiceYearsCount(p);
      if (yrs !== null) {
        knownServiceCount += 1;
        serviceSum += yrs;
        for (let b = 0; b < ELITE_SERVICE_BUCKETS.length; b += 1) {
          if (ELITE_SERVICE_BUCKETS[b].match(yrs)) {
            serviceCounts[b] += 1;
            break;
          }
        }
      }
    }

    const missingGenderCount = total - maleCount - femaleCount;
    const malePct = total > 0 ? Math.round((maleCount / total) * 100) : 0;
    const femalePct = total > 0 ? Math.round((femaleCount / total) * 100) : 0;

    const missingAgeCount = total - knownAgeCount;
    const avgAge = knownAgeCount > 0 ? Math.round(ageSum / knownAgeCount) : null;
    const ageBucketRows = [
      ...ELITE_AGE_BUCKETS.map((b, idx) => {
        const count = ageCounts[idx];
        return {
          key: b.key as string,
          label: b.label as string,
          count,
          percent: total > 0 ? Math.round((count / total) * 100) : 0
        };
      }),
      ...(missingAgeCount > 0
        ? [
            {
              key: '__missing_age__',
              label: MISSING_DATA_LABEL,
              count: missingAgeCount,
              percent: total > 0 ? Math.round((missingAgeCount / total) * 100) : 0
            }
          ]
        : [])
    ];

    const missingServiceCount = total - knownServiceCount;
    const avgServiceYears = knownServiceCount > 0 ? Math.round(serviceSum / knownServiceCount) : null;
    const serviceBucketRows = [
      ...ELITE_SERVICE_BUCKETS.map((b, idx) => {
        const count = serviceCounts[idx];
        return {
          key: b.key as string,
          label: b.label as string,
          count,
          percent: total > 0 ? Math.round((count / total) * 100) : 0
        };
      }),
      ...(missingServiceCount > 0
        ? [
            {
              key: '__missing_service__',
              label: MISSING_DATA_LABEL,
              count: missingServiceCount,
              percent: total > 0 ? Math.round((missingServiceCount / total) * 100) : 0
            }
          ]
        : [])
    ];

    return {
      genderStats: {
        maleCount,
        femaleCount,
        missingGenderCount,
        malePct,
        femalePct
      },
      ageBucketRows,
      knownAgeCount,
      avgAge,
      serviceBucketRows,
      knownServiceCount,
      avgServiceYears
    };
  };

  // Overall Occupied Positions Demographics (توزیع جنسیت، سن و سنوات خدمت شاغلین)
  const buildOccupantsDemographicsSummary = (list: typeof dashboardPositions) => {
    const occupiedList = list.filter(p => p.occupancyStatus === 'دارای شاغل');
    return {
      totalCount: occupiedList.length,
      ...buildOccupantDemographics(occupiedList)
    };
  };

  type OccupantsDemographicsSummaryData = ReturnType<typeof buildOccupantsDemographicsSummary>;

  const occupantsDemographicsSummary = useMemo(
    () =>
      isPositionsTabOrModal
        ? buildOccupantsDemographicsSummary(dashboardPositions)
        : {
            totalCount: occupiedPositionsList.length,
            genderStats: { maleCount: 0, femaleCount: 0, missingGenderCount: 0, malePct: 0, femalePct: 0 },
            ageBucketRows: [],
            knownAgeCount: 0,
            avgAge: null,
            serviceBucketRows: [],
            knownServiceCount: 0,
            avgServiceYears: null
          },
    [isPositionsTabOrModal, dashboardPositions, occupiedPositionsList.length, isUsingRealData, retirementBaseYear, todayJalali]
  );

  const getEffectiveVeteranLicense = (p: (typeof dashboardPositions)[number]) =>
    p.veteranConversionLicense || resolveVeteranConversionLicense(p.generalRecruitmentType);

  const isPostTypeCode31 = (raw?: string | null): boolean => {
    if (!raw) return false;
    const eng = toEnglishDigits(String(raw)).trim();
    if (!eng) return false;
    const normalized = eng.replace(/\s+/g, '');
    if (normalized === '31' || normalized === '031') return true;
    return /^(?:کد|code)?0*31(?:$|[^0-9])/i.test(normalized);
  };

  // Veteran Conversion Occupants Summary (تبدیل وضعیت یافته با شرایط ایثارگری)
  const buildVeteranConversionSummary = (list: typeof dashboardPositions) => {
    const convertedList = list.filter(
      p => p.occupancyStatus === 'دارای شاغل' && Boolean(getEffectiveVeteranLicense(p))
    );

    const licenses = VETERAN_CONVERSION_LICENSES.map(license => {
      const licenseItems = convertedList.filter(p => getEffectiveVeteranLicense(p) === license);
      const getEffectiveVetDegree = (p: (typeof dashboardPositions)[number]): DegreeLevel | typeof MISSING_DATA_LABEL => {
        if (isValidDegreeLevel(p.occupantDegreeLevel)) return p.occupantDegreeLevel;
        if (!isUsingRealData && isValidDegreeLevel(p.degreeLevel)) return p.degreeLevel;
        return MISSING_DATA_LABEL;
      };
      const degreeRows = [...ORDERED_DEGREES, MISSING_DATA_LABEL].map(deg => {
        const matched = licenseItems.filter(p => getEffectiveVetDegree(p) === deg);
        const code31 = matched.filter(p => isPostTypeCode31(p.postType)).length;
        const otherPositions = matched.filter(p => !isPostTypeCode31(p.postType)).length;
        return {
          degree: deg,
          code31,
          otherPositions
        };
      }).filter(r => r.code31 > 0 || r.otherPositions > 0);

      const licenseCode31 = degreeRows.reduce((s, r) => s + r.code31, 0);
      const licenseOther = degreeRows.reduce((s, r) => s + r.otherPositions, 0);

      return {
        license,
        degreeRows,
        licenseCode31,
        licenseOther
      };
    });

    const totalCode31 = licenses.reduce((s, l) => s + l.licenseCode31, 0);
    const totalOther = licenses.reduce((s, l) => s + l.licenseOther, 0);
    const demographics = buildOccupantDemographics(convertedList);

    return {
      licenses,
      totalCode31,
      totalOther,
      totalCount: totalCode31 + totalOther,
      ...demographics
    };
  };

  type VeteranConversionSummaryData = ReturnType<typeof buildVeteranConversionSummary>;

  const veteranConversionSummary = useMemo(
    () =>
      isVeteransTabOrModal
        ? buildVeteranConversionSummary(dashboardPositions)
        : buildVeteranConversionSummary([]),
    [isVeteransTabOrModal, dashboardPositions, isUsingRealData, retirementBaseYear, todayJalali]
  );

  const renderVeteranConversionTable = (summary: VeteranConversionSummaryData, compact = false) => {
    const cellPad = compact ? 'py-2 px-2.5' : 'py-2.5 px-3';
    return (
      <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
        <table className="w-full text-right border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
              <th className={`${cellPad} border-l border-slate-200 min-w-[260px]`}>نوع مجوز استخدام</th>
              <th className={`${cellPad} text-center border-l border-slate-200 whitespace-nowrap`}>سطح تحصیلات</th>
              <th className={`${cellPad} text-center border-l border-slate-200 text-emerald-900 whitespace-nowrap`}>
                انتصاب در برابر سمت‌های کد ۳۱
              </th>
              <th className={`${cellPad} text-center text-indigo-900 whitespace-nowrap`}>
                انتصاب در برابر سایر سمت‌های سازمانی
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summary.licenses.map((item, licIdx) => {
              const rowBg = licIdx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white';
              if (item.degreeRows.length === 0) {
                return (
                  <tr key={item.license} className={`${rowBg} hover:bg-emerald-50/30 transition-colors`}>
                    <td className={`${cellPad} font-bold text-slate-800 border-l border-slate-200`}>
                      {item.license}
                    </td>
                    <td className={`${cellPad} text-center text-slate-400 border-l border-slate-100`}>
                      —
                    </td>
                    <td className={`${cellPad} text-center font-vazir-fd text-slate-300 border-l border-slate-100`}>
                      {toPersianDigits(0)}
                    </td>
                    <td className={`${cellPad} text-center font-vazir-fd text-slate-300`}>
                      {toPersianDigits(0)}
                    </td>
                  </tr>
                );
              }

              return item.degreeRows.map((degRow, degIdx) => (
                <tr
                  key={`${item.license}-${degRow.degree}`}
                  className={`${rowBg} hover:bg-emerald-50/40 transition-colors`}
                >
                  {degIdx === 0 && (
                    <td
                      rowSpan={item.degreeRows.length}
                      className={`${cellPad} font-bold text-slate-800 border-l border-slate-200 align-middle bg-white`}
                    >
                      {item.license}
                    </td>
                  )}
                  <td className={`${cellPad} text-center font-semibold text-slate-700 border-l border-slate-100 whitespace-nowrap`}>
                    <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px]">
                      {degRow.degree}
                    </span>
                  </td>
                  <td className={`${cellPad} text-center font-vazir-fd border-l border-slate-100 whitespace-nowrap`}>
                    <span
                      className={
                        degRow.code31 > 0
                          ? 'inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold'
                          : 'text-slate-300'
                      }
                    >
                      {toPersianDigits(degRow.code31)}
                    </span>
                  </td>
                  <td className={`${cellPad} text-center font-vazir-fd whitespace-nowrap`}>
                    <span
                      className={
                        degRow.otherPositions > 0
                          ? 'inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold'
                          : 'text-slate-300'
                      }
                    >
                      {toPersianDigits(degRow.otherPositions)}
                    </span>
                  </td>
                </tr>
              ));
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-extrabold text-slate-900">
              <td colSpan={2} className={`${cellPad} border-l border-slate-200`}>
                جمع کل شاغلین تبدیل وضعیت یافته با شرایط ایثارگری ({toPersianDigits(summary.totalCount)} نفر)
              </td>
              <td className={`${cellPad} text-center font-vazir-fd text-emerald-800 bg-emerald-50/70 border-l border-slate-200`}>
                {toPersianDigits(summary.totalCode31)}
              </td>
              <td className={`${cellPad} text-center font-vazir-fd text-indigo-800 bg-indigo-50/70`}>
                {toPersianDigits(summary.totalOther)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  // Elites & Top Talents Summary (شاغلین نخبه و استعدادهای درخشان)
  const isElitePosition = (p: (typeof dashboardPositions)[number]): boolean =>
    p.occupancyStatus === 'دارای شاغل' &&
    Boolean(
      p.isElite ||
        resolveEliteInfoFromRecruitmentType(p.generalRecruitmentType).isElite ||
        p.recruitmentPlan === 'جذب نخبگان' ||
        p.recruitmentPlans?.includes('جذب نخبگان')
    );

  const getEliteCategory = (p: (typeof dashboardPositions)[number]): string => {
    const rawRecruitmentType = (p.generalRecruitmentType || '').trim();
    if (isUsingRealData) {
      if (rawRecruitmentType) {
        return rawRecruitmentType;
      }
      if (p.eliteCategory) {
        return p.eliteCategory;
      }
      return MISSING_DATA_LABEL;
    }
    if (p.eliteCategory && (ELITE_CATEGORIES as readonly string[]).includes(p.eliteCategory)) {
      return p.eliteCategory;
    }
    const resolvedCategory = resolveEliteInfoFromRecruitmentType(rawRecruitmentType).category;
    if (resolvedCategory) {
      return resolvedCategory;
    }
    if (rawRecruitmentType) {
      return rawRecruitmentType;
    }
    if (p.eliteCategory) {
      return p.eliteCategory;
    }
    return MISSING_DATA_LABEL;
  };

  const OCCUPIED_ELITE_TRACK_STATUSES = ELITE_TRACK_STATUSES.filter(
    st => st !== 'سهمیه / نیاز جذب مصوب نخبگان (بلاتصدی)'
  );

  const getEliteTrackStatus = (p: (typeof dashboardPositions)[number]): string => {
    if (p.eliteStatus && p.eliteStatus !== 'سهمیه / نیاز جذب مصوب نخبگان (بلاتصدی)') {
      return p.eliteStatus;
    }
    const lvlNum = parseInt(p.jobLevelCode || '0', 10);
    if (lvlNum >= 3 || p.recruitmentPlan === 'طرح جانشینی') return 'در مسیر طرح جانشینی و ارتقاء';
    return 'شاغل در سمت تخصصی / کلیدی';
  };

  const getEliteDegree = (p: (typeof dashboardPositions)[number]): DegreeLevel | typeof MISSING_DATA_LABEL => {
    if (isValidDegreeLevel(p.occupantDegreeLevel)) return p.occupantDegreeLevel;
    if (!isUsingRealData && isValidDegreeLevel(p.degreeLevel)) return p.degreeLevel;
    return MISSING_DATA_LABEL;
  };

  const getEliteOccupantGender = (p: (typeof dashboardPositions)[number]) =>
    getOccupantGenderResolved(p);

  const getEliteAge = (p: (typeof dashboardPositions)[number]) =>
    getOccupantAgeYears(p);

  const getEliteServiceYears = (p: (typeof dashboardPositions)[number]) =>
    getOccupantServiceYearsCount(p);

  const getElitePersonalGradeKey = (p: (typeof dashboardPositions)[number]): string => {
    const rawDirect = (p.occupantPersonalGrade || '').trim();
    if (rawDirect) {
      const normalizedDirect = normalizePositionGrade(rawDirect);
      if (normalizedDirect && (ALL_GRADE_ORDER as readonly string[]).includes(normalizedDirect)) {
        return normalizedDirect;
      }
    }
    const empType = getPositionEmploymentType(p);
    if (empType === MISSING_DATA_LABEL) return MISSING_DATA_LABEL;
    if (!hasPersonalGrade(empType)) return 'بدون پایه شخصی';
    return (
      normalizePersonalGradeForEmployment(p.occupantPersonalGrade, empType) ||
      (isUsingRealData ? '' : normalizePersonalGradeForEmployment(p.grade, empType)) ||
      (isUsingRealData ? MISSING_DATA_LABEL : 'بدون پایه شخصی')
    );
  };

  const buildEliteSummary = (list: typeof dashboardPositions) => {
    const eliteItems = list.filter(isElitePosition);
    const postgradCount = eliteItems.filter(p => {
      const d = getEliteDegree(p);
      return d === 'کارشناسی ارشد' || d === 'دکتری';
    }).length;
    const postgradPct = eliteItems.length > 0 ? Math.round((postgradCount / eliteItems.length) * 100) : 0;
    const doctorateCount = eliteItems.filter(p => getEliteDegree(p) === 'دکتری').length;
    const mastersCount = eliteItems.filter(p => getEliteDegree(p) === 'کارشناسی ارشد').length;
    const keyOrSupervisoryCount = eliteItems.filter(
      p => Boolean(p.isKeyPosition) || parseInt(p.jobLevelCode || '0', 10) >= 3
    ).length;
    const successionCount = eliteItems.filter(
      p => getEliteTrackStatus(p) === 'در مسیر طرح جانشینی و ارتقاء'
    ).length;

    const categoryBuckets = new Map<
      string,
      { total: number; degCounts: Record<string, number> }
    >();
    eliteItems.forEach(p => {
      const cat = getEliteCategory(p);
      let bucket = categoryBuckets.get(cat);
      if (!bucket) {
        const degCounts: Record<string, number> = {};
        ORDERED_DEGREES.forEach(d => {
          degCounts[d] = 0;
        });
        bucket = { total: 0, degCounts };
        categoryBuckets.set(cat, bucket);
      }
      bucket.total += 1;
      const deg = getEliteDegree(p);
      if (deg !== MISSING_DATA_LABEL) {
        bucket.degCounts[deg] = (bucket.degCounts[deg] || 0) + 1;
      }
    });

    const categoryRows = Array.from(categoryBuckets.entries())
      .map(([category, data]) => ({
        category,
        total: data.total,
        degCounts: data.degCounts
      }))
      .sort((a, b) => {
        if (a.category === MISSING_DATA_LABEL) return 1;
        if (b.category === MISSING_DATA_LABEL) return -1;
        return b.total - a.total || a.category.localeCompare(b.category, 'fa');
      });

    const trackStatuses = OCCUPIED_ELITE_TRACK_STATUSES.map(status => ({
      status,
      count: eliteItems.filter(p => getEliteTrackStatus(p) === status).length
    }));

    const familyRows = OIL_JOB_FAMILIES.map(fam => {
      const famList = eliteItems.filter(p => p.jobFamilyCode === fam.familyCode);
      return {
        familyCode: fam.familyCode,
        familyName: fam.familyName,
        total: famList.length
      };
    })
      .filter(f => f.total > 0)
      .sort((a, b) => b.total - a.total);

    const universityMap = new Map<string, { university: string; total: number }>();
    eliteItems.forEach(p => {
      const uni = (p.eliteUniversity || '').trim() || MISSING_DATA_LABEL;
      const entry = universityMap.get(uni) || { university: uni, total: 0 };
      entry.total += 1;
      universityMap.set(uni, entry);
    });
    const universityRows = Array.from(universityMap.values()).sort(
      (a, b) => (b.total - a.total) || a.university.localeCompare(b.university, 'fa')
    );

    const gradeComparisonMap = new Map<
      string,
      { gradeEn: string; label: string; positionCount: number; personalCount: number }
    >();
    const ensureGradeRow = (gradeEn: string) => {
      let entry = gradeComparisonMap.get(gradeEn);
      if (!entry) {
        const label =
          gradeEn === 'بدون پایه شخصی'
            ? 'بدون پایه شخصی'
            : gradeEn === NO_POSITION_GRADE_LABEL
            ? NO_POSITION_GRADE_LABEL
            : gradeEn === MISSING_DATA_LABEL
            ? MISSING_DATA_LABEL
            : `پایه ${formatPositionGrade(gradeEn)}`;
        entry = { gradeEn, label, positionCount: 0, personalCount: 0 };
        gradeComparisonMap.set(gradeEn, entry);
      }
      return entry;
    };

    const matrixCellMap = new Map<string, Record<string, number>>();
    const matrixPersonalColTotals: Record<string, number> = {};
    const matrixPosRowTotals: Record<string, number> = {};

    let sameGradeCount = 0;
    let downGradeCount = 0;
    let higherGradeCount = 0;
    let officialPersonalCount = 0;
    let noPersonalGradeCount = 0;

    eliteItems.forEach(p => {
      const posGradeEn = normalizePositionGrade(p.grade) || NO_POSITION_GRADE_LABEL;
      ensureGradeRow(posGradeEn).positionCount += 1;

      const personalGradeEn = getElitePersonalGradeKey(p);
      ensureGradeRow(personalGradeEn).personalCount += 1;

      let rowCells = matrixCellMap.get(posGradeEn);
      if (!rowCells) {
        rowCells = {};
        matrixCellMap.set(posGradeEn, rowCells);
      }
      rowCells[personalGradeEn] = (rowCells[personalGradeEn] || 0) + 1;
      matrixPersonalColTotals[personalGradeEn] = (matrixPersonalColTotals[personalGradeEn] || 0) + 1;
      matrixPosRowTotals[posGradeEn] = (matrixPosRowTotals[posGradeEn] || 0) + 1;

      if (personalGradeEn === 'بدون پایه شخصی' || personalGradeEn === MISSING_DATA_LABEL) {
        noPersonalGradeCount += 1;
      } else if (posGradeEn !== NO_POSITION_GRADE_LABEL && posGradeEn !== MISSING_DATA_LABEL) {
        officialPersonalCount += 1;
        const cmp = comparePositionGrades(posGradeEn, personalGradeEn);
        if (cmp === 0) sameGradeCount += 1;
        else if (cmp < 0) downGradeCount += 1;
        else higherGradeCount += 1;
      }
    });

    const gradeComparisonRows = Array.from(gradeComparisonMap.values()).sort((a, b) =>
      comparePositionGrades(a.gradeEn, b.gradeEn)
    );
    const gradeRows = gradeComparisonRows
      .filter(r => r.positionCount > 0)
      .map(r => ({ gradeEn: r.gradeEn, label: r.label, total: r.positionCount }));
    const personalGradeRows = gradeComparisonRows
      .filter(r => r.personalCount > 0)
      .map(r => ({ gradeEn: r.gradeEn, label: r.label, total: r.personalCount }));

    const gradeMatrixColGrades = Object.keys(matrixPersonalColTotals)
      .sort((a, b) => comparePositionGrades(a, b))
      .map(personalGradeEn => ({
        gradeEn: personalGradeEn,
        label:
          personalGradeEn === 'بدون پایه شخصی'
            ? 'بدون پایه شخصی'
            : personalGradeEn === MISSING_DATA_LABEL
            ? MISSING_DATA_LABEL
            : formatPositionGrade(personalGradeEn),
        fullLabel:
          personalGradeEn === 'بدون پایه شخصی'
            ? 'بدون پایه شخصی'
            : personalGradeEn === MISSING_DATA_LABEL
            ? MISSING_DATA_LABEL
            : `پایه شخصی ${formatPositionGrade(personalGradeEn)}`,
        total: matrixPersonalColTotals[personalGradeEn] || 0
      }));

    const gradeMatrixRows = Object.keys(matrixPosRowTotals)
      .sort((a, b) => comparePositionGrades(a, b))
      .map(posGradeEn => ({
        posGradeEn,
        label:
          posGradeEn === NO_POSITION_GRADE_LABEL
            ? NO_POSITION_GRADE_LABEL
            : posGradeEn === MISSING_DATA_LABEL
            ? MISSING_DATA_LABEL
            : `پایه ${formatPositionGrade(posGradeEn)}`,
        cells: matrixCellMap.get(posGradeEn) || {},
        rowTotal: matrixPosRowTotals[posGradeEn] || 0
      }));

    const gradeMatrix = {
      colGrades: gradeMatrixColGrades,
      rows: gradeMatrixRows,
      colTotals: matrixPersonalColTotals,
      grandTotal: eliteItems.length
    };

    const maleCount = eliteItems.filter(p => getEliteOccupantGender(p) === 'مرد').length;
    const femaleCount = eliteItems.filter(p => getEliteOccupantGender(p) === 'زن').length;
    const missingGenderCount = eliteItems.length - maleCount - femaleCount;
    const malePct = eliteItems.length > 0 ? Math.round((maleCount / eliteItems.length) * 100) : 0;
    const femalePct = eliteItems.length > 0 ? Math.round((femaleCount / eliteItems.length) * 100) : 0;

    const eliteAges = eliteItems.map(getEliteAge);
    const validAges = eliteAges.filter((a): a is number => a !== null);
    const missingAgeCount = eliteItems.length - validAges.length;
    const avgAge =
      validAges.length > 0 ? Math.round(validAges.reduce((sum, a) => sum + a, 0) / validAges.length) : null;
    const ageBucketRows = [
      ...ELITE_AGE_BUCKETS.map(b => {
        const count = validAges.filter(b.match).length;
        return {
          key: b.key as string,
          label: b.label as string,
          count,
          percent: eliteItems.length > 0 ? Math.round((count / eliteItems.length) * 100) : 0
        };
      }),
      ...(missingAgeCount > 0
        ? [
            {
              key: '__missing_age__',
              label: MISSING_DATA_LABEL,
              count: missingAgeCount,
              percent: eliteItems.length > 0 ? Math.round((missingAgeCount / eliteItems.length) * 100) : 0
            }
          ]
        : [])
    ];

    const eliteServices = eliteItems.map(getEliteServiceYears);
    const validServices = eliteServices.filter((y): y is number => y !== null);
    const missingServiceCount = eliteItems.length - validServices.length;
    const avgServiceYears =
      validServices.length > 0
        ? Math.round(validServices.reduce((sum, y) => sum + y, 0) / validServices.length)
        : null;
    const serviceBucketRows = [
      ...ELITE_SERVICE_BUCKETS.map(b => {
        const count = validServices.filter(b.match).length;
        return {
          key: b.key as string,
          label: b.label as string,
          count,
          percent: eliteItems.length > 0 ? Math.round((count / eliteItems.length) * 100) : 0
        };
      }),
      ...(missingServiceCount > 0
        ? [
            {
              key: '__missing_service__',
              label: MISSING_DATA_LABEL,
              count: missingServiceCount,
              percent: eliteItems.length > 0 ? Math.round((missingServiceCount / eliteItems.length) * 100) : 0
            }
          ]
        : [])
    ];

    const rosterPositions = [...eliteItems].sort((a, b) => {
      if (a.company !== b.company) {
        return COMPANY_ORDER.indexOf(a.company) - COMPANY_ORDER.indexOf(b.company);
      }
      return a.title.localeCompare(b.title, 'fa');
    });

    return {
      totalElitesScope: eliteItems.length,
      postgradCount,
      postgradPct,
      doctorateCount,
      mastersCount,
      keyOrSupervisoryCount,
      successionCount,
      categoryRows,
      trackStatuses,
      familyRows,
      universityRows,
      gradeRows,
      personalGradeRows,
      gradeComparisonRows,
      gradeMatrix,
      sameGradeCount,
      downGradeCount,
      higherGradeCount,
      officialPersonalCount,
      noPersonalGradeCount,
      genderStats: {
        maleCount,
        femaleCount,
        missingGenderCount,
        malePct,
        femalePct
      },
      ageBucketRows,
      knownAgeCount: validAges.length,
      avgAge,
      serviceBucketRows,
      knownServiceCount: validServices.length,
      avgServiceYears,
      rosterPositions
    };
  };

  type EliteSummaryData = ReturnType<typeof buildEliteSummary>;

  const eliteSummary = useMemo(
    () => (isElitesTabOrModal ? buildEliteSummary(dashboardPositions) : buildEliteSummary([])),
    [isElitesTabOrModal, dashboardPositions, isUsingRealData, retirementBaseYear, todayJalali]
  );

  // Single-pass lightweight counters for closed dashboard tab badges
  const { retirementTabBadgeCount, veteranTabBadgeCount, eliteTabBadgeCount, informalWorkforceBadgeCount } = useMemo(() => {
    let retCount = 0;
    let vetCount = 0;
    let eliteCount = 0;
    let informalCount = 0;
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      if (p.occupancyStatus !== 'دارای شاغل') continue;
      if (isWithinRetirementHorizon(p, 10)) retCount += 1;
      if (!useImportedDeferrals && p.hasRetirementDeferral) retCount += 1;
      if (getEffectiveVeteranLicense(p)) vetCount += 1;
      if (isElitePosition(p)) eliteCount += 1;
      if (classifyInformalEmploymentType(p.employmentType)) informalCount += 1;
    }
    if (useImportedDeferrals) {
      retCount += scopedImportedDeferrals.length;
    }
    return {
      retirementTabBadgeCount: retCount,
      veteranTabBadgeCount: vetCount,
      eliteTabBadgeCount: eliteCount,
      informalWorkforceBadgeCount: informalCount
    };
  }, [dashboardPositions, retirementBaseYear, useImportedDeferrals, scopedImportedDeferrals]);

  const renderEliteCategoryMatrixTable = (summary: EliteSummaryData, compact = false) => {
    const cellPad = compact ? 'py-2 px-2.5' : 'py-2.5 px-3';
    const shownDegrees: DegreeLevel[] = ['کارشناسی', 'کارشناسی ارشد', 'دکتری'];
    return (
      <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
        <table className="w-full text-right border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
              <th className={`${cellPad} border-l border-slate-200 min-w-[210px]`}>گروه / رده نخبگی</th>
              {shownDegrees.map(deg => (
                <th key={deg} className={`${cellPad} text-center border-l border-slate-100 whitespace-nowrap`}>
                  {deg}
                </th>
              ))}
              <th className={`${cellPad} text-center bg-amber-50/80 text-amber-950 whitespace-nowrap`}>جمع کل شاغلین</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summary.categoryRows.length === 0 ? (
              <tr>
                <td colSpan={shownDegrees.length + 2} className={`${cellPad} text-center text-slate-400`}>
                  موردی در فایل بارگذاری‌شده یافت نشد.
                </td>
              </tr>
            ) : (
              summary.categoryRows.map((row, idx) => (
                <tr key={row.category} className={`${idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'} hover:bg-amber-50/30 transition-colors`}>
                  <td className={`${cellPad} font-bold text-slate-800 border-l border-slate-200`}>
                    {row.category}
                  </td>
                  {shownDegrees.map(deg => (
                    <td key={deg} className={`${cellPad} text-center font-vazir-fd tabular-nums ${row.degCounts[deg] > 0 ? 'text-slate-800 font-semibold' : 'text-slate-300'} border-l border-slate-100`}>
                      {toPersianDigits(row.degCounts[deg] || 0)}
                    </td>
                  ))}
                  <td className={`${cellPad} text-center font-vazir-fd tabular-nums font-extrabold text-amber-900 bg-amber-50/50`}>
                    {toPersianDigits(row.total)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-extrabold text-slate-900">
              <td className={`${cellPad} border-l border-slate-200`}>
                جمع کل شاغلین نخبه ({toPersianDigits(summary.totalElitesScope)} نفر)
              </td>
              {shownDegrees.map(deg => {
                const colTotal = summary.categoryRows.reduce((s, r) => s + (r.degCounts[deg] || 0), 0);
                return (
                  <td key={deg} className={`${cellPad} text-center font-vazir-fd tabular-nums text-slate-800 border-l border-slate-200`}>
                    {toPersianDigits(colTotal)}
                  </td>
                );
              })}
              <td className={`${cellPad} text-center font-vazir-fd tabular-nums text-amber-950 bg-amber-100/80`}>
                {toPersianDigits(summary.totalElitesScope)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderEliteGradeMatrixTable = (summary: EliteSummaryData, compact = false) => {
    const cellPad = compact ? 'py-1.5 px-2' : 'py-2 px-2.5';
    const headerPad = compact ? 'py-2 px-2' : 'py-2.5 px-3';
    const { gradeMatrix } = summary;
    if (gradeMatrix.rows.length === 0 || gradeMatrix.colGrades.length === 0) {
      return (
        <div className="py-5 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
          اطلاعات پایه سمت و پایه شخصی برای شاغلین نخبه این محدوده ثبت نشده است.
        </div>
      );
    }
    return (
      <div className="space-y-2">
        <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                <th
                  rowSpan={2}
                  className={`${headerPad} sticky right-0 z-20 bg-slate-100 border-l border-slate-200 min-w-[145px] align-middle`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-bold text-indigo-900">پایه شخصی ←</span>
                    <span className="text-[10px] font-semibold text-emerald-800">↓ پایه سمت</span>
                  </div>
                </th>
                <th
                  colSpan={gradeMatrix.colGrades.length}
                  className="py-1.5 px-2 text-center font-bold bg-indigo-50/90 text-indigo-950 border-b border-l border-slate-200"
                >
                  پایه شخصی شاغلین نخبه
                </th>
                <th
                  rowSpan={2}
                  className={`${headerPad} text-center font-bold bg-slate-200/70 text-slate-900 whitespace-nowrap align-middle`}
                >
                  جمع کل
                </th>
              </tr>
              <tr className="bg-slate-50 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                {gradeMatrix.colGrades.map(col => (
                  <th
                    key={col.gradeEn}
                    className={`py-2 px-2 text-center font-bold font-vazir-fd border-l border-slate-200/80 whitespace-nowrap ${
                      col.gradeEn === 'بدون پایه شخصی' ? 'bg-amber-50/80 text-amber-900' : ''
                    }`}
                    title={col.fullLabel}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gradeMatrix.rows.map(row => {
                const isMissingPosRow = row.posGradeEn === NO_POSITION_GRADE_LABEL || row.posGradeEn === MISSING_DATA_LABEL;
                return (
                  <tr
                    key={row.posGradeEn}
                    className="hover:bg-slate-50/90 transition-colors"
                  >
                    <td
                      className={`${cellPad} sticky right-0 z-10 font-bold text-slate-800 border-l border-slate-200 whitespace-nowrap font-vazir-fd ${
                        isMissingPosRow ? 'bg-slate-50 text-slate-500' : 'bg-emerald-50/60'
                      }`}
                    >
                      {row.label}
                    </td>
                    {gradeMatrix.colGrades.map(col => {
                      const val = row.cells[col.gradeEn] || 0;
                      const isNoPersonalCol = col.gradeEn === 'بدون پایه شخصی';
                      const isMissingPersonalCol = col.gradeEn === MISSING_DATA_LABEL;
                      const isSpecialCol = isNoPersonalCol || isMissingPersonalCol;
                      const cmp =
                        !isMissingPosRow && !isSpecialCol
                          ? comparePositionGrades(row.posGradeEn, col.gradeEn)
                          : null;
                      const isExact = cmp === 0;
                      const isDownGrade = cmp !== null && cmp < 0;
                      const isHigherPosGrade = cmp !== null && cmp > 0;

                      let cellClass = 'text-slate-300 font-normal';
                      if (isExact) {
                        cellClass =
                          val > 0
                            ? 'bg-emerald-50/85 text-emerald-800 font-extrabold'
                            : 'bg-emerald-50/30 text-slate-300 font-normal';
                      } else if (isNoPersonalCol) {
                        cellClass =
                          val > 0
                            ? 'bg-amber-50/45 text-amber-800 font-bold'
                            : 'bg-amber-50/20 text-slate-300 font-normal';
                      } else if (val > 0) {
                        if (isDownGrade) cellClass = 'bg-rose-50/70 text-rose-800 font-bold';
                        else if (isHigherPosGrade) cellClass = 'bg-sky-50/60 text-sky-900 font-semibold';
                        else cellClass = 'text-slate-800 font-semibold';
                      }

                      const statusHint = isExact
                        ? 'تطابق کامل پایه (Same Grade)'
                        : isDownGrade
                        ? 'پایه سمت پایین‌تر از پایه شخصی (Down Grade)'
                        : isHigherPosGrade
                        ? 'پایه سمت بالاتر از پایه شخصی'
                        : '';

                      return (
                        <td
                          key={col.gradeEn}
                          className={`${cellPad} text-center font-vazir-fd tabular-nums border-l border-slate-100 whitespace-nowrap ${cellClass}`}
                          title={`سمت ${row.label} — ${col.fullLabel}: ${toPersianDigits(val)} نفر${statusHint ? ` (${statusHint})` : ''}`}
                        >
                          {toPersianDigits(val)}
                        </td>
                      );
                    })}
                    <td className={`${cellPad} text-center font-vazir-fd tabular-nums font-bold text-slate-900 bg-slate-50/80 whitespace-nowrap`}>
                      {toPersianDigits(row.rowTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                <td className={`${cellPad} sticky right-0 z-10 bg-slate-100 border-l border-slate-200 whitespace-nowrap`}>
                  جمع کل پایه شخصی
                </td>
                {gradeMatrix.colGrades.map(col => (
                  <td
                    key={col.gradeEn}
                    className={`${cellPad} text-center font-vazir-fd tabular-nums border-l border-slate-200 whitespace-nowrap`}
                  >
                    {toPersianDigits(col.total)}
                  </td>
                ))}
                <td className={`${cellPad} text-center font-vazir-fd tabular-nums text-indigo-900 bg-indigo-50 whitespace-nowrap`}>
                  {toPersianDigits(gradeMatrix.grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500 px-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-300 inline-block" />
            <span>قطر ماتریس: تطابق کامل پایه (Same Grade)</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-rose-300 inline-block" />
            <span>پایه سمت پایین‌تر از پایه شخصی (Down Grade)</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-100 border border-sky-300 inline-block" />
            <span>پایه سمت بالاتر از پایه شخصی</span>
          </span>
        </div>
      </div>
    );
  };

  const renderDemographicsBlock = (
    totalScope: number,
    demographics: ReturnType<typeof buildOccupantDemographics>,
    compact = false,
    serviceHeading = 'توزیع سابقه خدمت',
    showGenderHeading = true
  ) => {
    const gapClass = compact ? 'space-y-3' : 'space-y-4';
    return (
      <div className={gapClass}>
        {/* ۱. جنسیت */}
        <div className="space-y-2">
          <div className={`flex items-center text-[11px] font-bold text-slate-700 ${showGenderHeading ? 'justify-between' : 'justify-end'}`}>
            {showGenderHeading && (
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-600" />
                <span>توزیع بر اساس جنسیت</span>
              </span>
            )}
            <span className="font-vazir-fd tabular-nums text-slate-500 font-semibold">
              مجموع: {toPersianDigits(totalScope)} نفر
            </span>
          </div>
          <div className={`grid gap-2.5 ${demographics.genderStats.missingGenderCount > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <div className="p-2.5 rounded-xl bg-sky-50/75 border border-sky-200/80 text-center">
              <div className="text-[11px] font-semibold text-sky-900">مرد</div>
              <div className="text-base font-extrabold font-vazir-fd tabular-nums text-sky-900 mt-0.5">
                {toPersianDigits(demographics.genderStats.maleCount)} نفر
              </div>
              <div className="text-[10px] font-vazir-fd tabular-nums text-sky-700">
                {toPersianDigits(demographics.genderStats.malePct)}٪
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50/75 border border-rose-200/80 text-center">
              <div className="text-[11px] font-semibold text-rose-900">زن</div>
              <div className="text-base font-extrabold font-vazir-fd tabular-nums text-rose-900 mt-0.5">
                {toPersianDigits(demographics.genderStats.femaleCount)} نفر
              </div>
              <div className="text-[10px] font-vazir-fd tabular-nums text-rose-700">
                {toPersianDigits(demographics.genderStats.femalePct)}٪
              </div>
            </div>
            {demographics.genderStats.missingGenderCount > 0 && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <div className="text-[11px] font-semibold text-slate-600">{MISSING_DATA_LABEL}</div>
                <div className="text-base font-extrabold font-vazir-fd tabular-nums text-slate-700 mt-0.5">
                  {toPersianDigits(demographics.genderStats.missingGenderCount)} نفر
                </div>
                <div className="text-[10px] font-vazir-fd tabular-nums text-slate-500">
                  {toPersianDigits(
                    totalScope > 0
                      ? Math.round((demographics.genderStats.missingGenderCount / totalScope) * 100)
                      : 0
                  )}٪
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ۲. سن و ۳. سابقه / سنوات خدمت */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100">
          {/* گروه‌های سنی */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                <span>توزیع سنی</span>
                <span className="text-[10px] font-normal font-vazir-fd tabular-nums text-slate-400 whitespace-nowrap">
                  (به تاریخ {toPersianDigits(todayJalaliDisplay)})
                </span>
              </span>
              {demographics.avgAge !== null && (
                <span className="font-vazir-fd tabular-nums text-[10px] font-bold text-indigo-700 shrink-0">
                  میانگین: {toPersianDigits(demographics.avgAge)} سال
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {demographics.ageBucketRows.map(bucket => (
                <div key={bucket.key} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="font-medium text-slate-700 truncate">{bucket.label}</span>
                    <span className="font-vazir-fd tabular-nums text-slate-800 font-bold shrink-0">
                      {toPersianDigits(bucket.count)} نفر ({toPersianDigits(bucket.percent)}٪)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        bucket.key === '__missing_age__' ? 'bg-slate-400' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${bucket.count > 0 ? Math.max(4, bucket.percent) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* گروه‌های سابقه / سنوات خدمت */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-teal-600" />
                <span>{serviceHeading}</span>
              </span>
              {demographics.avgServiceYears !== null && (
                <span className="font-vazir-fd tabular-nums text-[10px] font-bold text-teal-700">
                  میانگین: {toPersianDigits(demographics.avgServiceYears)} سال
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {demographics.serviceBucketRows.map(bucket => (
                <div key={bucket.key} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="font-medium text-slate-700 truncate">{bucket.label}</span>
                    <span className="font-vazir-fd tabular-nums text-slate-800 font-bold shrink-0">
                      {toPersianDigits(bucket.count)} نفر ({toPersianDigits(bucket.percent)}٪)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        bucket.key === '__missing_service__' ? 'bg-slate-400' : 'bg-teal-600'
                      }`}
                      style={{ width: `${bucket.count > 0 ? Math.max(4, bucket.percent) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderEliteDemographicsBlock = (summary: EliteSummaryData, compact = false) =>
    renderDemographicsBlock(summary.totalElitesScope, summary, compact);

  const renderVeteranDemographicsBlock = (summary: VeteranConversionSummaryData, compact = false) =>
    renderDemographicsBlock(summary.totalCount, summary, compact);

  const renderOccupantsDemographicsBlock = (
    summary: OccupantsDemographicsSummaryData,
    compact = false,
    showGenderHeading = true
  ) => renderDemographicsBlock(summary.totalCount, summary, compact, 'توزیع سنوات خدمت', showGenderHeading);

  const renderEliteRosterTable = (
    items: (typeof dashboardPositions),
    compact = false,
    allowClickRow = true
  ) => {
    const cellPad = compact ? 'py-2 px-2.5' : 'py-2.5 px-3';
    if (items.length === 0) {
      return (
        <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
          شاغل نخبه‌ای منطبق با فیلتر انتخاب‌شده در این محدوده یافت نشد.
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                <th className={`${cellPad} border-l border-slate-200`}>عنوان سمت / جایگاه</th>
                <th className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>شاغل، سن، سابقه و جنسیت</th>
                <th className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>شرکت و واحد</th>
                <th className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>گروه نخبگی</th>
                <th className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>دانشگاه / مقطع</th>
                <th className={`${cellPad} border-l border-slate-200 text-center whitespace-nowrap`}>پایه سمت / شخصی</th>
                <th className={`${cellPad} whitespace-nowrap`}>مسیر و وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map(pos => {
                const deg = getEliteDegree(pos);
                const trackStatus = getEliteTrackStatus(pos);
                const occGender = getEliteOccupantGender(pos);
                const occAge = getEliteAge(pos);
                const occService = getEliteServiceYears(pos);
                const personalGradeEn = getElitePersonalGradeKey(pos);
                const personalGradeLabel =
                  personalGradeEn === 'بدون پایه شخصی'
                    ? 'بدون پایه شخصی'
                    : personalGradeEn === MISSING_DATA_LABEL
                    ? MISSING_DATA_LABEL
                    : formatPositionGrade(personalGradeEn);
                const metaParts = [
                  pos.employmentType || (isUsingRealData ? MISSING_DATA_LABEL : 'رسمی'),
                  occGender !== MISSING_DATA_LABEL ? occGender : null,
                  occAge !== null ? `${toPersianDigits(occAge)} ساله` : null,
                  occService !== null ? `${toPersianDigits(occService)} سال سابقه` : null
                ].filter(Boolean);
                return (
                  <tr
                    key={pos.id}
                    onClick={allowClickRow ? (e) => {
                      e.stopPropagation();
                      setDetailModalPosition(pos);
                    } : undefined}
                    className={`transition-colors ${
                      allowClickRow ? 'cursor-pointer hover:bg-amber-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className={`${cellPad} border-l border-slate-100`}>
                      <div className="font-bold text-slate-900">{pos.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-vazir-fd tabular-nums">
                        {pos.jobFamilyName} · {toPersianDigits(pos.positionNumber)}
                      </div>
                    </td>
                    <td className={`${cellPad} border-l border-slate-100 whitespace-nowrap`}>
                      <div>
                        <div className="font-semibold text-emerald-800">{pos.occupantName || 'شاغل نخبه'}</div>
                        <div className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                          {metaParts.join(' · ')}
                        </div>
                      </div>
                    </td>
                    <td className={`${cellPad} border-l border-slate-100`}>
                      <div className="font-semibold text-slate-800">{COMPANIES[pos.company].shortName}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[180px]" title={pos.management || pos.department}>
                        {pos.management || pos.department}
                      </div>
                    </td>
                    <td className={`${cellPad} border-l border-slate-100 text-slate-700 font-medium`}>
                      <div>{getEliteCategory(pos)}</div>
                      {pos.generalRecruitmentType && pos.generalRecruitmentType.trim() !== getEliteCategory(pos) && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          نوع جذب: {pos.generalRecruitmentType}
                        </div>
                      )}
                    </td>
                    <td className={`${cellPad} border-l border-slate-100`}>
                      <div className="font-semibold text-slate-800">{deg}</div>
                      <div className="text-[11px] text-slate-500">
                        {pos.eliteUniversity || MISSING_DATA_LABEL}
                        {pos.eliteAwardYear ? ` · ${pos.eliteAwardYear}` : ''}
                      </div>
                    </td>
                    <td className={`${cellPad} border-l border-slate-100 text-center font-vazir-fd tabular-nums whitespace-nowrap`}>
                      <div className="font-bold text-slate-900">سمت: {normalizePositionGrade(pos.grade) ? formatPositionGrade(pos.grade) : NO_POSITION_GRADE_LABEL}</div>
                      <div className="text-[10px] text-indigo-700 font-medium mt-0.5">
                        شخصی: {personalGradeLabel}
                      </div>
                    </td>
                    <td className={`${cellPad} text-slate-700`}>
                      <span className="inline-block text-[11px] font-semibold text-amber-800">
                        {trackStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // Post Type breakdown (shared helpers ensure full consistency with all other sections)
  const postTypeNameMap = useMemo(() => buildPostTypeNameMap(positions), [positions]);

  const { postTypeStats, totalPostTypePositions } = useMemo(() => {
    const countsMap = new Map<string, number>();
    let noneCount = 0;
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const rawCode = dashboardPositions[i].postType;
      const code = rawCode ? rawCode.trim() : '';
      if (!code) noneCount += 1;
      else countsMap.set(code, (countsMap.get(code) || 0) + 1);
    }
    const items = buildPostTypeStatsFromCounts(countsMap, noneCount, postTypeNameMap);
    return {
      postTypeStats: items,
      totalPostTypePositions: items.reduce((sum, item) => sum + item.count, 0)
    };
  }, [dashboardPositions, postTypeNameMap]);

  const {
    totalCount,
    occupiedCount,
    vacantCount,
    activeRequestsCount,
    blockedCount,
    occupiedPercent,
    vacantPercent,
    activeRequestsPercent,
    blockedPercent
  } = useMemo(() => {
    const total = dashboardPositions.length;
    let occ = 0;
    let vac = 0;
    let req = 0;
    let blk = 0;
    for (let i = 0; i < total; i += 1) {
      const p = dashboardPositions[i];
      if (p.occupancyStatus === 'دارای شاغل') occ += 1;
      else if (p.occupancyStatus === 'بلاتصدی') vac += 1;
      if (p.requestStatus !== 'بدون درخواست') req += 1;
      if (p.isOrgStructureBlocked) blk += 1;
    }
    return {
      totalCount: total,
      occupiedCount: occ,
      vacantCount: vac,
      activeRequestsCount: req,
      blockedCount: blk,
      occupiedPercent: total > 0 ? Math.round((occ / total) * 100) : 0,
      vacantPercent: total > 0 ? Math.round((vac / total) * 100) : 0,
      activeRequestsPercent: total > 0 ? Math.round((req / total) * 100) : 0,
      blockedPercent: total > 0 ? Math.round((blk / total) * 100) : 0
    };
  }, [dashboardPositions]);

  const companyKpiBreakdown = useMemo(() => {
    const byComp = new Map<CompanyCode, { total: number; occupied: number; vacant: number; activeRequests: number; blocked: number }>();
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      let entry = byComp.get(p.company);
      if (!entry) {
        entry = { total: 0, occupied: 0, vacant: 0, activeRequests: 0, blocked: 0 };
        byComp.set(p.company, entry);
      }
      entry.total += 1;
      if (p.occupancyStatus === 'دارای شاغل') entry.occupied += 1;
      else if (p.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
      if (p.requestStatus !== 'بدون درخواست') entry.activeRequests += 1;
      if (p.isOrgStructureBlocked) entry.blocked += 1;
    }
    return scopedCompanyOrder.map(code => {
      const entry = byComp.get(code);
      return {
        code,
        info: COMPANIES[code],
        total: entry ? entry.total : 0,
        occupied: entry ? entry.occupied : 0,
        vacant: entry ? entry.vacant : 0,
        activeRequests: entry ? entry.activeRequests : 0,
        blocked: entry ? entry.blocked : 0
      };
    });
  }, [dashboardPositions, scopedCompanyOrder]);

  const getSubsidiaryName = (p: (typeof dashboardPositions)[number]) =>
    (p.management || '').trim() || 'واحدهای ستادی / سایر';

  const effectiveKpiCompany: CompanyCode | null =
    isCompanyScoped && currentUser.company && currentUser.company !== 'HQ'
      ? currentUser.company
      : modalCompanyCode !== 'ALL'
      ? modalCompanyCode
      : null;

  const kpiCompanyPositions = useMemo(() => {
    if (!effectiveKpiCompany) return dashboardPositions;
    return dashboardPositions.filter(p => p.company === effectiveKpiCompany);
  }, [dashboardPositions, effectiveKpiCompany]);

  const subsidiaryKpiBreakdown = useMemo(() => {
    if (!activeKpiModal || !effectiveKpiCompany) return [];
    const grouped = new Map<string, { total: number; occupied: number; vacant: number; activeRequests: number; blocked: number }>();
    for (let i = 0; i < kpiCompanyPositions.length; i += 1) {
      const pos = kpiCompanyPositions[i];
      const subName = getSubsidiaryName(pos);
      let entry = grouped.get(subName);
      if (!entry) {
        entry = { total: 0, occupied: 0, vacant: 0, activeRequests: 0, blocked: 0 };
        grouped.set(subName, entry);
      }
      entry.total += 1;
      if (pos.occupancyStatus === 'دارای شاغل') entry.occupied += 1;
      else if (pos.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
      if (pos.requestStatus !== 'بدون درخواست') entry.activeRequests += 1;
      if (pos.isOrgStructureBlocked) entry.blocked += 1;
    }
    return Array.from(grouped.entries())
      .map(([name, entry]) => ({ name, ...entry }))
      .sort((a, b) => (b.total - a.total) || a.name.localeCompare(b.name, 'fa'));
  }, [activeKpiModal, effectiveKpiCompany, kpiCompanyPositions]);

  const kpiScopedPositions = useMemo(() => {
    let base = kpiCompanyPositions;
    if (effectiveKpiCompany && modalManagement !== 'ALL') {
      base = base.filter(p => getSubsidiaryName(p) === modalManagement);
    }
    return base;
  }, [kpiCompanyPositions, effectiveKpiCompany, modalManagement]);

  const scopedActiveRequestsCount = useMemo(() => {
    if (!activeKpiModal) return 0;
    let count = 0;
    for (let i = 0; i < kpiScopedPositions.length; i += 1) {
      const pos = kpiScopedPositions[i];
      if (modalFamilyCode !== 'ALL' && pos.jobFamilyCode !== modalFamilyCode) continue;
      if (pos.requestStatus !== 'بدون درخواست') count += 1;
    }
    return count;
  }, [activeKpiModal, kpiScopedPositions, modalFamilyCode]);

  const scopedBlockedCount = useMemo(() => {
    if (!activeKpiModal) return 0;
    let count = 0;
    for (let i = 0; i < kpiScopedPositions.length; i += 1) {
      const pos = kpiScopedPositions[i];
      if (modalFamilyCode !== 'ALL' && pos.jobFamilyCode !== modalFamilyCode) continue;
      if (pos.isOrgStructureBlocked) count += 1;
    }
    return count;
  }, [activeKpiModal, kpiScopedPositions, modalFamilyCode]);

  const modalJobFamilyBreakdown = useMemo(() => {
    if (!activeKpiModal) return [];
    const famMap = new Map<string, { total: number; occupied: number; vacant: number; activeRequests: number; blocked: number }>();
    for (let i = 0; i < kpiScopedPositions.length; i += 1) {
      const pos = kpiScopedPositions[i];
      const code = pos.jobFamilyCode;
      if (!code) continue;
      let entry = famMap.get(code);
      if (!entry) {
        entry = { total: 0, occupied: 0, vacant: 0, activeRequests: 0, blocked: 0 };
        famMap.set(code, entry);
      }
      entry.total += 1;
      if (pos.occupancyStatus === 'دارای شاغل') entry.occupied += 1;
      else if (pos.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
      if (pos.requestStatus !== 'بدون درخواست') entry.activeRequests += 1;
      if (pos.isOrgStructureBlocked) entry.blocked += 1;
    }
    return OIL_JOB_FAMILIES.map(fam => {
      const entry = famMap.get(fam.familyCode);
      const total = entry ? entry.total : 0;
      return {
        fam,
        count: total,
        total,
        occupied: entry ? entry.occupied : 0,
        vacant: entry ? entry.vacant : 0,
        activeRequests: entry ? entry.activeRequests : 0,
        blocked: entry ? entry.blocked : 0
      };
    })
      .filter(f => f.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [activeKpiModal, kpiScopedPositions]);

  const modalPositions = useMemo(() => {
    if (!activeKpiModal) return [];
    return kpiScopedPositions.filter(pos => {
      if (modalFamilyCode !== 'ALL' && pos.jobFamilyCode !== modalFamilyCode) return false;
      if (activeKpiModal === 'occupied') return pos.occupancyStatus === 'دارای شاغل';
      if (activeKpiModal === 'vacant') return pos.occupancyStatus === 'بلاتصدی';
      if (activeKpiModal === 'requests_blocked') {
        if (box4Filter === 'ACTIVE_REQUESTS') return pos.requestStatus !== 'بدون درخواست';
        if (box4Filter === 'BLOCKED') return Boolean(pos.isOrgStructureBlocked);
        return pos.requestStatus !== 'بدون درخواست' || Boolean(pos.isOrgStructureBlocked);
      }
      return true;
    });
  }, [activeKpiModal, kpiScopedPositions, modalFamilyCode, box4Filter]);

  const computeUnitAnalytics = (
    list: typeof dashboardPositions,
    pastRecords: PastRetirementRecord[] = [],
    section: SectionModalType = activeSectionModal,
    deferralEntries: RetirementDeferralEntry[] = []
  ) => {
    const total = list.length;
    const occupiedList: typeof dashboardPositions = [];
    let vacant = 0;

    // Single-pass accumulators for lightweight breakdowns
    const needPlans = section === 'plans';
    const needDegrees = section === 'degrees';
    const needWorkCond = section === 'work_conditions';
    const needGender = section === 'gender';
    const needProvinces = section === 'provinces';
    const needEmpType = section === 'employment_type';
    const needHiringType = section === 'hiring_type';
    const needGrades = section === 'grades';
    const needPostTypes = section === 'post_types';
    const needPastRet = section === 'retirement_past_10_years';
    const needFutureRet = section === 'retirement_10_years';
    const needDeferrals = section === 'retirement_deferrals';
    const needEduMatrix = section === 'education_matrix';
    const needOccDemo = section === 'occupants_demographics';
    const needVet = section === 'veteran_conversions' || section === 'veteran_demographics';
    const needElites =
      section === 'elites_overview' ||
      section === 'elites_families' ||
      section === 'elites_grades' ||
      section === 'elites_demographics' ||
      section === 'elites_roster';

    const planCountsMap = needPlans ? new Map<string, number>() : null;
    const baseDegMap = needDegrees ? new Map<string, number>() : null;
    const altDegMap = needDegrees ? new Map<string, number>() : null;
    const provinceCountsMap = needProvinces ? new Map<string, { total: number; occupied: number; vacant: number }>() : null;
    const employmentCountsMap = needEmpType ? new Map<string, number>() : null;
    const hiringCountsMap = needHiringType ? new Map<string, number>() : null;
    const postTypeCountsMap = needPostTypes ? new Map<string, number>() : null;

    let missingHiringTypeUnitCount = 0;
    let nonePostTypeCount = 0;
    let rotational = 0;
    let rotationalOnly = 0;
    let shiftWork = 0;
    let shiftWorkOnly = 0;
    let bothRotShift = 0;
    let resident = 0;
    let dayWork = 0;
    let posMale = 0;
    let posFemale = 0;
    let posAny = 0;
    let occMale = 0;
    let occFemale = 0;

    for (let i = 0; i < total; i += 1) {
      const p = list[i];
      const isOcc = p.occupancyStatus === 'دارای شاغل';
      if (isOcc) {
        occupiedList.push(p);
      } else if (p.occupancyStatus === 'بلاتصدی') {
        vacant += 1;
      }

      if (planCountsMap) {
        const primary = getPrimaryPlan(p);
        if (primary) planCountsMap.set(primary, (planCountsMap.get(primary) || 0) + 1);
      }

      if (baseDegMap && p.degreeLevel) {
        baseDegMap.set(p.degreeLevel, (baseDegMap.get(p.degreeLevel) || 0) + 1);
      }
      if (altDegMap) {
        const altKey = isUsingRealData ? p.alternativeDegreeLevel : (p.alternativeDegreeLevel || 'فاقد جایگزین');
        if (altKey) altDegMap.set(altKey, (altDegMap.get(altKey) || 0) + 1);
      }

      if (needWorkCond) {
        const isRot = p.isRotational === true;
        const isShift = p.isShiftWork === true;
        if (isRot) rotational += 1;
        if (isShift) shiftWork += 1;
        else dayWork += 1;
        if (isRot && isShift) bothRotShift += 1;
        else if (isRot) rotationalOnly += 1;
        else if (isShift) shiftWorkOnly += 1;
        else resident += 1;
      }

      if (needGender) {
        if (p.genderRequirement === 'مرد') posMale += 1;
        else if (p.genderRequirement === 'زن') posFemale += 1;
        else if (p.genderRequirement === 'زن یا مرد' || (!isUsingRealData && !p.genderRequirement)) posAny += 1;
        if (isOcc) {
          const og = getOccupantGender(p);
          if (og === 'مرد') occMale += 1;
          else if (og === 'زن') occFemale += 1;
        }
      }

      if (provinceCountsMap) {
        const norm = normalizeProvinceName(p.province);
        if (norm) {
          let entry = provinceCountsMap.get(norm);
          if (!entry) {
            entry = { total: 0, occupied: 0, vacant: 0 };
            provinceCountsMap.set(norm, entry);
          }
          entry.total += 1;
          if (isOcc) entry.occupied += 1;
          else if (p.occupancyStatus === 'بلاتصدی') entry.vacant += 1;
        }
      }

      if (isOcc && employmentCountsMap) {
        const empKey = getPositionEmploymentType(p);
        if (empKey !== MISSING_DATA_LABEL) {
          employmentCountsMap.set(empKey, (employmentCountsMap.get(empKey) || 0) + 1);
        }
      }

      if (isOcc && hiringCountsMap) {
        const htKey = getPositionHiringType(p);
        if (htKey === MISSING_DATA_LABEL) {
          missingHiringTypeUnitCount += 1;
        } else {
          hiringCountsMap.set(htKey, (hiringCountsMap.get(htKey) || 0) + 1);
        }
      }

      if (postTypeCountsMap) {
        const code = p.postType ? p.postType.trim() : '';
        if (!code) nonePostTypeCount += 1;
        else postTypeCountsMap.set(code, (postTypeCountsMap.get(code) || 0) + 1);
      }
    }

    const plans = planCountsMap
      ? activeRecruitmentPlans.map((plan, index) => ({
          plan,
          count: planCountsMap.get(plan) || 0,
          color: PLAN_COLORS[index % PLAN_COLORS.length]
        }))
      : [];
    const plannedTotal = plans.reduce((s, item) => s + item.count, 0);
    const unplannedCount = Math.max(0, total - plannedTotal);

    const baseDegrees = baseDegMap
      ? degreeLevels.map(deg => ({ degree: deg, count: baseDegMap.get(deg) || 0 }))
      : [];
    const altDegreesList = altDegMap
      ? altDegrees.map(alt => ({ degree: alt, count: altDegMap.get(alt) || 0 }))
      : [];

    const occUnspecified = needGender ? occupiedList.length - occMale - occFemale : 0;

    const provinces = provinceCountsMap
      ? IRAN_PROVINCES.map(prov => {
          const normTarget = normalizeProvinceName(prov);
          const entry = provinceCountsMap.get(normTarget);
          return {
            province: prov === 'کهگیلویه بویر احمد' ? 'کهگیلویه و بویراحمد' : prov,
            total: entry ? entry.total : 0,
            occupied: entry ? entry.occupied : 0,
            vacant: entry ? entry.vacant : 0
          };
        })
          .filter(p => !(p.total === 0 && p.occupied === 0 && p.vacant === 0))
          .sort((a, b) => (b.total - a.total) || a.province.localeCompare(b.province, 'fa'))
      : [];

    const employmentTypes = employmentCountsMap
      ? allEmploymentTypeCategories.map(type => ({ type, count: employmentCountsMap.get(type) || 0 }))
      : [];

    const hiringTypes = hiringCountsMap
      ? allHiringTypeCategories.map(type => ({ type, count: hiringCountsMap.get(type) || 0 }))
      : [];

    const grades = needGrades ? buildGradeStats(list) : [];
    const gradeAlignment = needGrades
      ? getGradeAlignmentCounts(occupiedList)
      : { sameGradeCount: 0, downGradeCount: 0, officialPersonalCount: 0, noPersonalGradeCount: 0 };

    const postTypes = postTypeCountsMap
      ? buildPostTypeStatsFromCounts(postTypeCountsMap, nonePostTypeCount, postTypeNameMap)
      : [];

    const past10YearsRetirementMatrixUnit: RetirementYearMatrix = needPastRet
      ? buildPastRetirementYearMatrix(pastRecords)
      : { years: [], rows: [], totalsByYear: {}, grandTotal: 0 };
    const retirement10YearsMatrixUnit: RetirementYearMatrix = needFutureRet
      ? buildRetirementYearMatrix(list, 10)
      : { years: [], rows: [], totalsByYear: {}, grandTotal: 0 };
    const retirementDeferralRowsUnit = needDeferrals
      ? useImportedDeferrals
        ? buildDeferralRowsFromEntries(deferralEntries)
        : buildRetirementDeferralRows(list)
      : [];
    const educationMatrixUnit: EducationMatrixData = needEduMatrix
      ? buildEducationMatrix(list)
      : buildEducationMatrix([]);
    const occupantsDemographicsUnit: OccupantsDemographicsSummaryData = needOccDemo
      ? buildOccupantsDemographicsSummary(list)
      : {
          totalCount: occupiedList.length,
          genderStats: { maleCount: 0, femaleCount: 0, missingGenderCount: 0, malePct: 0, femalePct: 0 },
          ageBucketRows: [],
          knownAgeCount: 0,
          avgAge: null,
          serviceBucketRows: [],
          knownServiceCount: 0,
          avgServiceYears: null
        };
    const veteranConversionSummaryUnit: VeteranConversionSummaryData = needVet
      ? buildVeteranConversionSummary(list)
      : buildVeteranConversionSummary([]);
    const eliteSummaryUnit: EliteSummaryData = needElites
      ? buildEliteSummary(list)
      : buildEliteSummary([]);

    return {
      total,
      occupied: occupiedList.length,
      vacant,
      plans,
      plannedTotal,
      unplannedCount,
      baseDegrees,
      altDegreesList,
      rotational,
      rotationalOnly,
      resident,
      shiftWork,
      shiftWorkOnly,
      bothRotShift,
      dayWork,
      posMale,
      posFemale,
      posAny,
      occMale,
      occFemale,
      occUnspecified,
      provinces,
      employmentTypes,
      hiringTypes,
      missingHiringTypeCount: missingHiringTypeUnitCount,
      grades,
      gradeAlignment,
      postTypes,
      past10YearsRetirementMatrix: past10YearsRetirementMatrixUnit,
      retirement10YearsMatrix: retirement10YearsMatrixUnit,
      retirementDeferralRows: retirementDeferralRowsUnit,
      educationMatrix: educationMatrixUnit,
      occupantsDemographics: occupantsDemographicsUnit,
      veteranConversionSummary: veteranConversionSummaryUnit,
      eliteSummary: eliteSummaryUnit
    };
  };

  const companySectionBreakdowns = useMemo(() => {
    if (!activeSectionModal) return [];
    const posByComp = new Map<CompanyCode, typeof dashboardPositions>();
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const p = dashboardPositions[i];
      let arr = posByComp.get(p.company);
      if (!arr) {
        arr = [];
        posByComp.set(p.company, arr);
      }
      arr.push(p);
    }
    const pastByComp = new Map<CompanyCode, PastRetirementRecord[]>();
    if (activeSectionModal === 'retirement_past_10_years') {
      for (let i = 0; i < scopedPastRetirements.length; i += 1) {
        const r = scopedPastRetirements[i];
        let arr = pastByComp.get(r.company);
        if (!arr) {
          arr = [];
          pastByComp.set(r.company, arr);
        }
        arr.push(r);
      }
    }
    const defByComp = new Map<CompanyCode, RetirementDeferralEntry[]>();
    if (activeSectionModal === 'retirement_deferrals' && useImportedDeferrals && importedDeferralsHaveCompany) {
      for (let i = 0; i < scopedImportedDeferrals.length; i += 1) {
        const entry = scopedImportedDeferrals[i];
        if (!entry.company) continue;
        let arr = defByComp.get(entry.company);
        if (!arr) {
          arr = [];
          defByComp.set(entry.company, arr);
        }
        arr.push(entry);
      }
    }
    return scopedCompanyOrder.map(code => ({
      code,
      info: COMPANIES[code],
      ...computeUnitAnalytics(
        posByComp.get(code) || [],
        pastByComp.get(code) || [],
        activeSectionModal,
        defByComp.get(code) || []
      )
    }));
  }, [activeSectionModal, dashboardPositions, scopedCompanyOrder, scopedPastRetirements, useImportedDeferrals, importedDeferralsHaveCompany, scopedImportedDeferrals, isUsingRealData, retirementBaseYear, degreeLevels, altDegrees, allEmploymentTypeCategories, allHiringTypeCategories]);

  const effectiveSectionCompany: CompanyCode | null =
    isCompanyScoped && currentUser.company && currentUser.company !== 'HQ'
      ? currentUser.company
      : modalCompanyCode !== 'ALL'
      ? modalCompanyCode
      : null;

  const subsidiarySectionBreakdowns = useMemo(() => {
    if (!activeSectionModal || !effectiveSectionCompany) return [];
    const grouped = new Map<string, typeof dashboardPositions>();
    for (let i = 0; i < dashboardPositions.length; i += 1) {
      const pos = dashboardPositions[i];
      if (pos.company !== effectiveSectionCompany) continue;
      const subName = getSubsidiaryName(pos);
      let arr = grouped.get(subName);
      if (!arr) {
        arr = [];
        grouped.set(subName, arr);
      }
      arr.push(pos);
    }
    const pastBySub = new Map<string, PastRetirementRecord[]>();
    if (activeSectionModal === 'retirement_past_10_years') {
      for (let i = 0; i < scopedPastRetirements.length; i += 1) {
        const r = scopedPastRetirements[i];
        if (r.company !== effectiveSectionCompany) continue;
        let arr = pastBySub.get(r.management);
        if (!arr) {
          arr = [];
          pastBySub.set(r.management, arr);
        }
        arr.push(r);
      }
    }
    const defBySub = new Map<string, RetirementDeferralEntry[]>();
    if (activeSectionModal === 'retirement_deferrals' && useImportedDeferrals && importedDeferralsHaveCompany) {
      for (let i = 0; i < scopedImportedDeferrals.length; i += 1) {
        const entry = scopedImportedDeferrals[i];
        if (entry.company !== effectiveSectionCompany) continue;
        const subName = entry.management?.trim() || 'سایر / ثبت نشده';
        let arr = defBySub.get(subName);
        if (!arr) {
          arr = [];
          defBySub.set(subName, arr);
        }
        arr.push(entry);
        if (!grouped.has(subName)) {
          grouped.set(subName, []);
        }
      }
    }
    return Array.from(grouped.entries())
      .map(([name, list]) => ({
        name,
        ...computeUnitAnalytics(list, pastBySub.get(name) || [], activeSectionModal, defBySub.get(name) || [])
      }))
      .sort((a, b) => (b.total - a.total) || a.name.localeCompare(b.name, 'fa'));
  }, [activeSectionModal, dashboardPositions, effectiveSectionCompany, scopedPastRetirements, useImportedDeferrals, importedDeferralsHaveCompany, scopedImportedDeferrals, isUsingRealData, retirementBaseYear, degreeLevels, altDegrees, allEmploymentTypeCategories, allHiringTypeCategories]);

  const sectionEducationScopePositions = useMemo(() => {
    if (activeSectionModal !== 'education_matrix') return [];
    let base = dashboardPositions;
    if (effectiveSectionCompany) {
      base = base.filter(p => p.company === effectiveSectionCompany);
      if (modalSectionManagement !== 'ALL') {
        base = base.filter(p => getSubsidiaryName(p) === modalSectionManagement);
      }
    }
    return base;
  }, [activeSectionModal, dashboardPositions, effectiveSectionCompany, modalSectionManagement]);

  const jobFamilyEducationMatrices = useMemo(() => {
    if (activeSectionModal !== 'education_matrix') return [];
    const grouped = new Map<string, typeof dashboardPositions>();
    for (let i = 0; i < sectionEducationScopePositions.length; i += 1) {
      const p = sectionEducationScopePositions[i];
      const code = p.jobFamilyCode;
      if (!code) continue;
      let arr = grouped.get(code);
      if (!arr) {
        arr = [];
        grouped.set(code, arr);
      }
      arr.push(p);
    }
    return OIL_JOB_FAMILIES.map(fam => {
      const famPositions = grouped.get(fam.familyCode) || [];
      let occupied = 0;
      let vacant = 0;
      for (let i = 0; i < famPositions.length; i += 1) {
        if (famPositions[i].occupancyStatus === 'دارای شاغل') occupied += 1;
        else if (famPositions[i].occupancyStatus === 'بلاتصدی') vacant += 1;
      }
      return {
        fam,
        total: famPositions.length,
        occupied,
        vacant,
        matrix: buildEducationMatrix(famPositions)
      };
    })
      .filter(item => item.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [activeSectionModal, sectionEducationScopePositions]);

  return (
    <div className="space-y-6">
      {/* Quick KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {/* Box 1: کل سمت‌های سازمانی به تفکیک خانواده‌های شغلی */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiModal('total')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiModal('total');
            }
          }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-xs flex flex-col overflow-hidden cursor-pointer hover:shadow-md hover:border-blue-300 transition-all duration-200 group text-right"
        >
          <div className="h-1 w-full bg-blue-600/85" />
          <div className="p-4 pb-3.5 border-b border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Briefcase className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 leading-snug">کل سمت‌های سازمانی</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-blue-600 transition-colors font-medium shrink-0 pt-0.5">
                <Maximize2 className="w-3 h-3" />
                <span>مشاهده کامل</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-3">
              <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-slate-900 tracking-tight">
                {toPersianDigits(totalCount)}
              </span>
              <span className="text-xs font-medium text-slate-500">سمت سازمانی</span>
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50/40 space-y-2 flex-1 flex flex-col">
            <div className="text-[11px] font-semibold text-slate-500">
              تفکیک خانواده‌های شغلی (تعداد و درصد):
            </div>
            <div className="max-h-44 overflow-y-auto pl-1 divide-y divide-slate-100">
              {jobFamilyBreakdown.map(({ fam, total }) => {
                const familySharePct = totalCount > 0 ? Math.round((total / totalCount) * 100) : 0;
                return (
                  <div key={fam.familyCode} className="flex items-center justify-between gap-2 text-[11px] py-1.5 px-1.5 rounded-md hover:bg-white transition-colors">
                    <span className="text-slate-700 font-medium truncate" title={fam.familyName}>
                      {fam.familyName}
                    </span>
                    <span className="font-vazir-fd tabular-nums font-bold text-slate-800 shrink-0 flex items-center gap-1">
                      <span>{toPersianDigits(total)}</span>
                      <span className="text-[10px] font-medium text-blue-600">({toPersianDigits(familySharePct)}٪)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Box 2: سمت‌های دارای شاغل + درصد فقط برای کل + تعداد شاغلین در هر خانواده شغلی */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiModal('occupied')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiModal('occupied');
            }
          }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-xs flex flex-col overflow-hidden cursor-pointer hover:shadow-md hover:border-emerald-300 transition-all duration-200 group text-right"
        >
          <div className="h-1 w-full bg-emerald-600/85" />
          <div className="p-4 pb-3.5 border-b border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 leading-snug">سمت‌های دارای شاغل</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-emerald-600 transition-colors font-medium shrink-0 pt-0.5">
                <Maximize2 className="w-3 h-3" />
                <span>مشاهده کامل</span>
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-3">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-emerald-700 tracking-tight">
                  {toPersianDigits(occupiedCount)}
                </span>
                <span className="text-xs font-medium text-slate-500">سمت</span>
              </div>
              <span className="text-[11px] font-vazir-fd tabular-nums font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                {toPersianDigits(occupiedPercent)}٪ از کل
              </span>
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50/40 space-y-2 flex-1 flex flex-col">
            <div className="text-[11px] font-semibold text-slate-500">
              تفکیک خانواده شغلی (تعداد و درصد)
            </div>
            <div className="max-h-44 overflow-y-auto pl-1 divide-y divide-slate-100">
              {[...jobFamilyBreakdown]
                .sort((a, b) => b.occupied - a.occupied)
                .map(({ fam, total, occupied }) => {
                  const famOccupiedPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
                  return (
                    <div key={fam.familyCode} className="flex items-center justify-between gap-2 text-[11px] py-1.5 px-1.5 rounded-md hover:bg-white transition-colors">
                      <span className="text-slate-700 font-medium truncate" title={fam.familyName}>
                        {fam.familyName}
                      </span>
                      <span className={`font-vazir-fd tabular-nums font-bold shrink-0 flex items-center gap-1 ${occupied > 0 ? 'text-slate-800' : 'text-slate-400'}`}>
                        <span>{toPersianDigits(occupied)}</span>
                        <span className={`text-[10px] font-medium ${occupied > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                          ({toPersianDigits(famOccupiedPct)}٪)
                        </span>
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Box 3: سمت‌های بلاتصدی + درصد فقط برای کل + تعداد بلاتصدی در هر خانواده شغلی */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiModal('vacant')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiModal('vacant');
            }
          }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-xs flex flex-col overflow-hidden cursor-pointer hover:shadow-md hover:border-rose-300 transition-all duration-200 group text-right"
        >
          <div className="h-1 w-full bg-rose-600/85" />
          <div className="p-4 pb-3.5 border-b border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 leading-snug">سمت‌های بلاتصدی</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-rose-600 transition-colors font-medium shrink-0 pt-0.5">
                <Maximize2 className="w-3 h-3" />
                <span>مشاهده کامل</span>
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-3">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-vazir-fd tabular-nums font-extrabold text-rose-700 tracking-tight">
                  {toPersianDigits(vacantCount)}
                </span>
                <span className="text-xs font-medium text-slate-500">سمت</span>
              </div>
              <span className="text-[11px] font-vazir-fd tabular-nums font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                {toPersianDigits(vacantPercent)}٪ از کل
              </span>
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50/40 space-y-2 flex-1 flex flex-col">
            <div className="text-[11px] font-semibold text-slate-500">
              تفکیک خانواده شغلی (تعداد و درصد)
            </div>
            <div className="max-h-44 overflow-y-auto pl-1 divide-y divide-slate-100">
              {[...jobFamilyBreakdown]
                .sort((a, b) => b.vacant - a.vacant)
                .map(({ fam, total, vacant }) => {
                  const famVacantPct = total > 0 ? Math.round((vacant / total) * 100) : 0;
                  return (
                    <div key={fam.familyCode} className="flex items-center justify-between gap-2 text-[11px] py-1.5 px-1.5 rounded-md hover:bg-white transition-colors">
                      <span className="text-slate-700 font-medium truncate" title={fam.familyName}>
                        {fam.familyName}
                      </span>
                      <span className={`font-vazir-fd tabular-nums font-bold shrink-0 flex items-center gap-1 ${vacant > 0 ? 'text-slate-800' : 'text-slate-400'}`}>
                        <span>{toPersianDigits(vacant)}</span>
                        <span className={`text-[10px] font-medium ${vacant > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                          ({toPersianDigits(famVacantPct)}٪)
                        </span>
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Box 4: درخواست‌های فعال جذب و بلوکه ساختار سازمانی */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiModal('requests_blocked')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiModal('requests_blocked');
            }
          }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-xs flex flex-col overflow-hidden cursor-pointer hover:shadow-md hover:border-amber-300 transition-all duration-200 group text-right"
        >
          <div className="h-1 w-full bg-amber-500/90" />
          <div className="p-4 pb-3.5 border-b border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 leading-snug">جذب و بلوکه ساختار</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 group-hover:text-amber-700 transition-colors font-medium shrink-0 pt-0.5">
                <Maximize2 className="w-3 h-3" />
                <span>مشاهده کامل</span>
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-x-reverse divide-slate-100 mt-3">
              <div className="pl-2 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 block leading-tight">درخواست فعال جذب</span>
                <div className="flex items-baseline gap-1 mt-1 flex-wrap">
                  <span className="text-xl font-vazir-fd tabular-nums font-extrabold text-amber-700 tracking-tight">
                    {toPersianDigits(activeRequestsCount)}
                  </span>
                  <span className="text-[10px] font-vazir-fd tabular-nums font-semibold text-amber-600">
                    ({toPersianDigits(activeRequestsPercent)}٪)
                  </span>
                </div>
              </div>

              <div className="pr-3 min-w-0">
                <div className="flex items-center gap-1">
                  <Lock className="w-3 h-3 text-rose-500 shrink-0" />
                  <span className="text-[11px] font-medium text-slate-500 block leading-tight">بلوکه ساختار</span>
                </div>
                <div className="flex items-baseline gap-1 mt-1 flex-wrap">
                  <span className="text-xl font-vazir-fd tabular-nums font-extrabold text-rose-700 tracking-tight">
                    {toPersianDigits(blockedCount)}
                  </span>
                  <span className="text-[10px] font-vazir-fd tabular-nums font-semibold text-rose-600">
                    ({toPersianDigits(blockedPercent)}٪)
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50/40 space-y-2 flex-1 flex flex-col">
            <div className="text-[11px] font-semibold text-slate-500">
              درخواست فعال / بلوکه در خانواده‌های شغلی (با درصد):
            </div>
            <div className="max-h-44 overflow-y-auto pl-1 divide-y divide-slate-100">
              {[...jobFamilyBreakdown]
                .sort((a, b) => (b.activeRequests + b.blocked) - (a.activeRequests + a.blocked))
                .map(({ fam, total, activeRequests, blocked }) => {
                  const famReqPct = total > 0 ? Math.round((activeRequests / total) * 100) : 0;
                  const famBlockedPct = total > 0 ? Math.round((blocked / total) * 100) : 0;
                  return (
                    <div key={fam.familyCode} className="flex items-center justify-between gap-2 text-[11px] py-1.5 px-1.5 rounded-md hover:bg-white transition-colors">
                      <span className="text-slate-700 font-medium truncate" title={fam.familyName}>
                        {fam.familyName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0 font-vazir-fd tabular-nums font-bold text-[10px]">
                        <span className={activeRequests > 0 ? 'text-amber-700' : 'text-slate-400'} title="درخواست فعال جذب">
                          {toPersianDigits(activeRequests)} ({toPersianDigits(famReqPct)}٪)
                        </span>
                        <span className="text-slate-300">/</span>
                        <span className={blocked > 0 ? 'text-rose-700' : 'text-slate-400'} title="بلوکه ساختار">
                          {toPersianDigits(blocked)} ({toPersianDigits(famBlockedPct)}٪)
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Organized Analytical Sections Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'positions_occupants' ? null : 'positions_occupants'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'positions_occupants'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-indigo-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'positions_occupants'
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100/80'
            }`}>
              <Briefcase className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="وضعیت سمت‌های سازمانی و شاغلین">
                وضعیت سمت‌های سازمانی و شاغلین
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'positions_occupants' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                تحصیلات، جنسیت، سن، سنوات خدمت، رابطه و نوع استخدام، پایه و استان
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'positions_occupants'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}>
              {toPersianDigits(totalCount)} سمت
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'positions_occupants'
                ? 'rotate-180 text-indigo-300'
                : 'text-slate-400 group-hover:text-indigo-600'
            }`} />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'retirement' ? null : 'retirement'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'retirement'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-rose-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'retirement'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-rose-50 text-rose-600 group-hover:bg-rose-100/80'
            }`}>
              <Clock className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="بازنشستگی">
                بازنشستگی
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'retirement' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                در آستانه بازنشستگی و مجوزهای تعویق بازنشستگی
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'retirement'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700'
            }`}>
              {toPersianDigits(retirementTabBadgeCount)} نفر
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'retirement'
                ? 'rotate-180 text-rose-300'
                : 'text-slate-400 group-hover:text-rose-600'
            }`} />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'veterans' ? null : 'veterans'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'veterans'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-emerald-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'veterans'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100/80'
            }`}>
              <ShieldCheck className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="شاغلین تبدیل وضعیت یافته با شرایط ایثارگری">
                شاغلین تبدیل وضعیت یافته با شرایط ایثارگری
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'veterans' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                بر اساس مجوز، تحصیلات، کد ۳۱، سن، سابقه و جنسیت
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'veterans'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-700'
            }`}>
              {toPersianDigits(veteranTabBadgeCount)} نفر
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'veterans'
                ? 'rotate-180 text-emerald-300'
                : 'text-slate-400 group-hover:text-emerald-600'
            }`} />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'elites' ? null : 'elites'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'elites'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-amber-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'elites'
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-amber-50 text-amber-600 group-hover:bg-amber-100/80'
            }`}>
              <Award className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="نخبگان">
                نخبگان
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'elites' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                نخبگان، ممتاز و ممتاز انبوه · پایه، سن، سابقه و جنسیت
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'elites'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-800'
            }`}>
              {toPersianDigits(eliteTabBadgeCount)} نفر
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'elites'
                ? 'rotate-180 text-amber-300'
                : 'text-slate-400 group-hover:text-amber-600'
            }`} />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'vacant_waiting' ? null : 'vacant_waiting'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'vacant_waiting'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-violet-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'vacant_waiting'
                ? 'bg-violet-500/20 text-violet-300'
                : 'bg-violet-50 text-violet-600 group-hover:bg-violet-100/80'
            }`}>
              <UserX className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="وضعیت سمتهای بلاتصدی و شاغلین منتظر/ بلاسمت">
                وضعیت سمتهای بلاتصدی و شاغلین منتظر/ بلاسمت
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'vacant_waiting' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                بررسی وضعیت سمت‌های بلاتصدی موجود و افراد شاغل بدون سمت (مرخصی طولانی‌مدت، غیبت، بازآرایی ساختار)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'vacant_waiting'
                ? 'bg-violet-600 text-white'
                : 'bg-violet-50 text-violet-800'
            }`}>
              {toPersianDigits(vacantCount)} بلاتصدی
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'vacant_waiting'
                ? 'rotate-180 text-violet-300'
                : 'text-slate-400 group-hover:text-violet-600'
            }`} />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveDashboardTab(prev => (prev === 'informal_workforce' ? null : 'informal_workforce'))
          }
          className={`px-4 py-3.5 rounded-2xl border text-right transition-all duration-150 cursor-pointer flex items-center justify-between gap-3 group ${
            activeDashboardTab === 'informal_workforce'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white text-slate-800 border-slate-200/90 shadow-xs hover:border-cyan-300 hover:shadow-md'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeDashboardTab === 'informal_workforce'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'bg-cyan-50 text-cyan-600 group-hover:bg-cyan-100/80'
            }`}>
              <HardHat className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-bold leading-snug truncate" title="نیروهای غیر رسمی (کارگری-غیر رسمی)">
                نیروهای غیر رسمی (کارگری-غیر رسمی)
              </div>
              <div className={`text-[11px] mt-0.5 leading-snug truncate ${
                activeDashboardTab === 'informal_workforce' ? 'text-slate-300' : 'text-slate-500'
              }`}>
                مدت معین (فایل اصلی) · پیمانکاری و مدت موقت (بارگذاری جداگانه)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-vazir-fd tabular-nums font-bold px-2.5 py-1 rounded-lg whitespace-nowrap ${
              activeDashboardTab === 'informal_workforce'
                ? 'bg-cyan-600 text-white'
                : 'bg-cyan-50 text-cyan-800'
            }`}>
              {toPersianDigits(informalWorkforceBadgeCount)} نفر
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${
              activeDashboardTab === 'informal_workforce'
                ? 'rotate-180 text-cyan-300'
                : 'text-slate-400 group-hover:text-cyan-600'
            }`} />
          </div>
        </button>
      </div>

      {/* Grid: 2 columns (visible only when a section is selected) */}
      {activeDashboardTab && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        
        {activeDashboardTab === 'positions_occupants' && (
          <>
        {/* 7A, 3 & 8 stacked vertically in one column paired with 7A-2 */}
        <div className="flex flex-col gap-4">
        {/* 7A. Occupied Positions by Employment Type */}
        <div
          ref={setCardExportRef('employment_type')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('employment_type')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('employment_type');
            }
          }}
          className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm space-y-3 cursor-pointer hover:shadow-md hover:border-teal-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-600 shrink-0" />
              <span>توزیع شاغلین به تفکیک رابطه استخدامی:</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-teal-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-semibold">
                {toPersianDigits(occupiedCount)} شاغل
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین به تفکیک رابطه استخدامی"
                getTargetElement={() => cardExportRefs.current.employment_type || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            {(() => {
              const isInformalEmploymentType = (type: string): boolean => {
                const compact = type
                  .replace(/ي/g, 'ی')
                  .replace(/ك/g, 'ک')
                  .replace(/[\u200c\s\-–—_]+/g, '');
                return (
                  compact.includes('مدتموقت') ||
                  compact.includes('پیمانکاری') ||
                  compact.includes('مدتمعین')
                );
              };

              const formalRows = employmentTypeStats.filter(r => !isInformalEmploymentType(r.type));
              const informalRows = employmentTypeStats.filter(r => isInformalEmploymentType(r.type));
              const formalTotal = formalRows.reduce((s, r) => s + r.count, 0);
              const informalTotal = informalRows.reduce((s, r) => s + r.count, 0);
              const formalPct = occupiedCount > 0 ? Math.round((formalTotal / occupiedCount) * 100) : 0;
              const informalPct = occupiedCount > 0 ? Math.round((informalTotal / occupiedCount) * 100) : 0;

              return (
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100/90 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                      <th className="py-2.5 px-3">ردیف</th>
                      <th className="py-2.5 px-3">رابطه استخدامی</th>
                      <th className="py-2.5 px-3 text-center">تعداد شاغلین</th>
                      <th className="py-2.5 px-3 text-center">درصد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {/* بخش رسمی */}
                    <tr className="bg-teal-50/80 border-b border-teal-100">
                      <td colSpan={2} className="py-2 px-3 font-extrabold text-teal-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-teal-600 shrink-0" />
                          <span>بخش رسمی</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center font-vazir-fd font-extrabold text-teal-900">
                        {toPersianDigits(formalTotal)}
                      </td>
                      <td className="py-2 px-3 text-center font-vazir-fd">
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold bg-teal-100/90 text-teal-900 border border-teal-200/80">
                          {toPersianDigits(formalPct)}٪
                        </span>
                      </td>
                    </tr>
                    {formalRows.map(({ type, count, percent }, idx) => (
                      <tr key={type} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-2.5 px-3 font-vazir-fd text-slate-400 w-10">
                          {toPersianDigits(idx + 1)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          {type}
                        </td>
                        <td className={`py-2.5 px-3 text-center font-vazir-fd font-bold ${count > 0 ? 'text-teal-700' : 'text-slate-400'}`}>
                          {toPersianDigits(count)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                            count > 0 ? 'bg-teal-50 text-teal-800 border border-teal-200/70' : 'bg-slate-100 text-slate-400'
                          }`}>
                            {toPersianDigits(percent)}٪
                          </span>
                        </td>
                      </tr>
                    ))}

                    {/* بخش غیر رسمی */}
                    <tr className="bg-amber-50/80 border-t border-b border-amber-100">
                      <td colSpan={2} className="py-2 px-3 font-extrabold text-amber-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                          <span>بخش غیر رسمی</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center font-vazir-fd font-extrabold text-amber-900">
                        {toPersianDigits(informalTotal)}
                      </td>
                      <td className="py-2 px-3 text-center font-vazir-fd">
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100/90 text-amber-900 border border-amber-200/80">
                          {toPersianDigits(informalPct)}٪
                        </span>
                      </td>
                    </tr>
                    {informalRows.map(({ type, count, percent }, idx) => (
                      <tr key={type} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-2.5 px-3 font-vazir-fd text-slate-400 w-10">
                          {toPersianDigits(idx + 1)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          {type}
                        </td>
                        <td className={`py-2.5 px-3 text-center font-vazir-fd font-bold ${count > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                          {toPersianDigits(count)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                            count > 0 ? 'bg-amber-50 text-amber-800 border border-amber-200/70' : 'bg-slate-100 text-slate-400'
                          }`}>
                            {toPersianDigits(percent)}٪
                          </span>
                        </td>
                      </tr>
                    ))}

                    {missingEmploymentTypeCount > 0 && (
                      <tr className="bg-slate-50/70 hover:bg-slate-100/70 transition-colors border-t border-slate-200">
                        <td className="py-2.5 px-3 font-vazir-fd text-slate-400 w-10">—</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-500">
                          {MISSING_DATA_LABEL}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd font-bold text-slate-600">
                          {toPersianDigits(missingEmploymentTypeCount)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd">
                          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600">
                            {toPersianDigits(occupiedCount > 0 ? Math.round((missingEmploymentTypeCount / occupiedCount) * 100) : 0)}٪
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                      <td colSpan={2} className="py-2.5 px-3">جمع کل شاغلین</td>
                      <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-900">
                        {toPersianDigits(occupiedCount)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-700">
                        {occupiedCount > 0 ? '۱۰۰٪' : '۰٪'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              );
            })()}
          </div>
        </div>

        {/* 3. Education levels required: Base & Alternative */}
        <div
          ref={setCardExportRef('degrees')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('degrees')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('degrees');
            }
          }}
          className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm space-y-3 cursor-pointer hover:shadow-md hover:border-purple-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-purple-600 shrink-0" />
              <span>توزیع سمتهای سازمانی به تفکیک مقطع تحصیلی مبنا و جایگزین:</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-purple-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <ExportActionsMenu
                title="توزیع سمت‌های سازمانی به تفکیک مقطع تحصیلی مبنا و جایگزین"
                getTargetElement={() => cardExportRefs.current.degrees || null}
                hasExcel
                excelData={{
                  headers: ['نوع مقطع', 'مقطع تحصیلی', 'تعداد سمت'],
                  rows: [
                    ...degreeCounts.map(d => ['مقطع مبنا', d.degree, toPersianDigits(d.count)]),
                    ...altDegreeCounts.map(d => ['مقطع جایگزین', d.degree, toPersianDigits(d.count)])
                  ]
                }}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {/* ۱. مقطع تحصیلی مبنا */}
          <div>
            <div className="text-[11px] font-bold text-slate-700 mb-2 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-600" />
              <span>تفکیک بر اساس «مقطع تحصیلی مبنا»:</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {degreeCounts.map(({ degree, count }) => (
                <div key={degree} className="p-2 rounded-xl bg-purple-50/60 border border-purple-100 text-center">
                  <div className="text-[11px] text-purple-950 font-bold truncate">{degree}</div>
                  <div className="text-base font-bold font-mono text-purple-800 mt-0.5">
                    {toPersianDigits(count)}
                  </div>
                  <div className="text-[10px] text-purple-600">سمت سازمانی</div>
                </div>
              ))}
            </div>
          </div>

          {/* ۲. مقطع تحصیلی جایگزین */}
          <div className="pt-3 border-t border-slate-100">
            <div className="text-[11px] font-bold text-slate-700 mb-2 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-600" />
              <span>تفکیک بر اساس «مقطع تحصیلی جایگزین»:</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
              {altDegreeCounts.map(({ degree, count }) => (
                <div key={degree} className={`p-2 rounded-xl text-center border ${
                  degree === 'فاقد جایگزین' ? 'bg-slate-50 border-slate-200' : 'bg-indigo-50/70 border-indigo-100'
                }`}>
                  <div className={`text-[11px] font-semibold truncate ${degree === 'فاقد جایگزین' ? 'text-slate-600' : 'text-indigo-950'}`}>{degree}</div>
                  <div className={`text-sm font-bold font-mono mt-0.5 ${degree === 'فاقد جایگزین' ? 'text-slate-700' : 'text-indigo-800'}`}>
                    {toPersianDigits(count)}
                  </div>
                  <div className="text-[9px] text-slate-400">سمت</div>
                </div>
              ))}
            </div>
          </div>

          {!isUsingRealData ? (
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
              بیشترین تمرکز نیازهای تخصصی در مقاطع تحصیلی مبنای کارشناسی و کارشناسی ارشد مهندسی نفت، شیمی، مکانیک، متالورژی و ایمنی فرآیند (HSE) در مناطق عملیاتی جنوب و سکوهای خلیج فارس می‌باشد و مدارک جایگزین با اعمال سوابق شغلی معتبر ارزیابی می‌گردد.
            </div>
          ) : (missingBaseDegreeCount > 0 || missingAltDegreeCount > 0) ? (
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 leading-relaxed flex flex-wrap items-center gap-3">
              {missingBaseDegreeCount > 0 && (
                <span>مقطع مبنا {MISSING_DATA_LABEL}: <strong className="font-vazir-fd">{toPersianDigits(missingBaseDegreeCount)}</strong> سمت</span>
              )}
              {missingAltDegreeCount > 0 && (
                <span>مقطع جایگزین {MISSING_DATA_LABEL}: <strong className="font-vazir-fd">{toPersianDigits(missingAltDegreeCount)}</strong> سمت</span>
              )}
            </div>
          ) : null}
        </div>

        {/* 8. Post Types Breakdown (Interactive Pie Chart) — stacked under Degrees */}
        <div
          ref={setCardExportRef('post_types')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('post_types')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('post_types');
            }
          }}
          className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm space-y-3 cursor-pointer hover:shadow-md hover:border-purple-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Tag className="w-4 h-4 text-purple-600 shrink-0" />
                <span>توزیع سمتهای سازمانی براساس نوع سمت (کد سمت):</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-purple-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd bg-purple-50 text-purple-800 px-2.5 py-0.5 rounded-lg border border-purple-200 font-semibold">
                {toPersianDigits(postTypeStats.length)} گروه کد دارای سمت
              </span>
              <ExportActionsMenu
                title="توزیع سمت‌های سازمانی براساس نوع سمت (کد سمت)"
                getTargetElement={() => cardExportRefs.current.post_types || null}
                preferChart
                chartLegend={postTypeStats.map(item => ({
                  label: item.label || item.name || item.code,
                  value: `${toPersianDigits(item.count)} سمت`,
                  color: item.color
                }))}
                hasExcel={postTypeStats.length > 0}
                excelData={{
                  headers: ['کد سمت', 'شرح / عنوان', 'تعداد سمت', 'سهم (٪)'],
                  rows: postTypeStats.map(item => [
                    item.code,
                    item.label || item.name || '',
                    toPersianDigits(item.count),
                    `${toPersianDigits(totalPostTypePositions > 0 ? Math.round((item.count / totalPostTypePositions) * 1000) / 10 : 0)}٪`
                  ])
                }}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {totalPostTypePositions === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              هیچ سمتی برای نمایش توزیع کد سمت در این محدوده ثبت نشده است.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3.5">
              {/* Interactive SVG Pie Chart */}
              <div className="flex flex-col items-center justify-center shrink-0 space-y-2">
                {(() => {
                  const cx = 130;
                  const cy = 130;
                  const radius = 92;
                  let cumulativePct = 0;

                  const activeItem = activePostTypeSlice
                    ? postTypeStats.find(item => item.code === activePostTypeSlice) || null
                    : null;
                  const activeItemPctText = activeItem
                    ? formatPostTypePercentText(activeItem.count, totalPostTypePositions)
                    : '۰٪';

                  const slices = postTypeStats.map((item) => {
                    const exactPct = (item.count / totalPostTypePositions) * 100;
                    const startAngle = (cumulativePct / 100) * 2 * Math.PI - Math.PI / 2;
                    const endAngle = ((cumulativePct + exactPct) / 100) * 2 * Math.PI - Math.PI / 2;
                    const midAngle = (startAngle + endAngle) / 2;
                    cumulativePct += exactPct;
                    return {
                      ...item,
                      exactPct,
                      displayPct: Math.round(exactPct),
                      startAngle,
                      endAngle,
                      midAngle
                    };
                  });

                  return (
                    <>
                      <svg
                        viewBox="0 0 260 260"
                        className="w-44 h-44 sm:w-48 sm:h-48 drop-shadow-xs overflow-visible"
                        aria-label="نمودار دایره‌ای توزیع سمت‌های سازمانی بر اساس کد سمت"
                      >
                        {slices.map((slice) => {
                          const isHighlighted = activePostTypeSlice === slice.code;
                          const isDimmed = activePostTypeSlice !== null && !isHighlighted;
                          const isFullCircle = slice.exactPct >= 99.99;

                          if (isFullCircle) {
                            return (
                              <g
                                key={slice.code}
                                className="cursor-pointer transition-opacity duration-200"
                                style={{ opacity: isDimmed ? 0.35 : 1 }}
                                onMouseEnter={() => setActivePostTypeSlice(slice.code)}
                                onMouseLeave={() => setActivePostTypeSlice(null)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActivePostTypeSlice(prev => (prev === slice.code ? null : slice.code));
                                }}
                              >
                                <circle cx={cx} cy={cy} r={radius} fill={slice.color} stroke="#ffffff" strokeWidth="1.5">
                                  <title>{`${slice.label}: ${toPersianDigits(slice.count)} سمت (۱۰۰٪)`}</title>
                                </circle>
                                <text
                                  x={cx}
                                  y={cy}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  fill="#ffffff"
                                  fontSize="14"
                                  fontWeight="800"
                                  className="pointer-events-none select-none font-vazir-fd"
                                >
                                  ۱۰۰٪
                                </text>
                              </g>
                            );
                          }

                          const x1 = cx + radius * Math.cos(slice.startAngle);
                          const y1 = cy + radius * Math.sin(slice.startAngle);
                          const x2 = cx + radius * Math.cos(slice.endAngle);
                          const y2 = cy + radius * Math.sin(slice.endAngle);
                          const largeArc = slice.exactPct > 50 ? 1 : 0;
                          const d = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;

                          const isSmallSlice = slice.exactPct < 5.5;
                          const insideRadius = slice.exactPct >= 14 ? radius * 0.58 : radius * 0.68;
                          const lx = cx + insideRadius * Math.cos(slice.midAngle);
                          const ly = cy + insideRadius * Math.sin(slice.midAngle);

                          const lineStartX = cx + (radius - 2) * Math.cos(slice.midAngle);
                          const lineStartY = cy + (radius - 2) * Math.sin(slice.midAngle);
                          const lineEndX = cx + (radius + 8) * Math.cos(slice.midAngle);
                          const lineEndY = cy + (radius + 8) * Math.sin(slice.midAngle);
                          const outerLabelX = cx + (radius + 19) * Math.cos(slice.midAngle);
                          const outerLabelY = cy + (radius + 19) * Math.sin(slice.midAngle);

                          return (
                            <g
                              key={slice.code}
                              className="cursor-pointer transition-all duration-200"
                              style={{
                                opacity: isDimmed ? 0.35 : 1,
                                transform: isHighlighted ? `translate(${Math.cos(slice.midAngle) * 4}px, ${Math.sin(slice.midAngle) * 4}px)` : undefined
                              }}
                              onMouseEnter={() => setActivePostTypeSlice(slice.code)}
                              onMouseLeave={() => setActivePostTypeSlice(null)}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActivePostTypeSlice(prev => (prev === slice.code ? null : slice.code));
                              }}
                            >
                              <path d={d} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round">
                                <title>{`${slice.label}: ${toPersianDigits(slice.count)} سمت (${formatPostTypePercentText(slice.count, totalPostTypePositions)})`}</title>
                              </path>

                              {!isSmallSlice ? (
                                <text
                                  x={lx}
                                  y={ly}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  fill="#ffffff"
                                  fontSize={slice.exactPct >= 12 ? '11.5' : '9.5'}
                                  fontWeight="800"
                                  stroke="rgba(15,23,42,0.45)"
                                  strokeWidth="2.5"
                                  paintOrder="stroke"
                                  className="pointer-events-none select-none font-vazir-fd"
                                >
                                  {toPersianDigits(slice.displayPct)}٪
                                </text>
                              ) : slice.exactPct >= 2 ? (
                                <>
                                  <line
                                    x1={lineStartX}
                                    y1={lineStartY}
                                    x2={lineEndX}
                                    y2={lineEndY}
                                    stroke={slice.color}
                                    strokeWidth="1.2"
                                    className="pointer-events-none"
                                  />
                                  <text
                                    x={outerLabelX}
                                    y={outerLabelY}
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    fill={slice.color}
                                    fontSize="9"
                                    fontWeight="800"
                                    className="pointer-events-none select-none font-vazir-fd"
                                  >
                                    {toPersianDigits(slice.displayPct)}٪
                                  </text>
                                </>
                              ) : null}
                            </g>
                          );
                        })}
                      </svg>

                      <div className="w-56 text-center px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 min-h-[44px] flex flex-col justify-center">
                        {activeItem ? (
                          <>
                            <span className="text-[11px] font-bold text-slate-800 truncate" title={activeItem.label}>
                              {activeItem.label}
                            </span>
                            <span className="text-[11px] font-vazir-fd font-bold text-purple-700">
                              {toPersianDigits(activeItem.count)} سمت ({activeItemPctText})
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[10px] text-slate-500">مجموع سمت‌های دسته‌بندی شده</span>
                            <span className="text-xs font-vazir-fd font-bold text-slate-800">
                              {toPersianDigits(totalPostTypePositions)} سمت (۱۰۰٪)
                            </span>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Color-Coded Legend */}
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-1.5">
                {postTypeStats.map(({ code, name, count, label, color }) => {
                  const percentText = formatPostTypePercentText(count, totalPostTypePositions);
                  const isHighlighted = activePostTypeSlice === code;
                  const isNumeric = code !== 'NONE' && isNumericPostTypeCode(code);
                  return (
                    <div
                      key={code}
                      title={label}
                      onMouseEnter={() => setActivePostTypeSlice(code)}
                      onMouseLeave={() => setActivePostTypeSlice(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePostTypeSlice(prev => (prev === code ? null : code));
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer transition-all ${
                        isHighlighted
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-200/70 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        {code === 'NONE' ? (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              isHighlighted
                                ? 'bg-slate-800 text-slate-200'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            فاقد کد
                          </span>
                        ) : isNumeric ? (
                          <>
                            <span
                              className={`font-vazir-fd text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                isHighlighted
                                  ? 'bg-slate-800 text-purple-300'
                                  : 'bg-purple-100 text-purple-900'
                              }`}
                            >
                              کد {toPersianDigits(code)}
                            </span>
                            {name ? (
                              <span className="truncate font-semibold text-[11px]" title={label}>
                                {name}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="truncate font-semibold text-[11px]" title={label}>
                            {name && name !== code ? `${code} - ${name}` : code}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0 font-vazir-fd font-bold text-[11px]">
                        <span className={isHighlighted ? 'text-amber-300' : 'text-purple-700'}>
                          {toPersianDigits(count)}
                        </span>
                        <span className={`text-[10px] font-medium ${isHighlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                          ({percentText})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        </div>

        {/* 7A-2. Occupied Positions by Hiring Type (نوع استخدام) */}
        <div className="relative h-full">
        <div
          ref={setCardExportRef('hiring_type')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('hiring_type')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('hiring_type');
            }
          }}
          className="lg:absolute lg:inset-x-0 lg:top-0 lg:max-h-full bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm space-y-3 cursor-pointer hover:shadow-md hover:border-sky-400 transition-all group text-right flex flex-col overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-sky-600 shrink-0" />
              <span>توزیع شاغلین به تفکیک نوع استخدام:</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-sky-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                {toPersianDigits(occupiedCount)} شاغل
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین به تفکیک نوع استخدام"
                getTargetElement={() => cardExportRefs.current.hiring_type || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white flex-1 min-h-0 overflow-y-auto overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <th className="py-2.5 px-3">ردیف</th>
                  <th className="py-2.5 px-3">نوع استخدام</th>
                  <th className="py-2.5 px-3 text-center">تعداد شاغلین</th>
                  <th className="py-2.5 px-3 text-center">درصد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {hiringTypeStats.map(({ type, count, percent }, idx) => (
                  <tr key={type} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-2 px-3 font-vazir-fd text-slate-400 w-10">
                      {toPersianDigits(idx + 1)}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-800">
                      {type}
                    </td>
                    <td className={`py-2 px-3 text-center font-vazir-fd font-bold ${count > 0 ? 'text-sky-700' : 'text-slate-400'}`}>
                      {toPersianDigits(count)}
                    </td>
                    <td className="py-2 px-3 text-center font-vazir-fd">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                        count > 0 ? 'bg-sky-50 text-sky-800 border border-sky-200/70' : 'bg-slate-100 text-slate-400'
                      }`}>
                        {toPersianDigits(percent)}٪
                      </span>
                    </td>
                  </tr>
                ))}
                {missingHiringTypeCount > 0 && (
                  <tr className="bg-slate-50/70 hover:bg-slate-100/70 transition-colors">
                    <td className="py-2 px-3 font-vazir-fd text-slate-400 w-10">
                      {toPersianDigits(hiringTypeStats.length + 1)}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-500">
                      {MISSING_DATA_LABEL}
                    </td>
                    <td className="py-2 px-3 text-center font-vazir-fd font-bold text-slate-600">
                      {toPersianDigits(missingHiringTypeCount)}
                    </td>
                    <td className="py-2 px-3 text-center font-vazir-fd">
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600">
                        {toPersianDigits(occupiedCount > 0 ? Math.round((missingHiringTypeCount / occupiedCount) * 100) : 0)}٪
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 z-10">
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                  <td colSpan={2} className="py-2.5 px-3">جمع کل شاغلین</td>
                  <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-900">
                    {toPersianDigits(occupiedCount)}
                  </td>
                  <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-700">
                    {occupiedCount > 0 ? '۱۰۰٪' : '۰٪'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        </div>
          </>
        )}

        {activeDashboardTab === 'retirement' && (
          <>
        {/* CARD: Past 10 Years Retirements (1394 to 1404) by Job Family */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('retirement_past_10_years')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('retirement_past_10_years');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-indigo-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>آمار بازنشستگان ۱۰ سال گذشته (جدول تقاطعی / محوری):</span>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <input
                ref={pastRetFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handlePastRetFileChange}
                onClick={(e) => e.stopPropagation()}
                className="hidden"
              />
              <button
                type="button"
                disabled={isPastRetUploading}
                onClick={(e) => {
                  e.stopPropagation();
                  pastRetFileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
                title="بارگذاری فایل اکسل یا CSV بازنشستگان ۱۰ سال گذشته (۱۳۹۴ تا ۱۴۰۴)"
              >
                <Upload className="w-3 h-3 shrink-0" />
                <span>
                  {isPastRetUploading
                    ? 'در حال خواندن...'
                    : pastRetMeta
                    ? 'جایگزینی فایل اکسل'
                    : 'بارگذاری فایل اکسل'}
                </span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  downloadPastRetirementsTemplate();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 transition-colors cursor-pointer"
                title="دانلود قالب استاندارد اکسل (سطری و ماتریسی)"
              >
                <Download className="w-3 h-3 shrink-0" />
                <span>قالب اکسل</span>
              </button>
              {pastRetMeta && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClearPastRetFile();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                  title="حذف فایل بارگذاری‌شده بازنشستگان ۱۰ سال گذشته"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>حذف</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                {isUsingRealData && past10YearsRetirementMatrix.grandTotal === 0
                  ? MISSING_DATA_LABEL
                  : `${toPersianDigits(past10YearsRetirementMatrix.grandTotal)} نفر (۱۳۹۴ تا ۱۴۰۴)`}
              </span>
            </div>
          </div>

          {pastRetUploadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{pastRetUploadError}</span>
            </div>
          )}

          {pastRetMeta && pastRetWarnings.length > 0 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900"
            >
              {pastRetWarnings.join(' · ')}
            </div>
          )}

          {pastRetMeta?.diagnostics && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-3 py-2 text-[11px] text-indigo-950 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-vazir-fd"
            >
              {hasPastRetRawFile &&
              pastRetLastFileRef.current &&
              pastRetMeta.diagnostics.availableHeaders?.length > 0 ? (
                <label className="inline-flex items-center gap-1">
                  <span>ستون تاریخ:</span>
                  <select
                    value={pastRetMeta.diagnostics.matchedDateHeader}
                    onChange={(e) => {
                      const f = pastRetLastFileRef.current;
                      if (!f) return;
                      void runParsePastRetFile(
                        f,
                        buildCurrentPastRetOverrides({ overrideDateHeader: e.target.value })
                      );
                    }}
                    className="bg-white border border-indigo-200 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {pastRetMeta.diagnostics.availableHeaders.map(h => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>
                  ستون مبنا: <strong>«{pastRetMeta.diagnostics.matchedDateHeader}»</strong>
                </span>
              )}

              {hasPastRetRawFile &&
              pastRetLastFileRef.current &&
              pastRetMeta.diagnostics.availableHeaders?.length > 0 ? (
                <label className="inline-flex items-center gap-1">
                  <span>شمارش:</span>
                  <select
                    value={
                      pastRetMeta.diagnostics.matchedCountHeader === 'هر ردیف = ۱ نفر'
                        ? 'one_per_row'
                        : pastRetMeta.diagnostics.matchedCountHeader
                    }
                    onChange={(e) => {
                      const f = pastRetLastFileRef.current;
                      if (!f) return;
                      void runParsePastRetFile(
                        f,
                        buildCurrentPastRetOverrides({ overrideCountMode: e.target.value })
                      );
                    }}
                    className="bg-white border border-indigo-200 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="one_per_row">هر ردیف = ۱ نفر</option>
                    {pastRetMeta.diagnostics.availableHeaders.map(h => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>
                  شمارش: <strong>{pastRetMeta.diagnostics.matchedCountHeader}</strong>
                </span>
              )}

              {hasPastRetRawFile &&
              pastRetLastFileRef.current &&
              pastRetMeta.diagnostics.availableHeaders?.length > 0 ? (
                <>
                  <label className="inline-flex items-center gap-1">
                    <span>جنسیت:</span>
                    <select
                      value={pastRetMeta.diagnostics.matchedGenderHeader || '__none__'}
                      onChange={(e) => {
                        const f = pastRetLastFileRef.current;
                        if (!f) return;
                        void runParsePastRetFile(
                          f,
                          buildCurrentPastRetOverrides({ overrideGenderHeader: e.target.value })
                        );
                      }}
                      className="bg-white border border-indigo-200 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="__none__">— انتخاب نشده —</option>
                      {pastRetMeta.diagnostics.availableHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>مقطع تحصیلی:</span>
                    <select
                      value={pastRetMeta.diagnostics.matchedDegreeHeader || '__none__'}
                      onChange={(e) => {
                        const f = pastRetLastFileRef.current;
                        if (!f) return;
                        void runParsePastRetFile(
                          f,
                          buildCurrentPastRetOverrides({ overrideDegreeHeader: e.target.value })
                        );
                      }}
                      className="bg-white border border-indigo-200 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="__none__">— انتخاب نشده —</option>
                      {pastRetMeta.diagnostics.availableHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>پایه شخصی:</span>
                    <select
                      value={pastRetMeta.diagnostics.matchedPersonalGradeHeader || '__none__'}
                      onChange={(e) => {
                        const f = pastRetLastFileRef.current;
                        if (!f) return;
                        void runParsePastRetFile(
                          f,
                          buildCurrentPastRetOverrides({ overridePersonalGradeHeader: e.target.value })
                        );
                      }}
                      className="bg-white border border-indigo-200 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="__none__">— انتخاب نشده —</option>
                      {pastRetMeta.diagnostics.availableHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  {pastRetMeta.diagnostics.matchedGenderHeader && (
                    <span className="text-indigo-800">
                      جنسیت: <strong>«{pastRetMeta.diagnostics.matchedGenderHeader}»</strong>
                    </span>
                  )}
                  {pastRetMeta.diagnostics.matchedDegreeHeader && (
                    <span className="text-indigo-800">
                      مقطع تحصیلی: <strong>«{pastRetMeta.diagnostics.matchedDegreeHeader}»</strong>
                    </span>
                  )}
                  {pastRetMeta.diagnostics.matchedPersonalGradeHeader && (
                    <span className="text-indigo-800">
                      پایه شخصی: <strong>«{pastRetMeta.diagnostics.matchedPersonalGradeHeader}»</strong>
                    </span>
                  )}
                </>
              )}

              <span>
                ردیف‌ها:{' '}
                <strong>{toPersianDigits(pastRetMeta.diagnostics.matchedRows)}</strong> از{' '}
                <strong>{toPersianDigits(pastRetMeta.diagnostics.totalDataRows)}</strong>
              </span>

              {typeof pastRetMeta.diagnostics.totalRetiredParsed === 'number' &&
                pastRetMeta.diagnostics.totalRetiredParsed !== past10YearsRetirementMatrix.grandTotal && (
                  <span className="text-amber-800 font-bold">
                    استخراج‌شده از فایل: {toPersianDigits(pastRetMeta.diagnostics.totalRetiredParsed)} نفر (نمایش بر اساس محدوده دسترسی: {toPersianDigits(past10YearsRetirementMatrix.grandTotal)})
                  </span>
                )}

              {pastRetMeta.diagnostics.skippedOutOfRange > 0 && (
                <span className="text-amber-800">
                  خارج از بازه ۱۳۹۴-۱۴۰۴:{' '}
                  <strong>{toPersianDigits(pastRetMeta.diagnostics.skippedOutOfRange)}</strong>
                </span>
              )}
              {pastRetMeta.diagnostics.skippedUnparsedDate > 0 && (
                <span className="text-rose-800">
                  تاریخ نامعتبر:{' '}
                  <strong>{toPersianDigits(pastRetMeta.diagnostics.skippedUnparsedDate)}</strong>
                </span>
              )}
              {pastRetMeta.diagnostics.skippedEmptyDate > 0 && (
                <span className="text-slate-600">
                  بدون تاریخ:{' '}
                  <strong>{toPersianDigits(pastRetMeta.diagnostics.skippedEmptyDate)}</strong>
                </span>
              )}
              {pastRetMeta.diagnostics.skippedZeroCount > 0 && (
                <span className="text-rose-800">
                  شمارش صفر:{' '}
                  <strong>{toPersianDigits(pastRetMeta.diagnostics.skippedZeroCount)}</strong>
                </span>
              )}
            </div>
          )}

          <PastRetirementsPivotMatrix
            records={scopedPastRetirements}
            emptyMessage={
              isUsingRealData
                ? 'فایلی برای این بخش بارگذاری نشده است؛ از دکمه «بارگذاری فایل اکسل» یا «قالب اکسل» در بالای کارت استفاده کنید.'
                : 'بازنشسته‌ای در بازه سال‌های ۱۳۹۴ تا ۱۴۰۴ در این محدوده ثبت نشده است.'
            }
          />

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2 flex-wrap">
            <span>
              {pastRetMeta
                ? `منبع داده: ${pastRetMeta.fileName} (محاسبه‌شده از ستون تاریخ/سال بازنشستگی) — برای مشاهده تفکیک شرکت‌ها کلیک کنید.`
                : isCompanyScoped
                ? 'برای مشاهده تفکیک همین اطلاعات در شرکت‌های فرعی و تابعه کلیک کنید.'
                : 'برای مشاهده تفکیک همین اطلاعات به تفکیک هر شرکت اصلی و شرکت‌های فرعی کلیک کنید.'}
            </span>
            <span className="font-bold text-indigo-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>

        {/* NEW CARD: Retirement within 10 Years (Long-term plans) */}
        <div
          ref={setCardExportRef('retirement_10_years')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('retirement_10_years')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('retirement_10_years');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-blue-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <span>آمار بازنشستگان ۱۰ سال آینده به تفکیک خانواده شغلی و پایه سمت (تا ۳ سال آینده نیازمند برنامه های کوتاه مدت، تا ۵ سال آینده نیازمند برنامه های میان مدت، تا ۱۰ سال آینده نیازمند برنامه های بلند مدت):</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-blue-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-200 font-bold">
                {toPersianDigits(retirement10YearsMatrix.grandTotal)} نفر تا ۱۰ سال آینده
              </span>
              <ExportActionsMenu
                title="آمار بازنشستگان ۱۰ سال آینده به تفکیک خانواده شغلی"
                getTargetElement={() => cardExportRefs.current.retirement_10_years || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {renderRetirementYearMatrix(
            retirement10YearsMatrix,
            'blue',
            'جمع کل بازنشستگان ۱۰ سال آینده',
            'شاغلی با موعد بازنشستگی تا ۱۰ سال آینده در این محدوده ثبت نشده است.'
          )}

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              {isCompanyScoped
                ? 'برای مشاهده تفکیک همین اطلاعات در شرکت‌های فرعی و تابعه کلیک کنید.'
                : 'برای مشاهده تفکیک همین اطلاعات به تفکیک هر شرکت اصلی و شرکت‌های فرعی کلیک کنید.'}
            </span>
            <span className="font-bold text-blue-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>
          </>
        )}

        {activeDashboardTab === 'positions_occupants' && (
          <>
        {/* 4 & 5 stacked vertically in one column paired with 7B (Grades) */}
        <div className="flex flex-col gap-5 h-full">
          {/* 4. Operational condition (Offshore & Rotational) */}
          <div
            ref={setCardExportRef('work_conditions')}
            data-export-managed="true"
            role="button"
            tabIndex={0}
            onClick={() => openSectionModal('work_conditions')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openSectionModal('work_conditions');
              }
            }}
            className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-amber-400 transition-all group text-right flex-1 flex flex-col"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Compass className="w-4 h-4 text-amber-600" />
                <span>توزیع سمت های سازمانی بر اساس شرایط کاری:</span>
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 opacity-75 group-hover:opacity-100 font-medium">
                  <Maximize2 className="w-3 h-3" />
                  <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
                </span>
                <ExportActionsMenu
                  title="توزیع سمت‌های سازمانی بر اساس شرایط کاری"
                  getTargetElement={() => cardExportRefs.current.work_conditions || null}
                  hasExcel
                  excelData={{
                    headers: ['شرایط کاری', 'تعداد سمت'],
                    rows: [
                      ['فقط اقماری (غیرنوبتکار)', toPersianDigits(rotationalOnlyCount)],
                      ['فقط نوبتکار (غیراقماری)', toPersianDigits(shiftWorkOnlyCount)],
                      ['همزمان اقماری و نوبتکار', toPersianDigits(bothRotShiftCount)],
                      ['ساکن (عادی)', toPersianDigits(residentCount)]
                    ]
                  }}
                  size="xs"
                  variant="light"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 flex-1">
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-center flex flex-col justify-center">
                <div className="text-xs font-semibold text-blue-900">فقط اقماری (غیرنوبتکار)</div>
                <div className="text-2xl font-bold font-mono text-blue-800 mt-1">
                  {toPersianDigits(rotationalOnlyCount)}
                </div>
                <div className="text-[10px] text-blue-600 mt-0.5">
                  {toPersianDigits(Math.round((rotationalOnlyCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                </div>
              </div>

              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-center flex flex-col justify-center">
                <div className="text-xs font-semibold text-amber-900">فقط نوبتکار (غیراقماری)</div>
                <div className="text-2xl font-bold font-mono text-amber-800 mt-1">
                  {toPersianDigits(shiftWorkOnlyCount)}
                </div>
                <div className="text-[10px] text-amber-700 mt-0.5">
                  {toPersianDigits(Math.round((shiftWorkOnlyCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                </div>
              </div>

              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-center flex flex-col justify-center">
                <div className="text-xs font-semibold text-indigo-900">اقماری و نوبتکار (همزمان)</div>
                <div className="text-2xl font-bold font-mono text-indigo-800 mt-1">
                  {toPersianDigits(bothRotShiftCount)}
                </div>
                <div className="text-[10px] text-indigo-700 mt-0.5">
                  {toPersianDigits(Math.round((bothRotShiftCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                </div>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-center flex flex-col justify-center">
                <div className="text-xs font-semibold text-emerald-900">ساکن (غیراقماری و غیرنوبتکار)</div>
                <div className="text-2xl font-bold font-mono text-emerald-800 mt-1">
                  {toPersianDigits(residentCount)}
                </div>
                <div className="text-[10px] text-emerald-700 mt-0.5">
                  {toPersianDigits(Math.round((residentCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 space-y-0.5">
              <div>
                جمع چهار گروه بالا: <span className="font-bold text-slate-700 font-vazir-fd">{toPersianDigits(rotationalOnlyCount + shiftWorkOnlyCount + bothRotShiftCount + residentCount)}</span> از <span className="font-bold text-slate-700 font-vazir-fd">{toPersianDigits(dashboardPositions.length)}</span> سمت (بدون همپوشانی).
              </div>
              <div className="text-[10px] text-slate-500">
                مجموع کل اقماری (با احتساب همزمان): <span className="font-semibold text-blue-700 font-vazir-fd">{toPersianDigits(rotationalCount)}</span> | مجموع کل نوبتکار (با احتساب همزمان): <span className="font-semibold text-amber-700 font-vazir-fd">{toPersianDigits(shiftWorkCount)}</span>
              </div>
            </div>
          </div>

          {/* 5. Gender Distribution (All Positions & All Occupants) */}
          <div
            ref={setCardExportRef('gender')}
            data-export-managed="true"
            role="button"
            tabIndex={0}
            onClick={() => openSectionModal('gender')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openSectionModal('gender');
              }
            }}
            className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-purple-400 transition-all group text-right flex-1 flex flex-col"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-600" />
                <span>توزیع سمت ها به تفکیک جنسیت:</span>
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-[10px] text-purple-700 opacity-75 group-hover:opacity-100 font-medium">
                  <Maximize2 className="w-3 h-3" />
                  <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
                </span>
                <ExportActionsMenu
                  title="توزیع سمت‌ها و شاغلین به تفکیک جنسیت"
                  getTargetElement={() => cardExportRefs.current.gender || null}
                  hasExcel
                  excelData={{
                    headers: ['بخش', 'جنسیت', 'تعداد'],
                    rows: [
                      ['کلیه سمت‌های سازمان', 'مرد', toPersianDigits(maleCount)],
                      ['کلیه سمت‌های سازمان', 'زن', toPersianDigits(femaleCount)],
                      ['کلیه سمت‌های سازمان', 'زن یا مرد', toPersianDigits(anyGenderCount)],
                      ...(unspecifiedPosGenderCount > 0 ? [['کلیه سمت‌های سازمان', MISSING_DATA_LABEL, toPersianDigits(unspecifiedPosGenderCount)]] : []),
                      ['شاغلین فعلی', 'مرد', toPersianDigits(occupiedMaleCount)],
                      ['شاغلین فعلی', 'زن', toPersianDigits(occupiedFemaleCount)],
                      ...(occupiedUnspecifiedCount > 0 ? [['شاغلین فعلی', MISSING_DATA_LABEL, toPersianDigits(occupiedUnspecifiedCount)]] : [])
                    ]
                  }}
                  size="xs"
                  variant="light"
                />
              </div>
            </div>

            <div className="flex-1 flex flex-col justify-evenly gap-4">
              {/* ۱. کلیه سمت‌های سازمان */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-600" />
                    <span>تعداد سمت های سازمانی</span>
                  </span>
                  <span className="font-vazir-fd text-slate-500 font-semibold">
                    مجموع: {toPersianDigits(dashboardPositions.length)} سمت
                  </span>
                </div>

                <div className={`grid gap-2.5 ${unspecifiedPosGenderCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-center space-y-1">
                    <div className="text-xs font-semibold text-blue-900">مرد</div>
                    <div className="text-xl font-bold font-mono text-blue-800">
                      {toPersianDigits(maleCount)}
                    </div>
                    <div className="text-[10px] text-blue-600">
                      {toPersianDigits(Math.round((maleCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-1">
                    <div className="text-xs font-semibold text-rose-900">زن</div>
                    <div className="text-xl font-bold font-mono text-rose-800">
                      {toPersianDigits(femaleCount)}
                    </div>
                    <div className="text-[10px] text-rose-600">
                      {toPersianDigits(Math.round((femaleCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-1">
                    <div className="text-xs font-semibold text-emerald-900">زن یا مرد</div>
                    <div className="text-xl font-bold font-mono text-emerald-800">
                      {toPersianDigits(anyGenderCount)}
                    </div>
                    <div className="text-[10px] text-emerald-600">
                      {toPersianDigits(Math.round((anyGenderCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                    </div>
                  </div>

                  {unspecifiedPosGenderCount > 0 && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1">
                      <div className="text-[11px] font-semibold text-slate-600">{MISSING_DATA_LABEL}</div>
                      <div className="text-xl font-bold font-mono text-slate-700">
                        {toPersianDigits(unspecifiedPosGenderCount)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {toPersianDigits(Math.round((unspecifiedPosGenderCount / (dashboardPositions.length || 1)) * 100))}٪ از کل سمت‌ها
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ۲. کلیه شاغلین سمت‌های سازمانی */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-indigo-600" />
                    <span>تعداد شاغلین</span>
                  </span>
                  <span className="font-vazir-fd text-slate-500 font-semibold">
                    مجموع: {toPersianDigits(occupiedPositionsList.length)} شاغل
                  </span>
                </div>

                <div className={`grid gap-2.5 ${occupiedUnspecifiedCount > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-center space-y-1">
                    <div className="text-xs font-semibold text-sky-900">شاغلین مرد</div>
                    <div className="text-xl font-bold font-mono text-sky-800">
                      {toPersianDigits(occupiedMaleCount)}
                    </div>
                    <div className="text-[10px] text-sky-700">
                      {toPersianDigits(occupiedPositionsList.length > 0 ? Math.round((occupiedMaleCount / occupiedPositionsList.length) * 100) : 0)}٪ از کل شاغلین
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-pink-50 border border-pink-200 text-center space-y-1">
                    <div className="text-xs font-semibold text-pink-900">شاغلین زن</div>
                    <div className="text-xl font-bold font-mono text-pink-800">
                      {toPersianDigits(occupiedFemaleCount)}
                    </div>
                    <div className="text-[10px] text-pink-700">
                      {toPersianDigits(occupiedPositionsList.length > 0 ? Math.round((occupiedFemaleCount / occupiedPositionsList.length) * 100) : 0)}٪ از کل شاغلین
                    </div>
                  </div>

                  {occupiedUnspecifiedCount > 0 && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1">
                      <div className="text-xs font-semibold text-slate-700">{MISSING_DATA_LABEL}</div>
                      <div className="text-xl font-bold font-mono text-slate-800">
                        {toPersianDigits(occupiedUnspecifiedCount)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {toPersianDigits(occupiedPositionsList.length > 0 ? Math.round((occupiedUnspecifiedCount / occupiedPositionsList.length) * 100) : 0)}٪ از کل شاغلین
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 7B. Positions Breakdown by Grade */}
        <div
          ref={setCardExportRef('grades')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('grades')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('grades');
            }
          }}
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-indigo-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>توزیع سمتهای سازمانی به تفکیک پایه سمت و پایه شخصی شاغل:</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                {toPersianDigits(
                  gradeStats.filter(
                    g =>
                      g.gradeEn !== 'بدون پایه شخصی' &&
                      g.gradeEn !== NO_POSITION_GRADE_LABEL &&
                      g.gradeEn !== MISSING_DATA_LABEL &&
                      (g.gradeEn !== '01' || g.total > 0)
                  ).length
                )}{' '}
                پایه
                {gradeStats.some(g => g.gradeEn === NO_POSITION_GRADE_LABEL && g.total > 0) && ' + بدون پایه'}
              </span>
              <ExportActionsMenu
                title="توزیع سمت‌های سازمانی به تفکیک پایه سمت و پایه شخصی شاغل"
                getTargetElement={() => cardExportRefs.current.grades || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white flex-1">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-100/90 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <th className="py-2.5 px-3">پایه سمت</th>
                  <th className="py-2.5 px-3 text-center">تعداد کل سمت‌ها</th>
                  <th className="py-2.5 px-3 text-center text-emerald-800">سمت‌های دارای شاغل</th>
                  <th className="py-2.5 px-3 text-center text-rose-800">سمت‌های بلاتصدی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {gradeStats
                  .filter(
                    g =>
                      g.gradeEn !== 'بدون پایه شخصی' &&
                      (g.gradeEn !== '01' || g.total > 0)
                  )
                  .map(({ gradeEn, total, occupied, vacant }) => {
                    const isNoPosGrade = gradeEn === NO_POSITION_GRADE_LABEL || gradeEn === MISSING_DATA_LABEL;
                    return (
                      <tr
                        key={gradeEn}
                        className={`hover:bg-slate-50/90 transition-colors ${isNoPosGrade ? 'bg-slate-50/80 border-t border-slate-200' : ''}`}
                      >
                        <td className="py-1.5 px-3 font-bold text-slate-800 font-vazir-fd">
                          {isNoPosGrade ? (
                            <span className="inline-flex items-center gap-1.5 text-slate-700">
                              <span>{NO_POSITION_GRADE_LABEL}</span>
                            </span>
                          ) : `پایه ${formatPositionGrade(gradeEn)}`}
                        </td>
                      <td className={`py-1.5 px-3 text-center font-vazir-fd font-bold ${total > 0 ? 'text-slate-900' : 'text-slate-400 font-normal'}`}>
                        {toPersianDigits(total)}
                      </td>
                      <td className={`py-1.5 px-3 text-center font-vazir-fd font-semibold ${occupied > 0 ? 'text-emerald-700' : 'text-slate-400 font-normal'}`}>
                        {toPersianDigits(occupied)}
                      </td>
                      <td className={`py-1.5 px-3 text-center font-vazir-fd font-semibold ${vacant > 0 ? 'text-rose-600' : 'text-slate-400 font-normal'}`}>
                        {toPersianDigits(vacant)}
                      </td>
                      </tr>
                    );
                  })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                  <td className="py-2.5 px-3">جمع کل</td>
                  <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-900">
                    {toPersianDigits(gradeStats.reduce((sum, g) => sum + g.total, 0))}
                  </td>
                  <td className="py-2.5 px-3 text-center font-vazir-fd text-emerald-700">
                    {toPersianDigits(gradeStats.reduce((sum, g) => sum + g.occupied, 0))}
                  </td>
                  <td className="py-2.5 px-3 text-center font-vazir-fd text-rose-700">
                    {toPersianDigits(gradeStats.reduce((sum, g) => sum + g.vacant, 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div
            role="alert"
            className="rounded-xl border border-amber-300/90 bg-amber-50/85 p-3.5 text-right space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>هشدار وضعیت تطابق پایه شخصی شاغلین با پایه سمت</span>
              </div>
              <span className="text-[10px] font-vazir-fd text-amber-800 bg-amber-100/90 border border-amber-200 px-2 py-0.5 rounded-md font-semibold">
                از مجموع {toPersianDigits(alignmentSourceList.length)} شاغل ({toPersianDigits(officialPersonalCount)} دارای پایه شخصی)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-amber-200/80 px-3 py-2">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-slate-800">
                    تعداد افراد <span dir="ltr" className="font-sans text-emerald-700">Same Grade</span>
                  </span>
                  <span className="text-[10px] text-slate-500">پایه شخصی برابر با پایه سمت</span>
                </div>
                <div className="text-left shrink-0">
                  <span className="font-vazir-fd text-sm font-extrabold text-emerald-700">
                    {toPersianDigits(sameGradeCount)}
                  </span>
                  <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-rose-200/90 px-3 py-2">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-slate-800">
                    تعداد افراد <span dir="ltr" className="font-sans text-rose-700">Down Grade</span>
                  </span>
                  <span className="text-[10px] text-slate-500">پایه سمت پایین‌تر از پایه شخصی</span>
                </div>
                <div className="text-left shrink-0">
                  <span className="font-vazir-fd text-sm font-extrabold text-rose-700">
                    {toPersianDigits(downGradeCount)}
                  </span>
                  <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-slate-200 px-3 py-2">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-amber-900">
                    بدون پایه شخصی
                  </span>
                  <span className="text-[10px] text-slate-500">پیمانی، مدت معین و غیررسمی</span>
                </div>
                <div className="text-left shrink-0">
                  <span className="font-vazir-fd text-sm font-extrabold text-amber-700">
                    {toPersianDigits(noPersonalGradeCount)}
                  </span>
                  <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 7C. Cross Matrix: Position Grade (Columns) vs Personal Grade (Rows) */}
        <div className="lg:col-span-2">
          <GradeCrossMatrix
            positions={dashboardPositions}
            isUsingRealData={isUsingRealData}
            onSelectPosition={pos => setDetailModalPosition(pos)}
          />
        </div>
          </>
        )}

        {activeDashboardTab === 'retirement' && (
          <>
        {/* NEW CARD: Occupants with Retirement Deferral Authorization */}
        <div
          ref={setCardExportRef('retirement_deferrals')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('retirement_deferrals')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('retirement_deferrals');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-amber-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>شاغلین دارای مجوز تعویق بازنشستگی</span>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <ExportActionsMenu
                title="شاغلین دارای مجوز تعویق بازنشستگی"
                getTargetElement={() => cardExportRefs.current.retirement_deferrals || null}
                hasExcel
                size="xs"
                variant="light"
              />
              <input
                ref={deferralFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv"
                onChange={handleDeferralFileChange}
                onClick={(e) => e.stopPropagation()}
                className="hidden"
              />
              <button
                type="button"
                disabled={isDeferralUploading}
                onClick={(e) => {
                  e.stopPropagation();
                  deferralFileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
                title="بارگذاری فایل مستقل تعویق بازنشستگی (فقط برای همین بخش)"
              >
                <Upload className="w-3 h-3 shrink-0" />
                <span>{isDeferralUploading ? 'در حال خواندن...' : 'بارگذاری فایل تعویق بازنشستگی'}</span>
              </button>
              {useImportedDeferrals && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleClearDeferralFile();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                  title="حذف فایل بارگذاری‌شده و بازگشت به حالت قبل"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>حذف فایل</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-bold">
                {retirementDeferralSummary.hasPersonnelCodes
                  ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر یکتا (${toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد)`
                  : `${toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد دارای مجوز تعویق`}
              </span>
            </div>
          </div>

          {deferralUploadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{deferralUploadError}</span>
            </div>
          )}

          {useImportedDeferrals && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-medium text-emerald-800 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                منبع داده‌های این جدول: فایل مستقل{' '}
                <strong className="font-bold">{importedDeferralsFileName || 'تعویق بازنشستگی'}</strong>
                {importedDeferralsSheetName ? ` (کاربرگ: ${importedDeferralsSheetName})` : ''}
              </span>
              <span className="font-vazir-fd font-bold text-emerald-900">
                {toPersianDigits(scopedImportedDeferrals.length)} ردیف بارگذاری‌شده
              </span>
              {scopedImportedDeferrals.length > 0 &&
                importedDeferralsMeta.parserVersion !== DEFERRAL_PARSER_VERSION && (
                  <div className="w-full text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    داده‌های فعلی از نسخه قبلی در مرورگر ذخیره شده‌اند؛ برای به‌روزرسانی ستون «سطح تحصیلی شاغل» از ستون «مقطع تحصیلی کارمند»، لطفاً یک بار روی «حذف فایل» بزنید و فایل اکسل تعویق بازنشستگی را مجدداً بارگذاری کنید.
                  </div>
                )}
              {scopedImportedDeferrals.length > 0 &&
                importedDeferralsMeta.parserVersion === DEFERRAL_PARSER_VERSION &&
                scopedImportedDeferrals.every(entry => !entry.deferredRetirementDate?.trim()) && (
                  <div className="w-full text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 space-y-1">
                    <div>
                      ستون منطبق‌شده برای تاریخ تعویق:{' '}
                      <strong className="font-bold">
                        {importedDeferralsMeta.matchedDeferredHeader || 'یافت نشد'}
                      </strong>
                    </div>
                    {importedDeferralsMeta.detectedHeaders &&
                      importedDeferralsMeta.detectedHeaders.length > 0 && (
                        <div className="text-[10px] text-amber-800">
                          سرستون‌های خوانده‌شده از کاربرگ: {importedDeferralsMeta.detectedHeaders.join(' | ')}
                        </div>
                      )}
                  </div>
                )}
              {scopedImportedDeferrals.length > 0 &&
                importedDeferralsMeta.parserVersion === DEFERRAL_PARSER_VERSION && (() => {
                  const degreeFilled = scopedImportedDeferrals.filter(entry => Boolean(entry.occupantDegree?.trim()));
                  const degreeFilledCount = degreeFilled.length;
                  const totalCount = scopedImportedDeferrals.length;
                  const missingCount = totalCount - degreeFilledCount;
                  if (degreeFilledCount > 0 && missingCount / totalCount < 0.3) return null;
                  const sampleValues = Array.from(
                    new Set(degreeFilled.map(e => e.occupantDegree!.trim()))
                  ).slice(0, 4);
                  return (
                    <div className="w-full text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 space-y-1">
                      <div>
                        وضعیت خواندن سطح تحصیلی:{' '}
                        <strong className="font-bold font-vazir-fd">
                          {toPersianDigits(degreeFilledCount)} از {toPersianDigits(totalCount)} ردیف دارای مقدار
                        </strong>
                        {' — '}ستون منطبق‌شده:{' '}
                        <strong className="font-bold">
                          {importedDeferralsMeta.matchedDegreeHeader || 'یافت نشد'}
                        </strong>
                      </div>
                      {sampleValues.length > 0 && (
                        <div className="text-[10px] text-amber-800">
                          نمونه مقادیر خوانده‌شده: {sampleValues.join(' | ')}
                        </div>
                      )}
                      {importedDeferralsMeta.detectedHeaders &&
                        importedDeferralsMeta.detectedHeaders.length > 0 && (
                          <div className="text-[10px] text-amber-800 break-words">
                            سرستون‌های خوانده‌شده از کاربرگ: {importedDeferralsMeta.detectedHeaders.join(' | ')}
                          </div>
                        )}
                    </div>
                  );
                })()}
            </div>
          )}

          {!useImportedDeferrals &&
            retirementDeferralRows.length > 0 &&
            retirementDeferralRows.every(r => r.occupantDegree === MISSING_DATA_LABEL) && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
              >
                داده‌های این جدول در حال حاضر از فایل اصلی سمت‌ها خوانده می‌شوند (فایل مستقل تعویق بازنشستگی بارگذاری نشده است). برای تکمیل ستون «سطح تحصیلی شاغل» از ستون «مقطع تحصیلی کارمند»، از دکمه «بارگذاری فایل تعویق بازنشستگی» در بالا استفاده کنید.
              </div>
            )}

          {/* Separated Summary KPIs + View Mode Toggle */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col gap-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-emerald-900">تعداد کل افراد (بدون تکرار شماره کارمندی)</div>
                  <div className="text-[10px] text-emerald-700/90">
                    {retirementDeferralSummary.hasPersonnelCodes
                      ? retirementDeferralSummary.missingCodeCount > 0
                        ? `بعلاوه ${toPersianDigits(retirementDeferralSummary.missingCodeCount)} رکورد فاقد شماره کارمندی`
                        : 'محاسبه‌شده بر اساس شماره کارمندی یکتا'
                      : 'ستون شماره کارمندی یافت نشد'}
                  </div>
                </div>
                <span className="text-sm font-black font-vazir-fd text-emerald-900 bg-white border border-emerald-200 rounded-lg px-2.5 py-1 whitespace-nowrap">
                  {retirementDeferralSummary.hasPersonnelCodes
                    ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر`
                    : MISSING_DATA_LABEL}
                </span>
              </div>

              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-amber-900">کل رکوردهای / مجوزهای تعویق ثبت‌شده</div>
                  <div className="text-[10px] text-amber-700/90">
                    {retirementDeferralSummary.hasPersonnelCodes && retirementDeferralSummary.duplicateRecordsCount > 0
                      ? `شامل ${toPersianDigits(retirementDeferralSummary.duplicateRecordsCount)} رکورد تکراری (تمدید مجدد)`
                      : 'مجموع کل ردیف‌های ثبت‌شده در جدول'}
                  </div>
                </div>
                <span className="text-sm font-black font-vazir-fd text-amber-900 bg-white border border-amber-200 rounded-lg px-2.5 py-1 whitespace-nowrap">
                  {toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد
                </span>
              </div>

              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-indigo-900">افراد دارای استفاده بیش از یک بار</div>
                  <div className="text-[10px] text-indigo-700/90">
                    {retirementDeferralSummary.hasPersonnelCodes
                      ? retirementDeferralSummary.repeatedByRowsCount > 0
                        ? `${toPersianDigits(retirementDeferralSummary.repeatedByRowsCount)} نفر با بیش از یک ردیف در جدول`
                        : 'بر اساس تکرار ردیف یا تعداد دفعات فایل'
                      : 'نیازمند ستون شماره کارمندی'}
                  </div>
                </div>
                <span className="text-sm font-black font-vazir-fd text-indigo-900 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 whitespace-nowrap">
                  {retirementDeferralSummary.hasPersonnelCodes
                    ? `${toPersianDigits(retirementDeferralSummary.repeatedPeopleCount)} نفر`
                    : MISSING_DATA_LABEL}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setDeferralTableViewMode('detail')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    deferralTableViewMode === 'detail'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>جزئیات ردیف‌به‌ردیف ({toPersianDigits(retirementDeferralRows.length)} رکورد)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeferralTableViewMode('grouped')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    deferralTableViewMode === 'grouped'
                      ? 'bg-white text-emerald-900 shadow-xs border border-emerald-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    تجمیع بر اساس هر نفر (
                    {retirementDeferralSummary.hasPersonnelCodes
                      ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر یکتا`
                      : 'بدون شماره کارمندی'}
                    )
                  </span>
                </button>
              </div>
              {deferralTableViewMode === 'grouped' && (
                <span className="text-[11px] text-slate-500">
                  افراد دارای بیشترین دفعات استفاده از مجوز تعویق در ابتدای جدول نمایش داده می‌شوند.
                </span>
              )}
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl border border-slate-200 overflow-hidden bg-white flex-1 flex flex-col cursor-default"
          >
            <div className="overflow-x-auto max-h-80 overflow-y-auto flex-1">
              <table className="w-full text-right border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">شماره کارمندی</th>
                    <th className="py-2.5 px-3">خانواده شغلی</th>
                    <th className="py-2.5 px-3 text-center">پایه سمت</th>
                    <th className="py-2.5 px-3 text-center">پایه شخصی</th>
                    <th className="py-2.5 px-3 text-center">وضعیت شاغل</th>
                    <th className="py-2.5 px-3 text-center">مقطع تحصیلی کارمند</th>
                    <th className="py-2.5 px-3 text-center">مدت زمان تعویق بازنشستگی</th>
                    <th className="py-2.5 px-3 text-center">موعد بازنشستگی عادی شاغل</th>
                    <th className="py-2.5 px-3 text-center">موعد بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی</th>
                    <th className="py-2.5 px-3 text-center">دفعات تعویق (در فایل)</th>
                    <th className="py-2.5 px-3 text-center">دفعات استفاده این نفر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {displayedRetirementDeferralRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-6 px-3 text-center text-slate-500">
                        شاغلی با مجوز تعویق بازنشستگی در این محدوده ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    displayedRetirementDeferralRows.slice(0, 200).map((row) => (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          row.personRecordCount > 1
                            ? 'bg-amber-50/25 hover:bg-amber-50/60'
                            : 'hover:bg-amber-50/40'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              row.personnelCodeKey
                                ? 'bg-slate-50 text-slate-800 border-slate-200'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            {row.personnelCode}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          {row.familyName}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd font-bold text-slate-800 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px]">
                            {row.gradeLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              row.hasValidPersonalGrade
                                ? 'bg-sky-50 text-sky-900 border-sky-200/80'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {row.personalGradeLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              row.serviceStatus === 'شاغل'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                : row.serviceStatus === 'خاتمه خدمت'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200/80'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {row.serviceStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              row.occupantDegree !== MISSING_DATA_LABEL
                                ? 'bg-violet-50 text-violet-900 border-violet-200/80'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {row.occupantDegree}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/80 font-bold text-[11px]">
                            {row.deferralDuration}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd text-slate-600 font-medium whitespace-nowrap">
                          {row.normalRetirementDate}
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-bold text-[11px]">
                            {row.deferredRetirementDate}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-bold text-[11px]">
                            {row.deferralCountText}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-vazir-fd whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-md border font-bold text-[11px] ${
                              row.personRecordCount > 1
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : row.personRecordCount === 1
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                  : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            {row.personRecordCountText}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                  {displayedRetirementDeferralRows.length > 200 && (
                    <tr className="bg-slate-50">
                      <td colSpan={11} className="py-2.5 px-3 text-center text-[11px] text-slate-500 font-medium">
                        نمایش ۲۰۰ ردیف نخست از مجموع {toPersianDigits(displayedRetirementDeferralRows.length)} ردیف برای حفظ سرعت صفحه.
                      </td>
                    </tr>
                  )}
                </tbody>
                {displayedRetirementDeferralRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-800">
                      <td colSpan={9} className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>
                            جمع کل افراد یکتا (بدون تکرار شماره کارمندی):{' '}
                            <strong className="font-vazir-fd text-emerald-800">
                              {retirementDeferralSummary.hasPersonnelCodes
                                ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر`
                                : MISSING_DATA_LABEL}
                            </strong>
                          </span>
                          <span className="text-slate-300">|</span>
                          <span>
                            کل رکوردهای مجوز تعویق:{' '}
                            <strong className="font-vazir-fd text-amber-800">
                              {toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد
                            </strong>
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-vazir-fd text-indigo-800 whitespace-nowrap">
                        {retirementDeferralSummary.hasPersonnelCodes
                          ? `${toPersianDigits(retirementDeferralSummary.repeatedPeopleCount)} نفر تکراری`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-vazir-fd text-emerald-800 whitespace-nowrap">
                        {retirementDeferralSummary.hasPersonnelCodes
                          ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر یکتا`
                          : `${toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد`}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              {isCompanyScoped
                ? 'برای مشاهده تفکیک همین اطلاعات در شرکت‌های فرعی و تابعه کلیک کنید.'
                : 'برای مشاهده تفکیک همین اطلاعات به تفکیک هر شرکت اصلی و شرکت‌های فرعی کلیک کنید.'}
            </span>
            <span className="font-bold text-amber-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>
          </>
        )}

        {activeDashboardTab === 'positions_occupants' && (
          <>
        {/* NEW CARD: Education Level Distribution Matrix (Positions vs Occupants) */}
        <div
          ref={setCardExportRef('education_matrix')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('education_matrix')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('education_matrix');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-indigo-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>توزیع سمت‌های سازمانی و شاغلین بر اساس سطح تحصیلات (ملاک: سطح تحصیلی مبنا):</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>تفکیک شرکت‌ها و خانواده‌های شغلی</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                {toPersianDigits(educationMatrix.grandTotal)} سمت | {toPersianDigits(educationMatrix.occupiedGrandTotal)} شاغل
              </span>
              <ExportActionsMenu
                title="توزیع سمت‌های سازمانی و شاغلین بر اساس سطح تحصیلات"
                getTargetElement={() => cardExportRefs.current.education_matrix || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {renderEducationMatrixTable(educationMatrix)}

          {(educationMatrix.unrecordedPosDegreeCount > 0 || educationMatrix.unrecordedOccDegreeCount > 0) && (
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center gap-4">
              {educationMatrix.unrecordedPosDegreeCount > 0 && (
                <span>سمت با مدرک مبنا ({MISSING_DATA_LABEL}): <strong className="font-vazir-fd">{toPersianDigits(educationMatrix.unrecordedPosDegreeCount)}</strong> مورد</span>
              )}
              {educationMatrix.unrecordedOccDegreeCount > 0 && (
                <span>شاغل با مدرک تحصیلی ({MISSING_DATA_LABEL}): <strong className="font-vazir-fd">{toPersianDigits(educationMatrix.unrecordedOccDegreeCount)}</strong> نفر</span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2">
              <span className="font-semibold text-emerald-950">تطابق کامل تحصیلات شاغل با سطح مبنای سمت</span>
              <span className="font-vazir-fd font-extrabold text-emerald-700">
                {toPersianDigits(educationMatrix.exactMatchCount)} نفر
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-sky-50/70 border border-sky-200 px-3 py-2">
              <span className="font-semibold text-sky-950">شاغل دارای مدرک بالاتر از سطح مبنای سمت</span>
              <span className="font-vazir-fd font-extrabold text-sky-700">
                {toPersianDigits(educationMatrix.higherDegreeCount)} نفر
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2">
              <span className="font-semibold text-amber-950">شاغل دارای مدرک پایین‌تر از سطح مبنای سمت</span>
              <span className="font-vazir-fd font-extrabold text-amber-700">
                {toPersianDigits(educationMatrix.lowerDegreeCount)} نفر
              </span>
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              برای مشاهده همین جدول به تفکیک شرکت‌ها (اصلی و فرعی) و خانواده‌های شغلی کلیک کنید.
            </span>
            <span className="font-bold text-indigo-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>

        {/* NEW CARD: Overall Occupants Demographics (Gender, Age & Service Years) */}
        <div
          ref={setCardExportRef('occupants_demographics')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('occupants_demographics')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('occupants_demographics');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-teal-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-600 shrink-0" />
                <span>توزیع شاغلین به تفکیک جنسیت، سن و سنوات خدمت:</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] text-teal-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک تابعه و نمودار' : 'تفکیک شرکت‌ها و نمودار'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-900 border border-teal-200 font-bold">
                {toPersianDigits(occupantsDemographicsSummary.totalCount)} شاغل
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین به تفکیک جنسیت، سن و سنوات خدمت"
                getTargetElement={() => cardExportRefs.current.occupants_demographics || null}
                hasExcel
                excelData={buildDemographicsExcelData(occupantsDemographicsSummary)}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="flex-1">
            {renderOccupantsDemographicsBlock(occupantsDemographicsSummary, false, false)}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              شاغلین دارای اطلاعات سنی و سنوات خدمت: {toPersianDigits(occupantsDemographicsSummary.knownAgeCount)} / {toPersianDigits(occupantsDemographicsSummary.knownServiceCount)} نفر
            </span>
            <span className="font-bold text-teal-700 underline">مشاهده نمودار تحلیلی و تفکیک شرکت‌ها</span>
          </div>
        </div>
          </>
        )}

        {activeDashboardTab === 'veterans' && (
          <>
        {/* NEW CARD: Veteran Conversion Occupants */}
        <div
          ref={setCardExportRef('veteran_conversions')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('veteran_conversions')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('veteran_conversions');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-emerald-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>شاغلین تبدیل وضعیت یافته با شرایط ایثارگری</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                تفکیک بر اساس نوع مجوز استخدام، سطح تحصیلات و وضعیت انتصاب در سمت‌های کد ۳۱ یا سایر سمت‌های سازمانی
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold">
                {toPersianDigits(veteranConversionSummary.totalCount)} نفر
              </span>
              <ExportActionsMenu
                title="شاغلین تبدیل وضعیت یافته با شرایط ایثارگری"
                getTargetElement={() => cardExportRefs.current.veteran_conversions || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {renderVeteranConversionTable(veteranConversionSummary)}

          {isUsingRealData &&
            veteranConversionSummary.totalCount > 0 &&
            !dashboardPositions.some(p => Boolean((p.postType || '').trim())) && (
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                در فایل بارگذاری‌شده فعلی مقدار ستون <strong>«کد نوع سمت»</strong> ذخیره نشده است؛ برای تفکیک خودکار سمت‌های کد ۳۱ از سایر سمت‌ها، لطفاً فایل اکسل را یک‌بار مجدداً بارگذاری کنید.
              </div>
            )}

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              {isCompanyScoped
                ? 'برای مشاهده همین اطلاعات به تفکیک شرکت‌های فرعی و تابعه کلیک کنید.'
                : 'برای مشاهده اطلاعات شرکت‌های اصلی و در لایه بعد شرکت‌های فرعی کلیک کنید.'}
            </span>
            <span className="font-bold text-emerald-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>

        {/* Veteran Conversion Demographics: Age, Service Years & Gender */}
        <div
          ref={setCardExportRef('veteran_demographics')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('veteran_demographics')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('veteran_demographics');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-teal-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-600 shrink-0" />
                <span>توزیع شاغلین تبدیل وضعیت یافته ایثارگری به تفکیک سن، سابقه و جنسیت</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] text-teal-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک تابعه و نمودار' : 'تفکیک شرکت‌ها و نمودار'}</span>
              </span>
              <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-900 border border-teal-200 font-bold">
                {toPersianDigits(veteranConversionSummary.totalCount)} نفر
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین تبدیل وضعیت یافته ایثارگری (سن، سابقه و جنسیت)"
                getTargetElement={() => cardExportRefs.current.veteran_demographics || null}
                hasExcel
                excelData={buildDemographicsExcelData(veteranConversionSummary)}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="flex-1">
            {renderVeteranDemographicsBlock(veteranConversionSummary)}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              شاغلین دارای اطلاعات سنی و سابقه: {toPersianDigits(veteranConversionSummary.knownAgeCount)} / {toPersianDigits(veteranConversionSummary.knownServiceCount)} نفر
            </span>
            <span className="font-bold text-teal-700 underline">مشاهده نمودار تحلیلی و شرکت‌ها</span>
          </div>
        </div>
          </>
        )}

        {activeDashboardTab === 'elites' && (
          <>
        {/* ELITES REPORT 1: Overview & Category x Degree Matrix */}
        <div
          ref={setCardExportRef('elites_overview')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('elites_overview')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('elites_overview');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-amber-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-600 shrink-0" />
                <span>گزارش جامع شاغلین نخبه و استعدادهای درخشان</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و نمودار تحلیلی'}</span>
              </span>
              <span className="text-xs font-vazir-fd tabular-nums font-bold text-amber-900">
                {toPersianDigits(eliteSummary.totalElitesScope)} نفر
              </span>
              <ExportActionsMenu
                title="گزارش جامع شاغلین نخبه و استعدادهای درخشان"
                getTargetElement={() => cardExportRefs.current.elites_overview || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-right">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500 font-medium">کل شاغلین نخبه</div>
              <div className="text-lg font-extrabold text-slate-900 font-vazir-fd tabular-nums mt-0.5">
                {toPersianDigits(eliteSummary.totalElitesScope)} نفر
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">شاغل در سطح صنعت نفت</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
              <div className="text-[11px] text-emerald-800 font-medium">در مسیر طرح جانشینی و ارتقاء</div>
              <div className="text-lg font-extrabold text-emerald-900 font-vazir-fd tabular-nums mt-0.5">
                {toPersianDigits(eliteSummary.successionCount)} نفر
              </div>
              <div className="text-[11px] text-emerald-700 mt-0.5">آماده انتصاب در سطوح بالاتر</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80">
              <div className="text-[11px] text-indigo-800 font-medium">سمت‌های کلیدی و سرپرستی</div>
              <div className="text-lg font-extrabold text-indigo-900 font-vazir-fd tabular-nums mt-0.5">
                {toPersianDigits(eliteSummary.keyOrSupervisoryCount)} نفر
              </div>
              <div className="text-[11px] text-indigo-700 mt-0.5">سطح ۳ و بالاتر / جایگاه کلیدی</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80">
              <div className="text-[11px] text-amber-900 font-medium">تحصیلات تکمیلی (ارشد و دکتری)</div>
              <div className="text-lg font-extrabold text-amber-950 font-vazir-fd tabular-nums mt-0.5">
                {toPersianDigits(eliteSummary.postgradPct)}٪
              </div>
              <div className="text-[11px] text-amber-800 mt-0.5 font-vazir-fd tabular-nums">
                دکتری: {toPersianDigits(eliteSummary.doctorateCount)} · ارشد: {toPersianDigits(eliteSummary.mastersCount)}
              </div>
            </div>
          </div>

          {renderEliteCategoryMatrixTable(eliteSummary)}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {eliteSummary.trackStatuses.map(item => (
              <div key={item.status} className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700 leading-snug">{item.status}</span>
                <span className="text-xs font-extrabold font-vazir-fd tabular-nums text-slate-900 shrink-0">
                  {toPersianDigits(item.count)} نفر
                </span>
              </div>
            ))}
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              {isCompanyScoped
                ? 'برای مشاهده نمودار تحلیلی و تفکیک شاغلین نخبه در شرکت‌های فرعی و تابعه کلیک کنید.'
                : 'برای مشاهده نمودار تحلیلی و مقایسه تفکیکی چهار شرکت اصلی، ستاد و شرکت‌های فرعی کلیک کنید.'}
            </span>
            <span className="font-bold text-amber-700 underline">مشاهده گزارش تفکیکی</span>
          </div>
        </div>

        {/* ELITES REPORT 2: Job Families & Grades */}
        <div
          ref={setCardExportRef('elites_families')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('elites_families')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('elites_families');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-indigo-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>توزیع شاغلین نخبه به تفکیک خانواده شغلی</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 opacity-75 group-hover:opacity-100 font-medium shrink-0">
                <Maximize2 className="w-3 h-3" />
                <span>جزئیات</span>
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین نخبه به تفکیک خانواده شغلی"
                getTargetElement={() => cardExportRefs.current.elites_families || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white flex-1">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/95 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                  <th className="py-2 px-3">خانواده شغلی</th>
                  <th className="py-2 px-2.5 text-center whitespace-nowrap text-emerald-800">تعداد شاغلین نخبه</th>
                  <th className="py-2 px-2.5 text-center whitespace-nowrap">سهم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eliteSummary.familyRows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-400">
                      موردی ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  eliteSummary.familyRows.map(fam => {
                    const famPct = eliteSummary.totalElitesScope > 0
                      ? Math.round((fam.total / eliteSummary.totalElitesScope) * 100)
                      : 0;
                    return (
                      <tr key={fam.familyCode} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          {fam.familyName}
                        </td>
                        <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-extrabold text-emerald-700">
                          {toPersianDigits(fam.total)} نفر
                        </td>
                        <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-slate-600">
                          {toPersianDigits(famPct)}٪
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
            <span>سمت‌های کلیدی و سطوح سرپرستی نخبگان: {toPersianDigits(eliteSummary.keyOrSupervisoryCount)} نفر</span>
            <span className="font-bold text-indigo-700 underline">مشاهده گزارش و پایه‌ها</span>
          </div>
        </div>

        {/* ELITES REPORT 3A: Position Grade & Personal Grade */}
        <div
          ref={setCardExportRef('elites_grades')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('elites_grades')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('elites_grades');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-indigo-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>توزیع شاغلین نخبه به تفکیک پایه سمت و پایه شخصی</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-700 opacity-75 group-hover:opacity-100 font-medium shrink-0">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک تابعه و نمودار' : 'تفکیک شرکت‌ها و نمودار'}</span>
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین نخبه به تفکیک پایه سمت و پایه شخصی"
                getTargetElement={() => cardExportRefs.current.elites_grades || null}
                hasExcel
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="flex-1">
            {renderEliteGradeMatrixTable(eliteSummary)}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="px-2.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
              <div className="text-[10px] font-semibold text-emerald-800">تطابق کامل پایه</div>
              <div className="text-xs font-extrabold font-vazir-fd tabular-nums text-emerald-900 mt-0.5">
                {toPersianDigits(eliteSummary.sameGradeCount)} نفر
              </div>
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-rose-50/70 border border-rose-200/70">
              <div className="text-[10px] font-semibold text-rose-800">پایه سمت پایین‌تر (Down Grade)</div>
              <div className="text-xs font-extrabold font-vazir-fd tabular-nums text-rose-900 mt-0.5">
                {toPersianDigits(eliteSummary.downGradeCount)} نفر
              </div>
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200/70">
              <div className="text-[10px] font-semibold text-amber-800">بدون پایه شخصی</div>
              <div className="text-xs font-extrabold font-vazir-fd tabular-nums text-amber-900 mt-0.5">
                {toPersianDigits(eliteSummary.noPersonalGradeCount)} نفر
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>دارای پایه شخصی رسمی: {toPersianDigits(eliteSummary.officialPersonalCount)} نفر</span>
            <span className="font-bold text-indigo-700 underline">مشاهده نمودار تحلیلی و شرکت‌ها</span>
          </div>
        </div>

        {/* ELITES REPORT 3B: Age, Service Years & Gender */}
        <div
          ref={setCardExportRef('elites_demographics')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('elites_demographics')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('elites_demographics');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-teal-400 transition-all group text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-600 shrink-0" />
                <span>توزیع شاغلین نخبه به تفکیک سن، سابقه و جنسیت</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-teal-700 opacity-75 group-hover:opacity-100 font-medium shrink-0">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک تابعه و نمودار' : 'تفکیک شرکت‌ها و نمودار'}</span>
              </span>
              <ExportActionsMenu
                title="توزیع شاغلین نخبه به تفکیک سن، سابقه و جنسیت"
                getTargetElement={() => cardExportRefs.current.elites_demographics || null}
                hasExcel
                excelData={buildDemographicsExcelData(eliteSummary)}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          <div className="flex-1">
            {renderEliteDemographicsBlock(eliteSummary)}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              شاغلین دارای اطلاعات سنی و سابقه: {toPersianDigits(eliteSummary.knownAgeCount)} / {toPersianDigits(eliteSummary.knownServiceCount)} نفر
            </span>
            <span className="font-bold text-teal-700 underline">مشاهده نمودار تحلیلی و شرکت‌ها</span>
          </div>
        </div>

        {/* ELITES REPORT 4: Interactive Detailed Elite Roster */}
        <div
          ref={setCardExportRef('elites_roster')}
          data-export-managed="true"
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 text-right flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600 shrink-0" />
                <span>فهرست تفصیلی شاغلین نخبه</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <ExportActionsMenu
                title="فهرست تفصیلی شاغلین نخبه"
                getTargetElement={() => cardExportRefs.current.elites_roster || null}
                hasExcel
                size="xs"
                variant="light"
              />
              <button
                type="button"
                onClick={() => openSectionModal('elites_roster')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-900 hover:text-white border border-amber-200 text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{isCompanyScoped ? 'گزارش تفکیکی تابعه' : 'گزارش تفکیکی شرکت‌ها و تابعه'}</span>
              </button>
            </div>
          </div>

          {(() => {
            const filteredRoster = eliteSummary.rosterPositions.filter(pos => {
              if (eliteCategoryFilter !== 'ALL' && getEliteCategory(pos) !== eliteCategoryFilter) return false;
              if (eliteRosterSearch.trim()) {
                const haystack = `${pos.title} ${pos.occupantName || ''} ${pos.positionNumber} ${pos.jobFamilyName} ${COMPANIES[pos.company].shortName} ${pos.management || ''} ${pos.eliteUniversity || ''} ${getEliteCategory(pos)}`;
                if (!matchesNormalizedSearch(haystack, eliteRosterSearch)) return false;
              }
              return true;
            });

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-slate-700 font-vazir-fd tabular-nums">
                    تعداد کل شاغلین نخبه: {toPersianDigits(eliteSummary.totalElitesScope)} نفر
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                    <select
                      value={
                        eliteCategoryFilter === 'ALL' ||
                        eliteSummary.categoryRows.some(r => r.category === eliteCategoryFilter)
                          ? eliteCategoryFilter
                          : 'ALL'
                      }
                      onChange={(e) => setEliteCategoryFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium focus:outline-none focus:border-amber-500"
                    >
                      <option value="ALL">همه گروه‌های نخبگی</option>
                      {eliteSummary.categoryRows.map(row => (
                        <option key={row.category} value={row.category}>{row.category}</option>
                      ))}
                    </select>

                    <div className="relative min-w-[220px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={eliteRosterSearch}
                        onChange={(e) => setEliteRosterSearch(e.target.value)}
                        placeholder="جستجوی نام، سمت، دانشگاه..."
                        className="w-full pr-8 pl-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                </div>

                {renderEliteRosterTable(filteredRoster, false, true)}

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>نمایش {toPersianDigits(filteredRoster.length)} نفر از {toPersianDigits(eliteSummary.totalElitesScope)} شاغل نخبه</span>
                  <span>برای مشاهده جزئیات کامل سمت، روی ردیف مورد نظر کلیک کنید.</span>
                </div>
              </>
            );
          })()}
        </div>
          </>
        )}

        {activeDashboardTab === 'vacant_waiting' && (
          <VacantAndWaitingTabPanel
            positions={dashboardPositions}
            todayJalali={todayJalali}
            onSelectPosition={(pos) => setDetailModalPosition(pos)}
            showCompanyBreakdown={!isCompanyScoped}
          />
        )}

        {activeDashboardTab === 'informal_workforce' && (
          <InformalWorkforceTabPanel
            positions={dashboardPositions}
            todayJalali={todayJalali}
            onSelectPosition={(pos) => setDetailModalPosition(pos)}
            showCompanyBreakdown={!isCompanyScoped}
          />
        )}

        {activeDashboardTab === 'positions_occupants' && (
          <>
        {/* 6. Provincial Distribution of Positions (31 Provinces in 3 Columns) */}
        <div
          ref={setCardExportRef('provinces')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('provinces')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('provinces');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 cursor-pointer hover:shadow-md hover:border-emerald-400 transition-all group text-right"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>توزیع جغرافیایی سمت‌های سازمانی در ۳۱ استان کشور:</span>
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-xs font-vazir-fd bg-emerald-50 text-emerald-800 px-3 py-1 rounded-lg border border-emerald-200 font-semibold">
                {toPersianDigits(provinceStats.length)} استان دارای سمت فعال
              </span>
              <ExportActionsMenu
                title="توزیع جغرافیایی سمت‌های سازمانی در ۳۱ استان کشور"
                getTargetElement={() => cardExportRefs.current.provinces || null}
                hasExcel={provinceStats.length > 0}
                excelData={{
                  headers: ['ردیف', 'استان', 'کل سمت‌ها', 'شاغلین', 'بلاتصدی'],
                  rows: provinceStats.map((item, idx) => [
                    toPersianDigits(idx + 1),
                    item.province,
                    toPersianDigits(item.total),
                    toPersianDigits(item.occupied),
                    toPersianDigits(item.vacant)
                  ])
                }}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {provinceColumns.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-100">
              هیچ استانی با سمت سازمانی فعال در این محدوده یافت نشد.
            </div>
          ) : (
            <div className={`grid grid-cols-1 gap-4 ${
              provinceColumns.length === 1
                ? 'lg:grid-cols-1'
                : provinceColumns.length === 2
                  ? 'lg:grid-cols-2'
                  : 'lg:grid-cols-3'
            }`}>
              {provinceColumns.map(({ items, startIndex }, colIdx) => (
                <div key={colIdx} className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-100/90 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                        <th className="py-2 px-2.5">استان</th>
                        <th className="py-2 px-2 text-center whitespace-nowrap">کل سمت‌ها</th>
                        <th className="py-2 px-2 text-center whitespace-nowrap text-emerald-800">شاغلین</th>
                        <th className="py-2 px-2 text-center whitespace-nowrap text-rose-800">بلاتصدی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {items.map(({ province, total, occupied, vacant }, rowIdx) => (
                        <tr
                          key={province}
                          className="hover:bg-slate-50/90 transition-colors"
                        >
                          <td className="py-2 px-2.5 font-medium text-slate-800">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-vazir-fd text-slate-400 w-4 shrink-0">
                                {toPersianDigits(startIndex + rowIdx + 1)}.
                              </span>
                              <span className="text-slate-800 font-semibold">
                                {province}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-900">
                            {toPersianDigits(total)}
                          </td>
                          <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${occupied > 0 ? 'text-emerald-700' : 'text-slate-400 font-normal'}`}>
                            {toPersianDigits(occupied)}
                          </td>
                          <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${vacant > 0 ? 'text-rose-600' : 'text-slate-400 font-normal'}`}>
                            {toPersianDigits(vacant)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}

          {missingProvinceStats.total > 0 && (
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>سمت‌های فاقد استان ثبت‌شده ({MISSING_DATA_LABEL}):</span>
              <span className="font-vazir-fd flex flex-wrap items-center gap-3">
                <span>کل: <strong className="text-slate-900">{toPersianDigits(missingProvinceStats.total)}</strong></span>
                <span className="text-emerald-700">شاغلین: <strong>{toPersianDigits(missingProvinceStats.occupied)}</strong></span>
                <span className="text-rose-700">بلاتصدی: <strong>{toPersianDigits(missingProvinceStats.vacant)}</strong></span>
              </span>
            </div>
          )}
        </div>

        {/* 1. Pie chart of Recruitment Plans */}
        <div
          ref={setCardExportRef('plans')}
          data-export-managed="true"
          role="button"
          tabIndex={0}
          onClick={() => openSectionModal('plans')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSectionModal('plans');
            }
          }}
          className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-sm space-y-4 flex flex-col cursor-pointer hover:shadow-md hover:border-emerald-400 transition-all group text-right"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>توزیع سمت‌ها بر اساس شیوه‌ها و برنامه‌های نه‌گانه جذب:</span>
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 opacity-75 group-hover:opacity-100 font-medium">
                <Maximize2 className="w-3 h-3" />
                <span>{isCompanyScoped ? 'تفکیک شرکت‌های فرعی و تابعه' : 'تفکیک شرکت‌ها و تابعه'}</span>
              </span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                ۹ شیوه مصوب
              </span>
              <ExportActionsMenu
                title="توزیع سمت‌ها بر اساس شیوه‌ها و برنامه‌های نه‌گانه جذب"
                getTargetElement={() => cardExportRefs.current.plans || null}
                preferChart
                chartLegend={planCounts.map(item => ({
                  label: item.plan,
                  value: `${toPersianDigits(item.count)} سمت`,
                  color: item.color
                }))}
                hasExcel={planCounts.length > 0}
                excelData={{
                  headers: ['برنامه / شیوه جذب', 'تعداد سمت (اولویت اول)', 'تعداد با درنظرگرفتن اولویت‌های بعدی', 'سهم (٪)'],
                  rows: planCounts.map(item => [
                    item.plan,
                    toPersianDigits(item.count),
                    toPersianDigits(item.priorityMatchCount),
                    `${toPersianDigits(totalPlannedPositions > 0 ? Math.round((item.count / totalPlannedPositions) * 1000) / 10 : 0)}٪`
                  ])
                }}
                size="xs"
                variant="light"
              />
            </div>
          </div>

          {totalPlannedPositions === 0 ? (
            <div className="flex-1 flex items-center justify-center py-12 text-xs text-slate-500">
              هیچ سمتی با برنامه جذب در این محدوده ثبت نشده است.
            </div>
          ) : (
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-5">
              {/* Interactive SVG Pie Chart */}
              <div className="flex flex-col items-center justify-center shrink-0 space-y-2.5">
                {(() => {
                  const cx = 120;
                  const cy = 120;
                  const radius = 86;
                  let cumulativePct = 0;

                  const activeItem = activePlanSlice
                    ? planCounts.find(item => item.plan === activePlanSlice) || null
                    : null;
                  const activeItemPct = activeItem && totalPlannedPositions > 0
                    ? Math.round((activeItem.count / totalPlannedPositions) * 100)
                    : 0;

                  const slices = planCounts
                    .filter(item => item.count > 0)
                    .map((item) => {
                      const exactPct = (item.count / totalPlannedPositions) * 100;
                      const startAngle = (cumulativePct / 100) * 2 * Math.PI - Math.PI / 2;
                      const endAngle = ((cumulativePct + exactPct) / 100) * 2 * Math.PI - Math.PI / 2;
                      const midAngle = (startAngle + endAngle) / 2;
                      cumulativePct += exactPct;
                      return {
                        ...item,
                        exactPct,
                        displayPct: Math.round(exactPct),
                        startAngle,
                        endAngle,
                        midAngle
                      };
                    });

                  return (
                    <>
                      <svg
                        viewBox="0 0 240 240"
                        className="w-52 h-52 sm:w-56 sm:h-56 drop-shadow-xs overflow-visible"
                        aria-label="نمودار دایره‌ای شیوه‌ها و برنامه‌های نه‌گانه جذب"
                      >
                        {slices.map((slice) => {
                          const isHighlighted = activePlanSlice === slice.plan;
                          const isDimmed = activePlanSlice !== null && !isHighlighted;
                          const isFullCircle = slice.exactPct >= 99.99;

                          if (isFullCircle) {
                            return (
                              <g
                                key={slice.plan}
                                className="cursor-pointer transition-opacity duration-200"
                                style={{ opacity: isDimmed ? 0.35 : 1 }}
                                onMouseEnter={() => setActivePlanSlice(slice.plan)}
                                onMouseLeave={() => setActivePlanSlice(null)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActivePlanSlice(prev => (prev === slice.plan ? null : slice.plan));
                                }}
                              >
                                <circle cx={cx} cy={cy} r={radius} fill={slice.color} stroke="#ffffff" strokeWidth="1.5">
                                  <title>{`${slice.plan}: ${toPersianDigits(slice.count)} سمت (۱۰۰٪)`}</title>
                                </circle>
                                <text
                                  x={cx}
                                  y={cy}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  fill="#ffffff"
                                  fontSize="14"
                                  fontWeight="800"
                                  className="pointer-events-none select-none font-vazir-fd"
                                >
                                  ۱۰۰٪
                                </text>
                              </g>
                            );
                          }

                          const x1 = cx + radius * Math.cos(slice.startAngle);
                          const y1 = cy + radius * Math.sin(slice.startAngle);
                          const x2 = cx + radius * Math.cos(slice.endAngle);
                          const y2 = cy + radius * Math.sin(slice.endAngle);
                          const largeArc = slice.exactPct > 50 ? 1 : 0;
                          const d = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;

                          const isSmallSlice = slice.exactPct < 6;
                          const insideRadius = slice.exactPct >= 14 ? radius * 0.58 : radius * 0.68;
                          const lx = cx + insideRadius * Math.cos(slice.midAngle);
                          const ly = cy + insideRadius * Math.sin(slice.midAngle);

                          const lineStartX = cx + (radius - 2) * Math.cos(slice.midAngle);
                          const lineStartY = cy + (radius - 2) * Math.sin(slice.midAngle);
                          const lineEndX = cx + (radius + 8) * Math.cos(slice.midAngle);
                          const lineEndY = cy + (radius + 8) * Math.sin(slice.midAngle);
                          const outerLabelX = cx + (radius + 19) * Math.cos(slice.midAngle);
                          const outerLabelY = cy + (radius + 19) * Math.sin(slice.midAngle);

                          return (
                            <g
                              key={slice.plan}
                              className="cursor-pointer transition-all duration-200"
                              style={{
                                opacity: isDimmed ? 0.35 : 1,
                                transform: isHighlighted ? `translate(${Math.cos(slice.midAngle) * 4}px, ${Math.sin(slice.midAngle) * 4}px)` : undefined
                              }}
                              onMouseEnter={() => setActivePlanSlice(slice.plan)}
                              onMouseLeave={() => setActivePlanSlice(null)}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActivePlanSlice(prev => (prev === slice.plan ? null : slice.plan));
                              }}
                            >
                              <path d={d} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round">
                                <title>{`${slice.plan}: ${toPersianDigits(slice.count)} سمت (${toPersianDigits(slice.displayPct)}٪)`}</title>
                              </path>

                              {!isSmallSlice ? (
                                <text
                                  x={lx}
                                  y={ly}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  fill="#ffffff"
                                  fontSize={slice.exactPct >= 12 ? '11.5' : '9.5'}
                                  fontWeight="800"
                                  stroke="rgba(15,23,42,0.45)"
                                  strokeWidth="2.5"
                                  paintOrder="stroke"
                                  className="pointer-events-none select-none font-vazir-fd"
                                >
                                  {toPersianDigits(slice.displayPct)}٪
                                </text>
                              ) : (
                                <>
                                  <line
                                    x1={lineStartX}
                                    y1={lineStartY}
                                    x2={lineEndX}
                                    y2={lineEndY}
                                    stroke={slice.color}
                                    strokeWidth="1.2"
                                    className="pointer-events-none"
                                  />
                                  <text
                                    x={outerLabelX}
                                    y={outerLabelY}
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    fill={slice.color}
                                    fontSize="9.5"
                                    fontWeight="800"
                                    className="pointer-events-none select-none font-vazir-fd"
                                  >
                                    {toPersianDigits(slice.displayPct)}٪
                                  </text>
                                </>
                              )}
                            </g>
                          );
                        })}
                      </svg>

                      <div className="w-48 text-center px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 min-h-[44px] flex flex-col justify-center">
                        {activeItem ? (
                          <>
                            <span className="text-[11px] font-bold text-slate-800 truncate" title={activeItem.plan}>
                              {activeItem.plan}
                            </span>
                            <span className="text-[11px] font-vazir-fd font-bold text-emerald-700">
                              {toPersianDigits(activeItem.count)} سمت ({toPersianDigits(activeItemPct)}٪)
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[10px] text-slate-500">مجموع سمت‌های دارای برنامه جذب</span>
                            <span className="text-xs font-vazir-fd font-bold text-slate-800">
                              {toPersianDigits(totalPlannedPositions)} سمت (۱۰۰٪)
                            </span>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* 9 Recruitment Plans Color-Coded Legend */}
              <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
                {planCounts.map(({ plan, count, priorityMatchCount, color }) => {
                  const percent = totalPlannedPositions > 0 ? Math.round((count / totalPlannedPositions) * 100) : 0;
                  const isHighlighted = activePlanSlice === plan;
                  return (
                    <div
                      key={plan}
                      onMouseEnter={() => setActivePlanSlice(plan)}
                      onMouseLeave={() => setActivePlanSlice(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePlanSlice(prev => (prev === plan ? null : plan));
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-all ${
                        isHighlighted
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50/70 hover:bg-slate-100/80 border-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate font-medium" title={plan}>
                          {plan}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-vazir-fd font-bold">
                        <span className={isHighlighted ? 'text-amber-300' : 'text-slate-900'}>
                          {toPersianDigits(count)}
                        </span>
                        <span className={`text-[10px] font-medium ${isHighlighted ? 'text-slate-300' : 'text-slate-500'}`}>
                          ({toPersianDigits(percent)}٪)
                        </span>
                        {priorityMatchCount > count && (
                          <span
                            className={`text-[9px] px-1 py-0.2 rounded ${
                              isHighlighted ? 'bg-slate-800 text-slate-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                            }`}
                            title={`در مجموع ${toPersianDigits(priorityMatchCount)} سمت به عنوان یکی از اولویت‌های ۱ تا ۳ انتخاب شده است`}
                          >
                            +{toPersianDigits(priorityMatchCount - count)} اولویت
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>



          </>
        )}

      </div>
      )}

      {/* Full-page Expanded KPI Detail Overlay */}
      {activeKpiModal && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setActiveKpiModal(null)}
        >
          <div
            className="max-w-7xl mx-auto bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-right my-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  activeKpiModal === 'total'
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-400/30'
                    : activeKpiModal === 'occupied'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : activeKpiModal === 'vacant'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                }`}>
                  {activeKpiModal === 'total' && <Briefcase className="w-5 h-5" />}
                  {activeKpiModal === 'occupied' && <UserCheck className="w-5 h-5" />}
                  {activeKpiModal === 'vacant' && <Users className="w-5 h-5" />}
                  {activeKpiModal === 'requests_blocked' && <TrendingUp className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2 flex-wrap">
                    {activeKpiModal === 'total' && 'گزارش کامل کل سمت‌های سازمانی به تفکیک خانواده‌های شغلی'}
                    {activeKpiModal === 'occupied' && 'گزارش کامل سمت‌های دارای شاغل به تفکیک خانواده‌های شغلی'}
                    {activeKpiModal === 'vacant' && 'گزارش کامل سمت‌های بلاتصدی به تفکیک خانواده‌های شغلی'}
                    {activeKpiModal === 'requests_blocked' && 'گزارش کامل درخواست‌های فعال جذب و سمت‌های بلوکه ساختار'}
                    <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-700 font-vazir-fd">
                      {activeKpiModal === 'total' && `${toPersianDigits(totalCount)} سمت (۱۰۰٪)`}
                      {activeKpiModal === 'occupied' && `${toPersianDigits(occupiedCount)} سمت (${toPersianDigits(occupiedPercent)}٪ از کل)`}
                      {activeKpiModal === 'vacant' && `${toPersianDigits(vacantCount)} سمت (${toPersianDigits(vacantPercent)}٪ از کل)`}
                      {activeKpiModal === 'requests_blocked' && `${toPersianDigits(activeRequestsCount)} درخواست فعال (${toPersianDigits(activeRequestsPercent)}٪) | ${toPersianDigits(blockedCount)} بلوکه (${toPersianDigits(blockedPercent)}٪)`}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    روی هر خانواده شغلی کلیک کنید تا فهرست سمت‌های همان خانواده در پایین صفحه فیلتر شود
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveKpiModal(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-bold border border-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>بستن</span>
              </button>
            </div>

            <div className="p-5 space-y-6">
              {/* Company & HQ Breakdown inside KPI Modal (Admin only) */}
              {!isCompanyScoped && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-700" />
                    <h4 className="text-sm font-bold text-slate-800">
                      تفکیک آمار در سطح چهار شرکت اصلی و ستاد وزارت نفت
                    </h4>
                  </div>

                  {modalCompanyCode !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalCompanyCode('ALL');
                        setModalManagement('ALL');
                        setModalFamilyCode('ALL');
                      }}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>نمایش همه شرکت‌ها و ستاد</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {companyKpiBreakdown.map(({ code, info, total, occupied, vacant, activeRequests, blocked }) => {
                    const isCompSelected = modalCompanyCode === code;
                    const compShareOfTotal = totalCount > 0 ? Math.round((total / totalCount) * 100) : 0;
                    const compOccupiedPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
                    const compVacantPct = total > 0 ? Math.round((vacant / total) * 100) : 0;
                    const compReqPct = total > 0 ? Math.round((activeRequests / total) * 100) : 0;
                    const compBlockedPct = total > 0 ? Math.round((blocked / total) * 100) : 0;

                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          setModalCompanyCode(isCompSelected ? 'ALL' : code);
                          setModalManagement('ALL');
                          setModalFamilyCode('ALL');
                        }}
                        className={`p-3 rounded-xl border text-right transition-all cursor-pointer space-y-2 ${
                          isCompSelected
                            ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-emerald-400/70'
                            : 'bg-slate-50/70 hover:bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className={`text-xs font-bold leading-snug ${isCompSelected ? 'text-white' : 'text-slate-900'}`}>
                            {info.shortName}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                            isCompSelected ? 'bg-slate-800 text-amber-300' : 'bg-white border border-slate-200 text-slate-600'
                          }`}>
                            {code === 'HQ' ? 'ستاد' : code}
                          </span>
                        </div>

                        {activeKpiModal === 'total' && (
                          <div className="flex items-baseline justify-between font-vazir-fd">
                            <span className={`text-lg font-bold ${isCompSelected ? 'text-amber-300' : 'text-blue-800'}`}>
                              {toPersianDigits(total)} <span className="text-[10px] font-normal">سمت</span>
                            </span>
                            <span className={`text-[11px] font-semibold ${isCompSelected ? 'text-slate-300' : 'text-blue-600'}`}>
                              {toPersianDigits(compShareOfTotal)}٪ از کل
                            </span>
                          </div>
                        )}

                        {activeKpiModal === 'occupied' && (
                          <div className="flex items-baseline justify-between font-vazir-fd">
                            <span className={`text-lg font-bold ${isCompSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                              {toPersianDigits(occupied)} <span className="text-[10px] font-normal">شاغل</span>
                            </span>
                            <span className={`text-[11px] font-semibold ${isCompSelected ? 'text-slate-300' : 'text-emerald-600'}`}>
                              {toPersianDigits(compOccupiedPct)}٪ واحد
                            </span>
                          </div>
                        )}

                        {activeKpiModal === 'vacant' && (
                          <div className="flex items-baseline justify-between font-vazir-fd">
                            <span className={`text-lg font-bold ${isCompSelected ? 'text-rose-300' : 'text-rose-700'}`}>
                              {toPersianDigits(vacant)} <span className="text-[10px] font-normal">بلاتصدی</span>
                            </span>
                            <span className={`text-[11px] font-semibold ${isCompSelected ? 'text-slate-300' : 'text-rose-600'}`}>
                              {toPersianDigits(compVacantPct)}٪ واحد
                            </span>
                          </div>
                        )}

                        {activeKpiModal === 'requests_blocked' && (
                          <div className="space-y-0.5 text-[11px] font-vazir-fd font-bold">
                            <div className={isCompSelected ? 'text-amber-300' : 'text-amber-700'}>
                              درخواست فعال: {toPersianDigits(activeRequests)} ({toPersianDigits(compReqPct)}٪)
                            </div>
                            <div className={isCompSelected ? 'text-rose-300' : 'text-rose-700'}>
                              بلوکه ساختار: {toPersianDigits(blocked)} ({toPersianDigits(compBlockedPct)}٪)
                            </div>
                          </div>
                        )}

                        <div className={`text-[10px] pt-1.5 border-t flex items-center justify-between font-vazir-fd ${
                          isCompSelected ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-500'
                        }`}>
                          <span>کل: {toPersianDigits(total)}</span>
                          <span>شاغل: {toPersianDigits(occupied)}</span>
                          <span>بلاتصدی: {toPersianDigits(vacant)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Subsidiary & Affiliate Companies Breakdown inside KPI Modal */}
              {effectiveKpiCompany && subsidiaryKpiBreakdown.length > 0 && (
                <div className="bg-white rounded-2xl border border-emerald-200/90 p-4 sm:p-5 shadow-xs space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Building2 className="w-4 h-4 text-emerald-700" />
                      <h4 className="text-sm font-bold text-slate-800">
                        تفکیک شرکت‌های فرعی و تابعه ({COMPANIES[effectiveKpiCompany].shortName})
                      </h4>
                      <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                        {toPersianDigits(subsidiaryKpiBreakdown.length)} شرکت فرعی / واحد تابعه
                      </span>
                    </div>

                    {modalManagement !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalManagement('ALL');
                          setModalFamilyCode('ALL');
                        }}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>نمایش همه شرکت‌های فرعی و تابعه</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {subsidiaryKpiBreakdown.map(({ name, total, occupied, vacant, activeRequests, blocked }) => {
                      const isSubSelected = modalManagement === name;
                      const companyTotal = kpiCompanyPositions.length;
                      const subSharePct = companyTotal > 0 ? Math.round((total / companyTotal) * 100) : 0;
                      const subOccupiedPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
                      const subVacantPct = total > 0 ? Math.round((vacant / total) * 100) : 0;
                      const subReqPct = total > 0 ? Math.round((activeRequests / total) * 100) : 0;
                      const subBlockedPct = total > 0 ? Math.round((blocked / total) * 100) : 0;

                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setModalManagement(isSubSelected ? 'ALL' : name);
                            setModalFamilyCode('ALL');
                          }}
                          className={`p-3 rounded-xl border text-right transition-all cursor-pointer space-y-2 ${
                            isSubSelected
                              ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-emerald-400/70'
                              : 'bg-slate-50/70 hover:bg-white border-slate-200 hover:border-emerald-300 text-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className={`text-xs font-bold leading-snug ${isSubSelected ? 'text-white' : 'text-slate-900'}`}>
                              {name}
                            </span>
                          </div>

                          {activeKpiModal === 'total' && (
                            <div className="flex items-baseline justify-between font-vazir-fd">
                              <span className={`text-lg font-bold ${isSubSelected ? 'text-amber-300' : 'text-blue-800'}`}>
                                {toPersianDigits(total)} <span className="text-[10px] font-normal">سمت</span>
                              </span>
                              <span className={`text-[11px] font-semibold ${isSubSelected ? 'text-slate-300' : 'text-blue-600'}`}>
                                {toPersianDigits(subSharePct)}٪ از شرکت اصلی
                              </span>
                            </div>
                          )}

                          {activeKpiModal === 'occupied' && (
                            <div className="flex items-baseline justify-between font-vazir-fd">
                              <span className={`text-lg font-bold ${isSubSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                {toPersianDigits(occupied)} <span className="text-[10px] font-normal">شاغل</span>
                              </span>
                              <span className={`text-[11px] font-semibold ${isSubSelected ? 'text-slate-300' : 'text-emerald-600'}`}>
                                {toPersianDigits(subOccupiedPct)}٪ واحد
                              </span>
                            </div>
                          )}

                          {activeKpiModal === 'vacant' && (
                            <div className="flex items-baseline justify-between font-vazir-fd">
                              <span className={`text-lg font-bold ${isSubSelected ? 'text-rose-300' : 'text-rose-700'}`}>
                                {toPersianDigits(vacant)} <span className="text-[10px] font-normal">بلاتصدی</span>
                              </span>
                              <span className={`text-[11px] font-semibold ${isSubSelected ? 'text-slate-300' : 'text-rose-600'}`}>
                                {toPersianDigits(subVacantPct)}٪ واحد
                              </span>
                            </div>
                          )}

                          {activeKpiModal === 'requests_blocked' && (
                            <div className="space-y-0.5 text-[11px] font-vazir-fd font-bold">
                              <div className={isSubSelected ? 'text-amber-300' : 'text-amber-700'}>
                                درخواست فعال: {toPersianDigits(activeRequests)} ({toPersianDigits(subReqPct)}٪)
                              </div>
                              <div className={isSubSelected ? 'text-rose-300' : 'text-rose-700'}>
                                بلوکه ساختار: {toPersianDigits(blocked)} ({toPersianDigits(subBlockedPct)}٪)
                              </div>
                            </div>
                          )}

                          <div className={`text-[10px] pt-1.5 border-t flex items-center justify-between font-vazir-fd ${
                            isSubSelected ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-500'
                          }`}>
                            <span>کل: {toPersianDigits(total)}</span>
                            <span>شاغل: {toPersianDigits(occupied)}</span>
                            <span>بلاتصدی: {toPersianDigits(vacant)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tailored distribution chart matching the selected KPI section */}
              {(() => {
                const kpiChartScopePositions =
                  modalFamilyCode === 'ALL'
                    ? kpiScopedPositions
                    : kpiScopedPositions.filter(p => p.jobFamilyCode === modalFamilyCode);

                const baseScopeLabel = effectiveKpiCompany
                  ? modalManagement !== 'ALL'
                    ? `${COMPANIES[effectiveKpiCompany].shortName} — ${modalManagement}`
                    : COMPANIES[effectiveKpiCompany].name
                  : isCompanyScoped && scopedCompanyInfo
                  ? scopedCompanyInfo.name
                  : 'کل صنعت نفت (چهار شرکت اصلی و ستاد)';

                const selectedFamObj =
                  modalFamilyCode !== 'ALL'
                    ? OIL_JOB_FAMILIES.find(f => f.familyCode === modalFamilyCode) || null
                    : null;

                const kpiScopeTitle = selectedFamObj
                  ? `${selectedFamObj.familyName} (${baseScopeLabel})`
                  : baseScopeLabel;

                const buildKpiCompSeries = (
                  extractor: (list: typeof dashboardPositions) => { total: number; items: SCurveCategoryItem[] }
                ): SCurveCompanySeries[] => {
                  return scopedCompanyOrder.map(code => {
                    const compList = dashboardPositions.filter(
                      p =>
                        p.company === code &&
                        (modalFamilyCode === 'ALL' || p.jobFamilyCode === modalFamilyCode)
                    );
                    const res = extractor(compList);
                    return {
                      code,
                      name: COMPANIES[code].name,
                      shortName: COMPANIES[code].shortName,
                      total: res.total,
                      items: res.items
                    };
                  });
                };

                const KPI_PALETTE = [
                  '#2563eb',
                  '#059669',
                  '#d97706',
                  '#7c3aed',
                  '#e11d48',
                  '#0891b2',
                  '#0f766e',
                  '#4f46e5',
                  '#ea580c',
                  '#65a30d',
                  '#db2777',
                  '#64748b'
                ];

                // Helper to build ALL job-family (or sub-family if one job family is selected) buckets
                const buildFamilyOrSubFamilyBuckets = (
                  rankFilter: (p: (typeof dashboardPositions)[number]) => boolean,
                  options?: { includeZero?: boolean; includeVacancyRate?: boolean }
                ) => {
                  const includeZero = Boolean(options?.includeZero);
                  const includeVacancyRate = Boolean(options?.includeVacancyRate);
                  const isVacFn = (p: (typeof dashboardPositions)[number]) => p.occupancyStatus === "بلاتصدی";

                  if (selectedFamObj) {
                    const subCounts = selectedFamObj.subFamilies
                      .map(sf => {
                        const inSub = kpiChartScopePositions.filter(p => p.jobSubFamilyCode === sf.subFamilyCode);
                        return {
                          code: sf.subFamilyCode,
                          name: sf.subFamilyName,
                          totalInBucket: inSub.length,
                          vacantInBucket: inSub.filter(isVacFn).length,
                          count: inSub.filter(rankFilter).length
                        };
                      })
                      .filter(s => (includeZero ? s.totalInBucket > 0 : s.count > 0))
                      .sort((a, b) => b.count - a.count || b.totalInBucket - a.totalInBucket);

                    const extract = (
                      list: typeof dashboardPositions,
                      metricFilter: (p: (typeof dashboardPositions)[number]) => boolean,
                      overrideColor?: string
                    ) => {
                      const matched = list.filter(metricFilter);
                      const items: SCurveCategoryItem[] = subCounts.map((sf, idx) => {
                        const vacRate =
                          sf.totalInBucket > 0
                            ? Math.round((sf.vacantInBucket / sf.totalInBucket) * 1000) / 10
                            : 0;
                        return {
                          key: sf.code,
                          label: sf.name,
                          shortLabel: sf.name,
                          count: matched.filter(p => p.jobSubFamilyCode === sf.code).length,
                          color: overrideColor || KPI_PALETTE[idx % KPI_PALETTE.length],
                          ...(includeVacancyRate && !overrideColor
                            ? {
                                secondaryPercent: vacRate,
                                secondaryPercentLabel: "نرخ بلاتصدی",
                                secondaryMeta: `${toPersianDigits(sf.vacantInBucket)} از ${toPersianDigits(sf.totalInBucket)} سمت`
                              }
                            : {})
                        };
                      });
                      return { total: matched.length, items };
                    };

                    return {
                      isSubFamily: true,
                      bucketCount: subCounts.length,
                      unitNoun: "زیرخانواده شغلی",
                      extract
                    };
                  }

                  const famCounts = OIL_JOB_FAMILIES.map(f => {
                    const inFam = kpiChartScopePositions.filter(p => p.jobFamilyCode === f.familyCode);
                    return {
                      code: f.familyCode,
                      name: f.familyName,
                      totalInBucket: inFam.length,
                      vacantInBucket: inFam.filter(isVacFn).length,
                      count: inFam.filter(rankFilter).length
                    };
                  })
                    .filter(f => (includeZero ? f.totalInBucket > 0 : f.count > 0))
                    .sort((a, b) => b.count - a.count || b.totalInBucket - a.totalInBucket);

                  const extract = (
                    list: typeof dashboardPositions,
                    metricFilter: (p: (typeof dashboardPositions)[number]) => boolean,
                    overrideColor?: string
                  ) => {
                    const matched = list.filter(metricFilter);
                    const items: SCurveCategoryItem[] = famCounts.map((f, idx) => {
                      const vacRate =
                        f.totalInBucket > 0
                          ? Math.round((f.vacantInBucket / f.totalInBucket) * 1000) / 10
                          : 0;
                      return {
                        key: f.code,
                        label: f.name,
                        shortLabel: f.name,
                        count: matched.filter(p => p.jobFamilyCode === f.code).length,
                        color: overrideColor || KPI_PALETTE[idx % KPI_PALETTE.length],
                        ...(includeVacancyRate && !overrideColor
                          ? {
                              secondaryPercent: vacRate,
                              secondaryPercentLabel: "نرخ بلاتصدی",
                              secondaryMeta: `${toPersianDigits(f.vacantInBucket)} از ${toPersianDigits(f.totalInBucket)} سمت`
                            }
                          : {})
                      };
                    });
                    return { total: matched.length, items };
                  };

                  return {
                    isSubFamily: false,
                    bucketCount: famCounts.length,
                    unitNoun: "خانواده شغلی",
                    extract
                  };
                };

                const activeGradesInScope = buildGradeStats(kpiChartScopePositions, true).filter(
                  g => g.total > 0 || g.personalOccupied > 0
                );
                const activeGradeSet = new Set(activeGradesInScope.map(g => g.gradeEn));

                let kpiAccentColor: 'teal' | 'indigo' | 'purple' | 'emerald' | 'amber' | 'rose' | 'blue' = 'blue';
                let kpiSubViews: SCurveSubView[] = [];

                if (activeKpiModal === 'total') {
                  kpiAccentColor = 'blue';
                  const buckets = buildFamilyOrSubFamilyBuckets(() => true, { includeVacancyRate: true });
                  const totFamData = buckets.extract(kpiChartScopePositions, () => true);
                  const occFamOverlay = buckets.extract(
                    kpiChartScopePositions,
                    p => p.occupancyStatus === 'دارای شاغل',
                    '#059669'
                  );
                  const occTotalCount = occFamOverlay.total;
                  const occTotalPct =
                    kpiChartScopePositions.length > 0
                      ? Math.round((occTotalCount / kpiChartScopePositions.length) * 100)
                      : 0;

                  const extractTotalStructure = (list: typeof dashboardPositions) => ({
                    total: list.length,
                    items: [
                      {
                        key: 'occupied_active',
                        label: 'دارای شاغل (ساختار فعال)',
                        shortLabel: 'دارای شاغل',
                        count: list.filter(p => p.occupancyStatus === 'دارای شاغل' && !p.isOrgStructureBlocked).length,
                        color: '#059669'
                      },
                      {
                        key: 'vacant_requested',
                        label: 'بلاتصدی با درخواست فعال',
                        shortLabel: 'بلاتصدی (درخواست فعال)',
                        count: list.filter(
                          p =>
                            p.occupancyStatus === 'بلاتصدی' &&
                            !p.isOrgStructureBlocked &&
                            p.requestStatus !== 'بدون درخواست'
                        ).length,
                        color: '#d97706'
                      },
                      {
                        key: 'vacant_idle',
                        label: 'بلاتصدی بدون درخواست',
                        shortLabel: 'بلاتصدی (بدون درخواست)',
                        count: list.filter(
                          p =>
                            p.occupancyStatus === 'بلاتصدی' &&
                            !p.isOrgStructureBlocked &&
                            p.requestStatus === 'بدون درخواست'
                        ).length,
                        color: '#e11d48'
                      },
                      {
                        key: 'blocked_structure',
                        label: 'سمت‌های بلوکه ساختار',
                        shortLabel: 'بلوکه ساختار',
                        count: list.filter(p => Boolean(p.isOrgStructureBlocked)).length,
                        color: '#475569'
                      }
                    ]
                  });
                  const structData = extractTotalStructure(kpiChartScopePositions);
                  const unblockedCount = kpiChartScopePositions.filter(p => !p.isOrgStructureBlocked).length;
                  const unblockedPct =
                    kpiChartScopePositions.length > 0
                      ? Math.round((unblockedCount / kpiChartScopePositions.length) * 100)
                      : 0;

                  const extractTotalGrades = (
                    list: typeof dashboardPositions,
                    metric: 'total' | 'occupied'
                  ) => {
                    const stats = buildGradeStats(list, true).filter(g => activeGradeSet.has(g.gradeEn));
                    return {
                      total: stats.reduce((s, g) => s + (metric === 'total' ? g.total : g.occupied), 0),
                      items: stats.map((g, idx) => ({
                        key: g.gradeEn,
                        label:
                          g.gradeEn === NO_POSITION_GRADE_LABEL
                            ? NO_POSITION_GRADE_LABEL
                            : formatPositionGrade(g.gradeEn),
                        shortLabel:
                          g.gradeEn === NO_POSITION_GRADE_LABEL
                            ? NO_POSITION_GRADE_LABEL
                            : g.gradeEn === MISSING_DATA_LABEL
                            ? MISSING_DATA_LABEL
                            : `پایه ${toPersianDigits(g.gradeEn)}`,
                        count: metric === 'total' ? g.total : g.occupied,
                        color: metric === 'occupied' ? '#059669' : KPI_PALETTE[idx % KPI_PALETTE.length]
                      }))
                    };
                  };
                  const totGradeData = extractTotalGrades(kpiChartScopePositions, 'total');
                  const occGradeOverlay = extractTotalGrades(kpiChartScopePositions, 'occupied');

                  kpiSubViews = [
                    {
                      id: 'total_by_family',
                      label: buckets.isSubFamily ? 'به تفکیک زیرخانواده شغلی' : 'به تفکیک خانواده شغلی',
                      chartTitle: buckets.isSubFamily
                        ? 'نمودار توزیع کل سمت‌های سازمانی به تفکیک زیرخانواده‌های شغلی'
                        : 'نمودار توزیع کل سمت‌های سازمانی به تفکیک خانواده‌های شغلی',
                      unitLabel: 'سمت',
                      standardOrderLabel: `ترتیب فراوانی ${buckets.unitNoun}`,
                      insightLabel: 'نرخ تصدی کل در محدوده انتخابی',
                      insightValue: `${toPersianDigits(occTotalCount)} از ${toPersianDigits(kpiChartScopePositions.length)} سمت (${toPersianDigits(occTotalPct)}٪)`,
                      total: totFamData.total,
                      items: totFamData.items,
                      secondaryRateLabel: 'نرخ بلاتصدی',
                      companySeries: buildKpiCompSeries(l => buckets.extract(l, () => true)),
                      overlaySeries: {
                        label: 'سمت‌های دارای شاغل',
                        color: '#059669',
                        total: occFamOverlay.total,
                        items: occFamOverlay.items
                      }
                    },
                    {
                      id: 'total_by_structure',
                      label: 'وضعیت تصدی و ساختار',
                      chartTitle: 'نمودار ترکیب کل سمت‌های سازمانی بر اساس وضعیت تصدی و ساختار',
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب وضعیت سمت',
                      insightLabel: 'سمت‌های دارای ساختار فعال (غیربلوکه)',
                      insightValue: `${toPersianDigits(unblockedCount)} سمت (${toPersianDigits(unblockedPct)}٪)`,
                      total: structData.total,
                      items: structData.items,
                      companySeries: buildKpiCompSeries(extractTotalStructure)
                    },
                    {
                      id: 'total_by_grade',
                      label: 'به تفکیک پایه سمت',
                      chartTitle: 'نمودار توزیع کل سمت‌های سازمانی بر اساس پایه سمت',
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب پایه‌های سمت',
                      insightLabel: 'نرخ تصدی کل سمت‌ها',
                      insightValue: `${toPersianDigits(occTotalPct)}٪ دارای شاغل`,
                      total: totGradeData.total,
                      items: totGradeData.items,
                      companySeries: buildKpiCompSeries(l => extractTotalGrades(l, 'total')),
                      overlaySeries: {
                        label: 'سمت‌های دارای شاغل',
                        color: '#059669',
                        total: occGradeOverlay.total,
                        items: occGradeOverlay.items
                      }
                    }
                  ];
                } else if (activeKpiModal === 'occupied') {
                  kpiAccentColor = 'emerald';
                  const isOcc = (p: (typeof dashboardPositions)[number]) => p.occupancyStatus === 'دارای شاغل';
                  const buckets = buildFamilyOrSubFamilyBuckets(isOcc);
                  const occFamData = buckets.extract(kpiChartScopePositions, isOcc);
                  const totFamOverlay = buckets.extract(kpiChartScopePositions, () => true, '#2563eb');
                  const occPctScope =
                    kpiChartScopePositions.length > 0
                      ? Math.round((occFamData.total / kpiChartScopePositions.length) * 100)
                      : 0;

                  const empColors: Record<string, string> = {
                    'رسمی': '#059669',
                    'پیمانی': '#2563eb',
                    'کارگر (رسمی)': '#0891b2',
                    'قرارداد مدت معین': '#d97706',
                    'قرارداد مدت موقت': '#7c3aed',
                    'پیمانکاری': '#64748b',
                    'کارگری- قرارداد مدت موقت': '#ea580c',
                    'کارگری- پیمانکاری': '#475569'
                  };
                  const extraEmpPalette = ['#0d9488', '#db2777', '#ea580c', '#16a34a', '#4f46e5', '#ca8a04', '#9333ea', '#0284c7'];
                  const extractOccEmployment = (list: typeof dashboardPositions) => {
                    const occList = list.filter(isOcc);
                    const countsMap = new Map<string, number>();
                    let missingEmpCount = 0;
                    for (let i = 0; i < occList.length; i += 1) {
                      const emp = getPositionEmploymentType(occList[i]);
                      if (emp === MISSING_DATA_LABEL) {
                        missingEmpCount += 1;
                      } else {
                        countsMap.set(emp, (countsMap.get(emp) || 0) + 1);
                      }
                    }
                    const items: SCurveCategoryItem[] = allEmploymentTypeCategories.map((type, idx) => ({
                      key: type,
                      label: type,
                      shortLabel: type.replace('قرارداد مدت ', 'مدت '),
                      count: countsMap.get(type) || 0,
                      color: empColors[type] || extraEmpPalette[idx % extraEmpPalette.length]
                    }));
                    if (missingEmpCount > 0) {
                      items.push({
                        key: '__missing_emp__',
                        label: MISSING_DATA_LABEL,
                        shortLabel: MISSING_DATA_LABEL,
                        count: missingEmpCount,
                        color: '#94a3b8'
                      });
                    }
                    return {
                      total: occList.length,
                      items
                    };
                  };
                  const empData = extractOccEmployment(kpiChartScopePositions);
                  const occScopeList = kpiChartScopePositions.filter(isOcc);
                  const permanentCount = occScopeList.filter(p => {
                    const t = getPositionEmploymentType(p);
                    return t === 'رسمی' || t === 'پیمانی' || t === 'کارگر (رسمی)';
                  }).length;
                  const permanentPct =
                    occScopeList.length > 0 ? Math.round((permanentCount / occScopeList.length) * 100) : 0;

                  const extractOccGrades = (
                    list: typeof dashboardPositions,
                    mode: 'pos' | 'personal'
                  ) => {
                    const stats = buildGradeStats(list, true).filter(
                      g => activeGradeSet.has(g.gradeEn) && (g.occupied > 0 || g.personalOccupied > 0 || g.total > 0)
                    );
                    return {
                      total: stats.reduce((s, g) => s + (mode === 'pos' ? g.occupied : g.personalOccupied), 0),
                      items: stats.map((g, idx) => ({
                        key: g.gradeEn,
                        label: g.gradeEn === 'بدون پایه شخصی'
                          ? 'بدون پایه شخصی'
                          : g.gradeEn === NO_POSITION_GRADE_LABEL
                          ? NO_POSITION_GRADE_LABEL
                          : g.gradeEn === MISSING_DATA_LABEL
                          ? MISSING_DATA_LABEL
                          : formatPositionGrade(g.gradeEn),
                        shortLabel: g.gradeEn === 'بدون پایه شخصی'
                          ? 'بدون پایه'
                          : g.gradeEn === NO_POSITION_GRADE_LABEL
                          ? NO_POSITION_GRADE_LABEL
                          : g.gradeEn === MISSING_DATA_LABEL
                          ? MISSING_DATA_LABEL
                          : `پایه ${toPersianDigits(g.gradeEn)}`,
                        count: mode === 'pos' ? g.occupied : g.personalOccupied,
                        color: g.gradeEn === 'بدون پایه شخصی' ? '#94a3b8' : mode === 'personal' ? '#d97706' : KPI_PALETTE[idx % KPI_PALETTE.length]
                      }))
                    };
                  };
                  const occPosGradeData = extractOccGrades(kpiChartScopePositions, 'pos');
                  const occPerGradeOverlay = extractOccGrades(kpiChartScopePositions, 'personal');
                  const alignCounts = getGradeAlignmentCounts(occScopeList);
                  const sameGradePct =
                    alignCounts.officialPersonalCount > 0
                      ? Math.round((alignCounts.sameGradeCount / alignCounts.officialPersonalCount) * 100)
                      : 0;

                  kpiSubViews = [
                    {
                      id: 'occ_by_family',
                      label: buckets.isSubFamily ? 'به تفکیک زیرخانواده شغلی' : 'به تفکیک خانواده شغلی',
                      chartTitle: buckets.isSubFamily
                        ? 'نمودار توزیع سمت‌های دارای شاغل به تفکیک زیرخانواده‌های شغلی'
                        : 'نمودار توزیع سمت‌های دارای شاغل به تفکیک خانواده‌های شغلی',
                      unitLabel: 'شاغل',
                      standardOrderLabel: `ترتیب فراوانی ${buckets.unitNoun}`,
                      insightLabel: 'نسبت تصدی در برابر کل سمت‌های سازمانی',
                      insightValue: `${toPersianDigits(occFamData.total)} از ${toPersianDigits(kpiChartScopePositions.length)} سمت (${toPersianDigits(occPctScope)}٪)`,
                      emptyMessage: 'در این محدوده سمت دارای شاغل ثبت نشده است.',
                      total: occFamData.total,
                      items: occFamData.items,
                      companySeries: buildKpiCompSeries(l => buckets.extract(l, isOcc)),
                      overlaySeries: {
                        label: 'کل سمت‌های سازمانی',
                        color: '#2563eb',
                        total: totFamOverlay.total,
                        items: totFamOverlay.items
                      }
                    },
                    {
                      id: 'occ_by_employment',
                      label: 'به تفکیک رابطه استخدامی',
                      chartTitle: 'نمودار توزیع شاغلین به تفکیک نوع رابطه استخدامی',
                      unitLabel: 'نفر',
                      standardOrderLabel: 'ترتیب روابط استخدامی',
                      insightLabel: 'سهم نیروهای رسمی، پیمانی و کارگر رسمی',
                      insightValue: `${toPersianDigits(permanentCount)} نفر (${toPersianDigits(permanentPct)}٪)`,
                      emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                      total: empData.total,
                      items: empData.items,
                      companySeries: buildKpiCompSeries(extractOccEmployment)
                    },
                    {
                      id: 'occ_by_grade',
                      label: 'پایه سمت و پایه شخصی',
                      chartTitle: 'نمودار مقایسه پایه سمت‌های دارای شاغل با پایه شخصی شاغلین',
                      unitLabel: 'نفر',
                      standardOrderLabel: 'ترتیب پایه‌های سمت',
                      insightLabel: 'تطابق پایه شخصی با پایه سمت (Same Grade)',
                      insightValue: `${toPersianDigits(alignCounts.sameGradeCount)} نفر (${toPersianDigits(sameGradePct)}٪)`,
                      emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                      total: occPosGradeData.total,
                      items: occPosGradeData.items,
                      companySeries: buildKpiCompSeries(l => extractOccGrades(l, 'pos')),
                      overlaySeries: {
                        label: 'پایه شخصی شاغلین',
                        color: '#d97706',
                        total: occPerGradeOverlay.total,
                        items: occPerGradeOverlay.items
                      }
                    }
                  ];
                } else if (activeKpiModal === 'vacant') {
                  kpiAccentColor = 'rose';
                  const isVac = (p: (typeof dashboardPositions)[number]) => p.occupancyStatus === 'بلاتصدی';
                  const isVacWithReq = (p: (typeof dashboardPositions)[number]) =>
                    p.occupancyStatus === 'بلاتصدی' && p.requestStatus !== 'بدون درخواست';
                  const buckets = buildFamilyOrSubFamilyBuckets(isVac, {
                    includeZero: true,
                    includeVacancyRate: true
                  });
                  const vacFamData = buckets.extract(kpiChartScopePositions, isVac);
                  const vacReqOverlay = buckets.extract(kpiChartScopePositions, isVacWithReq, '#d97706');
                  const vacPctScope =
                    kpiChartScopePositions.length > 0
                      ? Math.round((vacFamData.total / kpiChartScopePositions.length) * 100)
                      : 0;

                  const extractVacActionState = (list: typeof dashboardPositions) => {
                    const vacList = list.filter(isVac);
                    return {
                      total: vacList.length,
                      items: [
                        {
                          key: 'vac_active_req',
                          label: 'بلاتصدی با درخواست فعال جذب',
                          shortLabel: 'دارای درخواست فعال',
                          count: vacList.filter(
                            p =>
                              !p.isOrgStructureBlocked &&
                              p.requestStatus !== 'بدون درخواست' &&
                              p.requestStatus !== 'عدم تائید'
                          ).length,
                          color: '#d97706'
                        },
                        {
                          key: 'vac_no_req',
                          label: 'بلاتصدی آماده ثبت درخواست (بدون درخواست)',
                          shortLabel: 'بدون درخواست',
                          count: vacList.filter(
                            p => !p.isOrgStructureBlocked && p.requestStatus === 'بدون درخواست'
                          ).length,
                          color: '#e11d48'
                        },
                        {
                          key: 'vac_rejected',
                          label: 'دارای درخواست عدم تائید شده',
                          shortLabel: 'عدم تائید شده',
                          count: vacList.filter(
                            p => !p.isOrgStructureBlocked && p.requestStatus === 'عدم تائید'
                          ).length,
                          color: '#9333ea'
                        },
                        {
                          key: 'vac_blocked',
                          label: 'سمت‌های بلاتصدی بلوکه ساختار',
                          shortLabel: 'بلوکه ساختار',
                          count: vacList.filter(p => Boolean(p.isOrgStructureBlocked)).length,
                          color: '#475569'
                        }
                      ]
                    };
                  };
                  const vacStateData = extractVacActionState(kpiChartScopePositions);
                  const vacActiveReqCount = vacStateData.items[0].count;
                  const vacActiveReqPct =
                    vacStateData.total > 0 ? Math.round((vacActiveReqCount / vacStateData.total) * 100) : 0;

                  const extractVacGrades = (list: typeof dashboardPositions) => {
                    const stats = buildGradeStats(list, true).filter(g => activeGradeSet.has(g.gradeEn));
                    return {
                      total: stats.reduce((s, g) => s + g.vacant, 0),
                      items: stats.map((g, idx) => ({
                        key: g.gradeEn,
                        label:
                          g.gradeEn === NO_POSITION_GRADE_LABEL
                            ? NO_POSITION_GRADE_LABEL
                            : formatPositionGrade(g.gradeEn),
                        shortLabel:
                          g.gradeEn === NO_POSITION_GRADE_LABEL
                            ? NO_POSITION_GRADE_LABEL
                            : g.gradeEn === MISSING_DATA_LABEL
                            ? MISSING_DATA_LABEL
                            : `پایه ${toPersianDigits(g.gradeEn)}`,
                        count: g.vacant,
                        color: KPI_PALETTE[idx % KPI_PALETTE.length]
                      }))
                    };
                  };
                  const vacGradeData = extractVacGrades(kpiChartScopePositions);

                  kpiSubViews = [
                    {
                      id: 'vac_by_family',
                      label: buckets.isSubFamily ? 'به تفکیک زیرخانواده شغلی' : 'به تفکیک خانواده شغلی',
                      chartTitle: buckets.isSubFamily
                        ? 'نمودار توزیع سمت‌های بلاتصدی به تفکیک زیرخانواده‌های شغلی'
                        : 'نمودار توزیع سمت‌های بلاتصدی به تفکیک خانواده‌های شغلی',
                      unitLabel: 'سمت بلاتصدی',
                      standardOrderLabel: `ترتیب فراوانی ${buckets.unitNoun}`,
                      insightLabel: 'نرخ کل سمت‌های بلاتصدی در محدوده',
                      insightValue: `${toPersianDigits(vacFamData.total)} از ${toPersianDigits(kpiChartScopePositions.length)} سمت (${toPersianDigits(vacPctScope)}٪)`,
                      emptyMessage: 'در این محدوده سمت بلاتصدی وجود ندارد.',
                      total: vacFamData.total,
                      items: vacFamData.items,
                      includeZeroItems: true,
                      secondaryRateLabel: 'نرخ بلاتصدی',
                      companySeries: buildKpiCompSeries(l => buckets.extract(l, isVac)),
                      overlaySeries: {
                        label: 'بلاتصدی دارای درخواست جذب',
                        color: '#d97706',
                        total: vacReqOverlay.total,
                        items: vacReqOverlay.items
                      }
                    },
                    {
                      id: 'vac_by_state',
                      label: 'وضعیت درخواست و بلوکه',
                      chartTitle: 'نمودار وضعیت اقدام و فرایند جذب در سمت‌های بلاتصدی',
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب وضعیت اقدام',
                      insightLabel: 'پوشش درخواست فعال جذب در سمت‌های بلاتصدی',
                      insightValue: `${toPersianDigits(vacActiveReqCount)} از ${toPersianDigits(vacStateData.total)} بلاتصدی (${toPersianDigits(vacActiveReqPct)}٪)`,
                      emptyMessage: 'در این محدوده سمت بلاتصدی وجود ندارد.',
                      total: vacStateData.total,
                      items: vacStateData.items,
                      companySeries: buildKpiCompSeries(extractVacActionState)
                    },
                    {
                      id: 'vac_by_grade',
                      label: 'به تفکیک پایه سمت',
                      chartTitle: 'نمودار توزیع سمت‌های بلاتصدی بر اساس پایه سمت',
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب پایه‌های سمت',
                      insightLabel: 'سهم سمت‌های بلاتصدی از کل محدوده',
                      insightValue: `${toPersianDigits(vacGradeData.total)} سمت (${toPersianDigits(vacPctScope)}٪)`,
                      emptyMessage: 'در این محدوده سمت بلاتصدی وجود ندارد.',
                      total: vacGradeData.total,
                      items: vacGradeData.items,
                      companySeries: buildKpiCompSeries(extractVacGrades)
                    }
                  ];
                } else if (activeKpiModal === 'requests_blocked') {
                  kpiAccentColor = 'amber';
                  const matchesBox4 = (p: (typeof dashboardPositions)[number]) => {
                    if (box4Filter === 'ACTIVE_REQUESTS') return p.requestStatus !== 'بدون درخواست';
                    if (box4Filter === 'BLOCKED') return Boolean(p.isOrgStructureBlocked);
                    return p.requestStatus !== 'بدون درخواست' || Boolean(p.isOrgStructureBlocked);
                  };
                  const isBlocked = (p: (typeof dashboardPositions)[number]) => Boolean(p.isOrgStructureBlocked);
                  const isActiveReq = (p: (typeof dashboardPositions)[number]) => p.requestStatus !== 'بدون درخواست';

                  const buckets = buildFamilyOrSubFamilyBuckets(matchesBox4);
                  const rbFamData = buckets.extract(kpiChartScopePositions, matchesBox4);
                  const rbBlockedOverlay =
                    box4Filter === 'ALL'
                      ? buckets.extract(kpiChartScopePositions, isBlocked, '#e11d48')
                      : null;

                  const scopeMatchedList = kpiChartScopePositions.filter(matchesBox4);
                  const scopeActiveReqCount = kpiChartScopePositions.filter(isActiveReq).length;
                  const scopeBlockedCount = kpiChartScopePositions.filter(isBlocked).length;

                  const activeStatusesList = REQUEST_STATUSES.filter(st => st !== 'بدون درخواست').filter(st =>
                    kpiChartScopePositions.some(p => p.requestStatus === st)
                  );
                  const statusShortLabel = (st: string) => {
                    if (st === 'در انتظار تایید رئیس برنامه‌ریزی') return 'انتظار رئیس برنامه‌ریزی';
                    if (st === 'تایید رئیس برنامه‌ریزی') return 'تایید رئیس برنامه‌ریزی';
                    if (st === 'تایید مدیر منابع انسانی') return 'تایید مدیر منابع انسانی';
                    if (st === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی') return 'تایید نهایی معاون';
                    if (st === 'در حال اجرای فرایند جذب') return 'در حال اجرای جذب';
                    if (st === 'درخواست حذف از نیاز جذب') return 'درخواست حذف نیاز';
                    return st;
                  };
                  const statusColorMap: Record<string, string> = {
                    'در انتظار تایید رئیس برنامه‌ریزی': '#f59e0b',
                    'تایید رئیس برنامه‌ریزی': '#0ea5e9',
                    'تایید مدیر منابع انسانی': '#2563eb',
                    'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی': '#059669',
                    'در حال اجرای فرایند جذب': '#7c3aed',
                    'تکمیل جذب': '#0d9488',
                    'درخواست حذف از نیاز جذب': '#ea580c',
                    'عدم تائید': '#e11d48'
                  };

                  const extractRbWorkflow = (list: typeof dashboardPositions) => {
                    const matched = list.filter(matchesBox4);
                    if (box4Filter === 'BLOCKED') {
                      return {
                        total: matched.length,
                        items: [
                          {
                            key: 'blk_vac_no_req',
                            label: 'بلوکه بلاتصدی (بدون درخواست)',
                            shortLabel: 'بلوکه بلاتصدی',
                            count: matched.filter(
                              p => p.occupancyStatus === 'بلاتصدی' && p.requestStatus === 'بدون درخواست'
                            ).length,
                            color: '#e11d48'
                          },
                          {
                            key: 'blk_vac_with_req',
                            label: 'بلوکه بلاتصدی (دارای درخواست)',
                            shortLabel: 'بلوکه با درخواست',
                            count: matched.filter(
                              p => p.occupancyStatus === 'بلاتصدی' && p.requestStatus !== 'بدون درخواست'
                            ).length,
                            color: '#d97706'
                          },
                          {
                            key: 'blk_occupied',
                            label: 'بلوکه دارای شاغل فعلی',
                            shortLabel: 'بلوکه دارای شاغل',
                            count: matched.filter(p => p.occupancyStatus === 'دارای شاغل').length,
                            color: '#475569'
                          }
                        ]
                      };
                    }

                    const items: SCurveCategoryItem[] = activeStatusesList.map(st => ({
                      key: st,
                      label: st,
                      shortLabel: statusShortLabel(st),
                      count: matched.filter(p => p.requestStatus === st).length,
                      color: statusColorMap[st] || '#2563eb'
                    }));

                    if (box4Filter === 'ALL') {
                      items.push({
                        key: 'blocked_no_req',
                        label: 'بلوکه ساختار (بدون درخواست)',
                        shortLabel: 'بلوکه ساختار',
                        count: matched.filter(p => p.isOrgStructureBlocked && p.requestStatus === 'بدون درخواست').length,
                        color: '#475569'
                      });
                    }

                    return { total: matched.length, items };
                  };
                  const rbWorkflowData = extractRbWorkflow(kpiChartScopePositions);

                  const shortPlanLabelKpi = (plan: string): string => {
                    if (plan.includes('بند (ج)')) return 'بند (ج) ماده ۸۷';
                    if (plan === 'در دست اقدام برنامه ریزی انتصابات') return 'برنامه‌ریزی انتصابات';
                    if (plan === 'جذب نیروی قرارداد مدت معین') return 'قرارداد مدت معین';
                    if (plan === 'انتقال/کاریابی در سطح صنعت نفت') return 'انتقال سطح صنعت';
                    if (plan === 'انتقال/کاریابی در سطح شرکت') return 'انتقال درون‌شرکتی';
                    if (plan === 'مامور از سایر سازمان های دولتی') return 'مامور سایر دستگاه‌ها';
                    if (plan === 'فراخوان آزمون استخدامی') return 'آزمون استخدامی';
                    return plan;
                  };

                  const activePlansPresent = activeRecruitmentPlans.filter(plan =>
                    kpiChartScopePositions.some(p => matchesBox4(p) && getPrimaryPlan(p) === plan)
                  );
                  const extractRbPlans = (list: typeof dashboardPositions) => {
                    const matched = list.filter(matchesBox4);
                    const items: SCurveCategoryItem[] = activePlansPresent.map((plan, idx) => ({
                      key: plan,
                      label: plan,
                      shortLabel: shortPlanLabelKpi(plan),
                      count: matched.filter(p => getPrimaryPlan(p) === plan).length,
                      color: PLAN_COLORS[idx % PLAN_COLORS.length]
                    }));
                    const unplannedInMatch = matched.filter(
                      p => !getPrimaryPlan(p) || !activeRecruitmentPlans.includes(getPrimaryPlan(p) as (typeof activeRecruitmentPlans)[number])
                    ).length;
                    if (unplannedInMatch > 0 || items.length === 0) {
                      items.push({
                        key: '__unplanned__',
                        label: 'فاقد شیوه جذب مصوب / در حال بررسی',
                        shortLabel: 'فاقد شیوه مصوب',
                        count: unplannedInMatch,
                        color: '#64748b'
                      });
                    }
                    return { total: matched.length, items };
                  };
                  const rbPlansData = extractRbPlans(kpiChartScopePositions);
                  const plannedRbCount = scopeMatchedList.filter(
                    p => getPrimaryPlan(p) && activeRecruitmentPlans.includes(getPrimaryPlan(p) as (typeof activeRecruitmentPlans)[number])
                  ).length;
                  const plannedRbPct =
                    scopeMatchedList.length > 0 ? Math.round((plannedRbCount / scopeMatchedList.length) * 100) : 0;

                  const filterHeadingSuffix =
                    box4Filter === 'ACTIVE_REQUESTS'
                      ? ' (فقط درخواست‌های فعال جذب)'
                      : box4Filter === 'BLOCKED'
                      ? ' (فقط سمت‌های بلوکه ساختار)'
                      : ' (درخواست‌های فعال و بلوکه ساختار)';

                  kpiSubViews = [
                    {
                      id: 'rb_by_family',
                      label: buckets.isSubFamily ? 'به تفکیک زیرخانواده شغلی' : 'به تفکیک خانواده شغلی',
                      chartTitle: `نمودار توزیع ${buckets.isSubFamily ? 'زیرخانواده‌های شغلی' : 'خانواده‌های شغلی'}${filterHeadingSuffix}`,
                      unitLabel: 'سمت',
                      standardOrderLabel: `ترتیب فراوانی ${buckets.unitNoun}`,
                      insightLabel:
                        box4Filter === 'BLOCKED'
                          ? 'تعداد سمت‌های بلوکه ساختار'
                          : box4Filter === 'ACTIVE_REQUESTS'
                          ? 'تعداد درخواست‌های فعال جذب'
                          : 'ترکیب درخواست فعال و بلوکه ساختار',
                      insightValue:
                        box4Filter === 'BLOCKED'
                          ? `${toPersianDigits(scopeBlockedCount)} سمت بلوکه`
                          : box4Filter === 'ACTIVE_REQUESTS'
                          ? `${toPersianDigits(scopeActiveReqCount)} درخواست فعال`
                          : `${toPersianDigits(scopeActiveReqCount)} درخواست فعال | ${toPersianDigits(scopeBlockedCount)} بلوکه`,
                      emptyMessage: 'در این محدوده سمتی با شرایط انتخابی وجود ندارد.',
                      total: rbFamData.total,
                      items: rbFamData.items,
                      companySeries: buildKpiCompSeries(l => buckets.extract(l, matchesBox4)),
                      overlaySeries: rbBlockedOverlay
                        ? {
                            label: 'سمت‌های بلوکه ساختار',
                            color: '#e11d48',
                            total: rbBlockedOverlay.total,
                            items: rbBlockedOverlay.items
                          }
                        : null
                    },
                    {
                      id: 'rb_by_workflow',
                      label: box4Filter === 'BLOCKED' ? 'وضعیت تصدی بلوکه‌ها' : 'مراحل فرایند تایید و بلوکه',
                      chartTitle:
                        box4Filter === 'BLOCKED'
                          ? 'نمودار وضعیت تصدی و درخواست در سمت‌های بلوکه ساختار'
                          : 'نمودار توزیع سمت‌ها بر اساس مراحل تایید درخواست و بلوکه ساختار',
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب مراحل فرایند',
                      insightLabel:
                        box4Filter === 'BLOCKED' ? 'بلوکه ساختار بلاتصدی' : 'سمت‌های دارای درخواست فعال در جریان',
                      insightValue:
                        box4Filter === 'BLOCKED'
                          ? `${toPersianDigits(scopeMatchedList.filter(p => p.occupancyStatus === 'بلاتصدی').length)} سمت`
                          : `${toPersianDigits(scopeActiveReqCount)} درخواست`,
                      emptyMessage: 'در این محدوده موردی برای نمایش وجود ندارد.',
                      total: rbWorkflowData.total,
                      items: rbWorkflowData.items,
                      companySeries: buildKpiCompSeries(extractRbWorkflow)
                    },
                    {
                      id: 'rb_by_plan',
                      label: 'بر اساس شیوه و برنامه جذب',
                      chartTitle: `نمودار توزیع شیوه‌های جذب${filterHeadingSuffix}`,
                      unitLabel: 'سمت',
                      standardOrderLabel: 'ترتیب شیوه‌های جذب',
                      insightLabel: 'پوشش برنامه جذب مصوب در این سمت‌ها',
                      insightValue: `${toPersianDigits(plannedRbCount)} از ${toPersianDigits(scopeMatchedList.length)} سمت (${toPersianDigits(plannedRbPct)}٪)`,
                      emptyMessage: 'در این محدوده موردی برای نمایش وجود ندارد.',
                      total: rbPlansData.total,
                      items: rbPlansData.items,
                      companySeries: buildKpiCompSeries(extractRbPlans)
                    }
                  ];
                }

                return (
                  <DomainSCurveChart
                    key={`${activeKpiModal}-${modalFamilyCode}-${box4Filter}`}
                    scopeTitle={kpiScopeTitle}
                    subViews={kpiSubViews}
                    selectedCompanyCode={effectiveKpiCompany || 'ALL'}
                    hasSubsidiaryFilter={Boolean(effectiveKpiCompany && modalManagement !== 'ALL')}
                    isCompanyScoped={isCompanyScoped}
                    hasCustomScopeFilter={modalFamilyCode !== 'ALL'}
                    accentColor={kpiAccentColor}
                  />
                );
              })()}

              {/* Complete Job Family Grid (No max-height truncation) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-wrap">
                    <BarChart3 className="w-4 h-4 text-slate-700" />
                    <h4 className="text-sm font-bold text-slate-800">
                      آمار کامل تمامی خانواده‌های شغلی ({toPersianDigits(modalJobFamilyBreakdown.length)} خانواده فعال)
                    </h4>
                    {modalCompanyCode !== 'ALL' && (
                      <span className="text-xs px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 font-medium">
                        {COMPANIES[modalCompanyCode].name}
                      </span>
                    )}
                  </div>

                  {modalFamilyCode !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setModalFamilyCode('ALL')}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>نمایش همه خانواده‌های شغلی</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {[...modalJobFamilyBreakdown]
                    .sort((a, b) => {
                      if (activeKpiModal === 'occupied') return b.occupied - a.occupied;
                      if (activeKpiModal === 'vacant') return b.vacant - a.vacant;
                      if (activeKpiModal === 'requests_blocked') return (b.activeRequests + b.blocked) - (a.activeRequests + a.blocked);
                      return b.total - a.total;
                    })
                    .map(({ fam, total, occupied, vacant, activeRequests, blocked }) => {
                      const isSelected = modalFamilyCode === fam.familyCode;
                      const scopedTotalCount = kpiScopedPositions.length;
                      const sharePct = scopedTotalCount > 0 ? Math.round((total / scopedTotalCount) * 100) : 0;
                      const occupiedPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
                      const vacantPct = total > 0 ? Math.round((vacant / total) * 100) : 0;
                      const reqPct = total > 0 ? Math.round((activeRequests / total) * 100) : 0;
                      const blockedPct = total > 0 ? Math.round((blocked / total) * 100) : 0;

                      const primaryBarPct =
                        activeKpiModal === 'total'
                          ? sharePct
                          : activeKpiModal === 'occupied'
                          ? occupiedPct
                          : activeKpiModal === 'vacant'
                          ? vacantPct
                          : reqPct;

                      return (
                        <button
                          key={fam.familyCode}
                          type="button"
                          onClick={() => setModalFamilyCode(isSelected ? 'ALL' : fam.familyCode)}
                          className={`p-3.5 rounded-xl border text-right transition-all space-y-2.5 cursor-pointer ${
                            isSelected
                              ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-amber-400/60'
                              : 'bg-slate-50/70 hover:bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className={`text-xs font-bold leading-snug ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                                {fam.familyName}
                              </div>
                            </div>

                            <div className="text-left font-vazir-fd shrink-0">
                              {activeKpiModal === 'total' && (
                                <div>
                                  <span className={`text-base font-bold ${isSelected ? 'text-amber-300' : 'text-blue-800'}`}>
                                    {toPersianDigits(total)}
                                  </span>
                                  <span className={`block text-[10px] ${isSelected ? 'text-slate-300' : 'text-blue-600'}`}>
                                    {toPersianDigits(sharePct)}٪ از کل
                                  </span>
                                </div>
                              )}
                              {activeKpiModal === 'occupied' && (
                                <div>
                                  <span className={`text-base font-bold ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    {toPersianDigits(occupied)}
                                  </span>
                                  <span className={`block text-[10px] ${isSelected ? 'text-slate-300' : 'text-emerald-600'}`}>
                                    {toPersianDigits(occupiedPct)}٪ شاغل
                                  </span>
                                </div>
                              )}
                              {activeKpiModal === 'vacant' && (
                                <div>
                                  <span className={`text-base font-bold ${isSelected ? 'text-rose-300' : 'text-rose-700'}`}>
                                    {toPersianDigits(vacant)}
                                  </span>
                                  <span className={`block text-[10px] ${isSelected ? 'text-slate-300' : 'text-rose-600'}`}>
                                    {toPersianDigits(vacantPct)}٪ بلاتصدی
                                  </span>
                                </div>
                              )}
                              {activeKpiModal === 'requests_blocked' && (
                                <div className="space-y-0.5 text-[10px]">
                                  <div className={isSelected ? 'text-amber-300 font-bold' : 'text-amber-700 font-bold'}>
                                    {toPersianDigits(activeRequests)} درخواست ({toPersianDigits(reqPct)}٪)
                                  </div>
                                  <div className={isSelected ? 'text-rose-300 font-bold' : 'text-rose-700 font-bold'}>
                                    {toPersianDigits(blocked)} بلوکه ({toPersianDigits(blockedPct)}٪)
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className={`flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg border ${
                            isSelected ? 'bg-slate-800/70 border-slate-700' : 'bg-white/80 border-slate-200/70'
                          }`}>
                            <div className="shrink-0">
                              {(() => {
                                const radius = 16;
                                const circumference = 2 * Math.PI * radius;
                                const trackColor = isSelected ? '#334155' : '#e2e8f0';

                                if (activeKpiModal === 'requests_blocked') {
                                  const reqLen = (reqPct / 100) * circumference;
                                  const clampedBlockedPct = Math.min(blockedPct, Math.max(0, 100 - reqPct));
                                  const blockedLen = (clampedBlockedPct / 100) * circumference;
                                  const blockedOffset = -(reqPct / 100) * circumference;
                                  return (
                                    <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-label="نمودار دایره‌ای درخواست و بلوکه">
                                      <circle cx="32" cy="32" r={radius} fill="none" stroke={trackColor} strokeWidth="32" />
                                      {reqPct > 0 && (
                                        <circle
                                          cx="32"
                                          cy="32"
                                          r={radius}
                                          fill="none"
                                          stroke="#f59e0b"
                                          strokeWidth="32"
                                          strokeDasharray={`${reqLen} ${circumference}`}
                                          transform="rotate(-90 32 32)"
                                        />
                                      )}
                                      {clampedBlockedPct > 0 && (
                                        <circle
                                          cx="32"
                                          cy="32"
                                          r={radius}
                                          fill="none"
                                          stroke="#f43f5e"
                                          strokeWidth="32"
                                          strokeDasharray={`${blockedLen} ${circumference}`}
                                          strokeDashoffset={blockedOffset}
                                          transform="rotate(-90 32 32)"
                                        />
                                      )}
                                    </svg>
                                  );
                                }

                                const sliceColor =
                                  activeKpiModal === 'total'
                                    ? '#3b82f6'
                                    : activeKpiModal === 'occupied'
                                    ? '#10b981'
                                    : '#f43f5e';
                                const secondaryColor =
                                  activeKpiModal === 'occupied'
                                    ? (isSelected ? '#475569' : '#fecdd3')
                                    : activeKpiModal === 'vacant'
                                    ? (isSelected ? '#475569' : '#a7f3d0')
                                    : trackColor;
                                const sliceLen = (primaryBarPct / 100) * circumference;

                                return (
                                  <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-label="نمودار دایره‌ای آمار خانواده شغلی">
                                    <circle cx="32" cy="32" r={radius} fill="none" stroke={secondaryColor} strokeWidth="32" />
                                    {primaryBarPct > 0 && (
                                      <circle
                                        cx="32"
                                        cy="32"
                                        r={radius}
                                        fill="none"
                                        stroke={sliceColor}
                                        strokeWidth="32"
                                        strokeDasharray={`${sliceLen} ${circumference}`}
                                        transform="rotate(-90 32 32)"
                                      />
                                    )}
                                  </svg>
                                );
                              })()}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1 text-[10px]">
                              {activeKpiModal === 'total' && (
                                <>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                                      <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>سهم این خانواده</span>
                                    </span>
                                    <span className={`font-vazir-fd font-bold ${isSelected ? 'text-blue-300' : 'text-blue-700'}`}>
                                      {toPersianDigits(sharePct)}٪
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-slate-600' : 'bg-slate-300'}`} />
                                      <span className={isSelected ? 'text-slate-400' : 'text-slate-500'}>سایر خانواده‌ها</span>
                                    </span>
                                    <span className={`font-vazir-fd ${isSelected ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {toPersianDigits(Math.max(0, 100 - sharePct))}٪
                                    </span>
                                  </div>
                                </>
                              )}

                              {activeKpiModal === 'occupied' && (
                                <>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                      <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>دارای شاغل</span>
                                    </span>
                                    <span className={`font-vazir-fd font-bold ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                      {toPersianDigits(occupiedPct)}٪
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-slate-500' : 'bg-rose-200'}`} />
                                      <span className={isSelected ? 'text-slate-400' : 'text-slate-500'}>بلاتصدی</span>
                                    </span>
                                    <span className={`font-vazir-fd ${isSelected ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {toPersianDigits(vacantPct)}٪
                                    </span>
                                  </div>
                                </>
                              )}

                              {activeKpiModal === 'vacant' && (
                                <>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                                      <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>بلاتصدی</span>
                                    </span>
                                    <span className={`font-vazir-fd font-bold ${isSelected ? 'text-rose-300' : 'text-rose-700'}`}>
                                      {toPersianDigits(vacantPct)}٪
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-slate-500' : 'bg-emerald-200'}`} />
                                      <span className={isSelected ? 'text-slate-400' : 'text-slate-500'}>دارای شاغل</span>
                                    </span>
                                    <span className={`font-vazir-fd ${isSelected ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {toPersianDigits(occupiedPct)}٪
                                    </span>
                                  </div>
                                </>
                              )}

                              {activeKpiModal === 'requests_blocked' && (
                                <>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                      <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>درخواست فعال</span>
                                    </span>
                                    <span className={`font-vazir-fd font-bold ${isSelected ? 'text-amber-300' : 'text-amber-700'}`}>
                                      {toPersianDigits(reqPct)}٪
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                                      <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>بلوکه ساختار</span>
                                    </span>
                                    <span className={`font-vazir-fd font-bold ${isSelected ? 'text-rose-300' : 'text-rose-700'}`}>
                                      {toPersianDigits(blockedPct)}٪
                                    </span>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div className={`flex items-center justify-between text-[10px] pt-1 border-t ${
                            isSelected ? 'border-slate-700 text-slate-300' : 'border-slate-200/80 text-slate-500'
                          }`}>
                            <span>کل: <strong className="font-vazir-fd">{toPersianDigits(total)}</strong></span>
                            <span>شاغل: <strong className="font-vazir-fd">{toPersianDigits(occupied)}</strong></span>
                            <span>بلاتصدی: <strong className="font-vazir-fd">{toPersianDigits(vacant)}</strong></span>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Complete Matching Positions Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-slate-800">
                      فهرست کامل سمت‌های مرتبط ({toPersianDigits(modalPositions.length)} سمت)
                    </h4>
                    {modalManagement !== 'ALL' && (
                      <span className="text-xs px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 font-medium">
                        واحد تابعه: {modalManagement}
                      </span>
                    )}
                    {modalFamilyCode !== 'ALL' && (
                      <span className="text-xs px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-medium">
                        خانواده: {OIL_JOB_FAMILIES.find(f => f.familyCode === modalFamilyCode)?.familyName}
                      </span>
                    )}
                  </div>

                  {activeKpiModal === 'requests_blocked' && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setBox4Filter('ALL')}
                        className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
                          box4Filter === 'ALL'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        همه موارد
                      </button>
                      <button
                        type="button"
                        onClick={() => setBox4Filter('ACTIVE_REQUESTS')}
                        className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
                          box4Filter === 'ACTIVE_REQUESTS'
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                        }`}
                      >
                        فقط درخواست‌های فعال ({toPersianDigits(scopedActiveRequestsCount)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBox4Filter('BLOCKED')}
                        className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
                          box4Filter === 'BLOCKED'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                        }`}
                      >
                        فقط بلوکه ساختار ({toPersianDigits(scopedBlockedCount)})
                      </button>
                    </div>
                  )}
                </div>

                {modalPositions.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    موردی با فیلتر انتخاب‌شده یافت نشد.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[55vh] overflow-y-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 font-bold">ردیف</th>
                          <th className="py-2.5 px-3 font-bold">شماره سمت</th>
                          <th className="py-2.5 px-3 font-bold">عنوان سمت</th>
                          <th className="py-2.5 px-3 font-bold">شرکت / واحد سازمانی</th>
                          <th className="py-2.5 px-3 font-bold">خانواده شغلی</th>
                          <th className="py-2.5 px-3 font-bold">وضعیت تصدی</th>
                          <th className="py-2.5 px-3 font-bold">وضعیت درخواست / ساختار</th>
                          <th className="py-2.5 px-3 font-bold text-center">شناسنامه</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {modalPositions
                          .slice((kpiModalPage - 1) * KPI_PAGE_SIZE, kpiModalPage * KPI_PAGE_SIZE)
                          .map((pos, idx) => {
                            const rowNum = (kpiModalPage - 1) * KPI_PAGE_SIZE + idx + 1;
                            const occBadge = getOccupancyBadgeClass(pos.occupancyStatus);
                            const reqBadge = getRequestStatusBadgeClass(pos.requestStatus);
                            const compName = COMPANIES[pos.company]?.shortName || pos.company;
                            return (
                              <tr key={pos.id} className="hover:bg-slate-50/90 transition-colors">
                                <td className="py-2.5 px-3 font-vazir-fd text-slate-500">{toPersianDigits(rowNum)}</td>
                                <td className="py-2.5 px-3 font-vazir-fd font-bold text-slate-900 whitespace-nowrap">
                                  {toPersianDigits(pos.positionNumber)}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-slate-900 min-w-[200px]">
                                  {pos.title}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 min-w-[180px]">
                                  <div className="font-semibold text-slate-800">{compName}</div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[240px]" title={pos.department}>
                                    {pos.management || pos.department}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-medium">
                                    {pos.jobFamilyName}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${occBadge.bg}`}>
                                    {pos.occupancyStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${reqBadge}`}>
                                      {pos.requestStatus}
                                    </span>
                                    {pos.isOrgStructureBlocked && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                        <Lock className="w-3 h-3" />
                                        بلوکه
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setDetailModalPosition(pos)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-800 text-slate-700 hover:text-white text-[11px] font-medium transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>مشاهده</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                    {modalPositions.length > KPI_PAGE_SIZE && (
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs sticky bottom-0">
                        <span className="text-slate-600 font-vazir-fd">
                          نمایش {toPersianDigits((kpiModalPage - 1) * KPI_PAGE_SIZE + 1)} تا{' '}
                          {toPersianDigits(Math.min(kpiModalPage * KPI_PAGE_SIZE, modalPositions.length))} از{' '}
                          {toPersianDigits(modalPositions.length)} سمت
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={kpiModalPage <= 1}
                            onClick={() => setKpiModalPage(p => Math.max(1, p - 1))}
                            className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            صفحه قبل
                          </button>
                          <span className="font-vazir-fd text-slate-700 font-bold">
                            صفحه {toPersianDigits(kpiModalPage)} از {toPersianDigits(Math.ceil(modalPositions.length / KPI_PAGE_SIZE))}
                          </span>
                          <button
                            type="button"
                            disabled={kpiModalPage >= Math.ceil(modalPositions.length / KPI_PAGE_SIZE)}
                            onClick={() =>
                              setKpiModalPage(p => Math.min(Math.ceil(modalPositions.length / KPI_PAGE_SIZE), p + 1))
                            }
                            className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            صفحه بعد
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-page Company & HQ Breakdown Overlay for Analytics Cards 5-9 */}
      {activeSectionModal && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setActiveSectionModal(null)}
        >
          <div
            className="max-w-7xl mx-auto bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-right my-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  {activeSectionModal === 'plans' && <PieChart className="w-5 h-5" />}
                  {activeSectionModal === 'degrees' && <GraduationCap className="w-5 h-5" />}
                  {activeSectionModal === 'work_conditions' && <Compass className="w-5 h-5" />}
                  {activeSectionModal === 'gender' && <Users className="w-5 h-5" />}
                  {activeSectionModal === 'provinces' && <MapPin className="w-5 h-5" />}
                  {activeSectionModal === 'employment_type' && <UserCheck className="w-5 h-5" />}
                  {activeSectionModal === 'hiring_type' && <Briefcase className="w-5 h-5" />}
                  {activeSectionModal === 'grades' && <Layers className="w-5 h-5" />}
                  {activeSectionModal === 'post_types' && <Tag className="w-5 h-5" />}
                  {(activeSectionModal === 'retirement_past_10_years' || activeSectionModal === 'retirement_10_years') && <Users className="w-5 h-5" />}
                  {activeSectionModal === 'retirement_deferrals' && <Clock className="w-5 h-5" />}
                  {activeSectionModal === 'education_matrix' && <GraduationCap className="w-5 h-5" />}
                  {activeSectionModal === 'occupants_demographics' && <Users className="w-5 h-5" />}
                  {(activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics') && <ShieldCheck className="w-5 h-5" />}
                  {(activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster') && <Award className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2 flex-wrap">
                    {activeSectionModal === 'plans' && `توزیع شیوه‌ها و برنامه‌های نه‌گانه جذب (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'degrees' && `پایش مقاطع تحصیلی مبنا و جایگزین (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'work_conditions' && `توزیع سمت‌های سازمانی بر اساس شرایط کاری (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'gender' && `توزیع سمت‌ها و شاغلین بر اساس جنسیت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'provinces' && `توزیع جغرافیایی استان‌ها (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'employment_type' && `توزیع شاغلین به تفکیک رابطه استخدامی (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'hiring_type' && `توزیع شاغلین به تفکیک نوع استخدام (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'grades' && `سمت‌های سازمانی به تفکیک پایه سمت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'post_types' && `توزیع سمت‌های سازمانی بر اساس کد سمت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'retirement_past_10_years' && `آمار بازنشستگان ۱۰ سال گذشته به تفکیک خانواده شغلی (۱۳۹۴ تا ۱۴۰۴) (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'retirement_10_years' && `آمار بازنشستگان ۱۰ سال آینده به تفکیک خانواده شغلی و پایه سمت (نیازمند ارائه طرح‌های بلندمدت) (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'retirement_deferrals' && `شاغلین دارای مجوز تعویق بازنشستگی (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'education_matrix' && `توزیع سمت‌های سازمانی و شاغلین بر اساس سطح تحصیلات (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'occupants_demographics' && `توزیع شاغلین به تفکیک جنسیت، سن و سنوات خدمت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'veteran_conversions' && `شاغلین تبدیل وضعیت یافته با شرایط ایثارگری (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'veteran_demographics' && `توزیع شاغلین تبدیل وضعیت یافته ایثارگری به تفکیک سن، سابقه و جنسیت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'elites_overview' && `گزارش جامع شاغلین نخبه و استعدادهای درخشان (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'elites_families' && `توزیع شاغلین نخبه بر اساس خانواده شغلی و پایه سمت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'elites_grades' && `توزیع شاغلین نخبه به تفکیک پایه سمت و پایه شخصی (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'elites_demographics' && `توزیع شاغلین نخبه به تفکیک سن، سابقه و جنسیت (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    {activeSectionModal === 'elites_roster' && `فهرست تفصیلی شاغلین نخبه (${effectiveSectionCompany ? COMPANIES[effectiveSectionCompany].shortName : 'چهار شرکت اصلی و ستاد'})`}
                    <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-700 font-vazir-fd">
                      {activeSectionModal === 'retirement_past_10_years'
                        ? `۱۳۹۴ تا ۱۴۰۴: ${toPersianDigits(
                            buildPastRetirementYearMatrix(
                              effectiveSectionCompany
                                ? scopedPastRetirements.filter(r => r.company === effectiveSectionCompany)
                                : scopedPastRetirements
                            ).grandTotal
                          )} نفر`
                        : activeSectionModal === 'retirement_10_years'
                        ? `تا ۱۰ سال آینده: ${toPersianDigits(
                            effectiveSectionCompany
                              ? retirement10YearsList.filter(p => p.company === effectiveSectionCompany).length
                              : retirement10YearsList.length
                          )} نفر`
                        : activeSectionModal === 'retirement_deferrals'
                        ? `دارای مجوز تعویق: ${toPersianDigits(
                            useImportedDeferrals
                              ? effectiveSectionCompany && importedDeferralsHaveCompany
                                ? scopedImportedDeferrals.filter(e => e.company === effectiveSectionCompany).length
                                : scopedImportedDeferrals.length
                              : effectiveSectionCompany
                              ? retirementDeferralRows.filter(r =>
                                  dashboardPositions.some(p => p.id === r.id && p.company === effectiveSectionCompany)
                                ).length
                              : retirementDeferralRows.length
                          )} نفر`
                        : activeSectionModal === 'occupants_demographics'
                        ? `کل شاغلین: ${toPersianDigits(
                            effectiveSectionCompany
                              ? buildOccupantsDemographicsSummary(
                                  dashboardPositions.filter(p => p.company === effectiveSectionCompany)
                                ).totalCount
                              : occupantsDemographicsSummary.totalCount
                          )} نفر`
                        : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                        ? `تبدیل وضعیت ایثارگری: ${toPersianDigits(
                            effectiveSectionCompany
                              ? buildVeteranConversionSummary(
                                  dashboardPositions.filter(p => p.company === effectiveSectionCompany)
                                ).totalCount
                              : veteranConversionSummary.totalCount
                          )} نفر`
                        : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                        ? `شاغلین نخبه: ${toPersianDigits(
                            effectiveSectionCompany
                              ? buildEliteSummary(
                                  dashboardPositions.filter(p => p.company === effectiveSectionCompany)
                                ).totalElitesScope
                              : eliteSummary.totalElitesScope
                          )} نفر`
                        : `کل سمت‌ها: ${toPersianDigits(effectiveSectionCompany ? dashboardPositions.filter(p => p.company === effectiveSectionCompany).length : totalCount)}`}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {effectiveSectionCompany
                      ? `گزارش تفکیکی شرکت اصلی و اطلاعات شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}`
                      : 'نمایش مقایسه تفکیکی در سطح چهار شرکت اصلی تابعه و ستاد وزارت نفت (برای مشاهده شرکت‌های فرعی، روی هر شرکت اصلی کلیک کنید)'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <ExportActionsMenu
                  title={`گزارش تفکیکی داشبورد تحلیلی (${activeSectionModal})`}
                  targetRef={sectionModalBodyRef}
                  hasExcel
                  size="sm"
                  variant="dark"
                  align="left"
                />
                <button
                  type="button"
                  onClick={() => setActiveSectionModal(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-bold border border-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>بستن</span>
                </button>
              </div>
            </div>

            <div ref={sectionModalBodyRef} className="p-5 space-y-5">
              {/* Filter bar across 4 main companies + HQ (Admin only) */}
              {!isCompanyScoped && !(activeSectionModal === 'retirement_deferrals' && useImportedDeferrals && !importedDeferralsHaveCompany) && (
              <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-xs font-bold text-slate-600 ml-1 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  <span>نمایش واحد سازمانی:</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setModalCompanyCode('ALL');
                    setModalSectionManagement('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    modalCompanyCode === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  همه شرکت‌های اصلی و ستاد
                </button>
                {companySectionBreakdowns.map(({ code, info, total, occupied, past10YearsRetirementMatrix: companyPastMatrix, retirement10YearsMatrix: company10Matrix, retirementDeferralRows: companyDeferralRows, veteranConversionSummary: companyVetSummary, eliteSummary: companyEliteSummary }) => {
                  const badgeCount =
                    activeSectionModal === 'retirement_past_10_years'
                      ? companyPastMatrix.grandTotal
                      : activeSectionModal === 'retirement_10_years'
                      ? company10Matrix.grandTotal
                      : activeSectionModal === 'retirement_deferrals'
                      ? companyDeferralRows.length
                      : activeSectionModal === 'occupants_demographics'
                      ? occupied
                      : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                      ? companyVetSummary.totalCount
                      : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                      ? companyEliteSummary.totalElitesScope
                      : total;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setModalCompanyCode(modalCompanyCode === code ? 'ALL' : code);
                        setModalSectionManagement('ALL');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        modalCompanyCode === code
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span>{info.shortName}</span>
                      <span className={`text-[10px] font-vazir-fd px-1.5 py-0.2 rounded ${
                        modalCompanyCode === code ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {toPersianDigits(badgeCount)}
                      </span>
                    </button>
                  );
                })}
              </div>
              )}

              {(() => {
                const visibleCompanies = modalCompanyCode === 'ALL'
                  ? companySectionBreakdowns
                  : companySectionBreakdowns.filter(c => c.code === modalCompanyCode);
                const modalSubsidiaries =
                  activeSectionModal === 'retirement_past_10_years'
                    ? subsidiarySectionBreakdowns.filter(s => s.past10YearsRetirementMatrix.grandTotal > 0)
                    : activeSectionModal === 'retirement_10_years'
                    ? subsidiarySectionBreakdowns.filter(s => s.retirement10YearsMatrix.grandTotal > 0)
                    : activeSectionModal === 'retirement_deferrals'
                    ? subsidiarySectionBreakdowns.filter(s => s.retirementDeferralRows.length > 0)
                    : activeSectionModal === 'occupants_demographics'
                    ? subsidiarySectionBreakdowns.filter(s => s.occupied > 0)
                    : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                    ? subsidiarySectionBreakdowns.filter(s => s.veteranConversionSummary.totalCount > 0)
                    : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                    ? subsidiarySectionBreakdowns.filter(s => s.eliteSummary.totalElitesScope > 0)
                    : subsidiarySectionBreakdowns;
                const visibleSubsidiaries = modalSectionManagement === 'ALL'
                  ? modalSubsidiaries
                  : modalSubsidiaries.filter(s => s.name === modalSectionManagement);

                return (
                  <div className="space-y-5">
                    {activeSectionModal === 'employment_type' && (
                      <EmploymentTypeSCurveChart
                        companyBreakdowns={companySectionBreakdowns.map(c => ({
                          code: c.code,
                          name: c.info.name,
                          shortName: c.info.shortName,
                          occupied: c.occupied,
                          employmentTypes: c.employmentTypes
                        }))}
                        selectedCompanyCode={effectiveSectionCompany || 'ALL'}
                        selectedSubsidiary={
                          effectiveSectionCompany && modalSectionManagement !== 'ALL' && visibleSubsidiaries[0]
                            ? {
                                name: visibleSubsidiaries[0].name,
                                occupied: visibleSubsidiaries[0].occupied,
                                employmentTypes: visibleSubsidiaries[0].employmentTypes
                              }
                            : null
                        }
                        isCompanyScoped={isCompanyScoped}
                      />
                    )}

                    {activeSectionModal && activeSectionModal !== 'employment_type' && (() => {
                      const scopePositions =
                        activeSectionModal === 'education_matrix'
                          ? sectionEducationScopePositions
                          : effectiveSectionCompany
                          ? dashboardPositions.filter(
                              p =>
                                p.company === effectiveSectionCompany &&
                                (modalSectionManagement === 'ALL' || getSubsidiaryName(p) === modalSectionManagement)
                            )
                          : dashboardPositions;

                      const scopeTitle = (() => {
                        const base = effectiveSectionCompany
                          ? modalSectionManagement !== 'ALL'
                            ? `${COMPANIES[effectiveSectionCompany].shortName} — ${modalSectionManagement}`
                            : COMPANIES[effectiveSectionCompany].name
                          : isCompanyScoped && scopedCompanyInfo
                          ? scopedCompanyInfo.name
                          : 'کل صنعت نفت (چهار شرکت اصلی و ستاد)';

                        if (activeSectionModal === 'education_matrix' && modalFamilyCode !== 'ALL') {
                          const famName = OIL_JOB_FAMILIES.find(f => f.familyCode === modalFamilyCode)?.familyName || 'خانواده شغلی';
                          return `${famName} (${base})`;
                        }
                        return base;
                      })();

                      const buildCompSeries = (
                        extractor: (list: typeof dashboardPositions) => { total: number; items: SCurveCategoryItem[] }
                      ): SCurveCompanySeries[] => {
                        return scopedCompanyOrder.map(code => {
                          const compList = dashboardPositions.filter(
                            p =>
                              p.company === code &&
                              (activeSectionModal !== 'education_matrix' || modalFamilyCode === 'ALL' || p.jobFamilyCode === modalFamilyCode)
                          );
                          const res = extractor(compList);
                          return {
                            code,
                            name: COMPANIES[code].name,
                            shortName: COMPANIES[code].shortName,
                            total: res.total,
                            items: res.items
                          };
                        });
                      };

                      const PALETTE = ['#0f766e', '#2563eb', '#7c3aed', '#d97706', '#e11d48', '#0891b2', '#059669', '#4f46e5', '#ea580c', '#65a30d', '#db2777', '#64748b'];

                      let accentColor: 'teal' | 'indigo' | 'purple' | 'emerald' | 'amber' | 'rose' | 'blue' = 'teal';
                      let subViews: SCurveSubView[] = [];

                      if (activeSectionModal === 'degrees') {
                        accentColor = 'purple';
                        const baseOrder: string[] = degreeLevels;
                        const baseColors: Record<string, string> = {
                          'زیر دیپلم': '#94a3b8',
                          'دیپلم': '#64748b',
                          'کاردانی': '#0891b2',
                          'کارشناسی': '#7c3aed',
                          'کارشناسی ارشد': '#4f46e5',
                          'دکتری': '#db2777',
                          'دکترای غیر پزشکی': '#be185d',
                          'دکترای درمان': '#0f766e',
                          'دکترای تخصصی درمان': '#047857'
                        };

                        const extractBaseDegrees = (list: typeof dashboardPositions) => ({
                          total: list.length,
                          items: baseOrder.map(deg => ({
                            key: deg,
                            label: deg,
                            count: list.filter(p => p.degreeLevel === deg).length,
                            color: baseColors[deg] || '#7c3aed'
                          }))
                        });

                        const extractAltDegrees = (list: typeof dashboardPositions) => ({
                          total: list.length,
                          items: altDegrees.map((deg, idx) => ({
                            key: deg,
                            label: deg,
                            shortLabel: deg === 'فاقد جایگزین' ? 'فاقد جایگزین' : deg,
                            count: list.filter(p =>
                              isUsingRealData
                                ? p.alternativeDegreeLevel === deg
                                : (p.alternativeDegreeLevel || 'فاقد جایگزین') === deg
                            ).length,
                            color: deg === 'فاقد جایگزین' ? '#64748b' : PALETTE[idx % PALETTE.length]
                          }))
                        });

                        const baseData = extractBaseDegrees(scopePositions);
                        const postgradCount = scopePositions.filter(p => p.degreeLevel === 'کارشناسی ارشد' || p.degreeLevel === 'دکتری').length;
                        const postgradPct = scopePositions.length > 0 ? Math.round((postgradCount / scopePositions.length) * 100) : 0;

                        const altData = extractAltDegrees(scopePositions);
                        const hasAltCount = scopePositions.filter(p =>
                          isUsingRealData
                            ? Boolean(p.alternativeDegreeLevel && p.alternativeDegreeLevel !== 'فاقد جایگزین')
                            : (p.alternativeDegreeLevel || 'فاقد جایگزین') !== 'فاقد جایگزین'
                        ).length;
                        const hasAltPct = scopePositions.length > 0 ? Math.round((hasAltCount / scopePositions.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'base_degrees',
                            label: 'مقطع تحصیلی مبنا',
                            chartTitle: 'نمودار توزیع سمت‌ها بر اساس مقطع تحصیلی مبنا',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                            insightLabel: 'سهم تحصیلات تکمیلی مبنا (ارشد و دکتری)',
                            insightValue: `${toPersianDigits(postgradCount)} سمت (${toPersianDigits(postgradPct)}٪)`,
                            total: baseData.total,
                            items: baseData.items,
                            companySeries: buildCompSeries(extractBaseDegrees)
                          },
                          {
                            id: 'alt_degrees',
                            label: 'مقطع تحصیلی جایگزین',
                            chartTitle: 'نمودار توزیع سمت‌ها بر اساس مقطع تحصیلی جایگزین',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب مقاطع جایگزین',
                            insightLabel: 'سمت‌های دارای مدرک جایگزین مجاز',
                            insightValue: `${toPersianDigits(hasAltCount)} سمت (${toPersianDigits(hasAltPct)}٪)`,
                            total: altData.total,
                            items: altData.items,
                            companySeries: buildCompSeries(extractAltDegrees)
                          }
                        ];
                      } else if (activeSectionModal === 'work_conditions') {
                        accentColor = 'amber';
                        const extractCombined = (list: typeof dashboardPositions) => ({
                          total: list.length,
                          items: [
                            { key: 'rot_shift', label: 'اقماری و نوبتکار', shortLabel: 'اقماری / نوبتکار', count: list.filter(p => p.isRotational === true && p.isShiftWork === true).length, color: '#4f46e5' },
                            { key: 'rot_only', label: 'فقط اقماری', shortLabel: 'فقط اقماری', count: list.filter(p => p.isRotational === true && p.isShiftWork !== true).length, color: '#2563eb' },
                            { key: 'shift_only', label: 'فقط نوبتکار', shortLabel: 'فقط نوبتکار', count: list.filter(p => p.isRotational !== true && p.isShiftWork === true).length, color: '#d97706' },
                            { key: 'resident', label: 'ساکن (غیراقماری و غیرنوبتکار)', shortLabel: 'ساکن', count: list.filter(p => p.isRotational !== true && p.isShiftWork !== true).length, color: '#059669' }
                          ]
                        });
                        const extractRot = (list: typeof dashboardPositions) => ({
                          total: list.length,
                          items: [
                            { key: 'rot', label: 'اقماری', count: list.filter(p => p.isRotational === true).length, color: '#2563eb' },
                            { key: 'non_rot', label: 'غیراقماری', count: list.filter(p => p.isRotational !== true).length, color: '#64748b' }
                          ]
                        });
                        const extractShift = (list: typeof dashboardPositions) => ({
                          total: list.length,
                          items: [
                            { key: 'shift', label: 'نوبتکار (شیفتی)', count: list.filter(p => p.isShiftWork === true).length, color: '#d97706' },
                            { key: 'day', label: 'غیرنوبتکار (روزکار)', count: list.filter(p => p.isShiftWork !== true).length, color: '#059669' }
                          ]
                        });

                        const combData = extractCombined(scopePositions);
                        const opCount = scopePositions.filter(p => p.isRotational === true || p.isShiftWork === true).length;
                        const opPct = scopePositions.length > 0 ? Math.round((opCount / scopePositions.length) * 100) : 0;

                        const rotData = extractRot(scopePositions);
                        const rotCount = rotData.items[0].count;
                        const rotPct = scopePositions.length > 0 ? Math.round((rotCount / scopePositions.length) * 100) : 0;

                        const shiftData = extractShift(scopePositions);
                        const shiftCount = shiftData.items[0].count;
                        const shiftPct = scopePositions.length > 0 ? Math.round((shiftCount / scopePositions.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'combined',
                            label: 'ترکیب شرایط کاری',
                            chartTitle: 'نمودار توزیع سمت‌ها بر اساس ترکیب شرایط کاری',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب شرایط کاری',
                            insightLabel: 'سهم سمت‌های عملیاتی (اقماری یا نوبتکار)',
                            insightValue: `${toPersianDigits(opCount)} سمت (${toPersianDigits(opPct)}٪)`,
                            total: combData.total,
                            items: combData.items,
                            companySeries: buildCompSeries(extractCombined)
                          },
                          {
                            id: 'rotational_vs_resident',
                            label: 'اقماری / ساکن',
                            chartTitle: 'نمودار تفکیک سمت‌های اقماری و ساکن',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب استقرار',
                            insightLabel: 'سهم سمت‌های اقماری / عملیاتی',
                            insightValue: `${toPersianDigits(rotCount)} سمت (${toPersianDigits(rotPct)}٪)`,
                            total: rotData.total,
                            items: rotData.items,
                            companySeries: buildCompSeries(extractRot)
                          },
                          {
                            id: 'shift_vs_day',
                            label: 'نوبتکار / روزکار',
                            chartTitle: 'نمودار تفکیک سمت‌های نوبتکار و روزکار',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب نوبت کاری',
                            insightLabel: 'سهم سمت‌های نوبتکار (شیفتی)',
                            insightValue: `${toPersianDigits(shiftCount)} سمت (${toPersianDigits(shiftPct)}٪)`,
                            total: shiftData.total,
                            items: shiftData.items,
                            companySeries: buildCompSeries(extractShift)
                          }
                        ];
                      } else if (activeSectionModal === 'gender') {
                        accentColor = 'purple';
                        const hasPosGenderUnspecified = isUsingRealData && dashboardPositions.some(p => !p.genderRequirement);
                        const extractPosGender = (list: typeof dashboardPositions) => {
                          const items: SCurveCategoryItem[] = [
                            { key: 'male', label: 'مرد', count: list.filter(p => p.genderRequirement === 'مرد').length, color: '#2563eb' },
                            { key: 'female', label: 'زن', count: list.filter(p => p.genderRequirement === 'زن').length, color: '#e11d48' },
                            { key: 'any', label: 'زن یا مرد', count: list.filter(p => (isUsingRealData ? p.genderRequirement === 'زن یا مرد' : !p.genderRequirement || p.genderRequirement === 'زن یا مرد')).length, color: '#059669' }
                          ];
                          if (hasPosGenderUnspecified) {
                            items.push({ key: 'pos_unspec', label: MISSING_DATA_LABEL, count: list.filter(p => !p.genderRequirement).length, color: '#64748b' });
                          }
                          return { total: list.length, items };
                        };
                        const hasUnspecified = dashboardPositions.some(p => p.occupancyStatus === 'دارای شاغل' && getOccupantGender(p) === MISSING_DATA_LABEL);
                        const extractOccGender = (list: typeof dashboardPositions) => {
                          const occ = list.filter(p => p.occupancyStatus === 'دارای شاغل');
                          const items: SCurveCategoryItem[] = [
                            { key: 'occ_male', label: 'شاغلین مرد', count: occ.filter(p => getOccupantGender(p) === 'مرد').length, color: '#0284c7' },
                            { key: 'occ_female', label: 'شاغلین زن', count: occ.filter(p => getOccupantGender(p) === 'زن').length, color: '#db2777' }
                          ];
                          if (hasUnspecified) {
                            items.push({ key: 'occ_unspec', label: MISSING_DATA_LABEL, count: occ.filter(p => getOccupantGender(p) === MISSING_DATA_LABEL).length, color: '#64748b' });
                          }
                          return { total: occ.length, items };
                        };

                        const posG = extractPosGender(scopePositions);
                        const anyGCount = posG.items[2].count;
                        const anyGPct = scopePositions.length > 0 ? Math.round((anyGCount / scopePositions.length) * 100) : 0;

                        const occG = extractOccGender(scopePositions);
                        const occFemale = occG.items[1].count;
                        const occFemalePct = occG.total > 0 ? Math.round((occFemale / occG.total) * 100) : 0;

                        subViews = [
                          {
                            id: 'pos_gender',
                            label: 'شرایط جنسیتی سمت‌ها',
                            chartTitle: 'نمودار توزیع سمت‌ها بر اساس شرایط جنسیتی تصدی',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب جنسیتی',
                            insightLabel: 'سهم سمت‌های مجاز برای هر دو جنس (زن یا مرد)',
                            insightValue: `${toPersianDigits(anyGCount)} سمت (${toPersianDigits(anyGPct)}٪)`,
                            total: posG.total,
                            items: posG.items,
                            companySeries: buildCompSeries(extractPosGender)
                          },
                          {
                            id: 'occ_gender',
                            label: 'جنسیت شاغلین فعلی',
                            chartTitle: 'نمودار توزیع جنسیتی شاغلین فعلی',
                            unitLabel: 'شاغل',
                            standardOrderLabel: 'ترتیب جنسیتی شاغلین',
                            insightLabel: 'نسبت شاغلین بانو از کل شاغلین',
                            insightValue: `${toPersianDigits(occFemale)} نفر (${toPersianDigits(occFemalePct)}٪)`,
                            total: occG.total,
                            items: occG.items,
                            companySeries: buildCompSeries(extractOccGender)
                          }
                        ];
                      } else if (activeSectionModal === 'grades') {
                        accentColor = 'indigo';
                        const activeGradesList = buildGradeStats(dashboardPositions, false).map(g => g.gradeEn);

                        const gradeDisplayLabel = (g: string) =>
                          g === 'بدون پایه شخصی' ? 'بدون پایه شخصی' : g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g)}`;
                        const gradeShortLabel = (g: string) =>
                          g === 'بدون پایه شخصی' || g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : formatPositionGrade(g);

                        const extractPosGrades = (list: typeof dashboardPositions) => {
                          const stats = buildGradeStats(list, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s]));
                          return {
                            total: list.length,
                            items: activeGradesList.map((g, idx) => ({
                              key: g,
                              label: gradeDisplayLabel(g),
                              shortLabel: gradeShortLabel(g),
                              count: map.get(g)?.total || 0,
                              color: g === 'بدون پایه شخصی' ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractPersonalGrades = (list: typeof dashboardPositions) => {
                          const stats = buildGradeStats(list, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s]));
                          const items = activeGradesList.map((g, idx) => ({
                            key: g,
                            label: gradeDisplayLabel(g),
                            shortLabel: gradeShortLabel(g),
                            count: map.get(g)?.personalOccupied || 0,
                            color: g === 'بدون پایه شخصی' ? '#d97706' : PALETTE[idx % PALETTE.length]
                          }));
                          return {
                            total: items.reduce((s, item) => s + item.count, 0),
                            items
                          };
                        };

                        const extractOccupiedPosGrades = (list: typeof dashboardPositions) => {
                          const occ = list.filter(p => p.occupancyStatus === 'دارای شاغل');
                          const stats = buildGradeStats(list, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s]));
                          return {
                            total: occ.length,
                            items: activeGradesList.map((g) => ({
                              key: g,
                              label: gradeDisplayLabel(g),
                              shortLabel: gradeShortLabel(g),
                              count: map.get(g)?.occupied || 0,
                              color: '#059669'
                            }))
                          };
                        };

                        const extractVacantGrades = (list: typeof dashboardPositions) => {
                          const vac = list.filter(p => p.occupancyStatus === 'بلاتصدی');
                          const stats = buildGradeStats(list, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s]));
                          return {
                            total: vac.length,
                            items: activeGradesList.map((g) => ({
                              key: g,
                              label: gradeDisplayLabel(g),
                              shortLabel: gradeShortLabel(g),
                              count: map.get(g)?.vacant || 0,
                              color: '#e11d48'
                            }))
                          };
                        };

                        const posGradeData = extractPosGrades(scopePositions);
                        const perGradeData = extractPersonalGrades(scopePositions);
                        const occPosGradeData = extractOccupiedPosGrades(scopePositions);
                        const vacGradeData = extractVacantGrades(scopePositions);

                        const scopedOcc = scopePositions.filter(p => p.occupancyStatus === 'دارای شاغل');
                        const align = getGradeAlignmentCounts(scopedOcc);
                        const samePct = align.officialPersonalCount > 0 ? Math.round((align.sameGradeCount / align.officialPersonalCount) * 100) : 0;
                        const downPct = align.officialPersonalCount > 0 ? Math.round((align.downGradeCount / align.officialPersonalCount) * 100) : 0;
                        const vacPct = scopePositions.length > 0 ? Math.round((vacGradeData.total / scopePositions.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'position_grade',
                            label: 'پایه سمت سازمانی',
                            chartTitle: 'نمودار سمت‌های سازمانی به تفکیک پایه سمت',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب پایه‌های سمت',
                            insightLabel: 'تطابق پایه شخصی با سمت (Same Grade)',
                            insightValue: `${toPersianDigits(align.sameGradeCount)} نفر (${toPersianDigits(samePct)}٪)`,
                            total: posGradeData.total,
                            items: posGradeData.items,
                            companySeries: buildCompSeries(extractPosGrades),
                            overlaySeries: {
                              label: 'پایه شخصی شاغلین',
                              color: '#d97706',
                              total: perGradeData.total,
                              items: perGradeData.items
                            }
                          },
                          {
                            id: 'personal_grade',
                            label: 'پایه شخصی شاغلین',
                            chartTitle: 'نمودار توزیع پایه شخصی شاغلین',
                            unitLabel: 'شاغل',
                            standardOrderLabel: 'ترتیب پایه‌های شخصی',
                            insightLabel: 'پایه سمت پایین‌تر از پایه شخصی (Down Grade)',
                            insightValue: `${toPersianDigits(align.downGradeCount)} نفر (${toPersianDigits(downPct)}٪)`,
                            total: perGradeData.total,
                            items: perGradeData.items,
                            companySeries: buildCompSeries(extractPersonalGrades),
                            overlaySeries: {
                              label: 'پایه سمت‌های دارای شاغل',
                              color: '#059669',
                              total: occPosGradeData.total,
                              items: occPosGradeData.items
                            }
                          },
                          {
                            id: 'vacant_grade',
                            label: 'پایه سمت‌های بلاتصدی',
                            chartTitle: 'نمودار توزیع سمت‌های بلاتصدی به تفکیک پایه سمت',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب پایه‌های سمت',
                            insightLabel: 'نرخ کل سمت‌های بلاتصدی',
                            insightValue: `${toPersianDigits(vacGradeData.total)} سمت (${toPersianDigits(vacPct)}٪)`,
                            total: vacGradeData.total,
                            items: vacGradeData.items,
                            companySeries: buildCompSeries(extractVacantGrades)
                          }
                        ];
                      } else if (activeSectionModal === 'education_matrix') {
                        accentColor = 'indigo';
                        const degColors: Record<DegreeLevel, string> = {
                          'زیر دیپلم': '#94a3b8',
                          'دیپلم': '#64748b',
                          'کاردانی': '#0891b2',
                          'کارشناسی': '#4f46e5',
                          'کارشناسی ارشد': '#7c3aed',
                          'دکتری': '#db2777',
                          'دکترای غیر پزشکی': '#be185d',
                          'دکترای درمان': '#0f766e',
                          'دکترای تخصصی درمان': '#047857'
                        };

                        const extractOccEdu = (list: typeof dashboardPositions) => {
                          const mat = buildEducationMatrix(list);
                          return {
                            total: mat.occupiedGrandTotal,
                            items: mat.degrees.map(deg => ({
                              key: deg,
                              label: deg,
                              count: mat.occColTotals[deg],
                              color: degColors[deg]
                            }))
                          };
                        };

                        const extractPosOccEduCols = (list: typeof dashboardPositions) => {
                          const mat = buildEducationMatrix(list);
                          return {
                            total: mat.occupiedGrandTotal,
                            items: mat.rows.map(r => ({
                              key: r.positionDegree,
                              label: r.positionDegree,
                              count: r.occupiedTotal,
                              color: '#059669'
                            }))
                          };
                        };

                        const extractAllPosEdu = (list: typeof dashboardPositions) => {
                          const mat = buildEducationMatrix(list);
                          return {
                            total: mat.grandTotal,
                            items: mat.rows.map(r => ({
                              key: r.positionDegree,
                              label: r.positionDegree,
                              count: r.rowTotal,
                              color: degColors[r.positionDegree]
                            }))
                          };
                        };

                        const scopeMat = buildEducationMatrix(scopePositions);
                        const occEdu = extractOccEdu(scopePositions);
                        const posOccEdu = extractPosOccEduCols(scopePositions);
                        const allPosEdu = extractAllPosEdu(scopePositions);
                        const matchPct = scopeMat.occupiedGrandTotal > 0 ? Math.round((scopeMat.exactMatchCount / scopeMat.occupiedGrandTotal) * 100) : 0;
                        const higherPct = scopeMat.occupiedGrandTotal > 0 ? Math.round((scopeMat.higherDegreeCount / scopeMat.occupiedGrandTotal) * 100) : 0;

                        subViews = [
                          {
                            id: 'occ_edu',
                            label: 'سطح تحصیلات شاغلین',
                            chartTitle: 'نمودار توزیع سطح تحصیلات شاغلین در برابر سطح سمت',
                            unitLabel: 'شاغل',
                            standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                            insightLabel: 'انطباق کامل مدرک شاغل و سمت',
                            insightValue: `${toPersianDigits(scopeMat.exactMatchCount)} نفر (${toPersianDigits(matchPct)}٪)`,
                            total: occEdu.total,
                            items: occEdu.items,
                            companySeries: buildCompSeries(extractOccEdu),
                            overlaySeries: {
                              label: 'سطح تحصیلات سمت‌های شاغل‌دار',
                              color: '#059669',
                              total: posOccEdu.total,
                              items: posOccEdu.items
                            }
                          },
                          {
                            id: 'pos_edu',
                            label: 'سطح تحصیلات کل سمت‌ها',
                            chartTitle: 'نمودار توزیع سطح تحصیلات کل سمت‌های سازمانی',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                            insightLabel: 'شاغل دارای مدرک بالاتر از سطح سمت',
                            insightValue: `${toPersianDigits(scopeMat.higherDegreeCount)} نفر (${toPersianDigits(higherPct)}٪)`,
                            total: allPosEdu.total,
                            items: allPosEdu.items,
                            companySeries: buildCompSeries(extractAllPosEdu),
                            overlaySeries: {
                              label: 'شاغلین به تفکیک مدرک',
                              color: '#d97706',
                              total: occEdu.total,
                              items: occEdu.items
                            }
                          }
                        ];
                      } else if (activeSectionModal === 'provinces') {
                        accentColor = 'emerald';
                        const allScopeProvs = IRAN_PROVINCES.map(prov => {
                          const norm = normalizeProvinceName(prov);
                          const matched = scopePositions.filter(p => normalizeProvinceName(p.province) === norm);
                          return {
                            norm,
                            label: prov === 'کهگیلویه بویر احمد' ? 'کهگیلویه و بویراحمد' : prov,
                            total: matched.length,
                            occupied: matched.filter(p => p.occupancyStatus === 'دارای شاغل').length,
                            vacant: matched.filter(p => p.occupancyStatus === 'بلاتصدی').length
                          };
                        })
                          .filter(p => p.total > 0)
                          .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'fa'));

                        const topProvs = allScopeProvs.slice(0, 7);
                        const hasOtherProv = allScopeProvs.length > 7;
                        const topNormSet = new Set(topProvs.map(p => p.norm));

                        const extractProvMetric = (list: typeof dashboardPositions, metric: 'total' | 'occupied' | 'vacant') => {
                          const filterByMetric = (arr: typeof dashboardPositions) =>
                            metric === 'total'
                              ? arr
                              : metric === 'occupied'
                              ? arr.filter(p => p.occupancyStatus === 'دارای شاغل')
                              : arr.filter(p => p.occupancyStatus === 'بلاتصدی');

                          const metricList = filterByMetric(list);
                          const items: SCurveCategoryItem[] = topProvs.map((tp, idx) => ({
                            key: tp.norm,
                            label: tp.label,
                            shortLabel: tp.label.replace('کهگیلویه و بویراحمد', 'کهگیلویه').replace('چهارمحال بختیاری', 'چهارمحال').replace('سیستان و بلوچستان', 'سیستان'),
                            count: metricList.filter(p => normalizeProvinceName(p.province) === tp.norm).length,
                            color: PALETTE[idx % PALETTE.length]
                          }));

                          if (hasOtherProv) {
                            items.push({
                              key: '__other_provs__',
                              label: 'سایر استان‌ها',
                              count: metricList.filter(p => !topNormSet.has(normalizeProvinceName(p.province))).length,
                              color: '#64748b'
                            });
                          }

                          return { total: metricList.length, items };
                        };

                        const totProv = extractProvMetric(scopePositions, 'total');
                        const occProv = extractProvMetric(scopePositions, 'occupied');
                        const vacProv = extractProvMetric(scopePositions, 'vacant');

                        subViews = [
                          {
                            id: 'prov_total',
                            label: 'کل سمت‌های سازمانی',
                            chartTitle: 'نمودار توزیع جغرافیایی کل سمت‌های سازمانی در استان‌ها',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب فراوانی استان‌ها',
                            insightLabel: 'تعداد استان‌های دارای سمت فعال',
                            insightValue: `${toPersianDigits(allScopeProvs.length)} استان`,
                            total: totProv.total,
                            items: totProv.items,
                            companySeries: buildCompSeries(l => extractProvMetric(l, 'total')),
                            overlaySeries: {
                              label: 'شاغلین استان‌ها',
                              color: '#059669',
                              total: occProv.total,
                              items: occProv.items
                            }
                          },
                          {
                            id: 'prov_occupied',
                            label: 'سمت‌های دارای شاغل',
                            chartTitle: 'نمودار توزیع جغرافیایی شاغلین در استان‌ها',
                            unitLabel: 'شاغل',
                            standardOrderLabel: 'ترتیب فراوانی استان‌ها',
                            insightLabel: 'نسبت تصدی در استان‌های فعال',
                            insightValue: `${toPersianDigits(totProv.total > 0 ? Math.round((occProv.total / totProv.total) * 100) : 0)}٪ دارای شاغل`,
                            total: occProv.total,
                            items: occProv.items,
                            companySeries: buildCompSeries(l => extractProvMetric(l, 'occupied'))
                          },
                          {
                            id: 'prov_vacant',
                            label: 'سمت‌های بلاتصدی',
                            chartTitle: 'نمودار توزیع جغرافیایی سمت‌های بلاتصدی در استان‌ها',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب فراوانی استان‌ها',
                            insightLabel: 'نرخ کل سمت‌های بلاتصدی',
                            insightValue: `${toPersianDigits(vacProv.total)} سمت (${toPersianDigits(totProv.total > 0 ? Math.round((vacProv.total / totProv.total) * 100) : 0)}٪)`,
                            total: vacProv.total,
                            items: vacProv.items,
                            companySeries: buildCompSeries(l => extractProvMetric(l, 'vacant'))
                          }
                        ];
                      } else if (activeSectionModal === 'plans') {
                        accentColor = 'emerald';
                        const shortPlanLabel = (plan: string): string => {
                          if (plan.includes('بند (ج)')) return 'بند (ج) ماده ۸۷';
                          if (plan === 'در دست اقدام برنامه ریزی انتصابات') return 'برنامه‌ریزی انتصابات';
                          if (plan === 'جذب نیروی قرارداد مدت معین') return 'قرارداد مدت معین';
                          if (plan === 'انتقال/کاریابی در سطح صنعت نفت') return 'انتقال سطح صنعت';
                          if (plan === 'انتقال/کاریابی در سطح شرکت') return 'انتقال درون‌شرکتی';
                          if (plan === 'مامور از سایر سازمان های دولتی') return 'مامور سایر دستگاه‌ها';
                          if (plan === 'فراخوان آزمون استخدامی') return 'آزمون استخدامی';
                          return plan;
                        };

                        const extractPrimaryPlans = (list: typeof dashboardPositions) => {
                          const items: SCurveCategoryItem[] = activeRecruitmentPlans.map((plan, idx) => ({
                            key: plan,
                            label: plan,
                            shortLabel: shortPlanLabel(plan),
                            count: list.filter(p => getPrimaryPlan(p) === plan).length,
                            color: PLAN_COLORS[idx % PLAN_COLORS.length]
                          }));
                          return {
                            total: items.reduce((s, i) => s + i.count, 0),
                            items
                          };
                        };

                        const extractAllPriorityPlans = (list: typeof dashboardPositions) => {
                          const items: SCurveCategoryItem[] = activeRecruitmentPlans.map((plan, idx) => ({
                            key: plan,
                            label: plan,
                            shortLabel: shortPlanLabel(plan),
                            count: list.filter(p => (p.recruitmentPlans && p.recruitmentPlans.includes(plan)) || p.recruitmentPlan === plan).length,
                            color: PLAN_COLORS[idx % PLAN_COLORS.length]
                          }));
                          return {
                            total: items.reduce((s, i) => s + i.count, 0),
                            items
                          };
                        };

                        const primaryData = extractPrimaryPlans(scopePositions);
                        const allPrioData = extractAllPriorityPlans(scopePositions);
                        const coveragePct = scopePositions.length > 0 ? Math.round((primaryData.total / scopePositions.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'primary_plans',
                            label: 'برنامه جذب اولویت اول',
                            chartTitle: 'نمودار توزیع سمت‌ها بر اساس شیوه‌های نه‌گانه جذب',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب شیوه‌های نه‌گانه',
                            insightLabel: 'پوشش برنامه‌ریزی جذب مصوب',
                            insightValue: `${toPersianDigits(primaryData.total)} از ${toPersianDigits(scopePositions.length)} سمت (${toPersianDigits(coveragePct)}٪)`,
                            total: primaryData.total,
                            items: primaryData.items,
                            companySeries: buildCompSeries(extractPrimaryPlans)
                          },
                          {
                            id: 'all_priority_plans',
                            label: 'مجموع اولویت‌های ۱ تا ۳',
                            chartTitle: 'نمودار مجموع فراوانی شیوه‌های جذب (اولویت‌های ۱ تا ۳)',
                            unitLabel: 'مورد',
                            standardOrderLabel: 'ترتیب شیوه‌های نه‌گانه',
                            insightLabel: 'مجموع انتخاب‌های اولویت‌بندی شده',
                            insightValue: `${toPersianDigits(allPrioData.total)} مورد انتخاب`,
                            total: allPrioData.total,
                            items: allPrioData.items,
                            companySeries: buildCompSeries(extractAllPriorityPlans)
                          }
                        ];
                      } else if (activeSectionModal === 'post_types') {
                        accentColor = 'purple';
                        const scopeComputed = computeUnitAnalytics(scopePositions, [], 'post_types').postTypes;
                        const topPosts = scopeComputed.slice(0, 7);
                        const hasOtherPosts = scopeComputed.length > 7;
                        const topCodeSet = new Set(topPosts.map(pt => pt.code));

                        const extractPostTypes = (list: typeof dashboardPositions) => {
                          const items: SCurveCategoryItem[] = topPosts.map(pt => ({
                            key: pt.code,
                            label: pt.label,
                            shortLabel: pt.code === 'NONE'
                              ? 'فاقد کد'
                              : isNumericPostTypeCode(pt.code)
                                ? `کد ${toPersianDigits(pt.code)}`
                                : pt.name || pt.code,
                            count: list.filter(p => {
                              const c = p.postType ? p.postType.trim() : '';
                              return pt.code === 'NONE' ? !c : c === pt.code;
                            }).length,
                            color: pt.color
                          }));
                          if (hasOtherPosts) {
                            items.push({
                              key: '__other_posts__',
                              label: 'سایر کدهای سمت',
                              count: list.filter(p => {
                                const c = p.postType ? p.postType.trim() : '';
                                return !topCodeSet.has(c || 'NONE');
                              }).length,
                              color: '#64748b'
                            });
                          }
                          return { total: list.length, items };
                        };

                        const postData = extractPostTypes(scopePositions);
                        const codedCount = scopePositions.filter(p => p.postType && p.postType.trim() !== '').length;
                        const codedPct = scopePositions.length > 0 ? Math.round((codedCount / scopePositions.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'post_types_dist',
                            label: 'کدهای سمت سازمانی',
                            chartTitle: 'نمودار توزیع سمت‌های سازمانی بر اساس کد سمت',
                            unitLabel: 'سمت',
                            standardOrderLabel: 'ترتیب عددی کد سمت',
                            insightLabel: 'سمت‌های دارای کد اختصاصی (ستاره‌دار / ایثارگری)',
                            insightValue: `${toPersianDigits(codedCount)} سمت (${toPersianDigits(codedPct)}٪)`,
                            total: postData.total,
                            items: postData.items,
                            companySeries: buildCompSeries(extractPostTypes)
                          }
                        ];
                      } else if (activeSectionModal === 'retirement_past_10_years') {
                        accentColor = 'indigo';
                        const scopePastRecords = effectiveSectionCompany
                          ? scopedPastRetirements.filter(
                              r =>
                                r.company === effectiveSectionCompany &&
                                (modalSectionManagement === 'ALL' || r.management === modalSectionManagement)
                            )
                          : scopedPastRetirements;

                        const buildPastYearSeries = (records: PastRetirementRecord[]) => {
                          const counts = new Map<number, number>();
                          PAST_RETIREMENT_YEARS.forEach(y => counts.set(y, 0));
                          let total = 0;
                          records.forEach(r => {
                            counts.set(r.retirementYear, (counts.get(r.retirementYear) || 0) + r.count);
                            total += r.count;
                          });
                          return {
                            total,
                            items: PAST_RETIREMENT_YEARS.map((y, idx) => ({
                              key: String(y),
                              label: `سال ${toPersianDigits(y)}`,
                              shortLabel: toPersianDigits(y),
                              count: counts.get(y) || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const pastFamCounts = OIL_JOB_FAMILIES.map(f => ({
                          code: f.familyCode,
                          name: f.familyName,
                          count: scopePastRecords
                            .filter(r => r.jobFamilyCode === f.familyCode)
                            .reduce((s, r) => s + r.count, 0)
                        }))
                          .filter(f => f.count > 0)
                          .sort((a, b) => b.count - a.count);
                        const topPastFams = pastFamCounts.slice(0, 7);
                        const hasOtherPastFam = pastFamCounts.length > 7;
                        const topPastFamSet = new Set(topPastFams.map(f => f.code));

                        const buildPastFamilySeries = (records: PastRetirementRecord[]) => {
                          const total = records.reduce((s, r) => s + r.count, 0);
                          const items: SCurveCategoryItem[] = topPastFams.map((f, idx) => ({
                            key: f.code,
                            label: f.name,
                            shortLabel: f.name,
                            count: records
                              .filter(r => r.jobFamilyCode === f.code)
                              .reduce((s, r) => s + r.count, 0),
                            color: PALETTE[idx % PALETTE.length]
                          }));
                          if (hasOtherPastFam) {
                            items.push({
                              key: '__other_past_fams__',
                              label: 'سایر خانواده‌های شغلی',
                              shortLabel: 'سایر خانواده‌ها',
                              count: records
                                .filter(r => !topPastFamSet.has(r.jobFamilyCode))
                                .reduce((s, r) => s + r.count, 0),
                              color: '#64748b'
                            });
                          }
                          return { total, items };
                        };

                        const pastYearData = buildPastYearSeries(scopePastRecords);
                        const pastFamData = buildPastFamilySeries(scopePastRecords);
                        const buildPastCompSeries = (
                          extractor: (records: PastRetirementRecord[]) => { total: number; items: SCurveCategoryItem[] }
                        ): SCurveCompanySeries[] => {
                          return scopedCompanyOrder.map(code => {
                            const compRecs = scopedPastRetirements.filter(r => r.company === code);
                            const res = extractor(compRecs);
                            return {
                              code,
                              name: COMPANIES[code].name,
                              shortName: COMPANIES[code].shortName,
                              total: res.total,
                              items: res.items
                            };
                          });
                        };

                        subViews = [
                          {
                            id: 'past_ret_year_10',
                            label: 'به تفکیک سال بازنشستگی',
                            chartTitle: 'نمودار آمار بازنشستگان ۱۰ سال گذشته به تفکیک سال بازنشستگی (۱۳۹۴ تا ۱۴۰۴)',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب سنوات بازنشستگی (۱۳۹۴ تا ۱۴۰۴)',
                            insightLabel: 'مجموع بازنشستگان ۱۰ سال گذشته',
                            insightValue: `${toPersianDigits(pastYearData.total)} نفر`,
                            emptyMessage: isUsingRealData ? MISSING_DATA_LABEL : 'در این محدوده موردی برای بازنشستگان ۱۰ سال گذشته ثبت نشده است.',
                            total: pastYearData.total,
                            items: pastYearData.items,
                            companySeries: buildPastCompSeries(buildPastYearSeries)
                          },
                          {
                            id: 'past_ret_family_10',
                            label: 'به تفکیک خانواده شغلی',
                            chartTitle: 'نمودار آمار بازنشستگان ۱۰ سال گذشته به تفکیک خانواده شغلی',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب فراوانی خانواده‌ها',
                            insightLabel: 'تعداد خانواده‌های شغلی دارای بازنشسته (۱۳۹۴ تا ۱۴۰۴)',
                            insightValue: `${toPersianDigits(pastFamCounts.length)} خانواده شغلی`,
                            emptyMessage: isUsingRealData ? MISSING_DATA_LABEL : 'در این محدوده موردی برای بازنشستگان ۱۰ سال گذشته ثبت نشده است.',
                            total: pastFamData.total,
                            items: pastFamData.items,
                            companySeries: buildPastCompSeries(buildPastFamilySeries)
                          }
                        ];
                      } else if (activeSectionModal === 'retirement_10_years') {
                        const horizonYears: 10 = 10;
                        const horizonText = 'بازنشستگان ۱۰ سال آینده';
                        accentColor = 'blue';
                        const scopeNearList = scopePositions.filter(p => isWithinRetirementHorizon(p, horizonYears));
                        const allNearList = dashboardPositions.filter(p => isWithinRetirementHorizon(p, horizonYears));
                        const nearGradeKeys = buildGradeStats(allNearList, false).map(g => g.gradeEn);

                        const extractNearByGrade = (list: typeof dashboardPositions) => {
                          const near = list.filter(p => isWithinRetirementHorizon(p, horizonYears));
                          const stats = buildGradeStats(near, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s.occupied]));
                          return {
                            total: near.length,
                            items: nearGradeKeys.map((g, idx) => ({
                              key: g,
                              label: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g)}`,
                              shortLabel: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : formatPositionGrade(g),
                              count: map.get(g) || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const famCounts = OIL_JOB_FAMILIES.map(f => ({
                          code: f.familyCode,
                          name: f.familyName,
                          count: scopeNearList.filter(p => p.jobFamilyCode === f.familyCode).length
                        }))
                          .filter(f => f.count > 0)
                          .sort((a, b) => b.count - a.count);
                        const topNearFams = famCounts.slice(0, 7);
                        const hasOtherNearFam = famCounts.length > 7;
                        const topNearFamSet = new Set(topNearFams.map(f => f.code));

                        const extractNearByFamily = (list: typeof dashboardPositions) => {
                          const near = list.filter(p => isWithinRetirementHorizon(p, horizonYears));
                          const items: SCurveCategoryItem[] = topNearFams.map((f, idx) => ({
                            key: f.code,
                            label: f.name,
                            shortLabel: f.name,
                            count: near.filter(p => p.jobFamilyCode === f.code).length,
                            color: PALETTE[idx % PALETTE.length]
                          }));
                          if (hasOtherNearFam) {
                            items.push({
                              key: '__other_fams__',
                              label: 'سایر خانواده‌های شغلی',
                              shortLabel: 'سایر خانواده‌ها',
                              count: near.filter(p => !topNearFamSet.has(p.jobFamilyCode)).length,
                              color: '#64748b'
                            });
                          }
                          return { total: near.length, items };
                        };

                        const horizonYearsList = Array.from(
                          { length: horizonYears },
                          (_, i) => retirementBaseYear + i
                        );

                        const extractNearByYear = (list: typeof dashboardPositions) => {
                          const counts = new Map<number, number>();
                          horizonYearsList.forEach(y => counts.set(y, 0));
                          let total = 0;
                          list.forEach(p => {
                            const y = getRetirementMatrixYear(p, horizonYears);
                            if (y !== null) {
                              counts.set(y, (counts.get(y) || 0) + 1);
                              total += 1;
                            }
                          });
                          return {
                            total,
                            items: horizonYearsList.map((y, idx) => ({
                              key: String(y),
                              label: `سال ${toPersianDigits(y)}`,
                              shortLabel: toPersianDigits(y),
                              count: counts.get(y) || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const nearYearData = extractNearByYear(scopePositions);
                        const nearGradeData = extractNearByGrade(scopePositions);
                        const nearFamData = extractNearByFamily(scopePositions);
                        const scopeOccupiedCount = scopePositions.filter(p => p.occupancyStatus === 'دارای شاغل').length;
                        const nearRatioPct = scopeOccupiedCount > 0 ? Math.round((scopeNearList.length / scopeOccupiedCount) * 100) : 0;

                        subViews = [
                          {
                            id: `near_ret_year_${horizonYears}`,
                            label: 'به تفکیک سال بازنشستگی',
                            chartTitle: `نمودار ${horizonText} به تفکیک سال بازنشستگی`,
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب سنوات بازنشستگی',
                            insightLabel: `نسبت ${horizonText} به کل شاغلین`,
                            insightValue: `${toPersianDigits(scopeNearList.length)} از ${toPersianDigits(scopeOccupiedCount)} شاغل (${toPersianDigits(nearRatioPct)}٪)`,
                            emptyMessage: `در این محدوده موردی برای ${horizonText} ثبت نشده است.`,
                            total: nearYearData.total,
                            items: nearYearData.items,
                            companySeries: buildCompSeries(extractNearByYear)
                          },
                          {
                            id: `near_ret_family_${horizonYears}`,
                            label: 'به تفکیک خانواده شغلی',
                            chartTitle: `نمودار ${horizonText} به تفکیک خانواده شغلی`,
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب فراوانی خانواده‌ها',
                            insightLabel: 'تعداد خانواده‌های شغلی متأثر از بازنشستگی',
                            insightValue: `${toPersianDigits(famCounts.length)} خانواده شغلی`,
                            emptyMessage: `در این محدوده موردی برای ${horizonText} ثبت نشده است.`,
                            total: nearFamData.total,
                            items: nearFamData.items,
                            companySeries: buildCompSeries(extractNearByFamily)
                          },
                          {
                            id: `near_ret_grade_${horizonYears}`,
                            label: 'به تفکیک پایه سمت',
                            chartTitle: `نمودار ${horizonText} به تفکیک پایه سمت`,
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب پایه‌های سمت',
                            insightLabel: `نسبت ${horizonText} به کل شاغلین`,
                            insightValue: `${toPersianDigits(scopeNearList.length)} از ${toPersianDigits(scopeOccupiedCount)} شاغل (${toPersianDigits(nearRatioPct)}٪)`,
                            emptyMessage: `در این محدوده موردی برای ${horizonText} ثبت نشده است.`,
                            total: nearGradeData.total,
                            items: nearGradeData.items,
                            companySeries: buildCompSeries(extractNearByGrade)
                          }
                        ];
                      } else if (activeSectionModal === 'retirement_deferrals') {
                        accentColor = 'amber';
                        if (useImportedDeferrals) {
                          const scopeEntries =
                            effectiveSectionCompany && importedDeferralsHaveCompany
                              ? scopedImportedDeferrals.filter(
                                  e =>
                                    e.company === effectiveSectionCompany &&
                                    (modalSectionManagement === 'ALL' ||
                                      (e.management?.trim() || 'سایر / ثبت نشده') === modalSectionManagement)
                                )
                              : scopedImportedDeferrals;

                          const buildEntryCompSeries = (
                            extractor: (entries: RetirementDeferralEntry[]) => { total: number; items: SCurveCategoryItem[] }
                          ): SCurveCompanySeries[] => {
                            if (!importedDeferralsHaveCompany) return [];
                            return scopedCompanyOrder.map(code => {
                              const compEntries = scopedImportedDeferrals.filter(e => e.company === code);
                              const res = extractor(compEntries);
                              return {
                                code,
                                name: COMPANIES[code].name,
                                shortName: COMPANIES[code].shortName,
                                total: res.total,
                                items: res.items
                              };
                            });
                          };

                          const durationSet = Array.from(
                            new Set(scopedImportedDeferrals.map(e => (e.deferralDuration || MISSING_DATA_LABEL).trim()))
                          ).sort((a, b) => a.localeCompare(b, 'fa'));
                          const extractEntriesByDuration = (entries: RetirementDeferralEntry[]) => ({
                            total: entries.length,
                            items: durationSet.map((dur, idx) => ({
                              key: dur,
                              label: dur === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `مدت تعویق: ${toPersianDigits(dur)}`,
                              shortLabel: toPersianDigits(dur),
                              count: entries.filter(e => (e.deferralDuration || MISSING_DATA_LABEL).trim() === dur).length,
                              color: dur === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          });

                          const sortGrades = (keys: string[]) =>
                            keys.sort((a, b) => {
                              if (a === MISSING_DATA_LABEL) return 1;
                              if (b === MISSING_DATA_LABEL) return -1;
                              if (a === 'بدون پایه شخصی') return 1;
                              if (b === 'بدون پایه شخصی') return -1;
                              return comparePositionGrades(a, b);
                            });

                          const gradeKeys = sortGrades(
                            Array.from(new Set(scopedImportedDeferrals.map(e => normalizePositionGrade(e.grade) || NO_POSITION_GRADE_LABEL)))
                          );
                          const extractEntriesByGrade = (entries: RetirementDeferralEntry[]) => ({
                            total: entries.length,
                            items: gradeKeys.map((g, idx) => ({
                              key: g,
                              label: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g)}`,
                              shortLabel: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : formatPositionGrade(g),
                              count: entries.filter(e => (normalizePositionGrade(e.grade) || NO_POSITION_GRADE_LABEL) === g).length,
                              color: g === NO_POSITION_GRADE_LABEL || g === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          });

                          const pGradeKeys = sortGrades(
                            Array.from(new Set(scopedImportedDeferrals.map(e => e.personalGrade?.trim() || MISSING_DATA_LABEL)))
                          );
                          const extractEntriesByPersonalGrade = (entries: RetirementDeferralEntry[]) => ({
                            total: entries.length,
                            items: pGradeKeys.map((g, idx) => ({
                              key: g,
                              label:
                                g === MISSING_DATA_LABEL || g === 'بدون پایه شخصی'
                                  ? g
                                  : `پایه شخصی ${formatPositionGrade(g)}`,
                              shortLabel:
                                g === MISSING_DATA_LABEL || g === 'بدون پایه شخصی'
                                  ? g
                                  : formatPositionGrade(g),
                              count: entries.filter(e => (e.personalGrade?.trim() || MISSING_DATA_LABEL) === g).length,
                              color: g === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          });

                          const statusKeys = Array.from(
                            new Set(scopedImportedDeferrals.map(e => e.serviceStatus?.trim() || MISSING_DATA_LABEL))
                          ).sort((a, b) => {
                            if (a === 'شاغل') return -1;
                            if (b === 'شاغل') return 1;
                            if (a === 'خاتمه خدمت') return -1;
                            if (b === 'خاتمه خدمت') return 1;
                            return a.localeCompare(b, 'fa');
                          });
                          const extractEntriesByStatus = (entries: RetirementDeferralEntry[]) => ({
                            total: entries.length,
                            items: statusKeys.map((status, idx) => ({
                              key: status,
                              label: status,
                              shortLabel: status,
                              count: entries.filter(e => (e.serviceStatus?.trim() || MISSING_DATA_LABEL) === status).length,
                              color:
                                status === 'شاغل'
                                  ? '#059669'
                                  : status === 'خاتمه خدمت'
                                    ? '#e11d48'
                                    : status === MISSING_DATA_LABEL
                                      ? '#94a3b8'
                                      : PALETTE[idx % PALETTE.length]
                            }))
                          });

                          const degKeys = Array.from(
                            new Set(scopedImportedDeferrals.map(e => e.occupantDegree?.trim() || MISSING_DATA_LABEL))
                          ).sort((a, b) => {
                            const ia = (ORDERED_DEGREES as readonly string[]).indexOf(a);
                            const ib = (ORDERED_DEGREES as readonly string[]).indexOf(b);
                            if (ia !== -1 && ib !== -1) return ia - ib;
                            if (ia !== -1) return -1;
                            if (ib !== -1) return 1;
                            if (a === MISSING_DATA_LABEL) return 1;
                            if (b === MISSING_DATA_LABEL) return -1;
                            return a.localeCompare(b, 'fa');
                          });
                          const extractEntriesByDegree = (entries: RetirementDeferralEntry[]) => ({
                            total: entries.length,
                            items: degKeys.map((deg, idx) => ({
                              key: deg,
                              label: deg,
                              shortLabel: deg,
                              count: entries.filter(e => (e.occupantDegree?.trim() || MISSING_DATA_LABEL) === deg).length,
                              color: deg === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          });

                          const famCountMap = new Map<string, number>();
                          for (const e of scopeEntries) {
                            const fname = e.familyName?.trim() || MISSING_DATA_LABEL;
                            famCountMap.set(fname, (famCountMap.get(fname) || 0) + 1);
                          }
                          const famCounts = Array.from(famCountMap.entries())
                            .map(([name, count]) => ({ name, count }))
                            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fa'));
                          const topFams = famCounts.slice(0, 7);
                          const hasOtherFam = famCounts.length > 7;
                          const topFamSet = new Set(topFams.map(f => f.name));
                          const extractEntriesByFamily = (entries: RetirementDeferralEntry[]) => {
                            const items: SCurveCategoryItem[] = topFams.map((f, idx) => ({
                              key: f.name,
                              label: f.name,
                              shortLabel: f.name,
                              count: entries.filter(e => (e.familyName?.trim() || MISSING_DATA_LABEL) === f.name).length,
                              color: f.name === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }));
                            if (hasOtherFam) {
                              items.push({
                                key: '__other_def_fams__',
                                label: 'سایر خانواده‌های شغلی',
                                shortLabel: 'سایر خانواده‌ها',
                                count: entries.filter(e => !topFamSet.has(e.familyName?.trim() || MISSING_DATA_LABEL)).length,
                                color: '#64748b'
                              });
                            }
                            return { total: entries.length, items };
                          };

                          const durData = extractEntriesByDuration(scopeEntries);
                          const gradeData = extractEntriesByGrade(scopeEntries);
                          const pGradeData = extractEntriesByPersonalGrade(scopeEntries);
                          const statusData = extractEntriesByStatus(scopeEntries);
                          const degData = extractEntriesByDegree(scopeEntries);
                          const famData = extractEntriesByFamily(scopeEntries);
                          const multiDeferralCount = scopeEntries.filter(e => (e.deferralCount ?? 0) > 1).length;
                          const multiDeferralPct = scopeEntries.length > 0 ? Math.round((multiDeferralCount / scopeEntries.length) * 100) : 0;

                          subViews = [
                            {
                              id: 'def_family',
                              label: 'بر اساس خانواده شغلی',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک خانواده شغلی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب فراوانی خانواده‌ها',
                              insightLabel: 'خانواده‌های شغلی موجود در فایل',
                              insightValue: `${toPersianDigits(famCounts.length)} خانواده شغلی`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: famData.total,
                              items: famData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByFamily)
                            },
                            {
                              id: 'def_duration',
                              label: 'بر اساس مدت تعویق',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق بر اساس مدت زمان تعویق',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب مدت تعویق',
                              insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                              insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: durData.total,
                              items: durData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByDuration)
                            },
                            {
                              id: 'def_grade',
                              label: 'بر اساس پایه سمت',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک پایه سمت',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب پایه‌های سمت',
                              insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                              insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: gradeData.total,
                              items: gradeData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByGrade)
                            },
                            {
                              id: 'def_personal_grade',
                              label: 'بر اساس پایه شخصی',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک پایه شخصی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب پایه‌های شخصی',
                              insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                              insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: pGradeData.total,
                              items: pGradeData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByPersonalGrade)
                            },
                            {
                              id: 'def_service_status',
                              label: 'بر اساس وضعیت شاغل',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک وضعیت شاغل (شاغل / خاتمه خدمت)',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'وضعیت شاغل',
                              insightLabel: 'تعداد افراد دارای وضعیت خاتمه خدمت',
                              insightValue: `${toPersianDigits(scopeEntries.filter(e => e.serviceStatus === 'خاتمه خدمت').length)} نفر`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: statusData.total,
                              items: statusData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByStatus)
                            },
                            {
                              id: 'def_occ_degree',
                              label: 'بر اساس سطح تحصیلی شاغل',
                              chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک سطح تحصیلی شاغل',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                              insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                              insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                              emptyMessage: 'در این محدوده ردیفی در فایل تعویق بازنشستگی ثبت نشده است.',
                              total: degData.total,
                              items: degData.items,
                              companySeries: buildEntryCompSeries(extractEntriesByDegree)
                            }
                          ];
                        } else {
                        const scopeDefList = scopePositions.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                        const allDefList = dashboardPositions.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);

                        const durationSet = Array.from(
                          new Set(allDefList.map(p => (p.retirementDeferralDuration || MISSING_DATA_LABEL).trim()))
                        ).sort((a, b) => a.localeCompare(b, 'fa'));

                        const extractDefByDuration = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          return {
                            total: def.length,
                            items: durationSet.map((dur, idx) => ({
                              key: dur,
                              label: `مدت تعویق: ${toPersianDigits(dur)}`,
                              shortLabel: toPersianDigits(dur),
                              count: def.filter(p => (p.retirementDeferralDuration || MISSING_DATA_LABEL).trim() === dur).length,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const defGradeKeys = buildGradeStats(allDefList, false).map(g => g.gradeEn);
                        const extractDefByGrade = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          const stats = buildGradeStats(def, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s.occupied]));
                          return {
                            total: def.length,
                            items: defGradeKeys.map((g, idx) => ({
                              key: g,
                              label: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g)}`,
                              shortLabel: g === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : formatPositionGrade(g),
                              count: map.get(g) || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const defPersonalGradeKeys = buildGradeStats(allDefList, false)
                          .filter(g => g.personalOccupied > 0)
                          .map(g => g.gradeEn);
                        const extractDefByPersonalGrade = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          const stats = buildGradeStats(def, false);
                          const map = new Map(stats.map(s => [s.gradeEn, s.personalOccupied]));
                          return {
                            total: def.length,
                            items: defPersonalGradeKeys.map((g, idx) => ({
                              key: g,
                              label:
                                g === MISSING_DATA_LABEL || g === 'بدون پایه شخصی'
                                  ? g
                                  : `پایه شخصی ${formatPositionGrade(g)}`,
                              shortLabel:
                                g === MISSING_DATA_LABEL || g === 'بدون پایه شخصی'
                                  ? g
                                  : formatPositionGrade(g),
                              count: map.get(g) || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const defFamCounts = OIL_JOB_FAMILIES.map(f => ({
                          code: f.familyCode,
                          name: f.familyName,
                          count: scopeDefList.filter(p => p.jobFamilyCode === f.familyCode).length
                        }))
                          .filter(f => f.count > 0)
                          .sort((a, b) => b.count - a.count);
                        const topDefFams = defFamCounts.slice(0, 7);
                        const hasOtherDefFam = defFamCounts.length > 7;
                        const topDefFamSet = new Set(topDefFams.map(f => f.code));

                        const extractDefByFamily = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          const items: SCurveCategoryItem[] = topDefFams.map((f, idx) => ({
                            key: f.code,
                            label: f.name,
                            shortLabel: f.name,
                            count: def.filter(p => p.jobFamilyCode === f.code).length,
                            color: PALETTE[idx % PALETTE.length]
                          }));
                          if (hasOtherDefFam) {
                            items.push({
                              key: '__other_def_fams__',
                              label: 'سایر خانواده‌های شغلی',
                              shortLabel: 'سایر خانواده‌ها',
                              count: def.filter(p => !topDefFamSet.has(p.jobFamilyCode)).length,
                              color: '#64748b'
                            });
                          }
                          return { total: def.length, items };
                        };

                        const defServiceStatusKeys = Array.from(
                          new Set(allDefList.map(resolveDeferralServiceStatus))
                        ).sort((a, b) => {
                          if (a === 'شاغل') return -1;
                          if (b === 'شاغل') return 1;
                          if (a === 'خاتمه خدمت') return -1;
                          if (b === 'خاتمه خدمت') return 1;
                          return a.localeCompare(b, 'fa');
                        });
                        const extractDefByServiceStatus = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          return {
                            total: def.length,
                            items: defServiceStatusKeys.map((status, idx) => ({
                              key: status,
                              label: status,
                              shortLabel: status,
                              count: def.filter(p => resolveDeferralServiceStatus(p) === status).length,
                              color:
                                status === 'شاغل'
                                  ? '#059669'
                                  : status === 'خاتمه خدمت'
                                    ? '#e11d48'
                                    : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const defOccDegreeKeys = Array.from(
                          new Set(allDefList.map(resolveDeferralOccupantDegree))
                        ).sort((a, b) => {
                          const ia = (ORDERED_DEGREES as readonly string[]).indexOf(a);
                          const ib = (ORDERED_DEGREES as readonly string[]).indexOf(b);
                          if (ia !== -1 && ib !== -1) return ia - ib;
                          if (ia !== -1) return -1;
                          if (ib !== -1) return 1;
                          if (a === MISSING_DATA_LABEL) return 1;
                          if (b === MISSING_DATA_LABEL) return -1;
                          return a.localeCompare(b, 'fa');
                        });
                        const extractDefByOccDegree = (list: typeof dashboardPositions) => {
                          const def = list.filter(p => p.occupancyStatus === 'دارای شاغل' && p.hasRetirementDeferral);
                          return {
                            total: def.length,
                            items: defOccDegreeKeys.map((deg, idx) => ({
                              key: deg,
                              label: deg,
                              shortLabel: deg,
                              count: def.filter(p => resolveDeferralOccupantDegree(p) === deg).length,
                              color: deg === MISSING_DATA_LABEL ? '#94a3b8' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const durData = extractDefByDuration(scopePositions);
                        const gradeData = extractDefByGrade(scopePositions);
                        const personalGradeData = extractDefByPersonalGrade(scopePositions);
                        const serviceStatusData = extractDefByServiceStatus(scopePositions);
                        const occDegreeData = extractDefByOccDegree(scopePositions);
                        const famData = extractDefByFamily(scopePositions);
                        const multiDeferralCount = scopeDefList.filter(p => (p.retirementDeferralCount ?? 1) > 1).length;
                        const multiDeferralPct = scopeDefList.length > 0 ? Math.round((multiDeferralCount / scopeDefList.length) * 100) : 0;

                        subViews = [
                          {
                            id: 'def_duration',
                            label: 'بر اساس مدت تعویق',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق بر اساس مدت زمان تعویق',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب مدت تعویق',
                            insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                            insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: durData.total,
                            items: durData.items,
                            companySeries: buildCompSeries(extractDefByDuration)
                          },
                          {
                            id: 'def_grade',
                            label: 'بر اساس پایه سمت',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک پایه سمت',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب پایه‌های سمت',
                            insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                            insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: gradeData.total,
                            items: gradeData.items,
                            companySeries: buildCompSeries(extractDefByGrade)
                          },
                          {
                            id: 'def_personal_grade',
                            label: 'بر اساس پایه شخصی',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک پایه شخصی',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب پایه‌های شخصی',
                            insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                            insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: personalGradeData.total,
                            items: personalGradeData.items,
                            companySeries: buildCompSeries(extractDefByPersonalGrade)
                          },
                          {
                            id: 'def_service_status',
                            label: 'بر اساس وضعیت شاغل',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک وضعیت شاغل (شاغل / خاتمه خدمت)',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'وضعیت شاغل',
                            insightLabel: 'تعداد افراد دارای وضعیت خاتمه خدمت',
                            insightValue: `${toPersianDigits(scopeDefList.filter(p => resolveDeferralServiceStatus(p) === 'خاتمه خدمت').length)} نفر`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: serviceStatusData.total,
                            items: serviceStatusData.items,
                            companySeries: buildCompSeries(extractDefByServiceStatus)
                          },
                          {
                            id: 'def_occ_degree',
                            label: 'بر اساس سطح تحصیلی شاغل',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک سطح تحصیلی شاغل',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                            insightLabel: 'شاغلین با بیش از ۱ بار تعویق بازنشستگی',
                            insightValue: `${toPersianDigits(multiDeferralCount)} نفر (${toPersianDigits(multiDeferralPct)}٪)`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: occDegreeData.total,
                            items: occDegreeData.items,
                            companySeries: buildCompSeries(extractDefByOccDegree)
                          },
                          {
                            id: 'def_family',
                            label: 'بر اساس خانواده شغلی',
                            chartTitle: 'نمودار شاغلین دارای مجوز تعویق به تفکیک خانواده شغلی',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب فراوانی خانواده‌ها',
                            insightLabel: 'خانواده‌های شغلی دارای مجوز تعویق',
                            insightValue: `${toPersianDigits(defFamCounts.length)} خانواده شغلی`,
                            emptyMessage: 'در این محدوده شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.',
                            total: famData.total,
                            items: famData.items,
                            companySeries: buildCompSeries(extractDefByFamily)
                          }
                        ];
                        }
                      } else if (activeSectionModal === 'veteran_conversions') {
                        accentColor = 'emerald';
                        const shortLicenseLabel = (lic: string): string => {
                          if (lic.startsWith('رای دیوان')) {
                            if (lic.includes('ماده ۴۴')) return 'رای دیوان (ماده ۴۴)';
                            if (lic.includes('۱۴۰۰')) return 'رای دیوان (۱۴۰۰)';
                            if (lic.includes('۱۴۰۱')) return 'رای دیوان (۱۴۰۱)';
                          }
                          if (lic.includes('ماده ۴۴')) return 'بند (و) ماده ۴۴';
                          if (lic.includes('۱۴۰۰')) return 'بند (د) تبصره ۲۰ (۱۴۰۰)';
                          if (lic.includes('۱۴۰۱')) return 'بند (و) تبصره ۲۰ (۱۴۰۱)';
                          return lic;
                        };

                        const extractVetByLicense = (list: typeof dashboardPositions) => {
                          const vet = list.filter(p => p.occupancyStatus === 'دارای شاغل' && Boolean(getEffectiveVeteranLicense(p)));
                          return {
                            total: vet.length,
                            items: VETERAN_CONVERSION_LICENSES.map((lic, idx) => ({
                              key: lic,
                              label: lic,
                              shortLabel: shortLicenseLabel(lic),
                              count: vet.filter(p => getEffectiveVeteranLicense(p) === lic).length,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractVetByDegree = (list: typeof dashboardPositions, onlyCode31 = false) => {
                          const vet = list.filter(
                            p =>
                              p.occupancyStatus === 'دارای شاغل' &&
                              Boolean(getEffectiveVeteranLicense(p)) &&
                              (!onlyCode31 || isPostTypeCode31(p.postType))
                          );
                          const getVetDeg = (p: (typeof dashboardPositions)[number]): DegreeLevel | typeof MISSING_DATA_LABEL => {
                            if (isValidDegreeLevel(p.occupantDegreeLevel)) return p.occupantDegreeLevel;
                            if (!isUsingRealData && isValidDegreeLevel(p.degreeLevel)) return p.degreeLevel;
                            return MISSING_DATA_LABEL;
                          };
                          const items: SCurveCategoryItem[] = ORDERED_DEGREES.map((deg, idx) => ({
                            key: deg,
                            label: deg,
                            count: vet.filter(p => getVetDeg(p) === deg).length,
                            color: onlyCode31 ? '#059669' : PALETTE[idx % PALETTE.length]
                          }));
                          const missingVetDegCount = vet.filter(p => getVetDeg(p) === MISSING_DATA_LABEL).length;
                          if (missingVetDegCount > 0) {
                            items.push({
                              key: '__missing_vet_deg__',
                              label: MISSING_DATA_LABEL,
                              count: missingVetDegCount,
                              color: '#64748b'
                            });
                          }
                          return {
                            total: vet.length,
                            items
                          };
                        };

                        const extractVetByCode31 = (list: typeof dashboardPositions) => {
                          const vet = list.filter(p => p.occupancyStatus === 'دارای شاغل' && Boolean(getEffectiveVeteranLicense(p)));
                          return {
                            total: vet.length,
                            items: [
                              { key: 'code31', label: 'انتصاب در سمت‌های کد ۳۱', shortLabel: 'سمت‌های کد ۳۱', count: vet.filter(p => isPostTypeCode31(p.postType)).length, color: '#059669' },
                              { key: 'other', label: 'انتصاب در سایر سمت‌های سازمانی', shortLabel: 'سایر سمت‌ها', count: vet.filter(p => !isPostTypeCode31(p.postType)).length, color: '#4f46e5' }
                            ]
                          };
                        };

                        const licData = extractVetByLicense(scopePositions);
                        const degData = extractVetByDegree(scopePositions, false);
                        const degCode31Data = extractVetByDegree(scopePositions, true);
                        const code31Data = extractVetByCode31(scopePositions);
                        const code31Count = code31Data.items[0].count;
                        const code31Pct = code31Data.total > 0 ? Math.round((code31Count / code31Data.total) * 100) : 0;

                        subViews = [
                          {
                            id: 'vet_license',
                            label: 'نوع مجوز استخدام ایثارگری',
                            chartTitle: 'نمودار شاغلین تبدیل وضعیت ایثارگری بر اساس نوع مجوز',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب مجوزهای قانونی',
                            insightLabel: 'سهم انتصاب در سمت‌های کد ۳۱',
                            insightValue: `${toPersianDigits(code31Count)} نفر (${toPersianDigits(code31Pct)}٪)`,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: licData.total,
                            items: licData.items,
                            companySeries: buildCompSeries(extractVetByLicense)
                          },
                          {
                            id: 'vet_degree',
                            label: 'سطح تحصیلات شاغلین ایثارگری',
                            chartTitle: 'نمودار شاغلین تبدیل وضعیت ایثارگری بر اساس سطح تحصیلات',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                            insightLabel: 'سهم انتصاب در سمت‌های کد ۳۱',
                            insightValue: `${toPersianDigits(code31Count)} نفر (${toPersianDigits(code31Pct)}٪)`,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: degData.total,
                            items: degData.items,
                            companySeries: buildCompSeries(l => extractVetByDegree(l, false)),
                            overlaySeries: {
                              label: 'انتصاب کد ۳۱',
                              color: '#059669',
                              total: degCode31Data.total,
                              items: degCode31Data.items
                            }
                          },
                          {
                            id: 'vet_code31',
                            label: 'کد ۳۱ در برابر سایر سمت‌ها',
                            chartTitle: 'نمودار تفکیک انتصاب کد ۳۱ و سایر سمت‌های سازمانی',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترتیب نوع انتصاب',
                            insightLabel: 'سهم انتصاب در سمت‌های کد ۳۱',
                            insightValue: `${toPersianDigits(code31Count)} از ${toPersianDigits(code31Data.total)} نفر (${toPersianDigits(code31Pct)}٪)`,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: code31Data.total,
                            items: code31Data.items,
                            companySeries: buildCompSeries(extractVetByCode31)
                          }
                        ];
                      } else if (activeSectionModal === 'veteran_demographics') {
                        accentColor = 'teal';
                        const extractVetByAge = (list: typeof dashboardPositions) => {
                          const s = buildVeteranConversionSummary(list);
                          const includeMissing = veteranConversionSummary.ageBucketRows.some(b => b.key === '__missing_age__');
                          const rows = [
                            ...ELITE_AGE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_age__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalCount,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.ageBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_age__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractVetByService = (list: typeof dashboardPositions) => {
                          const s = buildVeteranConversionSummary(list);
                          const includeMissing = veteranConversionSummary.serviceBucketRows.some(b => b.key === '__missing_service__');
                          const rows = [
                            ...ELITE_SERVICE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_service__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalCount,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.serviceBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_service__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractVetByGender = (list: typeof dashboardPositions) => {
                          const s = buildVeteranConversionSummary(list);
                          const items: SCurveCategoryItem[] = [
                            { key: 'مرد', label: 'شاغلین تبدیل وضعیت مرد', shortLabel: 'مرد', count: s.genderStats.maleCount, color: '#0284c7' },
                            { key: 'زن', label: 'شاغلین تبدیل وضعیت زن', shortLabel: 'زن', count: s.genderStats.femaleCount, color: '#e11d48' }
                          ];
                          if (veteranConversionSummary.genderStats.missingGenderCount > 0) {
                            items.push({
                              key: '__missing_gender__',
                              label: MISSING_DATA_LABEL,
                              shortLabel: 'نامشخص',
                              count: s.genderStats.missingGenderCount,
                              color: '#64748b'
                            });
                          }
                          return { total: s.totalCount, items };
                        };

                        const scopedVetSum = buildVeteranConversionSummary(scopePositions);
                        const vetAgeData = extractVetByAge(scopePositions);
                        const vetServiceData = extractVetByService(scopePositions);
                        const vetGenderData = extractVetByGender(scopePositions);

                        subViews = [
                          {
                            id: 'vet_age_dist',
                            label: 'توزیع سنی شاغلین ایثارگری',
                            chartTitle: 'نمودار توزیع سنی شاغلین تبدیل وضعیت یافته ایثارگری',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'گروه‌های سنی',
                            insightLabel: 'میانگین سن شاغلین ایثارگری',
                            insightValue:
                              scopedVetSum.avgAge !== null
                                ? `${toPersianDigits(scopedVetSum.avgAge)} سال`
                                : MISSING_DATA_LABEL,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: vetAgeData.total,
                            items: vetAgeData.items,
                            companySeries: buildCompSeries(extractVetByAge)
                          },
                          {
                            id: 'vet_service_dist',
                            label: 'توزیع سابقه خدمت شاغلین ایثارگری',
                            chartTitle: 'نمودار توزیع سابقه خدمت شاغلین تبدیل وضعیت یافته ایثارگری',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'بازه‌های سابقه خدمت',
                            insightLabel: 'میانگین سابقه خدمت شاغلین ایثارگری',
                            insightValue:
                              scopedVetSum.avgServiceYears !== null
                                ? `${toPersianDigits(scopedVetSum.avgServiceYears)} سال`
                                : MISSING_DATA_LABEL,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: vetServiceData.total,
                            items: vetServiceData.items,
                            companySeries: buildCompSeries(extractVetByService)
                          },
                          {
                            id: 'vet_gender_dist',
                            label: 'توزیع جنسیت شاغلین ایثارگری',
                            chartTitle: 'نمودار توزیع جنسیتی شاغلین تبدیل وضعیت یافته ایثارگری',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترکیب جنسیتی',
                            insightLabel: 'سهم مرد و زن',
                            insightValue: `مرد: ${toPersianDigits(scopedVetSum.genderStats.malePct)}٪ · زن: ${toPersianDigits(scopedVetSum.genderStats.femalePct)}٪`,
                            emptyMessage: 'در این محدوده شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.',
                            total: vetGenderData.total,
                            items: vetGenderData.items,
                            companySeries: buildCompSeries(extractVetByGender)
                          }
                        ];
                      } else if (activeSectionModal === 'occupants_demographics') {
                        accentColor = 'teal';
                        const extractOccByGender = (list: typeof dashboardPositions) => {
                          const s = buildOccupantsDemographicsSummary(list);
                          const items: SCurveCategoryItem[] = [
                            { key: 'مرد', label: 'شاغلین مرد', shortLabel: 'مرد', count: s.genderStats.maleCount, color: '#0284c7' },
                            { key: 'زن', label: 'شاغلین زن', shortLabel: 'زن', count: s.genderStats.femaleCount, color: '#e11d48' }
                          ];
                          if (occupantsDemographicsSummary.genderStats.missingGenderCount > 0) {
                            items.push({
                              key: '__missing_gender__',
                              label: MISSING_DATA_LABEL,
                              shortLabel: 'نامشخص',
                              count: s.genderStats.missingGenderCount,
                              color: '#64748b'
                            });
                          }
                          return { total: s.totalCount, items };
                        };

                        const extractOccByAge = (list: typeof dashboardPositions) => {
                          const s = buildOccupantsDemographicsSummary(list);
                          const includeMissing = occupantsDemographicsSummary.ageBucketRows.some(b => b.key === '__missing_age__');
                          const rows = [
                            ...ELITE_AGE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_age__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalCount,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.ageBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_age__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractOccByService = (list: typeof dashboardPositions) => {
                          const s = buildOccupantsDemographicsSummary(list);
                          const includeMissing = occupantsDemographicsSummary.serviceBucketRows.some(b => b.key === '__missing_service__');
                          const rows = [
                            ...ELITE_SERVICE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_service__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalCount,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.serviceBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_service__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const scopedOccSum = buildOccupantsDemographicsSummary(scopePositions);
                        const occGenderData = extractOccByGender(scopePositions);
                        const occAgeData = extractOccByAge(scopePositions);
                        const occServiceData = extractOccByService(scopePositions);

                        subViews = [
                          {
                            id: 'occ_demog_gender',
                            label: 'توزیع جنسیت شاغلین',
                            chartTitle: 'نمودار توزیع جنسیتی شاغلین',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'ترکیب جنسیتی',
                            insightLabel: 'سهم مرد و زن',
                            insightValue: `مرد: ${toPersianDigits(scopedOccSum.genderStats.malePct)}٪ · زن: ${toPersianDigits(scopedOccSum.genderStats.femalePct)}٪`,
                            emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                            total: occGenderData.total,
                            items: occGenderData.items,
                            companySeries: buildCompSeries(extractOccByGender)
                          },
                          {
                            id: 'occ_demog_age',
                            label: 'توزیع سنی شاغلین',
                            chartTitle: 'نمودار توزیع سنی شاغلین',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'گروه‌های سنی',
                            insightLabel: 'میانگین سن شاغلین',
                            insightValue:
                              scopedOccSum.avgAge !== null
                                ? `${toPersianDigits(scopedOccSum.avgAge)} سال`
                                : MISSING_DATA_LABEL,
                            emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                            total: occAgeData.total,
                            items: occAgeData.items,
                            companySeries: buildCompSeries(extractOccByAge)
                          },
                          {
                            id: 'occ_demog_service',
                            label: 'توزیع سنوات خدمت شاغلین',
                            chartTitle: 'نمودار توزیع سنوات خدمت شاغلین',
                            unitLabel: 'نفر',
                            standardOrderLabel: 'بازه‌های سنوات خدمت',
                            insightLabel: 'میانگین سنوات خدمت شاغلین',
                            insightValue:
                              scopedOccSum.avgServiceYears !== null
                                ? `${toPersianDigits(scopedOccSum.avgServiceYears)} سال`
                                : MISSING_DATA_LABEL,
                            emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                            total: occServiceData.total,
                            items: occServiceData.items,
                            companySeries: buildCompSeries(extractOccByService)
                          }
                        ];
                      } else if (activeSectionModal === 'hiring_type') {
                        accentColor = 'blue';
                        const hasMissingHT = missingHiringTypeCount > 0;
                        const extractHiringTypes = (list: typeof dashboardPositions) => {
                          let occTotal = 0;
                          const counts = new Map<string, number>();
                          let missingCnt = 0;
                          for (let i = 0; i < list.length; i += 1) {
                            const p = list[i];
                            if (p.occupancyStatus !== 'دارای شاغل') continue;
                            occTotal += 1;
                            const ht = getPositionHiringType(p);
                            if (ht === MISSING_DATA_LABEL) {
                              missingCnt += 1;
                            } else {
                              counts.set(ht, (counts.get(ht) || 0) + 1);
                            }
                          }
                          const items: SCurveCategoryItem[] = allHiringTypeCategories.map((ht, idx) => ({
                            key: ht,
                            label: ht,
                            shortLabel: ht
                              .replace('جذب نخبگان و استعدادهای درخشان', 'نخبگان و ممتازان')
                              .replace('انتقال / ماموریت از سایر دستگاه‌ها', 'انتقال / ماموریت')
                              .replace('قرارداد مدت معین / خرید خدمت', 'مدت معین / خرید خدمت')
                              .replace('سهمیه ایثارگران (ماده ۲۱)', 'ایثارگران ماده ۲۱'),
                            count: counts.get(ht) || 0,
                            color: PALETTE[idx % PALETTE.length]
                          }));
                          if (hasMissingHT) {
                            items.push({
                              key: '__missing_ht__',
                              label: MISSING_DATA_LABEL,
                              count: missingCnt,
                              color: '#64748b'
                            });
                          }
                          return { total: occTotal, items };
                        };

                        const htData = extractHiringTypes(scopePositions);
                        const topHt = [...htData.items].sort((a, b) => b.count - a.count)[0];
                        const topHtPct = htData.total > 0 && topHt ? Math.round((topHt.count / htData.total) * 100) : 0;

                        subViews = [
                          {
                            id: 'hiring_types_dist',
                            label: 'توزیع شاغلین به تفکیک نوع استخدام',
                            chartTitle: 'نمودار توزیع شاغلین به تفکیک نوع استخدام',
                            unitLabel: 'شاغل',
                            standardOrderLabel: 'ترتیب انواع استخدام',
                            insightLabel: topHt ? `بیشترین فراوانی: ${topHt.label}` : 'تنوع نوع استخدام',
                            insightValue: topHt
                              ? `${toPersianDigits(topHt.count)} نفر (${toPersianDigits(topHtPct)}٪)`
                              : '۰ نفر',
                            emptyMessage: 'در این محدوده شاغلی ثبت نشده است.',
                            total: htData.total,
                            items: htData.items,
                            companySeries: buildCompSeries(extractHiringTypes)
                          }
                        ];
                      } else if (
                        activeSectionModal === 'elites_overview' ||
                        activeSectionModal === 'elites_families' ||
                        activeSectionModal === 'elites_grades' ||
                        activeSectionModal === 'elites_demographics' ||
                        activeSectionModal === 'elites_roster'
                      ) {
                        accentColor = 'amber';
                        const extractEliteByCategory = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          return {
                            total: s.totalElitesScope,
                            items: s.categoryRows.map((row, idx) => ({
                              key: row.category,
                              label: row.category,
                              shortLabel: row.category
                                .replace('استعدادهای درخشان و رتبه‌های برتر دانشگاهی', 'استعدادهای درخشان')
                                .replace('نخبگان فناور، پژوهشی و المپیادی', 'فناور و پژوهشی'),
                              count: row.total,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByDegree = (list: typeof dashboardPositions) => {
                          const elites = list.filter(isElitePosition);
                          return {
                            total: elites.length,
                            items: ORDERED_DEGREES.map((deg, idx) => ({
                              key: deg,
                              label: deg,
                              count: elites.filter(p => getEliteDegree(p) === deg).length,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByTrack = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          return {
                            total: s.totalElitesScope,
                            items: s.trackStatuses.map((st, idx) => ({
                              key: st.status,
                              label: st.status,
                              shortLabel: st.status
                                .replace('در حال گذراندن دوره توانمندسازی و منتورینگ', 'دوره توانمندسازی'),
                              count: st.count,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByFamily = (list: typeof dashboardPositions) => {
                          const elites = list.filter(isElitePosition);
                          const activeFams = OIL_JOB_FAMILIES.filter(fam =>
                            dashboardPositions.some(p => isElitePosition(p) && p.jobFamilyCode === fam.familyCode)
                          );
                          return {
                            total: elites.length,
                            items: activeFams.map((fam, idx) => ({
                              key: fam.familyCode,
                              label: fam.familyName,
                              count: elites.filter(p => p.jobFamilyCode === fam.familyCode).length,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByPositionGrade = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          const allGrades = eliteSummary.gradeComparisonRows.filter(r => r.positionCount > 0);
                          return {
                            total: s.totalElitesScope,
                            items: allGrades.map((g, idx) => ({
                              key: g.gradeEn,
                              label: g.label,
                              shortLabel: g.gradeEn === NO_POSITION_GRADE_LABEL ? NO_POSITION_GRADE_LABEL : g.gradeEn === MISSING_DATA_LABEL ? 'نامشخص' : formatPositionGrade(g.gradeEn),
                              count: s.gradeComparisonRows.find(r => r.gradeEn === g.gradeEn)?.positionCount || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByPersonalGrade = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          const allPersonalGrades = eliteSummary.gradeComparisonRows.filter(r => r.personalCount > 0);
                          return {
                            total: s.totalElitesScope,
                            items: allPersonalGrades.map((g, idx) => ({
                              key: g.gradeEn,
                              label: g.label,
                              shortLabel:
                                g.gradeEn === 'بدون پایه شخصی'
                                  ? 'بدون پایه'
                                  : g.gradeEn === MISSING_DATA_LABEL
                                  ? 'نامشخص'
                                  : formatPositionGrade(g.gradeEn),
                              count: s.gradeComparisonRows.find(r => r.gradeEn === g.gradeEn)?.personalCount || 0,
                              color: PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByAge = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          const includeMissing = eliteSummary.ageBucketRows.some(b => b.key === '__missing_age__');
                          const rows = [
                            ...ELITE_AGE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_age__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalElitesScope,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.ageBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_age__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByService = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          const includeMissing = eliteSummary.serviceBucketRows.some(b => b.key === '__missing_service__');
                          const rows = [
                            ...ELITE_SERVICE_BUCKETS.map(b => ({ key: b.key as string, label: b.label as string })),
                            ...(includeMissing ? [{ key: '__missing_service__', label: MISSING_DATA_LABEL }] : [])
                          ];
                          return {
                            total: s.totalElitesScope,
                            items: rows.map((row, idx) => ({
                              key: row.key,
                              label: row.label,
                              shortLabel: row.label.replace(' سال و بالاتر', '+').replace(' سال', ''),
                              count: s.serviceBucketRows.find(b => b.key === row.key)?.count || 0,
                              color: row.key === '__missing_service__' ? '#64748b' : PALETTE[idx % PALETTE.length]
                            }))
                          };
                        };

                        const extractEliteByGender = (list: typeof dashboardPositions) => {
                          const s = buildEliteSummary(list);
                          const items: SCurveCategoryItem[] = [
                            { key: 'مرد', label: 'شاغلین نخبه مرد', shortLabel: 'مرد', count: s.genderStats.maleCount, color: '#0284c7' },
                            { key: 'زن', label: 'شاغلین نخبه زن', shortLabel: 'زن', count: s.genderStats.femaleCount, color: '#e11d48' }
                          ];
                          if (eliteSummary.genderStats.missingGenderCount > 0) {
                            items.push({
                              key: '__missing_gender__',
                              label: MISSING_DATA_LABEL,
                              shortLabel: 'نامشخص',
                              count: s.genderStats.missingGenderCount,
                              color: '#64748b'
                            });
                          }
                          return { total: s.totalElitesScope, items };
                        };

                        const scopedEliteSum = buildEliteSummary(scopePositions);
                        const catData = extractEliteByCategory(scopePositions);
                        const degData = extractEliteByDegree(scopePositions);
                        const trackData = extractEliteByTrack(scopePositions);
                        const famData = extractEliteByFamily(scopePositions);
                        const posGradeData = extractEliteByPositionGrade(scopePositions);
                        const perGradeData = extractEliteByPersonalGrade(scopePositions);
                        const ageData = extractEliteByAge(scopePositions);
                        const serviceData = extractEliteByService(scopePositions);
                        const genderData = extractEliteByGender(scopePositions);

                        if (activeSectionModal === 'elites_families') {
                          subViews = [
                            {
                              id: 'elite_family',
                              label: 'خانواده شغلی نخبگان',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس خانواده شغلی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب خانواده‌های شغلی',
                              insightLabel: 'سمت‌های کلیدی و سطوح سرپرستی نخبگان',
                              insightValue: `${toPersianDigits(scopedEliteSum.keyOrSupervisoryCount)} نفر`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: famData.total,
                              items: famData.items,
                              companySeries: buildCompSeries(extractEliteByFamily)
                            },
                            {
                              id: 'elite_degree_fam',
                              label: 'مقطع تحصیلی نخبگان',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس مقطع تحصیلی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                              insightLabel: 'دارندگان مدرک دکتری و ارشد',
                              insightValue: `${toPersianDigits(scopedEliteSum.doctorateCount)} دکتری · ${toPersianDigits(scopedEliteSum.mastersCount)} ارشد`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: degData.total,
                              items: degData.items,
                              companySeries: buildCompSeries(extractEliteByDegree)
                            }
                          ];
                        } else if (activeSectionModal === 'elites_grades') {
                          accentColor = 'indigo';
                          subViews = [
                            {
                              id: 'elite_position_grade',
                              label: 'توزیع پایه سمت نخبگان',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس پایه سمت سازمانی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب پایه‌های سازمانی',
                              insightLabel: 'تطابق کامل پایه شخصی و سمت',
                              insightValue: `${toPersianDigits(scopedEliteSum.sameGradeCount)} نفر از ${toPersianDigits(scopedEliteSum.officialPersonalCount)} رسمی`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: posGradeData.total,
                              items: posGradeData.items,
                              companySeries: buildCompSeries(extractEliteByPositionGrade)
                            },
                            {
                              id: 'elite_personal_grade',
                              label: 'توزیع پایه شخصی نخبگان',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس پایه شخصی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب پایه‌های شخصی',
                              insightLabel: 'پایه سمت پایین‌تر از پایه شخصی (Down Grade)',
                              insightValue: `${toPersianDigits(scopedEliteSum.downGradeCount)} نفر`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: perGradeData.total,
                              items: perGradeData.items,
                              companySeries: buildCompSeries(extractEliteByPersonalGrade)
                            }
                          ];
                        } else if (activeSectionModal === 'elites_demographics') {
                          accentColor = 'teal';
                          subViews = [
                            {
                              id: 'elite_age_dist',
                              label: 'توزیع سنی نخبگان',
                              chartTitle: 'نمودار توزیع سنی شاغلین نخبه',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'گروه‌های سنی',
                              insightLabel: 'میانگین سن شاغلین نخبه',
                              insightValue:
                                scopedEliteSum.avgAge !== null
                                  ? `${toPersianDigits(scopedEliteSum.avgAge)} سال`
                                  : MISSING_DATA_LABEL,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: ageData.total,
                              items: ageData.items,
                              companySeries: buildCompSeries(extractEliteByAge)
                            },
                            {
                              id: 'elite_service_dist',
                              label: 'توزیع سابقه خدمت نخبگان',
                              chartTitle: 'نمودار توزیع سابقه خدمت شاغلین نخبه',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'بازه‌های سابقه خدمت',
                              insightLabel: 'میانگین سابقه خدمت نخبگان',
                              insightValue:
                                scopedEliteSum.avgServiceYears !== null
                                  ? `${toPersianDigits(scopedEliteSum.avgServiceYears)} سال`
                                  : MISSING_DATA_LABEL,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: serviceData.total,
                              items: serviceData.items,
                              companySeries: buildCompSeries(extractEliteByService)
                            },
                            {
                              id: 'elite_gender_dist',
                              label: 'توزیع جنسیت نخبگان',
                              chartTitle: 'نمودار توزیع جنسیتی شاغلین نخبه',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترکیب جنسیتی',
                              insightLabel: 'سهم مرد و زن',
                              insightValue: `مرد: ${toPersianDigits(scopedEliteSum.genderStats.malePct)}٪ · زن: ${toPersianDigits(scopedEliteSum.genderStats.femalePct)}٪`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: genderData.total,
                              items: genderData.items,
                              companySeries: buildCompSeries(extractEliteByGender)
                            }
                          ];
                        } else if (activeSectionModal === 'elites_roster') {
                          subViews = [
                            {
                              id: 'elite_category_roster',
                              label: 'گروه و رده نخبگی',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس گروه نخبگی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'گروه‌های سه‌گانه نخبگی',
                              insightLabel: 'در مسیر طرح جانشینی و ارتقاء',
                              insightValue: `${toPersianDigits(scopedEliteSum.successionCount)} نفر`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: catData.total,
                              items: catData.items,
                              companySeries: buildCompSeries(extractEliteByCategory)
                            },
                            {
                              id: 'elite_track_roster',
                              label: 'وضعیت مسیر و نگهداشت',
                              chartTitle: 'نمودار وضعیت مسیر شغلی و نگهداشت شاغلین نخبه',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'مراحل مسیر نخبگان',
                              insightLabel: 'کل شاغلین نخبه',
                              insightValue: `${toPersianDigits(scopedEliteSum.totalElitesScope)} نفر`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: trackData.total,
                              items: trackData.items,
                              companySeries: buildCompSeries(extractEliteByTrack)
                            }
                          ];
                        } else {
                          subViews = [
                            {
                              id: 'elite_category',
                              label: 'گروه و رده نخبگی',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس گروه نخبگی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'گروه‌های سه‌گانه نخبگی',
                              insightLabel: 'سهم تحصیلات تکمیلی (ارشد و دکتری)',
                              insightValue: `${toPersianDigits(scopedEliteSum.postgradPct)}٪ (${toPersianDigits(scopedEliteSum.postgradCount)} نفر)`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: catData.total,
                              items: catData.items,
                              companySeries: buildCompSeries(extractEliteByCategory)
                            },
                            {
                              id: 'elite_degree',
                              label: 'مقطع تحصیلی نخبگان',
                              chartTitle: 'نمودار توزیع شاغلین نخبه بر اساس مقطع تحصیلی',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'ترتیب مقاطع تحصیلی',
                              insightLabel: 'دارندگان مدرک دکتری و ارشد',
                              insightValue: `${toPersianDigits(scopedEliteSum.doctorateCount)} دکتری · ${toPersianDigits(scopedEliteSum.mastersCount)} ارشد`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: degData.total,
                              items: degData.items,
                              companySeries: buildCompSeries(extractEliteByDegree)
                            },
                            {
                              id: 'elite_track',
                              label: 'وضعیت مسیر و نگهداشت',
                              chartTitle: 'نمودار وضعیت مسیر شغلی و نگهداشت شاغلین نخبه',
                              unitLabel: 'نفر',
                              standardOrderLabel: 'مراحل مسیر نخبگان',
                              insightLabel: 'در مسیر طرح جانشینی و ارتقاء',
                              insightValue: `${toPersianDigits(scopedEliteSum.successionCount)} نفر`,
                              emptyMessage: 'در این محدوده شاغل نخبه‌ای ثبت نشده است.',
                              total: trackData.total,
                              items: trackData.items,
                              companySeries: buildCompSeries(extractEliteByTrack)
                            }
                          ];
                        }
                      }

                      if (subViews.length === 0) return null;

                      return (
                        <DomainSCurveChart
                          key={activeSectionModal}
                          scopeTitle={scopeTitle}
                          subViews={subViews}
                          selectedCompanyCode={effectiveSectionCompany || 'ALL'}
                          hasSubsidiaryFilter={Boolean(effectiveSectionCompany && modalSectionManagement !== 'ALL')}
                          isCompanyScoped={isCompanyScoped}
                          hasCustomScopeFilter={activeSectionModal === 'education_matrix' && modalFamilyCode !== 'ALL'}
                          accentColor={accentColor}
                        />
                      );
                    })()}

                    {/* 1. Recruitment Plans breakdown */}
                    {activeSectionModal === 'plans' && (
                      <>
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              جدول تطبیقی شیوه‌های نه‌گانه جذب در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شیوه و برنامه جذب</th>
                                  {companySectionBreakdowns.map(c => (
                                    <th key={c.code} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                                      {c.info.shortName}
                                    </th>
                                  ))}
                                  <th className="py-2.5 px-3 text-center font-bold bg-slate-200/60 whitespace-nowrap">جمع کل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {activeRecruitmentPlans.map((plan, idx) => {
                                  const rowTotal = companySectionBreakdowns.reduce((sum, c) => sum + c.plans[idx].count, 0);
                                  return (
                                    <tr key={plan} className="hover:bg-slate-50">
                                      <td className="py-2 px-3 font-medium text-slate-800 flex items-center gap-2">
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PLAN_COLORS[idx % PLAN_COLORS.length] }} />
                                        <span>{plan}</span>
                                      </td>
                                      {companySectionBreakdowns.map(c => {
                                        const cnt = c.plans[idx].count;
                                        const pct = c.plannedTotal > 0 ? Math.round((cnt / c.plannedTotal) * 100) : 0;
                                        return (
                                          <td key={c.code} className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className={cnt > 0 ? 'font-bold text-slate-900' : 'text-slate-400'}>
                                              {toPersianDigits(cnt)}
                                            </span>
                                            {cnt > 0 && (
                                              <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="py-2 px-3 text-center font-vazir-fd font-bold text-emerald-800 bg-slate-50/70">
                                        {toPersianDigits(rowTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visibleCompanies.map(c => (
                            <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    دارای برنامه جذب مصوب: {toPersianDigits(c.plannedTotal)} از {toPersianDigits(c.total)} سمت
                                  </span>
                                </div>
                                <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                  {c.code === 'HQ' ? 'ستاد' : c.code}
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {[...c.plans].sort((a, b) => b.count - a.count).map(({ plan, count, color }) => {
                                  const pct = c.plannedTotal > 0 ? Math.round((count / c.plannedTotal) * 100) : 0;
                                  return (
                                    <div key={plan} className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-100">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                        <span className="truncate font-medium text-slate-700">{plan}</span>
                                      </div>
                                      <div className="font-vazir-fd font-bold shrink-0">
                                        <span className={count > 0 ? 'text-slate-900' : 'text-slate-400'}>{toPersianDigits(count)}</span>
                                        <span className="text-[10px] text-slate-500 font-medium mr-1">({toPersianDigits(pct)}٪)</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 flex justify-between">
                                <span>بدون برنامه جذب / سایر: <strong className="font-vazir-fd text-slate-700">{toPersianDigits(c.unplannedCount)}</strong></span>
                                <span>جمع کل واحد: <strong className="font-vazir-fd text-slate-900">{toPersianDigits(c.total)}</strong> سمت</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* 2. Education Degrees breakdown */}
                    {activeSectionModal === 'degrees' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => (
                          <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
                            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                <span className="text-[11px] text-slate-500">مجموع: {toPersianDigits(c.total)} سمت سازمانی</span>
                              </div>
                              <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                {c.code === 'HQ' ? 'ستاد' : c.code}
                              </span>
                            </div>

                            <div className="space-y-2">
                              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-purple-600" />
                                <span>تفکیک بر اساس «مقطع تحصیلی مبنا»:</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {c.baseDegrees.map(({ degree, count }) => {
                                  const pct = c.total > 0 ? Math.round((count / c.total) * 100) : 0;
                                  return (
                                    <div key={degree} className="p-2 rounded-xl bg-purple-50/60 border border-purple-100 text-center">
                                      <div className="text-[11px] font-bold text-purple-950">{degree}</div>
                                      <div className="text-base font-bold font-vazir-fd text-purple-800 mt-0.5">
                                        {toPersianDigits(count)}
                                      </div>
                                      <div className="text-[10px] font-vazir-fd text-purple-600">
                                        ({toPersianDigits(pct)}٪)
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-slate-100 space-y-2">
                              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-indigo-600" />
                                <span>تفکیک بر اساس «مقطع تحصیلی جایگزین»:</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {c.altDegreesList.map(({ degree, count }) => {
                                  const pct = c.total > 0 ? Math.round((count / c.total) * 100) : 0;
                                  return (
                                    <div key={degree} className={`p-2 rounded-xl text-center border ${
                                      degree === 'فاقد جایگزین' ? 'bg-slate-50 border-slate-200' : 'bg-indigo-50/70 border-indigo-100'
                                    }`}>
                                      <div className="text-[10px] font-semibold text-slate-700">{degree}</div>
                                      <div className="text-sm font-bold font-vazir-fd text-indigo-800 mt-0.5">
                                        {toPersianDigits(count)}
                                      </div>
                                      <div className="text-[10px] font-vazir-fd text-slate-500">
                                        ({toPersianDigits(pct)}٪)
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 3. Work Conditions breakdown */}
                    {activeSectionModal === 'work_conditions' && (
                      <>
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              مقایسه شرایط کاری در سطح چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شرکت اصلی / ستاد</th>
                                  <th className="py-2.5 px-3 text-center font-bold">کل سمت‌ها</th>
                                  <th className="py-2.5 px-3 text-center font-bold text-blue-800">فقط اقماری</th>
                                  <th className="py-2.5 px-3 text-center font-bold text-amber-800">فقط نوبتکار</th>
                                  <th className="py-2.5 px-3 text-center font-bold text-indigo-800">اقماری و نوبتکار</th>
                                  <th className="py-2.5 px-3 text-center font-bold text-emerald-800">ساکن</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-vazir-fd">
                                {companySectionBreakdowns.map(c => (
                                  <tr key={c.code} className="hover:bg-slate-50">
                                    <td className="py-2.5 px-3 font-bold text-slate-900 font-sans">{c.info.name}</td>
                                    <td className="py-2.5 px-3 text-center font-bold text-slate-900">{toPersianDigits(c.total)}</td>
                                    <td className="py-2.5 px-3 text-center font-semibold text-blue-800">
                                      {toPersianDigits(c.rotationalOnly)} ({toPersianDigits(c.total > 0 ? Math.round((c.rotationalOnly / c.total) * 100) : 0)}٪)
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-semibold text-amber-700">
                                      {toPersianDigits(c.shiftWorkOnly)} ({toPersianDigits(c.total > 0 ? Math.round((c.shiftWorkOnly / c.total) * 100) : 0)}٪)
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-semibold text-indigo-700">
                                      {toPersianDigits(c.bothRotShift)} ({toPersianDigits(c.total > 0 ? Math.round((c.bothRotShift / c.total) * 100) : 0)}٪)
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-semibold text-emerald-700">
                                      {toPersianDigits(c.resident)} ({toPersianDigits(c.total > 0 ? Math.round((c.resident / c.total) * 100) : 0)}٪)
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {visibleCompanies.map(c => (
                            <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.shortName}</h4>
                                  <span className="text-[11px] text-slate-500">مجموع: {toPersianDigits(c.total)} سمت</span>
                                </div>
                                <span className={`text-xs px-2 py-0.5 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                  {c.code === 'HQ' ? 'ستاد' : c.code}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2.5 text-center">
                                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                                  <div className="text-[11px] font-semibold text-blue-900">فقط اقماری</div>
                                  <div className="text-lg font-bold font-vazir-fd text-blue-800 mt-0.5">{toPersianDigits(c.rotationalOnly)}</div>
                                  <div className="text-[10px] font-vazir-fd text-blue-600">{toPersianDigits(c.total > 0 ? Math.round((c.rotationalOnly / c.total) * 100) : 0)}٪</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                                  <div className="text-[11px] font-semibold text-amber-900">فقط نوبتکار</div>
                                  <div className="text-lg font-bold font-vazir-fd text-amber-800 mt-0.5">{toPersianDigits(c.shiftWorkOnly)}</div>
                                  <div className="text-[10px] font-vazir-fd text-amber-700">{toPersianDigits(c.total > 0 ? Math.round((c.shiftWorkOnly / c.total) * 100) : 0)}٪</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                                  <div className="text-[11px] font-semibold text-indigo-900">اقماری و نوبتکار</div>
                                  <div className="text-lg font-bold font-vazir-fd text-indigo-800 mt-0.5">{toPersianDigits(c.bothRotShift)}</div>
                                  <div className="text-[10px] font-vazir-fd text-indigo-700">{toPersianDigits(c.total > 0 ? Math.round((c.bothRotShift / c.total) * 100) : 0)}٪</div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                                  <div className="text-[11px] font-semibold text-emerald-900">ساکن</div>
                                  <div className="text-lg font-bold font-vazir-fd text-emerald-800 mt-0.5">{toPersianDigits(c.resident)}</div>
                                  <div className="text-[10px] font-vazir-fd text-emerald-700">{toPersianDigits(c.total > 0 ? Math.round((c.resident / c.total) * 100) : 0)}٪</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* 4. Gender breakdown */}
                    {activeSectionModal === 'gender' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => (
                          <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
                            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                <span className="text-[11px] text-slate-500">
                                  کل سمت‌ها: {toPersianDigits(c.total)} | شاغلین: {toPersianDigits(c.occupied)}
                                </span>
                              </div>
                              <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                {c.code === 'HQ' ? 'ستاد' : c.code}
                              </span>
                            </div>

                            <div className="space-y-2">
                              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-purple-600" />
                                <span>کلیه سمت‌های سازمان ({toPersianDigits(c.total)} سمت):</span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 text-center">
                                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                                  <div className="text-[11px] font-semibold text-blue-900">مرد</div>
                                  <div className="text-lg font-bold font-vazir-fd text-blue-800">{toPersianDigits(c.posMale)}</div>
                                  <div className="text-[10px] font-vazir-fd text-blue-600">
                                    {toPersianDigits(c.total > 0 ? Math.round((c.posMale / c.total) * 100) : 0)}٪
                                  </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                                  <div className="text-[11px] font-semibold text-rose-900">زن</div>
                                  <div className="text-lg font-bold font-vazir-fd text-rose-800">{toPersianDigits(c.posFemale)}</div>
                                  <div className="text-[10px] font-vazir-fd text-rose-600">
                                    {toPersianDigits(c.total > 0 ? Math.round((c.posFemale / c.total) * 100) : 0)}٪
                                  </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                                  <div className="text-[11px] font-semibold text-emerald-900">زن یا مرد</div>
                                  <div className="text-lg font-bold font-vazir-fd text-emerald-800">{toPersianDigits(c.posAny)}</div>
                                  <div className="text-[10px] font-vazir-fd text-emerald-600">
                                    {toPersianDigits(c.total > 0 ? Math.round((c.posAny / c.total) * 100) : 0)}٪
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-slate-100 space-y-2">
                              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-indigo-600" />
                                <span>کلیه شاغلین سمت‌های سازمانی ({toPersianDigits(c.occupied)} شاغل):</span>
                              </div>
                              <div className={`grid gap-2 text-center ${c.occUnspecified > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                                  <div className="text-[11px] font-semibold text-sky-900">شاغلین مرد</div>
                                  <div className="text-lg font-bold font-vazir-fd text-sky-800">{toPersianDigits(c.occMale)}</div>
                                  <div className="text-[10px] font-vazir-fd text-sky-700">
                                    {toPersianDigits(c.occupied > 0 ? Math.round((c.occMale / c.occupied) * 100) : 0)}٪
                                  </div>
                                </div>
                                <div className="p-2.5 rounded-xl bg-pink-50 border border-pink-200">
                                  <div className="text-[11px] font-semibold text-pink-900">شاغلین زن</div>
                                  <div className="text-lg font-bold font-vazir-fd text-pink-800">{toPersianDigits(c.occFemale)}</div>
                                  <div className="text-[10px] font-vazir-fd text-pink-700">
                                    {toPersianDigits(c.occupied > 0 ? Math.round((c.occFemale / c.occupied) * 100) : 0)}٪
                                  </div>
                                </div>
                                {c.occUnspecified > 0 && (
                                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                                    <div className="text-[11px] font-semibold text-slate-700">{MISSING_DATA_LABEL}</div>
                                    <div className="text-lg font-bold font-vazir-fd text-slate-800">{toPersianDigits(c.occUnspecified)}</div>
                                    <div className="text-[10px] font-vazir-fd text-slate-500">
                                      {toPersianDigits(c.occupied > 0 ? Math.round((c.occUnspecified / c.occupied) * 100) : 0)}٪
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 5. Provinces breakdown */}
                    {activeSectionModal === 'provinces' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => (
                          <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                <span className="text-[11px] text-slate-500">
                                  {toPersianDigits(c.provinces.length)} استان فعال | مجموع: {toPersianDigits(c.total)} سمت (شاغل: {toPersianDigits(c.occupied)} | بلاتصدی: {toPersianDigits(c.vacant)})
                                </span>
                              </div>
                              <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                {c.code === 'HQ' ? 'ستاد' : c.code}
                              </span>
                            </div>

                            {c.provinces.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                                هیچ استان دارای سمت فعالی برای این واحد ثبت نشده است.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-slate-200 overflow-hidden max-h-80 overflow-y-auto">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                    <tr>
                                      <th className="py-2 px-3 font-bold">استان</th>
                                      <th className="py-2 px-2 text-center font-bold">کل سمت‌ها</th>
                                      <th className="py-2 px-2 text-center font-bold text-emerald-800">شاغلین</th>
                                      <th className="py-2 px-2 text-center font-bold text-rose-800">بلاتصدی</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {c.provinces.map((prov, idx) => (
                                      <tr key={prov.province} className="hover:bg-slate-50">
                                        <td className="py-2 px-3 font-semibold text-slate-800">
                                          <span className="text-[10px] font-vazir-fd text-slate-400 ml-1.5">
                                            {toPersianDigits(idx + 1)}.
                                          </span>
                                          {prov.province}
                                        </td>
                                        <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-900">
                                          {toPersianDigits(prov.total)}
                                        </td>
                                        <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${prov.occupied > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                          {toPersianDigits(prov.occupied)}
                                        </td>
                                        <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${prov.vacant > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                                          {toPersianDigits(prov.vacant)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 6. Employment Type breakdown */}
                    {activeSectionModal === 'employment_type' && (
                      <>
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              جدول تطبیقی توزیع شاغلین به تفکیک رابطه استخدامی در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">رابطه استخدامی</th>
                                  {companySectionBreakdowns.map(c => (
                                    <th key={c.code} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                                      {c.info.shortName}
                                    </th>
                                  ))}
                                  <th className="py-2.5 px-3 text-center font-bold bg-slate-200/60 whitespace-nowrap">جمع کل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {allEmploymentTypeCategories.map((type, idx) => {
                                  const rowTotal = companySectionBreakdowns.reduce((sum, c) => sum + (c.employmentTypes[idx]?.count || 0), 0);
                                  return (
                                    <tr key={type} className="hover:bg-slate-50">
                                      <td className="py-2.5 px-3 font-bold text-slate-800">{type}</td>
                                      {companySectionBreakdowns.map(c => {
                                        const cnt = c.employmentTypes[idx]?.count || 0;
                                        const pct = c.occupied > 0 ? Math.round((cnt / c.occupied) * 100) : 0;
                                        return (
                                          <td key={c.code} className="py-2.5 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className={cnt > 0 ? 'font-bold text-teal-700' : 'text-slate-400'}>
                                              {toPersianDigits(cnt)}
                                            </span>
                                            {cnt > 0 && (
                                              <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="py-2.5 px-3 text-center font-vazir-fd font-bold text-slate-900 bg-slate-50/70">
                                        {toPersianDigits(rowTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {visibleCompanies.map(c => (
                            <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    تعداد کل شاغلین: {toPersianDigits(c.occupied)} نفر
                                  </span>
                                </div>
                                <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                  {c.code === 'HQ' ? 'ستاد' : c.code}
                                </span>
                              </div>
                              <div className="rounded-xl border border-slate-200 overflow-hidden">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <th className="py-2 px-3 font-bold">رابطه استخدامی</th>
                                      <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                      <th className="py-2 px-2 text-center font-bold">درصد</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {c.employmentTypes.map(({ type, count }) => {
                                      const pct = c.occupied > 0 ? Math.round((count / c.occupied) * 100) : 0;
                                      return (
                                        <tr key={type} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-medium text-slate-800">{type}</td>
                                          <td className={`py-2 px-2 text-center font-vazir-fd font-bold ${count > 0 ? 'text-teal-700' : 'text-slate-400'}`}>
                                            {toPersianDigits(count)}
                                          </td>
                                          <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                            {toPersianDigits(pct)}٪
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* 6B. Hiring Type breakdown (نوع استخدام) */}
                    {activeSectionModal === 'hiring_type' && (
                      <>
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              جدول تطبیقی توزیع شاغلین به تفکیک نوع استخدام در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">نوع استخدام</th>
                                  {companySectionBreakdowns.map(c => (
                                    <th key={c.code} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                                      {c.info.shortName}
                                    </th>
                                  ))}
                                  <th className="py-2.5 px-3 text-center font-bold bg-slate-200/60 whitespace-nowrap">جمع کل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {allHiringTypeCategories.map((type, idx) => {
                                  const rowTotal = companySectionBreakdowns.reduce((sum, c) => sum + (c.hiringTypes[idx]?.count || 0), 0);
                                  return (
                                    <tr key={type} className="hover:bg-slate-50">
                                      <td className="py-2.5 px-3 font-bold text-slate-800">{type}</td>
                                      {companySectionBreakdowns.map(c => {
                                        const cnt = c.hiringTypes[idx]?.count || 0;
                                        const pct = c.occupied > 0 ? Math.round((cnt / c.occupied) * 100) : 0;
                                        return (
                                          <td key={c.code} className="py-2.5 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className={cnt > 0 ? 'font-bold text-sky-700' : 'text-slate-400'}>
                                              {toPersianDigits(cnt)}
                                            </span>
                                            {cnt > 0 && (
                                              <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="py-2.5 px-3 text-center font-vazir-fd font-bold text-slate-900 bg-slate-50/70">
                                        {toPersianDigits(rowTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                                {missingHiringTypeCount > 0 && (
                                  <tr className="bg-slate-50/70 hover:bg-slate-100/70">
                                    <td className="py-2.5 px-3 font-semibold text-slate-500">{MISSING_DATA_LABEL}</td>
                                    {companySectionBreakdowns.map(c => {
                                      const cnt = c.missingHiringTypeCount;
                                      const pct = c.occupied > 0 ? Math.round((cnt / c.occupied) * 100) : 0;
                                      return (
                                        <td key={c.code} className="py-2.5 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                          <span className={cnt > 0 ? 'font-bold text-slate-600' : 'text-slate-400'}>
                                            {toPersianDigits(cnt)}
                                          </span>
                                          {cnt > 0 && (
                                            <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                          )}
                                        </td>
                                      );
                                    })}
                                    <td className="py-2.5 px-3 text-center font-vazir-fd font-bold text-slate-700 bg-slate-100/70">
                                      {toPersianDigits(missingHiringTypeCount)}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {visibleCompanies.map(c => (
                            <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    تعداد کل شاغلین: {toPersianDigits(c.occupied)} نفر
                                  </span>
                                </div>
                                <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                  {c.code === 'HQ' ? 'ستاد' : c.code}
                                </span>
                              </div>
                              <div className="rounded-xl border border-slate-200 overflow-hidden">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <th className="py-2 px-3 font-bold">نوع استخدام</th>
                                      <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                      <th className="py-2 px-2 text-center font-bold">درصد</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {c.hiringTypes.map(({ type, count }) => {
                                      const pct = c.occupied > 0 ? Math.round((count / c.occupied) * 100) : 0;
                                      return (
                                        <tr key={type} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-medium text-slate-800">{type}</td>
                                          <td className={`py-2 px-2 text-center font-vazir-fd font-bold ${count > 0 ? 'text-sky-700' : 'text-slate-400'}`}>
                                            {toPersianDigits(count)}
                                          </td>
                                          <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                            {toPersianDigits(pct)}٪
                                          </td>
                                        </tr>
                                      );
                                    })}
                                    {c.missingHiringTypeCount > 0 && (
                                      <tr className="bg-slate-50/70">
                                        <td className="py-2 px-3 font-medium text-slate-500">{MISSING_DATA_LABEL}</td>
                                        <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-600">
                                          {toPersianDigits(c.missingHiringTypeCount)}
                                        </td>
                                        <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-500">
                                          {toPersianDigits(c.occupied > 0 ? Math.round((c.missingHiringTypeCount / c.occupied) * 100) : 0)}٪
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* 7. Grades breakdown */}
                    {activeSectionModal === 'grades' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => (
                          <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                <span className="text-[11px] text-slate-500">
                                  کل سمت‌ها: {toPersianDigits(c.total)} | شاغل: {toPersianDigits(c.occupied)} | بلاتصدی: {toPersianDigits(c.vacant)}
                                </span>
                              </div>
                              <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                {c.code === 'HQ' ? 'ستاد' : c.code}
                              </span>
                            </div>

                            {c.grades.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                                هیچ سمتی برای این واحد ثبت نشده است.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-slate-200 overflow-hidden">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <th className="py-2 px-3 font-bold">پایه سمت</th>
                                      <th className="py-2 px-2 text-center font-bold">تعداد کل سمت‌ها</th>
                                      <th className="py-2 px-2 text-center font-bold text-emerald-800">سمت‌های دارای شاغل</th>
                                      <th className="py-2 px-2 text-center font-bold text-indigo-800">پایه شخصی شاغل</th>
                                      <th className="py-2 px-2 text-center font-bold text-rose-800">سمت‌های بلاتصدی</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {c.grades.map(g => {
                                      const isNoPersonalRow = g.gradeEn === 'بدون پایه شخصی';
                                      return (
                                        <tr key={g.gradeEn} className={`hover:bg-slate-50 ${isNoPersonalRow ? 'bg-amber-50/45 border-t border-amber-200/80' : ''}`}>
                                          <td className="py-1.5 px-3 font-bold text-slate-800 font-vazir-fd">
                                            {isNoPersonalRow ? (
                                              <span className="text-amber-900">بدون پایه شخصی</span>
                                            ) : g.gradeEn === NO_POSITION_GRADE_LABEL ? (
                                              <span className="text-slate-600">{NO_POSITION_GRADE_LABEL}</span>
                                            ) : g.gradeEn === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g.gradeEn)}`}
                                          </td>
                                          <td className={`py-1.5 px-2 text-center font-vazir-fd font-bold ${!isNoPersonalRow && g.total > 0 ? 'text-slate-900' : 'text-slate-400 font-normal'}`}>
                                            {isNoPersonalRow && g.total === 0 ? '—' : toPersianDigits(g.total)}
                                          </td>
                                          <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${!isNoPersonalRow && g.occupied > 0 ? 'text-emerald-700' : 'text-slate-400 font-normal'}`}>
                                            {isNoPersonalRow && g.occupied === 0 ? '—' : toPersianDigits(g.occupied)}
                                          </td>
                                          <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${g.personalOccupied > 0 ? (isNoPersonalRow ? 'text-amber-700 font-bold' : 'text-indigo-700') : 'text-slate-400 font-normal'}`}>
                                            {toPersianDigits(g.personalOccupied)}
                                          </td>
                                          <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${!isNoPersonalRow && g.vacant > 0 ? 'text-rose-600' : 'text-slate-400 font-normal'}`}>
                                            {isNoPersonalRow && g.vacant === 0 ? '—' : toPersianDigits(g.vacant)}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            <div
                              role="alert"
                              className="rounded-xl border border-amber-300/90 bg-amber-50/85 p-3 text-right space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-amber-900 font-bold text-[11px]">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>هشدار وضعیت تطابق پایه شخصی شاغلین با پایه سمت</span>
                                </div>
                                <span className="text-[10px] font-vazir-fd text-amber-800 bg-amber-100/90 border border-amber-200 px-2 py-0.5 rounded-md font-semibold shrink-0">
                                  از مجموع {toPersianDigits(c.occupied)} شاغل
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-amber-200/80 px-2.5 py-1.5">
                                  <div className="flex flex-col">
                                    <span className="text-[11px] font-bold text-slate-800">
                                      تعداد افراد <span dir="ltr" className="font-sans text-emerald-700">Same Grade</span>
                                    </span>
                                    <span className="text-[10px] text-slate-500">پایه شخصی برابر با پایه سمت</span>
                                  </div>
                                  <div className="text-left shrink-0">
                                    <span className="font-vazir-fd text-sm font-extrabold text-emerald-700">
                                      {toPersianDigits(c.gradeAlignment.sameGradeCount)}
                                    </span>
                                    <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-rose-200/90 px-2.5 py-1.5">
                                  <div className="flex flex-col">
                                    <span className="text-[11px] font-bold text-slate-800">
                                      تعداد افراد <span dir="ltr" className="font-sans text-rose-700">Down Grade</span>
                                    </span>
                                    <span className="text-[10px] text-slate-500">پایه سمت پایین‌تر از پایه شخصی</span>
                                  </div>
                                  <div className="text-left shrink-0">
                                    <span className="font-vazir-fd text-sm font-extrabold text-rose-700">
                                      {toPersianDigits(c.gradeAlignment.downGradeCount)}
                                    </span>
                                    <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-slate-200 px-2.5 py-1.5">
                                  <div className="flex flex-col">
                                    <span className="text-[11px] font-bold text-amber-900">
                                      بدون پایه شخصی
                                    </span>
                                    <span className="text-[10px] text-slate-500">پیمانی / مدت معین و ...</span>
                                  </div>
                                  <div className="text-left shrink-0">
                                    <span className="font-vazir-fd text-sm font-extrabold text-amber-700">
                                      {toPersianDigits(c.gradeAlignment.noPersonalGradeCount)}
                                    </span>
                                    <span className="text-[10px] text-slate-500 mr-1">نفر</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 8. Post Types breakdown */}
                    {activeSectionModal === 'post_types' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => (
                          <div key={c.code} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                              <div>
                                <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                <span className="text-[11px] text-slate-500">
                                  {toPersianDigits(c.postTypes.length)} گروه کد دارای سمت | مجموع: {toPersianDigits(c.total)} سمت
                                </span>
                              </div>
                              <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                {c.code === 'HQ' ? 'ستاد' : c.code}
                              </span>
                            </div>

                            {c.postTypes.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                                هیچ سمتی برای این واحد ثبت نشده است.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-slate-200 overflow-hidden max-h-80 overflow-y-auto">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                    <tr>
                                      <th className="py-2 px-3 font-bold">کد / عنوان نوع سمت</th>
                                      <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                      <th className="py-2 px-2 text-center font-bold">درصد</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {c.postTypes.map(pt => (
                                        <tr key={pt.code} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-medium text-slate-800 flex items-center gap-2">
                                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pt.color }} />
                                            <span>{pt.label}</span>
                                          </td>
                                          <td className="py-2 px-2 text-center font-vazir-fd font-bold text-purple-800">
                                            {toPersianDigits(pt.count)}
                                          </td>
                                          <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                            {formatPostTypePercentText(pt.count, c.total)}
                                          </td>
                                        </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 9. Retirement (Past 10 Years 1394-1404 & Future 10 Years) by Job Family and Retirement Year across Main Companies */}
                    {(activeSectionModal === 'retirement_past_10_years' ||
                      activeSectionModal === 'retirement_10_years') && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => {
                          const isSelectedCompany = modalCompanyCode === c.code;
                          const companyMatrix =
                            activeSectionModal === 'retirement_past_10_years'
                              ? c.past10YearsRetirementMatrix
                              : c.retirement10YearsMatrix;
                          const matrixAccent: 'indigo' | 'blue' =
                            activeSectionModal === 'retirement_past_10_years'
                              ? 'indigo'
                              : 'blue';
                          const horizonDesc =
                            activeSectionModal === 'retirement_past_10_years'
                              ? 'بازنشستگان ۱۰ سال گذشته (۱۳۹۴ تا ۱۴۰۴)'
                              : 'بازنشستگان ۱۰ سال آینده';
                          return (
                            <div
                              key={c.code}
                              role={!isCompanyScoped ? 'button' : undefined}
                              tabIndex={!isCompanyScoped ? 0 : undefined}
                              onClick={() => {
                                if (!isCompanyScoped) {
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              onKeyDown={(e) => {
                                if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              className={`lg:col-span-2 bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-indigo-400' : ''
                              } ${isSelectedCompany ? 'border-indigo-500 ring-2 ring-indigo-400/25' : 'border-slate-200'}`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    {horizonDesc}: {toPersianDigits(companyMatrix.grandTotal)} نفر
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isCompanyScoped && (
                                    <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                                      {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                    </span>
                                  )}
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {c.code === 'HQ' ? 'ستاد' : c.code}
                                  </span>
                                </div>
                              </div>

                              {renderRetirementYearMatrix(
                                companyMatrix,
                                matrixAccent,
                                'جمع کل',
                                `موردی برای ${horizonDesc} در این شرکت ثبت نشده است.`,
                                'max-h-72'
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 10. Retirement Deferrals across Main Companies */}
                    {activeSectionModal === 'retirement_deferrals' && (
                      useImportedDeferrals && !importedDeferralsHaveCompany ? (
                        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs space-y-3 text-right">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <div>
                              <h4 className="text-sm font-bold text-slate-900">
                                فهرست کامل فایل تعویق بازنشستگی ({importedDeferralsFileName || 'فایل بارگذاری‌شده'})
                              </h4>
                              <span className="text-[11px] text-slate-500">
                                {importedDeferralsSheetName ? `کاربرگ: ${importedDeferralsSheetName} — ` : ''}
                                فاقد ستون تفکیک شرکت اصلی؛ نمایش کل {toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد
                                {retirementDeferralSummary.hasPersonnelCodes
                                  ? ` (${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر یکتا بدون تکرار شماره کارمندی)`
                                  : ''}
                              </span>
                            </div>
                            <span className="text-xs px-2.5 py-1 rounded-lg border font-bold bg-amber-50 text-amber-900 border-amber-200 font-vazir-fd">
                              {retirementDeferralSummary.hasPersonnelCodes
                                ? `${toPersianDigits(retirementDeferralSummary.uniquePeopleCount)} نفر یکتا / ${toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد`
                                : `${toPersianDigits(retirementDeferralSummary.totalRecords)} رکورد`}
                            </span>
                          </div>
                          <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white max-h-[28rem] overflow-y-auto">
                            <table className="w-full text-right border-collapse text-xs">
                              <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                <tr>
                                  <th className="py-2 px-2.5 text-center font-bold whitespace-nowrap">شماره کارمندی</th>
                                  <th className="py-2 px-3 font-bold">خانواده شغلی</th>
                                  <th className="py-2 px-2.5 text-center font-bold">پایه سمت</th>
                                  <th className="py-2 px-2.5 text-center font-bold">پایه شخصی</th>
                                  <th className="py-2 px-2.5 text-center font-bold">وضعیت شاغل</th>
                                  <th className="py-2 px-2.5 text-center font-bold">سطح تحصیلی شاغل</th>
                                  <th className="py-2 px-2.5 text-center font-bold">مدت زمان تعویق بازنشستگی</th>
                                  <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی عادی شاغل</th>
                                  <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی</th>
                                  <th className="py-2 px-2.5 text-center font-bold">دفعات تعویق (در فایل)</th>
                                  <th className="py-2 px-2.5 text-center font-bold">دفعات استفاده این نفر</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {retirementDeferralRows.map(row => (
                                  <tr key={row.id} className={`transition-colors ${row.personRecordCount > 1 ? 'bg-amber-50/25 hover:bg-amber-50/60' : 'hover:bg-amber-50/40'}`}>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${row.personnelCodeKey ? 'bg-slate-50 text-slate-800 border-slate-200' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>
                                        {row.personnelCode}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 font-semibold text-slate-800">{row.familyName}</td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd font-bold text-slate-800 whitespace-nowrap">
                                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px]">
                                        {row.gradeLabel}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                          row.hasValidPersonalGrade
                                            ? 'bg-sky-50 text-sky-900 border-sky-200/80'
                                            : 'bg-slate-50 text-slate-500 border-slate-200'
                                        }`}
                                      >
                                        {row.personalGradeLabel}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                          row.serviceStatus === 'شاغل'
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                            : row.serviceStatus === 'خاتمه خدمت'
                                              ? 'bg-rose-50 text-rose-800 border-rose-200/80'
                                              : 'bg-slate-50 text-slate-500 border-slate-200'
                                        }`}
                                      >
                                        {row.serviceStatus}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                          row.occupantDegree !== MISSING_DATA_LABEL
                                            ? 'bg-violet-50 text-violet-900 border-violet-200/80'
                                            : 'bg-slate-50 text-slate-500 border-slate-200'
                                        }`}
                                      >
                                        {row.occupantDegree}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/80 font-bold text-[11px]">
                                        {row.deferralDuration}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd text-slate-600 font-medium whitespace-nowrap">
                                      {row.normalRetirementDate}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-bold text-[11px]">
                                        {row.deferredRetirementDate}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-bold text-[11px]">
                                        {row.deferralCountText}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                      <span
                                        className={`inline-block px-2.5 py-0.5 rounded-md border font-bold text-[11px] ${
                                          row.personRecordCount > 1
                                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                                            : row.personRecordCount === 1
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                              : 'bg-slate-50 text-slate-400 border-slate-200'
                                        }`}
                                      >
                                        {row.personRecordCountText}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : (
                      <div className="grid grid-cols-1 gap-4">
                        {visibleCompanies.map(c => {
                          const isSelectedCompany = modalCompanyCode === c.code;
                          return (
                            <div
                              key={c.code}
                              role={!isCompanyScoped ? 'button' : undefined}
                              tabIndex={!isCompanyScoped ? 0 : undefined}
                              onClick={() => {
                                if (!isCompanyScoped) {
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              onKeyDown={(e) => {
                                if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-amber-400' : ''
                              } ${isSelectedCompany ? 'border-amber-500 ring-2 ring-amber-400/25' : 'border-slate-200'}`}
                            >
                              {(() => {
                                const cSum = summarizeDeferralRows(c.retirementDeferralRows);
                                return (
                              <>
                              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    {cSum.hasPersonnelCodes
                                      ? `افراد یکتا (بدون تکرار شماره کارمندی): ${toPersianDigits(cSum.uniquePeopleCount)} نفر | کل رکوردها: ${toPersianDigits(cSum.totalRecords)} رکورد`
                                      : `رکوردهای دارای مجوز تعویق بازنشستگی: ${toPersianDigits(cSum.totalRecords)} رکورد`}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isCompanyScoped && (
                                    <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                      {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                    </span>
                                  )}
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {c.code === 'HQ' ? 'ستاد' : c.code}
                                  </span>
                                </div>
                              </div>

                              {c.retirementDeferralRows.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                                  شاغلی با مجوز تعویق بازنشستگی برای این شرکت ثبت نشده است.
                                </div>
                              ) : (
                                <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white max-h-72 overflow-y-auto flex-1">
                                  <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <tr>
                                        <th className="py-2 px-2.5 text-center font-bold whitespace-nowrap">شماره کارمندی</th>
                                        <th className="py-2 px-3 font-bold">خانواده شغلی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">پایه سمت</th>
                                        <th className="py-2 px-2.5 text-center font-bold">پایه شخصی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">وضعیت شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">سطح تحصیلی شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">مدت زمان تعویق بازنشستگی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی عادی شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">دفعات تعویق (در فایل)</th>
                                        <th className="py-2 px-2.5 text-center font-bold">دفعات استفاده این نفر</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {c.retirementDeferralRows.map(row => (
                                        <tr key={row.id} className={`transition-colors ${row.personRecordCount > 1 ? 'bg-amber-50/25 hover:bg-amber-50/60' : 'hover:bg-amber-50/40'}`}>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${row.personnelCodeKey ? 'bg-slate-50 text-slate-800 border-slate-200' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>
                                              {row.personnelCode}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 font-semibold text-slate-800">{row.familyName}</td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd font-bold text-slate-800 whitespace-nowrap">
                                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px]">
                                              {row.gradeLabel}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.hasValidPersonalGrade
                                                  ? 'bg-sky-50 text-sky-900 border-sky-200/80'
                                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.personalGradeLabel}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.serviceStatus === 'شاغل'
                                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                                  : row.serviceStatus === 'خاتمه خدمت'
                                                    ? 'bg-rose-50 text-rose-800 border-rose-200/80'
                                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.serviceStatus}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.occupantDegree !== MISSING_DATA_LABEL
                                                  ? 'bg-violet-50 text-violet-900 border-violet-200/80'
                                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.occupantDegree}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/80 font-bold text-[11px]">
                                              {row.deferralDuration}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd text-slate-600 font-medium whitespace-nowrap">
                                            {row.normalRetirementDate}
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-bold text-[11px]">
                                              {row.deferredRetirementDate}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-bold text-[11px]">
                                              {row.deferralCountText}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2.5 py-0.5 rounded-md border font-bold text-[11px] ${
                                                row.personRecordCount > 1
                                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                  : row.personRecordCount === 1
                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                                    : 'bg-slate-50 text-slate-400 border-slate-200'
                                              }`}
                                            >
                                              {row.personRecordCountText}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                              </>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                      )
                    )}

                    {/* 11. Education Matrix across Companies and Job Families */}
                    {activeSectionModal === 'education_matrix' && (
                      <div className="space-y-5">
                        {/* View Mode + Job Family Filter Bar */}
                        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                              <Layers className="w-4 h-4 text-indigo-600" />
                              <span>نحوه نمایش گزارش ماتریس سطح تحصیلات:</span>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEduMatrixViewMode('BOTH')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                  eduMatrixViewMode === 'BOTH'
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                هر دو (شرکت‌ها و خانواده‌های شغلی)
                              </button>
                              <button
                                type="button"
                                onClick={() => setEduMatrixViewMode('COMPANIES')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                  eduMatrixViewMode === 'COMPANIES'
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                تفکیک بر اساس شرکت‌ها
                              </button>
                              <button
                                type="button"
                                onClick={() => setEduMatrixViewMode('FAMILIES')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                  eduMatrixViewMode === 'FAMILIES'
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                تفکیک بر اساس خانواده‌های شغلی
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-600 ml-1 flex items-center gap-1.5">
                              <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                              <span>فیلتر خانواده شغلی:</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setModalFamilyCode('ALL')}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                modalFamilyCode === 'ALL'
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              همه خانواده‌های شغلی ({toPersianDigits(jobFamilyEducationMatrices.length)})
                            </button>
                            {jobFamilyEducationMatrices.map(({ fam, total }) => (
                              <button
                                key={fam.familyCode}
                                type="button"
                                onClick={() => setModalFamilyCode(modalFamilyCode === fam.familyCode ? 'ALL' : fam.familyCode)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                  modalFamilyCode === fam.familyCode
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <span>{fam.familyName}</span>
                                <span className={`text-[10px] font-vazir-fd px-1.5 rounded ${
                                  modalFamilyCode === fam.familyCode ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {toPersianDigits(total)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Companies Breakdown */}
                        {(eduMatrixViewMode === 'BOTH' || eduMatrixViewMode === 'COMPANIES') && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                <Building2 className="w-4 h-4 text-emerald-700" />
                                <span>
                                  تفکیک بر اساس شرکت‌ها
                                  {modalFamilyCode !== 'ALL'
                                    ? ` — خانواده شغلی ${OIL_JOB_FAMILIES.find(f => f.familyCode === modalFamilyCode)?.familyName || ''}`
                                    : ''}
                                </span>
                              </h4>
                              <span className="text-[11px] text-slate-500">
                                {!isCompanyScoped && 'برای مشاهده شرکت‌های فرعی و تابعه، روی هر شرکت اصلی کلیک کنید'}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 gap-4">
                              {visibleCompanies.map(c => {
                                const isSelectedCompany = modalCompanyCode === c.code;
                                const companyMatrix = modalFamilyCode === 'ALL'
                                  ? c.educationMatrix
                                  : buildEducationMatrix(
                                      dashboardPositions.filter(
                                        p => p.company === c.code && p.jobFamilyCode === modalFamilyCode
                                      )
                                    );
                                return (
                                  <div
                                    key={c.code}
                                    role={!isCompanyScoped ? 'button' : undefined}
                                    tabIndex={!isCompanyScoped ? 0 : undefined}
                                    onClick={() => {
                                      if (!isCompanyScoped) {
                                        setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                        setModalSectionManagement('ALL');
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                        e.preventDefault();
                                        setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                        setModalSectionManagement('ALL');
                                      }
                                    }}
                                    className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                      !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-indigo-400' : ''
                                    } ${isSelectedCompany ? 'border-indigo-500 ring-2 ring-indigo-400/25' : 'border-slate-200'}`}
                                  >
                                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                      <div>
                                        <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                        <span className="text-[11px] text-slate-500">
                                          کل سمت‌ها: {toPersianDigits(companyMatrix.grandTotal)} | شاغلین: {toPersianDigits(companyMatrix.occupiedGrandTotal)} | بلاتصدی: {toPersianDigits(companyMatrix.vacantGrandTotal)}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {!isCompanyScoped && (
                                          <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                                            {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                          </span>
                                        )}
                                        <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                          {c.code === 'HQ' ? 'ستاد' : c.code}
                                        </span>
                                      </div>
                                    </div>

                                    {companyMatrix.grandTotal === 0 ? (
                                      <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                                        سمتی با فیلتر انتخاب‌شده برای این شرکت ثبت نشده است.
                                      </div>
                                    ) : (
                                      renderEducationMatrixTable(companyMatrix, true)
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Job Families Breakdown */}
                        {(eduMatrixViewMode === 'BOTH' || eduMatrixViewMode === 'FAMILIES') && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                <Briefcase className="w-4 h-4 text-indigo-700" />
                                <span>
                                  تفکیک بر اساس خانواده‌های شغلی
                                  {effectiveSectionCompany
                                    ? ` (${COMPANIES[effectiveSectionCompany].shortName}${modalSectionManagement !== 'ALL' ? ` - ${modalSectionManagement}` : ''})`
                                    : ' (کل صنعت نفت)'}
                                </span>
                              </h4>
                              <span className="text-xs font-vazir-fd px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                                {toPersianDigits(
                                  modalFamilyCode === 'ALL'
                                    ? jobFamilyEducationMatrices.length
                                    : jobFamilyEducationMatrices.filter(item => item.fam.familyCode === modalFamilyCode).length
                                )} خانواده شغلی
                              </span>
                            </div>

                            <div className="grid grid-cols-1 gap-4">
                              {(modalFamilyCode === 'ALL'
                                ? jobFamilyEducationMatrices
                                : jobFamilyEducationMatrices.filter(item => item.fam.familyCode === modalFamilyCode)
                              ).map(({ fam, total, occupied, vacant, matrix }) => (
                                <div key={fam.familyCode} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                    <div>
                                      <h5 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                        <span>{fam.familyName}</span>
                                        <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                          کد {toPersianDigits(fam.familyCode)}
                                        </span>
                                      </h5>
                                      <span className="text-[11px] text-slate-500">
                                        کل سمت‌ها: {toPersianDigits(total)} | دارای شاغل: {toPersianDigits(occupied)} | بلاتصدی: {toPersianDigits(vacant)}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-[11px] font-vazir-fd">
                                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                                        تطابق کامل: {toPersianDigits(matrix.exactMatchCount)}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold">
                                        {toPersianDigits(total)} سمت
                                      </span>
                                    </div>
                                  </div>

                                  {renderEducationMatrixTable(matrix, true)}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 12. Veteran Conversions across Main Companies */}
                    {activeSectionModal === 'veteran_conversions' && (
                      <div className="grid grid-cols-1 gap-4">
                        {visibleCompanies.map(c => {
                          const isSelectedCompany = modalCompanyCode === c.code;
                          return (
                            <div
                              key={c.code}
                              role={!isCompanyScoped ? 'button' : undefined}
                              tabIndex={!isCompanyScoped ? 0 : undefined}
                              onClick={() => {
                                if (!isCompanyScoped) {
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              onKeyDown={(e) => {
                                if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-emerald-400' : ''
                              } ${isSelectedCompany ? 'border-emerald-500 ring-2 ring-emerald-400/25' : 'border-slate-200'}`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500">
                                    شاغلین تبدیل وضعیت یافته با شرایط ایثارگری: {toPersianDigits(c.veteranConversionSummary.totalCount)} نفر (کد ۳۱: {toPersianDigits(c.veteranConversionSummary.totalCode31)} | سایر سمت‌ها: {toPersianDigits(c.veteranConversionSummary.totalOther)})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isCompanyScoped && (
                                    <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                      {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                    </span>
                                  )}
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {c.code === 'HQ' ? 'ستاد' : c.code}
                                  </span>
                                </div>
                              </div>

                              {renderVeteranConversionTable(c.veteranConversionSummary, true)}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 12B. Veteran Conversion Demographics across Main Companies */}
                    {activeSectionModal === 'veteran_demographics' && (
                      <div className="space-y-4">
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              مقایسه شاخص‌های سن، سابقه و جنسیت شاغلین تبدیل وضعیت یافته ایثارگری در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شرکت / واحد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold">جمع کل</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-sky-800">مرد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-rose-800">زن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-indigo-800">میانگین سن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-teal-800">میانگین سابقه</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {companySectionBreakdowns.map(c => (
                                  <tr key={c.code} className="hover:bg-slate-50">
                                    <td className="py-2 px-3 font-bold text-slate-800">{c.info.shortName}</td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-bold text-slate-900">
                                      {toPersianDigits(c.veteranConversionSummary.totalCount)} نفر
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-sky-800 font-semibold">
                                      {toPersianDigits(c.veteranConversionSummary.genderStats.maleCount)} ({toPersianDigits(c.veteranConversionSummary.genderStats.malePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-rose-800 font-semibold">
                                      {toPersianDigits(c.veteranConversionSummary.genderStats.femaleCount)} ({toPersianDigits(c.veteranConversionSummary.genderStats.femalePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-indigo-800 font-semibold">
                                      {c.veteranConversionSummary.avgAge !== null ? `${toPersianDigits(c.veteranConversionSummary.avgAge)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-teal-800 font-semibold">
                                      {c.veteranConversionSummary.avgServiceYears !== null ? `${toPersianDigits(c.veteranConversionSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visibleCompanies.map(c => {
                            const isSelectedCompany = modalCompanyCode === c.code;
                            return (
                              <div
                                key={c.code}
                                role={!isCompanyScoped ? 'button' : undefined}
                                tabIndex={!isCompanyScoped ? 0 : undefined}
                                onClick={() => {
                                  if (!isCompanyScoped) {
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                  !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-teal-400' : ''
                                } ${isSelectedCompany ? 'border-teal-500 ring-2 ring-teal-400/25' : 'border-slate-200'}`}
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {c.veteranConversionSummary.avgAge !== null ? `${toPersianDigits(c.veteranConversionSummary.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سابقه: {c.veteranConversionSummary.avgServiceYears !== null ? `${toPersianDigits(c.veteranConversionSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {toPersianDigits(c.veteranConversionSummary.totalCount)} نفر
                                  </span>
                                </div>
                                {renderVeteranDemographicsBlock(c.veteranConversionSummary, true)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 11B. Overall Occupants Demographics across Main Companies */}
                    {activeSectionModal === 'occupants_demographics' && (
                      <div className="space-y-4">
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              مقایسه شاخص‌های جنسیت، سن و سنوات خدمت شاغلین در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شرکت / واحد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold">جمع شاغلین</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-sky-800">مرد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-rose-800">زن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-indigo-800">میانگین سن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-teal-800">میانگین سنوات خدمت</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {companySectionBreakdowns.map(c => (
                                  <tr key={c.code} className="hover:bg-slate-50">
                                    <td className="py-2 px-3 font-bold text-slate-800">{c.info.shortName}</td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-bold text-slate-900">
                                      {toPersianDigits(c.occupantsDemographics.totalCount)} نفر
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-sky-800 font-semibold">
                                      {toPersianDigits(c.occupantsDemographics.genderStats.maleCount)} ({toPersianDigits(c.occupantsDemographics.genderStats.malePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-rose-800 font-semibold">
                                      {toPersianDigits(c.occupantsDemographics.genderStats.femaleCount)} ({toPersianDigits(c.occupantsDemographics.genderStats.femalePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-indigo-800 font-semibold">
                                      {c.occupantsDemographics.avgAge !== null ? `${toPersianDigits(c.occupantsDemographics.avgAge)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-teal-800 font-semibold">
                                      {c.occupantsDemographics.avgServiceYears !== null ? `${toPersianDigits(c.occupantsDemographics.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visibleCompanies.map(c => {
                            const isSelectedCompany = modalCompanyCode === c.code;
                            return (
                              <div
                                key={c.code}
                                role={!isCompanyScoped ? 'button' : undefined}
                                tabIndex={!isCompanyScoped ? 0 : undefined}
                                onClick={() => {
                                  if (!isCompanyScoped) {
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                  !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-teal-400' : ''
                                } ${isSelectedCompany ? 'border-teal-500 ring-2 ring-teal-400/25' : 'border-slate-200'}`}
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {c.occupantsDemographics.avgAge !== null ? `${toPersianDigits(c.occupantsDemographics.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سنوات: {c.occupantsDemographics.avgServiceYears !== null ? `${toPersianDigits(c.occupantsDemographics.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {toPersianDigits(c.occupantsDemographics.totalCount)} نفر
                                  </span>
                                </div>
                                {renderOccupantsDemographicsBlock(c.occupantsDemographics, true)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 13. Elites Overview across Main Companies */}
                    {activeSectionModal === 'elites_overview' && (
                      <div className="space-y-4">
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              جدول تطبیقی نخبگان و استعدادهای درخشان در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">گروه نخبگی</th>
                                  {companySectionBreakdowns.map(c => (
                                    <th key={c.code} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                                      {c.info.shortName}
                                    </th>
                                  ))}
                                  <th className="py-2.5 px-3 text-center font-bold bg-amber-50/70 whitespace-nowrap">جمع کل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {eliteSummary.categoryRows.map(row => {
                                  const cat = row.category;
                                  const rowTotal = companySectionBreakdowns.reduce(
                                    (sum, c) =>
                                      sum +
                                      (c.eliteSummary.categoryRows.find(r => r.category === cat)?.total || 0),
                                    0
                                  );
                                  return (
                                    <tr key={cat} className="hover:bg-slate-50">
                                      <td className="py-2 px-3 font-semibold text-slate-800">{cat}</td>
                                      {companySectionBreakdowns.map(c => (
                                        <td key={c.code} className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-semibold text-slate-700">
                                          {toPersianDigits(
                                            c.eliteSummary.categoryRows.find(r => r.category === cat)?.total || 0
                                          )}
                                        </td>
                                      ))}
                                      <td className="py-2 px-3 text-center font-vazir-fd tabular-nums font-extrabold text-amber-900 bg-amber-50/40">
                                        {toPersianDigits(rowTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                                <tr className="bg-amber-50/70 font-extrabold text-amber-950">
                                  <td className="py-2 px-3">جمع کل شاغلین نخبه</td>
                                  {companySectionBreakdowns.map(c => (
                                    <td key={c.code} className="py-2 px-2.5 text-center font-vazir-fd tabular-nums">
                                      {toPersianDigits(c.eliteSummary.totalElitesScope)}
                                    </td>
                                  ))}
                                  <td className="py-2 px-3 text-center font-vazir-fd tabular-nums bg-amber-100/70">
                                    {toPersianDigits(eliteSummary.totalElitesScope)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-4">
                          {visibleCompanies.map(c => {
                            const isSelectedCompany = modalCompanyCode === c.code;
                            return (
                              <div
                                key={c.code}
                                role={!isCompanyScoped ? 'button' : undefined}
                                tabIndex={!isCompanyScoped ? 0 : undefined}
                                onClick={() => {
                                  if (!isCompanyScoped) {
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                  !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-amber-400' : ''
                                } ${isSelectedCompany ? 'border-amber-500 ring-2 ring-amber-400/25' : 'border-slate-200'}`}
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      شاغلین نخبه: {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر | ارشد و دکتری: {toPersianDigits(c.eliteSummary.postgradPct)}٪ | مسیر جانشینی: {toPersianDigits(c.eliteSummary.successionCount)} نفر
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {!isCompanyScoped && (
                                      <span className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                        {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                      </span>
                                    )}
                                    <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                      {c.code === 'HQ' ? 'ستاد' : c.code}
                                    </span>
                                  </div>
                                </div>
                                {renderEliteCategoryMatrixTable(c.eliteSummary, true)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 14. Elites Families, Universities & Grades across Main Companies */}
                    {activeSectionModal === 'elites_families' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {visibleCompanies.map(c => {
                          const isSelectedCompany = modalCompanyCode === c.code;
                          return (
                            <div
                              key={c.code}
                              role={!isCompanyScoped ? 'button' : undefined}
                              tabIndex={!isCompanyScoped ? 0 : undefined}
                              onClick={() => {
                                if (!isCompanyScoped) {
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              onKeyDown={(e) => {
                                if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                  setModalSectionManagement('ALL');
                                }
                              }}
                              className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-amber-400' : ''
                              } ${isSelectedCompany ? 'border-amber-500 ring-2 ring-amber-400/25' : 'border-slate-200'}`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                    خانواده‌های شغلی: {toPersianDigits(c.eliteSummary.familyRows.length)} | دانشگاه‌ها: {toPersianDigits(c.eliteSummary.universityRows.length)}
                                  </span>
                                </div>
                                <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                  {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                </span>
                              </div>

                              <div className="space-y-1.5">
                                <div className="text-[11px] font-bold text-slate-700">توزیع بر اساس خانواده شغلی:</div>
                                {c.eliteSummary.familyRows.length === 0 ? (
                                  <div className="text-xs text-slate-400 py-2">شاغل نخبه‌ای ثبت نشده است.</div>
                                ) : (
                                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                                    {c.eliteSummary.familyRows.map(fam => (
                                      <div key={fam.familyCode} className="px-3 py-1.5 flex items-center justify-between text-xs bg-white">
                                        <span className="font-semibold text-slate-800">{fam.familyName}</span>
                                        <span className="font-vazir-fd tabular-nums text-slate-700">
                                          <strong>{toPersianDigits(fam.total)}</strong> نفر
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5 pt-1">
                                <div className="text-[11px] font-bold text-slate-700">پایه سمت‌های شاغلین نخبه:</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {c.eliteSummary.gradeRows.map(g => (
                                    <span key={g.gradeEn} className="text-[11px] font-vazir-fd tabular-nums px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-800">
                                      {g.label}: <strong>{toPersianDigits(g.total)}</strong>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 14B. Elites Grades (Position & Personal) across Main Companies */}
                    {activeSectionModal === 'elites_grades' && (
                      <div className="space-y-4">
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              مقایسه وضعیت پایه سمت و پایه شخصی شاغلین نخبه در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شرکت / واحد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold">کل شاغلین نخبه</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-emerald-800">تطابق پایه (Same Grade)</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-rose-800">پایه سمت پایین‌تر (Down Grade)</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-amber-800">بدون پایه شخصی</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {companySectionBreakdowns.map(c => (
                                  <tr key={c.code} className="hover:bg-slate-50">
                                    <td className="py-2 px-3 font-bold text-slate-800">{c.info.shortName}</td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-bold text-slate-900">
                                      {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-semibold text-emerald-700">
                                      {toPersianDigits(c.eliteSummary.sameGradeCount)}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-semibold text-rose-700">
                                      {toPersianDigits(c.eliteSummary.downGradeCount)}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-semibold text-amber-800">
                                      {toPersianDigits(c.eliteSummary.noPersonalGradeCount)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-4">
                          {visibleCompanies.map(c => {
                            const isSelectedCompany = modalCompanyCode === c.code;
                            return (
                              <div
                                key={c.code}
                                role={!isCompanyScoped ? 'button' : undefined}
                                tabIndex={!isCompanyScoped ? 0 : undefined}
                                onClick={() => {
                                  if (!isCompanyScoped) {
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                  !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-indigo-400' : ''
                                } ${isSelectedCompany ? 'border-indigo-500 ring-2 ring-indigo-400/25' : 'border-slate-200'}`}
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      تطابق پایه: {toPersianDigits(c.eliteSummary.sameGradeCount)} | Down Grade: {toPersianDigits(c.eliteSummary.downGradeCount)} | بدون پایه شخصی: {toPersianDigits(c.eliteSummary.noPersonalGradeCount)}
                                    </span>
                                  </div>
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteGradeMatrixTable(c.eliteSummary, true)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 14C. Elites Demographics (Age, Service Years & Gender) across Main Companies */}
                    {activeSectionModal === 'elites_demographics' && (
                      <div className="space-y-4">
                        {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 mb-3">
                              مقایسه شاخص‌های سن، سابقه و جنسیت شاغلین نخبه در چهار شرکت اصلی و ستاد
                            </h4>
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-2.5 px-3 font-bold">شرکت / واحد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold">جمع کل</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-sky-800">مرد</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-rose-800">زن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-indigo-800">میانگین سن</th>
                                  <th className="py-2.5 px-2.5 text-center font-bold text-teal-800">میانگین سابقه</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {companySectionBreakdowns.map(c => (
                                  <tr key={c.code} className="hover:bg-slate-50">
                                    <td className="py-2 px-3 font-bold text-slate-800">{c.info.shortName}</td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums font-bold text-slate-900">
                                      {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-sky-800 font-semibold">
                                      {toPersianDigits(c.eliteSummary.genderStats.maleCount)} ({toPersianDigits(c.eliteSummary.genderStats.malePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-rose-800 font-semibold">
                                      {toPersianDigits(c.eliteSummary.genderStats.femaleCount)} ({toPersianDigits(c.eliteSummary.genderStats.femalePct)}٪)
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-indigo-800 font-semibold">
                                      {c.eliteSummary.avgAge !== null ? `${toPersianDigits(c.eliteSummary.avgAge)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-vazir-fd tabular-nums text-teal-800 font-semibold">
                                      {c.eliteSummary.avgServiceYears !== null ? `${toPersianDigits(c.eliteSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visibleCompanies.map(c => {
                            const isSelectedCompany = modalCompanyCode === c.code;
                            return (
                              <div
                                key={c.code}
                                role={!isCompanyScoped ? 'button' : undefined}
                                tabIndex={!isCompanyScoped ? 0 : undefined}
                                onClick={() => {
                                  if (!isCompanyScoped) {
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (!isCompanyScoped && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                    setModalSectionManagement('ALL');
                                  }
                                }}
                                className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 transition-all text-right flex flex-col ${
                                  !isCompanyScoped ? 'cursor-pointer hover:shadow-md hover:border-teal-400' : ''
                                } ${isSelectedCompany ? 'border-teal-500 ring-2 ring-teal-400/25' : 'border-slate-200'}`}
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {c.eliteSummary.avgAge !== null ? `${toPersianDigits(c.eliteSummary.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سابقه: {c.eliteSummary.avgServiceYears !== null ? `${toPersianDigits(c.eliteSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${c.info.bgLight} ${c.info.color}`}>
                                    {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteDemographicsBlock(c.eliteSummary, true)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 15. Elites Roster across Main Companies */}
                    {activeSectionModal === 'elites_roster' && (
                      <div className="grid grid-cols-1 gap-4">
                        {visibleCompanies.map(c => {
                          const isSelectedCompany = modalCompanyCode === c.code;
                          return (
                            <div
                              key={c.code}
                              className={`bg-white rounded-2xl border p-4 shadow-xs space-y-3 text-right flex flex-col ${
                                isSelectedCompany ? 'border-amber-500 ring-2 ring-amber-400/25' : 'border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{c.info.name}</h4>
                                  <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                    تعداد شاغلین نخبه: {toPersianDigits(c.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {!isCompanyScoped && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalCompanyCode(isSelectedCompany ? 'ALL' : c.code);
                                      setModalSectionManagement('ALL');
                                    }}
                                    className="text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1 rounded-lg transition-colors cursor-pointer"
                                  >
                                    {isSelectedCompany ? 'نمایش همه شرکت‌ها' : 'مشاهده شرکت‌های فرعی'}
                                  </button>
                                )}
                              </div>
                              {renderEliteRosterTable(c.eliteSummary.rosterPositions, true, true)}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Admin prompt button on multi-company view to drill down into any main company's subsidiaries */}
                    {!isCompanyScoped && modalCompanyCode === 'ALL' && (
                      <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-emerald-950 font-semibold">
                          <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>برای مشاهده تفکیک اطلاعات شرکت‌های فرعی و تابعه، یکی از شرکت‌های اصلی زیر را انتخاب کنید:</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {companySectionBreakdowns.map(({ code, info, total, occupied, past10YearsRetirementMatrix: companyPastMatrix, retirement10YearsMatrix: company10Matrix, retirementDeferralRows: companyDeferralRows, veteranConversionSummary: companyVetSummary, eliteSummary: companyEliteSummary }) => {
                            const btnCount =
                              activeSectionModal === 'retirement_past_10_years'
                                ? companyPastMatrix.grandTotal
                                : activeSectionModal === 'retirement_10_years'
                                ? company10Matrix.grandTotal
                                : activeSectionModal === 'retirement_deferrals'
                                ? companyDeferralRows.length
                                : activeSectionModal === 'occupants_demographics'
                                ? occupied
                                : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                                ? companyVetSummary.totalCount
                                : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                                ? companyEliteSummary.totalElitesScope
                                : total;
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => {
                                  setModalCompanyCode(code);
                                  setModalSectionManagement('ALL');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-700 hover:text-white text-emerald-900 border border-emerald-300 text-xs font-bold transition-colors cursor-pointer"
                              >
                                {info.shortName} ({toPersianDigits(btnCount)})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Subsidiary & Affiliate Companies Breakdown inside Section Modal */}
                    {effectiveSectionCompany && (
                      modalSubsidiaries.length === 0 ? (
                        (activeSectionModal === 'retirement_past_10_years' || activeSectionModal === 'retirement_10_years' || activeSectionModal === 'retirement_deferrals' || activeSectionModal === 'occupants_demographics' || activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics' || activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster') && (
                          <div className="bg-white rounded-2xl border border-rose-200 p-5 text-center text-xs text-slate-600 shadow-xs">
                            {activeSectionModal === 'retirement_deferrals'
                              ? useImportedDeferrals && !importedDeferralsHaveCompany
                                ? 'فایل تعویق بازنشستگی بارگذاری‌شده فاقد ستون تفکیک شرکت اصلی و فرعی است.'
                                : `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، شاغلی با مجوز تعویق بازنشستگی ثبت نشده است.`
                              : activeSectionModal === 'occupants_demographics'
                              ? `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، سمت دارای شاغلی ثبت نشده است.`
                              : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                              ? `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، شاغل تبدیل وضعیت یافته با شرایط ایثارگری ثبت نشده است.`
                              : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                              ? `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، شاغل نخبه‌ای ثبت نشده است.`
                              : activeSectionModal === 'retirement_past_10_years'
                              ? `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، بازنشسته‌ای در بازه ۱۰ سال گذشته (۱۳۹۴ تا ۱۴۰۴) ثبت نشده است.`
                              : `در شرکت‌های فرعی و تابعه ${COMPANIES[effectiveSectionCompany].name}، شاغلی با موعد بازنشستگی تا ۱۰ سال آینده ثبت نشده است.`}
                          </div>
                        )
                      ) : (
                      <div className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 shadow-xs space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Building2 className="w-5 h-5 text-emerald-700 shrink-0" />
                            <div>
                              <h4 className="text-sm sm:text-base font-bold text-slate-900">
                                اطلاعات شرکت‌های فرعی و تابعه ({COMPANIES[effectiveSectionCompany].name})
                              </h4>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {activeSectionModal === 'retirement_past_10_years'
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای بازنشسته در ۱۰ سال گذشته (۱۳۹۴ تا ۱۴۰۴)`
                                  : activeSectionModal === 'retirement_10_years'
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای بازنشستگی تا ۱۰ سال آینده`
                                  : activeSectionModal === 'retirement_deferrals'
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای شاغل با مجوز تعویق بازنشستگی`
                                  : activeSectionModal === 'occupants_demographics'
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای شاغل`
                                  : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای شاغل تبدیل وضعیت یافته با شرایط ایثارگری`
                                  : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                                  ? `نمایش ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه دارای شاغل نخبه`
                                  : `نمایش تفکیکی شاخص‌های این بخش در ${toPersianDigits(modalSubsidiaries.length)} شرکت فرعی / واحد تابعه زیرمجموعه`}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-vazir-fd px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                            {toPersianDigits(modalSubsidiaries.length)} شرکت فرعی و تابعه
                          </span>
                        </div>

                        {/* Subsidiary Selector Bar */}
                        <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                          <button
                            type="button"
                            onClick={() => setModalSectionManagement('ALL')}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              modalSectionManagement === 'ALL'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            همه شرکت‌های فرعی و تابعه ({toPersianDigits(modalSubsidiaries.length)})
                          </button>
                          {modalSubsidiaries.map(sub => {
                            const subCount =
                              activeSectionModal === 'retirement_past_10_years'
                                ? sub.past10YearsRetirementMatrix.grandTotal
                                : activeSectionModal === 'retirement_10_years'
                                ? sub.retirement10YearsMatrix.grandTotal
                                : activeSectionModal === 'retirement_deferrals'
                                ? sub.retirementDeferralRows.length
                                : activeSectionModal === 'occupants_demographics'
                                ? sub.occupied
                                : (activeSectionModal === 'veteran_conversions' || activeSectionModal === 'veteran_demographics')
                                ? sub.veteranConversionSummary.totalCount
                                : (activeSectionModal === 'elites_overview' || activeSectionModal === 'elites_families' || activeSectionModal === 'elites_grades' || activeSectionModal === 'elites_demographics' || activeSectionModal === 'elites_roster')
                                ? sub.eliteSummary.totalElitesScope
                                : sub.total;
                            return (
                              <button
                                key={sub.name}
                                type="button"
                                onClick={() => setModalSectionManagement(modalSectionManagement === sub.name ? 'ALL' : sub.name)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                  modalSectionManagement === sub.name
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <span>{sub.name}</span>
                                <span className={`text-[10px] font-vazir-fd px-1.5 py-0.2 rounded ${
                                  modalSectionManagement === sub.name ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {toPersianDigits(subCount)}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Section 1: Plans by Subsidiary */}
                        {activeSectionModal === 'plans' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      دارای برنامه جذب مصوب: {toPersianDigits(sub.plannedTotal)} از {toPersianDigits(sub.total)} سمت
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {[...sub.plans].sort((a, b) => b.count - a.count).map(({ plan, count, color }) => {
                                    const pct = sub.plannedTotal > 0 ? Math.round((count / sub.plannedTotal) * 100) : 0;
                                    return (
                                      <div key={plan} className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-white border border-slate-100">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                          <span className="truncate font-medium text-slate-700">{plan}</span>
                                        </div>
                                        <div className="font-vazir-fd font-bold shrink-0">
                                          <span className={count > 0 ? 'text-slate-900' : 'text-slate-400'}>{toPersianDigits(count)}</span>
                                          <span className="text-[10px] text-slate-500 font-medium mr-1">({toPersianDigits(pct)}٪)</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70 flex justify-between">
                                  <span>بدون برنامه جذب / سایر: <strong className="font-vazir-fd text-slate-700">{toPersianDigits(sub.unplannedCount)}</strong></span>
                                  <span>شاغل: <strong className="font-vazir-fd text-emerald-700">{toPersianDigits(sub.occupied)}</strong> | بلاتصدی: <strong className="font-vazir-fd text-rose-700">{toPersianDigits(sub.vacant)}</strong></span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 2: Degrees by Subsidiary */}
                        {activeSectionModal === 'degrees' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3.5">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">مجموع: {toPersianDigits(sub.total)} سمت سازمانی</span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 border border-purple-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-purple-600" />
                                    <span>مقطع تحصیلی مبنا:</span>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {sub.baseDegrees.map(({ degree, count }) => {
                                      const pct = sub.total > 0 ? Math.round((count / sub.total) * 100) : 0;
                                      return (
                                        <div key={degree} className="p-2 rounded-xl bg-white border border-purple-100 text-center">
                                          <div className="text-[11px] font-bold text-purple-950">{degree}</div>
                                          <div className="text-base font-bold font-vazir-fd text-purple-800 mt-0.5">{toPersianDigits(count)}</div>
                                          <div className="text-[10px] font-vazir-fd text-purple-600">({toPersianDigits(pct)}٪)</div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-slate-200/70 space-y-2">
                                  <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-indigo-600" />
                                    <span>مقطع تحصیلی جایگزین:</span>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {sub.altDegreesList.map(({ degree, count }) => {
                                      const pct = sub.total > 0 ? Math.round((count / sub.total) * 100) : 0;
                                      return (
                                        <div key={degree} className={`p-2 rounded-xl text-center border ${
                                          degree === 'فاقد جایگزین' ? 'bg-white border-slate-200' : 'bg-indigo-50/70 border-indigo-100'
                                        }`}>
                                          <div className="text-[10px] font-semibold text-slate-700">{degree}</div>
                                          <div className="text-sm font-bold font-vazir-fd text-indigo-800 mt-0.5">{toPersianDigits(count)}</div>
                                          <div className="text-[10px] font-vazir-fd text-slate-500">({toPersianDigits(pct)}٪)</div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 3: Work Conditions by Subsidiary */}
                        {activeSectionModal === 'work_conditions' && (
                          <div className="space-y-4">
                            {modalSectionManagement === 'ALL' && (
                              <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                      <th className="py-2.5 px-3 font-bold">شرکت فرعی / واحد تابعه</th>
                                      <th className="py-2.5 px-3 text-center font-bold">کل سمت‌ها</th>
                                      <th className="py-2.5 px-3 text-center font-bold text-blue-800">فقط اقماری</th>
                                      <th className="py-2.5 px-3 text-center font-bold text-amber-800">فقط نوبتکار</th>
                                      <th className="py-2.5 px-3 text-center font-bold text-indigo-800">اقماری و نوبتکار</th>
                                      <th className="py-2.5 px-3 text-center font-bold text-emerald-800">ساکن</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-vazir-fd">
                                    {visibleSubsidiaries.map(sub => (
                                      <tr key={sub.name} className="hover:bg-slate-50">
                                        <td className="py-2.5 px-3 font-bold text-slate-900 font-sans">{sub.name}</td>
                                        <td className="py-2.5 px-3 text-center font-bold text-slate-900">{toPersianDigits(sub.total)}</td>
                                        <td className="py-2.5 px-3 text-center font-semibold text-blue-800">
                                          {toPersianDigits(sub.rotationalOnly)} ({toPersianDigits(sub.total > 0 ? Math.round((sub.rotationalOnly / sub.total) * 100) : 0)}٪)
                                        </td>
                                        <td className="py-2.5 px-3 text-center font-semibold text-amber-700">
                                          {toPersianDigits(sub.shiftWorkOnly)} ({toPersianDigits(sub.total > 0 ? Math.round((sub.shiftWorkOnly / sub.total) * 100) : 0)}٪)
                                        </td>
                                        <td className="py-2.5 px-3 text-center font-semibold text-indigo-700">
                                          {toPersianDigits(sub.bothRotShift)} ({toPersianDigits(sub.total > 0 ? Math.round((sub.bothRotShift / sub.total) * 100) : 0)}٪)
                                        </td>
                                        <td className="py-2.5 px-3 text-center font-semibold text-emerald-700">
                                          {toPersianDigits(sub.resident)} ({toPersianDigits(sub.total > 0 ? Math.round((sub.resident / sub.total) * 100) : 0)}٪)
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                              {visibleSubsidiaries.map(sub => (
                                <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded bg-white border border-slate-200 font-bold text-slate-700 shrink-0">
                                      {toPersianDigits(sub.total)} سمت
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2.5 text-center">
                                    <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                                      <div className="text-[11px] font-semibold text-blue-900">فقط اقماری</div>
                                      <div className="text-lg font-bold font-vazir-fd text-blue-800 mt-0.5">{toPersianDigits(sub.rotationalOnly)}</div>
                                      <div className="text-[10px] font-vazir-fd text-blue-600">{toPersianDigits(sub.total > 0 ? Math.round((sub.rotationalOnly / sub.total) * 100) : 0)}٪</div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                                      <div className="text-[11px] font-semibold text-amber-900">فقط نوبتکار</div>
                                      <div className="text-lg font-bold font-vazir-fd text-amber-800 mt-0.5">{toPersianDigits(sub.shiftWorkOnly)}</div>
                                      <div className="text-[10px] font-vazir-fd text-amber-700">{toPersianDigits(sub.total > 0 ? Math.round((sub.shiftWorkOnly / sub.total) * 100) : 0)}٪</div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                                      <div className="text-[11px] font-semibold text-indigo-900">اقماری و نوبتکار</div>
                                      <div className="text-lg font-bold font-vazir-fd text-indigo-800 mt-0.5">{toPersianDigits(sub.bothRotShift)}</div>
                                      <div className="text-[10px] font-vazir-fd text-indigo-700">{toPersianDigits(sub.total > 0 ? Math.round((sub.bothRotShift / sub.total) * 100) : 0)}٪</div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                                      <div className="text-[11px] font-semibold text-emerald-900">ساکن</div>
                                      <div className="text-lg font-bold font-vazir-fd text-emerald-800 mt-0.5">{toPersianDigits(sub.resident)}</div>
                                      <div className="text-[10px] font-vazir-fd text-emerald-700">{toPersianDigits(sub.total > 0 ? Math.round((sub.resident / sub.total) * 100) : 0)}٪</div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 4: Gender by Subsidiary */}
                        {activeSectionModal === 'gender' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3.5">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      کل سمت‌ها: {toPersianDigits(sub.total)} | شاغلین: {toPersianDigits(sub.occupied)}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 border border-purple-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-purple-600" />
                                    <span>کلیه سمت‌های سازمان ({toPersianDigits(sub.total)} سمت):</span>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2 text-center">
                                    <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                                      <div className="text-[11px] font-semibold text-blue-900">مرد</div>
                                      <div className="text-lg font-bold font-vazir-fd text-blue-800">{toPersianDigits(sub.posMale)}</div>
                                      <div className="text-[10px] font-vazir-fd text-blue-600">
                                        {toPersianDigits(sub.total > 0 ? Math.round((sub.posMale / sub.total) * 100) : 0)}٪
                                      </div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                                      <div className="text-[11px] font-semibold text-rose-900">زن</div>
                                      <div className="text-lg font-bold font-vazir-fd text-rose-800">{toPersianDigits(sub.posFemale)}</div>
                                      <div className="text-[10px] font-vazir-fd text-rose-600">
                                        {toPersianDigits(sub.total > 0 ? Math.round((sub.posFemale / sub.total) * 100) : 0)}٪
                                      </div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                                      <div className="text-[11px] font-semibold text-emerald-900">زن یا مرد</div>
                                      <div className="text-lg font-bold font-vazir-fd text-emerald-800">{toPersianDigits(sub.posAny)}</div>
                                      <div className="text-[10px] font-vazir-fd text-emerald-600">
                                        {toPersianDigits(sub.total > 0 ? Math.round((sub.posAny / sub.total) * 100) : 0)}٪
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-slate-200/70 space-y-2">
                                  <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-indigo-600" />
                                    <span>کلیه شاغلین ({toPersianDigits(sub.occupied)} شاغل):</span>
                                  </div>
                                  <div className={`grid gap-2 text-center ${sub.occUnspecified > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                    <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                                      <div className="text-[11px] font-semibold text-sky-900">شاغلین مرد</div>
                                      <div className="text-lg font-bold font-vazir-fd text-sky-800">{toPersianDigits(sub.occMale)}</div>
                                      <div className="text-[10px] font-vazir-fd text-sky-700">
                                        {toPersianDigits(sub.occupied > 0 ? Math.round((sub.occMale / sub.occupied) * 100) : 0)}٪
                                      </div>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-pink-50 border border-pink-200">
                                      <div className="text-[11px] font-semibold text-pink-900">شاغلین زن</div>
                                      <div className="text-lg font-bold font-vazir-fd text-pink-800">{toPersianDigits(sub.occFemale)}</div>
                                      <div className="text-[10px] font-vazir-fd text-pink-700">
                                        {toPersianDigits(sub.occupied > 0 ? Math.round((sub.occFemale / sub.occupied) * 100) : 0)}٪
                                      </div>
                                    </div>
                                    {sub.occUnspecified > 0 && (
                                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                                        <div className="text-[11px] font-semibold text-slate-700">{MISSING_DATA_LABEL}</div>
                                        <div className="text-lg font-bold font-vazir-fd text-slate-800">{toPersianDigits(sub.occUnspecified)}</div>
                                        <div className="text-[10px] font-vazir-fd text-slate-500">
                                          {toPersianDigits(sub.occupied > 0 ? Math.round((sub.occUnspecified / sub.occupied) * 100) : 0)}٪
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 5: Provinces by Subsidiary */}
                        {activeSectionModal === 'provinces' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      {toPersianDigits(sub.provinces.length)} استان فعال | مجموع: {toPersianDigits(sub.total)} سمت (شاغل: {toPersianDigits(sub.occupied)} | بلاتصدی: {toPersianDigits(sub.vacant)})
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>

                                {sub.provinces.length === 0 ? (
                                  <div className="py-5 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-100">
                                    هیچ استان دارای سمت فعالی ثبت نشده است.
                                  </div>
                                ) : (
                                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white max-h-72 overflow-y-auto">
                                    <table className="w-full text-right border-collapse text-xs">
                                      <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                        <tr>
                                          <th className="py-2 px-3 font-bold">استان</th>
                                          <th className="py-2 px-2 text-center font-bold">کل سمت‌ها</th>
                                          <th className="py-2 px-2 text-center font-bold text-emerald-800">شاغلین</th>
                                          <th className="py-2 px-2 text-center font-bold text-rose-800">بلاتصدی</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {sub.provinces.map((prov, idx) => (
                                          <tr key={prov.province} className="hover:bg-slate-50">
                                            <td className="py-2 px-3 font-semibold text-slate-800">
                                              <span className="text-[10px] font-vazir-fd text-slate-400 ml-1.5">{toPersianDigits(idx + 1)}.</span>
                                              {prov.province}
                                            </td>
                                            <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-900">{toPersianDigits(prov.total)}</td>
                                            <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${prov.occupied > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                              {toPersianDigits(prov.occupied)}
                                            </td>
                                            <td className={`py-2 px-2 text-center font-vazir-fd font-semibold ${prov.vacant > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                                              {toPersianDigits(prov.vacant)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 6: Employment Type by Subsidiary */}
                        {activeSectionModal === 'employment_type' && (
                          <div className="space-y-4">
                            {modalSectionManagement === 'ALL' && (
                              <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                      <th className="py-2.5 px-3 font-bold">شرکت فرعی / واحد تابعه</th>
                                      <th className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">کل شاغلین</th>
                                      {allEmploymentTypeCategories.map(type => (
                                        <th key={type} className="py-2.5 px-2 text-center font-bold whitespace-nowrap">{type}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-vazir-fd">
                                    {visibleSubsidiaries.map(sub => (
                                      <tr key={sub.name} className="hover:bg-slate-50">
                                        <td className="py-2.5 px-3 font-bold text-slate-900 font-sans">{sub.name}</td>
                                        <td className="py-2.5 px-2.5 text-center font-bold text-slate-900">{toPersianDigits(sub.occupied)}</td>
                                        {sub.employmentTypes.map(({ type, count }) => {
                                          const pct = sub.occupied > 0 ? Math.round((count / sub.occupied) * 100) : 0;
                                          return (
                                            <td key={type} className="py-2.5 px-2 text-center whitespace-nowrap">
                                              <span className={count > 0 ? 'font-bold text-teal-700' : 'text-slate-400'}>
                                                {toPersianDigits(count)}
                                              </span>
                                              {count > 0 && (
                                                <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                              )}
                                            </td>
                                          );
                                        })}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                              {visibleSubsidiaries.map(sub => (
                                <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
                                    <div>
                                      <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                      <span className="text-[11px] text-slate-500">تعداد شاغلین: {toPersianDigits(sub.occupied)} نفر</span>
                                    </div>
                                    <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded bg-teal-100 text-teal-900 border border-teal-200 font-bold shrink-0">
                                      {toPersianDigits(sub.occupied)} شاغل
                                    </span>
                                  </div>
                                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                                    <table className="w-full text-right border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                          <th className="py-2 px-3 font-bold">رابطه استخدامی</th>
                                          <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                          <th className="py-2 px-2 text-center font-bold">درصد</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {sub.employmentTypes.map(({ type, count }) => {
                                          const pct = sub.occupied > 0 ? Math.round((count / sub.occupied) * 100) : 0;
                                          return (
                                            <tr key={type} className="hover:bg-slate-50">
                                              <td className="py-2 px-3 font-medium text-slate-800">{type}</td>
                                              <td className={`py-2 px-2 text-center font-vazir-fd font-bold ${count > 0 ? 'text-teal-700' : 'text-slate-400'}`}>
                                                {toPersianDigits(count)}
                                              </td>
                                              <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                                {toPersianDigits(pct)}٪
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 6B: Hiring Type by Subsidiary */}
                        {activeSectionModal === 'hiring_type' && (
                          <div className="space-y-4">
                            {modalSectionManagement === 'ALL' && (
                              <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
                                <table className="w-full text-right border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                      <th className="py-2.5 px-3 font-bold">شرکت فرعی / واحد تابعه</th>
                                      <th className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">کل شاغلین</th>
                                      {allHiringTypeCategories.map(type => (
                                        <th key={type} className="py-2.5 px-2 text-center font-bold whitespace-nowrap">{type}</th>
                                      ))}
                                      {visibleSubsidiaries.some(s => s.missingHiringTypeCount > 0) && (
                                        <th className="py-2.5 px-2 text-center font-bold text-slate-500 whitespace-nowrap">{MISSING_DATA_LABEL}</th>
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-vazir-fd">
                                    {visibleSubsidiaries.map(sub => {
                                      const showMissingCol = visibleSubsidiaries.some(s => s.missingHiringTypeCount > 0);
                                      const missPct = sub.occupied > 0 ? Math.round((sub.missingHiringTypeCount / sub.occupied) * 100) : 0;
                                      return (
                                      <tr key={sub.name} className="hover:bg-slate-50">
                                        <td className="py-2.5 px-3 font-bold text-slate-900 font-sans">{sub.name}</td>
                                        <td className="py-2.5 px-2.5 text-center font-bold text-slate-900">{toPersianDigits(sub.occupied)}</td>
                                        {sub.hiringTypes.map(({ type, count }) => {
                                          const pct = sub.occupied > 0 ? Math.round((count / sub.occupied) * 100) : 0;
                                          return (
                                            <td key={type} className="py-2.5 px-2 text-center whitespace-nowrap">
                                              <span className={count > 0 ? 'font-bold text-sky-700' : 'text-slate-400'}>
                                                {toPersianDigits(count)}
                                              </span>
                                              {count > 0 && (
                                                <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(pct)}٪)</span>
                                              )}
                                            </td>
                                          );
                                        })}
                                        {showMissingCol && (
                                          <td className="py-2.5 px-2 text-center whitespace-nowrap bg-slate-50/50">
                                            <span className={sub.missingHiringTypeCount > 0 ? 'font-bold text-slate-600' : 'text-slate-400'}>
                                              {toPersianDigits(sub.missingHiringTypeCount)}
                                            </span>
                                            {sub.missingHiringTypeCount > 0 && (
                                              <span className="text-[10px] text-slate-500 mr-1">({toPersianDigits(missPct)}٪)</span>
                                            )}
                                          </td>
                                        )}
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                              {visibleSubsidiaries.map(sub => (
                                <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
                                    <div>
                                      <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                      <span className="text-[11px] text-slate-500">تعداد شاغلین: {toPersianDigits(sub.occupied)} نفر</span>
                                    </div>
                                    <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200 font-bold shrink-0">
                                      {toPersianDigits(sub.occupied)} شاغل
                                    </span>
                                  </div>
                                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                                    <table className="w-full text-right border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                          <th className="py-2 px-3 font-bold">نوع استخدام</th>
                                          <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                          <th className="py-2 px-2 text-center font-bold">درصد</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {sub.hiringTypes.map(({ type, count }) => {
                                          const pct = sub.occupied > 0 ? Math.round((count / sub.occupied) * 100) : 0;
                                          return (
                                            <tr key={type} className="hover:bg-slate-50">
                                              <td className="py-2 px-3 font-medium text-slate-800">{type}</td>
                                              <td className={`py-2 px-2 text-center font-vazir-fd font-bold ${count > 0 ? 'text-sky-700' : 'text-slate-400'}`}>
                                                {toPersianDigits(count)}
                                              </td>
                                              <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                                {toPersianDigits(pct)}٪
                                              </td>
                                            </tr>
                                          );
                                        })}
                                        {sub.missingHiringTypeCount > 0 && (
                                          <tr className="bg-slate-50/70">
                                            <td className="py-2 px-3 font-medium text-slate-500">{MISSING_DATA_LABEL}</td>
                                            <td className="py-2 px-2 text-center font-vazir-fd font-bold text-slate-600">
                                              {toPersianDigits(sub.missingHiringTypeCount)}
                                            </td>
                                            <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-500">
                                              {toPersianDigits(sub.occupied > 0 ? Math.round((sub.missingHiringTypeCount / sub.occupied) * 100) : 0)}٪
                                            </td>
                                          </tr>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 7: Grades by Subsidiary */}
                        {activeSectionModal === 'grades' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      کل سمت‌ها: {toPersianDigits(sub.total)} | شاغل: {toPersianDigits(sub.occupied)} | بلاتصدی: {toPersianDigits(sub.vacant)}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>

                                <div className="rounded-xl border border-slate-200 overflow-hidden bg-white max-h-72 overflow-y-auto">
                                  <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <tr>
                                        <th className="py-2 px-3 font-bold">پایه سمت</th>
                                        <th className="py-2 px-2 text-center font-bold">کل</th>
                                        <th className="py-2 px-2 text-center font-bold text-emerald-800">شاغل</th>
                                        <th className="py-2 px-2 text-center font-bold text-indigo-800">پایه شخصی</th>
                                        <th className="py-2 px-2 text-center font-bold text-rose-800">بلاتصدی</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {sub.grades.filter(g => g.total > 0 || g.personalOccupied > 0).map(g => {
                                        const isNoPersonalRow = g.gradeEn === 'بدون پایه شخصی';
                                        return (
                                          <tr key={g.gradeEn} className={`hover:bg-slate-50 ${isNoPersonalRow ? 'bg-amber-50/45 border-t border-amber-200/80' : ''}`}>
                                            <td className="py-1.5 px-3 font-bold text-slate-800 font-vazir-fd">
                                              {isNoPersonalRow ? (
                                                <span className="text-amber-900">بدون پایه شخصی</span>
                                              ) : g.gradeEn === NO_POSITION_GRADE_LABEL ? (
                                                <span className="text-slate-600">{NO_POSITION_GRADE_LABEL}</span>
                                              ) : g.gradeEn === MISSING_DATA_LABEL ? MISSING_DATA_LABEL : `پایه ${formatPositionGrade(g.gradeEn)}`}
                                            </td>
                                            <td className={`py-1.5 px-2 text-center font-vazir-fd font-bold ${!isNoPersonalRow && g.total > 0 ? 'text-slate-900' : 'text-slate-400 font-normal'}`}>
                                              {isNoPersonalRow && g.total === 0 ? '—' : toPersianDigits(g.total)}
                                            </td>
                                            <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${!isNoPersonalRow && g.occupied > 0 ? 'text-emerald-700' : 'text-slate-400 font-normal'}`}>
                                              {isNoPersonalRow && g.occupied === 0 ? '—' : toPersianDigits(g.occupied)}
                                            </td>
                                            <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${g.personalOccupied > 0 ? (isNoPersonalRow ? 'text-amber-700 font-bold' : 'text-indigo-700') : 'text-slate-400 font-normal'}`}>
                                              {toPersianDigits(g.personalOccupied)}
                                            </td>
                                            <td className={`py-1.5 px-2 text-center font-vazir-fd font-semibold ${!isNoPersonalRow && g.vacant > 0 ? 'text-rose-600' : 'text-slate-400 font-normal'}`}>
                                              {isNoPersonalRow && g.vacant === 0 ? '—' : toPersianDigits(g.vacant)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                                  <div className="flex items-center justify-between rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5">
                                    <span dir="ltr" className="font-sans font-bold text-emerald-700 text-[11px]">Same Grade</span>
                                    <span className="font-vazir-fd font-extrabold text-emerald-700">{toPersianDigits(sub.gradeAlignment.sameGradeCount)} نفر</span>
                                  </div>
                                  <div className="flex items-center justify-between rounded-lg bg-white border border-rose-200/80 px-2.5 py-1.5">
                                    <span dir="ltr" className="font-sans font-bold text-rose-700 text-[11px]">Down Grade</span>
                                    <span className="font-vazir-fd font-extrabold text-rose-700">{toPersianDigits(sub.gradeAlignment.downGradeCount)} نفر</span>
                                  </div>
                                  <div className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                                    <span className="font-bold text-amber-900 text-[11px]">بدون پایه شخصی</span>
                                    <span className="font-vazir-fd font-extrabold text-amber-700">{toPersianDigits(sub.gradeAlignment.noPersonalGradeCount)} نفر</span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 8: Post Types by Subsidiary */}
                        {activeSectionModal === 'post_types' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      {toPersianDigits(sub.postTypes.length)} گروه کد | مجموع: {toPersianDigits(sub.total)} سمت
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 border border-purple-200 font-bold shrink-0">
                                    {toPersianDigits(sub.total)} سمت
                                  </span>
                                </div>

                                <div className="rounded-xl border border-slate-200 overflow-hidden bg-white max-h-72 overflow-y-auto">
                                  <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <tr>
                                        <th className="py-2 px-3 font-bold">کد / عنوان نوع سمت</th>
                                        <th className="py-2 px-2 text-center font-bold">تعداد</th>
                                        <th className="py-2 px-2 text-center font-bold">درصد</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {sub.postTypes.map(pt => (
                                          <tr key={pt.code} className="hover:bg-slate-50">
                                            <td className="py-2 px-3 font-medium text-slate-800 flex items-center gap-2">
                                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pt.color }} />
                                              <span>{pt.label}</span>
                                            </td>
                                            <td className="py-2 px-2 text-center font-vazir-fd font-bold text-purple-800">
                                              {toPersianDigits(pt.count)}
                                            </td>
                                            <td className="py-2 px-2 text-center font-vazir-fd text-[11px] text-slate-600">
                                              {formatPostTypePercentText(pt.count, sub.total)}
                                            </td>
                                          </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}


                        {/* Section 9: Retirement (Past 10 Years 1394-1404 & Future 10 Years) by Subsidiary */}
                        {(activeSectionModal === 'retirement_past_10_years' ||
                          activeSectionModal === 'retirement_10_years') && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => {
                              const subMatrix =
                                activeSectionModal === 'retirement_past_10_years'
                                  ? sub.past10YearsRetirementMatrix
                                  : sub.retirement10YearsMatrix;
                              const subAccent: 'indigo' | 'blue' =
                                activeSectionModal === 'retirement_past_10_years'
                                  ? 'indigo'
                                  : 'blue';
                              const subHorizonLabel =
                                activeSectionModal === 'retirement_past_10_years'
                                  ? 'بازنشستگان ۱۰ سال گذشته (۱۳۹۴ تا ۱۴۰۴)'
                                  : 'بازنشستگان ۱۰ سال آینده';
                              return (
                              <div
                                key={sub.name}
                                className="lg:col-span-2 bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col"
                              >
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      {subHorizonLabel}: {toPersianDigits(subMatrix.grandTotal)} نفر
                                    </span>
                                  </div>
                                  <span className={`text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full border font-bold shrink-0 ${
                                    subAccent === 'indigo'
                                      ? 'bg-indigo-100 text-indigo-900 border-indigo-200'
                                      : 'bg-blue-100 text-blue-900 border-blue-200'
                                  }`}>
                                    {toPersianDigits(subMatrix.grandTotal)} نفر
                                  </span>
                                </div>

                                {renderRetirementYearMatrix(
                                  subMatrix,
                                  subAccent,
                                  'جمع کل',
                                  `موردی برای ${subHorizonLabel} ثبت نشده است.`,
                                  'max-h-72'
                                )}
                              </div>
                              );
                            })}
                          </div>
                        )}


                        {/* Section 10: Retirement Deferrals by Subsidiary */}
                        {activeSectionModal === 'retirement_deferrals' && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => {
                              const subSum = summarizeDeferralRows(sub.retirementDeferralRows);
                              return (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      {subSum.hasPersonnelCodes
                                        ? `افراد یکتا (بدون تکرار شماره کارمندی): ${toPersianDigits(subSum.uniquePeopleCount)} نفر | کل رکوردها: ${toPersianDigits(subSum.totalRecords)} رکورد`
                                        : `رکوردهای دارای مجوز تعویق بازنشستگی: ${toPersianDigits(subSum.totalRecords)} رکورد`}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-bold shrink-0">
                                    {subSum.hasPersonnelCodes
                                      ? `${toPersianDigits(subSum.uniquePeopleCount)} نفر یکتا (${toPersianDigits(subSum.totalRecords)} رکورد)`
                                      : `${toPersianDigits(subSum.totalRecords)} رکورد`}
                                  </span>
                                </div>

                                <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white max-h-72 overflow-y-auto flex-1">
                                  <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px]">
                                      <tr>
                                        <th className="py-2 px-2.5 text-center font-bold whitespace-nowrap">شماره کارمندی</th>
                                        <th className="py-2 px-3 font-bold">خانواده شغلی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">پایه سمت</th>
                                        <th className="py-2 px-2.5 text-center font-bold">پایه شخصی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">وضعیت شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">سطح تحصیلی شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">مدت زمان تعویق بازنشستگی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی عادی شاغل</th>
                                        <th className="py-2 px-2.5 text-center font-bold">موعد بازنشستگی شاغل با احتساب مجوز تعویق بازنشستگی</th>
                                        <th className="py-2 px-2.5 text-center font-bold">دفعات تعویق (در فایل)</th>
                                        <th className="py-2 px-2.5 text-center font-bold">دفعات استفاده این نفر</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {sub.retirementDeferralRows.map(row => (
                                        <tr key={row.id} className={`transition-colors ${row.personRecordCount > 1 ? 'bg-amber-50/25 hover:bg-amber-50/60' : 'hover:bg-amber-50/40'}`}>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${row.personnelCodeKey ? 'bg-slate-50 text-slate-800 border-slate-200' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>
                                              {row.personnelCode}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 font-semibold text-slate-800">{row.familyName}</td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd font-bold text-slate-800 whitespace-nowrap">
                                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px]">
                                              {row.gradeLabel}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.hasValidPersonalGrade
                                                  ? 'bg-sky-50 text-sky-900 border-sky-200/80'
                                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.personalGradeLabel}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.serviceStatus === 'شاغل'
                                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                                  : row.serviceStatus === 'خاتمه خدمت'
                                                    ? 'bg-rose-50 text-rose-800 border-rose-200/80'
                                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.serviceStatus}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                                row.occupantDegree !== MISSING_DATA_LABEL
                                                  ? 'bg-violet-50 text-violet-900 border-violet-200/80'
                                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                                              }`}
                                            >
                                              {row.occupantDegree}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/80 font-bold text-[11px]">
                                              {row.deferralDuration}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd text-slate-600 font-medium whitespace-nowrap">
                                            {row.normalRetirementDate}
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-bold text-[11px]">
                                              {row.deferredRetirementDate}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-bold text-[11px]">
                                              {row.deferralCountText}
                                            </span>
                                          </td>
                                          <td className="py-2 px-2.5 text-center font-vazir-fd whitespace-nowrap">
                                            <span
                                              className={`inline-block px-2.5 py-0.5 rounded-md border font-bold text-[11px] ${
                                                row.personRecordCount > 1
                                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                  : row.personRecordCount === 1
                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                                    : 'bg-slate-50 text-slate-400 border-slate-200'
                                              }`}
                                            >
                                              {row.personRecordCountText}
                                            </span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                              );
                            })}
                          </div>
                        )}


                        {/* Section 11: Education Matrix by Subsidiary */}
                        {activeSectionModal === 'education_matrix' && (eduMatrixViewMode === 'BOTH' || eduMatrixViewMode === 'COMPANIES') && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => {
                              const subMatrix = modalFamilyCode === 'ALL'
                                ? sub.educationMatrix
                                : buildEducationMatrix(
                                    dashboardPositions.filter(
                                      p =>
                                        p.company === effectiveSectionCompany &&
                                        getSubsidiaryName(p) === sub.name &&
                                        p.jobFamilyCode === modalFamilyCode
                                    )
                                  );
                              return (
                                <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                    <div>
                                      <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                      <span className="text-[11px] text-slate-500">
                                        کل سمت‌ها: {toPersianDigits(subMatrix.grandTotal)} | شاغلین: {toPersianDigits(subMatrix.occupiedGrandTotal)} | بلاتصدی: {toPersianDigits(subMatrix.vacantGrandTotal)}
                                      </span>
                                    </div>
                                    <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold shrink-0">
                                      {toPersianDigits(subMatrix.grandTotal)} سمت
                                    </span>
                                  </div>

                                  {subMatrix.grandTotal === 0 ? (
                                    <div className="py-5 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-100">
                                      سمتی برای خانواده شغلی انتخاب‌شده در این شرکت فرعی ثبت نشده است.
                                    </div>
                                  ) : (
                                    renderEducationMatrixTable(subMatrix, true)
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}


                        {/* Section 12: Veteran Conversions by Subsidiary */}
                        {activeSectionModal === 'veteran_conversions' && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500">
                                      شاغلین تبدیل وضعیت یافته با شرایط ایثارگری: {toPersianDigits(sub.veteranConversionSummary.totalCount)} نفر (کد ۳۱: {toPersianDigits(sub.veteranConversionSummary.totalCode31)} | سایر سمت‌ها: {toPersianDigits(sub.veteranConversionSummary.totalOther)})
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-vazir-fd px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold shrink-0">
                                    {toPersianDigits(sub.veteranConversionSummary.totalCount)} نفر
                                  </span>
                                </div>

                                {renderVeteranConversionTable(sub.veteranConversionSummary, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 12B: Veteran Conversion Demographics by Subsidiary */}
                        {activeSectionModal === 'veteran_demographics' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {sub.veteranConversionSummary.avgAge !== null ? `${toPersianDigits(sub.veteranConversionSummary.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سابقه: {sub.veteranConversionSummary.avgServiceYears !== null ? `${toPersianDigits(sub.veteranConversionSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-teal-900">
                                    {toPersianDigits(sub.veteranConversionSummary.totalCount)} نفر
                                  </span>
                                </div>
                                {renderVeteranDemographicsBlock(sub.veteranConversionSummary, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 11B: Overall Occupants Demographics by Subsidiary */}
                        {activeSectionModal === 'occupants_demographics' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {sub.occupantsDemographics.avgAge !== null ? `${toPersianDigits(sub.occupantsDemographics.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سنوات: {sub.occupantsDemographics.avgServiceYears !== null ? `${toPersianDigits(sub.occupantsDemographics.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-teal-900">
                                    {toPersianDigits(sub.occupantsDemographics.totalCount)} نفر
                                  </span>
                                </div>
                                {renderOccupantsDemographicsBlock(sub.occupantsDemographics, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 13: Elites Overview by Subsidiary */}
                        {activeSectionModal === 'elites_overview' && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      شاغلین نخبه: {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر | ارشد و دکتری: {toPersianDigits(sub.eliteSummary.postgradPct)}٪
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-amber-900 shrink-0">
                                    {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteCategoryMatrixTable(sub.eliteSummary, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 14: Elites Families & Universities by Subsidiary */}
                        {activeSectionModal === 'elites_families' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-amber-900">
                                    {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                                  {sub.eliteSummary.familyRows.map(fam => (
                                    <div key={fam.familyCode} className="px-3 py-1.5 flex items-center justify-between text-xs">
                                      <span className="font-semibold text-slate-800">{fam.familyName}</span>
                                      <span className="font-vazir-fd tabular-nums text-slate-700">
                                        <strong>{toPersianDigits(fam.total)}</strong> نفر
                                      </span>
                                    </div>
                                  ))}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {sub.eliteSummary.universityRows.map(uni => (
                                    <span key={uni.university} className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-vazir-fd tabular-nums">
                                      {uni.university}: <strong>{toPersianDigits(uni.total)}</strong>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 14B: Elites Grades by Subsidiary */}
                        {activeSectionModal === 'elites_grades' && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      تطابق پایه: {toPersianDigits(sub.eliteSummary.sameGradeCount)} | Down Grade: {toPersianDigits(sub.eliteSummary.downGradeCount)}
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-indigo-900">
                                    {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteGradeMatrixTable(sub.eliteSummary, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 14C: Elites Demographics by Subsidiary */}
                        {activeSectionModal === 'elites_demographics' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      میانگین سن: {sub.eliteSummary.avgAge !== null ? `${toPersianDigits(sub.eliteSummary.avgAge)} سال` : MISSING_DATA_LABEL} | میانگین سابقه: {sub.eliteSummary.avgServiceYears !== null ? `${toPersianDigits(sub.eliteSummary.avgServiceYears)} سال` : MISSING_DATA_LABEL}
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-teal-900">
                                    {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteDemographicsBlock(sub.eliteSummary, true)}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Section 15: Elites Roster by Subsidiary */}
                        {activeSectionModal === 'elites_roster' && (
                          <div className="grid grid-cols-1 gap-4">
                            {visibleSubsidiaries.map(sub => (
                              <div key={sub.name} className="bg-slate-50/50 rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col">
                                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                                  <div>
                                    <h5 className="text-sm font-bold text-slate-900">{sub.name}</h5>
                                    <span className="text-[11px] text-slate-500 font-vazir-fd tabular-nums">
                                      تعداد شاغلین نخبه: {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                    </span>
                                  </div>
                                  <span className="text-xs font-vazir-fd tabular-nums font-bold text-amber-900">
                                    {toPersianDigits(sub.eliteSummary.totalElitesScope)} نفر
                                  </span>
                                </div>
                                {renderEliteRosterTable(sub.eliteSummary.rosterPositions, true, true)}
                              </div>
                            ))}
                          </div>
                        )}


                      </div>
                      )
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
