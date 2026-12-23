import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Users,
  User,
  RotateCcw,
  X,
  CalendarPlus,
  CalendarX2,
  Search,
  Filter,
  Building2,
  GanttChart,
  LayoutGrid,
} from 'lucide-react';
import { useLeave } from '../../context/LeaveContext';
import { getHolidaysMap } from '../../data/holidays';
import { isLeaveCancellable, isWorkingDaysLeaveType, isWeekendISO } from '../../utils/thaiDate';
import { DEPARTMENT_OPTIONS } from '../RegisterView';
import EmptyState from '../EmptyState';

const MONTHS_THAI = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const THAI_DAY_NAMES = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];
const DAYS_OF_WEEK = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const DAYS_OF_WEEK_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

const LEAVE_TYPE_FILTER_OPTIONS = [
  { key: 'all', label: 'ทุกประเภทการลา' },
  { key: 'vacation', label: 'ลาพักผ่อน' },
  { key: 'sick', label: 'ลาป่วย' },
  { key: 'personal', label: 'ลากิจ' },
  { key: 'maternity', label: 'ลาคลอดบุตร' },
  { key: 'paternity', label: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร' },
  { key: 'ordination', label: 'ลาอุปสมบท / พิธีฮัจย์' },
  { key: 'military', label: 'ลาตรวจเลือก / เตรียมพล' },
  { key: 'study', label: 'ลาไปศึกษา / ฝึกอบรม / ดูงาน' },
  { key: 'international', label: 'ลาปฏิบัติงานองค์กรระหว่างประเทศ' },
  { key: 'spouse', label: 'ลาติดตามคู่สมรส' },
  { key: 'rehab', label: 'ลาฟื้นฟูสมรรถภาพด้านอาชีพ' },
];

const THAI_PREFIXES = [
  'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.', 'นางสาว', 'น.ส.', 'นาง', 'นาย',
  'ผศ.ดร.', 'รศ.ดร.', 'ศ.ดร.', 'ผศ.', 'รศ.', 'ศ.', 'ดร.',
  'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
];

function getShortFirstName(fullName) {
  if (!fullName) return 'ผู้ลา';
  let clean = String(fullName).trim();
  for (const p of THAI_PREFIXES) {
    if (clean.startsWith(p)) {
      clean = clean.slice(p.length).trim();
      break;
    }
  }
  const firstWord = clean.split(/\s+/)[0];
  return firstWord || clean || 'ผู้ลา';
}

function getLeaveVisual(typeKey) {
  switch (typeKey) {
    case 'sick':
      return {
        dot: 'bg-rose-500',
        bar: 'bg-rose-50 text-rose-900 border-rose-200 border-l-rose-500 hover:bg-rose-100/90',
        badge: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    case 'personal':
      return {
        dot: 'bg-amber-400',
        bar: 'bg-amber-50 text-amber-900 border-amber-200 border-l-amber-400 hover:bg-amber-100/90',
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'maternity':
      return {
        dot: 'bg-pink-500',
        bar: 'bg-pink-50 text-pink-900 border-pink-200 border-l-pink-500 hover:bg-pink-100/90',
        badge: 'bg-pink-50 text-pink-800 border-pink-200',
      };
    case 'paternity':
      return {
        dot: 'bg-sky-500',
        bar: 'bg-sky-50 text-sky-900 border-sky-200 border-l-sky-500 hover:bg-sky-100/90',
        badge: 'bg-sky-50 text-sky-800 border-sky-200',
      };
    case 'ordination':
      return {
        dot: 'bg-orange-500',
        bar: 'bg-orange-50 text-orange-900 border-orange-200 border-l-orange-500 hover:bg-orange-100/90',
        badge: 'bg-orange-50 text-orange-800 border-orange-200',
      };
    case 'military':
    case 'study':
    case 'international':
    case 'spouse':
    case 'rehab':
      return {
        dot: 'bg-blue-600',
        bar: 'bg-blue-50 text-blue-900 border-blue-200 border-l-blue-600 hover:bg-blue-100/90',
        badge: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    case 'vacation':
    default:
      return {
        dot: 'bg-emerald-500',
        bar: 'bg-emerald-50 text-emerald-900 border-emerald-200 border-l-emerald-500 hover:bg-emerald-100/90',
        badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
  }
}

function toISODate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDaysISO(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return toISODate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export default function CalendarView() {
  const {
    leaveRequests,
    employees,
    doesLeaveBelongToUser,
    setSelectedLeaveDetail,
    setIsRequestModalOpen,
    openCancelLeaveModal,
    openLeaveRequestForDate,
    currentUser,
    isAdmin,
    customHolidays,
  } = useLeave();

  // ปฏิทินของ User แสดงเฉพาะของตัวเองเท่านั้น ส่วน Admin แสดงของทุกคนเป็นค่าเริ่มต้น
  const [filterMode, setFilterMode] = useState(isAdmin ? 'all' : 'my'); // 'my' | 'all'
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'timeline'
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDayStr, setSelectedDayStr] = useState(null);

  // ตัวกรองด้านบนปฏิทิน: ฝ่าย/แผนก, ประเภทการลา, ค้นหาชื่อพนักงาน
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [timelineOnlyWithLeaves, setTimelineOnlyWithLeaves] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      setFilterMode('my');
    }
  }, [isAdmin]);

  // Live real-time clock (อัปเดตทุกนาทีเพื่อไม่ต้อง re-render ถี่เกินไป)
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const realYear = currentTime.getFullYear();
  const realMonth = currentTime.getMonth();
  const realDate = currentTime.getDate();
  const todayStr = toISODate(realYear, realMonth, realDate);

  const displayDate = new Date(realYear, realMonth + monthOffset, 1);
  const displayYear = displayDate.getFullYear();
  const displayMonth = displayDate.getMonth();
  const displayYearBE = displayYear + 543;

  // รายการปี พ.ศ. สำหรับเลือกในปฏิทิน (ย้อนหลัง 2 ปี และล่วงหน้า 10 ปี)
  const calendarYearOptions = useMemo(() => {
    const minY = Math.min(realYear - 2, displayYear);
    const maxY = Math.max(realYear + 10, displayYear);
    const arr = [];
    for (let y = minY; y <= maxY; y++) arr.push(y);
    return arr;
  }, [realYear, displayYear]);

  const handleSelectMonthYear = (targetYear, targetMonth) => {
    setMonthOffset((targetYear - realYear) * 12 + (targetMonth - realMonth));
  };

  // โหลดวันหยุดราชการสำหรับปีที่แสดง (รวมปีใกล้เคียงกรณีสัปดาห์คาบเกี่ยว ธ.ค.-ม.ค.)
  const holidaysMap = useMemo(() => {
    const mapPrev = getHolidaysMap(displayYear - 1, customHolidays || []);
    const mapCurr = getHolidaysMap(displayYear, customHolidays || []);
    const mapNext = getHolidaysMap(displayYear + 1, customHolidays || []);
    return { ...mapPrev, ...mapCurr, ...mapNext };
  }, [displayYear, customHolidays]);

  // รายการฝ่าย/แผนกทั้งหมดสำหรับ dropdown ตัวกรอง
  const departmentOptions = useMemo(() => {
    const set = new Set(DEPARTMENT_OPTIONS || []);
    (employees || []).forEach((e) => {
      if (e.department) set.add(e.department.trim());
    });
    (leaveRequests || []).forEach((r) => {
      if (r.department) set.add(r.department.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [employees, leaveRequests]);

  // Helper: ตรวจสอบว่าคำขอถูกไม่อนุมัติ หรือถูกยกเลิก (หรือยกเลิกเฉพาะวันที่) หรือไม่
  const isLeaveInactiveOnDate = (req, dayStr) => {
    const status = req.status;
    if (status === 'ไม่อนุมัติ' || status === 'rejected') return true;
    if (
      status === 'ยกเลิกวันลา' ||
      status === 'ยกเลิกการลา' ||
      status === 'ยกเลิก' ||
      status === 'cancelled'
    ) {
      return true;
    }
    if (req.cancelStatus === 'approved') {
      if (dayStr) {
        if (Array.isArray(req.cancelDates) && req.cancelDates.includes(dayStr)) {
          return true;
        }
        if (typeof req.cancelDates === 'string') {
          try {
            const parsed = JSON.parse(req.cancelDates);
            if (Array.isArray(parsed) && parsed.includes(dayStr)) return true;
          } catch (e) {}
        }
        if (
          req.cancelStartDate &&
          dayStr >= req.cancelStartDate &&
          (!req.cancelEndDate || dayStr <= req.cancelEndDate)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const isOwnLeave = (req) => {
    if (!req || !currentUser) return false;
    return doesLeaveBelongToUser
      ? doesLeaveBelongToUser(req, currentUser)
      : (currentUser?.id && req.employeeId === currentUser.id) ||
          (currentUser?.employeeId && req.employeeId === currentUser.employeeId) ||
          (currentUser?.email &&
            req.employeeEmail &&
            req.employeeEmail.toLowerCase() === currentUser.email.toLowerCase()) ||
          (req.employeeName && currentUser?.name && req.employeeName.trim() === currentUser.name.trim());
  };

  const isLeaveActiveOnDate = (req, dayStr) => {
    if (!req.startDate || !req.endDate) return false;
    const startStr = String(req.startDate).slice(0, 10);
    const endStr = String(req.endDate).slice(0, 10);
    if (dayStr < startStr || dayStr > endStr) return false;
    if (isWorkingDaysLeaveType(req.typeKey)) {
      if (isWeekendISO(dayStr) || Boolean(holidaysMap[dayStr])) return false;
    }
    return !isLeaveInactiveOnDate(req, dayStr);
  };

  // รายการคำขอลาที่ผ่านเกณฑ์อนุมัติ + ตัวกรอง (โหมดตนเอง/ทุกคน, ฝ่าย, ประเภทการลา, ค้นหาชื่อ)
  const filteredApprovedLeaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (leaveRequests || []).filter((req) => {
      if (!req.startDate || !req.endDate) return false;
      const statusStr = String(req.status || '').trim().toLowerCase();
      if (statusStr !== 'อนุมัติ' && statusStr !== 'approved') return false;
      if (isLeaveInactiveOnDate(req, null)) return false;

      if (!isAdmin || filterMode === 'my') {
        if (!isOwnLeave(req)) return false;
      } else {
        if (departmentFilter !== 'all') {
          if (String(req.department || '').trim() !== departmentFilter) return false;
        }
        if (q) {
          const hay = `${req.employeeName || ''} ${req.department || ''} ${req.employeeId || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }

      if (typeFilter !== 'all') {
        const tk = String(req.typeKey || '');
        if (tk !== typeFilter && !(typeFilter === 'ordination' && tk === 'hajj')) return false;
      }

      return true;
    });
  }, [leaveRequests, isAdmin, filterMode, departmentFilter, typeFilter, searchQuery, currentUser]);

  // สร้างกริดวันของเดือน (35 หรือ 42 ช่อง ครบอาทิตย์-เสาร์)
  const firstDayIndex = new Date(displayYear, displayMonth, 1).getDay();
  const daysInCurrentMonth = new Date(displayYear, displayMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(displayYear, displayMonth, 0).getDate();

  const { days, monthDays } = useMemo(() => {
    const allDays = [];
    const prevMonthDate = new Date(displayYear, displayMonth - 1, 1);
    const prevY = prevMonthDate.getFullYear();
    const prevM = prevMonthDate.getMonth();

    // Previous month trailing days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const dateStr = toISODate(prevY, prevM, d);
      const dow = new Date(prevY, prevM, d).getDay();
      allDays.push({
        day: d,
        dateStr,
        dayOfWeek: dow,
        isWeekend: dow === 0 || dow === 6,
        isCurrent: false,
        isToday: dateStr === todayStr,
        isPast: dateStr < todayStr,
        holiday: holidaysMap[dateStr] || null,
        events: filteredApprovedLeaves.filter((req) => isLeaveActiveOnDate(req, dateStr)),
      });
    }

    // Current month days
    const currMonthList = [];
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      const dateStr = toISODate(displayYear, displayMonth, d);
      const dow = new Date(displayYear, displayMonth, d).getDay();
      const item = {
        day: d,
        dateStr,
        dayOfWeek: dow,
        isWeekend: dow === 0 || dow === 6,
        isCurrent: true,
        isToday: dateStr === todayStr,
        isPast: dateStr < todayStr,
        holiday: holidaysMap[dateStr] || null,
        events: filteredApprovedLeaves.filter((req) => isLeaveActiveOnDate(req, dateStr)),
      };
      allDays.push(item);
      currMonthList.push(item);
    }

    // Next month leading days
    const targetTotal = allDays.length <= 35 ? 35 : 42;
    const remaining = targetTotal - allDays.length;
    const nextMonthDate = new Date(displayYear, displayMonth + 1, 1);
    const nextY = nextMonthDate.getFullYear();
    const nextM = nextMonthDate.getMonth();
    for (let d = 1; d <= remaining; d++) {
      const dateStr = toISODate(nextY, nextM, d);
      const dow = new Date(nextY, nextM, d).getDay();
      allDays.push({
        day: d,
        dateStr,
        dayOfWeek: dow,
        isWeekend: dow === 0 || dow === 6,
        isCurrent: false,
        isToday: dateStr === todayStr,
        isPast: dateStr < todayStr,
        holiday: holidaysMap[dateStr] || null,
        events: filteredApprovedLeaves.filter((req) => isLeaveActiveOnDate(req, dateStr)),
      });
    }

    return { days: allDays, monthDays: currMonthList };
  }, [
    displayYear,
    displayMonth,
    firstDayIndex,
    daysInCurrentMonth,
    daysInPrevMonth,
    todayStr,
    holidaysMap,
    filteredApprovedLeaves,
  ]);

  // สร้างข้อมูลสำหรับมุมมองไทม์ไลน์ (แนวตั้ง = พนักงาน/แผนก, แนวนอน = วันที่ 1–31)
  const timelineRows = useMemo(() => {
    const monthStartStr = toISODate(displayYear, displayMonth, 1);
    const monthEndStr = toISODate(displayYear, displayMonth, daysInCurrentMonth);
    const q = searchQuery.trim().toLowerCase();

    // รวมรายการพนักงานที่จะแสดงในแนวตั้ง
    let baseList = [];
    if (!isAdmin || filterMode === 'my') {
      if (currentUser) baseList = [currentUser];
    } else {
      const seenKeys = new Set();
      (employees || []).forEach((emp) => {
        const key = String(emp.raw_id || emp.id || emp.employeeId || emp.email || emp.name);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          baseList.push(emp);
        }
      });
      // เผื่อมีคำขอลาของพนักงานที่ยังไม่ได้อยู่ในรายชื่อ employees
      filteredApprovedLeaves.forEach((req) => {
        const matched = baseList.some((emp) => doesLeaveBelongToUser?.(req, emp));
        if (!matched) {
          const synthetic = {
            id: req.userId || req.employeeId || req.employeeName,
            employeeId: req.employeeId,
            email: req.employeeEmail,
            name: req.employeeName || 'เจ้าหน้าที่',
            department: req.department || '-',
          };
          baseList.push(synthetic);
        }
      });

      baseList = baseList.filter((emp) => {
        if (departmentFilter !== 'all') {
          if (String(emp.department || '').trim() !== departmentFilter) return false;
        }
        if (q) {
          const hay = `${emp.name || ''} ${emp.department || ''} ${emp.title || emp.position || ''} ${emp.employeeId || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    const rows = baseList.map((emp) => {
      const empLeavesInMonth = filteredApprovedLeaves.filter((req) => {
        const s = String(req.startDate).slice(0, 10);
        const e = String(req.endDate).slice(0, 10);
        if (e < monthStartStr || s > monthEndStr) return false;
        if (doesLeaveBelongToUser) return doesLeaveBelongToUser(req, emp);
        return (
          (emp.employeeId && req.employeeId === emp.employeeId) ||
          (emp.name && req.employeeName && emp.name.trim() === req.employeeName.trim())
        );
      });

      // แปลงใบลาเป็นแถบต่อเนื่องตามวันที่ 1..daysInCurrentMonth
      const segments = [];
      empLeavesInMonth.forEach((req) => {
        let segStart = null;
        for (let d = 1; d <= daysInCurrentMonth; d++) {
          const iso = toISODate(displayYear, displayMonth, d);
          const active = isLeaveActiveOnDate(req, iso);
          if (active && segStart === null) {
            segStart = d;
          } else if (!active && segStart !== null) {
            const segEnd = d - 1;
            segments.push({
              key: `${req.id}-${segStart}`,
              req,
              startDay: segStart,
              endDay: segEnd,
              span: segEnd - segStart + 1,
              continuesBefore:
                segStart === 1 && isLeaveActiveOnDate(req, addDaysISO(monthStartStr, -1)),
              continuesAfter: false,
            });
            segStart = null;
          }
        }
        if (segStart !== null) {
          const segEnd = daysInCurrentMonth;
          segments.push({
            key: `${req.id}-${segStart}`,
            req,
            startDay: segStart,
            endDay: segEnd,
            span: segEnd - segStart + 1,
            continuesBefore:
              segStart === 1 && isLeaveActiveOnDate(req, addDaysISO(monthStartStr, -1)),
            continuesAfter: isLeaveActiveOnDate(req, addDaysISO(monthEndStr, 1)),
          });
        }
      });

      // จัด lane เผื่อพนักงานมีหลายใบลาซ้อนวันเดียวกัน
      segments.sort((a, b) => a.startDay - b.startDay || b.span - a.span);
      const lanes = [];
      segments.forEach((seg) => {
        let placed = false;
        for (let l = 0; l < lanes.length; l++) {
          if (seg.startDay > lanes[l][lanes[l].length - 1].endDay) {
            lanes[l].push(seg);
            placed = true;
            break;
          }
        }
        if (!placed) lanes.push([seg]);
      });

      return {
        emp,
        lanes,
        segmentCount: segments.length,
      };
    });

    // ถ้ากรองประเภทลา หรือติ๊ก "เฉพาะผู้มีวันลาในเดือนนี้" ให้กรองเฉพาะแถวที่มีรายการลา
    const filteredRows =
      timelineOnlyWithLeaves || typeFilter !== 'all'
        ? rows.filter((r) => r.segmentCount > 0)
        : rows;

    // จัดเรียง: คนที่มีวันลาในเดือนนี้ขึ้นก่อน จากนั้นเรียงตามฝ่ายและชื่อ
    filteredRows.sort((a, b) => {
      if ((b.segmentCount > 0) !== (a.segmentCount > 0)) {
        return b.segmentCount > 0 ? 1 : -1;
      }
      const deptCmp = String(a.emp.department || '').localeCompare(String(b.emp.department || ''), 'th');
      if (deptCmp !== 0) return deptCmp;
      return String(a.emp.name || '').localeCompare(String(b.emp.name || ''), 'th');
    });

    return filteredRows;
  }, [
    displayYear,
    displayMonth,
    daysInCurrentMonth,
    employees,
    currentUser,
    isAdmin,
    filterMode,
    departmentFilter,
    typeFilter,
    searchQuery,
    timelineOnlyWithLeaves,
    filteredApprovedLeaves,
    doesLeaveBelongToUser,
  ]);

  const hasActiveFilters =
    departmentFilter !== 'all' ||
    typeFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    timelineOnlyWithLeaves;

  const resetAllFilters = () => {
    setDepartmentFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
    setTimelineOnlyWithLeaves(false);
  };

  // ข้อมูลวันแบบสดที่ถูกคลิกเลือกเปิดดู
  const selectedDayItem = selectedDayStr
    ? days.find((item) => item.dateStr === selectedDayStr) || null
    : null;

  const myLeaveOnSelectedDay = selectedDayItem
    ? (selectedDayItem.events || []).find((ev) => isOwnLeave(ev)) || null
    : null;

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'อนุมัติ':
        return 'bg-[#DCFCE7] text-[#15803D] border-emerald-200';
      case 'ไม่อนุมัติ':
        return 'bg-[#FEE2E2] text-[#DC2626] border-red-200';
      case 'อยู่ระหว่างตรวจสอบ':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'ยกเลิกวันลา':
      case 'ยกเลิกการลา':
        return 'bg-slate-100 text-slate-600 border-slate-200';
      default:
        return 'bg-orange-100 text-orange-700 border-orange-200';
    }
  };

  // นับจำนวนใบลาที่แสดงอยู่ในเดือนปัจจุบัน
  const leavesInDisplayedMonthCount = useMemo(() => {
    const mStart = toISODate(displayYear, displayMonth, 1);
    const mEnd = toISODate(displayYear, displayMonth, daysInCurrentMonth);
    return filteredApprovedLeaves.filter((req) => {
      const s = String(req.startDate).slice(0, 10);
      const e = String(req.endDate).slice(0, 10);
      return !(e < mStart || s > mEnd);
    }).length;
  }, [filteredApprovedLeaves, displayYear, displayMonth, daysInCurrentMonth]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-2xl font-bold text-slate-800 font-prompt">ปฏิทินการลา</h2>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse hidden sm:inline-block" />
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            ดูตารางการลาแบบปฏิทินเดือนและไทม์ไลน์รายบุคคล ซิงก์ตรงกับวันเวลาปัจจุบัน
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filter toggle: Admin ดูของทุกคน/ของตนเองได้ ส่วน User ถูกล็อกเป็นของตนเอง */}
          {isAdmin ? (
            <div className="bg-white p-1 rounded-xl border border-slate-200 flex space-x-1 shadow-xs">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-[#2F855A] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>ทั้งหมด (ทุกคน)</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('my')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  filterMode === 'my'
                    ? 'bg-[#2F855A] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>เฉพาะของฉัน</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2 bg-emerald-50 text-emerald-800 px-3.5 py-1.5 rounded-xl border border-emerald-200/80 text-xs font-semibold shadow-xs">
              <User className="w-3.5 h-3.5 text-emerald-600" />
              <span>ปฏิทินของฉัน ({currentUser?.name || 'ผู้ใช้งาน'})</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => (openLeaveRequestForDate ? openLeaveRequestForDate(null) : setIsRequestModalOpen(true))}
            className="px-4 py-2 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-sm cursor-pointer"
          >
            {isAdmin ? '+ ขอลา / ลาให้พนักงาน' : '+ ขอลา'}
          </button>
        </div>
      </div>

      {/* Main Calendar Card */}
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-sm border border-slate-100 p-3 sm:p-5 space-y-3.5">
        {/* Top Bar: Month Navigation + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center flex-wrap gap-2">
            <CalendarIcon className="w-5 h-5 text-emerald-600" />
            <h3 className="text-lg sm:text-xl font-bold text-slate-800 font-prompt">
              {MONTHS_THAI[displayMonth]} {displayYearBE}
            </h3>
            <div className="flex items-center space-x-1.5 ml-1">
              <select
                aria-label="เลือกเดือน"
                value={displayMonth}
                onChange={(e) => handleSelectMonthYear(displayYear, Number(e.target.value))}
                className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer"
              >
                {MONTHS_THAI.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                aria-label="เลือกปี พ.ศ."
                value={displayYear}
                onChange={(e) => handleSelectMonthYear(Number(e.target.value), displayMonth)}
                className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer"
              >
                {calendarYearOptions.map((y) => (
                  <option key={y} value={y}>
                    พ.ศ. {y + 543}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* สลับมุมมอง: ปฏิทินเดือน <-> ไทม์ไลน์ */}
            <div className="bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 flex items-center space-x-1">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  viewMode === 'month'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>ปฏิทินเดือน</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  viewMode === 'timeline'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                <GanttChart className="w-3.5 h-3.5" />
                <span>ไทม์ไลน์</span>
              </button>
            </div>

            {/* ปุ่มเลื่อนเดือน */}
            <div className="flex items-center space-x-1.5">
              <button
                type="button"
                onClick={() => setMonthOffset((p) => p - 1)}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
                title="เดือนก่อนหน้า"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset(0)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors flex items-center space-x-1 cursor-pointer ${
                  monthOffset === 0
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
                title="กลับมาเดือนปัจจุบัน"
              >
                <RotateCcw className="w-3 h-3" />
                <span>วันนี้</span>
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset((p) => p + 1)}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
                title="เดือนถัดไป"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Filter Bar: ฝ่าย/แผนก, ประเภทการลา, ค้นหาชื่อพนักงาน */}
        <div className="flex flex-wrap items-center gap-2.5 bg-slate-50/80 border border-slate-200/70 rounded-2xl p-2.5">
          {/* ช่องค้นหาชื่อพนักงาน */}
          {isAdmin && filterMode === 'all' && (
            <div className="relative flex-1 min-w-[180px] sm:max-w-[260px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อพนักงาน..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* กรองตามฝ่าย/แผนก */}
          {isAdmin && filterMode === 'all' && (
            <div className="relative min-w-[170px] flex-1 sm:flex-none sm:w-56">
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="กรองตามฝ่าย/แผนก"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer truncate"
              >
                <option value="all">ทุกฝ่าย / ทุกแผนก</option>
                {departmentOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* กรองตามประเภทการลา */}
          <div className="relative min-w-[160px] flex-1 sm:flex-none sm:w-52">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="กรองตามประเภทการลา"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer"
            >
              {LEAVE_TYPE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* ตัวเลือกเพิ่มเติมสำหรับมุมมองไทม์ไลน์ */}
          {viewMode === 'timeline' && isAdmin && filterMode === 'all' && (
            <label className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 cursor-pointer select-none hover:bg-emerald-50/40">
              <input
                type="checkbox"
                checked={timelineOnlyWithLeaves}
                onChange={(e) => setTimelineOnlyWithLeaves(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="font-medium">เฉพาะผู้มีวันลาเดือนนี้</span>
            </label>
          )}

          {/* ปุ่มล้างตัวกรอง + สรุปจำนวน */}
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-[11px] font-semibold text-slate-500 px-2 py-1 bg-white border border-slate-200/80 rounded-lg">
              {leavesInDisplayedMonthCount} รายการลาในเดือนนี้
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>ล้างตัวกรอง</span>
              </button>
            )}
          </div>
        </div>

        {/* Top Legend Bar (แถบอธิบายสีด้านบนปฏิทินครั้งเดียว) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/60 border border-slate-100 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400 ring-2 ring-purple-100" />
              <span className="font-semibold text-purple-900">วันหยุดราชการ</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span>ลาพักผ่อน</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span>ลาป่วย</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span>ลากิจ</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500" />
              <span>ลาคลอด</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
              <span>ช่วยเหลือภริยาฯ</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
              <span>อุปสมบท/ฮัจย์</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              <span>ลาอื่นๆ</span>
            </span>
          </div>
          <span className="text-[11px] text-slate-400 hidden xl:inline">
            *คลิกที่แถบชื่อเพื่อดูรายละเอียดใบลา หรือคลิกที่ช่องวันเพื่อจัดการวันลา
          </span>
        </div>

        {/* ==================== VIEW 1: MONTH VIEW (รายการแยกในแต่ละช่องวัน) ==================== */}
        {viewMode === 'month' && (
          <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white">
            {/* Days of Week Header */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 text-center text-xs font-bold text-slate-600">
              {DAYS_OF_WEEK.map((d, i) => (
                <div
                  key={d}
                  className={`py-2.5 border-r last:border-r-0 border-slate-200/70 ${
                    i === 0 || i === 6 ? 'bg-slate-200/90 text-rose-600' : ''
                  }`}
                >
                  <span className="sm:hidden">{DAYS_OF_WEEK_SHORT[i]}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>

            {/* Day Cells Grid */}
            <div className="grid grid-cols-7">
              {days.map((item) => {
                const visibleEvents = item.isCurrent ? (item.events || []).slice(0, 3) : [];
                const hiddenCount = item.isCurrent
                  ? Math.max(0, (item.events?.length || 0) - visibleEvents.length)
                  : 0;

                const cellBg = !item.isCurrent
                  ? item.holiday
                    ? 'bg-purple-50/40'
                    : item.isWeekend
                    ? 'bg-slate-200/55'
                    : 'bg-slate-50/40'
                  : item.holiday
                  ? 'bg-purple-100/60 hover:bg-purple-100/80'
                  : item.isWeekend
                  ? 'bg-slate-200/75 hover:bg-slate-200'
                  : item.isToday
                  ? 'bg-emerald-50/50 hover:bg-emerald-50/80'
                  : item.isPast && !isAdmin
                  ? 'bg-slate-50/50 hover:bg-slate-100/60'
                  : 'bg-white hover:bg-emerald-50/25';

                const tooltipText = item.isCurrent
                  ? isAdmin
                    ? item.holiday
                      ? `วันหยุดราชการ: ${item.holiday.name} (คลิกดูรายละเอียดหรือกดขอลา)`
                      : 'คลิกเพื่อดูรายละเอียดการลาหรือกดขอลาในวันนี้'
                    : item.holiday
                    ? `วันหยุดราชการ: ${item.holiday.name} (คลิกดูรายละเอียด)`
                    : item.isPast
                    ? item.events?.length > 0
                      ? 'ผ่านวันที่นี้มาแล้ว (คลิกดูรายละเอียดการลา)'
                      : 'ผ่านวันที่นี้มาแล้ว (ไม่สามารถกดขอลาได้)'
                    : 'คลิกเพื่อดูรายละเอียดการลาในวันนี้'
                  : undefined;

                return (
                  <div
                    key={item.dateStr}
                    onClick={() => {
                      if (item.isCurrent && item.dateStr) {
                        setSelectedDayStr(item.dateStr);
                      }
                    }}
                    title={tooltipText}
                    className={`min-h-[86px] sm:min-h-[118px] p-1 sm:p-1.5 border-r border-b border-slate-200/75 [&:nth-child(7n)]:border-r-0 transition-colors flex flex-col justify-between ${cellBg} ${
                      item.isCurrent ? 'cursor-pointer' : 'cursor-default'
                    } ${item.isToday ? 'ring-2 ring-inset ring-emerald-500/60' : ''}`}
                  >
                    {/* Top: Day number + count / today badge */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] sm:text-xs font-bold leading-none ${
                          item.isToday
                            ? 'w-6 h-6 rounded-full bg-[#2F855A] text-white flex items-center justify-center shadow-xs'
                            : !item.isCurrent
                            ? 'text-slate-300 px-1 py-0.5'
                            : item.holiday
                            ? 'text-purple-900 px-1 py-0.5'
                            : item.isWeekend
                            ? 'text-slate-500 px-1 py-0.5'
                            : item.isPast && !isAdmin
                            ? 'text-slate-400 px-1 py-0.5'
                            : 'text-slate-700 px-1 py-0.5'
                        }`}
                      >
                        {item.day}
                      </span>

                      <div className="flex items-center gap-1">
                        {item.isToday && (
                          <span className="hidden sm:inline text-[9.5px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-md">
                            วันนี้
                          </span>
                        )}
                        {item.isCurrent && item.events && item.events.length > 0 && (
                          <span className="text-[9.5px] font-bold text-emerald-800 bg-emerald-100/90 px-1.5 py-0.5 rounded-full">
                            {item.events.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Body: Holiday + Per-day Leave Items (• ชื่อจริง) */}
                    <div className="space-y-1 mt-1.5 overflow-hidden">
                      {item.isCurrent && item.holiday && (
                        <div
                          className="w-full px-1.5 py-0.5 rounded-md text-[9.5px] sm:text-[10px] font-bold bg-purple-200/80 text-purple-950 border border-purple-300/70 truncate flex items-center gap-1"
                          title={`วันหยุดราชการ: ${item.holiday.name}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-purple-500 flex-shrink-0" />
                          <span className="truncate">{item.holiday.name}</span>
                        </div>
                      )}

                      {visibleEvents.map((ev, i) => {
                        const vis = getLeaveVisual(ev.typeKey);
                        const shortName = getShortFirstName(ev.employeeName);
                        return (
                          <button
                            key={ev.id || i}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLeaveDetail(ev);
                            }}
                            title={`${ev.employeeName || 'ผู้ลา'} — ${ev.type} (${ev.dateRange} • ${ev.days} วัน)`}
                            className={`w-full text-left px-1.5 py-0.5 rounded-md border border-l-[3px] text-[10px] sm:text-[11px] font-semibold flex items-center gap-1 truncate transition-colors cursor-pointer ${vis.bar}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${vis.dot}`} />
                            <span className="truncate">{shortName}</span>
                          </button>
                        );
                      })}

                      {hiddenCount > 0 && (
                        <div className="w-full text-left px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-600 hover:bg-emerald-100/80 hover:text-emerald-800 transition-colors truncate">
                          +{hiddenCount} เพิ่มเติม
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== VIEW 2: TIMELINE VIEW (Rows = Employees/Depts, Cols = Days 1–31) ==================== */}
        {viewMode === 'timeline' && (
          <div className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white">
            {timelineRows.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  compact
                  variant="calendar"
                  title="ไม่พบรายชื่อพนักงานตามเงื่อนไขที่เลือก"
                  description="ลองปรับตัวกรองฝ่าย/แผนก ประเภทการลา หรือล้างคำค้นหาเพื่อดูข้อมูลทั้งหมด"
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[1060px]">
                  {/* Timeline Header Row: Sticky Employee Column + Days 1..31 */}
                  <div className="flex border-b border-slate-200 bg-slate-50/95">
                    <div className="sticky left-0 z-20 w-[200px] sm:w-[235px] flex-shrink-0 px-3.5 py-2.5 bg-slate-50 border-r border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        พนักงาน / แผนก ({timelineRows.length})
                      </span>
                    </div>
                    <div
                      className="flex-1 grid"
                      style={{
                        gridTemplateColumns: `repeat(${daysInCurrentMonth}, minmax(30px, 1fr))`,
                      }}
                    >
                      {monthDays.map((dItem) => (
                        <button
                          key={dItem.dateStr}
                          type="button"
                          onClick={() => setSelectedDayStr(dItem.dateStr)}
                          title={
                            dItem.holiday
                              ? `${dItem.day} ${MONTHS_THAI[displayMonth]} — วันหยุดราชการ: ${dItem.holiday.name}`
                              : `${THAI_DAY_NAMES[dItem.dayOfWeek]}ที่ ${dItem.day} ${MONTHS_THAI[displayMonth]} ${displayYearBE}`
                          }
                          className={`py-1.5 text-center border-r last:border-r-0 border-slate-200/70 transition-colors cursor-pointer ${
                            dItem.isToday
                              ? 'bg-emerald-600 text-white'
                              : dItem.holiday
                              ? 'bg-purple-100/80 text-purple-900 hover:bg-purple-200/70'
                              : dItem.isWeekend
                              ? 'bg-slate-200/85 text-rose-600 hover:bg-slate-300/70'
                              : 'text-slate-600 hover:bg-emerald-50/60'
                          }`}
                        >
                          <div className="text-[9.5px] font-semibold leading-tight opacity-80">
                            {DAYS_OF_WEEK_SHORT[dItem.dayOfWeek]}
                          </div>
                          <div className="text-xs font-bold leading-tight mt-0.5 flex items-center justify-center gap-0.5">
                            <span>{dItem.day}</span>
                          </div>
                          {dItem.holiday && !dItem.isToday && (
                            <span className="block w-1.5 h-1.5 rounded-full bg-purple-500 mx-auto mt-0.5" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Timeline Employee Rows */}
                  <div className="divide-y divide-slate-200/80">
                    {timelineRows.map(({ emp, lanes }) => {
                      const empKey = emp.raw_id || emp.id || emp.employeeId || emp.email || emp.name;
                      const rowLaneCount = Math.max(1, lanes.length);
                      const rowMinHeight = Math.max(46, rowLaneCount * 26 + 14);

                      return (
                        <div
                          key={empKey}
                          className="flex hover:bg-emerald-50/15 transition-colors"
                          style={{ minHeight: `${rowMinHeight}px` }}
                        >
                          {/* Sticky Left: Employee Name & Department */}
                          <div className="sticky left-0 z-10 w-[200px] sm:w-[235px] flex-shrink-0 px-3.5 py-2 bg-white border-r border-slate-200 flex items-center">
                            <div className="min-w-0 w-full">
                              <div className="text-xs font-bold text-slate-800 truncate" title={emp.name}>
                                {emp.name || 'เจ้าหน้าที่'}
                              </div>
                              <div
                                className="text-[10px] text-slate-400 truncate"
                                title={emp.department || ''}
                              >
                                {emp.department || '-'}
                              </div>
                            </div>
                          </div>

                          {/* Right: Days 1..31 Grid + Continuous Leave Bars */}
                          <div className="flex-1 relative">
                            {/* Background day cells (Weekend grey, Holiday soft purple) */}
                            <div
                              className="grid absolute inset-0"
                              style={{
                                gridTemplateColumns: `repeat(${daysInCurrentMonth}, minmax(30px, 1fr))`,
                              }}
                            >
                              {monthDays.map((dItem) => (
                                <div
                                  key={dItem.dateStr}
                                  onClick={() => setSelectedDayStr(dItem.dateStr)}
                                  title={
                                    dItem.holiday
                                      ? `วันหยุดราชการ: ${dItem.holiday.name}`
                                      : `${emp.name} • วันที่ ${dItem.day} ${MONTHS_THAI[displayMonth]}`
                                  }
                                  className={`border-r last:border-r-0 border-slate-100 cursor-pointer transition-colors ${
                                    dItem.holiday
                                      ? 'bg-purple-100/55 hover:bg-purple-100/80'
                                      : dItem.isWeekend
                                      ? 'bg-slate-200/75 hover:bg-slate-200'
                                      : dItem.isToday
                                      ? 'bg-emerald-50/45 hover:bg-emerald-50/75'
                                      : 'hover:bg-slate-50/80'
                                  }`}
                                />
                              ))}
                            </div>

                            {/* Foreground Spanning Leave Bars */}
                            <div className="relative z-10 py-1.5 space-y-1 pointer-events-none">
                              {lanes.map((lane, lIdx) => (
                                <div
                                  key={lIdx}
                                  className="grid items-center"
                                  style={{
                                    gridTemplateColumns: `repeat(${daysInCurrentMonth}, minmax(30px, 1fr))`,
                                  }}
                                >
                                  {lane.map((seg) => {
                                    const vis = getLeaveVisual(seg.req.typeKey);
                                    const shortName = getShortFirstName(seg.req.employeeName || emp.name);
                                    const roundedClass =
                                      seg.continuesBefore && seg.continuesAfter
                                        ? 'rounded-none border-l-0'
                                        : seg.continuesBefore
                                        ? 'rounded-l-none rounded-r-md border-l-0'
                                        : seg.continuesAfter
                                        ? 'rounded-l-md rounded-r-none border-l-[3px]'
                                        : 'rounded-md border-l-[3px]';

                                    return (
                                      <button
                                        key={seg.key}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedLeaveDetail(seg.req);
                                        }}
                                        style={{
                                          gridColumn: `${seg.startDay} / span ${seg.span}`,
                                        }}
                                        title={`${seg.req.employeeName || emp.name} — ${seg.req.type} (${seg.req.dateRange} • ${seg.req.days} วัน)`}
                                        className={`pointer-events-auto mx-0.5 h-[22px] px-1.5 border text-left text-[10.5px] font-semibold flex items-center ${
                                          seg.span === 1 ? 'justify-center' : 'gap-1'
                                        } truncate transition-all shadow-2xs cursor-pointer ${vis.bar} ${roundedClass}`}
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${vis.dot}`} />
                                        {seg.span >= 2 && <span className="truncate">{shortName}</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Day Leave Details Modal (คลิกวันที่ในปฏิทินเพื่อดูรายการลาทั้งหมดของวันนั้น) */}
      {selectedDayItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setSelectedDayStr(null)}
        >
          <div
            className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#2E6F4E] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-emerald-300">
                  <CalendarIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base sm:text-lg font-prompt">
                    {THAI_DAY_NAMES[selectedDayItem.dayOfWeek]}ที่ {selectedDayItem.day}{' '}
                    {MONTHS_THAI[Number(selectedDayItem.dateStr.slice(5, 7)) - 1]}{' '}
                    {Number(selectedDayItem.dateStr.slice(0, 4)) + 543}
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    {selectedDayItem.holiday
                      ? `วันหยุดราชการ: ${selectedDayItem.holiday.name}`
                      : selectedDayItem.events.length > 0
                      ? `มีรายการลาทั้งหมด ${selectedDayItem.events.length} รายการ`
                      : 'ไม่มีรายการลาในวันนี้'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayStr(null)}
                className="p-1.5 rounded-full hover:bg-white/15 text-emerald-100 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-3">
              {selectedDayItem.holiday && (
                <div className="p-3.5 bg-purple-50 border border-purple-200 rounded-2xl flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-100 border border-purple-200 flex items-center justify-center shrink-0">
                    <span className="w-3 h-3 rounded-full bg-purple-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-purple-950 text-sm">
                        {selectedDayItem.holiday.name}
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-200 text-purple-800">
                        {selectedDayItem.holiday.badge || 'วันหยุดราชการ'}
                      </span>
                    </div>
                    <p className="text-xs text-purple-700 mt-1 leading-relaxed">
                      {selectedDayItem.holiday.description ||
                        'วันหยุดตามประกาศสำนักนายกรัฐมนตรี (งดการปฏิบัติงานราชการ)'}
                    </p>
                  </div>
                </div>
              )}

              {selectedDayItem.events.length === 0 ? (
                <EmptyState
                  compact
                  variant="calendar"
                  title="ไม่มีรายการลาในวันนี้"
                  description={
                    isAdmin && filterMode === 'all'
                      ? 'เจ้าหน้าที่ทุกคนปฏิบัติงานตามปกติในวันนี้'
                      : 'ท่านไม่มีรายการลาในวันนี้'
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {selectedDayItem.events.map((ev, i) => {
                    const vis = getLeaveVisual(ev.typeKey);
                    return (
                      <button
                        type="button"
                        key={ev.id || i}
                        onClick={() => {
                          setSelectedDayStr(null);
                          setSelectedLeaveDetail(ev);
                        }}
                        className="w-full text-left p-4 rounded-2xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30 transition-all flex items-center justify-between gap-3 group cursor-pointer"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${vis.dot}`} />
                            <span className="font-bold text-slate-800 text-sm">
                              {ev.employeeName || 'ผู้ใช้งาน'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${vis.badge}`}
                            >
                              {ev.type}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClass(
                                ev.status
                              )}`}
                            >
                              {ev.status}
                            </span>
                          </div>
                          {ev.department && (
                            <p className="text-[11px] text-slate-400">{ev.department}</p>
                          )}
                          <p className="text-xs text-slate-600">
                            ช่วงวันที่ลา:{' '}
                            <span className="font-semibold text-slate-800">{ev.dateRange}</span> ({ev.days}{' '}
                            วัน)
                          </p>
                          {ev.reason && (
                            <p className="text-[11px] text-slate-500 truncate">เหตุผล: {ev.reason}</p>
                          )}
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 flex-shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
              {isAdmin ? (
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const targetDate = selectedDayItem.dateStr;
                      setSelectedDayStr(null);
                      if (openLeaveRequestForDate) {
                        openLeaveRequestForDate(targetDate);
                      } else {
                        setIsRequestModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>ขอลา / ลาให้พนักงาน</span>
                  </button>
                  {myLeaveOnSelectedDay && isLeaveCancellable(myLeaveOnSelectedDay, todayStr) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDayStr(null);
                        if (openCancelLeaveModal) {
                          openCancelLeaveModal(myLeaveOnSelectedDay.id);
                        } else {
                          setIsRequestModalOpen(true);
                        }
                      }}
                      className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                    >
                      <CalendarX2 className="w-3.5 h-3.5" />
                      <span>ยกเลิกวันลา</span>
                    </button>
                  )}
                </div>
              ) : selectedDayItem.holiday ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-3.5 py-2 rounded-xl">
                  <span>🚫</span>
                  <span>เป็นวันหยุดราชการ (ไม่สามารถขอลาได้)</span>
                </div>
              ) : myLeaveOnSelectedDay ? (
                isLeaveCancellable(myLeaveOnSelectedDay, todayStr) ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayStr(null);
                      if (openCancelLeaveModal) {
                        openCancelLeaveModal(myLeaveOnSelectedDay.id);
                      } else {
                        setIsRequestModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                  >
                    <CalendarX2 className="w-3.5 h-3.5" />
                    <span>ยกเลิกวันลา</span>
                  </button>
                ) : myLeaveOnSelectedDay.cancelStatus === 'pending' ? (
                  <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium">
                    รออนุมัติการยกเลิกวันลา
                  </span>
                ) : (
                  <div />
                )
              ) : selectedDayItem.isPast ? (
                <div />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const targetDate = selectedDayItem.dateStr;
                    setSelectedDayStr(null);
                    if (openLeaveRequestForDate) {
                      openLeaveRequestForDate(targetDate);
                    } else {
                      setIsRequestModalOpen(true);
                    }
                  }}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>ขอลา</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDayStr(null)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-200/70 text-xs font-semibold transition-colors cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
