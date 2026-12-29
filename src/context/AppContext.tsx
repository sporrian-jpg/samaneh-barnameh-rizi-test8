import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { 
  Position, 
  User, 
  CompanyCode, 
  COMPANIES,
  RecruitmentPlan, 
  RequestPriority, 
  RequestStatus,
  OccupancyStatus,
  EmploymentType,
  EMPLOYMENT_TYPES,
  OIL_POSITION_GRADES,
  WORKER_PERSONAL_GRADES,
  hasPersonalGrade,
  getAllowedPersonalGrades,
  GenderRequirement,
  DegreeLevel,
  DEGREE_LEVELS,
  ELITE_CATEGORIES,
  RetirementDeferralEntry,
  SavedRequestSnapshot,
  SubmissionControlSettings,
  UploadSyncReport
} from '../types';
import {
  loadSubmissionControlSettings,
  saveSubmissionControlSettings
} from '../utils/submissionControl';
import { recordUsageEvent } from '../utils/usageAnalytics';
import { ValidBulkRecruitmentRow } from '../utils/bulkRecruitmentExcel';
import { INITIAL_POSITIONS, INITIAL_USERS, PAST_RETIREMENT_RECORDS, PastRetirementRecord } from '../data/mockData';
import {
  clearUsersRegistry,
  loadUsersRegistry,
  normalizePersonnelCode,
  saveUsersRegistry
} from '../utils/userManagement';
import {
  ORGANIZATION_HIERARCHY,
  OrganizationHierarchyTree,
  buildHierarchyTreeFromPositions,
  isPositionInHierarchy
} from '../data/organizationHierarchy';
import { getTodayPersianDate, computeJobFullCode, toPersianDigits, normalizeForSearch, normalizePositionGrade, normalizePersonalGradeForEmployment, formatPositionNumber14, normalizeDegreeLevelForStats, normalizeRotationalType, normalizeIranProvince, normalizeRegionName, normalizePersonnelCodeKey } from '../utils/formatters';
import {
  PositionFacetCounts,
  computeFilteredPositionsAndFacets,
  getCachedPositionTokens
} from '../utils/positionFacets';
import { getFieldCode, getFieldTitle, getFieldCodeByTitle } from '../data/fieldsOfStudy';
import { ImportedFacilityStatsMap } from '../utils/excelData';
import {
  loadPositionsFromDbWithMeta,
  savePositionsToDb,
  saveSinglePositionToDb,
  savePositionsBatchToDb,
  deleteSinglePositionFromDb,
  clearPositionsFromDb,
  loadPastRetirementsFromDb,
  savePastRetirementsToDb,
  clearPastRetirementsFromDb,
  loadFacilityStatsFromDb,
  saveFacilityStatsToDb,
  clearFacilityStatsFromDb,
  loadDeferralEntriesFromDb,
  loadRequestSnapshotsFromDb,
  saveRequestSnapshotsToDb,
  loadUploadSyncReportsFromDb,
  saveUploadSyncReportsToDb
} from '../utils/positionsStorage';
import {
  extractRequestSnapshot,
  getPositionRequestKey,
  hasSubstantiveRequest,
  reconcileIncomingPositionsWithRequests
} from '../utils/requestPersistence';
import {
  canPlanningHeadCancelRecruitmentPlan,
  canUserApproveOrAdvance,
  canUserRejectRecruitmentRequest,
  canUserSubmitOrApproveInModal,
  getAvailableApprovalAction,
  getBulkApprovalAction,
  getUserApprovalLevel,
  isAllowedRecruitmentPlanForApproval,
  isCompanyInScope,
  isSuperAdminUser,
  normalizeLegacyRequestStatus
} from '../utils/approvalWorkflow';
import {
  buildOrgUnitPositionCountMap,
  evaluateRecruitmentEligibility,
  getRestrictedPlanBlockMessage,
  isRestrictedRecruitmentPlan
} from '../utils/recruitmentEligibility';

export interface ActionNotice {
  id: number;
  type: 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

interface AppContextType {
  currentUser: User;
  users: User[];
  positions: Position[];
  visiblePositions: Position[];
  facetCounts: PositionFacetCounts;
  selectedCompanyTab: CompanyCode | 'ALL';
  setSelectedCompanyTab: (c: CompanyCode | 'ALL') => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  filterOccupancy: OccupancyStatus | 'ALL';
  setFilterOccupancy: (s: OccupancyStatus | 'ALL') => void;
  filterRecruitmentPlan: RecruitmentPlan | 'ALL';
  setFilterRecruitmentPlan: (p: RecruitmentPlan | 'ALL') => void;
  filterDegree: string | 'ALL';
  setFilterDegree: (d: string | 'ALL') => void;
  filterAlternativeDegree: string | 'ALL';
  setFilterAlternativeDegree: (d: string | 'ALL') => void;
  filterJobFamily: string | 'ALL';
  setFilterJobFamily: (f: string | 'ALL') => void;
  filterJobSubFamily: string | 'ALL';
  setFilterJobSubFamily: (sf: string | 'ALL') => void;
  filterJobLevel: string | 'ALL';
  setFilterJobLevel: (lvl: string | 'ALL') => void;
  resetJobClassificationFilters: () => void;
  filterRotational: string;
  setFilterRotational: (v: string) => void;
  filterProvince: string | 'ALL';
  setFilterProvince: (p: string | 'ALL') => void;
  filterRegion: string | 'ALL';
  setFilterRegion: (r: string | 'ALL') => void;
  filterGender: GenderRequirement | 'ALL';
  setFilterGender: (g: GenderRequirement | 'ALL') => void;
  filterGrade: string | 'ALL';
  setFilterGrade: (g: string | 'ALL') => void;
  filterBlockedStatus: 'ALL' | 'BLOCKED' | 'UNBLOCKED';
  setFilterBlockedStatus: (s: 'ALL' | 'BLOCKED' | 'UNBLOCKED') => void;
  filterRequestStatus: RequestStatus | 'ALL';
  setFilterRequestStatus: (s: RequestStatus | 'ALL') => void;
  filterPostTypes: string[];
  setFilterPostTypes: (types: string[]) => void;
  togglePostTypeFilter: (code: string) => void;
  resetPostTypeFilters: () => void;
  
  // 5-Level Company Hierarchy Filters
  filterManagement: string | 'ALL';
  setFilterManagement: (m: string | 'ALL') => void;
  filterOrganization: string | 'ALL';
  setFilterOrganization: (o: string | 'ALL') => void;
  filterSubOrganization: string | 'ALL';
  setFilterSubOrganization: (s: string | 'ALL') => void;
  filterLayer5: string | 'ALL';
  setFilterLayer5: (l: string | 'ALL') => void;
  resetHierarchyFilters: () => void;
  
  // User Switching (No password required)
  switchUser: (personnelCode: string) => void;

  // Actions
  submitRecruitmentRequest: (
    positionId: string, 
    data: {
      recruitmentPlan: RecruitmentPlan;
      recruitmentPlans?: RecruitmentPlan[];
      priority: RequestPriority;
      notes: string;
      proposedDegreeLevel?: DegreeLevel;
      proposedMajor?: string;
      proposedFieldOfStudy1?: string;
      proposedFieldOfStudyCode1?: string;
      proposedFieldOfStudy2?: string;
      proposedFieldOfStudyCode2?: string;
      proposedFieldOfStudy3?: string;
      proposedFieldOfStudyCode3?: string;
      serviceProvince?: string;
      serviceCity?: string;
      serviceCounty?: string;
      desiredGender?: GenderRequirement;
      resubmissionJustification?: string;
    }
  ) => void;
  saveInternalPlanSelection: (
    positionId: string,
    data: {
      recruitmentPlans: RecruitmentPlan[];
      priority?: RequestPriority;
      notes?: string;
    }
  ) => void;
  
  updatePosition: (positionId: string, updates: Partial<Position>) => void;
  addPosition: (newPos: Omit<Position, 'id' | 'history'>) => void;
  deletePosition: (positionId: string) => void;
  updateRequestStatus: (positionId: string, status: RequestStatus, note?: string) => void;
  bulkApproveAndSendRequests: (positionIds: string[], note?: string) => number;
  rejectRecruitmentRequest: (positionId: string, reason?: string) => void;
  requestRemovalFromRecruitmentNeed: (positionId: string, reason?: string) => void;
  removePositionFromRecruitmentPlans: (positionId: string, plansToRemove?: RecruitmentPlan[], reason?: string) => void;
  resetAllData: () => void;

  // Real Excel Data Mode
  isUsingRealData: boolean;
  organizationHierarchy: OrganizationHierarchyTree;
  pastRetirementRecords: PastRetirementRecord[];
  facilityStatsByKey: ImportedFacilityStatsMap;
  importRealData: (payload: {
    positions: Position[];
    pastRetirements?: PastRetirementRecord[];
    facilityStats?: ImportedFacilityStatsMap;
    mode: 'replace' | 'merge';
    scopedCompany?: CompanyCode;
    fileName?: string;
  }) => void;
  replacePastRetirements: (records: PastRetirementRecord[]) => void;
  clearPastRetirements: () => void;
  clearToEmptyRealMode: () => void;

  // Independent request archive & daily upload sync tracking
  requestSnapshots: SavedRequestSnapshot[];
  uploadSyncReports: UploadSyncReport[];
  lastUploadSyncReport: UploadSyncReport | null;
  dismissLastUploadSyncReport: () => void;
  resolveArchivedRequest: (key: string) => void;
  filterSyncChange: 'ALL' | 'ANY_CHANGED' | 'blocked_in_upload' | 'details_changed' | 'filled_after_request';
  setFilterSyncChange: (
    val: 'ALL' | 'ANY_CHANGED' | 'blocked_in_upload' | 'details_changed' | 'filled_after_request'
  ) => void;
  bulkImportRecruitmentRequests: (
    rows: ValidBulkRecruitmentRow[],
    options: { autoApproveStage1: boolean; fileName?: string }
  ) => { workflowImported: number; internalImported: number };

  // Active Modals
  requestModalPosition: Position | null;
  setRequestModalPosition: (pos: Position | null) => void;
  detailModalPosition: Position | null;
  setDetailModalPosition: (pos: Position | null) => void;
  editModalPosition: Position | null | 'NEW';
  setEditModalPosition: (pos: Position | null | 'NEW') => void;
  isExportModalOpen: boolean;
  setIsExportModalOpen: (open: boolean) => void;
  isManualRequestModalOpen: boolean;
  setIsManualRequestModalOpen: (open: boolean) => void;
  isImportModalOpen: boolean;
  setIsImportModalOpen: (open: boolean) => void;
  isBulkRequestImportModalOpen: boolean;
  setIsBulkRequestImportModalOpen: (open: boolean) => void;
  isAiAssistantOpen: boolean;
  setIsAiAssistantOpen: (open: boolean) => void;
  retirementDeferralEntries: RetirementDeferralEntry[];
  setRetirementDeferralEntries: (entries: RetirementDeferralEntry[]) => void;
  deferredPersonnelCodes: Set<string>;
  actionNotice: ActionNotice | null;
  dismissActionNotice: () => void;
  submissionControl: SubmissionControlSettings;
  updateSubmissionControl: (next: SubmissionControlSettings) => void;
  addUser: (user: User) => { ok: boolean; error?: string };
  updateUser: (originalPersonnelCode: string, updated: User) => { ok: boolean; error?: string };
  deleteUser: (personnelCode: string) => { ok: boolean; error?: string };
  resetUsersToDefault: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEY_POSITIONS = 'mop_positions_v6';
const LEGACY_STORAGE_KEY_POSITIONS = 'mop_positions_v5';
const STORAGE_KEY_USER = 'mop_active_user_v2';
const STORAGE_KEY_REAL_DATA_MODE = 'mop_real_data_mode_v1';
const STORAGE_KEY_PAST_RETIREMENTS = 'mop_past_retirements_v1';
const STORAGE_KEY_FACILITY_STATS = 'mop_facility_stats_v1';

const getInitialAlternativeDegree = (p: { degreeLevel?: string; positionNumber?: string; alternativeDegreeLevel?: string }): string => {
  if (p.alternativeDegreeLevel && p.alternativeDegreeLevel !== '') return p.alternativeDegreeLevel;
  const deg = p.degreeLevel || 'کارشناسی';
  if (deg === 'دکتری') return 'کارشناسی ارشد';
  if (deg === 'کارشناسی ارشد') {
    const num = parseInt((p.positionNumber || '0').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString()), 10) || 0;
    return num % 3 === 0 ? 'فاقد جایگزین' : 'کارشناسی';
  }
  if (deg === 'کارشناسی') {
    const num = parseInt((p.positionNumber || '0').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString()), 10) || 0;
    if (num % 4 === 0) return 'کارشناسی ارشد';
    if (num % 2 === 0) return 'کاردانی';
    return 'فاقد جایگزین';
  }
  if (deg === 'کاردانی') return 'دیپلم';
  return 'فاقد جایگزین';
};

