import * as XLSX from 'xlsx';
import {
  COMPANIES,
  CompanyCode,
  Position,
  PositionHistory,
  RequestFieldChange,
  RequestPriority,
  RequestStatus,
  RequestSyncState,
  SavedRequestSnapshot
} from '../types';
import { isPositionInRecruitmentNeedBank } from './approvalWorkflow';
import {
  getPositionPlansList,
  getPositionRequestKey,
  isSnapshotInRecruitmentNeedBank
} from './requestPersistence';
import {
  BULK_RECRUITMENT_TEMPLATE_COL_WIDTHS,
  BULK_RECRUITMENT_TEMPLATE_HEADERS
} from './bulkRecruitmentExcel';
import { recordUsageDownload } from './usageAnalytics';

export interface NeedBankRecord {
  key: string;
  positionNumber: string;
  company: CompanyCode;
  positionTitle: string;
  department?: string;
  management?: string;
  jobFamilyName?: string;
  grade?: string;
  province?: string;
  degreeLevel?: string;
  postType?: string;
  approvedAt: string;
  approvedByName?: string;
  requestStatus: RequestStatus;
  preRemovalRequestStatus?: RequestStatus;
  recruitmentPlans: string[];
  desiredGender?: string;
  serviceProvince?: string;
  serviceCity?: string;
  serviceCounty?: string;
  proposedDegreeLevel?: string;
  proposedFields: string[];
  requestPriority?: RequestPriority;
  requestDate?: string;
  requestedByName?: string;
  requestedByPersonnelCode?: string;
  requestNotes?: string;
  history: PositionHistory[];
  syncState: RequestSyncState;
  syncNote?: string;
  changedFields?: RequestFieldChange[];
  occupantNameAfterFill?: string;
  occupantCodeAfterFill?: string;
  lastSyncedAt?: string;
  isFrozenFromSnapshot: boolean;
  livePosition?: Position;
}

function resolveApprovedMeta(
  history: PositionHistory[] | undefined,
  fallbackDate?: string,
  fallbackName?: string
): { approvedAt: string; approvedByName?: string } {
  const match = (history || []).find(
    h =>
      h.action.includes('تایید نهایی معاون') ||
      h.action.includes('ثبت در بانک نیاز استخدامی')
  );
  return {
    approvedAt: match?.date || fallbackDate || '',
    approvedByName: match?.userName || fallbackName
  };
}

function collectProposedFields(item: {
  proposedMajorPlanning?: string;
  proposedFieldOfStudy1?: string;
  proposedFieldOfStudy2?: string;
  proposedFieldOfStudy3?: string;
}): string[] {
  const raw = [
    item.proposedFieldOfStudy1 || item.proposedMajorPlanning,
    item.proposedFieldOfStudy2,
    item.proposedFieldOfStudy3
  ]
    .map(v => (v || '').trim())
    .filter(Boolean);
  return Array.from(new Set(raw));
}

export function isSyncWarningState(state: RequestSyncState): boolean {
  return (
    state === 'filled_after_request' ||
    state === 'removed_in_upload' ||
    state === 'blocked_in_upload' ||
    state === 'details_changed'
  );
}

export function getSyncStateLabel(state: RequestSyncState): string {
  switch (state) {
    case 'active':
      return 'منطبق با اکسل روزانه';
    case 'filled_after_request':
      return 'دارای شاغل در اکسل جدید';
    case 'removed_in_upload':
      return 'حذف‌شده از اکسل جدید';
    case 'blocked_in_upload':
      return 'بلوکه در اکسل جدید';
    case 'details_changed':
      return 'تغییر مشخصات در اکسل جدید';
    case 'resolved':
      return 'تعیین‌تکلیف‌شده';
  }
}

export function getBankStatusShortLabel(status: RequestStatus): string {
  switch (status) {
    case 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی':
      return 'تایید نهایی معاون';
    case 'در حال اجرای فرایند جذب':
      return 'در حال اجرای جذب';
    case 'تکمیل جذب':
      return 'تکمیل جذب';
    case 'درخواست حذف از نیاز جذب':
      return 'درخواست حذف معلق';
    default:
      return status;
  }
}

