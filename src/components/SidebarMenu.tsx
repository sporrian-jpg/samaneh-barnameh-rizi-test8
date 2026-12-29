import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  Briefcase,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Home,
  Landmark,
  MapPinned,
  PlusCircle,
  Route,
  Scale,
  Sparkles,
  Upload,
  UserCog,
  Users,
  Wand2,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ActiveViewMode } from './Header';
import { COMPANIES, CompanyCode, User } from '../types';
import { getUserApprovalLevel, isSuperAdminUser } from '../utils/approvalWorkflow';
import armMinistryLogo from '../assets/arm.jpg';
import niocLogo from '../assets/nioc-logo.svg';
import nigcLogo from '../assets/nigc-logo.svg';
import npcLogo from '../assets/npc-logo.png';
import niordcLogo from '../assets/niordc-logo.svg';

interface SidebarMenuProps {
  activeView: ActiveViewMode;
  onSelectView: (view: ActiveViewMode) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isFullBleed?: boolean;
  onLogout?: () => void;
  onOpenPresentation?: () => void;
}

interface SidebarItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  onSelect: () => void;
}

interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

const getOfficialUserLogo = (user: User): { src: string; alt: string } => {
  switch (user.company) {
    case 'NIOC':
      return { src: niocLogo, alt: 'آرم رسمی شرکت ملی نفت ایران' };
    case 'NIGC':
      return { src: nigcLogo, alt: 'آرم رسمی شرکت ملی گاز ایران' };
    case 'NPC':
      return { src: npcLogo, alt: 'آرم رسمی شرکت ملی صنایع پتروشیمی' };
    case 'NIORDC':
      return { src: niordcLogo, alt: 'آرم رسمی شرکت ملی پالایش و پخش فرآورده‌های نفتی ایران' };
    case 'HQ':
    default:
      return { src: armMinistryLogo, alt: 'آرم رسمی وزارت نفت جمهوری اسلامی ایران' };
  }
};

const getUserRoleTitle = (u: User): string => {
  if (isSuperAdminUser(u)) return 'ادمین (دسترسی کامل و نامحدود)';
  if (u.personnelCode === '563254') return 'معاون طرح و برنامه‌ریزی نیروی انسانی';
  if (u.personnelCode === '552200') return 'مدیرکل آموزش، برنامه‌ریزی و تحول اداری';
  if (u.role === 'admin') return 'ادمین سامانه';
  if (u.personnelCode === '615695') return 'مدیر منابع انسانی شرکت ملی نفت ایران';
  if (u.personnelCode === '510846') return 'مدیر منابع انسانی شرکت ملی گاز ایران';
  if (u.personnelCode === '537730') return 'مدیر منابع انسانی شرکت ملی صنایع پتروشیمی';
  if (u.personnelCode === '559487') return 'مدیر منابع انسانی شرکت ملی پالایش و پخش';
  if (u.personnelCode === '593074') return 'مدیر کل منابع انسانی ستاد';
  if (u.company === 'NIGC') return 'رئیس برنامه‌ریزی شرکت ملی گاز ایران';
  if (u.company === 'NIOC') return 'رئیس برنامه‌ریزی شرکت ملی نفت ایران';
  if (u.company === 'NPC') return 'رئیس برنامه‌ریزی شرکت صنایع پتروشیمی';
  if (u.company === 'NIORDC') return 'رئیس برنامه‌ریزی شرکت ملی پالایش و پخش';
  if (u.company === 'HQ') return 'رئیس برنامه‌ریزی ستاد وزارت نفت';
  if (u.company === 'INDEP') return 'رئیس برنامه‌ریزی واحدهای مستقل وابسته';
  return 'مدیر تامین نیرو';
};

