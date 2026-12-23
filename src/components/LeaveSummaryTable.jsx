import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  FileDown,
  FileSpreadsheet,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { useLeave } from '../context/LeaveContext';
import { downloadLeaveSlipPdf } from '../utils/exportPdf';
import { downloadLeaveSummaryExcel, downloadIndividualLeaveSummaryExcel } from '../utils/exportLeaveSummaryExcel';
import { getCurrentFiscalYearBE, getFiscalYearInfo } from '../utils/thaiDate';
import { DEPARTMENT_OPTIONS } from './RegisterView';
import EmptyState from './EmptyState';

// รายการประเภทการลาครบทุกประเภทตามระเบียบราชการและระบบ SmartLeave (11 ประเภท)
export const ALL_LEAVE_TYPES = [
  'ลาพักผ่อน',
  'ลากิจ',
  'ลาป่วย',
  'ลาคลอดบุตร',
  'ลาไปช่วยเหลือภริยาที่คลอดบุตร',
  'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์',
  'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล',
  'ลาไปศึกษา ฝึกอบรม หรือดูงาน',
  'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ',
  'ลาติดตามคู่สมรส',
  'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ',
];

// Helper formatting request ID to SL-0000 (เช่น SL-0001, SL-0015)
export const formatRequestId = (id) => {
  if (id === undefined || id === null || id === '') return '-';
  const str = String(id).trim();
  if (!str) return '-';
  if (str.toUpperCase() === 'PREVIEW') return 'SL-0000';
  const slMatch = str.match(/^SL-(\d+)$/i);
  if (slMatch) return `SL-${slMatch[1].padStart(4, '0')}`;
  const reqMatch = str.match(/^req-(\d+)$/i);
  if (reqMatch) return `SL-${reqMatch[1].padStart(4, '0')}`;
  if (/^\d+$/.test(str)) return `SL-${str.padStart(4, '0')}`;
  if (str.startsWith('SL-') || str.startsWith('sl-')) return str.toUpperCase();
  return `SL-${str}`;
};

