import {
  ArchiveRecordKind,
  COMPANIES,
  CompanyCode,
  FrozenNeedBankData,
  Position,
  PositionHistory,
  RequestFieldChange,
  RequestStatus,
  RequestSyncState,
  SavedRequestSnapshot,
  UploadSyncReport
} from '../types';
import { toEnglishDigits } from './formatters';
import { isRestrictedRecruitmentPlan } from './recruitmentEligibility';
import { recordUsageDownload } from './usageAnalytics';

export function getPositionPlansList(
  pos: Pick<Position, 'recruitmentPlan' | 'recruitmentPlans'>
): string[] {
  if (pos.recruitmentPlans && pos.recruitmentPlans.length > 0) {
    return pos.recruitmentPlans.filter(Boolean);
  }
  return pos.recruitmentPlan ? [pos.recruitmentPlan] : [];
}

export function isInternalPlanOnly(
  pos: Pick<Position, 'recruitmentPlan' | 'recruitmentPlans' | 'requestStatus'>
): boolean {
  const plans = getPositionPlansList(pos);
  if (plans.length === 0) return false;
  if (pos.requestStatus !== 'بدون درخواست') return false;
  return !plans.some(p => isRestrictedRecruitmentPlan(p));
}

export function getSnapshotRecordKind(snap: SavedRequestSnapshot): ArchiveRecordKind {
  if (snap.recordKind === 'internal_plan' || snap.recordKind === 'recruitment_workflow') {
    return snap.recordKind;
  }
  return isInternalPlanOnly(snap) ? 'internal_plan' : 'recruitment_workflow';
}

export function getPositionRequestKey(company: CompanyCode, positionNumber?: string | null): string {
  const cleanNum = toEnglishDigits((positionNumber || '').trim()).replace(/\s+/g, '');
  if (!cleanNum) return '';
  return `${company}::${cleanNum}`;
}

export function hasSubstantiveRequest(pos: Position): boolean {
  if (pos.requestStatus && pos.requestStatus !== 'بدون درخواست') return true;
  if (getPositionPlansList(pos).length > 0) return true;
  if (pos.history && pos.history.length > 0) return true;
  if (pos.requestNotes && pos.requestNotes.trim()) return true;
  if (pos.requestedByPersonnelCode && pos.requestedByPersonnelCode.trim()) return true;
  if (pos.wasRejectedByDeputy) return true;
  if (pos.removalRequestOutcome) return true;
  if (pos.isOrgStructureBlocked) return true;
  return false;
}

export function isSnapshotInRecruitmentNeedBank(
  item: Pick<SavedRequestSnapshot, 'requestStatus' | 'preRemovalRequestStatus'>
): boolean {
  const isBankStatus = (status?: RequestStatus) =>
    status === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی' ||
    status === 'در حال اجرای فرایند جذب' ||
    status === 'تکمیل جذب';

  return (
    isBankStatus(item.requestStatus) ||
    (item.requestStatus === 'درخواست حذف از نیاز جذب' &&
      isBankStatus(item.preRemovalRequestStatus))
  );
}

function resolveDeputyApprovalMeta(
  history: PositionHistory[] | undefined,
  fallbackDate: string,
  fallbackName?: string
): { approvedAt: string; approvedByName?: string } {
  const match = (history || []).find(
    h =>
      h.action.includes('تایید نهایی معاون') ||
      h.action.includes('ثبت در بانک نیاز استخدامی')
  );
  return {
    approvedAt: match?.date || fallbackDate,
    approvedByName: match?.userName || fallbackName
  };
}

function buildFrozenNeedBankDataFromPosition(
  pos: Position,
  nowPersian: string
): FrozenNeedBankData {
  const meta = resolveDeputyApprovalMeta(pos.history, nowPersian, pos.requestedByName);
  return {
    positionTitle: pos.title,
    department: pos.department,
    management: pos.management,
    jobFamilyName: pos.jobFamilyName,
    grade: pos.grade,
    province: pos.province,
    degreeLevel: pos.degreeLevel,
    postType: pos.postType,
    approvedAt: meta.approvedAt,
    approvedByName: meta.approvedByName
  };
}

