import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  ChevronDown,
  Menu,
  RotateCcw,
  Settings,
  LogOut,
  CheckCircle,
  Clock,
  Info,
  XCircle,
  AlertCircle,
  X,
  User,
  Briefcase,
  Building,
  Mail,
  Phone,
  Shield,
  BadgeCheck,
  Maximize2,
  PanelLeftOpen,
  Calendar,
  ExternalLink,
  Check,
} from 'lucide-react';
import { useLeave, getVacationEntitlement } from '../context/LeaveContext';
import api from '../services/api';
import { formatThaiDateBE, calculateServiceFromHireDate } from '../utils/thaiDate';

// Helper: แสดงชื่อ-สกุล สำหรับมุมขวาบนโดยไม่ต้องใส่คำนำหน้า
export const getDisplayNameWithoutPrefix = (user) => {
  if (!user) return '';
  let fn = (user.firstName || '').trim();
  let ln = (user.lastName || '').trim();

  const prefix = (user.prefix || '').trim();
  if (prefix && fn.startsWith(prefix)) {
    while (fn.startsWith(prefix)) {
      fn = fn.slice(prefix.length).trim();
    }
  }

  const commonPrefixes = [
    'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
    'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
    'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
    'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
  ];
  for (const p of commonPrefixes) {
    if (fn.startsWith(p)) {
      fn = fn.slice(p.length).trim();
    }
  }

  if (fn || ln) {
    return `${fn}${ln ? ' ' + ln : ''}`.trim();
  }

  let name = (user.name || '').trim();
  if (prefix && name.startsWith(prefix)) {
    name = name.slice(prefix.length).trim();
  }
  for (const p of commonPrefixes) {
    if (name.startsWith(p)) {
      name = name.slice(p.length).trim();
      break;
    }
  }
  return name;
};

// Helper: ทำความสะอาดชื่อสำหรับแสดงผล ป้องกันคำนำหน้าซ้ำซ้อน เช่น 'ร้อยเอกร้อยเอกกวิน' -> 'ร้อยเอกกวิน'
export const getCleanDisplayName = (user) => {
  if (!user) return '';
  let name = (user.name || `${user.prefix || ''}${user.firstName || ''} ${user.lastName || ''}`).trim();
  const prefix = (user.prefix || '').trim();
  if (prefix) {
    const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    name = name.replace(new RegExp(`^(${esc}\\s*)+`, 'i'), prefix);
  }
  const commonPrefixes = [
    'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
    'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
    'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
    'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
  ];
  for (const p of commonPrefixes) {
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`^(${esc}\\s*){2,}`, 'i').test(name)) {
      name = name.replace(new RegExp(`^(${esc}\\s*)+`, 'i'), p);
    }
  }
  return name;
};

