import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header, ActiveViewMode } from './components/Header';
import { StatsOverview } from './components/StatsOverview';
import { CompanyFilterBar } from './components/CompanyFilterBar';
import { FilterControls } from './components/FilterControls';
import { PositionTable } from './components/PositionTable';
import { RequestArchiveBanner } from './components/RequestArchiveBanner';
import { RecruitmentRequestModal } from './components/RecruitmentRequestModal';
import { PositionDetailModal } from './components/PositionDetailModal';
import { PositionFormModal } from './components/PositionFormModal';
import { ManualRecruitmentRequestModal } from './components/ManualRecruitmentRequestModal';
import { ExportReportModal } from './components/ExportReportModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { BulkRecruitmentImportModal } from './components/BulkRecruitmentImportModal';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { AnalyticalReportPage } from './components/AnalyticalReportPage';
import { SmartReportBuilderPage } from './components/SmartReportBuilderPage';
import { BpmnWorkflowPage } from './components/BpmnWorkflowPage';
import { SystemHelpPage } from './components/SystemHelpPage';
import { CareerPathPage } from './components/CareerPathPage';
import { OilFacilitiesMapPage } from './components/OilFacilitiesMapPage';
import { WorkforceBalancePage } from './components/WorkforceBalancePage';
import { RecruitmentNeedBankPage } from './components/RecruitmentNeedBankPage';
import { SubmissionControlPage } from './components/SubmissionControlPage';
import { UsageAnalyticsPage } from './components/UsageAnalyticsPage';
import { UserManagementPage } from './components/UserManagementPage';
import {
  getSectionDisplayLabel,
  heartbeatPresence,
  recordUsageEvent,
  removePresenceSession,
  setUsageTrackingContext
} from './utils/usageAnalytics';
import { PositionsAiAssistantDrawer } from './components/PositionsAiAssistantDrawer';
import { PresentationViewerModal } from './components/PresentationViewerModal';
import { SidebarMenu } from './components/SidebarMenu';
import { HomeCapabilitiesSection } from './components/HomeCapabilitiesSection';
import { LoginEntryScreen } from './components/LoginEntryScreen';
import { UniversalExportOverlay } from './components/UniversalExportOverlay';
import { getUserApprovalLevel, isSuperAdminUser } from './utils/approvalWorkflow';
import { User } from './types';
import { AlertCircle, X } from 'lucide-react';