function ensureBankFrozenData(
  snap: SavedRequestSnapshot,
  nowPersian: string
): FrozenNeedBankData | undefined {
  if (!isSnapshotInRecruitmentNeedBank(snap)) return snap.bankFrozenData;
  if (snap.bankFrozenData) return snap.bankFrozenData;
  const meta = resolveDeputyApprovalMeta(
    snap.history,
    snap.lastSavedAt || nowPersian,
    snap.requestedByName
  );
  return {
    positionTitle: snap.positionTitle,
    department: snap.department,
    management: snap.management,
    jobFamilyName: snap.jobFamilyName,
    grade: snap.grade,
    province: snap.province,
    degreeLevel: snap.degreeLevel,
    postType: snap.postType,
    approvedAt: meta.approvedAt,
    approvedByName: meta.approvedByName
  };
}

export function extractRequestSnapshot(
  pos: Position,
  nowPersian: string,
  syncState: RequestSyncState = 'active',
  syncNote?: string,
  existingSnap?: SavedRequestSnapshot
): SavedRequestSnapshot | null {
  const key = getPositionRequestKey(pos.company, pos.positionNumber);
  if (!key) return null;

  const recordKind: ArchiveRecordKind = isInternalPlanOnly(pos)
    ? 'internal_plan'
    : 'recruitment_workflow';

  const bankFrozenData = isSnapshotInRecruitmentNeedBank(pos)
    ? existingSnap?.bankFrozenData || buildFrozenNeedBankDataFromPosition(pos, nowPersian)
    : undefined;

  return {
    key,
    positionNumber: pos.positionNumber,
    company: pos.company,
    positionTitle: pos.title,
    department: pos.department,
    management: pos.management,
    jobFamilyName: pos.jobFamilyName,
    grade: pos.grade,
    province: pos.province,
    degreeLevel: pos.degreeLevel,
    postType: pos.postType,
    recordKind,
    bankFrozenData,
    requestStatus: pos.requestStatus,
    preRemovalRequestStatus: pos.preRemovalRequestStatus,
    removalRequestNotes: pos.removalRequestNotes,
    removalRequestOutcome: pos.removalRequestOutcome,
    removalRequestReasonHistory: pos.removalRequestReasonHistory,
    removalDecisionNote: pos.removalDecisionNote,
    removalDecisionDate: pos.removalDecisionDate,
    removalDecidedByName: pos.removalDecidedByName,
    wasRejectedByDeputy: pos.wasRejectedByDeputy,
    deputyRejectionReason: pos.deputyRejectionReason,
    deputyRejectionDate: pos.deputyRejectionDate,
    deputyRejectedByName: pos.deputyRejectedByName,
    resubmissionJustification: pos.resubmissionJustification,
    resubmissionDate: pos.resubmissionDate,
    resubmissionByName: pos.resubmissionByName,
    requestPriority: pos.requestPriority,
    requestDate: pos.requestDate,
    requestNotes: pos.requestNotes,
    requestedByPersonnelCode: pos.requestedByPersonnelCode,
    requestedByName: pos.requestedByName,
    recruitmentPlan: pos.recruitmentPlan,
    recruitmentPlans: pos.recruitmentPlans ? [...pos.recruitmentPlans] : undefined,
    desiredGender: pos.desiredGender,
    serviceProvince: pos.serviceProvince,
    serviceCity: pos.serviceCity,
    serviceCounty: pos.serviceCounty,
    proposedDegreeLevel: pos.proposedDegreeLevel,
    proposedMajorPlanning: pos.proposedMajorPlanning,
    proposedMajorCode: pos.proposedMajorCode,
    proposedFieldOfStudy1: pos.proposedFieldOfStudy1,
    proposedFieldOfStudyCode1: pos.proposedFieldOfStudyCode1,
    proposedFieldOfStudy2: pos.proposedFieldOfStudy2,
    proposedFieldOfStudyCode2: pos.proposedFieldOfStudyCode2,
    proposedFieldOfStudy3: pos.proposedFieldOfStudy3,
    proposedFieldOfStudyCode3: pos.proposedFieldOfStudyCode3,
    isOrgStructureBlocked: pos.isOrgStructureBlocked,
    history: pos.history ? [...pos.history] : [],
    syncState,
    syncNote,
    lastSavedAt: nowPersian,
    lastSyncedAt: nowPersian
  };
}