const normalizePositionsDegrees = (
  items: Position[]
): { items: Position[]; changed: boolean; changedItems: Position[] } => {
  let changed = false;
  const changedItems: Position[] = [];
  const next = items.map(p => {
    const normBase = p.degreeLevel ? normalizeDegreeLevelForStats(p.degreeLevel) : p.degreeLevel;
    const normAlt = p.alternativeDegreeLevel
      ? normalizeDegreeLevelForStats(p.alternativeDegreeLevel)
      : p.alternativeDegreeLevel;
    const normOcc = p.occupantDegreeLevel
      ? (normalizeDegreeLevelForStats(p.occupantDegreeLevel) as DegreeLevel)
      : p.occupantDegreeLevel;
    const canonicalRot = p.rotationalSchedule
      ? normalizeRotationalType(p.rotationalSchedule)
      : null;
    const normRotSchedule = canonicalRot || p.rotationalSchedule;
    const normProvince = p.province ? normalizeIranProvince(p.province) : p.province;
    const normRegionName = p.regionName ? normalizeRegionName(p.regionName) : p.regionName;

    if (
      normBase !== p.degreeLevel ||
      normAlt !== p.alternativeDegreeLevel ||
      normOcc !== p.occupantDegreeLevel ||
      normRotSchedule !== p.rotationalSchedule ||
      normProvince !== p.province ||
      normRegionName !== p.regionName
    ) {
      changed = true;
      const updated: Position = {
        ...p,
        degreeLevel: normBase,
        alternativeDegreeLevel: normAlt,
        occupantDegreeLevel: normOcc,
        rotationalSchedule: normRotSchedule,
        province: normProvince,
        regionName: normRegionName
      };
      changedItems.push(updated);
      return updated;
    }
    return p;
  });
  return { items: changed ? next : items, changed, changedItems };
};

const LEGACY_EMPLOYMENT_DISTRIBUTION: EmploymentType[] = [
  'رسمی',
  'رسمی',
  'رسمی',
  'پیمانی',
  'کارگر (رسمی)',
  'قرارداد مدت معین',
  'قرارداد مدت معین',
  'قرارداد مدت موقت',
  'پیمانکاری'
];

const getInitialEmploymentType = (p: {
  occupancyStatus?: string;
  employmentType?: string;
  occupantName?: string;
  positionNumber?: string;
  id?: string;
}): EmploymentType | undefined => {
  if (p.occupancyStatus !== 'دارای شاغل') return undefined;
  if (p.employmentType && (EMPLOYMENT_TYPES as readonly string[]).includes(p.employmentType)) {
    return p.employmentType as EmploymentType;
  }
  const occName = p.occupantName || '';
  if (occName.includes('کارگر')) return 'کارگر (رسمی)';
  if (occName.includes('رسمی')) return 'رسمی';
  if (occName.includes('پیمانی')) return 'پیمانی';
  if (occName.includes('مدت موقت')) return 'قرارداد مدت موقت';
  if (occName.includes('مدت معین')) return 'قرارداد مدت معین';
  if (occName.includes('پیمانکاری')) return 'پیمانکاری';
  const seed = parseInt((p.positionNumber || p.id || '0').replace(/\D/g, '').slice(-4), 10) || 0;
  return LEGACY_EMPLOYMENT_DISTRIBUTION[seed % LEGACY_EMPLOYMENT_DISTRIBUTION.length];
};