export default function Header({ onMenuClick, desktopSidebarOpen = true, onToggleDesktopSidebar }) {
  const {
    currentUser,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    resetToDefault,
    activeTab,
    setActiveTab,
    logout,
    isAdmin,
    employees,
    showToast,
    fetchLiveDatabaseData,
  } = useLeave();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isProfilePreviewOpen, setIsProfilePreviewOpen] = useState(false);
  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState(false);
  const [currentDateTime, setCurrentDateTime] = useState(new Date());
  const [hireDateModal, setHireDateModal] = useState({
    isOpen: false,
    loading: false,
    request: null,
    fallbackNotif: null,
    error: '',
  });
  const [hireDateRemark, setHireDateRemark] = useState('');
  const [isProcessingHireDate, setIsProcessingHireDate] = useState(false);

  const openHireDateRequestModal = async (notif) => {
    setIsNotifDropdownOpen(false);
    setHireDateRemark('');
    setHireDateModal({
      isOpen: true,
      loading: true,
      request: null,
      fallbackNotif: notif,
      error: '',
    });

    const match = String(notif?.linkUrl || '').match(/\/hire-date-request\/(\d+)/);
    const reqId = match ? match[1] : null;
    try {
      let reqData = null;
      if (reqId && api?.getHireDateRequestById) {
        const res = await api.getHireDateRequestById(reqId);
        if (res && res.success && res.request) {
          reqData = res.request;
        }
      } else if (api?.getHireDateRequests) {
        const res = await api.getHireDateRequests();
        if (res && res.success && Array.isArray(res.requests)) {
          reqData = res.requests.find((r) => r.status === 'pending') || res.requests[0] || null;
        }
      }
      setHireDateModal((prev) => ({
        ...prev,
        loading: false,
        request: reqData,
        error: reqData ? '' : 'ไม่พบรายละเอียดคำขอแก้ไขวันเริ่มงานนี้ในระบบ',
      }));
    } catch (err) {
      setHireDateModal((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || 'ไม่สามารถโหลดข้อมูลคำขอแก้ไขวันเริ่มงานได้',
      }));
    }
  };

  const handleDecideHireDateRequest = async (action) => {
    const req = hireDateModal.request;
    if (!req || !req.id || isProcessingHireDate) return;
    setIsProcessingHireDate(true);
    try {
      const res =
        action === 'approve'
          ? await api.approveHireDateRequest(req.id, hireDateRemark.trim())
          : await api.rejectHireDateRequest(req.id, hireDateRemark.trim());

      if (res && res.success) {
        if (hireDateModal.fallbackNotif?.id) {
          markNotificationRead(hireDateModal.fallbackNotif.id);
        }
        setHireDateModal((prev) => ({
          ...prev,
          request: {
            ...prev.request,
            status: action === 'approve' ? 'approved' : 'rejected',
            adminRemark: hireDateRemark.trim(),
          },
        }));
        if (showToast) {
          showToast(
            res.message ||
              (action === 'approve'
                ? 'ยืนยันการเปลี่ยนวันเริ่มงานเรียบร้อยแล้ว'
                : 'ปฏิเสธคำขอแก้ไขวันเริ่มงานเรียบร้อยแล้ว'),
            'success'
          );
        }
        if (fetchLiveDatabaseData) {
          fetchLiveDatabaseData(true).catch(() => {});
        }
      } else if (showToast) {
        showToast(res?.message || 'ไม่สามารถดำเนินการคำขอได้', 'error');
      }
    } catch (err) {
      if (showToast) showToast(err?.message || 'เกิดข้อผิดพลาดในการดำเนินการ', 'error');
    } finally {
      setIsProcessingHireDate(false);
    }
  };

  useEffect(() => {
    if (!isProfilePreviewOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsProfilePreviewOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProfilePreviewOpen]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentDateTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const monthsThaiShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const formattedHeaderDate = `${currentDateTime.getDate()} ${monthsThaiShort[currentDateTime.getMonth()]} ${currentDateTime.getFullYear() + 543}`;
  const formattedHeaderTime = currentDateTime.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const profileMenuRef = useRef(null);
  const notifMenuRef = useRef(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target)) {
        setIsNotifDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <>
    <header className="sticky top-0 z-30 flex items-center justify-between px-3 sm:px-6 py-2.5 sm:py-4 bg-[#F4F7F5]/90 backdrop-blur-md">
      {/* Left: Mobile Menu & Desktop Sidebar Toggle */}
      <div className="flex items-center space-x-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="lg:hidden p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer"
          title="เปิดเมนู"
        >
          <Menu className="w-6 h-6" />
        </button>

        {onToggleDesktopSidebar && !desktopSidebarOpen && (
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            className="hidden lg:inline-flex items-center space-x-2 px-3 py-2 rounded-xl border transition-all text-xs font-semibold cursor-pointer shadow-2xs bg-[#2F855A] border-[#2F855A] text-white hover:bg-[#256F4A]"
            title="เปิดแถบเมนูด้านซ้าย"
            aria-label="เปิดแถบเมนูด้านซ้าย"
          >
            <PanelLeftOpen className="w-4 h-4" />
            <span>เปิดเมนู</span>
          </button>
        )}

        <div className={`flex items-center space-x-2 flex-shrink-0 ${desktopSidebarOpen ? 'lg:hidden' : 'lg:flex'}`}>
          <img
            src="/logo.png"
            alt="โลโก้สำนักงานสหกรณ์จังหวัดขอนแก่น"
            className="w-8 h-8 object-contain"
          />
          {!desktopSidebarOpen && (
            <span className="hidden lg:inline font-bold text-sm text-[#2E6F4E] font-prompt">
              SmartLeave
            </span>
          )}
        </div>
      </div>

      {/* Right: Notifications & User Profile */}
      <div className="flex items-center space-x-3 sm:space-x-4">
        {/* Real-time Clock Badge */}
        <div className="hidden xl:flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200/80 shadow-xs text-xs">
          <Clock className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-slate-600 font-medium">{formattedHeaderDate}</span>
          <span className="font-mono font-bold text-[#2F855A] pl-1.5 border-l border-slate-200">
            {formattedHeaderTime} น.
          </span>
        </div>

        {/* Admin System Settings Icon Button (มุมบนขวา ใส่เฉพาะไอคอน) */}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`relative p-2.5 rounded-full border shadow-sm transition-all focus:outline-none cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#2F855A] border-[#2F855A] text-white'
                : 'bg-white border-slate-200/80 text-slate-600 hover:text-emerald-700 hover:border-emerald-200'
            }`}
            title="ตั้งค่าระบบ"
            aria-label="ตั้งค่าระบบ"
          >
            <Settings className="w-5 h-5" />
          </button>
        )}

        {/* Notification Bell Dropdown */}
        <div className="relative" ref={notifMenuRef}>
          <button
            onClick={() => setIsNotifDropdownOpen(!isNotifDropdownOpen)}
            className="relative p-2.5 bg-white rounded-full border border-slate-200/80 shadow-sm text-slate-600 hover:text-emerald-700 hover:border-emerald-200 transition-all focus:outline-none"
            title="การแจ้งเตือน"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[20px] h-5 px-1 bg-red-500 text-white text-[11px] font-bold rounded-full border-2 border-white shadow-sm animate-bounce">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Dropdown Panel */}
          {isNotifDropdownOpen && (
            <div className="absolute right-0 -mr-12 sm:mr-0 mt-3 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <span className="font-semibold text-sm text-slate-800">การแจ้งเตือน</span>
                  {unreadCount > 0 && (
                    <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full font-medium">
                      {unreadCount} ใหม่
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-xs text-emerald-700 hover:text-emerald-800 font-medium"
                  >
                    อ่านทั้งหมด
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-400">
                    ไม่มีการแจ้งเตือนใหม่
                  </div>
                ) : (
                  notifications.map((notif) => {
                    const isRead =
                      notif.read === true ||
                      notif.read === 1 ||
                      notif.read === '1' ||
                      notif.read === 'true' ||
                      notif.isRead === true ||
                      notif.isRead === 1 ||
                      notif.isRead === '1' ||
                      notif.isRead === 'true' ||
                      notif.is_read === true ||
                      notif.is_read === 1 ||
                      notif.is_read === '1' ||
                      notif.is_read === 'true';
                    return (
                    <div
                      key={notif.id}
                      onClick={() => {
                        markNotificationRead(notif.id);
                        const isHireDateNotif =
                          notif.type === 'hire_date_request' ||
                          String(notif.linkUrl || '').startsWith('/hire-date-request/') ||
                          notif.title?.includes('แก้ไขวันเริ่มงาน');
                        if (isAdmin && isHireDateNotif) {
                          openHireDateRequestModal(notif);
                          return;
                        }
                        if (isAdmin && (notif.linkUrl === '/cancel-approvals' || notif.title?.includes('ยกเลิกวันลา') || notif.title?.includes('ยกเลิกการลา'))) {
                          setActiveTab('cancel-approvals');
                          setIsNotifDropdownOpen(false);
                        } else if (isAdmin && notif.linkUrl === '/approver') {
                          setActiveTab('approver');
                          setIsNotifDropdownOpen(false);
                        } else if (!isAdmin && (notif.linkUrl === '/settings' || notif.title?.includes('วันเริ่มงาน'))) {
                          setActiveTab('settings');
                          setIsNotifDropdownOpen(false);
                        } else if (!isAdmin) {
                          setActiveTab('history');
                          setIsNotifDropdownOpen(false);
                        }
                      }}
                      className={`p-3.5 flex items-start space-x-3 cursor-pointer transition-colors ${
                        isRead ? 'bg-white hover:bg-slate-50' : 'bg-emerald-50/50 hover:bg-emerald-50'
                      }`}
                    >
                      <div className="mt-0.5">
                        {notif.type === 'hire_date_request' && (
                          <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                            <Calendar className="w-4 h-4" />
                          </div>
                        )}
                        {notif.type === 'approved' && (
                          <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                            <CheckCircle className="w-4 h-4" />
                          </div>
                        )}
                        {(notif.type === 'pending' || notif.type === 'status') && (
                          <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                            <Clock className="w-4 h-4" />
                          </div>
                        )}
                        {notif.type === 'rejected' && (
                          <div className="w-7 h-7 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                            <XCircle className="w-4 h-4" />
                          </div>
                        )}
                        {notif.type === 'warning' && (
                          <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                            <AlertCircle className="w-4 h-4" />
                          </div>
                        )}
                        {notif.type !== 'hire_date_request' && notif.type !== 'approved' && notif.type !== 'pending' && notif.type !== 'status' && notif.type !== 'rejected' && notif.type !== 'warning' && (
                          <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                            <Info className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs ${isRead ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>
                          {notif.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                          {notif.description}
                        </p>
                        <span className="text-[10px] text-slate-400 mt-1 block">
                          {notif.time}
                        </span>
                      </div>
                      {!isRead && (
                        <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5" />
                      )}
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Pill */}
        <div className="relative" ref={profileMenuRef}>
          <div className="flex items-center space-x-2 pl-1 pr-2 py-1 rounded-full hover:bg-white/80 transition-colors">
            {/* คลิกที่รูปโปรไฟล์โดยตรงเพื่อเปิดดูรูปเต็มและข้อมูล */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsProfileMenuOpen(false);
                setIsProfilePreviewOpen(true);
              }}
              className="relative group rounded-full focus:outline-none"
              title="คลิกเพื่อดูรูปโปรไฟล์เต็มและข้อมูล"
            >
              <img
                src={currentUser?.avatar || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg'}
                alt={currentUser?.name || 'โปรไฟล์'}
                className="w-10 h-10 rounded-full object-cover ring-2 ring-emerald-500/30 group-hover:ring-emerald-600 shadow-sm transition-all group-hover:scale-105 cursor-pointer"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#2F855A] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs">
                <Maximize2 className="w-2.5 h-2.5" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
              className="flex items-center space-x-1.5 pr-1 focus:outline-none"
            >
              <div className="text-left hidden sm:block">
                <div className="text-sm font-semibold text-slate-800 leading-tight">
                  {getDisplayNameWithoutPrefix(currentUser)}
                </div>
                <div className="text-xs text-slate-400 font-normal">
                  {currentUser?.title || ''}
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 ml-0.5" />
            </button>
          </div>

          {/* Profile Menu Dropdown */}
          {isProfileMenuOpen && (
            <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-xs sm:w-72 bg-white rounded-2xl shadow-xl border border-slate-100 p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="p-3 border-b border-slate-100 flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    setIsProfilePreviewOpen(true);
                  }}
                  className="flex-shrink-0 group relative rounded-full"
                  title="ดูรูปโปรไฟล์เต็ม"
                >
                  <img
                    src={currentUser?.avatar || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg'}
                    alt={currentUser?.name || 'โปรไฟล์'}
                    className="w-11 h-11 rounded-full object-cover ring-2 ring-emerald-500/30 group-hover:ring-emerald-600 transition-all"
                  />
                </button>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 font-medium">เข้าสู่ระบบในชื่อ</p>
                  <p className="text-sm font-semibold text-slate-800 mt-0.5 truncate">{getDisplayNameWithoutPrefix(currentUser)}</p>
                  <p className="text-xs text-emerald-700 font-medium truncate">{currentUser?.department || ''}</p>
                </div>
              </div>

              {/* Menu options */}
              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    setIsProfilePreviewOpen(true);
                  }}
                  className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
                >
                  <User className="w-4 h-4 text-emerald-600" />
                  <span>ดูรูปโปรไฟล์เต็มและข้อมูล</span>
                </button>
                <button
                  onClick={() => {
                    setActiveTab('settings');
                    setIsProfileMenuOpen(false);
                  }}
                  className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Settings className="w-4 h-4 text-slate-400" />
                  <span>การตั้งค่าข้อมูลส่วนตัว</span>
                </button>
                <button
                  onClick={() => {
                    resetToDefault();
                    setIsProfileMenuOpen(false);
                  }}
                  className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="w-4 h-4 text-slate-400" />
                  <span>รีเฟรชข้อมูลจากฐานข้อมูล</span>
                </button>
                <button
                  onClick={() => {
                    if (window.confirm('คุณต้องการออกจากระบบหรือไม่?')) {
                      setIsProfileMenuOpen(false);
                      logout();
                    }
                  }}
                  className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut className="w-4 h-4 text-red-500" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>

    {/* Full Profile Photo & User Info Modal */}
    {isProfilePreviewOpen && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={() => setIsProfilePreviewOpen(false)}
      >
        <div
          className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="px-6 py-4 bg-[#2E6F4E] text-white flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-emerald-300">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-base sm:text-lg font-prompt">ข้อมูลโปรไฟล์ผู้ใช้งาน</h3>
                <p className="text-[11px] text-emerald-200">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsProfilePreviewOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/15 text-emerald-100 hover:text-white transition-colors"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Body: Full Photo + Info */}
          <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left: Full Profile Image */}
            <div className="md:col-span-5 flex flex-col items-center space-y-3">
              <div className="w-full aspect-square max-w-[260px] rounded-2xl overflow-hidden bg-slate-100 border-2 border-emerald-100 shadow-md flex items-center justify-center">
                <img
                  src={currentUser?.avatar || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg'}
                  alt={currentUser?.name || 'โปรไฟล์'}
                  className="w-full h-full object-contain bg-slate-900/5"
                />
              </div>
              <span
                className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                  isAdmin
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {isAdmin ? <Shield className="w-3.5 h-3.5 text-amber-600" /> : <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />}
                <span>{isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ / พนักงาน'}</span>
              </span>
            </div>

            {/* Right: User Information */}
            <div className="md:col-span-7 space-y-3.5 text-xs sm:text-sm">
              <div className="pb-3 border-b border-slate-100">
                <h4 className="text-lg sm:text-xl font-bold text-slate-900 font-prompt">
                  {getDisplayNameWithoutPrefix(currentUser) || '-'}
                </h4>
                {currentUser?.englishName && (
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{currentUser.englishName}</p>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start space-x-2.5">
                  <Briefcase className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[11px] text-slate-400 block">ตำแหน่งงาน</span>
                    <span className="font-semibold text-slate-800">{currentUser?.title || '-'}</span>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5">
                  <Building className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[11px] text-slate-400 block">ฝ่าย / กลุ่มงาน</span>
                    <span className="font-semibold text-slate-800">{currentUser?.department || '-'}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] text-slate-400 block">ประเภทบุคลากร</span>
                    <span className="font-semibold text-slate-800 text-xs">
                      {currentUser?.employmentType || 'ข้าราชการ'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] text-slate-400 block">เพศ</span>
                    <span className="font-semibold text-slate-800 text-xs">
                      {currentUser?.gender || '-'}
                    </span>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5 pt-1">
                  <Calendar className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[11px] text-slate-400 block">วัน/เดือน/ปีที่เริ่มงาน</span>
                    {(() => {
                      const hDate = currentUser?.hireDate || currentUser?.hire_date || '';
                      const calc = calculateServiceFromHireDate(hDate);
                      return (
                        <span className="font-medium text-slate-700">
                          {hDate ? formatThaiDateBE(hDate) : 'ยังไม่ได้ระบุ'}
                          {calc ? ` (อายุงาน ${calc.label})` : ''}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-start space-x-2.5 pt-1">
                  <Mail className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">อีเมล</span>
                    <span className="font-medium text-slate-700 break-all">{currentUser?.email || '-'}</span>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5">
                  <Phone className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[11px] text-slate-400 block">เบอร์โทรศัพท์</span>
                    <span className="font-medium text-slate-700">{currentUser?.phone || '-'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={() => {
                setIsProfilePreviewOpen(false);
                setActiveTab('settings');
              }}
              className="px-4 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-xs"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>แก้ไขข้อมูลส่วนตัว</span>
            </button>
            <button
              type="button"
              onClick={() => setIsProfilePreviewOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-200/70 text-xs font-semibold transition-colors"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Admin Modal: ตรวจสอบและยืนยันคำขอแก้ไขวัน/เดือน/ปีที่เริ่มงาน */}
    {hireDateModal.isOpen && (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={() => setHireDateModal((prev) => ({ ...prev, isOpen: false }))}
      >
        <div
          className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 bg-gradient-to-r from-[#2E6F4E] to-[#38845D] text-white flex items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-5 h-5 text-emerald-100" />
              </div>
              <div>
                <h3 className="font-bold text-base leading-tight">
                  ยืนยันคำขอแก้ไขวันเริ่มงาน
                </h3>
                <p className="text-[11px] text-emerald-100/90 mt-0.5">
                  ตรวจสอบข้อมูลพนักงานก่อนยืนยันการเปลี่ยนแปลง
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setHireDateModal((prev) => ({ ...prev, isOpen: false }))}
              className="p-1.5 rounded-full hover:bg-white/15 transition-colors"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-4 text-xs sm:text-sm max-h-[75vh] overflow-y-auto">
            {hireDateModal.loading ? (
              <div className="py-10 flex flex-col items-center justify-center text-slate-500 space-y-2">
                <div className="w-7 h-7 border-3 border-emerald-600/30 border-t-emerald-600 rounded-full animate-spin" />
                <span className="text-xs">กำลังโหลดรายละเอียดคำขอ...</span>
              </div>
            ) : hireDateModal.error || !hireDateModal.request ? (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>{hireDateModal.fallbackNotif?.title || 'คำขอแก้ไขวันเริ่มงาน'}</span>
                </p>
                {hireDateModal.fallbackNotif?.description && (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {hireDateModal.fallbackNotif.description}
                  </p>
                )}
                <div className="pt-2 border-t border-amber-200/70 text-xs">
                  สามารถตรวจสอบได้ที่{' '}
                  <a
                    href="https://dpis.cpd.go.th"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-emerald-700 hover:text-emerald-900 underline inline-flex items-center gap-1"
                  >
                    <span>https://dpis.cpd.go.th</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ) : (() => {
              const req = hireDateModal.request;
              const matchedEmp = (employees || []).find(
                (e) =>
                  (e.raw_id && req.userId && Number(e.raw_id) === Number(req.userId)) ||
                  (e.id && req.userId && String(e.id) === `usr-${req.userId}`) ||
                  (e.employeeId && req.employeeCode && e.employeeId === req.employeeCode)
              );
              const effectiveOldHireDate =
                req.oldHireDate ||
                (req.status === 'pending' ? req.currentHireDate : '') ||
                (req.status === 'pending' ? (matchedEmp?.hireDate || matchedEmp?.hire_date || '') : '');
              const oldService = calculateServiceFromHireDate(effectiveOldHireDate);
              const oldYears = oldService
                ? oldService.years
                : Number(req.oldYearsOfService ?? matchedEmp?.yearsOfService ?? 0);
              const oldVacRule = getVacationEntitlement(req.employmentType || 'ข้าราชการ', oldYears);
              const newService = calculateServiceFromHireDate(req.requestedHireDate);
              const newYears = newService ? newService.years : 0;
              const vacRule = getVacationEntitlement(req.employmentType || 'ข้าราชการ', newYears);
              return (
                <>
                  {/* สถานะคำขอ */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-semibold text-slate-500">สถานะคำขอ</span>
                    {req.status === 'pending' && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        รอผู้ดูแลระบบยืนยัน
                      </span>
                    )}
                    {req.status === 'approved' && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ยืนยันการเปลี่ยนเรียบร้อยแล้ว
                      </span>
                    )}
                    {req.status === 'rejected' && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">
                        ไม่อนุมัติคำขอแล้ว
                      </span>
                    )}
                    {req.status === 'superseded' && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        ถูกแทนที่ด้วยคำขอใหม่แล้ว
                      </span>
                    )}
                  </div>

                  {/* ชื่อพนักงาน */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                      <User className="w-4 h-4 text-emerald-600" />
                      <span>ชื่อพนักงาน</span>
                    </div>
                    <p className="text-base font-bold text-slate-800">
                      {req.employeeName || '-'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {[req.position, req.department, req.employmentType].filter(Boolean).join(' • ')}
                    </p>
                  </div>

                  {/* วันเดือนปีที่เริ่มงาน (เดิม vs ที่ต้องการแก้ไข) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-400 block mb-1">
                        วัน/เดือน/ปีที่เริ่มงานเดิม
                      </span>
                      <span className="font-semibold text-slate-700 text-sm">
                        {effectiveOldHireDate
                          ? formatThaiDateBE(effectiveOldHireDate)
                          : oldYears > 0
                          ? `อายุงานเดิม ${oldYears} ปี`
                          : 'ยังไม่ได้ระบุ'}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-1">
                        {effectiveOldHireDate && oldService
                          ? `อายุงานเดิม: ${oldService.label} (${oldVacRule.ruleLabel})`
                          : oldYears > 0
                          ? `ยังไม่เคยระบุวันที่เริ่มงาน (${oldVacRule.ruleLabel})`
                          : `อายุงานเดิม 0 ปี (${oldVacRule.ruleLabel})`}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-emerald-50/80 border-2 border-emerald-300">
                      <span className="text-[11px] font-semibold text-emerald-700 block mb-1">
                        วัน/เดือน/ปีที่เริ่มงานที่ต้องการแก้ไข
                      </span>
                      <span className="font-bold text-emerald-900 text-sm">
                        {formatThaiDateBE(req.requestedHireDate)}
                      </span>
                      {newService && (
                        <span className="block text-[11px] text-emerald-700 mt-1">
                          อายุงานใหม่: <strong>{newService.label}</strong> ({vacRule.ruleLabel})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* ช่องหมายเหตุ Admin (เฉพาะตอนสถานะ pending) */}
                  {req.status === 'pending' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        หมายเหตุผู้ดูแลระบบ (ไม่บังคับ)
                      </label>
                      <input
                        type="text"
                        value={hireDateRemark}
                        onChange={(e) => setHireDateRemark(e.target.value)}
                        placeholder="เช่น ตรวจสอบตรงตามระบบ DPIS แล้ว หรือระบุเหตุผลหากไม่อนุมัติ..."
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      />
                    </div>
                  )}

                  {req.adminRemark && req.status !== 'pending' && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                      <span className="font-semibold text-slate-500">หมายเหตุผู้ดูแลระบบ: </span>
                      {req.adminRemark}
                    </div>
                  )}

                  {/* ข้อความตรวจสอบที่ DPIS ด้านล่าง */}
                  <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 text-xs text-blue-900 flex items-center justify-between flex-wrap gap-2">
                    <span className="font-medium">
                      สามารถตรวจสอบได้ที่{' '}
                      <a
                        href="https://dpis.cpd.go.th"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-blue-700 hover:text-blue-900 underline inline-flex items-center gap-1"
                      >
                        <span>https://dpis.cpd.go.th</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </span>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Footer Buttons */}
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end flex-wrap gap-2">
            {hireDateModal.request?.status === 'pending' ? (
              <>
                <button
                  type="button"
                  disabled={isProcessingHireDate}
                  onClick={() => handleDecideHireDateRequest('reject')}
                  className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>ไม่อนุมัติ</span>
                </button>
                <button
                  type="button"
                  disabled={isProcessingHireDate}
                  onClick={() => handleDecideHireDateRequest('approve')}
                  className="px-5 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
                >
                  {isProcessingHireDate ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>ยืนยันการเปลี่ยนวันเริ่มงาน</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setHireDateModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition-colors"
              >
                ปิดหน้าต่าง
              </button>
            )}
          </div>
        </div>
      </div>
    )}
    </>
  );
}

