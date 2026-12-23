import React, { useState, useMemo } from 'react';
import {
  CalendarDays,
  Plus,
  Search,
  Edit3,
  Trash2,
  X,
  Save,
  Sparkles,
  Calendar,
  Filter,
  AlertTriangle,
} from 'lucide-react';
import { useLeave } from '../../context/LeaveContext';
import { getAllCustomHolidaysFormatted, HOLIDAY_TYPE_META } from '../../data/holidays';
import { formatThaiDateBE, getTodayThaiISO } from '../../utils/thaiDate';
import ThaiDatePicker from '../ThaiDatePicker';
import ValidationAlertModal from '../ValidationAlertModal';
import EmptyState from '../EmptyState';

const THAI_WEEKDAYS = [
  'วันอาทิตย์',
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
];

function getWeekdayNameTh(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return '';
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return THAI_WEEKDAYS[d.getDay()] || '';
}

export default function AdminHolidaysView() {
  const {
    customHolidays,
    addCustomHoliday,
    updateCustomHoliday,
    deleteCustomHoliday,
    clearCustomHolidays,
  } = useLeave();

  const currentYear = new Date().getFullYear();
  const todayIso = getTodayThaiISO();

  const [selectedYear, setSelectedYear] = useState('all'); // 'all' | number (AD year)
  const [selectedType, setSelectedType] = useState('all'); // 'all' | 'official' | 'substitute' | 'special'
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state (Add / Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    date: todayIso,
    name: '',
    type: 'official',
    description: '',
  });

  // Delete / Clear Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState(null); // holiday object | { isClearAll: true, year: ... }
  const [isDeleting, setIsDeleting] = useState(false);

  // Validation Alert Popup
  const [validationAlert, setValidationAlert] = useState({
    isOpen: false,
    title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    message: '',
    items: [],
  });

  const allHolidays = useMemo(
    () => getAllCustomHolidaysFormatted(customHolidays || []),
    [customHolidays]
  );

  // Year filter options: currentYear - 2 .. currentYear + 10 plus any year present in holidays
  const yearOptions = useMemo(() => {
    const yearsSet = new Set();
    for (let y = currentYear - 2; y <= currentYear + 10; y++) {
      yearsSet.add(y);
    }
    allHolidays.forEach((h) => yearsSet.add(h.year));
    return Array.from(yearsSet).sort((a, b) => a - b);
  }, [currentYear, allHolidays]);

  const filteredHolidays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allHolidays.filter((h) => {
      if (selectedYear !== 'all' && h.year !== Number(selectedYear)) return false;
      if (selectedType !== 'all' && h.type !== selectedType) return false;
      if (q) {
        const hay = `${h.name} ${h.description} ${h.fullDate} ${h.badge}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allHolidays, selectedYear, selectedType, searchQuery]);

  const upcomingHoliday = useMemo(
    () => allHolidays.find((h) => h.dateStr >= todayIso) || null,
    [allHolidays, todayIso]
  );

  const countInCurrentYear = useMemo(
    () => allHolidays.filter((h) => h.year === currentYear).length,
    [allHolidays, currentYear]
  );

  const openAddModal = () => {
    setEditingHoliday(null);
    setFormData({
      date: selectedYear !== 'all' ? `${selectedYear}-01-01` : todayIso,
      name: '',
      type: 'official',
      description: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (holiday) => {
    setEditingHoliday(holiday);
    setFormData({
      date: holiday.dateStr,
      name: holiday.name || '',
      type: holiday.type || 'official',
      description: holiday.description || '',
    });
    setIsModalOpen(true);
  };

  const handleSaveHoliday = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const missingItems = [];
    if (!formData.date) missingItems.push('วันที่หยุด');
    if (!formData.name.trim()) missingItems.push('ชื่อวันหยุด');
    if (missingItems.length > 0) {
      setValidationAlert({
        isOpen: true,
        title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
        message: '',
        items: missingItems,
      });
      return;
    }

    setIsSaving(true);
    try {
      let ok = false;
      if (editingHoliday) {
        ok = await updateCustomHoliday(editingHoliday.id, {
          date: formData.date,
          name: formData.name.trim(),
          type: formData.type,
          description: formData.description.trim(),
        });
      } else {
        ok = await addCustomHoliday({
          date: formData.date,
          name: formData.name.trim(),
          type: formData.type,
          description: formData.description.trim(),
        });
      }
      if (ok) {
        setIsModalOpen(false);
        setEditingHoliday(null);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.isClearAll) {
        await clearCustomHolidays(deleteTarget.year || null);
      } else {
        await deleteCustomHoliday(deleteTarget.id);
      }
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-5 font-prompt pb-10">
      {/* Page Header */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200/80 flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-6 h-6 text-purple-700" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">
              จัดการวันหยุด
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
              ผู้ดูแลระบบสามารถเพิ่ม แก้ไข หรือลบวันหยุดได้เอง 100% โดยวันหยุดที่กำหนดจะแสดงในปฏิทินการลาและบล็อกไม่ให้ขอลาในวันดังกล่าวอัตโนมัติ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {allHolidays.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({
                  isClearAll: true,
                  year: selectedYear !== 'all' ? Number(selectedYear) : null,
                })
              }
              className="inline-flex items-center space-x-1.5 px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {selectedYear !== 'all'
                  ? `ล้างวันหยุดปี พ.ศ. ${Number(selectedYear) + 543}`
                  : 'ล้างวันหยุดทั้งหมด'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มวันหยุด</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex items-center space-x-3.5">
          <div className="w-11 h-11 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400">วันหยุดทั้งหมดในระบบ</p>
            <p className="text-xl font-bold text-slate-800">{allHolidays.length} วัน</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex items-center space-x-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400">วันหยุดในปี พ.ศ. {currentYear + 543}</p>
            <p className="text-xl font-bold text-slate-800">{countInCurrentYear} วัน</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex items-center space-x-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-400">วันหยุดที่ใกล้จะถึง</p>
            {upcomingHoliday ? (
              <>
                <p className="text-sm font-bold text-slate-800 truncate" title={upcomingHoliday.name}>
                  {upcomingHoliday.name}
                </p>
                <p className="text-[11px] text-amber-700 font-medium">{upcomingHoliday.fullDate}</p>
              </>
            ) : (
              <p className="text-sm font-semibold text-slate-400">ยังไม่มีวันหยุดที่กำหนด</p>
            )}
          </div>
        </div>
      </div>

      {/* Filter Toolbar & Holidays List */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {/* Filters */}
        <div className="p-4 sm:p-5 bg-slate-50/80 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อวันหยุด วันที่ หรือรายละเอียด..."
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center space-x-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="กรองตามปี พ.ศ."
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 outline-none cursor-pointer"
              >
                <option value="all">ทุกปี พ.ศ.</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    พ.ศ. {y + 543}
                  </option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center space-x-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
              <select
                aria-label="กรองตามประเภทวันหยุด"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 outline-none cursor-pointer"
              >
                <option value="all">ทุกประเภทวันหยุด</option>
                <option value="official">วันหยุดราชการ</option>
                <option value="substitute">วันหยุดชดเชย</option>
                <option value="special">วันหยุดพิเศษ</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table (Desktop) & Cards (Mobile) */}
        {filteredHolidays.length === 0 ? (
          <div className="p-8 sm:p-12 text-center space-y-4">
            <EmptyState
              compact
              variant="calendar"
              title={
                allHolidays.length === 0
                  ? 'ยังไม่มีวันหยุดในระบบ'
                  : 'ไม่พบวันหยุดที่ตรงกับเงื่อนไขการค้นหา'
              }
              description={
                allHolidays.length === 0
                  ? 'ระบบลบวันหยุดราชการอัตโนมัติออกทั้งหมดแล้ว ผู้ดูแลระบบสามารถกดปุ่ม "เพิ่มวันหยุด" เพื่อกำหนดวันหยุดได้เองตามต้องการ'
                  : 'ลองเปลี่ยนตัวกรองปี พ.ศ. ประเภทวันหยุด หรือคำค้นหาใหม่อีกครั้ง'
              }
            />
            {allHolidays.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มวันหยุดรายการแรก</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-bold text-slate-500">
                    <th className="py-3.5 px-5 w-52">วันที่ (พ.ศ.)</th>
                    <th className="py-3.5 px-5">ชื่อวันหยุด / รายละเอียด</th>
                    <th className="py-3.5 px-5 w-40 text-center">ประเภท</th>
                    <th className="py-3.5 px-5 w-40">ผู้บันทึก</th>
                    <th className="py-3.5 px-5 w-40 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredHolidays.map((h) => {
                    const meta = HOLIDAY_TYPE_META[h.type] || HOLIDAY_TYPE_META.special;
                    const isPast = h.dateStr < todayIso;
                    return (
                      <tr
                        key={h.id}
                        className={`hover:bg-slate-50/80 transition-colors ${isPast ? 'opacity-75' : ''}`}
                      >
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{h.fullDate}</div>
                          <div className="text-[11px] text-slate-400">
                            {getWeekdayNameTh(h.dateStr)}
                          </div>
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="font-bold text-slate-900">{h.name}</div>
                          {h.description && (
                            <div className="text-xs text-slate-500 mt-0.5">{h.description}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-xs text-slate-500 truncate max-w-[160px]">
                          {h.createdBy || 'ผู้ดูแลระบบ'}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(h)}
                              className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                              title="แก้ไขวันหยุด"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(h)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 font-semibold text-xs transition-colors cursor-pointer"
                              title="ลบวันหยุด"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ลบ</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredHolidays.map((h) => {
                const meta = HOLIDAY_TYPE_META[h.type] || HOLIDAY_TYPE_META.special;
                return (
                  <div key={h.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-purple-700">
                          {h.fullDate} ({getWeekdayNameTh(h.dateStr)})
                        </p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">{h.name}</p>
                        {h.description && (
                          <p className="text-xs text-slate-500 mt-0.5">{h.description}</p>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border flex-shrink-0 ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-[11px] text-slate-400">
                        บันทึกโดย: {h.createdBy || 'ผู้ดูแลระบบ'}
                      </span>
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(h)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-700 text-xs font-semibold"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(h)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-semibold"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Holiday Modal */}
      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#2E6F4E] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
                  <CalendarDays className="w-4 h-4 text-emerald-200" />
                </div>
                <div>
                  <h3 className="font-bold text-base">
                    {editingHoliday ? 'แก้ไขวันหยุด' : 'เพิ่มวันหยุดใหม่'}
                  </h3>
                  <p className="text-[11px] text-emerald-100/85">
                    มีผลกับปฏิทินและฟอร์มขอลาของบุคลากรทุกคนทันที
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/15 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveHoliday} className="p-5 space-y-4 text-xs sm:text-sm">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  วันที่หยุด (พ.ศ.) <span className="text-red-500">*</span>
                </label>
                <ThaiDatePicker
                  value={formData.date}
                  disableHolidays={false}
                  onChange={(val) => setFormData((prev) => ({ ...prev, date: val }))}
                  placeholder="เลือกวันที่หยุด (พ.ศ.)"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  ชื่อวันหยุด <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="เช่น วันขึ้นปีใหม่, วันสงกรานต์, วันหยุดพิเศษหน่วยงาน"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">ประเภทวันหยุด</label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-medium focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none cursor-pointer"
                >
                  <option value="official">วันหยุดราชการ</option>
                  <option value="substitute">วันหยุดชดเชย</option>
                  <option value="special">วันหยุดพิเศษ</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  รายละเอียดเพิ่มเติม <span className="text-slate-400 font-normal">(ไม่บังคับ)</span>
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="ระบุรายละเอียดหรือประกาศเพิ่มเติม (ถ้ามี)..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white font-semibold text-xs shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                >
                  {isSaving ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{editingHoliday ? 'บันทึกการแก้ไข' : 'เพิ่มวันหยุด'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Clear Confirmation Modal */}
      {deleteTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) setDeleteTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-rose-100 overflow-hidden"
          >
            <div className="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-bold text-base">
                  {deleteTarget.isClearAll ? 'ยืนยันการล้างวันหยุด' : 'ยืนยันการลบวันหยุด'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-full hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm">
              {deleteTarget.isClearAll ? (
                <p className="text-slate-700 leading-relaxed">
                  คุณต้องการลบวันหยุดทั้งหมด
                  {deleteTarget.year ? ` ของปี พ.ศ. ${deleteTarget.year + 543}` : ' ในระบบ'} ใช่หรือไม่?
                  เมื่อลบแล้วบุคลากรจะสามารถเลือกขอลาในวันเหล่านั้นได้ตามปกติ
                </p>
              ) : (
                <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-1">
                  <p className="font-bold text-slate-900">{deleteTarget.name}</p>
                  <p className="text-xs text-rose-700 font-medium">
                    วันที่: {formatThaiDateBE(deleteTarget.dateStr)}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeleting ? 'กำลังลบ...' : 'ยืนยันการลบ'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ValidationAlertModal
        isOpen={validationAlert.isOpen}
        title={validationAlert.title}
        message={validationAlert.message}
        items={validationAlert.items}
        onClose={() => setValidationAlert((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