const getInitialOccupantPersonalGrade = (p: {
  occupancyStatus?: string;
  employmentType?: string;
  occupantPersonalGrade?: string;
  grade?: string;
  positionNumber?: string;
  id?: string;
  occupantName?: string;
}): string | undefined => {
  if (p.occupancyStatus !== 'دارای شاغل') return undefined;
  const empType = getInitialEmploymentType(p);
  if (!hasPersonalGrade(empType)) return undefined;
  const validExisting = normalizePersonalGradeForEmployment(p.occupantPersonalGrade, empType);
  if (validExisting) return validExisting;
  const seed = parseInt((p.positionNumber || p.id || '0').replace(/\D/g, '').slice(-3), 10) || 0;
  if (empType === 'کارگر (رسمی)') {
    const posGrade = normalizePositionGrade(p.grade) || '06';
    const wIdx = WORKER_PERSONAL_GRADES.indexOf(posGrade as typeof WORKER_PERSONAL_GRADES[number]);
    const baseIdx = wIdx !== -1 ? wIdx : (seed % WORKER_PERSONAL_GRADES.length);
    const shift = (seed % 3) - 1;
    const targetIdx = Math.max(0, Math.min(WORKER_PERSONAL_GRADES.length - 1, baseIdx + shift));
    return WORKER_PERSONAL_GRADES[targetIdx];
  }
  const posGrade = normalizePositionGrade(p.grade) || '14';
  const idx = OIL_POSITION_GRADES.indexOf(posGrade as typeof OIL_POSITION_GRADES[number]);
  if (idx === -1) return posGrade;
  const shift = (seed % 3) - 1;
  const targetIdx = Math.max(0, Math.min(OIL_POSITION_GRADES.length - 1, idx + shift));
  return OIL_POSITION_GRADES[targetIdx];
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isUsingRealData, setIsUsingRealData] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_REAL_DATA_MODE) === 'true';
    } catch {
      return false;
    }
  });

  const [pastRetirementRecords, setPastRetirementRecords] = useState<PastRetirementRecord[]>(() => {
    try {
      const realMode = localStorage.getItem(STORAGE_KEY_REAL_DATA_MODE) === 'true';
      if (realMode) {
        return [];
      }
    } catch {
      // fallback
    }
    return PAST_RETIREMENT_RECORDS;
  });

  const [facilityStatsByKey, setFacilityStatsByKey] = useState<ImportedFacilityStatsMap>({});

  // Initial synchronous state (sample positions if not in real-data mode; real-data mode hydrates asynchronously from IndexedDB)
  const [positions, setPositions] = useState<Position[]>(() => {
    try {
      const realMode = localStorage.getItem(STORAGE_KEY_REAL_DATA_MODE) === 'true';
      if (realMode) {
        return [];
      }
    } catch {
      // fallback
    }
    return INITIAL_POSITIONS.map(p => {
      const fCode1 = getFieldCode(p.fieldOfStudyCode1) || getFieldCode(p.fieldOfStudy1);
      const fCode2 = getFieldCode(p.fieldOfStudyCode2) || getFieldCode(p.fieldOfStudy2);
      const fCode3 = getFieldCode(p.fieldOfStudyCode3) || getFieldCode(p.fieldOfStudy3);
      const propCode = getFieldCode(p.proposedMajorCode) || getFieldCode(p.proposedMajorPlanning);
      return {
        ...p,
        grade: normalizePositionGrade(p.grade) || '14',
        alternativeDegreeLevel: p.alternativeDegreeLevel || getInitialAlternativeDegree(p),
        fieldOfStudy1: fCode1 || p.fieldOfStudy1,
        fieldOfStudyCode1: fCode1,
        fieldOfStudy2: fCode2 || p.fieldOfStudy2,
        fieldOfStudyCode2: fCode2,
        fieldOfStudy3: fCode3 || p.fieldOfStudy3,
        fieldOfStudyCode3: fCode3,
        proposedMajorCode: propCode,
        jobFullCode: computeJobFullCode(p.jobFamilyCode, p.jobSubFamilyCode, p.jobLevelCode)
      };
    });
  });

  const isHydratedRef = useRef(false);
  const positionsRef = useRef<Position[]>(positions);
  positionsRef.current = positions;
  const [hierarchyVersion, setHierarchyVersion] = useState(0);
  const [retirementDeferralEntries, setRetirementDeferralEntries] = useState<RetirementDeferralEntry[]>([]);
  const deferredPersonnelCodes = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < retirementDeferralEntries.length; i += 1) {
      const key = normalizePersonnelCodeKey(retirementDeferralEntries[i].personnelCode);
      if (key) set.add(key);
    }
    return set;
  }, [retirementDeferralEntries]);
  const [requestSnapshots, setRequestSnapshots] = useState<SavedRequestSnapshot[]>([]);
  const requestSnapshotsRef = useRef<SavedRequestSnapshot[]>([]);
  const [uploadSyncReports, setUploadSyncReports] = useState<UploadSyncReport[]>([]);
  const [lastUploadSyncReport, setLastUploadSyncReport] = useState<UploadSyncReport | null>(null);
  const [users, setUsers] = useState<User[]>(() => loadUsersRegistry(INITIAL_USERS));
  const [submissionControl, setSubmissionControl] = useState<SubmissionControlSettings>(() =>
    loadSubmissionControlSettings()
  );

  const updateSubmissionControl = (next: SubmissionControlSettings) => {
    const stamped: SubmissionControlSettings = {
      ...next,
      updatedAt: getTodayPersianDate(),
      updatedByName: currentUser.name
    };
    setSubmissionControl(stamped);
    saveSubmissionControlSettings(stamped);
    recordUsageEvent({
      type: 'settings',
      label: 'به‌روزرسانی مهلت و قفل بارگذاری',
      section: 'submission_control',
      detail: stamped.isRequestSubmissionClosed
        ? 'بسته کردن ارسال درخواست جذب'
        : stamped.deadlineDate
        ? `مهلت ارسال تا ${stamped.deadlineDate}`
        : 'بازکردن ارسال درخواست جذب',
      user: currentUser
    });
    showActionNotice(
      'info',
      'تنظیمات مهلت و قفل بارگذاری ذخیره شد',
      stamped.isRequestSubmissionClosed
        ? 'ثبت و بارگذاری درخواست جذب جدید برای شرکت‌ها موقتاً بسته شد؛ بررسی کارتابل و خروجی بانک نیاز استخدامی همچنان باز است.'
        : 'محدودیت‌ها و مهلت‌های جدید بلافاصله اعمال شدند.'
    );
  };

  useEffect(() => {
    requestSnapshotsRef.current = requestSnapshots;
  }, [requestSnapshots]);

  const pendingDirtyPositionsRef = useRef<Map<string, Position>>(new Map());
  const dirtySaveTimerRef = useRef<number | undefined>(undefined);

  const enqueuePositionSave = (pos: Position) => {
    if (!isHydratedRef.current) return;
    pendingDirtyPositionsRef.current.set(pos.id, pos);
    if (dirtySaveTimerRef.current !== undefined) {
      window.clearTimeout(dirtySaveTimerRef.current);
    }
    dirtySaveTimerRef.current = window.setTimeout(() => {
      const batch = Array.from(pendingDirtyPositionsRef.current.values());
      pendingDirtyPositionsRef.current.clear();
      dirtySaveTimerRef.current = undefined;
      if (batch.length === 1) {
        void saveSinglePositionToDb(batch[0]);
      } else if (batch.length > 1) {
        void savePositionsBatchToDb(batch);
      }

      // Sync substantive request snapshots independently of the Excel positions file
      const nowPersian = getTodayPersianDate();
      let snapsChanged = false;
      const snapMap = new Map<string, SavedRequestSnapshot>();
      for (const s of requestSnapshotsRef.current) {
        snapMap.set(s.key, s);
      }
      for (const item of batch) {
        if (!hasSubstantiveRequest(item)) continue;
        const itemKey = getPositionRequestKey(item.company, item.positionNumber);
        const nextSnap = extractRequestSnapshot(
          item,
          nowPersian,
          'active',
          undefined,
          itemKey ? snapMap.get(itemKey) : undefined
        );
        if (nextSnap) {
          snapMap.set(nextSnap.key, nextSnap);
          snapsChanged = true;
        }
      }
      if (snapsChanged) {
        const nextList = Array.from(snapMap.values());
        requestSnapshotsRef.current = nextList;
        setRequestSnapshots(nextList);
        void saveRequestSnapshotsToDb(nextList);
      }
    }, 80);
  };

  useEffect(() => {
    return () => {
      if (dirtySaveTimerRef.current !== undefined) {
        window.clearTimeout(dirtySaveTimerRef.current);
      }
    };
  }, []);

  // Hydrate persisted positions/records from IndexedDB (with one-time migration from legacy localStorage)
  useEffect(() => {
    let cancelled = false;

    const hydrateFromStorage = async () => {
      const realMode = (() => {
        try {
          return localStorage.getItem(STORAGE_KEY_REAL_DATA_MODE) === 'true';
        } catch {
          return false;
        }
      })();

      const [dbResult, dbRetirements, dbFacilityStats, dbDeferrals, dbSnapshots, dbSyncReports] = await Promise.all([
        loadPositionsFromDbWithMeta(),
        loadPastRetirementsFromDb(),
        loadFacilityStatsFromDb(),
        loadDeferralEntriesFromDb(),
        loadRequestSnapshotsFromDb(),
        loadUploadSyncReportsFromDb()
      ]);

      if (cancelled) return;
      if (Array.isArray(dbDeferrals)) {
        setRetirementDeferralEntries(dbDeferrals);
      }
      if (Array.isArray(dbSnapshots)) {
        requestSnapshotsRef.current = dbSnapshots;
        setRequestSnapshots(dbSnapshots);
      }
      if (Array.isArray(dbSyncReports)) {
        setUploadSyncReports(dbSyncReports);
      }

      const dbPositions = dbResult.positions;
      if (Array.isArray(dbPositions)) {
        const normalizedDb = normalizePositionsDegrees(dbPositions);
        if (dbResult.fromLegacy) {
          void savePositionsToDb(normalizedDb.items);
        } else if (normalizedDb.changed && normalizedDb.changedItems.length > 0) {
          void savePositionsBatchToDb(normalizedDb.changedItems);
        }
        positionsRef.current = normalizedDb.items;
        setPositions(normalizedDb.items);
        setHierarchyVersion(v => v + 1);
      } else {
        // Migrate legacy localStorage data if present, then remove heavy keys from localStorage
        try {
          const savedV6 = localStorage.getItem(STORAGE_KEY_POSITIONS);
          const savedLegacy = !savedV6 ? localStorage.getItem(LEGACY_STORAGE_KEY_POSITIONS) : null;
          const rawSaved = savedV6 || savedLegacy;
          if (rawSaved) {
            const parsed = JSON.parse(rawSaved);
            if (Array.isArray(parsed)) {
              const rawMigrated = realMode
                ? (parsed as Position[])
                : parsed.filter((p: any) => isPositionInHierarchy(p));
              const migrated = normalizePositionsDegrees(rawMigrated as Position[]).items;
              if (!realMode && migrated.length > 0) {
                positionsRef.current = migrated;
                setPositions(migrated);
                setHierarchyVersion(v => v + 1);
                void savePositionsToDb(migrated);
              } else if (realMode) {
                positionsRef.current = migrated;
                setPositions(migrated);
                setHierarchyVersion(v => v + 1);
                void savePositionsToDb(migrated);
              }
            }
          }
          localStorage.removeItem(STORAGE_KEY_POSITIONS);
          localStorage.removeItem(LEGACY_STORAGE_KEY_POSITIONS);
        } catch {
          // ignore migration errors
        }
      }

      if (Array.isArray(dbRetirements)) {
        setPastRetirementRecords(dbRetirements);
      } else {
        try {
          const savedRet = localStorage.getItem(STORAGE_KEY_PAST_RETIREMENTS);
          if (savedRet) {
            const parsedRet = JSON.parse(savedRet);
            if (Array.isArray(parsedRet)) {
              setPastRetirementRecords(parsedRet);
              void savePastRetirementsToDb(parsedRet);
            }
          }
          localStorage.removeItem(STORAGE_KEY_PAST_RETIREMENTS);
        } catch {
          // ignore
        }
      }

      if (dbFacilityStats && typeof dbFacilityStats === 'object') {
        setFacilityStatsByKey(dbFacilityStats);
      } else {
        try {
          const savedFac = localStorage.getItem(STORAGE_KEY_FACILITY_STATS);
          if (savedFac) {
            const parsedFac = JSON.parse(savedFac);
            if (parsedFac && typeof parsedFac === 'object') {
              setFacilityStatsByKey(parsedFac);
              void saveFacilityStatsToDb(parsedFac);
            }
          }
          localStorage.removeItem(STORAGE_KEY_FACILITY_STATS);
        } catch {
          // ignore
        }
      }

      isHydratedRef.current = true;
    };

    void hydrateFromStorage();

    return () => {
      cancelled = true;
    };
  }, []);

  const [currentUser, setCurrentUser] = useState<User>(() => {
    const initialList = loadUsersRegistry(INITIAL_USERS);
    try {
      const savedCode = localStorage.getItem(STORAGE_KEY_USER);
      if (savedCode) {
        const match = initialList.find(u => u.personnelCode === savedCode);
        if (match) return match;
      }
    } catch {
      // fallback
    }
    return initialList.find(u => u.role === 'admin') || initialList[0];
  });

  // Filters
  const [selectedCompanyTab, setSelectedCompanyTab] = useState<CompanyCode | 'ALL'>('ALL');
  const [filterManagement, setFilterManagementState] = useState<string | 'ALL'>('ALL');
  const [filterOrganization, setFilterOrganizationState] = useState<string | 'ALL'>('ALL');
  const [filterSubOrganization, setFilterSubOrganizationState] = useState<string | 'ALL'>('ALL');
  const [filterLayer5, setFilterLayer5State] = useState<string | 'ALL'>('ALL');

  const setCompanyTab = (c: CompanyCode | 'ALL') => {
    setSelectedCompanyTab(c);
    setFilterManagementState('ALL');
    setFilterOrganizationState('ALL');
    setFilterSubOrganizationState('ALL');
    setFilterLayer5State('ALL');
  };

  const setFilterManagement = (m: string | 'ALL') => {
    setFilterManagementState(m);
    setFilterOrganizationState('ALL');
    setFilterSubOrganizationState('ALL');
    setFilterLayer5State('ALL');
  };

  const setFilterOrganization = (o: string | 'ALL') => {
    setFilterOrganizationState(o);
    setFilterSubOrganizationState('ALL');
    setFilterLayer5State('ALL');
  };

  const setFilterSubOrganization = (s: string | 'ALL') => {
    setFilterSubOrganizationState(s);
    setFilterLayer5State('ALL');
  };

  const setFilterLayer5 = (l: string | 'ALL') => {
    setFilterLayer5State(l);
  };

  const resetHierarchyFilters = () => {
    if (currentUser.role === 'manager' && currentUser.company && currentUser.company !== 'HQ') {
      setSelectedCompanyTab(currentUser.company);
    } else {
      setSelectedCompanyTab('ALL');
    }
    setFilterManagementState('ALL');
    setFilterOrganizationState('ALL');
    setFilterSubOrganizationState('ALL');
    setFilterLayer5State('ALL');
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [filterOccupancy, setFilterOccupancy] = useState<OccupancyStatus | 'ALL'>('ALL');
  const [filterRecruitmentPlan, setFilterRecruitmentPlan] = useState<RecruitmentPlan | 'ALL'>('ALL');
  const [filterDegree, setFilterDegree] = useState<string | 'ALL'>('ALL');
  const [filterAlternativeDegree, setFilterAlternativeDegree] = useState<string | 'ALL'>('ALL');
  
  // Job Classification filters (خانواده، زیرخانواده، سطح)
  const [filterJobFamily, setFilterJobFamilyState] = useState<string | 'ALL'>('ALL');
  const [filterJobSubFamily, setFilterJobSubFamilyState] = useState<string | 'ALL'>('ALL');
  const [filterJobLevel, setFilterJobLevelState] = useState<string | 'ALL'>('ALL');

  const setFilterJobFamily = (f: string | 'ALL') => {
    setFilterJobFamilyState(f);
    setFilterJobSubFamilyState('ALL');
    setFilterJobLevelState('ALL');
  };

  const setFilterJobSubFamily = (sf: string | 'ALL') => {
    setFilterJobSubFamilyState(sf);
    setFilterJobLevelState('ALL');
  };

  const setFilterJobLevel = (lvl: string | 'ALL') => {
    setFilterJobLevelState(lvl);
  };

  const resetJobClassificationFilters = () => {
    setFilterJobFamilyState('ALL');
    setFilterJobSubFamilyState('ALL');
    setFilterJobLevelState('ALL');
  };

  const [filterRotational, setFilterRotational] = useState<string>('ALL');
  const [filterProvince, setFilterProvince] = useState<string | 'ALL'>('ALL');
  const [filterRegion, setFilterRegion] = useState<string | 'ALL'>('ALL');
  const [filterGender, setFilterGender] = useState<GenderRequirement | 'ALL'>('ALL');
  const [filterGrade, setFilterGrade] = useState<string | 'ALL'>('ALL');
  const [filterBlockedStatus, setFilterBlockedStatus] = useState<'ALL' | 'BLOCKED' | 'UNBLOCKED'>('ALL');
  const [filterRequestStatus, setFilterRequestStatus] = useState<RequestStatus | 'ALL'>('ALL');
  const [filterPostTypes, setFilterPostTypes] = useState<string[]>([]);

  const togglePostTypeFilter = (code: string) => {
    setFilterPostTypes(prev => 
      prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]
    );
  };

  const resetPostTypeFilters = () => {
    setFilterPostTypes([]);
  };

  // Modals
  const [requestModalPosition, setRequestModalPosition] = useState<Position | null>(null);
  const [detailModalPosition, setDetailModalPosition] = useState<Position | null>(null);
  const [editModalPosition, setEditModalPosition] = useState<Position | null | 'NEW'>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isManualRequestModalOpen, setIsManualRequestModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isBulkRequestImportModalOpen, setIsBulkRequestImportModalOpen] = useState(false);
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState(false);
  const [filterSyncChange, setFilterSyncChange] = useState<
    'ALL' | 'ANY_CHANGED' | 'blocked_in_upload' | 'details_changed' | 'filled_after_request'
  >('ALL');

  // Pre-warm search token cache gently only for scoped managers (non-managers are already cached during filtering)
  useEffect(() => {
    if (currentUser.role !== 'manager') return;
    const snapshot = positionsRef.current;
    if (snapshot.length === 0) return;
    let cancelled = false;
    let index = 0;
    const CHUNK_SIZE = 400;
    let timerId: number | undefined;

    const processChunk = () => {
      if (cancelled) return;
      const end = Math.min(index + CHUNK_SIZE, snapshot.length);
      for (; index < end; index += 1) {
        getCachedPositionTokens(snapshot[index]);
      }
      if (index < snapshot.length) {
        timerId = window.setTimeout(processChunk, 16);
      }
    };

    timerId = window.setTimeout(processChunk, 16);
    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [hierarchyVersion, currentUser.role]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_REAL_DATA_MODE, String(isUsingRealData));
    } catch {
      // ignore storage errors
    }
  }, [isUsingRealData]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    if (isUsingRealData) {
      void savePastRetirementsToDb(pastRetirementRecords);
    } else {
      void clearPastRetirementsFromDb();
    }
  }, [isUsingRealData, pastRetirementRecords]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    void saveFacilityStatsToDb(facilityStatsByKey);
  }, [facilityStatsByKey]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_USER, currentUser.personnelCode);
    } catch {
      // ignore storage errors
    }
  }, [currentUser]);

  const switchUser = (personnelCode: string) => {
    const foundUser = users.find(u => u.personnelCode === personnelCode);
    if (!foundUser) return;
    setCurrentUser(foundUser);
    if (foundUser.role === 'manager' && foundUser.company && foundUser.company !== 'HQ') {
      setSelectedCompanyTab(foundUser.company);
    } else {
      setSelectedCompanyTab('ALL');
    }
  };

  const addUser = (newUser: User): { ok: boolean; error?: string } => {
    if (!isSuperAdminUser(currentUser)) {
      return { ok: false, error: 'فقط ادمین سامانه مجاز به افزودن کاربر جدید است.' };
    }
    const cleanCode = normalizePersonnelCode(newUser.personnelCode);
    if (!cleanCode) {
      return { ok: false, error: 'وارد کردن کد پرسنلی الزامی است.' };
    }
    if (!newUser.name.trim()) {
      return { ok: false, error: 'وارد کردن نام یا عنوان نمایشی کاربر الزامی است.' };
    }
    if (users.some(u => normalizePersonnelCode(u.personnelCode) === cleanCode)) {
      return { ok: false, error: 'این کد پرسنلی قبلاً برای کاربر دیگری ثبت شده است.' };
    }
    const sanitized: User = {
      ...newUser,
      personnelCode: cleanCode,
      name: newUser.name.trim(),
      title: (newUser.title || '').trim() || newUser.name.trim(),
      company: newUser.role === 'admin' ? undefined : (newUser.company || 'HQ'),
      approvalLevel: newUser.role === 'admin' ? 'deputy' : (newUser.approvalLevel || 'planning_head'),
      isSuperAdmin: newUser.role === 'admin' ? Boolean(newUser.isSuperAdmin) : false,
      phone: newUser.phone?.trim() || undefined,
      email: newUser.email?.trim() || undefined
    };
    const next = [...users, sanitized];
    setUsers(next);
    saveUsersRegistry(next);
    recordUsageEvent({
      type: 'settings',
      label: 'افزودن کاربر جدید',
      section: 'user_management',
      detail: `${sanitized.name} (${sanitized.personnelCode})`,
      user: currentUser
    });
    showActionNotice('info', 'کاربر جدید ثبت شد', `${sanitized.name} با موفقیت به فهرست کاربران اضافه شد.`);
    return { ok: true };
  };

  const updateUser = (
    originalPersonnelCode: string,
    updated: User
  ): { ok: boolean; error?: string } => {
    if (!isSuperAdminUser(currentUser)) {
      return { ok: false, error: 'فقط ادمین سامانه مجاز به ویرایش کاربران است.' };
    }
    const origCode = normalizePersonnelCode(originalPersonnelCode);
    const nextCode = normalizePersonnelCode(updated.personnelCode);
    if (!nextCode) {
      return { ok: false, error: 'کد پرسنلی نمی‌تواند خالی باشد.' };
    }
    if (!updated.name.trim()) {
      return { ok: false, error: 'نام یا عنوان نمایشی کاربر نمی‌تواند خالی باشد.' };
    }
    if (
      nextCode !== origCode &&
      users.some(u => normalizePersonnelCode(u.personnelCode) === nextCode)
    ) {
      return { ok: false, error: 'کد پرسنلی جدید قبلاً برای کاربر دیگری ثبت شده است.' };
    }
    const target = users.find(u => normalizePersonnelCode(u.personnelCode) === origCode);
    if (!target) {
      return { ok: false, error: 'کاربر مورد نظر یافت نشد.' };
    }
    const sanitized: User = {
      ...target,
      ...updated,
      personnelCode: nextCode,
      name: updated.name.trim(),
      title: (updated.title || '').trim() || updated.name.trim(),
      company: updated.role === 'admin' ? undefined : (updated.company || 'HQ'),
      approvalLevel: updated.role === 'admin' ? 'deputy' : (updated.approvalLevel || 'planning_head'),
      isSuperAdmin: updated.role === 'admin' ? Boolean(updated.isSuperAdmin) : false,
      phone: updated.phone?.trim() || undefined,
      email: updated.email?.trim() || undefined
    };

    const next = users.map(u =>
      normalizePersonnelCode(u.personnelCode) === origCode ? sanitized : u
    );
    if (!next.some(u => isSuperAdminUser(u))) {
      return { ok: false, error: 'حداقل یک کاربر با سطح دسترسی ادمین باید در سامانه باقی بماند.' };
    }

    setUsers(next);
    saveUsersRegistry(next);
    if (normalizePersonnelCode(currentUser.personnelCode) === origCode) {
      setCurrentUser(sanitized);
    }
    recordUsageEvent({
      type: 'settings',
      label: 'ویرایش اطلاعات کاربر',
      section: 'user_management',
      detail: `${sanitized.name} (${sanitized.personnelCode})`,
      user: currentUser
    });
    showActionNotice('info', 'اطلاعات کاربر به‌روزرسانی شد', `تغییرات ${sanitized.name} ذخیره و اعمال شد.`);
    return { ok: true };
  };

  const deleteUser = (personnelCode: string): { ok: boolean; error?: string } => {
    if (!isSuperAdminUser(currentUser)) {
      return { ok: false, error: 'فقط ادمین سامانه مجاز به حذف کاربران است.' };
    }
    const cleanCode = normalizePersonnelCode(personnelCode);
    if (normalizePersonnelCode(currentUser.personnelCode) === cleanCode) {
      return { ok: false, error: 'امکان حذف حساب کاربری فعال خودتان وجود ندارد.' };
    }
    const target = users.find(u => normalizePersonnelCode(u.personnelCode) === cleanCode);
    if (!target) {
      return { ok: false, error: 'کاربر مورد نظر یافت نشد.' };
    }
    const next = users.filter(u => normalizePersonnelCode(u.personnelCode) !== cleanCode);
    if (isSuperAdminUser(target) && !next.some(u => isSuperAdminUser(u))) {
      return { ok: false, error: 'حداقل یک کاربر ادمین باید در سامانه باقی بماند.' };
    }
    setUsers(next);
    saveUsersRegistry(next);
    recordUsageEvent({
      type: 'settings',
      label: 'حذف کاربر از سامانه',
      section: 'user_management',
      detail: `${target.name} (${target.personnelCode})`,
      user: currentUser
    });
    showActionNotice('warning', 'کاربر حذف شد', `${target.name} از فهرست کاربران سامانه حذف شد.`);
    return { ok: true };
  };

  const resetUsersToDefault = () => {
    if (!isSuperAdminUser(currentUser)) return;
    clearUsersRegistry();
    setUsers(INITIAL_USERS);
    const matchingCurrent = INITIAL_USERS.find(
      u => u.personnelCode === currentUser.personnelCode
    );
    if (matchingCurrent) {
      setCurrentUser(matchingCurrent);
    } else {
      const superAdmin = INITIAL_USERS.find(u => isSuperAdminUser(u)) || INITIAL_USERS[0];
      setCurrentUser(superAdmin);
    }
    recordUsageEvent({
      type: 'settings',
      label: 'بازنشانی کاربران به حالت پیش‌فرض',
      section: 'user_management',
      user: currentUser
    });
    showActionNotice('info', 'کاربران بازنشانی شدند', 'فهرست کاربران به تنظیمات پیش‌فرض سامانه بازگشت.');
  };

  // Synchronize company tab when switching to manager
  useEffect(() => {
    if (currentUser.role === 'manager' && currentUser.company) {
      setSelectedCompanyTab(currentUser.company === 'HQ' ? 'ALL' : currentUser.company);
    }
  }, [currentUser]);

  const organizationHierarchy = useMemo<OrganizationHierarchyTree>(() => {
    if (isUsingRealData) {
      return buildHierarchyTreeFromPositions(positionsRef.current);
    }
    return ORGANIZATION_HIERARCHY;
  }, [isUsingRealData, hierarchyVersion]);

  // Single-pass filter + leave-one-out facet counts across every filter dimension
  const { visiblePositions, facetCounts } = useMemo(() => {
    return computeFilteredPositionsAndFacets(positions, {
      scopedCompany: currentUser.role === 'manager' ? currentUser.company : undefined,
      selectedCompanyTab,
      filterManagement,
      filterOrganization,
      filterSubOrganization,
      filterLayer5,
      filterJobFamily,
      filterJobSubFamily,
      filterJobLevel,
      filterOccupancy,
      filterGrade,
      filterPostTypes,
      searchQuery,
      filterRequestStatus,
      filterBlockedStatus,
      filterGender,
      filterRecruitmentPlan,
      filterDegree,
      filterAlternativeDegree,
      filterRotational,
      filterProvince,
      filterRegion
    });
  }, [
    positions,
    currentUser.role,
    currentUser.company,
    selectedCompanyTab,
    filterManagement,
    filterOrganization,
    filterSubOrganization,
    filterLayer5,
    searchQuery,
    filterOccupancy,
    filterRecruitmentPlan,
    filterJobFamily,
    filterJobSubFamily,
    filterJobLevel,
    filterDegree,
    filterAlternativeDegree,
    filterRotational,
    filterProvince,
    filterRegion,
    filterGender,
    filterGrade,
    filterBlockedStatus,
    filterRequestStatus,
    filterPostTypes
  ]);

  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const dismissActionNotice = () => setActionNotice(null);

  const showActionNotice = (type: ActionNotice['type'], title: string, message: string) => {
    setActionNotice({ id: Date.now(), type, title, message });
  };

  // Actions
  const submitRecruitmentRequest = (
    positionId: string, 
    data: {
      recruitmentPlan: RecruitmentPlan;
      recruitmentPlans?: RecruitmentPlan[];
      priority: RequestPriority;
      notes: string;
      proposedDegreeLevel?: DegreeLevel;
      proposedMajor?: string;
      proposedFieldOfStudy1?: string;
      proposedFieldOfStudyCode1?: string;
      proposedFieldOfStudy2?: string;
      proposedFieldOfStudyCode2?: string;
      proposedFieldOfStudy3?: string;
      proposedFieldOfStudyCode3?: string;
      serviceProvince?: string;
      serviceCity?: string;
      serviceCounty?: string;
      desiredGender?: GenderRequirement;
      resubmissionJustification?: string;
    }
  ) => {
    const targetPos = positions.find(p => p.id === positionId);
    const isSuper = isSuperAdminUser(currentUser);
    if (targetPos && !isSuper) {
      const plansToCheck =
        data.recruitmentPlans && data.recruitmentPlans.length > 0
          ? data.recruitmentPlans
          : [data.recruitmentPlan];
      const orgUnitCounts = buildOrgUnitPositionCountMap(positions);
      const eligibility = evaluateRecruitmentEligibility(targetPos, orgUnitCounts);
      const blockMessage = getRestrictedPlanBlockMessage(eligibility, plansToCheck);
      if (blockMessage) {
        showActionNotice(
          'error',
          eligibility.heading || 'ثبت درخواست جذب مجاز نیست',
          blockMessage
        );
        return;
      }
    }

    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;
      if (!canUserSubmitOrApproveInModal(p, currentUser)) return p;

      const plansArray = data.recruitmentPlans && data.recruitmentPlans.length > 0 
        ? data.recruitmentPlans 
        : [data.recruitmentPlan];

      const actionText = plansArray.length > 1
        ? `ثبت درخواست جذب با شیوه‌های اولویت‌دار: ${plansArray.map((pl, idx) => `[اولویت ${toPersianDigits(idx + 1)}: ${pl}]`).join(' ')}`
        : `ثبت درخواست جذب با شیوه: «${data.recruitmentPlan}»`;

      const isNewOrRejected =
        p.requestStatus === 'بدون درخواست' ||
        p.requestStatus === 'عدم تائید' ||
        p.requestStatus === 'درخواست حذف از نیاز جذب';
      const isPlanningHeadSameCompany =
        getUserApprovalLevel(currentUser) === 'planning_head' &&
        isCompanyInScope(p.company, currentUser.company);
      const updatedForActionCheck: Position = {
        ...p,
        recruitmentPlan: plansArray[0],
        recruitmentPlans: plansArray
      };
      const isStage1PlanAllowed = isAllowedRecruitmentPlanForApproval(updatedForActionCheck);
      const isPlanningHeadAutoAdvance =
        isPlanningHeadSameCompany &&
        isStage1PlanAllowed &&
        (isNewOrRejected || p.requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی');
      const availableAction = !isNewOrRejected
        ? getAvailableApprovalAction(updatedForActionCheck, currentUser)
        : null;
      const isApprovalAdvance =
        availableAction !== null &&
        (p.requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی' ||
          p.requestStatus === 'تایید رئیس برنامه‌ریزی' ||
          p.requestStatus === 'تایید مدیر منابع انسانی');

      const nextStatus: RequestStatus = isPlanningHeadAutoAdvance
        ? 'تایید رئیس برنامه‌ریزی'
        : isNewOrRejected
        ? 'در انتظار تایید رئیس برنامه‌ریزی'
        : isApprovalAdvance && availableAction
        ? availableAction.nextStatus
        : p.requestStatus;

      const trimmedResubmission = (data.resubmissionJustification || '').trim();
      const isResubmissionAfterDeputy =
        (p.requestStatus === 'عدم تائید' ||
          p.requestStatus === 'در انتظار تایید رئیس برنامه‌ریزی') &&
        Boolean(p.wasRejectedByDeputy);
      const today = getTodayPersianDate();
      const companyLabel = COMPANIES[p.company]?.shortName || p.company;
      const provinceInfo = data.serviceProvince ? ` | استان محل خدمت: ${data.serviceProvince}` : '';
      const countyInfo = data.serviceCounty ? ` | شهرستان محل خدمت: ${data.serviceCounty}` : '';
      const cityInfo = !data.serviceCounty && data.serviceCity ? ` | شهر محل خدمت: ${data.serviceCity}` : '';
      const genderInfo = data.desiredGender ? ` | جنسیت مورد نظر: ${data.desiredGender}` : '';
      const resubmissionHistoryInfo =
        isResubmissionAfterDeputy && trimmedResubmission
          ? ` | توضیحات شروع مجدد پس از عدم تائید معاون: ${trimmedResubmission}`
          : '';
      const newHistoryItem = {
        date: today,
        userName: currentUser.name,
        action: isResubmissionAfterDeputy
          ? `شروع مجدد فرایند جذب پس از سابقه عدم تائید معاون (${actionText})`
          : isPlanningHeadAutoAdvance
          ? `تایید مرحله اول (رئیس برنامه‌ریزی شرکت) (${actionText})`
          : isApprovalAdvance && availableAction
          ? `${availableAction.historyAction} (${actionText})`
          : actionText,
        note: isPlanningHeadAutoAdvance
          ? `تایید توسط ${currentUser.name} و ارجاع به مرحله دوم (مدیر منابع انسانی ${companyLabel})${provinceInfo}${countyInfo}${cityInfo}${genderInfo}${resubmissionHistoryInfo} | اولویت عملیاتی: ${data.priority} - توضیحات: ${data.notes || 'بدون توضیح'}`
          : isApprovalAdvance && availableAction
          ? `${availableAction.historyNote}${provinceInfo}${countyInfo}${cityInfo}${genderInfo}${resubmissionHistoryInfo} | اولویت عملیاتی: ${data.priority} - توضیحات: ${data.notes || 'بدون توضیح'}`
          : `ارسال به مرحله اول روند تایید (رئیس برنامه‌ریزی ${companyLabel})${provinceInfo}${countyInfo}${cityInfo}${genderInfo}${resubmissionHistoryInfo} | اولویت عملیاتی: ${data.priority} - توضیحات: ${data.notes || 'بدون توضیح'}`
      };

      const prop1 = data.proposedFieldOfStudy1 || data.proposedMajor || p.proposedFieldOfStudy1 || p.proposedMajorPlanning;
      const propCode1 = data.proposedFieldOfStudyCode1 || p.proposedFieldOfStudyCode1 || p.proposedMajorCode;
      const prop2 = data.proposedFieldOfStudy2 !== undefined ? data.proposedFieldOfStudy2 : p.proposedFieldOfStudy2;
      const propCode2 = data.proposedFieldOfStudyCode2 !== undefined ? data.proposedFieldOfStudyCode2 : p.proposedFieldOfStudyCode2;
      const prop3 = data.proposedFieldOfStudy3 !== undefined ? data.proposedFieldOfStudy3 : p.proposedFieldOfStudy3;
      const propCode3 = data.proposedFieldOfStudyCode3 !== undefined ? data.proposedFieldOfStudyCode3 : p.proposedFieldOfStudyCode3;
      const isEliteRequest = plansArray.includes('جذب نخبگان');
      const minProposedDegrees: DegreeLevel[] = DEGREE_LEVELS.filter(
        d =>
          d !== 'زیر دیپلم' &&
          d !== 'دیپلم' &&
          (!isEliteRequest || d !== 'کاردانی')
      );
      const minFallbackDegree: DegreeLevel = isEliteRequest ? 'کارشناسی' : 'کاردانی';
      const propDegree: DegreeLevel | undefined =
        data.proposedDegreeLevel && minProposedDegrees.includes(data.proposedDegreeLevel)
          ? data.proposedDegreeLevel
          : (p.proposedDegreeLevel && minProposedDegrees.includes(p.proposedDegreeLevel)
              ? p.proposedDegreeLevel
              : undefined) ||
            (p.degreeLevel && minProposedDegrees.includes(p.degreeLevel as DegreeLevel)
              ? (p.degreeLevel as DegreeLevel)
              : p.degreeLevel || data.proposedDegreeLevel
                ? minFallbackDegree
                : undefined);

      const updatedPos: Position = {
        ...p,
        recruitmentPlan: plansArray[0],
        recruitmentPlans: plansArray,
        requestStatus: nextStatus,
        requestPriority: data.priority,
        requestDate: today,
        requestNotes: data.notes,
        removalRequestNotes: undefined,
        preRemovalRequestStatus: undefined,
        ...(isResubmissionAfterDeputy && trimmedResubmission
          ? {
              resubmissionJustification: trimmedResubmission,
              resubmissionDate: today,
              resubmissionByName: currentUser.name
            }
          : {}),
        requestedByPersonnelCode: currentUser.personnelCode,
        requestedByName: currentUser.name,
        serviceProvince: data.serviceProvince || p.serviceProvince,
        serviceCity: data.serviceCity || p.serviceCity,
        serviceCounty: data.serviceCounty || p.serviceCounty,
        desiredGender: data.desiredGender || p.desiredGender,
        proposedDegreeLevel: propDegree,
        proposedMajorPlanning: prop1,
        proposedMajorCode: propCode1,
        proposedFieldOfStudy1: prop1,
        proposedFieldOfStudyCode1: propCode1,
        proposedFieldOfStudy2: prop2,
        proposedFieldOfStudyCode2: propCode2,
        proposedFieldOfStudy3: prop3,
        proposedFieldOfStudyCode3: propCode3,
        history: [newHistoryItem, ...(p.history || [])]
      };
      enqueuePositionSave(updatedPos);
      return updatedPos;
    }));
  };

  const saveInternalPlanSelection = (
    positionId: string,
    data: {
      recruitmentPlans: RecruitmentPlan[];
      priority?: RequestPriority;
      notes?: string;
    }
  ) => {
    const targetPos = positions.find(p => p.id === positionId);
    if (!targetPos) return;

    if (targetPos.isOrgStructureBlocked) {
      showActionNotice(
        'error',
        'سمت بلوکه ساختار سازمانی',
        'این سمت در ساختار سازمانی به صورت «بلوکه» ثبت شده است و امکان ثبت برنامه برای آن وجود ندارد.'
      );
      return;
    }

    const internalPlans = data.recruitmentPlans.filter(
      pl => Boolean(pl) && !isRestrictedRecruitmentPlan(pl)
    );
    if (internalPlans.length === 0) {
      showActionNotice(
        'warning',
        'برنامه درون‌شرکتی انتخاب نشده است',
        'این بخش فقط برای ثبت برنامه‌های درون‌شرکتی خارج از چهار شیوه اصلی جذب در آرشیو کاربرد دارد.'
      );
      return;
    }

    const today = getTodayPersianDate();
    const plansLabel = internalPlans.join('، ');
    const newHistoryItem = {
      date: today,
      userName: currentUser.name,
      action: 'ثبت برنامه درون‌شرکتی در آرشیو (بدون ارسال به فرایند جذب)',
      note: `برنامه‌های ثبت‌شده: ${plansLabel}${
        data.notes?.trim() ? ` — توضیحات: ${data.notes.trim()}` : ''
      } | صرفاً جهت حفظ در آرشیو و مشاهده توسط مدیر منابع انسانی و معاون برنامه‌ریزی`
    };

    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;
      const updatedPos: Position = {
        ...p,
        recruitmentPlan: internalPlans[0],
        recruitmentPlans: internalPlans,
        // Keep workflow status unchanged so internal plans NEVER enter the 3-stage recruitment approval process
        requestStatus: p.requestStatus === 'بدون درخواست' ? 'بدون درخواست' : p.requestStatus,
        requestPriority: data.priority ?? p.requestPriority,
        requestDate: today,
        requestNotes: data.notes !== undefined ? data.notes : p.requestNotes,
        requestedByPersonnelCode: currentUser.personnelCode,
        requestedByName: currentUser.name,
        history: [newHistoryItem, ...(p.history || [])]
      };
      enqueuePositionSave(updatedPos);
      return updatedPos;
    }));

    showActionNotice(
      'info',
      'در آرشیو برنامه‌های درون‌شرکتی ذخیره شد',
      `برنامه «${plansLabel}» بدون ارسال به فرایند جذب در آرشیو ذخیره شد و با بارگذاری اطلاعات جدید حذف نخواهد شد. این مورد برای مدیر منابع انسانی و معاون برنامه‌ریزی قابل رویت است.`
    );
  };

  const updatePosition = (positionId: string, updates: Partial<Position>) => {
    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;
      const updated = {
        ...p,
        ...updates
      };
      if (updates.fieldOfStudy1 !== undefined) {
        const code1 = getFieldCode(updates.fieldOfStudy1) || updates.fieldOfStudyCode1 || '';
        updated.fieldOfStudyCode1 = code1;
        updated.fieldOfStudy1 = code1 || updates.fieldOfStudy1;
      }
      if (updates.fieldOfStudy2 !== undefined) {
        const code2 = getFieldCode(updates.fieldOfStudy2) || updates.fieldOfStudyCode2 || '';
        updated.fieldOfStudyCode2 = code2;
        updated.fieldOfStudy2 = code2 || updates.fieldOfStudy2;
      }
      if (updates.fieldOfStudy3 !== undefined) {
        const code3 = getFieldCode(updates.fieldOfStudy3) || updates.fieldOfStudyCode3 || '';
        updated.fieldOfStudyCode3 = code3;
        updated.fieldOfStudy3 = code3 || updates.fieldOfStudy3;
      }
      if (updates.proposedMajorPlanning !== undefined) {
        const propCode = getFieldCode(updates.proposedMajorPlanning) || updates.proposedMajorCode || '';
        updated.proposedMajorCode = propCode;
      }
      if (updates.grade !== undefined) {
        updated.grade = normalizePositionGrade(updates.grade) || (isUsingRealData ? '' : '14');
      }
      if (updated.occupancyStatus === 'دارای شاغل' && hasPersonalGrade(updated.employmentType)) {
        const allowed = getAllowedPersonalGrades(updated.employmentType);
        updated.occupantPersonalGrade = isUsingRealData
          ? normalizePersonalGradeForEmployment(updated.occupantPersonalGrade, updated.employmentType) || undefined
          : normalizePersonalGradeForEmployment(updated.occupantPersonalGrade, updated.employmentType) ||
            normalizePersonalGradeForEmployment(updated.grade, updated.employmentType) ||
            allowed[0];
      } else {
        updated.occupantPersonalGrade = undefined;
      }
      // Always guarantee 5-digit code is strictly computed from family, subfamily, and level
      updated.jobFullCode = computeJobFullCode(updated.jobFamilyCode, updated.jobSubFamilyCode, updated.jobLevelCode);
      enqueuePositionSave(updated);
      return updated;
    }));

    const hierarchyTouched =
      updates.company !== undefined ||
      updates.management !== undefined ||
      updates.managementCode !== undefined ||
      updates.organization !== undefined ||
      updates.organizationCode !== undefined ||
      updates.subOrganization !== undefined ||
      updates.subOrganizationCode !== undefined ||
      updates.layer5 !== undefined;
    if (hierarchyTouched) {
      setHierarchyVersion(v => v + 1);
    }
  };

  const addPosition = (newPosData: Omit<Position, 'id' | 'history'>) => {
    const plansToCheck = [
      ...(newPosData.recruitmentPlans || []),
      ...(newPosData.recruitmentPlan ? [newPosData.recruitmentPlan] : [])
    ];
    if (plansToCheck.length > 0 && newPosData.requestStatus !== 'بدون درخواست') {
      const orgUnitCounts = buildOrgUnitPositionCountMap(positions);
      const eligibility = evaluateRecruitmentEligibility(newPosData, orgUnitCounts, {
        isNewPosition: true
      });
      const blockMessage = getRestrictedPlanBlockMessage(eligibility, plansToCheck);
      if (blockMessage) {
        showActionNotice(
          'error',
          eligibility.heading || 'ثبت درخواست جذب مجاز نیست',
          blockMessage
        );
        return;
      }
    }

    const newId = `pos-${Date.now()}`;
    const code1 = getFieldCode(newPosData.fieldOfStudy1) || newPosData.fieldOfStudyCode1 || '';
    const code2 = getFieldCode(newPosData.fieldOfStudy2) || newPosData.fieldOfStudyCode2 || '';
    const code3 = getFieldCode(newPosData.fieldOfStudy3) || newPosData.fieldOfStudyCode3 || '';
    const propCode = getFieldCode(newPosData.proposedMajorPlanning) || newPosData.proposedMajorCode || '';
    const normalizedGrade = normalizePositionGrade(newPosData.grade) || (isUsingRealData ? '' : '14');

    const newPos: Position = {
      ...newPosData,
      id: newId,
      grade: normalizedGrade,
      occupantPersonalGrade: newPosData.occupancyStatus === 'دارای شاغل' && hasPersonalGrade(newPosData.employmentType)
        ? (isUsingRealData
            ? normalizePersonalGradeForEmployment(newPosData.occupantPersonalGrade, newPosData.employmentType) || undefined
            : normalizePersonalGradeForEmployment(newPosData.occupantPersonalGrade, newPosData.employmentType) ||
              normalizePersonalGradeForEmployment(normalizedGrade, newPosData.employmentType) ||
              getAllowedPersonalGrades(newPosData.employmentType)[0]
          )
        : undefined,
      fieldOfStudy1: code1 || newPosData.fieldOfStudy1,
      fieldOfStudyCode1: code1,
      fieldOfStudy2: code2 || newPosData.fieldOfStudy2,
      fieldOfStudyCode2: code2,
      fieldOfStudy3: code3 || newPosData.fieldOfStudy3,
      fieldOfStudyCode3: code3,
      proposedMajorCode: propCode,
      jobFullCode: computeJobFullCode(newPosData.jobFamilyCode, newPosData.jobSubFamilyCode, newPosData.jobLevelCode),
      history: [
        {
          date: getTodayPersianDate(),
          userName: currentUser.name,
          action: 'ایجاد سمت جدید در سامانه',
          note: `ثبت توسط ${currentUser.title}`
        }
      ]
    };
    enqueuePositionSave(newPos);
    setPositions(prev => [newPos, ...prev]);
    setHierarchyVersion(v => v + 1);
  };

  const deletePosition = (positionId: string) => {
    pendingDirtyPositionsRef.current.delete(positionId);
    void deleteSinglePositionFromDb(positionId);
    setPositions(prev => prev.filter(p => p.id !== positionId));
    setHierarchyVersion(v => v + 1);
  };

  const updateRequestStatus = (positionId: string, status: RequestStatus, note?: string) => {
    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;

      if (!canUserApproveOrAdvance(p, currentUser, status)) {
        return p;
      }

      const availableAction = getAvailableApprovalAction(p, currentUser);
      const isReturn = availableAction?.returnStatus === status;
      const actionLabel = isReturn
        ? (availableAction?.returnLabel || `عودت وضعیت به: «${status}»`)
        : (availableAction?.historyAction || `تغییر وضعیت به: «${status}»`);
      recordUsageEvent({
        type: 'workflow',
        label: actionLabel,
        section: 'positions',
        detail: `${p.title} (${p.positionNumber})`,
        user: currentUser
      });

      const trimmedNote = (note || '').trim();
      const today = getTodayPersianDate();
      const isRemovalApproved =
        p.requestStatus === 'درخواست حذف از نیاز جذب' && status === 'بدون درخواست';
      const isRemovalRejected =
        p.requestStatus === 'درخواست حذف از نیاز جذب' && isReturn;

      const historyNote = isRemovalApproved
        ? `درخواست حذف از نیاز جذب توسط ${currentUser.name} تائید شد؛ سمت از نیاز جذب خارج و به مرحله اول بازگردانده شد.${trimmedNote ? ` توضیح معاون: ${trimmedNote}` : ''}`
        : isRemovalRejected
        ? `درخواست حذف از نیاز جذب توسط ${currentUser.name} تائید نشد و سمت در نیاز جذب باقی ماند.${trimmedNote ? ` دلیل عدم تائید معاون: ${trimmedNote}` : ''}`
        : note || availableAction?.historyNote || undefined;

      const historyEntry = {
        date: today,
        userName: currentUser.name,
        action: actionLabel,
        note: historyNote
      };

      if (isRemovalApproved) {
        const nextPos: Position = {
          ...p,
          requestStatus: 'بدون درخواست',
          preRemovalRequestStatus: undefined,
          removalRequestNotes: undefined,
          removalRequestOutcome: 'approved',
          removalRequestReasonHistory: p.removalRequestNotes || p.removalRequestReasonHistory,
          removalDecisionNote: trimmedNote || undefined,
          removalDecisionDate: today,
          removalDecidedByName: currentUser.name,
          recruitmentPlan: null,
          recruitmentPlans: undefined,
          requestPriority: undefined,
          history: [historyEntry, ...(p.history || [])]
        };
        enqueuePositionSave(nextPos);
        return nextPos;
      }

      if (isRemovalRejected) {
        const nextPos: Position = {
          ...p,
          requestStatus: status,
          preRemovalRequestStatus: undefined,
          removalRequestNotes: undefined,
          removalRequestOutcome: 'rejected',
          removalRequestReasonHistory: p.removalRequestNotes || p.removalRequestReasonHistory,
          removalDecisionNote: trimmedNote || undefined,
          removalDecisionDate: today,
          removalDecidedByName: currentUser.name,
          history: [historyEntry, ...(p.history || [])]
        };
        enqueuePositionSave(nextPos);
        return nextPos;
      }

      const isDeputyReturnFromStage3 =
        getUserApprovalLevel(currentUser) === 'deputy' &&
        p.requestStatus === 'تایید مدیر منابع انسانی' &&
        isReturn;

      if (isDeputyReturnFromStage3) {
        const nextPos: Position = {
          ...p,
          requestStatus: 'در انتظار تایید رئیس برنامه‌ریزی',
          wasRejectedByDeputy: true,
          deputyRejectionReason: trimmedNote || p.deputyRejectionReason,
          deputyRejectionDate: today,
          deputyRejectedByName: currentUser.name,
          resubmissionJustification: undefined,
          resubmissionDate: undefined,
          resubmissionByName: undefined,
          history: [historyEntry, ...(p.history || [])]
        };
        enqueuePositionSave(nextPos);
        return nextPos;
      }

      const nextPos: Position = {
        ...p,
        requestStatus: status,
        history: [historyEntry, ...(p.history || [])]
      };
      enqueuePositionSave(nextPos);
      return nextPos;
    }));
  };

  const bulkApproveAndSendRequests = (positionIds: string[], note?: string): number => {
    const idSet = new Set(positionIds);
    if (idSet.size === 0) return 0;

    const trimmedNote = (note || '').trim();
    const today = getTodayPersianDate();
    let approvedCount = 0;

    setPositions(prev => prev.map(p => {
      if (!idSet.has(p.id)) return p;
      const action = getBulkApprovalAction(p, currentUser);
      if (!action) return p;

      approvedCount += 1;
      const historyEntry = {
        date: today,
        userName: currentUser.name,
        action: `${action.historyAction} (تائید و ارسال گروهی)`,
        note: trimmedNote
          ? `${action.historyNote} — توضیح گروهی: ${trimmedNote}`
          : action.historyNote
      };

      const nextPos: Position = {
        ...p,
        requestStatus: action.nextStatus,
        history: [historyEntry, ...(p.history || [])]
      };
      enqueuePositionSave(nextPos);
      return nextPos;
    }));

    return approvedCount;
  };

  const rejectRecruitmentRequest = (positionId: string, reason?: string) => {
    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;
      if (!canUserRejectRecruitmentRequest(p, currentUser)) return p;

      const isDeputyUser = getUserApprovalLevel(currentUser) === 'deputy';
      const trimmedReason = (reason || '').trim();
      const today = getTodayPersianDate();
      const historyEntry = {
        date: today,
        userName: currentUser.name,
        action: isDeputyUser
          ? 'عدم تائید درخواست جذب توسط معاون برنامه‌ریزی و بازگشت به مرحله اول'
          : 'عدم تائید درخواست جذب',
        note: isDeputyUser
          ? `فرایند به مرحله اول (رئیس برنامه‌ریزی) بازگردانده شد.${trimmedReason ? ` دلیل عدم تائید: ${trimmedReason}` : ''}`
          : trimmedReason
          ? `دلیل عدم تائید: ${trimmedReason}`
          : `ثبت عدم تائید توسط ${currentUser.name}`
      };

      const nextPos: Position = {
        ...p,
        requestStatus: isDeputyUser ? 'در انتظار تایید رئیس برنامه‌ریزی' : 'عدم تائید',
        requestNotes: isDeputyUser ? p.requestNotes : (trimmedReason || p.requestNotes),
        ...(isDeputyUser
          ? {
              wasRejectedByDeputy: true,
              deputyRejectionReason: trimmedReason || undefined,
              deputyRejectionDate: today,
              deputyRejectedByName: currentUser.name,
              resubmissionJustification: undefined,
              resubmissionDate: undefined,
              resubmissionByName: undefined
            }
          : {}),
        history: [historyEntry, ...(p.history || [])]
      };
      enqueuePositionSave(nextPos);
      return nextPos;
    }));
  };

  const requestRemovalFromRecruitmentNeed = (positionId: string, reason?: string) => {
    const isSuper = isSuperAdminUser(currentUser);
    if (!isSuper && getUserApprovalLevel(currentUser) !== 'planning_head') return;

    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;

      const isThreeStageApproved =
        p.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
        p.requestStatus === 'در حال اجرای فرایند جذب' ||
        p.requestStatus === 'تکمیل جذب';
      if (!isSuper && !isThreeStageApproved) return p;

      const trimmedReason = (reason || '').trim();
      const historyEntry = {
        date: getTodayPersianDate(),
        userName: currentUser.name,
        action: 'درخواست حذف از نیاز جذب',
        note: trimmedReason
          ? `درخواست حذف از نیاز جذب توسط ${currentUser.name} — دلیل: ${trimmedReason}`
          : `ثبت درخواست حذف از نیاز جذب توسط ${currentUser.name}`
      };

      const nextPos: Position = {
        ...p,
        preRemovalRequestStatus: p.requestStatus,
        requestStatus: 'درخواست حذف از نیاز جذب',
        requestDate: getTodayPersianDate(),
        removalRequestNotes: trimmedReason || undefined,
        history: [historyEntry, ...(p.history || [])]
      };
      enqueuePositionSave(nextPos);
      return nextPos;
    }));
  };

  const removePositionFromRecruitmentPlans = (
    positionId: string,
    plansToRemove?: RecruitmentPlan[],
    reason?: string
  ) => {
    setPositions(prev => prev.map(p => {
      if (p.id !== positionId) return p;
      if (!canPlanningHeadCancelRecruitmentPlan(p, currentUser)) return p;

      const existingPlans: RecruitmentPlan[] =
        p.recruitmentPlans && p.recruitmentPlans.length > 0
          ? Array.from(new Set(p.recruitmentPlans))
          : p.recruitmentPlan
          ? [p.recruitmentPlan]
          : [];

      if (existingPlans.length === 0) return p;

      const removeAll = !plansToRemove || plansToRemove.length === 0;
      const removedPlans = removeAll
        ? existingPlans
        : existingPlans.filter(pl => plansToRemove.includes(pl));

      if (removedPlans.length === 0) return p;

      const remainingPlans = removeAll
        ? []
        : existingPlans.filter(pl => !plansToRemove.includes(pl));

      const trimmedReason = (reason || '').trim();
      const removedLabel = removedPlans.join('، ');
      const historyEntry = {
        date: getTodayPersianDate(),
        userName: currentUser.name,
        action:
          remainingPlans.length === 0
            ? 'انصراف و حذف سمت از تمام شیوه‌های جذب'
            : `انصراف و حذف سمت از شیوه جذب: «${removedLabel}»`,
        note: trimmedReason
          ? `توسط ${currentUser.name} (قبل از مرحله موافقت معاون برنامه‌ریزی) — دلیل: ${trimmedReason}`
          : `توسط ${currentUser.name} (قبل از مرحله موافقت معاون برنامه‌ریزی) حذف شد.`
      };

      if (remainingPlans.length === 0) {
        const nextPos: Position = {
          ...p,
          recruitmentPlan: null,
          recruitmentPlans: undefined,
          requestStatus: 'بدون درخواست',
          requestPriority: undefined,
          preRemovalRequestStatus: undefined,
          removalRequestNotes: undefined,
          history: [historyEntry, ...(p.history || [])]
        };
        enqueuePositionSave(nextPos);
        return nextPos;
      }

      const nextPos: Position = {
        ...p,
        recruitmentPlan: remainingPlans[0],
        recruitmentPlans: remainingPlans,
        history: [historyEntry, ...(p.history || [])]
      };

      if (!isAllowedRecruitmentPlanForApproval(nextPos)) {
        nextPos.requestStatus = 'بدون درخواست';
        nextPos.preRemovalRequestStatus = undefined;
        nextPos.removalRequestNotes = undefined;
      }

      enqueuePositionSave(nextPos);
      return nextPos;
    }));
  };

  const dismissLastUploadSyncReport = () => setLastUploadSyncReport(null);

  const resolveArchivedRequest = (key: string) => {
    const nowPersian = getTodayPersianDate();
    const nextList = requestSnapshotsRef.current.map(s =>
      s.key === key
        ? {
            ...s,
            syncState: 'resolved' as const,
            syncNote: `توسط ${currentUser.name} در تاریخ ${nowPersian} تعیین‌تکلیف شد.`,
            lastSyncedAt: nowPersian
          }
        : s
    );
    requestSnapshotsRef.current = nextList;
    setRequestSnapshots(nextList);
    void saveRequestSnapshotsToDb(nextList);
  };

  const bulkImportRecruitmentRequests = (
    rows: ValidBulkRecruitmentRow[],
    options: { autoApproveStage1: boolean; fileName?: string }
  ): { workflowImported: number; internalImported: number } => {
    if (rows.length === 0) return { workflowImported: 0, internalImported: 0 };

    const rowByPosId = new Map<string, ValidBulkRecruitmentRow>();
    rows.forEach(r => rowByPosId.set(r.positionId, r));

    const today = getTodayPersianDate();
    const canAutoApproveStage1 =
      options.autoApproveStage1 && getUserApprovalLevel(currentUser) === 'planning_head';
    const fileLabel = options.fileName ? ` (${options.fileName})` : '';

    let workflowImported = 0;
    let internalImported = 0;
    const updatedBatch: Position[] = [];

    const nextPositions = positionsRef.current.map(p => {
      const row = rowByPosId.get(p.id);
      if (!row) return p;

      const companyLabel = COMPANIES[p.company]?.shortName || p.company;
      const plansText = row.recruitmentPlans.join('، ');

      if (row.recordKind === 'internal_plan') {
        internalImported += 1;
        const historyEntry = {
          date: today,
          userName: currentUser.name,
          action: `بارگذاری گروهی برنامه درون‌شرکتی از اکسل${fileLabel}`,
          note: `برنامه‌های ثبت‌شده: ${plansText}${
            row.notes ? ` — توضیحات: ${row.notes}` : ''
          } | خارج از فرایند جذب سه‌مرحله‌ای (ذخیره در آرشیو درون‌شرکتی)`
        };
        const updatedPos: Position = {
          ...p,
          recruitmentPlan: row.recruitmentPlans[0],
          recruitmentPlans: row.recruitmentPlans,
          requestStatus: p.requestStatus === 'بدون درخواست' ? 'بدون درخواست' : p.requestStatus,
          requestPriority: row.priority,
          requestDate: today,
          requestNotes: row.notes || p.requestNotes,
          requestedByPersonnelCode: currentUser.personnelCode,
          requestedByName: currentUser.name,
          history: [historyEntry, ...(p.history || [])]
        };
        updatedBatch.push(updatedPos);
        return updatedPos;
      }

      workflowImported += 1;
      const nextStatus: RequestStatus = canAutoApproveStage1
        ? 'تایید رئیس برنامه‌ریزی'
        : 'در انتظار تایید رئیس برنامه‌ریزی';
      const actionLabel = canAutoApproveStage1
        ? `بارگذاری گروهی از اکسل و تایید مرحله اول${fileLabel}`
        : `بارگذاری گروهی درخواست جذب از اکسل${fileLabel}`;
      const locationPart = row.serviceProvince
        ? ` | محل خدمت: ${row.serviceProvince}${row.serviceCity ? ` - ${row.serviceCity}` : ''}`
        : '';
      const genderPart = row.desiredGender ? ` | جنسیت: ${row.desiredGender}` : '';
      const historyEntry = {
        date: today,
        userName: currentUser.name,
        action: actionLabel,
        note: canAutoApproveStage1
          ? `ثبت و تایید مرحله اول توسط ${currentUser.name} و ارجاع به مدیر منابع انسانی ${companyLabel} | شیوه: ${plansText}${locationPart}${genderPart}${row.notes ? ` — توضیحات: ${row.notes}` : ''}`
          : `ثبت توسط ${currentUser.name} در وضعیت «در انتظار تایید رئیس برنامه‌ریزی» جهت بازبینی و ارسال گروهی | شیوه: ${plansText}${locationPart}${genderPart}${row.notes ? ` — توضیحات: ${row.notes}` : ''}`
      };

      const updatedPos: Position = {
        ...p,
        recruitmentPlan: row.recruitmentPlans[0],
        recruitmentPlans: row.recruitmentPlans,
        requestStatus: nextStatus,
        requestPriority: row.priority,
        requestDate: today,
        requestNotes: row.notes || p.requestNotes,
        removalRequestNotes: undefined,
        preRemovalRequestStatus: undefined,
        requestedByPersonnelCode: currentUser.personnelCode,
        requestedByName: currentUser.name,
        serviceProvince: row.serviceProvince || p.serviceProvince,
        serviceCity: row.serviceCity || p.serviceCity,
        desiredGender: row.desiredGender || p.desiredGender,
        proposedDegreeLevel: row.proposedDegreeLevel || p.proposedDegreeLevel,
        proposedMajorPlanning: row.proposedFieldOfStudy1 || p.proposedMajorPlanning,
        proposedMajorCode: row.proposedFieldOfStudyCode1 || p.proposedMajorCode,
        proposedFieldOfStudy1: row.proposedFieldOfStudy1 || p.proposedFieldOfStudy1,
        proposedFieldOfStudyCode1: row.proposedFieldOfStudyCode1 || p.proposedFieldOfStudyCode1,
        proposedFieldOfStudy2: row.proposedFieldOfStudy2 || p.proposedFieldOfStudy2,
        proposedFieldOfStudyCode2: row.proposedFieldOfStudyCode2 || p.proposedFieldOfStudyCode2,
        proposedFieldOfStudy3: row.proposedFieldOfStudy3 || p.proposedFieldOfStudy3,
        proposedFieldOfStudyCode3: row.proposedFieldOfStudyCode3 || p.proposedFieldOfStudyCode3,
        history: [historyEntry, ...(p.history || [])]
      };
      updatedBatch.push(updatedPos);
      return updatedPos;
    });

    if (updatedBatch.length > 0) {
      positionsRef.current = nextPositions;
      setPositions(nextPositions);
      void savePositionsBatchToDb(updatedBatch);

      const snapMap = new Map<string, SavedRequestSnapshot>();
      for (const s of requestSnapshotsRef.current) {
        snapMap.set(s.key, s);
      }
      for (const item of updatedBatch) {
        const itemKey = getPositionRequestKey(item.company, item.positionNumber);
        const snap = extractRequestSnapshot(
          item,
          today,
          'active',
          undefined,
          itemKey ? snapMap.get(itemKey) : undefined
        );
        if (snap) snapMap.set(snap.key, snap);
      }
      const nextSnaps = Array.from(snapMap.values());
      requestSnapshotsRef.current = nextSnaps;
      setRequestSnapshots(nextSnaps);
      void saveRequestSnapshotsToDb(nextSnaps);
    }

    const statusText = canAutoApproveStage1
      ? 'با وضعیت «تایید رئیس برنامه‌ریزی» مستقیم به کارتابل مدیر منابع انسانی ارسال شدند'
      : 'در وضعیت «در انتظار تایید رئیس برنامه‌ریزی» ذخیره شدند تا پس از بازبینی به‌صورت گروهی تایید و ارسال شوند';
    const parts: string[] = [];
    if (workflowImported > 0) {
      parts.push(`${toPersianDigits(workflowImported)} درخواست فرایند جذب ${statusText}`);
    }
    if (internalImported > 0) {
      parts.push(`${toPersianDigits(internalImported)} برنامه درون‌شرکتی در آرشیو ذخیره شد`);
    }
    showActionNotice('info', 'بارگذاری گروهی درخواست‌های جذب انجام شد', parts.join('؛ '));

    if (workflowImported > 0 || internalImported > 0) {
      recordUsageEvent({
        type: 'upload',
        label: 'بارگذاری گروهی درخواست جذب (اکسل)',
        section: 'positions',
        detail: `${workflowImported} فرایند جذب · ${internalImported} درون‌شرکتی`,
        user: currentUser
      });
    }
    return { workflowImported, internalImported };
  };

  const importRealData = (payload: {
    positions: Position[];
    pastRetirements?: PastRetirementRecord[];
    facilityStats?: ImportedFacilityStatsMap;
    mode: 'replace' | 'merge';
    scopedCompany?: CompanyCode;
    fileName?: string;
  }) => {
    setIsUsingRealData(true);
    recordUsageEvent({
      type: 'upload',
      label: 'بارگذاری اکسل روزانه ساختار و نیروی انسانی',
      section: 'positions',
      detail: `${payload.positions.length} سمت${payload.fileName ? ` · ${payload.fileName}` : ''}`,
      user: currentUser
    });

    const incomingPositions = normalizePositionsDegrees(payload.positions).items;
    pendingDirtyPositionsRef.current.clear();
    if (dirtySaveTimerRef.current !== undefined) {
      window.clearTimeout(dirtySaveTimerRef.current);
      dirtySaveTimerRef.current = undefined;
    }

    const nowPersian = getTodayPersianDate();
    const { reconciledPositions, nextSnapshots, syncReport } =
      reconcileIncomingPositionsWithRequests({
        incomingPositions,
        existingPositions: positionsRef.current,
        savedSnapshots: requestSnapshotsRef.current,
        mode: payload.mode,
        scopedCompany: payload.scopedCompany,
        fileName: payload.fileName,
        nowPersian
      });

    let nextPositions: Position[];
    if (payload.mode === 'replace') {
      if (payload.scopedCompany) {
        const others = isUsingRealData
          ? positionsRef.current.filter(p => !isCompanyInScope(p.company, payload.scopedCompany))
          : [];
        nextPositions = [...others, ...reconciledPositions];
      } else {
        nextPositions = reconciledPositions;
      }
    } else {
      const base = isUsingRealData ? [...positionsRef.current] : [];
      const byPosNumber = new Map<string, number>();
      base.forEach((p, idx) => {
        if (p.positionNumber) byPosNumber.set(`${p.company}::${p.positionNumber}`, idx);
      });
      reconciledPositions.forEach(newPos => {
        const mergeKey = `${newPos.company}::${newPos.positionNumber}`;
        if (newPos.positionNumber && byPosNumber.has(mergeKey)) {
          const existingIdx = byPosNumber.get(mergeKey)!;
          base[existingIdx] = { ...newPos, id: base[existingIdx].id };
        } else {
          base.push(newPos);
        }
      });
      nextPositions = base;
    }

    requestSnapshotsRef.current = nextSnapshots;
    setRequestSnapshots(nextSnapshots);
    void saveRequestSnapshotsToDb(nextSnapshots);

    setUploadSyncReports(prev => {
      const updated = [syncReport, ...prev].slice(0, 30);
      void saveUploadSyncReportsToDb(updated);
      return updated;
    });
    setLastUploadSyncReport(syncReport);

    positionsRef.current = nextPositions;
    setPositions(nextPositions);
    setHierarchyVersion(v => v + 1);
    void savePositionsToDb(nextPositions);

    if (payload.mode === 'replace') {
      if (payload.scopedCompany) {
        setPastRetirementRecords(prev => {
          const base = isUsingRealData
            ? prev.filter(r => !isCompanyInScope(r.company, payload.scopedCompany))
            : [];
          return [...base, ...(payload.pastRetirements || [])];
        });
        setFacilityStatsByKey(prev => {
          const next: ImportedFacilityStatsMap = {};
          if (isUsingRealData) {
            Object.entries(prev).forEach(([k, v]) => {
              const keyCompany = k.split('::')[0];
              if (!isCompanyInScope(keyCompany, payload.scopedCompany)) {
                next[k] = v;
              }
            });
          }
          return { ...next, ...(payload.facilityStats || {}) };
        });
      } else {
        setPastRetirementRecords(payload.pastRetirements || []);
        setFacilityStatsByKey(payload.facilityStats || {});
      }
    } else {
      if (payload.pastRetirements && payload.pastRetirements.length > 0) {
        setPastRetirementRecords(prev => [
          ...(isUsingRealData ? prev : []),
          ...payload.pastRetirements!
        ]);
      } else if (!isUsingRealData) {
        setPastRetirementRecords([]);
      }

      if (payload.facilityStats && Object.keys(payload.facilityStats).length > 0) {
        setFacilityStatsByKey(prev => ({
          ...(isUsingRealData ? prev : {}),
          ...payload.facilityStats!
        }));
      } else if (!isUsingRealData) {
        setFacilityStatsByKey({});
      }
    }

    if (currentUser.role !== 'manager') {
      setSelectedCompanyTab('ALL');
    }
    resetHierarchyFilters();
    resetJobClassificationFilters();
    setFilterGrade('ALL');
    setFilterBlockedStatus('ALL');
    setFilterRequestStatus('ALL');
    setFilterDegree('ALL');
    setFilterAlternativeDegree('ALL');
  };

  const replacePastRetirements = (records: PastRetirementRecord[]) => {
    setPastRetirementRecords(records);
    void savePastRetirementsToDb(records);
  };

  const clearPastRetirements = () => {
    setPastRetirementRecords([]);
    void clearPastRetirementsFromDb();
  };

  const clearToEmptyRealMode = () => {
    setIsUsingRealData(true);
    pendingDirtyPositionsRef.current.clear();
    if (dirtySaveTimerRef.current !== undefined) {
      window.clearTimeout(dirtySaveTimerRef.current);
      dirtySaveTimerRef.current = undefined;
    }
    positionsRef.current = [];
    setPositions([]);
    setHierarchyVersion(v => v + 1);
    setPastRetirementRecords([]);
    setFacilityStatsByKey({});
    void savePositionsToDb([]);
    void clearPastRetirementsFromDb();
    void clearFacilityStatsFromDb();
    resetHierarchyFilters();
    resetJobClassificationFilters();
    setFilterGrade('ALL');
    setFilterBlockedStatus('ALL');
    setFilterRequestStatus('ALL');
    setFilterDegree('ALL');
    setFilterAlternativeDegree('ALL');
  };

  const resetAllData = () => {
    setIsUsingRealData(false);
    pendingDirtyPositionsRef.current.clear();
    if (dirtySaveTimerRef.current !== undefined) {
      window.clearTimeout(dirtySaveTimerRef.current);
      dirtySaveTimerRef.current = undefined;
    }
    const nextPositions = INITIAL_POSITIONS.map(p => {
      const fCode1 = getFieldCode(p.fieldOfStudy1);
      const fCode2 = getFieldCode(p.fieldOfStudy2);
      const fCode3 = getFieldCode(p.fieldOfStudy3);
      const propCode = getFieldCode(p.proposedMajorPlanning);
      return {
        ...p,
        grade: normalizePositionGrade(p.grade) || '14',
        alternativeDegreeLevel: p.alternativeDegreeLevel || getInitialAlternativeDegree(p),
        fieldOfStudy1: fCode1 || p.fieldOfStudy1,
        fieldOfStudyCode1: fCode1,
        fieldOfStudy2: fCode2 || p.fieldOfStudy2,
        fieldOfStudyCode2: fCode2,
        fieldOfStudy3: fCode3 || p.fieldOfStudy3,
        fieldOfStudyCode3: fCode3,
        proposedMajorCode: propCode,
        jobFullCode: computeJobFullCode(p.jobFamilyCode, p.jobSubFamilyCode, p.jobLevelCode)
      };
    });
    positionsRef.current = nextPositions;
    setPositions(nextPositions);
    setHierarchyVersion(v => v + 1);
    setPastRetirementRecords(PAST_RETIREMENT_RECORDS);
    setFacilityStatsByKey({});
    void clearPositionsFromDb();
    void clearPastRetirementsFromDb();
    void clearFacilityStatsFromDb();
    try {
      localStorage.removeItem(STORAGE_KEY_POSITIONS);
      localStorage.removeItem(LEGACY_STORAGE_KEY_POSITIONS);
      localStorage.removeItem(STORAGE_KEY_REAL_DATA_MODE);
      localStorage.removeItem(STORAGE_KEY_PAST_RETIREMENTS);
      localStorage.removeItem(STORAGE_KEY_FACILITY_STATS);
    } catch {
      // ignore
    }
    resetHierarchyFilters();
    resetJobClassificationFilters();
    setFilterGrade('ALL');
    setFilterBlockedStatus('ALL');
    setFilterRequestStatus('ALL');
    setFilterDegree('ALL');
    setFilterAlternativeDegree('ALL');
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        users,
        positions,
        visiblePositions,
        facetCounts,
        isUsingRealData,
        organizationHierarchy,
        pastRetirementRecords,
        facilityStatsByKey,
        importRealData,
        replacePastRetirements,
        clearPastRetirements,
        clearToEmptyRealMode,
        requestSnapshots,
        uploadSyncReports,
        lastUploadSyncReport,
        dismissLastUploadSyncReport,
        resolveArchivedRequest,
        filterSyncChange,
        setFilterSyncChange,
        bulkImportRecruitmentRequests,
        selectedCompanyTab,
        setSelectedCompanyTab: setCompanyTab,
        filterManagement,
        setFilterManagement,
        filterOrganization,
        setFilterOrganization,
        filterSubOrganization,
        setFilterSubOrganization,
        filterLayer5,
        setFilterLayer5,
        resetHierarchyFilters,
        searchQuery,
        setSearchQuery,
        filterOccupancy,
        setFilterOccupancy,
        filterRecruitmentPlan,
        setFilterRecruitmentPlan,
        filterDegree,
        setFilterDegree,
        filterAlternativeDegree,
        setFilterAlternativeDegree,
        filterJobFamily,
        setFilterJobFamily,
        filterJobSubFamily,
        setFilterJobSubFamily,
        filterJobLevel,
        setFilterJobLevel,
        resetJobClassificationFilters,
        filterRotational,
        setFilterRotational,
        filterProvince,
        setFilterProvince,
        filterRegion,
        setFilterRegion,
        filterGender,
        setFilterGender,
        filterGrade,
        setFilterGrade,
        filterBlockedStatus,
        setFilterBlockedStatus,
        filterRequestStatus,
        setFilterRequestStatus,
        filterPostTypes,
        setFilterPostTypes,
        togglePostTypeFilter,
        resetPostTypeFilters,
        switchUser,
        submitRecruitmentRequest,
        saveInternalPlanSelection,
        updatePosition,
        addPosition,
        deletePosition,
        updateRequestStatus,
        bulkApproveAndSendRequests,
        rejectRecruitmentRequest,
        requestRemovalFromRecruitmentNeed,
        removePositionFromRecruitmentPlans,
        resetAllData,
        requestModalPosition,
        setRequestModalPosition,
        detailModalPosition,
        setDetailModalPosition,
        editModalPosition,
        setEditModalPosition,
        isExportModalOpen,
        setIsExportModalOpen,
        isManualRequestModalOpen,
        setIsManualRequestModalOpen,
        isImportModalOpen,
        setIsImportModalOpen,
        isBulkRequestImportModalOpen,
        setIsBulkRequestImportModalOpen,
        isAiAssistantOpen,
        setIsAiAssistantOpen,
        retirementDeferralEntries,
        setRetirementDeferralEntries,
        deferredPersonnelCodes,
        actionNotice,
        dismissActionNotice,
        submissionControl,
        updateSubmissionControl,
        addUser,
        updateUser,
        deleteUser,
        resetUsersToDefault
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