export function buildRecruitmentNeedBankRecords(
  requestSnapshots: SavedRequestSnapshot[],
  positions: Position[]
): NeedBankRecord[] {
  const liveByKey = new Map<string, Position>();
  for (const pos of positions) {
    const key = getPositionRequestKey(pos.company, pos.positionNumber);
    if (key) liveByKey.set(key, pos);
  }

  const recordMap = new Map<string, NeedBankRecord>();

  // 1) Authoritative preserved snapshots (unaffected by daily Excel removals/occupancies/edits)
  for (const snap of requestSnapshots) {
    if (!snap || !snap.key) continue;
    if (!isSnapshotInRecruitmentNeedBank(snap)) continue;

    const frozen = snap.bankFrozenData;
    const meta = resolveApprovedMeta(
      snap.history,
      snap.lastSavedAt || snap.requestDate,
      snap.requestedByName
    );
    const livePos = liveByKey.get(snap.key);

    recordMap.set(snap.key, {
      key: snap.key,
      positionNumber: snap.positionNumber,
      company: snap.company,
      positionTitle: frozen?.positionTitle || snap.positionTitle,
      department: frozen?.department ?? snap.department,
      management: frozen?.management ?? snap.management,
      jobFamilyName: frozen?.jobFamilyName ?? snap.jobFamilyName,
      grade: frozen?.grade ?? snap.grade,
      province: frozen?.province ?? snap.province,
      degreeLevel: frozen?.degreeLevel ?? snap.degreeLevel,
      postType: frozen?.postType ?? snap.postType,
      approvedAt: frozen?.approvedAt || meta.approvedAt,
      approvedByName: frozen?.approvedByName || meta.approvedByName,
      requestStatus: snap.requestStatus,
      preRemovalRequestStatus: snap.preRemovalRequestStatus,
      recruitmentPlans: getPositionPlansList(snap),
      desiredGender: snap.desiredGender,
      serviceProvince: snap.serviceProvince,
      serviceCity: snap.serviceCity,
      serviceCounty: snap.serviceCounty,
      proposedDegreeLevel: snap.proposedDegreeLevel,
      proposedFields: collectProposedFields(snap),
      requestPriority: snap.requestPriority,
      requestDate: snap.requestDate,
      requestedByName: snap.requestedByName,
      requestedByPersonnelCode: snap.requestedByPersonnelCode,
      requestNotes: snap.requestNotes,
      history: snap.history ? [...snap.history] : [],
      syncState: snap.syncState,
      syncNote: snap.syncNote,
      changedFields: snap.changedFields,
      occupantNameAfterFill: snap.occupantNameAfterFill,
      occupantCodeAfterFill: snap.occupantCodeAfterFill,
      lastSyncedAt: snap.lastSyncedAt,
      isFrozenFromSnapshot: Boolean(frozen),
      livePosition: livePos
    });
  }

  // 2) Live approved positions not yet written to requestSnapshots (e.g., initial sample records)
  for (const pos of positions) {
    if (!isPositionInRecruitmentNeedBank(pos)) continue;
    const key = getPositionRequestKey(pos.company, pos.positionNumber);
    if (!key || recordMap.has(key)) continue;

    const meta = resolveApprovedMeta(pos.history, pos.requestDate, pos.requestedByName);
    recordMap.set(key, {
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
      approvedAt: meta.approvedAt,
      approvedByName: meta.approvedByName,
      requestStatus: pos.requestStatus,
      preRemovalRequestStatus: pos.preRemovalRequestStatus,
      recruitmentPlans: getPositionPlansList(pos),
      desiredGender: pos.desiredGender,
      serviceProvince: pos.serviceProvince,
      serviceCity: pos.serviceCity,
      serviceCounty: pos.serviceCounty,
      proposedDegreeLevel: pos.proposedDegreeLevel,
      proposedFields: collectProposedFields(pos),
      requestPriority: pos.requestPriority,
      requestDate: pos.requestDate,
      requestedByName: pos.requestedByName,
      requestedByPersonnelCode: pos.requestedByPersonnelCode,
      requestNotes: pos.requestNotes,
      history: pos.history ? [...pos.history] : [],
      syncState: 'active',
      isFrozenFromSnapshot: false,
      livePosition: pos
    });
  }

  return Array.from(recordMap.values()).sort((a, b) => {
    const dateDiff = (b.approvedAt || '').localeCompare(a.approvedAt || '');
    if (dateDiff !== 0) return dateDiff;
    const compDiff = a.company.localeCompare(b.company);
    if (compDiff !== 0) return compDiff;
    return a.positionNumber.localeCompare(b.positionNumber);
  });
}

