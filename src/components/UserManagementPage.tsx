import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ApprovalLevel, COMPANIES, CompanyCode, User } from '../types';
import { isSuperAdminUser } from '../utils/approvalWorkflow';
import { toPersianDigits } from '../utils/formatters';

interface UserManagementPageProps {
  onClose: () => void;
}

type RoleFilter = 'ALL' | 'super_admin' | 'deputy' | 'hr_manager' | 'planning_head';

interface UserFormState {
  personnelCode: string;
  name: string;
  title: string;
  rolePreset: 'super_admin' | 'deputy' | 'hr_manager' | 'planning_head';
  company: CompanyCode;
  phone: string;
  email: string;
}

const COMPANY_OPTIONS: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

const EMPTY_FORM: UserFormState = {
  personnelCode: '',
  name: '',
  title: '',
  rolePreset: 'planning_head',
  company: 'NIOC',
  phone: '',
  email: ''
};

function getPresetFromUser(u: User): UserFormState['rolePreset'] {
  if (isSuperAdminUser(u)) return 'super_admin';
  if (u.role === 'admin' || u.approvalLevel === 'deputy') return 'deputy';
  if (u.approvalLevel === 'hr_manager') return 'hr_manager';
  return 'planning_head';
}

function getRoleBadgeMeta(u: User): { label: string; className: string } {
  if (isSuperAdminUser(u)) {
    return {
      label: 'ادمین (دسترسی کامل)',
      className: 'bg-[#1b2e44] text-[#f3d493] border-[#1b2e44]'
    };
  }
  if (u.role === 'admin' || u.approvalLevel === 'deputy') {
    return {
      label: 'معاون / مدیرکل',
      className: 'bg-amber-50 text-amber-900 border-amber-200'
    };
  }
  if (u.approvalLevel === 'hr_manager') {
    return {
      label: 'مدیر منابع انسانی',
      className: 'bg-sky-50 text-sky-900 border-sky-200'
    };
  }
  return {
    label: 'رئیس برنامه‌ریزی',
    className: 'bg-emerald-50 text-emerald-900 border-emerald-200'
  };
}