export function applyRequestSnapshotToPosition(
  incoming: Position,
  snap: SavedRequestSnapshot
): Position {
  return {
    ...incoming,
    requestStatus: snap.requestStatus,
    preRemovalRequestStatus: snap.preRemovalRequestStatus,
    removalRequestNotes: snap.removalRequestNotes,
    removalRequestOutcome: snap.removalRequestOutcome,
    removalRequestReasonHistory: snap.removalRequestReasonHistory,
    removalDecisionNote: snap.removalDecisionNote,
    removalDecisionDate: snap.removalDecisionDate,
    removalDecidedByName: snap.removalDecidedByName,
    wasRejectedByDeputy: snap.wasRejectedByDeputy,
    deputyRejectionReason: snap.deputyRejectionReason,
    deputyRejectionDate: snap.deputyRejectionDate,
    deputyRejectedByName: snap.deputyRejectedByName,
    resubmissionJustification: snap.resubmissionJustification,
    resubmissionDate: snap.resubmissionDate,
    resubmissionByName: snap.resubmissionByName,
    requestPriority: snap.requestPriority,
    requestDate: snap.requestDate,
    requestNotes: snap.requestNotes,
    requestedByPersonnelCode: snap.requestedByPersonnelCode,
    requestedByName: snap.requestedByName,
    recruitmentPlan: snap.recruitmentPlan ?? incoming.recruitmentPlan,
    recruitmentPlans: snap.recruitmentPlans ?? incoming.recruitmentPlans,
    desiredGender: snap.desiredGender ?? incoming.desiredGender,
    serviceProvince: snap.serviceProvince ?? incoming.serviceProvince,
    serviceCity: snap.serviceCity ?? incoming.serviceCity,
    serviceCounty: snap.serviceCounty ?? incoming.serviceCounty,
    proposedDegreeLevel: snap.proposedDegreeLevel ?? incoming.proposedDegreeLevel,
    proposedMajorPlanning: snap.proposedMajorPlanning ?? incoming.proposedMajorPlanning,
    proposedMajorCode: snap.proposedMajorCode ?? incoming.proposedMajorCode,
    proposedFieldOfStudy1: snap.proposedFieldOfStudy1 ?? incoming.proposedFieldOfStudy1,
    proposedFieldOfStudyCode1: snap.proposedFieldOfStudyCode1 ?? incoming.proposedFieldOfStudyCode1,
    proposedFieldOfStudy2: snap.proposedFieldOfStudy2 ?? incoming.proposedFieldOfStudy2,
    proposedFieldOfStudyCode2: snap.proposedFieldOfStudyCode2 ?? incoming.proposedFieldOfStudyCode2,
    proposedFieldOfStudy3: snap.proposedFieldOfStudy3 ?? incoming.proposedFieldOfStudy3,
    proposedFieldOfStudyCode3: snap.proposedFieldOfStudyCode3 ?? incoming.proposedFieldOfStudyCode3,
    isOrgStructureBlocked:
      incoming.isOrgStructureBlocked !== undefined
        ? incoming.isOrgStructureBlocked
        : snap.isOrgStructureBlocked,
    history: snap.history && snap.history.length > 0 ? [...snap.history] : incoming.history
  };
}

