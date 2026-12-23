import React, { useState, useEffect, useMemo } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { LeaveProvider, useLeave } from './context/LeaveContext';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import LoginView from './components/LoginView';
import RegisterView from './components/RegisterView';
import ForgotPasswordView from './components/ForgotPasswordView';
import PdpaConsentView from './components/PdpaConsentView';
import DashboardView from './components/views/DashboardView';
import AdminDashboardView from './components/views/AdminDashboardView';
import AdminEmployeesView from './components/views/AdminEmployeesView';
import LeaveHistoryView from './components/views/LeaveHistoryView';
import CalendarView from './components/views/CalendarView';
import ApproverView from './components/views/ApproverView';
import AdminCancelApprovalsView from './components/views/AdminCancelApprovalsView';
import ReportsView from './components/views/ReportsView';
import SettingsView from './components/views/SettingsView';
import PdfLayoutEditorView from './components/views/PdfLayoutEditorView';
import LineOaSettingsView from './components/views/LineOaSettingsView';
import AdminD1UsageView from './components/views/AdminD1UsageView';
import AdminTrashView from './components/views/AdminTrashView';
import AdminHolidaysView from './components/views/AdminHolidaysView';
import LeaveSummaryView from './components/views/LeaveSummaryView';
import LeaveRequestModal from './components/LeaveRequestModal';
import LeaveDetailModal from './components/LeaveDetailModal';
import AnnouncementsModal from './components/AnnouncementsModal';
import MobileBottomNav from './components/MobileBottomNav';

function MainLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const { activeTab, isAdmin } = useLeave();

  const activeView = useMemo(() => {
    switch (activeTab) {
      case 'dashboard':
        return isAdmin ? <AdminDashboardView /> : <DashboardView />;
      case 'employees':
        return isAdmin ? <AdminEmployeesView /> : <DashboardView />;
      case 'history':
        return <LeaveHistoryView />;
      case 'calendar':
        return <CalendarView />;
      case 'holidays':
        return isAdmin ? <AdminHolidaysView /> : <CalendarView />;
      case 'approver':
        return isAdmin ? <ApproverView /> : <DashboardView />;
      case 'cancel-approvals':
        return isAdmin ? <AdminCancelApprovalsView /> : <DashboardView />;
      case 'leave-summary':
        return isAdmin ? <LeaveSummaryView /> : <DashboardView />;
      case 'reports':
        return isAdmin ? <ReportsView /> : <DashboardView />;
      case 'pdf-layout':
        return isAdmin ? <PdfLayoutEditorView /> : <DashboardView />;
      case 'line-oa':
        return isAdmin ? <LineOaSettingsView /> : <DashboardView />;
      case 'd1-usage':
        return isAdmin ? <AdminD1UsageView /> : <DashboardView />;
      case 'trash':
        return isAdmin ? <AdminTrashView /> : <DashboardView />;
      case 'settings':
        return <SettingsView />;
      default:
        return isAdmin ? <AdminDashboardView /> : <DashboardView />;
    }
  }, [activeTab, isAdmin]);

  return (
    <div className="flex h-screen h-[100dvh] bg-[#F4F7F5] overflow-hidden">
      {/* Sidebar Navigation */}
      <Sidebar
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        desktopOpen={desktopSidebarOpen}
        onToggleDesktopSidebar={() => setDesktopSidebarOpen((prev) => !prev)}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 overflow-y-auto ${
          desktopSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
        }`}
      >
        {/* Top Navbar */}
        <Header
          onMenuClick={() => setMobileMenuOpen(true)}
          desktopSidebarOpen={desktopSidebarOpen}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((prev) => !prev)}
        />

        {/* Content Body */}
        <main className="flex-1 px-3 sm:px-6 lg:px-8 pb-24 lg:pb-10">
          <div className={desktopSidebarOpen ? 'max-w-7xl mx-auto' : 'max-w-none w-full mx-auto'}>
            <div key={activeTab} className="animate-fade-in-up">
              {activeView}
            </div>
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav onMoreClick={() => setMobileMenuOpen(true)} />

      {/* Global Interactive Modals */}
      <LeaveRequestModal />
      <LeaveDetailModal />
      <AnnouncementsModal />
    </div>
  );
}

function AppContent() {
  const { isAuthenticated, isPdpaAccepted, toast } = useLeave();
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register' | 'forgot-password'
  const [prefilledLoginUser, setPrefilledLoginUser] = useState('');

  // Reset authMode to login once user logs in, so future logouts go back to login screen
  useEffect(() => {
    if (isAuthenticated) {
      setAuthMode('login');
    }
  }, [isAuthenticated]);

  const renderScreen = () => {
    if (!isAuthenticated) {
      if (authMode === 'register') {
        return (
          <RegisterView
            onSwitchToLogin={(username) => {
              if (username && typeof username === 'string') {
                setPrefilledLoginUser(username);
              }
              setAuthMode('login');
            }}
          />
        );
      }
      if (authMode === 'forgot-password') {
        return <ForgotPasswordView onSwitchToLogin={() => setAuthMode('login')} />;
      }
      return (
        <LoginView
          initialEnglishName={prefilledLoginUser}
          onSwitchToRegister={() => setAuthMode('register')}
          onSwitchToForgotPassword={() => setAuthMode('forgot-password')}
        />
      );
    }

    if (!isPdpaAccepted) {
      return <PdpaConsentView />;
    }

    return <MainLayout />;
  };

  return (
    <>
      {renderScreen()}

      {/* Global Toast Notification */}
      {toast?.show && (
        <div className="fixed top-5 right-5 z-[100] animate-in fade-in slide-in-from-top-3 duration-200">
          <div
            className={`flex items-center space-x-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-semibold ${
              toast.type === 'error'
                ? 'bg-red-50 text-red-700 border-red-200'
                : toast.type === 'warning'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : toast.type === 'info'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : 'bg-[#2E6F4E] text-white border-emerald-800/50'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            ) : toast.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
            ) : toast.type === 'info' ? (
              <Info className="w-4 h-4 text-sky-500 flex-shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 flex-shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <LeaveProvider>
      <AppContent />
    </LeaveProvider>
  );
}