export default function LeaveSummaryTable({ requests = null }) {
  const {
    leaveRequests: contextRequests,
    setSelectedLeaveDetail,
    showToast,
    employees = [],
    isAdmin,
    currentUser,
  } = useLeave();

  // Use passed requests or fallback to all leaveRequests from context
  const allRequests = requests || contextRequests || [];

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [downloadingId, setDownloadingId] = useState(null);
  const defaultFiscalYearBE = getCurrentFiscalYearBE();
  const [exportFiscalYearBE, setExportFiscalYearBE] = useState(defaultFiscalYearBE);

  const exportFiscalYearOptions = useMemo(() => {
    const yearsSet = new Set([defaultFiscalYearBE - 1, defaultFiscalYearBE, defaultFiscalYearBE + 1]);
    allRequests.forEach((r) => {
      if (!r) return;
      const d = r.startDate || r.appliedDate || r.dateRange;
      if (d) {
        const fy = getFiscalYearInfo(d)?.fiscalYearBE;
        if (fy) yearsSet.add(fy);
      }
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [allRequests, defaultFiscalYearBE]);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // รายการฝ่าย/กลุ่มงานสังกัด ครบทุกฝ่ายในองค์กร
  const departments = useMemo(() => {
    const set = new Set([
      ...DEPARTMENT_OPTIONS,
      ...(employees || []).map((e) => e?.department).filter(Boolean),
      ...allRequests.map((r) => r?.department).filter(Boolean),
    ]);
    return Array.from(set).filter(Boolean);
  }, [allRequests, employees]);

  // รายการประเภทการลา ครบทุกประเภท 11 ประเภท และประเภทที่มีในระบบ
  const leaveTypes = useMemo(() => {
    const set = new Set(ALL_LEAVE_TYPES);
    allRequests.forEach((r) => {
      if (r?.type) set.add(String(r.type).trim());
    });
    return Array.from(set).filter(Boolean);
  }, [allRequests]);

  // Summary counts
  const summaryCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let checking = 0;
    let cancelled = 0;

    allRequests.forEach((r) => {
      if (r.status === 'อนุมัติ' || r.status === 'approved') approved++;
      else if (r.status === 'ไม่อนุมัติ' || r.status === 'rejected') rejected++;
      else if (r.status === 'อยู่ระหว่างตรวจสอบ' || r.status === 'checking') checking++;
      else if (r.status === 'ยกเลิกวันลา' || r.status === 'ยกเลิกการลา') cancelled++;
      else pending++;
    });

    return {
      total: allRequests.length,
      pending,
      approved,
      rejected,
      checking,
      cancelled,
    };
  }, [allRequests]);

  // Filtered requests based on criteria
  const filteredRequests = useMemo(() => {
    return allRequests.filter((r) => {
      if (!r) return false;
      // 1. Search term match (ID, employee name, department, leave type, reason)
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const idStr = formatRequestId(r.id).toLowerCase();
        const nameStr = String(r.employeeName || '').toLowerCase();
        const deptStr = String(r.department || '').toLowerCase();
        const typeStr = String(r.type || '').toLowerCase();
        const reasonStr = String(r.reason || '').toLowerCase();
        const subStr = String(r.substitute || '').toLowerCase();

        const match =
          idStr.includes(q) ||
          nameStr.includes(q) ||
          deptStr.includes(q) ||
          typeStr.includes(q) ||
          reasonStr.includes(q) ||
          subStr.includes(q);

        if (!match) return false;
      }

      // 2. Status filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'pending') {
          if (r.status !== 'ยังไม่ยื่นเอกสาร' && r.status !== 'รออนุมัติ') return false;
        } else if (statusFilter === 'checking') {
          if (r.status !== 'อยู่ระหว่างตรวจสอบ') return false;
        } else if (statusFilter === 'approved') {
          if (r.status !== 'อนุมัติ' && r.status !== 'approved') return false;
        } else if (statusFilter === 'rejected') {
          if (r.status !== 'ไม่อนุมัติ' && r.status !== 'rejected') return false;
        } else if (statusFilter === 'cancelled') {
          if (r.status !== 'ยกเลิกวันลา' && r.status !== 'ยกเลิกการลา') return false;
        } else if (r.status !== statusFilter) {
          return false;
        }
      }

      // 3. Type filter
      if (typeFilter !== 'all') {
        const reqType = String(r.type || '').trim();
        const filterT = String(typeFilter).trim();
        if (reqType !== filterT && !reqType.includes(filterT) && !filterT.includes(reqType)) {
          return false;
        }
      }

      // 4. Department filter
      if (departmentFilter !== 'all' && r.department !== departmentFilter) {
        return false;
      }

      return true;
    });
  }, [allRequests, searchTerm, statusFilter, typeFilter, departmentFilter]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
  const validCurrentPage = Math.min(currentPage, totalPages);
  const paginatedRequests = useMemo(() => {
    const start = (validCurrentPage - 1) * pageSize;
    return filteredRequests.slice(start, start + pageSize);
  }, [filteredRequests, validCurrentPage, pageSize]);

  // Reset all filters
  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setTypeFilter('all');
    setDepartmentFilter('all');
    setCurrentPage(1);
  };

  // เปิดรายละเอียดจากหน้าตารางสรุป (ซ่อนปุ่มอนุมัติ/ไม่อนุมัติเร็ว แต่ Admin กดแก้ไขใบลาในหน้าต่างรายละเอียดได้)
  const openDetailReadOnly = (req) => {
    if (setSelectedLeaveDetail) {
      setSelectedLeaveDetail({ ...req, __readOnly: true, __startEditing: false });
    }
  };

  // Download single leave PDF slip
  const handleDownloadSinglePdf = async (req, e) => {
    if (e) e.stopPropagation();
    setDownloadingId(req.id);
    try {
      await downloadLeaveSlipPdf(req);
      if (showToast) showToast(`ส่งออกใบลา ${formatRequestId(req.id)} เป็น PDF เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      console.error(err);
      if (showToast) showToast('เกิดข้อผิดพลาดในการดาวน์โหลด PDF', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportIndividualExcel = (req, e) => {
    if (e) e.stopPropagation();
    try {
      const matchedEmp =
        (employees || []).find(
          (emp) =>
            (req.userId && emp.raw_id && String(emp.raw_id) === String(req.userId)) ||
            (req.employeeId && emp.employeeId && String(emp.employeeId).toLowerCase() === String(req.employeeId).toLowerCase()) ||
            (req.employeeEmail && emp.email && String(emp.email).toLowerCase() === String(req.employeeEmail).toLowerCase()) ||
            (req.employeeName && emp.name && String(emp.name).replace(/\s+/g, '') === String(req.employeeName).replace(/\s+/g, ''))
        ) || {
          id: req.employeeId || `emp-${req.id}`,
          raw_id: req.userId,
          employeeId: req.employeeId,
          name: req.employeeName || 'บุคลากร',
          email: req.employeeEmail || req.email || '',
          title: req.title || '',
          department: req.department || '',
          employmentType: req.employmentType || 'ข้าราชการ',
        };

      downloadIndividualLeaveSummaryExcel({
        employee: matchedEmp,
        leaveRequests: allRequests,
        fiscalYearBE: exportFiscalYearBE,
      });
      if (showToast) showToast(`ส่งออกสรุปวันลารายบุคคลของ ${matchedEmp.name} (.xlsx) สำเร็จ`, 'success');
    } catch (err) {
      console.error('Individual Excel export error:', err);
      if (showToast) showToast('เกิดข้อผิดพลาดในการส่งออก Excel รายบุคคล', 'error');
    }
  };

  // Export to Excel (.xlsx) matching official "สรุปวันลา (ส่งกรม).xlsx" format
  const handleExportExcel = () => {
    try {
      downloadLeaveSummaryExcel({
        employees,
        leaveRequests: allRequests,
        fiscalYearBE: exportFiscalYearBE,
        departmentFilter,
      });
      if (showToast) {
        showToast(`ส่งออกบัญชีสรุปวันลา ปีงบประมาณ ${exportFiscalYearBE} (.xlsx) สำเร็จ`, 'success');
      }
    } catch (err) {
      console.error('Export summary Excel error:', err);
      if (showToast) showToast('เกิดข้อผิดพลาดในการส่งออกไฟล์ Excel', 'error');
    }
  };

  // Helper for Status Badge styling
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'อนุมัติ':
      case 'approved':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle className="w-3 h-3 text-emerald-600" />
            <span>อนุมัติ</span>
          </span>
        );
      case 'ไม่อนุมัติ':
      case 'rejected':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3 h-3 text-rose-600" />
            <span>ไม่อนุมัติ</span>
          </span>
        );
      case 'อยู่ระหว่างตรวจสอบ':
      case 'checking':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-300">
            <Clock className="w-3 h-3 text-sky-600" />
            <span>อยู่ระหว่างตรวจสอบ</span>
          </span>
        );
      case 'ยกเลิกวันลา':
      case 'ยกเลิกการลา':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <RotateCcw className="w-3 h-3 text-slate-500" />
            <span>ยกเลิกวันลา</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-800 border border-orange-200">
            <AlertCircle className="w-3 h-3 text-orange-600" />
            <span>{status || 'ยังไม่ยื่นเอกสาร'}</span>
          </span>
        );
    }
  };

  // Helper for Leave Type Badge styling
  const renderTypeBadge = (type) => {
    const typeStr = String(type || '');
    let colorClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (typeStr.includes('ป่วย')) colorClass = 'bg-rose-50 text-rose-800 border-rose-200';
    else if (typeStr.includes('กิจ')) colorClass = 'bg-teal-50 text-teal-800 border-teal-200';
    else if (typeStr.includes('ช่วยเหลือภริยา') || typeStr.includes('ภริยา')) colorClass = 'bg-blue-50 text-blue-800 border-blue-200';
    else if (typeStr.includes('คลอด')) colorClass = 'bg-purple-50 text-purple-800 border-purple-200';
    else if (typeStr.includes('อุปสมบท') || typeStr.includes('ฮัจย์')) colorClass = 'bg-amber-50 text-amber-800 border-amber-200';
    else if (typeStr.includes('ตรวจเลือก') || typeStr.includes('เตรียมพล') || typeStr.includes('ทหาร')) colorClass = 'bg-indigo-50 text-indigo-800 border-indigo-200';
    else if (typeStr.includes('ศึกษา') || typeStr.includes('ฝึกอบรม')) colorClass = 'bg-cyan-50 text-cyan-800 border-cyan-200';
    else if (typeStr.includes('ระหว่างประเทศ')) colorClass = 'bg-violet-50 text-violet-800 border-violet-200';
    else if (typeStr.includes('คู่สมรส')) colorClass = 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200';
    else if (typeStr.includes('ฟื้นฟู')) colorClass = 'bg-orange-50 text-orange-800 border-orange-200';

    return (
      <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold border ${colorClass}`}>
        {typeStr}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Summary Badges & Export Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-700 mr-1 flex items-center space-x-1.5">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>สรุปข้อมูล ({filteredRequests.length} รายการ):</span>
          </span>
          <button
            type="button"
            onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
            className={`px-2.5 py-1 rounded-xl font-semibold transition-colors cursor-pointer border ${
              statusFilter === 'all'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            ทั้งหมด ({summaryCounts.total})
          </button>
          <button
            type="button"
            onClick={() => { setStatusFilter('อนุมัติ'); setCurrentPage(1); }}
            className={`px-2.5 py-1 rounded-xl font-semibold transition-colors cursor-pointer border ${
              statusFilter === 'อนุมัติ' || statusFilter === 'approved'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            อนุมัติแล้ว ({summaryCounts.approved})
          </button>
          <button
            type="button"
            onClick={() => { setStatusFilter('อยู่ระหว่างตรวจสอบ'); setCurrentPage(1); }}
            className={`px-2.5 py-1 rounded-xl font-semibold transition-colors cursor-pointer border ${
              statusFilter === 'อยู่ระหว่างตรวจสอบ' || statusFilter === 'checking'
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
            }`}
          >
            อยู่ระหว่างตรวจสอบ ({summaryCounts.checking})
          </button>
          <button
            type="button"
            onClick={() => { setStatusFilter('ยังไม่ยื่นเอกสาร'); setCurrentPage(1); }}
            className={`px-2.5 py-1 rounded-xl font-semibold transition-colors cursor-pointer border ${
              statusFilter === 'ยังไม่ยื่นเอกสาร' || statusFilter === 'pending'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100'
            }`}
          >
            ยังไม่ยื่นเอกสาร ({summaryCounts.pending})
          </button>
          <button
            type="button"
            onClick={() => { setStatusFilter('ไม่อนุมัติ'); setCurrentPage(1); }}
            className={`px-2.5 py-1 rounded-xl font-semibold transition-colors cursor-pointer border ${
              statusFilter === 'ไม่อนุมัติ' || statusFilter === 'rejected'
                ? 'bg-rose-700 text-white border-rose-700'
                : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
            }`}
          >
            ไม่อนุมัติ ({summaryCounts.rejected})
          </button>
        </div>

        {/* Export Button */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs">
            <Calendar className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-slate-500 font-medium">ปีงบฯ ส่งออก:</span>
            <select
              aria-label="เลือกปีงบประมาณสำหรับส่งออกรายงาน"
              value={exportFiscalYearBE}
              onChange={(e) => setExportFiscalYearBE(Number(e.target.value))}
              className="bg-transparent font-bold text-slate-800 outline-none cursor-pointer"
            >
              {exportFiscalYearOptions.map((y) => (
                <option key={y} value={y}>
                  พ.ศ. {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            title="ส่งออกบัญชีสรุปวันลาเป็นไฟล์ Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>ส่งออก Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="ค้นหาเลขที่คำขอ, ชื่อ, ฝ่าย, เหตุผล..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800 placeholder:text-slate-400"
          />
        </div>

        {/* Filter by Status */}
        <div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-700 cursor-pointer"
          >
            <option value="all">สถานะคำขอ: ทั้งหมด</option>
            <option value="อนุมัติ">อนุมัติ</option>
            <option value="อยู่ระหว่างตรวจสอบ">อยู่ระหว่างตรวจสอบ</option>
            <option value="ยังไม่ยื่นเอกสาร">ยังไม่ยื่นเอกสาร</option>
            <option value="ไม่อนุมัติ">ไม่อนุมัติ</option>
            <option value="cancelled">ยกเลิกวันลา</option>
          </select>
        </div>

        {/* Filter by Leave Type */}
        <div>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-700 cursor-pointer"
          >
            <option value="all">ประเภทการลา: ทั้งหมด</option>
            {leaveTypes.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {/* Filter by Department & Reset */}
        <div className="flex items-center space-x-2">
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-700 cursor-pointer truncate"
          >
            <option value="all">ฝ่าย/กลุ่มงาน: ทั้งหมด</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          {(searchTerm || statusFilter !== 'all' || typeFilter !== 'all' || departmentFilter !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors cursor-pointer flex-shrink-0"
              title="ล้างตัวกรองทั้งหมด"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr className="divide-x divide-slate-200">
                <th className="py-3 px-3 sm:px-4 whitespace-nowrap">เลขที่คำขอ</th>
                <th className="py-3 px-3 sm:px-4 whitespace-nowrap">ผู้ยื่นคำขอ</th>
                <th className="py-3 px-3 sm:px-4 whitespace-nowrap">ประเภทการลา</th>
                <th className="py-3 px-3 sm:px-4 whitespace-nowrap">ช่วงวันที่ลา</th>
                <th className="py-3 px-3 sm:px-4 text-center whitespace-nowrap">จำนวน</th>
                <th className="py-3 px-3 sm:px-4 whitespace-nowrap">วันที่ยื่น</th>
                <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">สถานะ / การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {paginatedRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <EmptyState
                      compact
                      variant="search"
                      title="ไม่พบข้อมูลคำขอลา"
                      description="ไม่มีข้อมูลที่ตรงกับคำค้นหาหรือตัวกรองที่ระบุ ลองล้างตัวกรองเพื่อดูรายการทั้งหมด"
                    />
                  </td>
                </tr>
              ) : (
                paginatedRequests.map((req) => {
                  const emp = (employees || []).find(
                    (e) =>
                      e &&
                      ((req.userId && (e.id === req.userId || e.raw_id === req.userId || String(e.raw_id) === String(req.userId))) ||
                        (req.employeeId && e.employeeId && String(e.employeeId).toLowerCase() === String(req.employeeId).toLowerCase()) ||
                        (req.employeeName && e.name && String(e.name).trim() === String(req.employeeName).trim()))
                  );
                  const avatar =
                    emp?.avatar ||
                    req.avatar ||
                    'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg';

                  return (
                    <tr
                      key={req.id}
                      onClick={() => openDetailReadOnly(req)}
                      className="divide-x divide-slate-200 hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    >
                      {/* Request ID */}
                      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-800 text-[11px] bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 group-hover:border-emerald-300">
                          {formatRequestId(req.id)}
                        </span>
                      </td>

                      {/* Employee Info */}
                      <td className="py-3 px-3 sm:px-4">
                        <div className="flex items-center space-x-2.5 min-w-[160px]">
                          <img
                            src={avatar}
                            alt={req.employeeName}
                            className="w-8 h-8 rounded-full object-cover ring-1 ring-slate-200 flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                              {req.employeeName || emp?.name || 'เจ้าหน้าที่'}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {req.department || emp?.department || '-'}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Leave Type */}
                      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
                        {renderTypeBadge(req.type)}
                      </td>

                      {/* Date Range */}
                      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-700">
                          {req.dateRange}
                        </span>
                      </td>

                      {/* Days */}
                      <td className="py-3 px-3 sm:px-4 text-center whitespace-nowrap">
                        <span className="font-bold text-slate-900 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100">
                          {req.days} วัน
                        </span>
                      </td>

                      {/* Applied Date */}
                      <td className="py-3 px-3 sm:px-4 whitespace-nowrap text-slate-500">
                        {req.appliedDate || '-'}
                      </td>

                      {/* Status & Action Buttons */}
                      <td className="py-3 px-3 sm:px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col items-end gap-1.5">
                          <div>{renderStatusBadge(req.status)}</div>
                          <div className="flex items-center justify-end space-x-1.5">
                            {(isAdmin || (currentUser && (
                              (currentUser.raw_id && req.userId && Number(currentUser.raw_id) === Number(req.userId)) ||
                              (currentUser.employeeId && req.employeeId && String(currentUser.employeeId) === String(req.employeeId))
                            ))) && (
                              <>
                                {/* Export Individual Summary Excel Button */}
                                <button
                                  type="button"
                                  onClick={(e) => handleExportIndividualExcel(req, e)}
                                  className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-700 font-semibold text-[11px] transition-colors inline-flex items-center space-x-1 cursor-pointer"
                                  title="ส่งออกสรุปวันลารายบุคคล (.xlsx) ตามแบบฟอร์มส่งกรม"
                                >
                                  <FileSpreadsheet className="w-3 h-3 text-emerald-600" />
                                  <span>Excel</span>
                                </button>

                                {/* Export PDF Button */}
                                <button
                                  type="button"
                                  onClick={(e) => handleDownloadSinglePdf(req, e)}
                                  disabled={downloadingId === req.id}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 font-semibold text-[11px] transition-colors inline-flex items-center space-x-1 cursor-pointer disabled:opacity-60"
                                  title="ดาวน์โหลดใบลา PDF"
                                >
                                  {downloadingId === req.id ? (
                                    <div className="w-3 h-3 border-2 border-emerald-600/30 border-t-emerald-600 rounded-full animate-spin" />
                                  ) : (
                                    <FileDown className="w-3 h-3 text-emerald-600" />
                                  )}
                                  <span>ดาวน์โหลด</span>
                                </button>
                              </>
                            )}

                            {/* View Detail Button */}
                            <button
                              type="button"
                              onClick={() => openDetailReadOnly(req)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition-colors inline-flex items-center space-x-1 cursor-pointer"
                              title="ดูรายละเอียดคำขอลา"
                            >
                              <FileText className="w-3 h-3 text-slate-500" />
                              <span>ดู</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer: Pagination & Record Count */}
        <div className="px-4 py-3 bg-slate-50/80 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center space-x-2">
            <span>แสดง</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-700 font-semibold cursor-pointer outline-none"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>รายการต่อหน้า (ทั้งหมด {filteredRequests.length} รายการ)</span>
          </div>

          <div className="flex items-center space-x-1.5">
            <span className="mr-2">
              หน้า {validCurrentPage} จาก {totalPages}
            </span>
            <button
              type="button"
              disabled={validCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="หน้าก่อนหน้า"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={validCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="หน้าถัดไป"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