export function exportRecruitmentNeedBankExcel(records: NeedBankRecord[]): void {
  const sheetData: (string | number)[][] = [
    Array.from(BULK_RECRUITMENT_TEMPLATE_HEADERS),
    ...records.map(r => [
      r.positionNumber || '',
      r.positionTitle || '',
      COMPANIES[r.company]?.shortName || r.company,
      r.management || r.department || '',
      r.grade || '',
      r.recruitmentPlans[0] || '',
      r.recruitmentPlans[1] || '',
      r.recruitmentPlans[2] || '',
      r.proposedDegreeLevel || '',
      r.proposedFields[0] || '',
      r.proposedFields[1] || '',
      r.proposedFields[2] || '',
      r.serviceProvince || r.province || '',
      [r.serviceCity, r.serviceCounty].filter(Boolean).join(' - '),
      r.desiredGender || '',
      r.requestPriority || 'عادی',
      r.requestNotes || ''
    ])
  ];

  const companyOrder: CompanyCode[] = ['NIOC', 'NIGC', 'NIORDC', 'NPC', 'HQ', 'INDEP'];
  const summaryRows = companyOrder
    .map(code => {
      const items = records.filter(r => r.company === code);
      return {
        'شرکت / حوزه': COMPANIES[code].name,
        'کل سمت‌های بانک': items.length,
        'تایید نهایی معاون': items.filter(
          r => r.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی'
        ).length,
        'در حال اجرای جذب': items.filter(r => r.requestStatus === 'در حال اجرای فرایند جذب').length,
        'تکمیل جذب': items.filter(r => r.requestStatus === 'تکمیل جذب').length,
        'درخواست حذف معلق': items.filter(r => r.requestStatus === 'درخواست حذف از نیاز جذب').length,
        'دارای هشدار اکسل روزانه': items.filter(r => isSyncWarningState(r.syncState)).length
      };
    })
    .filter(row => row['کل سمت‌های بانک'] > 0);

  summaryRows.push({
    'شرکت / حوزه': 'جمع کل',
    'کل سمت‌های بانک': records.length,
    'تایید نهایی معاون': records.filter(
      r => r.requestStatus === 'تایید نهایی معاون طرح و برنامه‌ریزی نیروی انسانی'
    ).length,
    'در حال اجرای جذب': records.filter(r => r.requestStatus === 'در حال اجرای فرایند جذب').length,
    'تکمیل جذب': records.filter(r => r.requestStatus === 'تکمیل جذب').length,
    'درخواست حذف معلق': records.filter(r => r.requestStatus === 'درخواست حذف از نیاز جذب').length,
    'دارای هشدار اکسل روزانه': records.filter(r => isSyncWarningState(r.syncState)).length
  });

  const wb = XLSX.utils.book_new();
  const detailSheet = XLSX.utils.aoa_to_sheet(sheetData);
  detailSheet['!cols'] = BULK_RECRUITMENT_TEMPLATE_COL_WIDTHS;
  detailSheet['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, detailSheet, 'بانک نیاز استخدامی');

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 34 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 }
  ];
  summarySheet['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'خلاصه آماری');

  XLSX.writeFile(wb, 'بانک_نیاز_استخدامی.xlsx');
  recordUsageDownload('خروجی اکسل بانک نیاز استخدامی', `${records.length} رکورد`);
}
