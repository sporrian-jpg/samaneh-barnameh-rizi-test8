import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Lock,
  Upload,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { COMPANIES } from '../types';
import { toPersianDigits } from '../utils/formatters';
import { getUserApprovalLevel, isCompanyInScope } from '../utils/approvalWorkflow';
import {
  buildOrgUnitPositionCountMap,
  evaluateRecruitmentEligibility
} from '../utils/recruitmentEligibility';
import {
  downloadBulkRecruitmentTemplate,
  exportBulkValidationErrorsCsv,
  parseBulkRecruitmentExcel,
  ParsedBulkRecruitmentResult
} from '../utils/bulkRecruitmentExcel';
import { evaluateSubmissionAccess } from '../utils/submissionControl';

export const BulkRecruitmentImportModal: React.FC = () => {
  const {
    isBulkRequestImportModalOpen,
    setIsBulkRequestImportModalOpen,
    positions,
    currentUser,
    bulkImportRecruitmentRequests,
    submissionControl
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBulkRecruitmentResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [autoApproveStage1, setAutoApproveStage1] = useState(false);
  const [previewTab, setPreviewTab] = useState<'valid' | 'errors'>('valid');

  const isPlanningHead = getUserApprovalLevel(currentUser) === 'planning_head';
  const scopedCompany =
    currentUser.role === 'manager' && currentUser.company ? currentUser.company : undefined;
  const submissionAccess = useMemo(
    () => evaluateSubmissionAccess(submissionControl, currentUser, 'request_submission'),
    [submissionControl, currentUser]
  );

  const eligibleVacantCount = useMemo(() => {
    const orgUnitCounts = buildOrgUnitPositionCountMap(positions);
    return positions.filter(p => {
      if (!isCompanyInScope(p.company, scopedCompany)) return false;
      if (p.occupancyStatus !== 'بلاتصدی') return false;
      if (p.isOrgStructureBlocked) return false;
      if (p.requestStatus !== 'بدون درخواست' && p.requestStatus !== 'عدم تائید') return false;
      return evaluateRecruitmentEligibility(p, orgUnitCounts).allowed;
    }).length;
  }, [positions, scopedCompany]);

  if (!isBulkRequestImportModalOpen) return null;

  const handleClose = () => {
    setIsBulkRequestImportModalOpen(false);
    setParsed(null);
    setParseError(null);
    setAutoApproveStage1(false);
    setPreviewTab('valid');
  };

  const processFile = async (file: File) => {
    if (!submissionAccess.allowed) {
      setParseError(
        submissionAccess.reason || 'بارگذاری درخواست‌های جذب هم‌اکنون بسته است.'
      );
      return;
    }
    setIsParsing(true);
    setParseError(null);
    setParsed(null);
    try {
      const result = await parseBulkRecruitmentExcel(file, {
        positions,
        currentUser
      });
      setParsed(result);
      setPreviewTab(result.validRows.length > 0 ? 'valid' : 'errors');
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'خطا در بررسی فایل اکسل درخواست‌های جذب.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleConfirmImport = () => {
    if (!submissionAccess.allowed) return;
    if (!parsed || parsed.validRows.length === 0) return;
    bulkImportRecruitmentRequests(parsed.validRows, {
      autoApproveStage1: isPlanningHead && autoApproveStage1,
      fileName: parsed.fileName
    });
    handleClose();
  };

  const scopeLabel = scopedCompany
    ? scopedCompany === 'HQ'
      ? 'ستاد وزارت نفت و واحدهای مستقل'
      : COMPANIES[scopedCompany].name
    : 'کل صنعت نفت';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full text-right overflow-hidden my-6">
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs text-indigo-300 font-semibold">
                ثبت گروهی درخواست‌های جذب — {scopeLabel}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-white">
                بارگذاری گروهی درخواست جذب از فایل اکسل
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* Step 1: Download Template */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-slate-700 leading-relaxed">
                <div className="font-bold text-indigo-950">
                  مرحله ۱: دریافت فایل الگوی استاندارد درخواست‌های جذب
                </div>
                <p className="text-[11.5px]">
                  فایل الگو دارای ۱۷ ستون استاندارد و شیت «راهنمای_تکمیل» (لیست شیوه‌های جذب، مقاطع، رشته‌های مصوب و استان‌ها) است. هنگام بارگذاری، <strong>عناوین و ترتیب دقیق تمام ۱۷ سرستون باید عیناً حفظ شود</strong> و حتی ستون‌های خالی و بدون محتوا نباید حذف یا جابه‌جا شوند.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  downloadBulkRecruitmentTemplate({
                    positions,
                    scopedCompany,
                    prefillEligible: true,
                    fileLabel: scopedCompany ? COMPANIES[scopedCompany].code : 'ALL'
                  })
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-[11.5px] transition-colors cursor-pointer shadow-xs font-vazir-fd"
              >
                <Download className="w-4 h-4" />
                <span>
                  دانلود الگو همراه با سمت‌های بلاتصدی مجاز ({toPersianDigits(eligibleVacantCount)} سمت)
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBulkRecruitmentTemplate({
                    positions,
                    scopedCompany,
                    prefillEligible: false
                  })
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-indigo-200 font-bold text-[11.5px] transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                <span>دانلود الگوی خام (فقط سرستون‌ها)</span>
              </button>
            </div>
          </div>

          {/* Step 2: Upload File */}
          <div className="space-y-2">
            <div className="font-bold text-slate-800">
              مرحله ۲: بارگذاری فایل تکمیل‌شده اکسل
            </div>
            {submissionAccess.isBypassedForDeputy && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-[11.5px] leading-relaxed">
                  توجه: ارسال درخواست جذب برای شرکت‌ها هم‌اکنون بسته است ({submissionAccess.statusLabel})، اما دسترسی شما به‌عنوان معاون/مدیرکل فعال است.
                </div>
              </div>
            )}
            {!submissionAccess.allowed ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-2">
                <div className="w-11 h-11 mx-auto rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-700">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="font-bold text-rose-950 text-sm">
                  بارگذاری گروهی درخواست جذب هم‌اکنون بسته است
                </div>
                <p className="text-[11.5px] text-rose-800 leading-relaxed max-w-lg mx-auto">
                  {submissionAccess.reason}
                </p>
                {submissionAccess.activeDeadline && (
                  <div className="text-[11px] font-semibold text-rose-700 tabular-nums">
                    مهلت ثبت‌شده: {submissionAccess.activeDeadline}
                  </div>
                )}
              </div>
            ) : (
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Upload className="w-8 h-8 mx-auto text-indigo-600 mb-2" />
                <div className="font-bold text-slate-800 text-sm">
                  {isParsing
                    ? 'در حال بررسی و اعتبارسنجی ردیف‌ها...'
                    : 'فایل اکسل درخواست‌های جذب را اینجا بکشید یا کلیک کنید'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  فرمت‌های مجاز: XLSX، XLS، CSV — ردیف‌هایی که ستون «شیوه جذب اولویت ۱» آن‌ها خالی است نادیده گرفته می‌شوند.
                </div>
              </div>
            )}

            {parseError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex items-start gap-2.5 text-rose-900">
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-[11.5px] font-medium leading-relaxed whitespace-pre-line">
                  {parseError}
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Validation Preview */}
          {parsed && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-vazir-fd">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500 font-medium">کل ردیف‌های تکمیل‌شده</div>
                  <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {toPersianDigits(parsed.totalRows)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <div className="text-[11px] text-emerald-700 font-medium">معتبر و آماده ثبت</div>
                  <div className="text-lg font-extrabold text-emerald-800 mt-0.5">
                    {toPersianDigits(parsed.validRows.length)}
                  </div>
                  <div className="text-[10px] text-emerald-700 mt-0.5">
                    {toPersianDigits(parsed.workflowCount)} فرایند جذب · {toPersianDigits(parsed.internalPlanCount)} درون‌شرکتی
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="text-[11px] text-amber-800 font-medium">به‌روزرسانی درخواست قبلی</div>
                  <div className="text-lg font-extrabold text-amber-900 mt-0.5">
                    {toPersianDigits(parsed.warningCount)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <div className="text-[11px] text-rose-700 font-medium">خطادار (غیرقابل ثبت)</div>
                  <div className="text-lg font-extrabold text-rose-800 mt-0.5">
                    {toPersianDigits(parsed.errorRows.length)}
                  </div>
                </div>
              </div>

              {/* Optional auto-approve checkbox for planning_head */}
              {isPlanningHead && parsed.workflowCount > 0 && (
                <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApproveStage1}
                    onChange={e => setAutoApproveStage1(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-700 cursor-pointer"
                  />
                  <div className="text-[11.5px] leading-relaxed text-slate-800">
                    <span className="font-bold text-slate-900 block">
                      تایید و ارسال مستقیم به کارتابل مدیر منابع انسانی (اختیاری)
                    </span>
                    <span className="text-slate-600">
                      {autoApproveStage1
                        ? 'ردیف‌های فرایند جذب با وضعیت «تایید رئیس برنامه‌ریزی» مستقیماً برای مدیر منابع انسانی شرکت ارسال می‌شوند.'
                        : 'در حالت پیش‌فرض (توصیه‌شده)، درخواست‌ها در وضعیت «در انتظار تایید رئیس برنامه‌ریزی» ثبت می‌شوند تا پس از بازبینی نهایی، با یک کلیک به‌صورت گروهی تایید و ارسال شوند.'}
                    </span>
                  </div>
                </label>
              )}

              {/* Preview Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('valid')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer font-vazir-fd transition-colors ${
                      previewTab === 'valid'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    ردیف‌های معتبر ({toPersianDigits(parsed.validRows.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('errors')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer font-vazir-fd transition-colors ${
                      previewTab === 'errors'
                        ? 'bg-rose-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    ردیف‌های خطادار ({toPersianDigits(parsed.errorRows.length)})
                  </button>
                </div>

                {previewTab === 'errors' && parsed.errorRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportBulkValidationErrorsCsv(parsed.errorRows)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>خروجی اکسل خطاها</span>
                  </button>
                )}
              </div>

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-200 overflow-x-auto max-h-64 overflow-y-auto">
                {previewTab === 'valid' ? (
                  parsed.validRows.length === 0 ? (
                    <div className="py-8 text-center text-slate-400">
                      ردیف معتبری برای ثبت یافت نشد. لطفاً تب «ردیف‌های خطادار» را بررسی کنید.
                    </div>
                  ) : (
                    <table className="w-full text-right text-[11px] border-collapse font-vazir-fd">
                      <thead className="sticky top-0 bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-2.5">ردیف</th>
                          <th className="py-2 px-2.5">شماره سمت</th>
                          <th className="py-2 px-2.5">عنوان سمت</th>
                          <th className="py-2 px-2.5">نوع ثبت</th>
                          <th className="py-2 px-2.5">شیوه‌های جذب</th>
                          <th className="py-2 px-2.5">مقطع / رشته ۱</th>
                          <th className="py-2 px-2.5">استان / جنسیت</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsed.validRows.slice(0, 100).map(r => (
                          <tr key={r.positionId} className={r.willOverwriteExisting ? 'bg-amber-50/40' : ''}>
                            <td className="py-2 px-2.5 text-slate-500">{toPersianDigits(r.rowNumber)}</td>
                            <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                              {toPersianDigits(r.positionNumber)}
                            </td>
                            <td className="py-2 px-2.5 font-semibold text-slate-800">
                              {r.positionTitle}
                              {r.willOverwriteExisting && (
                                <span
                                  className="mr-1.5 inline-flex items-center gap-0.5 text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded font-bold"
                                  title={r.warnings.join(' | ')}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>جایگزینی</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 whitespace-nowrap">
                              {r.recordKind === 'workflow' ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                  فرایند جذب
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                                  درون‌شرکتی
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-slate-700 max-w-[200px] truncate" title={r.recruitmentPlans.join('، ')}>
                              {r.recruitmentPlans.join('، ')}
                            </td>
                            <td className="py-2 px-2.5 text-slate-700 max-w-[180px] truncate" title={`${r.proposedDegreeLevel || ''} ${r.proposedFieldOfStudy1 || ''}`}>
                              {r.proposedDegreeLevel || '—'}{r.proposedFieldOfStudy1 ? ` / ${r.proposedFieldOfStudy1}` : ''}
                            </td>
                            <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                              {r.serviceProvince || '—'}{r.desiredGender ? ` · ${r.desiredGender}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : parsed.errorRows.length === 0 ? (
                  <div className="py-8 text-center text-emerald-700 font-semibold">
                    هیچ خطایی در فایل بارگذاری‌شده یافت نشد.
                  </div>
                ) : (
                  <table className="w-full text-right text-[11px] border-collapse font-vazir-fd">
                    <thead className="sticky top-0 bg-rose-50 text-rose-900 font-bold border-b border-rose-200">
                      <tr>
                        <th className="py-2 px-2.5">ردیف اکسل</th>
                        <th className="py-2 px-2.5">شماره سمت</th>
                        <th className="py-2 px-2.5">عنوان سمت</th>
                        <th className="py-2 px-2.5">دلایل خطا</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100">
                      {parsed.errorRows.slice(0, 100).map((err, idx) => (
                        <tr key={`${err.rowNumber}-${idx}`} className="bg-rose-50/20">
                          <td className="py-2 px-2.5 text-rose-700 font-bold">{toPersianDigits(err.rowNumber)}</td>
                          <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                            {toPersianDigits(err.positionNumber)}
                          </td>
                          <td className="py-2 px-2.5 text-slate-700">{err.positionTitle || '—'}</td>
                          <td className="py-2 px-2.5 text-rose-800 leading-relaxed">
                            {err.reasons.join(' • ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {((previewTab === 'valid' && parsed.validRows.length > 100) ||
                (previewTab === 'errors' && parsed.errorRows.length > 100)) && (
                <div className="text-[11px] text-slate-500 text-center">
                  برای سرعت نمایش، فقط ۱۰۰ ردیف اول در پیش‌نمایش نمایش داده شده است؛ هنگام ثبت/خروجی تمام ردیف‌ها پردازش می‌شوند.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11px] text-slate-500">
            پس از ثبت، درخواست‌ها در آرشیو مستقل ذخیره می‌شوند و با آپلود فایل‌های روزانه از بین نمی‌روند.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={!submissionAccess.allowed || !parsed || parsed.validRows.length === 0}
              onClick={handleConfirmImport}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold transition-colors font-vazir-fd ${
                submissionAccess.allowed && parsed && parsed.validRows.length > 0
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white shadow-sm cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {parsed && parsed.validRows.length > 0
                  ? `ثبت گروهی ${toPersianDigits(parsed.validRows.length)} درخواست معتبر`
                  : 'ثبت گروهی درخواست‌ها'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
