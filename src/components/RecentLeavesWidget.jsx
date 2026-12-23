import React from 'react';
import {
  FileText,
  ArrowRight,
  Plane,
  Briefcase,
  ChevronRight,
  Plus,
  GraduationCap,
  Globe,
  Heart,
  Shield,
  Award,
} from 'lucide-react';
import { useLeave } from '../context/LeaveContext';
import EmptyState from './EmptyState';

export default function RecentLeavesWidget() {
  const { leaveRequests, setSelectedLeaveDetail, setActiveTab, searchQuery, currentUser } = useLeave();

  // Filter requests for the current user across both D1 and offline mock IDs
  const userRequests = leaveRequests.filter((r) => {
    if (!currentUser) return false;
    const cleanCurrId = String(currentUser.id || currentUser.raw_id || '').replace(/^usr-/, '');
    const cleanReqUserId = String(r.userId || r.user_id || '').replace(/^usr-/, '');
    if (cleanCurrId && cleanReqUserId && cleanCurrId === cleanReqUserId) return true;
    if (currentUser.id && r.employeeId === currentUser.id) return true;
    if (currentUser.employeeId && r.employeeId === currentUser.employeeId) return true;
    if (currentUser.email && r.employeeEmail && r.employeeEmail.toLowerCase() === currentUser.email.toLowerCase()) return true;
    if (currentUser.name && r.employeeName && r.employeeName.trim() === currentUser.name.trim()) return true;
    return false;
  });
  const filtered = searchQuery
    ? userRequests.filter(
        (r) =>
          String(r.type || '').includes(searchQuery) ||
          String(r.dateRange || '').includes(searchQuery) ||
          String(r.status || '').includes(searchQuery) ||
          String(r.reason || '').includes(searchQuery)
      )
    : userRequests;

  // Display top 4 matching the screenshot
  const displayRequests = filtered.slice(0, 4);

  const getLeaveIcon = (typeKey) => {
    switch (typeKey) {
      case 'vacation':
        return <Plane className="w-4 h-4 text-emerald-600 -rotate-45" />;
      case 'personal':
        return (
          <div className="relative">
            <Briefcase className="w-4 h-4 text-emerald-700" />
            <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold text-white">
              +
            </span>
          </div>
        );
      case 'sick':
        return (
          <svg className="w-4 h-4 text-rose-500" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 10.5h-5.5V5c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v5.5H5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5h5.5V19c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5v-5.5H19c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5z" />
          </svg>
        );
      case 'maternity':
        return (
          <svg className="w-4 h-4 text-pink-500" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
          </svg>
        );
      case 'paternity':
        return <Heart className="w-4 h-4 text-sky-500" />;
      case 'ordination':
        return <Award className="w-4 h-4 text-amber-500" />;
      case 'military':
        return <Shield className="w-4 h-4 text-indigo-500" />;
      case 'study':
        return <GraduationCap className="w-4 h-4 text-violet-500" />;
      case 'international':
        return <Globe className="w-4 h-4 text-blue-500" />;
      case 'spouse':
        return <Heart className="w-4 h-4 text-rose-400" />;
      case 'rehab':
        return <Briefcase className="w-4 h-4 text-teal-600" />;
      default:
        return <FileText className="w-4 h-4 text-slate-500" />;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'ยังไม่ยื่นเอกสาร':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-700 whitespace-nowrap">
            ยังไม่ยื่นเอกสาร
          </span>
        );
      case 'อยู่ระหว่างตรวจสอบ':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-yellow-100 text-yellow-800 whitespace-nowrap">
            อยู่ระหว่างตรวจสอบ
          </span>
        );
      case 'อนุมัติ':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#E2F7E7] text-[#15803D] whitespace-nowrap">
            อนุมัติ
          </span>
        );
      case 'ไม่อนุมัติ':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FEE2E2] text-[#DC2626] whitespace-nowrap">
            ไม่อนุมัติ
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-700 whitespace-nowrap">
            {status || 'ยังไม่ยื่นเอกสาร'}
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex flex-col justify-between">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center space-x-2 text-[#134226]">
          <FileText className="w-5 h-5 text-emerald-600" />
          <h3 className="font-bold text-slate-800 text-base font-prompt">
            รายการการลา ล่าสุด
          </h3>
        </div>

        <button
          onClick={() => setActiveTab('history')}
          className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-[#2F855A] hover:bg-[#124B2A] text-white text-xs font-medium transition-all shadow-sm group"
        >
          <span>ดูทั้งหมด</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      {/* Table Header */}
      <div className="hidden sm:grid grid-cols-12 gap-2 py-2.5 px-3 text-xs font-semibold text-slate-500 border-b border-slate-50 mt-1">
        <div className="col-span-3">วันที่ลา</div>
        <div className="col-span-3">ประเภทการลา</div>
        <div className="col-span-2 text-center">จำนวนวัน</div>
        <div className="col-span-3 text-center">สถานะ</div>
        <div className="col-span-1"></div>
      </div>

      {/* Table Rows */}
      <div className="divide-y divide-slate-100 flex-1">
        {displayRequests.length === 0 ? (
          <EmptyState
            compact
            variant={searchQuery ? 'search' : 'default'}
            title={searchQuery ? 'ไม่พบรายการที่ตรงกับการค้นหา' : 'ยังไม่มีรายการลางานล่าสุด'}
            description={
              searchQuery
                ? `ไม่พบข้อมูลที่ตรงกับ "${searchQuery}"`
                : 'เมื่อท่านยื่นคำขอลาพักผ่อน ลากิจ หรือลาป่วย ประวัติจะแสดงขึ้นที่นี่'
            }
          />
        ) : (
          displayRequests.map((req) => (
            <div
              key={req.id}
              onClick={() => setSelectedLeaveDetail(req)}
              className="py-3 px-3 flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center hover:bg-slate-50 rounded-xl cursor-pointer transition-colors group"
            >
              <div className="flex sm:contents items-center justify-between">
                {/* Date */}
                <div className="sm:col-span-3 font-semibold text-xs sm:text-sm text-slate-800">
                  {req.dateRange}
                </div>
                {/* Status Badge on mobile */}
                <div className="sm:hidden">
                  {getStatusBadge(req.status)}
                </div>
              </div>

              <div className="flex sm:contents items-center justify-between text-xs sm:text-sm">
                {/* Leave Type */}
                <div className="sm:col-span-3 flex items-center space-x-2">
                  <span className="p-1 rounded-md bg-slate-50 group-hover:bg-white transition-colors">
                    {getLeaveIcon(req.typeKey)}
                  </span>
                  <span className="font-medium text-slate-700">
                    {req.type}
                  </span>
                </div>

                {/* Days Count */}
                <div className="sm:col-span-2 text-slate-600 font-semibold sm:font-medium sm:text-center">
                  {req.days} วัน
                </div>

                {/* Status Badge on desktop */}
                <div className="hidden sm:flex sm:col-span-3 sm:justify-center">
                  {getStatusBadge(req.status)}
                </div>

                {/* Chevron Arrow */}
                <div className="sm:col-span-1 flex justify-end text-emerald-700">
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