export const SidebarMenu: React.FC<SidebarMenuProps> = ({
  activeView,
  onSelectView,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  isFullBleed = false,
  onLogout,
  onOpenPresentation
}) => {
  const {
    currentUser,
    users,
    switchUser,
    setIsManualRequestModalOpen,
    setIsExportModalOpen,
    setIsImportModalOpen,
    setIsBulkRequestImportModalOpen,
    isAiAssistantOpen,
    setIsAiAssistantOpen
  } = useApp();

  const [sidebarMode, setSidebarMode] = useState<'users' | 'menu'>('menu');
  const prevPersonnelCodeRef = useRef(currentUser.personnelCode);

  useEffect(() => {
    if (prevPersonnelCodeRef.current !== currentUser.personnelCode) {
      prevPersonnelCodeRef.current = currentUser.personnelCode;
      setSidebarMode('menu');
    }
  }, [currentUser.personnelCode]);

  const isAdmin = currentUser.role === 'admin';
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isDeputy = isAdmin || getUserApprovalLevel(currentUser) === 'deputy';
  const canManualRequest =
    isSuperAdmin || getUserApprovalLevel(currentUser) === 'planning_head';
  const canBulkImportRequests =
    isDeputy || getUserApprovalLevel(currentUser) === 'planning_head';

  const handleSelectUserAndEnter = (u: User) => {
    const nextIsSuperAdmin = isSuperAdminUser(u);
    const nextIsDeputy = u.role === 'admin' || getUserApprovalLevel(u) === 'deputy';
    const nextCanManualRequest =
      nextIsSuperAdmin || getUserApprovalLevel(u) === 'planning_head';
    prevPersonnelCodeRef.current = u.personnelCode;
    switchUser(u.personnelCode);
    if (
      !nextIsSuperAdmin &&
      (activeView === 'user_management' ||
        activeView === 'usage_stats' ||
        activeView === 'submission_control')
    ) {
      onSelectView('home');
    }
    if (!nextCanManualRequest) {
      setIsManualRequestModalOpen(false);
    }
    if (!nextIsDeputy) {
      if (
        activeView === 'bpmn' ||
        activeView === 'career' ||
        activeView === 'workforce_balance' ||
        activeView === 'recruitment_need_bank'
      ) {
        onSelectView('home');
      }
      setIsExportModalOpen(false);
      setIsAiAssistantOpen(false);
    }
    setSidebarMode('menu');
  };

  const handleViewSelect = (view: ActiveViewMode) => {
    onSelectView(view);
    onCloseMobile();
  };

  const handleActionSelect = (action: () => void) => {
    action();
    onCloseMobile();
  };

  const groups: SidebarGroup[] = [
    {
      title: 'مدیریت جذب و ساختار',
      items: [
        {
          id: 'home',
          label: 'صفحه اصلی',
          icon: Home,
          isActive: activeView === 'home',
          onSelect: () => handleViewSelect('home')
        },
        {
          id: 'positions',
          label: 'برنامه‌های جذب و تامین نیروی انسانی',
          icon: Briefcase,
          isActive: activeView === 'positions',
          onSelect: () => handleViewSelect('positions')
        },
        ...(isDeputy
          ? [
              {
                id: 'recruitment_need_bank',
                label: 'بانک نیاز استخدامی',
                icon: Landmark,
                isActive: activeView === 'recruitment_need_bank',
                onSelect: () => handleViewSelect('recruitment_need_bank')
              }
            ]
          : []),
        ...(canManualRequest
          ? [
              {
                id: 'manual_request',
                label: 'ثبت دستی درخواست',
                icon: PlusCircle,
                isActive: false,
                onSelect: () => handleActionSelect(() => setIsManualRequestModalOpen(true))
              }
            ]
          : []),
        ...(isDeputy
          ? [
              {
                id: 'career',
                label: 'مسیر شغلی و کارراهه شغلی',
                icon: Route,
                isActive: activeView === 'career',
                onSelect: () => handleViewSelect('career')
              }
            ]
          : [])
      ]
    },
    {
      title: 'تحلیل، تراز و نقشه',
      items: [
        {
          id: 'analytics',
          label: isDeputy ? 'داشبورد سازمان و نیروی انسانی' : 'داشبورد تحلیلی جذب',
          icon: Sparkles,
          isActive: activeView === 'analytics',
          onSelect: () => handleViewSelect('analytics')
        },
        {
          id: 'analytical_report',
          label: 'گزارش تحلیلی نیروی انسانی',
          icon: BarChart3,
          isActive: activeView === 'analytical_report',
          onSelect: () => handleViewSelect('analytical_report')
        },
        {
          id: 'smart_report',
          label: 'گزارش‌ساز هوشمند',
          icon: Wand2,
          isActive: activeView === 'smart_report',
          onSelect: () => handleViewSelect('smart_report')
        },
        ...(isDeputy
          ? [
              {
                id: 'workforce_balance',
                label: 'تراز کمی، کیفی و ساختاری نیروی انسانی',
                icon: Scale,
                isActive: activeView === 'workforce_balance',
                onSelect: () => handleViewSelect('workforce_balance')
              }
            ]
          : []),
        {
          id: 'facilities_map',
          label: 'نقشه تاسیسات صنعت نفت',
          icon: MapPinned,
          isActive: activeView === 'facilities_map',
          onSelect: () => handleViewSelect('facilities_map')
        }
      ]
    },
    {
      title: 'داده، گزارش و راهنما',
      items: [
        {
          id: 'import',
          label: 'بارگذاری اکسل واقعی',
          icon: Upload,
          isActive: false,
          onSelect: () => handleActionSelect(() => setIsImportModalOpen(true))
        },
        ...(canBulkImportRequests
          ? [
              {
                id: 'bulk_request_import',
                label: 'بارگذاری گروهی درخواست جذب',
                icon: FileSpreadsheet,
                isActive: false,
                onSelect: () =>
                  handleActionSelect(() => setIsBulkRequestImportModalOpen(true))
              }
            ]
          : []),
        ...(isSuperAdmin
          ? [
              {
                id: 'user_management',
                label: 'مدیریت کاربران و دسترسی‌ها',
                icon: UserCog,
                isActive: activeView === 'user_management',
                onSelect: () => handleViewSelect('user_management')
              },
              {
                id: 'usage_stats',
                label: 'آمار بازدید و کاربران فعال',
                icon: Activity,
                isActive: activeView === 'usage_stats',
                onSelect: () => handleViewSelect('usage_stats')
              },
              {
                id: 'submission_control',
                label: 'مهلت و قفل بارگذاری',
                icon: CalendarClock,
                isActive: activeView === 'submission_control',
                onSelect: () => handleViewSelect('submission_control')
              }
            ]
          : []),
        ...(isDeputy
          ? [
              {
                id: 'export',
                label: 'گزارش رسمی و خروجی',
                icon: FileSpreadsheet,
                isActive: false,
                onSelect: () => handleActionSelect(() => setIsExportModalOpen(true))
              },
              {
                id: 'ai_assistant',
                label: 'دستیار هوشمند آمار سمت‌ها',
                icon: Bot,
                isActive: isAiAssistantOpen,
                onSelect: () => handleActionSelect(() => setIsAiAssistantOpen(true))
              }
            ]
          : [])
      ]
    }
  ];

  const companyOrder: CompanyCode[] = ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'];

  const getUserOrderInCompany = (u: User): number => {
    const level = getUserApprovalLevel(u);
    if (level === 'hr_manager') return 0;
    if (level === 'planning_head') return 1;
    return 2;
  };

  const userGroups: { title: string; items: User[] }[] = [
    {
      title: 'مدیریت کل سامانه (دسترسی کامل)',
      items: users.filter(u => isSuperAdminUser(u))
    },
    {
      title: 'اداره کل آموزش، برنامه‌ریزی و تحول اداری',
      items: users.filter(u => u.role === 'admin' && !isSuperAdminUser(u))
    },
    ...companyOrder.map(code => ({
      title: COMPANIES[code].name,
      items: users
        .filter(u => u.role !== 'admin' && u.company === code)
        .sort((a, b) => getUserOrderInCompany(a) - getUserOrderInCompany(b))
    }))
  ].filter(g => g.items.length > 0);

  const activeUserLogo = getOfficialUserLogo(currentUser);

  const renderMenuContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      {/* Sidebar Header */}
      <div className="px-3.5 py-3 border-b border-[#e4e0d8] flex items-center justify-between gap-2">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            {sidebarMode === 'users' ? (
              <>
                <Users className="w-4 h-4 text-[#9c6a1a] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#142233] truncate">
                    ورود کاربران سامانه
                  </div>
                  <div className="text-[10.5px] text-[#5e6c7c] truncate mt-0.5">
                    انتخاب مستقیم نقش بدون رمز عبور
                  </div>
                </div>
              </>
            ) : (
              <span className="text-xs font-bold text-[#142233] truncate">
                منوی قابلیت‌های کاربر
              </span>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#566474] hover:text-[#142233] hover:bg-[#f2efe8] transition-colors cursor-pointer shrink-0"
          title={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
          aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
        >
          {collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#566474] hover:text-[#142233] hover:bg-[#f2efe8] transition-colors cursor-pointer shrink-0"
          aria-label="بستن منو"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Selected User Strip (when inside a user's capabilities menu) */}
      {sidebarMode === 'menu' && (
        <div className="p-2.5 border-b border-[#e4e0d8] bg-[#f7f5f0] space-y-2">
          <div
            className={`flex items-center gap-2.5 ${
              collapsed ? 'justify-center' : ''
            }`}
            title={`${currentUser.name} — ${getUserRoleTitle(currentUser)}`}
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-[#e4e0d8] p-0.5 shrink-0">
              <img
                src={activeUserLogo.src}
                alt={activeUserLogo.alt}
                className="w-full h-full object-contain"
              />
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#142233] truncate">
                  {currentUser.name}
                </div>
                {getUserRoleTitle(currentUser) !== (currentUser.name || '').trim() && (
                  <div className="text-[11px] text-[#5e6c7c] truncate mt-0.5">
                    {getUserRoleTitle(currentUser)}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (onLogout) {
                onLogout();
              } else {
                setSidebarMode('users');
              }
            }}
            title={onLogout ? 'خروج و بازگشت به صفحه ورود' : 'تغییر کاربر / بازگشت به لیست کاربران'}
            className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#233447] bg-white border border-[#d8d4cb] hover:bg-[#f2efe8] hover:text-[#142233] transition-colors cursor-pointer ${
              collapsed ? 'justify-center' : 'justify-center'
            }`}
          >
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{onLogout ? 'خروج / تغییر کاربر' : 'تغییر کاربر (لیست کاربران)'}</span>}
          </button>
        </div>
      )}

      {/* Main Nav Content: Users List OR Selected User Capabilities */}
      <nav
        aria-label={
          sidebarMode === 'users' ? 'فهرست کاربران سامانه' : 'منوی قابلیت‌های کاربر'
        }
        className="p-2.5 space-y-4 flex-1 overflow-y-auto"
      >
        {sidebarMode === 'users' ? (
          <>
            {userGroups.map(group => (
              <div key={group.title} className="space-y-1">
                {!collapsed && (
                  <div className="px-2 py-1 text-[11px] font-semibold text-[#5e6c7c]">
                    {group.title}
                  </div>
                )}
                <div className="space-y-1">
                  {group.items.map(u => {
                    const logo = getOfficialUserLogo(u);
                    const isCurrent = u.personnelCode === currentUser.personnelCode;

                    return (
                      <button
                        key={u.personnelCode}
                        type="button"
                        onClick={() => handleSelectUserAndEnter(u)}
                        title={`${u.name} — ${getUserRoleTitle(u)}`}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-right transition-colors cursor-pointer ${
                          collapsed ? 'justify-center' : ''
                        } ${
                          isCurrent
                            ? 'bg-[#faf6ee] border-[#c9a363] text-[#142233] hover:bg-[#f5eedf]'
                            : 'bg-white border-[#e4e0d8] text-[#233447] hover:bg-[#f7f5f0] hover:border-[#c9a363]/50'
                        }`}
                      >
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-[#e4e0d8] p-0.5 shrink-0">
                          <img
                            src={logo.src}
                            alt={logo.alt}
                            className="w-full h-full object-contain"
                          />
                        </span>
                        {!collapsed && (
                          <>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-[#142233] truncate">
                                {u.name}
                              </div>
                              {getUserRoleTitle(u) !== (u.name || '').trim() && (
                                <div className="text-[11px] text-[#5e6c7c] truncate mt-0.5">
                                  {getUserRoleTitle(u)}
                                </div>
                              )}
                            </div>
                            <ChevronLeft className="w-3.5 h-3.5 text-[#8c96a2] shrink-0" />
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        ) : (
          groups.map((group, groupIndex) => (
            <div
              key={group.title}
              className={`space-y-1 ${
                groupIndex > 0 ? 'pt-3 border-t border-[#e8e4dc]' : ''
              }`}
            >
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[10.5px] font-semibold text-[#6b7785]">
                  {group.title}
                </div>
              )}
              <div className="space-y-1">
                {group.items.map(item => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onSelect}
                      title={item.label}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer text-right ${
                        collapsed ? 'justify-center' : ''
                      } ${
                        item.isActive
                          ? 'bg-[#1b2e44] text-white font-bold shadow-xs'
                          : 'text-[#233447] hover:bg-[#f2efe8] hover:text-[#142233] font-medium'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          item.isActive ? 'text-[#e0bc78]' : 'text-[#627080]'
                        }`}
                      />
                      {!collapsed && (
                        <span className="truncate leading-snug">{item.label}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Right-Side Menu */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 transition-all duration-150 bg-white/95 border-[#d5d2c9] shadow-xs ${
          isFullBleed
            ? 'relative z-10 border-l'
            : 'rounded-2xl border'
        } ${isCollapsed ? 'w-[68px]' : 'w-[288px]'}`}
      >
        {renderMenuContent(isCollapsed)}
      </aside>

      {/* Mobile Slide-Over Right Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0d1622]/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-80 max-w-[85vw] bg-white h-full border-l border-[#d5d2c9] shadow-2xl">
            {renderMenuContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