function normalizeDiffValue(val?: string | null): string {
  return String(val ?? '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectPositionFieldChanges(
  snap: SavedRequestSnapshot,
  incoming: Position
): RequestFieldChange[] {
  const fields: { field: string; label: string; before?: string; after?: string }[] = [
    { field: 'title', label: 'عنوان سمت', before: snap.positionTitle, after: incoming.title },
    { field: 'grade', label: 'پایه سمت', before: snap.grade, after: incoming.grade },
    { field: 'management', label: 'مدیریت / واحد', before: snap.management, after: incoming.management },
    { field: 'department', label: 'واحد سازمانی', before: snap.department, after: incoming.department },
    { field: 'province', label: 'استان محل خدمت', before: snap.province, after: incoming.province },
    { field: 'degreeLevel', label: 'مقطع مبنا', before: snap.degreeLevel, after: incoming.degreeLevel },
    { field: 'postType', label: 'کد نوع سمت', before: snap.postType, after: incoming.postType }
  ];

  const changes: RequestFieldChange[] = [];
  for (const item of fields) {
    const beforeRaw = normalizeDiffValue(item.before);
    const afterRaw = normalizeDiffValue(item.after);
    if (!beforeRaw && !afterRaw) continue;
    // Skip comparing optional snapshot fields missing on legacy snapshots created before diff tracking
    if (
      !beforeRaw &&
      (item.field === 'province' || item.field === 'degreeLevel' || item.field === 'postType')
    ) {
      continue;
    }
    if (beforeRaw !== afterRaw) {
      changes.push({
        field: item.field,
        label: item.label,
        before: beforeRaw || 'خالی',
        after: afterRaw || 'خالی'
      });
    }
  }
  return changes;
}

export function reconcileIncomingPositionsWithRequests(params: {
  incomingPositions: Position[];
  existingPositions: Position[];
  savedSnapshots: SavedRequestSnapshot[];
  mode: 'replace' | 'merge';
  scopedCompany?: CompanyCode;
  fileName?: string;
  nowPersian: string;
}): {
  reconciledPositions: Position[];
  nextSnapshots: SavedRequestSnapshot[];
  syncReport: UploadSyncReport;
} {
  const {
    incomingPositions,
    existingPositions,
    savedSnapshots,
    mode,
    scopedCompany,
    fileName,
    nowPersian
  } = params;

  // Build authoritative map combining saved snapshots + live existing positions requests
  const snapshotMap = new Map<string, SavedRequestSnapshot>();
  for (const snap of savedSnapshots) {
    if (snap && snap.key) {
      snapshotMap.set(snap.key, snap);
    }
  }
  for (const pos of existingPositions) {
    if (!hasSubstantiveRequest(pos)) continue;
    const existingKey = getPositionRequestKey(pos.company, pos.positionNumber);
    const snap = extractRequestSnapshot(
      pos,
      nowPersian,
      'active',
      undefined,
      existingKey ? snapshotMap.get(existingKey) : undefined
    );
    if (snap) {
      snapshotMap.set(snap.key, snap);
    }
  }

  const incomingKeys = new Set<string>();
  let preservedCount = 0;
  let filledAfterRequestCount = 0;
  let blockedInUploadCount = 0;
  let detailsChangedCount = 0;

  const reconciledPositions = incomingPositions.map(incoming => {
    const key = getPositionRequestKey(incoming.company, incoming.positionNumber);
    if (!key) return incoming;
    incomingKeys.add(key);

    const existingSnap = snapshotMap.get(key);
    if (!existingSnap) return incoming;

    const isActiveRequest =
      existingSnap.requestStatus !== 'بدون درخواست' &&
      existingSnap.syncState !== 'resolved';
    const isActiveInternalPlan =
      getSnapshotRecordKind(existingSnap) === 'internal_plan' &&
      getPositionPlansList(existingSnap).length > 0 &&
      existingSnap.syncState !== 'resolved';
    const isPreservableRecord = isActiveRequest || isActiveInternalPlan;

    const frozenForExisting = ensureBankFrozenData(existingSnap, nowPersian);

    // If position is still vacant (or request was not active / only org block/history): restore full workflow state or internal plan
    if (incoming.occupancyStatus !== 'دارای شاغل') {
      const restored = applyRequestSnapshotToPosition(incoming, existingSnap);
      const changedFields = isPreservableRecord
        ? detectPositionFieldChanges(existingSnap, incoming)
        : [];
      const becameBlocked =
        isPreservableRecord &&
        !existingSnap.isOrgStructureBlocked &&
        Boolean(incoming.isOrgStructureBlocked);

      if (becameBlocked) {
        blockedInUploadCount += 1;
        const changesText =
          changedFields.length > 0
            ? ` | تغییرات هم‌زمان: ${changedFields.map(c => `${c.label} (${c.before} ← ${c.after})`).join('، ')}`
            : '';
        const blockNote = `سمت در به‌روزرسانی روزانه (${nowPersian}) در ساختار سازمانی به حالت «بلوکه» درآمده است؛ سوابق درخواست حفظ شد.${changesText}`;
        const nextHistory: PositionHistory[] = [
          {
            date: nowPersian,
            userName: 'سامانه همگام‌سازی روزانه',
            action: 'بلوکه شدن سمت در اکسل جدید',
            note: blockNote
          },
          ...(restored.history || [])
        ];
        snapshotMap.set(key, {
          ...existingSnap,
          positionTitle: incoming.title,
          department: incoming.department,
          management: incoming.management,
          jobFamilyName: incoming.jobFamilyName,
          grade: incoming.grade,
          province: incoming.province,
          degreeLevel: incoming.degreeLevel,
          postType: incoming.postType,
          isOrgStructureBlocked: true,
          recordKind: getSnapshotRecordKind(existingSnap),
          bankFrozenData: frozenForExisting,
          history: nextHistory,
          syncState: 'blocked_in_upload',
          syncNote: blockNote,
          changedFields: changedFields.length > 0 ? changedFields : undefined,
          lastSyncedAt: nowPersian
        });
        return {
          ...restored,
          isOrgStructureBlocked: true,
          history: nextHistory
        };
      }

      if (changedFields.length > 0) {
        detailsChangedCount += 1;
        const summaryText = changedFields
          .map(c => `${c.label}: «${c.before}» ← «${c.after}»`)
          .join(' | ');
        const changeNote = `مشخصات سمت در به‌روزرسانی روزانه (${nowPersian}) تغییر کرده است (${summaryText})؛ درخواست حفظ شده است.`;
        const nextHistory: PositionHistory[] = [
          {
            date: nowPersian,
            userName: 'سامانه همگام‌سازی روزانه',
            action: 'تغییر مشخصات سمت در اکسل جدید',
            note: changeNote
          },
          ...(restored.history || [])
        ];
        snapshotMap.set(key, {
          ...existingSnap,
          positionTitle: incoming.title,
          department: incoming.department,
          management: incoming.management,
          jobFamilyName: incoming.jobFamilyName,
          grade: incoming.grade,
          province: incoming.province,
          degreeLevel: incoming.degreeLevel,
          postType: incoming.postType,
          isOrgStructureBlocked: Boolean(incoming.isOrgStructureBlocked),
          recordKind: getSnapshotRecordKind(existingSnap),
          bankFrozenData: frozenForExisting,
          history: nextHistory,
          syncState: 'details_changed',
          syncNote: changeNote,
          changedFields,
          lastSyncedAt: nowPersian
        });
        return {
          ...restored,
          history: nextHistory
        };
      }

      if (isPreservableRecord) {
        preservedCount += 1;
      }
      snapshotMap.set(key, {
        ...existingSnap,
        positionTitle: incoming.title,
        department: incoming.department,
        management: incoming.management,
        jobFamilyName: incoming.jobFamilyName,
        grade: incoming.grade,
        province: incoming.province ?? existingSnap.province,
        degreeLevel: incoming.degreeLevel ?? existingSnap.degreeLevel,
        postType: incoming.postType ?? existingSnap.postType,
        isOrgStructureBlocked:
          incoming.isOrgStructureBlocked !== undefined
            ? incoming.isOrgStructureBlocked
            : existingSnap.isOrgStructureBlocked,
        recordKind: getSnapshotRecordKind(existingSnap),
        bankFrozenData: frozenForExisting,
        syncState: existingSnap.syncState === 'resolved' ? 'resolved' : 'active',
        changedFields: undefined,
        syncNote: isActiveInternalPlan
          ? 'برنامه درون‌شرکتی از پیش تعیین‌شده پس از به‌روزرسانی روزانه به‌صورت خودکار حفظ و بازگردانی شد.'
          : isActiveRequest
          ? 'درخواست پس از به‌روزرسانی روزانه به‌صورت خودکار حفظ و بازگردانی شد.'
          : existingSnap.syncNote,
        lastSyncedAt: nowPersian
      });
      return restored;
    }

    // Incoming position is NOW OCCUPIED while having an active prior request or internal plan -> archive safely, never delete history
    if (isPreservableRecord) {
      filledAfterRequestCount += 1;
      const fillNote = isActiveInternalPlan
        ? `سمت در به‌روزرسانی روزانه (${nowPersian}) دارای شاغل${
            incoming.occupantName ? ` (${incoming.occupantName})` : ''
          } شده است؛ برنامه درون‌شرکتی از پیش تعیین‌شده در آرشیو حفظ شد.`
        : `سمت در به‌روزرسانی روزانه (${nowPersian}) دارای شاغل${
            incoming.occupantName ? ` (${incoming.occupantName})` : ''
          } شده است؛ سوابق درخواست قبلی در آرشیو حفظ شد.`;
      const nextHistory: PositionHistory[] = [
        {
          date: nowPersian,
          userName: 'سامانه همگام‌سازی روزانه',
          action: 'تغییر وضعیت به دارای شاغل در اکسل جدید',
          note: fillNote
        },
        ...(existingSnap.history || [])
      ];

      snapshotMap.set(key, {
        ...existingSnap,
        positionTitle: incoming.title,
        department: incoming.department,
        management: incoming.management,
        jobFamilyName: incoming.jobFamilyName,
        grade: incoming.grade,
        recordKind: getSnapshotRecordKind(existingSnap),
        bankFrozenData: frozenForExisting,
        history: nextHistory,
        syncState: 'filled_after_request',
        syncNote: fillNote,
        occupantNameAfterFill: incoming.occupantName,
        occupantCodeAfterFill: incoming.occupantPersonnelCode,
        lastSyncedAt: nowPersian
      });

      return {
        ...incoming,
        history: nextHistory
      };
    }

    // No active request, just preserve prior history if any
    return {
      ...incoming,
      history:
        existingSnap.history && existingSnap.history.length > 0
          ? [...existingSnap.history]
          : incoming.history
    };
  });

  // Check archived/existing requests and internal plans that are NOT present in the incoming Excel file
  let removedInUploadCount = 0;
  for (const [key, snap] of snapshotMap.entries()) {
    if (incomingKeys.has(key)) continue;
    // In merge mode, missing positions stay untouched in the dataset
    if (mode === 'merge') continue;
    // In scoped replace mode, only inspect positions belonging to the uploaded company
    if (scopedCompany && !(scopedCompany === 'HQ' ? snap.company === 'HQ' || snap.company === 'INDEP' : snap.company === scopedCompany)) continue;

    const isActiveSnapRequest =
      snap.requestStatus !== 'بدون درخواست' &&
      snap.syncState !== 'resolved';
    const isActiveSnapInternal =
      getSnapshotRecordKind(snap) === 'internal_plan' &&
      getPositionPlansList(snap).length > 0 &&
      snap.syncState !== 'resolved';

    if (isActiveSnapRequest || isActiveSnapInternal) {
      removedInUploadCount += 1;
      snapshotMap.set(key, {
        ...snap,
        recordKind: getSnapshotRecordKind(snap),
        bankFrozenData: ensureBankFrozenData(snap, nowPersian),
        syncState: 'removed_in_upload',
        syncNote: isActiveSnapInternal
          ? `این سمت در فایل به‌روزرسانی‌شده (${nowPersian}) یافت نشد؛ برنامه درون‌شرکتی در آرشیو حفظ شده است.`
          : `این سمت در فایل به‌روزرسانی‌شده (${nowPersian}) یافت نشد؛ درخواست در آرشیو حفظ شده است.`,
        lastSyncedAt: nowPersian
      });
    }
  }

  const nextSnapshots = Array.from(snapshotMap.values()).sort((a, b) =>
    (b.lastSyncedAt || b.lastSavedAt || '').localeCompare(a.lastSyncedAt || a.lastSavedAt || '')
  );

  const syncReport: UploadSyncReport = {
    id: `sync-${Date.now()}`,
    timestamp: nowPersian,
    fileName,
    mode,
    scopedCompany,
    totalIncoming: incomingPositions.length,
    preservedCount,
    filledAfterRequestCount,
    removedInUploadCount,
    blockedInUploadCount,
    detailsChangedCount,
    totalArchivedRequests: nextSnapshots.filter(
      s =>
        s.syncState === 'filled_after_request' ||
        s.syncState === 'removed_in_upload' ||
        s.syncState === 'blocked_in_upload' ||
        s.syncState === 'details_changed'
    ).length
  };

  return { reconciledPositions, nextSnapshots, syncReport };
}

export function exportRequestSnapshotsCsv(snapshots: SavedRequestSnapshot[]): void {
  const headers = [
    'نوع پرونده',
    'شماره سمت',
    'عنوان سمت',
    'شرکت',
    'مدیریت / واحد',
    'خانواده شغلی',
    'پایه',
    'برنامه / شیوه انتخاب‌شده',
    'وضعیت درخواست',
    'وضعیت همگام‌سازی',
    'اولویت',
    'تاریخ درخواست',
    'ثبت‌کننده',
    'کد پرسنلی ثبت‌کننده',
    'شاغل جدید (در صورت پر شدن)',
    'توضیحات درخواست',
    'یادداشت همگام‌سازی',
    'جزئیات تغییرات (قبلی ← جدید)',
    'آخرین ذخیره'
  ];

  const syncLabel = (state: RequestSyncState) => {
    switch (state) {
      case 'active':
        return 'فعال (حفظ‌شده)';
      case 'filled_after_request':
        return 'دارای شاغل در به‌روزرسانی';
      case 'removed_in_upload':
        return 'حذف‌شده از فایل جدید';
      case 'blocked_in_upload':
        return 'بلوکه شده در فایل جدید';
      case 'details_changed':
        return 'تغییر مشخصات در فایل جدید';
      case 'resolved':
        return 'تعیین‌تکلیف‌شده';
    }
  };

  const escapeCsv = (val?: string | null) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (str.includes(',') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = snapshots.map(s => {
    const isInternal = getSnapshotRecordKind(s) === 'internal_plan';
    const plansText = getPositionPlansList(s).join(' | ');
    const changesText = (s.changedFields || [])
      .map(c => `${c.label}: ${c.before} ← ${c.after}`)
      .join(' | ');
    return [
      isInternal ? 'برنامه درون‌شرکتی (بدون فرایند جذب)' : 'فرایند جذب (۴ شیوه اصلی)',
      s.positionNumber,
      s.positionTitle,
      COMPANIES[s.company]?.name || s.company,
      s.management || s.department || '',
      s.jobFamilyName || '',
      s.grade || '',
      plansText,
      isInternal ? 'آرشیو درون‌شرکتی (خارج از فرایند جذب)' : s.requestStatus,
      syncLabel(s.syncState),
      s.requestPriority || '',
      s.requestDate || '',
      s.requestedByName || '',
      s.requestedByPersonnelCode || '',
      s.occupantNameAfterFill || '',
      s.requestNotes || '',
      s.syncNote || '',
      changesText,
      s.lastSyncedAt || s.lastSavedAt || ''
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = `\uFEFF${headers.map(escapeCsv).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'آرشیو_و_سوابق_درخواست_ها.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  recordUsageDownload('خروجی اکسل/CSV آرشیو درخواست‌ها', `${snapshots.length} رکورد`);
}
