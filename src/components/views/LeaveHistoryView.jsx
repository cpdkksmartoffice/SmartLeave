import React, { useState, useMemo } from 'react';
import {
  FileText,
  Search,
  Filter,
  Download,
  Calendar,
  ChevronRight,
  Plane,
  Briefcase,
  PlusCircle,
  FileDown,
  User,
  Users,
  FileSpreadsheet,
} from 'lucide-react';
import { useLeave } from '../../context/LeaveContext';
import { downloadLeaveSlipPdf, downloadCancelLeaveSlipPdf, formatPdfRequestId } from '../../utils/exportPdf';
import { downloadIndividualLeaveSummaryExcel } from '../../utils/exportLeaveSummaryExcel';
import { getFiscalYearInfo, isDateInFiscalYear, isDateInFiscalRound } from '../../utils/thaiDate';
import EmptyState from '../EmptyState';

export default function LeaveHistoryView() {
  const {
    leaveRequests,
    myLeaveRequests,
    doesLeaveBelongToUser,
    currentUser,
    isAdmin,
    setSelectedLeaveDetail,
    setIsRequestModalOpen,
    showToast,
  } = useLeave();

  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [fiscalFilter, setFiscalFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [adminScope, setAdminScope] = useState('all'); // 'all' | 'my' (เฉพาะ Admin เท่านั้นที่เลือกได้)

  // รายการปีงบประมาณและรอบที่มีในระบบ
  const fiscalOptions = useMemo(() => {
    const yearsSet = new Set([2569, 2570]);
    (leaveRequests || []).forEach((r) => {
      const d = r.startDate || r.dateRange;
      if (d) {
        const fy = getFiscalYearInfo(d).fiscalYearBE;
        if (fy) yearsSet.add(fy);
      }
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [leaveRequests]);

  // สำหรับ User ทั่วไป แสดงเฉพาะคำขอลาของตนเองเท่านั้น 100%
  const baseRequests = (leaveRequests || []).filter((r) => {
    if (!isAdmin || adminScope === 'my') {
      return doesLeaveBelongToUser
        ? doesLeaveBelongToUser(r, currentUser)
        : (r.employeeId === currentUser?.id || r.employeeId === currentUser?.employeeId || r.employeeName === currentUser?.name);
    }
    return true;
  });

  const filteredRequests = baseRequests.filter((r) => {
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    const matchType =
      typeFilter === 'all' ||
      r.typeKey === typeFilter ||
      (typeFilter === 'ordination' && r.typeKey === 'hajj');
    const q = search.toLowerCase();
    const matchSearch =
      search === '' ||
      String(r.type || '').toLowerCase().includes(q) ||
      String(r.reason || '').toLowerCase().includes(q) ||
      String(r.dateRange || '').includes(search) ||
      String(r.employeeName || '').toLowerCase().includes(q);

    let matchFiscal = true;
    if (fiscalFilter !== 'all') {
      const [fYear, fRound] = fiscalFilter.split('-');
      const d = r.startDate || r.dateRange;
      if (!isDateInFiscalYear(d, Number(fYear))) {
        matchFiscal = false;
      } else if (fRound && fRound !== 'all' && !isDateInFiscalRound(d, Number(fYear), Number(fRound))) {
        matchFiscal = false;
      }
    }

    return matchStatus && matchType && matchSearch && matchFiscal;
  });

  const handleExportCancelRowPdf = async (req) => {
    setDownloadingId(`cancel-${req.id}`);
    try {
      await downloadCancelLeaveSlipPdf(req);
      if (showToast) showToast('ดาวน์โหลดใบขอยกเลิกวันลาเป็น PDF เรียบร้อยแล้ว', 'success');
    } catch (e) {
      console.error(e);
      if (showToast) showToast('เกิดข้อผิดพลาดในการดาวน์โหลด PDF ยกเลิกวันลา', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportRowPdf = async (req) => {
    setDownloadingId(req.id);
    try {
      await downloadLeaveSlipPdf(req);
      if (showToast) showToast(`ส่งออกใบลา ${formatPdfRequestId(req) || req.id} เป็น PDF สำเร็จ`, 'success');
    } catch (e) {
      console.error(e);
      if (showToast) showToast('เกิดข้อผิดพลาดในการดาวน์โหลด PDF', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const exportToCSV = () => {
    const headers = ['รหัส', 'ชื่อผู้ขอ', 'ประเภทการลา', 'ช่วงวันที่', 'จำนวนวัน', 'สถานะ', 'เหตุผล'];
    const rows = filteredRequests.map((r) => [
      formatPdfRequestId(r) || r.id,
      r.employeeName,
      r.type,
      `"${r.dateRange}"`,
      r.days,
      r.status,
      `"${String(r.reason || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ตรวจสอบสถานะการลา_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'ยังไม่ยื่นเอกสาร':
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-700 border border-orange-200/70">
            ยังไม่ยื่นเอกสาร
          </span>
        );
      case 'อยู่ระหว่างตรวจสอบ':
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800 border border-yellow-200/70">
            อยู่ระหว่างตรวจสอบ
          </span>
        );
      case 'อนุมัติ':
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#DCFCE7] text-[#15803D]">
            อนุมัติ
          </span>
        );
      case 'ไม่อนุมัติ':
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#FEE2E2] text-[#DC2626]">
            ไม่อนุมัติ
          </span>
        );
      case 'ยกเลิกวันลา':
      case 'ยกเลิกการลา':
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            ยกเลิกวันลา
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-700 border border-orange-200/70">
            {status || 'ยังไม่ยื่นเอกสาร'}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <h2 className="text-2xl font-bold text-slate-800 font-prompt">ตรวจสอบสถานะการลา</h2>
            {!isAdmin ? (
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <User className="w-3 h-3" />
                <span>เฉพาะของฉัน</span>
              </span>
            ) : (
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                <Users className="w-3 h-3" />
                <span>ผู้ดูแลระบบ</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {!isAdmin
              ? `ตรวจสอบสถานะการยื่นเอกสารและผลการอนุมัติของคุณ (${currentUser?.name || 'ผู้ใช้งาน'})`
              : 'ตรวจสอบสถานะการยื่นเอกสาร การพิจารณา และผลการอนุมัติคำขอลา'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs mr-1">
              <button
                type="button"
                onClick={() => setAdminScope('all')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center space-x-1.5 ${
                  adminScope === 'all' ? 'bg-[#2F855A] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>คำขอทั้งหมด</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminScope('my')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center space-x-1.5 ${
                  adminScope === 'my' ? 'bg-[#2F855A] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>เฉพาะของฉัน</span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              try {
                downloadIndividualLeaveSummaryExcel({
                  employee: currentUser,
                  leaveRequests: myLeaveRequests && myLeaveRequests.length > 0 ? myLeaveRequests : leaveRequests,
                });
                if (showToast) showToast('ส่งออกบัญชีสรุปวันลารายบุคคล (.xlsx) เรียบร้อยแล้ว', 'success');
              } catch (err) {
                console.error('Export individual Excel error:', err);
                if (showToast) showToast('เกิดข้อผิดพลาดในการส่งออก Excel รายบุคคล', 'error');
              }
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-xs"
            title="ส่งออกบัญชีสรุปวันลารายบุคคลตามแบบฟอร์มส่งกรม (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Excel รายบุคคล</span>
          </button>
          <button
            onClick={exportToCSV}
            className="flex items-center space-x-2 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs sm:text-sm font-medium transition-all shadow-xs"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>CSV</span>
          </button>
          <button
            onClick={() => setIsRequestModalOpen(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>ยื่นคำขอลาใหม่</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-100 space-y-4">
        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-100">
          {[
            { id: 'all', label: 'ทั้งหมด' },
            { id: 'ยังไม่ยื่นเอกสาร', label: 'ยังไม่ยื่นเอกสาร' },
            { id: 'อยู่ระหว่างตรวจสอบ', label: 'อยู่ระหว่างตรวจสอบ' },
            { id: 'อนุมัติ', label: 'อนุมัติ' },
            { id: 'ไม่อนุมัติ', label: 'ไม่อนุมัติ' },
            { id: 'ยกเลิกวันลา', label: 'ยกเลิกวันลา' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                statusFilter === tab.id
                  ? 'bg-[#2F855A] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาตามประเภท, วันที่, หรือเหตุผล..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none text-slate-700"
            >
              <option value="all">ทุกประเภทการลา</option>
              <option value="vacation">ลาพักผ่อน</option>
              <option value="personal">ลากิจส่วนตัว</option>
              <option value="sick">ลาป่วย</option>
              <option value="maternity">ลาคลอดบุตร</option>
              <option value="paternity">ลาไปช่วยเหลือภริยาที่คลอดบุตร</option>
              <option value="ordination">ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์</option>
              <option value="military">ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล</option>
              <option value="study">ลาไปศึกษา ฝึกอบรม หรือดูงาน</option>
              <option value="international">ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ</option>
              <option value="spouse">ลาติดตามคู่สมรส</option>
              <option value="rehab">ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={fiscalFilter}
              onChange={(e) => setFiscalFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none text-slate-700"
            >
              <option value="all">ทุกปีงบประมาณ</option>
              {fiscalOptions.map((y) => (
                <option key={y} value={`${y}-all`}>
                  ปีงบประมาณ {y} (1 ต.ค. {y - 1} – 30 ก.ย. {y})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* History Table & Mobile Cards */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        {/* Desktop Table View (md:block) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold">
              <tr>
                <th className="py-3 px-4">วันที่ลา</th>
                <th className="py-3 px-4">ประเภทการลา</th>
                <th className="py-3 px-4">ผู้ยื่นคำขอ</th>
                <th className="py-3 px-4 text-center">จำนวนวัน</th>
                <th className="py-3 px-4">เหตุผล</th>
                <th className="py-3 px-4 text-center">สถานะ</th>
                <th className="py-3 px-4 text-right">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6">
                    <EmptyState
                      variant={search || statusFilter !== 'all' || typeFilter !== 'all' || fiscalFilter !== 'all' ? 'search' : 'default'}
                      title={search || statusFilter !== 'all' || typeFilter !== 'all' ? 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา' : 'ยังไม่มีประวัติการลาในระบบ'}
                      description={
                        search || statusFilter !== 'all' || typeFilter !== 'all'
                          ? 'ลองปรับเปลี่ยนคำค้นหา หรือรีเซ็ตตัวกรองเพื่อดูรายการทั้งหมด'
                          : 'เมื่อมีการส่งคำขอลา ประวัติและการอนุมัติจะปรากฏในตารางนี้'
                      }
                      actionText={!search && statusFilter === 'all' && typeFilter === 'all' ? 'ยื่นคำขอลาใหม่' : 'ล้างตัวกรอง'}
                      onAction={() => {
                        if (!search && statusFilter === 'all' && typeFilter === 'all') {
                          setIsRequestModalOpen(true);
                        } else {
                          setSearch('');
                          setStatusFilter('all');
                          setTypeFilter('all');
                          setFiscalFilter('all');
                        }
                      }}
                    />
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => setSelectedLeaveDetail(req)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      {req.dateRange}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-medium">{req.type}</span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                      {req.employeeName}
                    </td>
                    <td className="py-3.5 px-4 text-center font-medium">
                      {req.days} วัน
                    </td>
                    <td className="py-3.5 px-4 max-w-xs truncate text-slate-500">
                      {req.reason}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        {getStatusBadge(req.status)}
                        {req.cancelStatus === 'pending' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                            รอพิจารณาขอยกเลิก
                          </span>
                        )}
                        {req.cancelStatus === 'rejected' && req.status !== 'ยกเลิกวันลา' && req.status !== 'ยกเลิกการลา' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-600 border border-red-200">
                            ไม่อนุญาตยกเลิกวันลา
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExportRowPdf(req);
                          }}
                          disabled={downloadingId === req.id}
                          className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-emerald-400 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 text-xs font-medium transition-colors shadow-2xs"
                          title="ดาวน์โหลดใบลาเป็น PDF"
                        >
                          {downloadingId === req.id ? (
                            <div className="w-3.5 h-3.5 border-2 border-emerald-600/30 border-t-emerald-600 rounded-full animate-spin" />
                          ) : (
                            <FileDown className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                          <span className="hidden sm:inline">ใบลา PDF</span>
                        </button>

                        {(req.cancelStatus || req.status === 'ยกเลิกวันลา' || req.cancelDays > 0) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleExportCancelRowPdf(req);
                            }}
                            disabled={downloadingId === `cancel-${req.id}`}
                            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:border-rose-400 bg-white hover:bg-rose-50 text-rose-700 text-xs font-medium transition-colors shadow-2xs"
                            title="ดาวน์โหลดใบขอยกเลิกวันลาเป็น PDF"
                          >
                            {downloadingId === `cancel-${req.id}` ? (
                              <div className="w-3.5 h-3.5 border-2 border-rose-600/30 border-t-rose-600 rounded-full animate-spin" />
                            ) : (
                              <FileDown className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            <span className="hidden sm:inline">ใบยกเลิก PDF</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedLeaveDetail(req)}
                          className="text-emerald-700 hover:text-emerald-800 font-semibold flex items-center space-x-0.5 px-2 py-1.5 rounded-lg hover:bg-emerald-50 transition-colors"
                        >
                          <span>ดูข้อมูล</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View (md:hidden) */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredRequests.length === 0 ? (
            <EmptyState
              compact
              variant={search || statusFilter !== 'all' || typeFilter !== 'all' || fiscalFilter !== 'all' ? 'search' : 'default'}
              title={search || statusFilter !== 'all' || typeFilter !== 'all' ? 'ไม่พบรายการที่ตรงกับเงื่อนไข' : 'ยังไม่มีประวัติการลา'}
              description={
                search || statusFilter !== 'all' || typeFilter !== 'all'
                  ? 'ลองเปลี่ยนคำค้นหาหรือรีเซ็ตตัวกรอง'
                  : 'เมื่อมีการส่งคำขอลา ประวัติจะปรากฏที่นี่'
              }
              actionText={!search && statusFilter === 'all' && typeFilter === 'all' ? 'ยื่นคำขอลาใหม่' : 'ล้างตัวกรอง'}
              onAction={() => {
                if (!search && statusFilter === 'all' && typeFilter === 'all') {
                  setIsRequestModalOpen(true);
                } else {
                  setSearch('');
                  setStatusFilter('all');
                  setTypeFilter('all');
                  setFiscalFilter('all');
                }
              }}
            />
          ) : (
            filteredRequests.map((req) => (
              <div
                key={req.id}
                onClick={() => setSelectedLeaveDetail(req)}
                className="p-3.5 sm:p-4 hover:bg-slate-50/80 active:bg-slate-100 transition-colors cursor-pointer space-y-2.5"
              >
                {/* Top Row: Type & Status */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                      {req.type}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 flex-shrink-0">
                      {req.days} วัน
                    </span>
                  </div>
                  <div className="flex items-center space-x-1 flex-shrink-0">
                    {getStatusBadge(req.status)}
                  </div>
                </div>

                {/* Sub-status badges if any */}
                {(req.cancelStatus === 'pending' || (req.cancelStatus === 'rejected' && req.status !== 'ยกเลิกวันลา')) && (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {req.cancelStatus === 'pending' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                        รอพิจารณาขอยกเลิก
                      </span>
                    )}
                    {req.cancelStatus === 'rejected' && req.status !== 'ยกเลิกวันลา' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-600 border border-red-200">
                        ไม่อนุญาตยกเลิกวันลา
                      </span>
                    )}
                  </div>
                )}

                {/* Date range & Applicant Name */}
                <div className="space-y-1 text-xs text-slate-600 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100">
                  <div className="flex items-center space-x-2">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                    <span className="font-medium text-slate-800">{req.dateRange}</span>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center space-x-2 pt-0.5 text-slate-500">
                      <User className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span className="truncate">{req.employeeName}</span>
                    </div>
                  )}
                  {req.reason && (
                    <p className="text-[11px] text-slate-500 italic truncate pt-0.5">
                      "{req.reason}"
                    </p>
                  )}
                </div>

                {/* Action Toolbar on Card */}
                <div className="flex items-center justify-between pt-1 text-xs">
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExportRowPdf(req);
                      }}
                      disabled={downloadingId === req.id}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-slate-700 text-[11px] font-semibold flex items-center space-x-1 shadow-2xs"
                    >
                      <FileDown className="w-3 h-3 text-emerald-600" />
                      <span>ใบลา</span>
                    </button>

                    {(req.cancelStatus || req.status === 'ยกเลิกวันลา' || req.cancelDays > 0) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleExportCancelRowPdf(req);
                        }}
                        disabled={downloadingId === `cancel-${req.id}`}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold flex items-center space-x-1 shadow-2xs"
                      >
                        <FileDown className="w-3 h-3 text-rose-600" />
                        <span>ใบยกเลิก</span>
                      </button>
                    )}
                  </div>

                  <span className="text-emerald-700 font-bold text-xs flex items-center space-x-0.5">
                    <span>ดูรายละเอียด</span>
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