export const UserManagementPage: React.FC<UserManagementPageProps> = ({ onClose }) => {
  const {
    currentUser,
    users,
    addUser,
    updateUser,
    deleteUser,
    resetUsersToDefault
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [companyFilter, setCompanyFilter] = useState<CompanyCode | 'ALL'>('ALL');
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formState, setFormState] = useState<UserFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeleteCode, setPendingDeleteCode] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [inlineFeedback, setInlineFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const summary = useMemo(() => {
    let superAdmins = 0;
    let deputies = 0;
    let hrManagers = 0;
    let planningHeads = 0;
    for (const u of users) {
      const preset = getPresetFromUser(u);
      if (preset === 'super_admin') superAdmins += 1;
      else if (preset === 'deputy') deputies += 1;
      else if (preset === 'hr_manager') hrManagers += 1;
      else planningHeads += 1;
    }
    return { total: users.length, superAdmins, deputies, hrManagers, planningHeads };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(u => {
      const preset = getPresetFromUser(u);
      if (roleFilter !== 'ALL' && preset !== roleFilter) return false;
      if (companyFilter !== 'ALL') {
        if (u.role === 'admin') return false;
        if (u.company !== companyFilter) return false;
      }
      if (!q) return true;
      const compName = u.company ? COMPANIES[u.company]?.name || '' : 'ستاد / کل صنعت';
      return (
        u.name.toLowerCase().includes(q) ||
        u.title.toLowerCase().includes(q) ||
        u.personnelCode.toLowerCase().includes(q) ||
        compName.toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, companyFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingCode(null);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (u: User) => {
    setEditingCode(u.personnelCode);
    setFormState({
      personnelCode: u.personnelCode,
      name: u.name,
      title: u.title,
      rolePreset: getPresetFromUser(u),
      company: u.company || 'NIOC',
      phone: u.phone || '',
      email: u.email || ''
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInlineFeedback(null);

    const isAdminRole =
      formState.rolePreset === 'super_admin' || formState.rolePreset === 'deputy';
    const approvalLevel: ApprovalLevel =
      formState.rolePreset === 'hr_manager'
        ? 'hr_manager'
        : formState.rolePreset === 'planning_head'
        ? 'planning_head'
        : 'deputy';

    const payload: User = {
      personnelCode: formState.personnelCode,
      name: formState.name,
      title: formState.title,
      role: isAdminRole ? 'admin' : 'manager',
      approvalLevel,
      isSuperAdmin: formState.rolePreset === 'super_admin',
      company: isAdminRole ? undefined : formState.company,
      phone: formState.phone || undefined,
      email: formState.email || undefined
    };

    const result = editingCode
      ? updateUser(editingCode, payload)
      : addUser(payload);

    if (!result.ok) {
      setFormError(result.error || 'ثبت تغییرات امکان‌پذیر نشد.');
      return;
    }

    setIsFormOpen(false);
    setEditingCode(null);
    setInlineFeedback({
      type: 'success',
      text: editingCode
        ? `اطلاعات کاربر «${payload.name}» با موفقیت به‌روزرسانی شد.`
        : `کاربر جدید «${payload.name}» با موفقیت افزوده شد.`
    });
  };

  const handleConfirmDelete = (personnelCode: string) => {
    setInlineFeedback(null);
    const result = deleteUser(personnelCode);
    setPendingDeleteCode(null);
    if (!result.ok) {
      setInlineFeedback({
        type: 'error',
        text: result.error || 'حذف کاربر امکان‌پذیر نشد.'
      });
      return;
    }
    setInlineFeedback({
      type: 'success',
      text: 'کاربر با موفقیت از فهرست کاربران سامانه حذف شد.'
    });
  };

  const handleReset = () => {
    resetUsersToDefault();
    setConfirmReset(false);
    setPendingDeleteCode(null);
    setInlineFeedback({
      type: 'success',
      text: 'فهرست کاربران به حالت پیش‌فرض سامانه بازنشانی شد.'
    });
  };

  return (
    <div className="space-y-5 font-['Vazirmatn_FD','Vazirmatn',system-ui,sans-serif]">
      {/* Page Header Bar */}
      <div className="bg-white/95 rounded-2xl border border-[#d5d2c9] shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#1b2e44] text-[#e0bc78] flex items-center justify-center shrink-0">
            <UserCog className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#142233] leading-snug">
              مدیریت کاربران و سطح دسترسی‌ها
            </h2>
            <p className="text-xs text-[#556372] mt-1 leading-relaxed">
              افزودن کاربر جدید، ویرایش نام و سمت، تغییر نقش یا حوزه شرکت، و حذف کاربران سامانه با دسترسی انحصاری ادمین.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1b2e44] hover:bg-[#132233] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>افزودن کاربر جدید</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d5d2c9] bg-white hover:bg-[#f5f2eb] text-[#3b4b5c] text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازنشانی پیش‌فرض</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
              <span className="text-[11px] font-semibold text-amber-900">بازنشانی قطعی؟</span>
              <button
                type="button"
                onClick={handleReset}
                className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer"
              >
                بله
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 rounded-lg text-slate-700 hover:bg-slate-200 text-[11px] font-medium cursor-pointer"
              >
                انصراف
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d5d2c9] bg-[#f8f6f2] hover:bg-[#ece8df] text-[#1b2e44] text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>بازگشت</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback */}
      {inlineFeedback && (
        <div
          className={`rounded-xl px-4 py-2.5 border text-xs flex items-center justify-between gap-2 ${
            inlineFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {inlineFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-semibold">{inlineFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setInlineFeedback(null)}
            className="p-1 hover:opacity-70 cursor-pointer"
            aria-label="بستن پیام"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'کل کاربران', value: summary.total, icon: Users, accent: 'text-[#1b2e44]' },
          { label: 'ادمین با دسترسی کامل', value: summary.superAdmins, icon: ShieldCheck, accent: 'text-[#9c6a1a]' },
          { label: 'معاون و مدیرکل', value: summary.deputies, icon: Shield, accent: 'text-amber-700' },
          { label: 'مدیران منابع انسانی', value: summary.hrManagers, icon: Building2, accent: 'text-sky-700' },
          { label: 'رؤسای برنامه‌ریزی', value: summary.planningHeads, icon: UserCog, accent: 'text-emerald-700' }
        ].map(card => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl border border-[#e0dcd3] p-4 flex items-center justify-between gap-2 shadow-2xs"
            >
              <div>
                <div className="text-[11px] font-medium text-[#5e6c7c]">{card.label}</div>
                <div className="text-2xl font-bold text-[#142233] mt-1 tabular-nums">
                  {toPersianDigits(card.value)}
                </div>
              </div>
              <Icon className={`w-5 h-5 shrink-0 ${card.accent}`} />
            </div>
          );
        })}
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-[#d5d2c9] shadow-xs overflow-hidden">
        <div className="p-4 border-b border-[#e8e4dc] bg-[#faf8f4] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#788594] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="جستجو بر اساس نام، کد پرسنلی، عنوان سازمانی یا شرکت..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-white border border-[#d5d2c9] text-xs text-[#142233] focus:outline-none focus:border-[#1b2e44]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value as RoleFilter)}
              className="px-3 py-2 rounded-xl bg-white border border-[#d5d2c9] text-xs font-medium text-[#233447] focus:outline-none focus:border-[#1b2e44]"
            >
              <option value="ALL">همه نقش‌ها</option>
              <option value="super_admin">ادمین (دسترسی کامل)</option>
              <option value="deputy">معاون / مدیرکل</option>
              <option value="hr_manager">مدیر منابع انسانی</option>
              <option value="planning_head">رئیس برنامه‌ریزی</option>
            </select>

            <select
              value={companyFilter}
              onChange={e => setCompanyFilter(e.target.value as CompanyCode | 'ALL')}
              className="px-3 py-2 rounded-xl bg-white border border-[#d5d2c9] text-xs font-medium text-[#233447] focus:outline-none focus:border-[#1b2e44]"
            >
              <option value="ALL">همه شرکت‌ها و حوزه‌ها</option>
              {COMPANY_OPTIONS.map(code => (
                <option key={code} value={code}>
                  {COMPANIES[code].shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Users Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#f3f0ea] text-[#455464] border-b border-[#e4e0d8]">
              <tr>
                <th className="py-3 px-4 font-bold whitespace-nowrap">کد پرسنلی</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">نام / عنوان نمایشی</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">سمت سازمانی</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">نقش و سطح دسترسی</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">حوزه / شرکت</th>
                <th className="py-3 px-4 font-bold whitespace-nowrap">تماس</th>
                <th className="py-3 px-4 font-bold text-center whitespace-nowrap">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efece6]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#6b7785]">
                    کاربری با فیلترهای انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredUsers.map(u => {
                  const badge = getRoleBadgeMeta(u);
                  const isSelf = u.personnelCode === currentUser.personnelCode;
                  const isDeleting = pendingDeleteCode === u.personnelCode;
                  return (
                    <tr
                      key={u.personnelCode}
                      className={`hover:bg-[#faf8f4] transition-colors ${
                        isSelf ? 'bg-[#fcfaf5]' : 'bg-white'
                      }`}
                    >
                      <td className="py-3 px-4 font-bold text-[#142233] tabular-nums whitespace-nowrap">
                        {toPersianDigits(u.personnelCode)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-bold text-[#142233] flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {isSelf && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              فعال
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#425163] max-w-[260px] truncate" title={u.title}>
                        {u.title || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[10.5px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#3b4b5c] whitespace-nowrap">
                        {u.role === 'admin'
                          ? 'کل صنعت نفت'
                          : u.company
                          ? COMPANIES[u.company]?.shortName
                          : 'ستاد وزارت نفت'}
                      </td>
                      <td className="py-3 px-4 text-[#5e6c7c] tabular-nums whitespace-nowrap">
                        <div>{u.phone ? toPersianDigits(u.phone) : '—'}</div>
                        {u.email && (
                          <div className="text-[10.5px] text-[#788594] font-sans" dir="ltr">
                            {u.email}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {isDeleting ? (
                          <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                            <span className="text-[10.5px] font-semibold text-rose-800">حذف شود؟</span>
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(u.personnelCode)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold cursor-pointer"
                            >
                              بله
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteCode(null)}
                              className="px-1.5 py-0.5 rounded text-slate-700 hover:bg-slate-200 text-[10.5px] cursor-pointer"
                            >
                              لغو
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d5d2c9] bg-white hover:bg-[#f2efe8] text-[#1b2e44] text-[11px] font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>ویرایش</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => setPendingDeleteCode(u.personnelCode)}
                              title={
                                isSelf
                                  ? 'امکان حذف حساب کاربری فعال خودتان وجود ندارد'
                                  : 'حذف کاربر از سامانه'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                isSelf
                                  ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>حذف</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-[#d5d2c9] shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1b2e44] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {editingCode ? (
                  <Pencil className="w-4 h-4 text-[#e0bc78]" />
                ) : (
                  <UserPlus className="w-4 h-4 text-[#e0bc78]" />
                )}
                <h3 className="text-sm font-bold">
                  {editingCode ? 'ویرایش اطلاعات و دسترسی کاربر' : 'افزودن کاربر جدید به سامانه'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold text-[#1e2f42]">
                    کد پرسنلی <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.personnelCode}
                    onChange={e =>
                      setFormState(prev => ({ ...prev, personnelCode: e.target.value }))
                    }
                    placeholder="مثال: 612345"
                    className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] focus:border-[#1b2e44] outline-none tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-[#1e2f42]">
                    نام یا عنوان نمایشی <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.name}
                    onChange={e =>
                      setFormState(prev => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="نام کامل یا عنوان جایگاه"
                    className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] focus:border-[#1b2e44] outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-[#1e2f42]">سمت سازمانی</label>
                <input
                  type="text"
                  value={formState.title}
                  onChange={e =>
                    setFormState(prev => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="مثال: رئیس برنامه‌ریزی نیروی انسانی"
                  className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] focus:border-[#1b2e44] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold text-[#1e2f42]">نقش و سطح دسترسی</label>
                  <select
                    value={formState.rolePreset}
                    onChange={e =>
                      setFormState(prev => ({
                        ...prev,
                        rolePreset: e.target.value as UserFormState['rolePreset']
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] bg-white focus:border-[#1b2e44] outline-none"
                  >
                    <option value="super_admin">ادمین سامانه (دسترسی کامل و نامحدود)</option>
                    <option value="deputy">معاون / مدیرکل</option>
                    <option value="hr_manager">مدیر منابع انسانی شرکت</option>
                    <option value="planning_head">رئیس برنامه‌ریزی شرکت</option>
                  </select>
                </div>

                {formState.rolePreset === 'hr_manager' ||
                formState.rolePreset === 'planning_head' ? (
                  <div className="space-y-1">
                    <label className="block font-semibold text-[#1e2f42]">حوزه / شرکت</label>
                    <select
                      value={formState.company}
                      onChange={e =>
                        setFormState(prev => ({
                          ...prev,
                          company: e.target.value as CompanyCode
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] bg-white focus:border-[#1b2e44] outline-none"
                    >
                      {COMPANY_OPTIONS.map(code => (
                        <option key={code} value={code}>
                          {COMPANIES[code].name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="block font-semibold text-[#1e2f42]">حوزه دسترسی</label>
                    <div className="px-3 py-2 rounded-xl border border-[#e4e0d8] bg-[#f8f6f2] text-[#455464]">
                      همه شرکت‌های اصلی و ستاد وزارت نفت
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold text-[#1e2f42]">شماره تماس (اختیاری)</label>
                  <input
                    type="text"
                    value={formState.phone}
                    onChange={e =>
                      setFormState(prev => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="۰۹۱۲..."
                    className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] focus:border-[#1b2e44] outline-none tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-[#1e2f42]">رایانامه (اختیاری)</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={formState.email}
                    onChange={e =>
                      setFormState(prev => ({ ...prev, email: e.target.value }))
                    }
                    placeholder="user@mop.ir"
                    className="w-full px-3 py-2 rounded-xl border border-[#c8ced6] focus:border-[#1b2e44] outline-none font-sans"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#e8e4dc] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#d5d2c9] bg-white hover:bg-[#f2efe8] text-[#3b4b5c] font-semibold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1b2e44] hover:bg-[#132233] text-white font-bold cursor-pointer"
                >
                  {editingCode ? 'ذخیره تغییرات کاربر' : 'ثبت کاربر جدید'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