const MainLayout: React.FC = () => {
  const {
    currentUser,
    switchUser,
    resetAllData,
    requestModalPosition,
    detailModalPosition,
    editModalPosition,
    isManualRequestModalOpen,
    isExportModalOpen,
    setIsExportModalOpen,
    isImportModalOpen,
    setIsImportModalOpen,
    isBulkRequestImportModalOpen,
    setIsBulkRequestImportModalOpen,
    setIsAiAssistantOpen,
    actionNotice,
    dismissActionNotice
  } = useApp();
  const [isEntered, setIsEntered] = useState(false);
  const [activeView, setActiveView] = useState<ActiveViewMode>('home');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPresentationOpen, setIsPresentationOpen] = useState(false);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isDeputy =
    currentUser.role === 'admin' || getUserApprovalLevel(currentUser) === 'deputy';
  const canManualRequest =
    isSuperAdmin || getUserApprovalLevel(currentUser) === 'planning_head';

  const handleEnterWorkspace = (user: User) => {
    switchUser(user.personnelCode);
    setUsageTrackingContext(user);
    recordUsageEvent({
      type: 'login',
      label: 'ورود به سامانه',
      section: 'home',
      user
    });
    const nextIsDeputy = user.role === 'admin' || getUserApprovalLevel(user) === 'deputy';
    if (!nextIsDeputy) {
      setIsExportModalOpen(false);
      setIsAiAssistantOpen(false);
    }
    setActiveView('home');
    setIsEntered(true);
  };

  const handleLogoutWorkspace = () => {
    removePresenceSession();
    setIsMobileMenuOpen(false);
    setIsExportModalOpen(false);
    setIsImportModalOpen(false);
    setIsBulkRequestImportModalOpen(false);
    setIsAiAssistantOpen(false);
    setIsEntered(false);
  };

  useEffect(() => {
    if (!isEntered) return;
    setUsageTrackingContext(currentUser);
    recordUsageEvent({
      type: 'view',
      label: `بازدید از ${getSectionDisplayLabel(activeView)}`,
      section: activeView,
      user: currentUser
    });
  }, [isEntered, activeView, currentUser.personnelCode]);

  useEffect(() => {
    if (!isEntered) return;
    heartbeatPresence(currentUser, activeView);
    const interval = window.setInterval(() => {
      heartbeatPresence(currentUser, activeView);
    }, 15_000);
    const onBeforeUnload = () => removePresenceSession();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isEntered, currentUser.personnelCode, activeView]);

  useEffect(() => {
    if (
      !isSuperAdmin &&
      (activeView === 'user_management' ||
        activeView === 'usage_stats' ||
        activeView === 'submission_control')
    ) {
      setActiveView('home');
      return;
    }
    if (!isDeputy) {
      if (
        activeView === 'bpmn' ||
        activeView === 'career' ||
        activeView === 'workforce_balance' ||
        activeView === 'recruitment_need_bank'
      ) {
        setActiveView('home');
      }
      setIsExportModalOpen(false);
      setIsAiAssistantOpen(false);
    }
  }, [isDeputy, isSuperAdmin, activeView, setIsExportModalOpen, setIsAiAssistantOpen]);

  if (!isEntered) {
    return <LoginEntryScreen onEnter={handleEnterWorkspace} />;
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-[#eef1f5] via-[#f4f1ea] to-[#ebe6dd] text-[#152233] flex flex-col font-['Vazirmatn_FD','Vazirmatn',system-ui,sans-serif]">
      {/* Header */}
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
      />

      {/* Workspace Shell: Right-Side Menu + Main Content */}
      <div
        className={
          activeView === 'home'
            ? 'w-full flex flex-col lg:flex-row items-stretch flex-1'
            : 'max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col lg:flex-row items-stretch gap-5 flex-1'
        }
      >
        {/* Right-Side Menu */}
        <SidebarMenu
          activeView={activeView}
          onSelectView={setActiveView}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(prev => !prev)}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          isFullBleed={activeView === 'home'}
          onLogout={handleLogoutWorkspace}
          onOpenPresentation={() => setIsPresentationOpen(true)}
        />

        {/* Main Body */}
        <main className="flex-1 min-w-0 space-y-5 flex flex-col">
          {activeView === 'home' ? (
            <section className="flex-1 flex">
              <div className="w-full min-h-[calc(100vh-76px)] flex-1 flex flex-col justify-between bg-gradient-to-br from-[#eef1f5] via-[#f4f1ea] to-[#ebe6dd]">
                <HomeCapabilitiesSection
                  isDeputy={isDeputy}
                  onSelectView={setActiveView}
                />
              </div>
            </section>
          ) : isDeputy && activeView === 'bpmn' ? (
            <BpmnWorkflowPage onClose={() => setActiveView('home')} />
          ) : isDeputy && activeView === 'career' ? (
            <CareerPathPage onClose={() => setActiveView('home')} />
          ) : activeView === 'analytics' ? (
            <AnalyticsDashboard onClose={() => setActiveView('home')} />
          ) : activeView === 'analytical_report' ? (
            <AnalyticalReportPage onClose={() => setActiveView('home')} />
          ) : activeView === 'smart_report' ? (
            <SmartReportBuilderPage onClose={() => setActiveView('home')} />
          ) : isDeputy && activeView === 'recruitment_need_bank' ? (
            <RecruitmentNeedBankPage onClose={() => setActiveView('home')} />
          ) : isSuperAdmin && activeView === 'submission_control' ? (
            <SubmissionControlPage onClose={() => setActiveView('home')} />
          ) : isSuperAdmin && activeView === 'usage_stats' ? (
            <UsageAnalyticsPage onClose={() => setActiveView('home')} />
          ) : isSuperAdmin && activeView === 'user_management' ? (
            <UserManagementPage onClose={() => setActiveView('home')} />
          ) : isDeputy && activeView === 'workforce_balance' ? (
            <WorkforceBalancePage onClose={() => setActiveView('home')} />
          ) : activeView === 'facilities_map' ? (
            <OilFacilitiesMapPage
              onClose={() => setActiveView('home')}
              onOpenPositions={() => setActiveView('positions')}
            />
          ) : activeView === 'help' ? (
            <SystemHelpPage onClose={() => setActiveView('home')} />
          ) : (
            <>
              {/* Top Metrics Cards */}
              <StatsOverview />

              {/* Company Filter Tabs (or Manager Isolation Badge) */}
              <CompanyFilterBar />

              {/* Search & Filter Dropdowns */}
              <FilterControls />

              {/* Request Preservation & Archive Banner */}
              <RequestArchiveBanner />

              {/* Main Positions Table */}
              <PositionTable />
            </>
          )}
        </main>
      </div>

      {/* Official Footer */}
      <footer
        className={`relative z-10 text-slate-300 text-xs border-t py-6 bg-[#142233] border-[#c9a363]/25 ${
          activeView === 'home' ? 'mt-0' : 'mt-12'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-right">
            <div className="w-8 h-8 flex items-center justify-center shrink-0">
              <img src="/arm.png" alt="نشان وزارت نفت" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="text-slate-200 font-bold">
                وزارت نفت جمهوری اسلامی ایران — معاونت توسعه مدیریت و سرمایه انسانی
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px]">
            <button
              onClick={() => {
                if (confirm('آیا مایلید تمام تغییرات به داده‌های اولیه بازگردد؟')) {
                  resetAllData();
                }
              }}
              className="text-slate-400 hover:text-amber-400 transition-colors"
            >
              بازنشانی داده‌های نمونه اولیه
            </button>
          </div>
        </div>
      </footer>

      {/* Modals (mounted only when open so closed modals never scan large datasets) */}
      {requestModalPosition && <RecruitmentRequestModal />}
      {detailModalPosition && <PositionDetailModal />}
      {editModalPosition !== null && <PositionFormModal />}
      {canManualRequest && isManualRequestModalOpen && <ManualRecruitmentRequestModal />}
      {isDeputy && isExportModalOpen && <ExportReportModal />}
      {isImportModalOpen && <ExcelImportModal />}
      {isBulkRequestImportModalOpen && <BulkRecruitmentImportModal />}
      {isDeputy && <PositionsAiAssistantDrawer />}
      {isPresentationOpen && (
        <PresentationViewerModal onClose={() => setIsPresentationOpen(false)} />
      )}
      <UniversalExportOverlay />

      {actionNotice && (
        <div
          role="alert"
          className={`fixed bottom-5 left-5 right-5 sm:right-auto sm:max-w-md z-[100] rounded-2xl border shadow-2xl p-4 flex items-start gap-3 text-right animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            actionNotice.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-950'
              : actionNotice.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-300 text-emerald-950'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              actionNotice.type === 'error'
                ? 'bg-rose-600 text-white'
                : actionNotice.type === 'warning'
                ? 'bg-amber-500 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <h4 className="text-xs sm:text-[13px] font-bold leading-snug">
              {actionNotice.title}
            </h4>
            <p className="text-[11.5px] leading-relaxed opacity-90">
              {actionNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissActionNotice}
            aria-label="بستن پیام"
            className="p-1 rounded-lg hover:bg-black/5 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}
