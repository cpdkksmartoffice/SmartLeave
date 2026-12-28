import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Calendar,
  CalendarPlus,
  CalendarX2,
  UploadCloud,
  AlertCircle,
  CheckCircle2,
  Check,
  Clock,
  FileText,
  FileDown,
  Eye,
  Users,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  downloadLeaveSlipPdf,
  downloadCancelLeaveSlipPdf,
  generateOfficialLeavePdfBytes,
  generateCancelLeavePdfBytes,
  getLeaveCategory,
} from '../utils/exportPdf';
import confetti from 'canvas-confetti';
import { useLeave } from '../context/LeaveContext';
import { getHolidaysMap } from '../data/holidays';
import ThaiDatePicker from './ThaiDatePicker';
import DinoMascot from './DinoMascot';
import ValidationAlertModal from './ValidationAlertModal';
import {
  THAI_MONTHS_FULL,
  enumerateIsoDates,
  formatThaiDateBE,
  formatCancelDatesBE,
  getTodayThaiISO,
  getLastLeaveDateISO,
  isLeaveCancellable,
  isWorkingDaysLeaveType,
  isWeekendISO,
  calculateLeaveDaysCount,
} from '../utils/thaiDate';

export default function LeaveRequestModal() {
  const {
    isRequestModalOpen,
    setIsRequestModalOpen,
    submitLeaveRequest,
    submitCancelLeaveRequest,
    leaveRequests,
    myLeaveRequests,
    doesLeaveBelongToUser,
    employees,
    quotas,
    currentUser,
    isAdmin,
    preselectedCancelId,
    setPreselectedCancelId,
    preselectedLeaveDate,
    setPreselectedLeaveDate,
    customHolidays,
  } = useLeave();

  // สำหรับ Admin: เลือกพนักงานที่จะยื่นใบลาแทน (ว่าง = ตัวเอง)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [employeeSearchQuery, setEmployeeSearchQuery] = useState('');
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState(false);
  const employeePickerRef = useRef(null);

  useEffect(() => {
    if (!isEmployeeDropdownOpen) return undefined;
    const handleClickOutside = (e) => {
      if (employeePickerRef.current && !employeePickerRef.current.contains(e.target)) {
        setIsEmployeeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isEmployeeDropdownOpen]);

  const selectedEmployeeObj =
    isAdmin && selectedEmployeeId
      ? (employees || []).find(
          (emp) =>
            String(emp.id) === String(selectedEmployeeId) ||
            String(emp.raw_id) === String(selectedEmployeeId) ||
            String(emp.employeeId) === String(selectedEmployeeId)
        ) || null
      : null;

  const activeApplicant = selectedEmployeeObj || currentUser;
  const isActingForOther = Boolean(isAdmin && selectedEmployeeObj);

  const activeQuotas = selectedEmployeeObj
    ? {
        vacation: {
          remaining: Number(selectedEmployeeObj.vacationRem ?? selectedEmployeeObj.vacationLimit ?? 10),
          used: Number(selectedEmployeeObj.vacationUsed ?? 0),
          limit: Number(selectedEmployeeObj.vacationLimit ?? 10),
        },
        personal: {
          remaining: Number(
            selectedEmployeeObj.personalRem ??
              selectedEmployeeObj.personalLimit ??
              (selectedEmployeeObj.employmentType === 'พนักงานราชการ' ? 10 : 45)
          ),
          used: Number(selectedEmployeeObj.personalUsed ?? 0),
          limit: Number(
            selectedEmployeeObj.personalLimit ??
              (selectedEmployeeObj.employmentType === 'พนักงานราชการ' ? 10 : 45)
          ),
        },
        sick: {
          remaining:
            selectedEmployeeObj.employmentType === 'พนักงานราชการ'
              ? 'เท่าที่ป่วยจริง'
              : Number(selectedEmployeeObj.sickRem ?? selectedEmployeeObj.sickLimit ?? 60),
          used: Number(selectedEmployeeObj.sickUsed ?? 0),
          limit:
            selectedEmployeeObj.employmentType === 'พนักงานราชการ'
              ? 'เท่าที่ป่วยจริง'
              : Number(selectedEmployeeObj.sickLimit ?? 60),
          isSickAsActual: selectedEmployeeObj.employmentType === 'พนักงานราชการ',
        },
        maternity: { remaining: Number(selectedEmployeeObj.maternityRem ?? 90) },
        paternity: { remaining: Number(selectedEmployeeObj.paternityRem ?? 15) },
        ordination: { remaining: Number(selectedEmployeeObj.ordinationRem ?? 120) },
        military: { remaining: Number(selectedEmployeeObj.militaryRem ?? 7) },
        study: { remaining: Number(selectedEmployeeObj.studyRem ?? 1460) },
        international: { remaining: Number(selectedEmployeeObj.internationalRem ?? 1460) },
        spouse: { remaining: Number(selectedEmployeeObj.spouseRem ?? 730) },
        rehab: { remaining: Number(selectedEmployeeObj.rehabRem ?? 365) },
      }
    : quotas;

  const allOtherEmployees = (employees || []).filter((emp) => {
    const isSelf =
      (currentUser?.raw_id && emp.raw_id && Number(emp.raw_id) === Number(currentUser.raw_id)) ||
      (currentUser?.id && emp.id && String(emp.id) === String(currentUser.id)) ||
      (currentUser?.email && emp.email && emp.email.toLowerCase() === currentUser.email.toLowerCase());
    return !isSelf;
  });

  const filteredEmployeesForSelect = allOtherEmployees.filter((emp) => {
    const q = employeeSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(emp.name || '').toLowerCase().includes(q) ||
      String(emp.department || '').toLowerCase().includes(q) ||
      String(emp.title || emp.position || '').toLowerCase().includes(q) ||
      String(emp.employeeId || '').toLowerCase().includes(q)
    );
  });

  const selfMatchesSearch = (() => {
    const q = employeeSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      'ตัวฉันเอง'.includes(q) ||
      String(currentUser?.name || '').toLowerCase().includes(q) ||
      String(currentUser?.department || '').toLowerCase().includes(q)
    );
  })();

  const isMale =
    activeApplicant?.gender === 'ชาย' ||
    activeApplicant?.gender === 'male' ||
    Boolean(activeApplicant?.prefix?.includes('นาย')) ||
    Boolean(activeApplicant?.prefixEn?.includes('Mr.')) ||
    Boolean(activeApplicant?.name?.startsWith('นาย')) ||
    Boolean(activeApplicant?.englishName?.startsWith('Mr.'));

  const availableLeaveTypes = [
    { id: 'vacation', label: 'ลาพักผ่อน' },
    { id: 'personal', label: 'ลากิจ' },
    { id: 'sick', label: 'ลาป่วย' },
    ...(!isMale ? [{ id: 'maternity', label: 'ลาคลอดบุตร' }] : []),
    ...(isMale
      ? [
          { id: 'paternity', label: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร' },
          { id: 'ordination', label: 'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์' },
          { id: 'military', label: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล' },
        ]
      : []),
    { id: 'study', label: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน' },
    { id: 'international', label: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ' },
    { id: 'spouse', label: 'ลาติดตามคู่สมรส' },
    { id: 'rehab', label: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ' },
  ];

  const getTodayISO = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const isDateHoliday = (isoDate) => {
    if (!isoDate) return null;
    try {
      const year = parseInt(isoDate.slice(0, 4), 10);
      const hMap = getHolidaysMap(year, customHolidays || []);
      return hMap[isoDate] || null;
    } catch {
      return null;
    }
  };

  const getInitialStartDate = () => {
    const today = getTodayISO();
    try {
      if (!isDateHoliday(today) && !isWeekendISO(today)) return today;
      // หากวันนี้เป็นวันหยุดหรือเสาร์-อาทิตย์ ให้เลื่อนไปวันทำการถัดไป (รองรับข้ามปี เช่น 31 ธ.ค. -> 1 ม.ค.)
      const d = new Date();
      for (let i = 1; i <= 30; i++) {
        d.setDate(d.getDate() + 1);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const iso = `${y}-${m}-${day}`;
        if (!isDateHoliday(iso) && !isWeekendISO(iso)) return iso;
      }
    } catch {}
    return today;
  };

  // คำนวณวันต่ำสุดที่สามารถเลือกได้ตามเงื่อนไขการลาย้อนหลัง
  const getMinLeaveDateISO = (type) => {
    let daysBack = 0;
    if (type === 'sick') daysBack = 30;
    else if (type === 'maternity') daysBack = 30;
    else if (type === 'paternity') daysBack = 15;
    else if (type === 'rehab') daysBack = 30;

    if (daysBack > 0) {
      const d = new Date();
      d.setDate(d.getDate() - daysBack);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    return getTodayISO();
  };

  const getBackdateNotice = (type) => {
    if (type === 'sick') return '* การลาป่วยสามารถเลือกวันลาย้อนหลังได้ไม่เกิน 30 วัน';
    if (type === 'maternity') return '* การลาคลอดบุตรสามารถเลือกวันลาย้อนหลังได้ไม่เกิน 30 วัน';
    if (type === 'paternity') return '* การลาไปช่วยเหลือภริยาที่คลอดบุตรสามารถเลือกวันลาย้อนหลังได้ไม่เกิน 15 วัน';
    if (type === 'rehab') return '* การลาไปฟื้นฟูสมรรถภาพด้านอาชีพสามารถเลือกวันลาย้อนหลังได้ไม่เกิน 30 วัน';
    return null;
  };

  // Top-level tab inside modal: 'leave' (ซ้ายมือ: ขอลา) | 'cancel' (ขวามือ: ขอยกเลิกการลา)
  const [modalTab, setModalTab] = useState('leave');

  // --- State สำหรับแท็บ "ขอลา" ---
  const [leaveType, setLeaveType] = useState('vacation');
  const [ordinationSubType, setOrdinationSubType] = useState('ordination'); // 'ordination' | 'hajj'
  const [startDate, setStartDate] = useState(getInitialStartDate);
  const [endDate, setEndDate] = useState(getInitialStartDate);
  const [durationMode, setDurationMode] = useState('full'); // 'full', 'half-morning', 'half-afternoon'
  const [reason, setReason] = useState('');
  const [contactAddress, setContactAddress] = useState('');
  const [substitute, setSubstitute] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileData, setFileData] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLeaveSubmitting, setIsLeaveSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isDownloadingLeavePdf, setIsDownloadingLeavePdf] = useState(false);
  const [lastSubmittedLeave, setLastSubmittedLeave] = useState(null);

  // ป็อบอัพยืนยันอีกรอบก่อนส่ง (ทั้งขอลา และ ขอยกเลิกวันลา)
  const [confirmAction, setConfirmAction] = useState(null);
  // ป็อบอัพแจ้งเตือนเมื่อลืมกรอกช่องบังคับหรือข้อมูลไม่ถูกต้อง
  const [validationAlert, setValidationAlert] = useState({
    isOpen: false,
    title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    message: '',
    items: [],
  });

  const openValidationAlert = (title, items = [], message = '') => {
    setValidationAlert({ isOpen: true, title, items, message });
  };

  // --- State สำหรับแท็บ "ยกเลิกวันลา" ---
  const [selectedCancelId, setSelectedCancelId] = useState('');
  const [isSelectingCancelItem, setIsSelectingCancelItem] = useState(true);
  const [cancelMode, setCancelMode] = useState('all'); // 'all' (ค่าเริ่มต้น) | 'partial' (เลือกวันที่จากปฏิทิน)
  const [selectedCancelDates, setSelectedCancelDates] = useState([]);
  const [cancelCalendarMonth, setCancelCalendarMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFileName, setCancelFileName] = useState('');
  const [cancelFileData, setCancelFileData] = useState('');
  const [cancelErrorMsg, setCancelErrorMsg] = useState('');
  const [isCancelSubmitting, setIsCancelSubmitting] = useState(false);
  const [isCancelSuccess, setIsCancelSuccess] = useState(false);
  const [isDownloadingCancelPdf, setIsDownloadingCancelPdf] = useState(false);
  const [lastCancelledReq, setLastCancelledReq] = useState(null);

  // รายการลาของฉันที่สามารถยื่นขอยกเลิกได้ (ขอยกเลิกได้ถึงวันที่ลาวันสุดท้าย เช่น ลา 25-28 ยกเลิกได้ถึงวันที่ 28)
  const todayIso = getTodayThaiISO();
  const cancellableLeaves = (myLeaveRequests || []).filter((r) =>
    isLeaveCancellable(r, todayIso)
  );

  const selectedLeave = cancellableLeaves.find((r) => String(r.id) === String(selectedCancelId)) || null;
  const selectedLeaveAllDates = selectedLeave
    ? enumerateIsoDates(selectedLeave.startDate, selectedLeave.endDate)
    : [];

  // รายการที่ยื่นขอยกเลิกไปแล้วและอยู่ระหว่างรอพิจารณา
  const pendingCancelLeaves = (myLeaveRequests || []).filter(
    (r) => r.cancelStatus === 'pending'
  );

  // Reset modal errors/selection when opened or closed
  useEffect(() => {
    if (!isRequestModalOpen) {
      const initDate = getInitialStartDate();
      setStartDate(initDate);
      setEndDate(initDate);
      setModalTab('leave');
      setConfirmAction(null);
      setValidationAlert({ isOpen: false, title: 'กรุณากรอกข้อมูลให้ครบถ้วน', message: '', items: [] });
      setLastSubmittedLeave(null);
      setIsLeaveSubmitting(false);
      setSelectedEmployeeId('');
      setEmployeeSearchQuery('');
      setIsEmployeeDropdownOpen(false);
      setContactAddress('');
      setCancelMode('all');
      setSelectedCancelDates([]);
      if (typeof setPreselectedCancelId === 'function' && preselectedCancelId) {
        setPreselectedCancelId(null);
      }
      if (typeof setPreselectedLeaveDate === 'function' && preselectedLeaveDate) {
        setPreselectedLeaveDate(null);
      }
      return;
    }

    setErrorMsg('');
    setCancelErrorMsg('');
    setIsSuccess(false);
    setIsCancelSuccess(false);
    setConfirmAction(null);
    setLastSubmittedLeave(null);
    setLastCancelledReq(null);

    if (preselectedCancelId) {
      setModalTab('cancel');
      setSelectedCancelId(String(preselectedCancelId));
      setIsSelectingCancelItem(false);
    } else {
      setModalTab('leave');
      if (preselectedLeaveDate) {
        setStartDate(preselectedLeaveDate);
        setEndDate(preselectedLeaveDate);
      }
      if (cancellableLeaves.length === 1) {
        setSelectedCancelId(String(cancellableLeaves[0].id));
        setIsSelectingCancelItem(false);
      } else {
        setSelectedCancelId('');
        setIsSelectingCancelItem(true);
      }
    }
  }, [isRequestModalOpen, preselectedCancelId, preselectedLeaveDate]);

  // Auto-select if only 1 cancellable leave exists when switching to cancel tab
  useEffect(() => {
    if (modalTab === 'cancel') {
      if (cancellableLeaves.length === 1) {
        setSelectedCancelId(String(cancellableLeaves[0].id));
        setIsSelectingCancelItem(false);
      } else if (selectedCancelId) {
        const stillExists = cancellableLeaves.some((r) => String(r.id) === String(selectedCancelId));
        if (!stillExists) {
          setSelectedCancelId('');
          setIsSelectingCancelItem(true);
        }
      } else {
        setIsSelectingCancelItem(true);
      }
    }
  }, [modalTab, cancellableLeaves.length]);

  // Sync selectable dates & calendar month whenever selected leave changes
  useEffect(() => {
    setCancelMode('all');
    setSelectedCancelDates([]);
    if (selectedLeave?.startDate) {
      const m = String(selectedLeave.startDate).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) {
        setCancelCalendarMonth({
          year: parseInt(m[1], 10),
          month: parseInt(m[2], 10) - 1,
        });
      }
    }
  }, [selectedCancelId, selectedLeave?.startDate, selectedLeave?.endDate]);

  const origSelectedDays = Number(selectedLeave?.days || 0);
  const selectedLeaveTypeKey = selectedLeave
    ? selectedLeave.typeKey || getLeaveCategory(selectedLeave)
    : 'vacation';
  const customHolidaySetForCancel = new Set(
    (Array.isArray(customHolidays) ? customHolidays : [])
      .map((h) => (typeof h === 'string' ? h : h?.dateStr))
      .filter(Boolean)
  );
  const isSelectedLeaveWorkingOnly =
    Boolean(selectedLeave) &&
    isWorkingDaysLeaveType(selectedLeaveTypeKey) &&
    origSelectedDays < selectedLeaveAllDates.length;
  const selectableCancelDates = isSelectedLeaveWorkingOnly
    ? selectedLeaveAllDates.filter(
        (iso) => !isWeekendISO(iso) && !customHolidaySetForCancel.has(iso)
      )
    : selectedLeaveAllDates;
  const selectedLeaveAllDateSet = new Set(selectedLeaveAllDates);
  const selectableCancelDateSet = new Set(selectableCancelDates);
  const canPartialCancel = selectableCancelDates.length > 1;
  const isPartialCancelMode = cancelMode === 'partial' && canPartialCancel;

  const toggleCancelDate = (isoDate) => {
    if (!selectableCancelDateSet.has(isoDate)) return;
    setCancelErrorMsg('');
    setSelectedCancelDates((prev) =>
      prev.includes(isoDate) ? prev.filter((d) => d !== isoDate) : [...prev, isoDate].sort()
    );
  };

  const activeCancelDates = isPartialCancelMode
    ? [...selectedCancelDates].sort()
    : selectedLeaveAllDates;

  const computedCancelDays = (() => {
    if (!selectedLeave) return 0;
    if (!isPartialCancelMode) return origSelectedDays;
    if (activeCancelDates.length === 0) return 0;
    if (origSelectedDays === 0.5) return 0.5;
    if (activeCancelDates.length >= selectableCancelDates.length) {
      return origSelectedDays;
    }
    return Math.min(origSelectedDays, activeCancelDates.length);
  })();
  const remainingAfterCancel = Math.max(0, Number((origSelectedDays - computedCancelDays).toFixed(2)));

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 3 * 1024 * 1024) {
        setErrorMsg('ขนาดไฟล์ต้องไม่เกิน 3 MB เพื่อประสิทธิภาพของระบบ');
        return;
      }
      setErrorMsg('');
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        setFileData(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveFile = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setFileName('');
    setFileData('');
  };

  // จำนวนวันที่ขอลา ( ใช้ทั้งในฟอร์มและ Live Preview )
  // - ลาป่วย, ลากิจ, ลาไปช่วยเหลือภริยาฯ, ลาพักผ่อน: นับเฉพาะวันทำการ (ไม่รวมเสาร์-อาทิตย์ และวันหยุดที่ Admin กำหนด)
  // - ลาคลอดบุตร, อุปสมบท/ฮัจย์, ตรวจเลือก/เตรียมพล, ศึกษาดูงาน, องค์กรระหว่างประเทศ, ติดตามคู่สมรส, ฟื้นฟูฯ: นับต่อเนื่องรวมวันหยุด
  const isWorkingDaysType = isWorkingDaysLeaveType(leaveType);
  const allowsHalfDayInCalc = ['vacation', 'personal', 'sick'].includes(leaveType);
  const rawDaysCount = calculateLeaveDaysCount({
    typeKey: leaveType,
    startDate,
    endDate: allowsHalfDayInCalc && durationMode !== 'full' ? startDate : endDate,
    durationMode,
    customHolidays: customHolidays || [],
  });
  const daysCount =
    isAdmin && rawDaysCount <= 0 && startDate
      ? allowsHalfDayInCalc && durationMode !== 'full'
        ? 0.5
        : Math.max(1, enumerateIsoDates(startDate, endDate || startDate).length)
      : rawDaysCount;

  // ===== Live Preview: ตัวอย่างเอกสาร PDF จริงของแบบฟอร์มแต่ละประเภท (Panel ซ้าย) =====
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewFormKey, setPreviewFormKey] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const previewUrlRef = useRef('');

  const previewFormLabels = {
    vacation: 'แบบใบลาพักผ่อน',
    sick: 'แบบใบลาป่วย',
    personal: 'แบบใบลากิจส่วนตัว',
    maternity: 'แบบใบลาคลอดบุตร',
    ordination: 'แบบใบลาอุปสมบท',
    hajj: 'แบบใบลาไปประกอบพิธีฮัจย์',
    paternity: 'แบบใบลาไปช่วยเหลือภริยาที่คลอดบุตร',
    cancel: 'แบบใบขอยกเลิกวันลา',
  };

  // คืนค่า preview เมื่อปิด/เปิดหน้าต่างใหม่ และปล่อย blob url ตอน unmount
  useEffect(() => {
    if (!isRequestModalOpen) {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = '';
      }
      setPreviewUrl('');
      setPreviewFormKey('');
      setIsPreviewLoading(false);
    }
    return undefined;
  }, [isRequestModalOpen]);

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, []);

  // รายการลาเดิมของผู้ขอลา (สำหรับคำนวณ "ลาครั้งล่าสุด" และสถิติในใบลาป่วย/กิจ/คลอด)
  const applicantLeaves = isActingForOther
    ? (leaveRequests || []).filter((r) =>
        doesLeaveBelongToUser
          ? doesLeaveBelongToUser(r, activeApplicant)
          : (activeApplicant?.employeeId && r.employeeId === activeApplicant.employeeId) ||
            (activeApplicant?.name && r.employeeName === activeApplicant.name)
      )
    : myLeaveRequests || [];

  const allRequestsForPdf = applicantLeaves.map((r) => ({
    ...r,
    employeeName: r.employeeName || activeApplicant?.name,
  }));

  // สัญญาณที่ทำให้ preview ต้องสร้างใหม่ (debounce ผ่าน useEffect ด้านล่าง)
  const previewInputsKey = JSON.stringify([
    isRequestModalOpen,
    modalTab,
    isSuccess,
    isCancelSuccess,
    leaveType,
    ordinationSubType,
    startDate,
    endDate,
    durationMode,
    reason,
    contactAddress,
    substitute,
    selectedEmployeeId,
    activeApplicant?.name,
    activeApplicant?.accumulatedVacation,
    activeQuotas?.vacation?.limit,
    activeQuotas?.vacation?.used,
    activeQuotas?.sick?.used,
    activeQuotas?.personal?.used,
    applicantLeaves.length,
    applicantLeaves.filter((r) => r.status === 'อนุมัติ').reduce((s, r) => s + Number(r.days || 0), 0),
    selectedCancelId,
    cancelMode,
    [...activeCancelDates].join(','),
    computedCancelDays,
    cancelReason,
  ]);

  useEffect(() => {
    if (!isRequestModalOpen) return undefined;
    if (isSuccess || isCancelSuccess) return undefined;

    // เงื่อนไขก่อนสร้าง preview: แท็บขอลาต้องมีแบบฟอร์มทางการ / แท็บยกเลิกต้องมีรายการที่เลือก
    const previewCategory =
      modalTab === 'leave'
        ? getLeaveCategory({
            typeKey: leaveType,
            type: leaveType,
            ordinationSubType: leaveType === 'ordination' ? ordinationSubType : undefined,
          })
        : 'cancel';
    const hasPreviewTarget =
      modalTab === 'leave'
        ? ['vacation', 'sick', 'personal', 'maternity', 'ordination', 'hajj', 'paternity'].includes(previewCategory)
        : Boolean(selectedLeave);
    if (!hasPreviewTarget) {
      setIsPreviewLoading(false);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = '';
      }
      setPreviewUrl('');
      return undefined;
    }

    let cancelled = false;
    setIsPreviewLoading(true);

    const timer = setTimeout(async () => {
      try {
        let pdfBytes = null;
        let previewKey = null;

        if (modalTab === 'leave') {
          const previewReq = {
            id: 'PREVIEW',
            userId: activeApplicant?.raw_id ?? activeApplicant?.userId ?? activeApplicant?.id,
            employeeId: activeApplicant?.employeeId,
            email: activeApplicant?.email,
            employeeName: activeApplicant?.name,
            title: activeApplicant?.title || activeApplicant?.position,
            department: activeApplicant?.department,
            phone: activeApplicant?.phone,
            status: 'ยังไม่ยื่นเอกสาร',
            appliedDate: getTodayISO(),
            startDate,
            endDate,
            days: daysCount,
            reason: reason.trim(),
            contactAddress: contactAddress.trim(),
            substitute: substitute.trim(),
            accumulatedVacation: activeApplicant?.accumulatedVacation,
            allRequests: allRequestsForPdf,
            typeKey: leaveType,
            ordinationSubType: leaveType === 'ordination' ? ordinationSubType : undefined,
            type:
              leaveType === 'ordination'
                ? ordinationSubType === 'hajj'
                  ? 'ลาไปประกอบพิธีฮัจย์'
                  : 'ลาอุปสมบท'
                : availableLeaveTypes.find((t) => t.id === leaveType)?.label || leaveType,
          };
          pdfBytes = await generateOfficialLeavePdfBytes(previewReq);
          previewKey = previewCategory;
        } else {
          const isEmptyPartial = isPartialCancelMode && activeCancelDates.length === 0;
          const effDates = isEmptyPartial
            ? []
            : activeCancelDates.length > 0
            ? activeCancelDates
            : [selectedLeave.startDate];
          const reqToPreview = {
            ...selectedLeave,
            employeeName: selectedLeave.employeeName || currentUser?.name,
            cancelReason: cancelReason.trim() || 'มีความจำเป็นเร่งด่วนในการปฏิบัติภารกิจราชการ',
            cancelStartDate: isEmptyPartial ? '' : effDates[0],
            cancelEndDate: isEmptyPartial ? '' : effDates[effDates.length - 1],
            cancelDates: effDates,
            cancelDays: isEmptyPartial ? 0 : computedCancelDays > 0 ? computedCancelDays : selectedLeave.days || 1,
            isCancelDatesEmpty: isEmptyPartial,
            cancelRequestedAt: selectedLeave.cancelRequestedAt || formatThaiDateBE(new Date()),
            cancelStatus: selectedLeave.cancelStatus || 'pending',
          };
          pdfBytes = await generateCancelLeavePdfBytes(reqToPreview);
          previewKey = 'cancel';
        }

        if (cancelled || !pdfBytes) return;
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setPreviewFormKey(previewKey);
      } catch (err) {
        console.error('Error generating live preview PDF:', err);
        if (!cancelled) setPreviewUrl('');
      } finally {
        if (!cancelled) setIsPreviewLoading(false);
      }
    }, modalTab === 'cancel' ? 250 : 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [previewInputsKey]);

  const handleDownloadSubmittedLeavePdf = async (customReq = null) => {
    const target = customReq || lastSubmittedLeave;
    if (!target) return;
    setIsDownloadingLeavePdf(true);
    try {
      await downloadLeaveSlipPdf({
        ...target,
        employeeName: target.employeeName || activeApplicant?.name,
        title: target.title || activeApplicant?.title || activeApplicant?.position,
        department: target.department || activeApplicant?.department,
        phone: target.phone || activeApplicant?.phone,
        email: target.email || activeApplicant?.email,
      });
    } catch (err) {
      console.error('Error downloading leave slip PDF:', err);
      setErrorMsg('ไม่สามารถดาวน์โหลดไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsDownloadingLeavePdf(false);
    }
  };

  const handleDownloadCancelPdf = async (customReq = null) => {
    const target = customReq || selectedLeave;
    if (!target) return;
    setIsDownloadingCancelPdf(true);
    try {
      const effDates = activeCancelDates.length > 0 ? activeCancelDates : [target.startDate];
      const effStart = effDates[0] || target.startDate;
      const effEnd = effDates[effDates.length - 1] || target.endDate;
      const effCancelDays = computedCancelDays > 0 ? computedCancelDays : (target.days || 1);
      const reqToExport = {
        ...target,
        cancelReason: cancelReason.trim() || target.cancelReason || 'มีความจำเป็นเร่งด่วนในการปฏิบัติภารกิจราชการ',
        cancelStartDate: effStart,
        cancelEndDate: effEnd,
        cancelDates: effDates,
        cancelDays: effCancelDays,
        cancelRequestedAt: target.cancelRequestedAt || formatThaiDateBE(new Date()),
        cancelStatus: target.cancelStatus || 'pending',
      };
      await downloadCancelLeaveSlipPdf(reqToExport);
    } catch (err) {
      console.error('Error downloading cancel leave PDF:', err);
      setCancelErrorMsg('ไม่สามารถดาวน์โหลดไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsDownloadingCancelPdf(false);
    }
  };

  const handleCancelFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 3 * 1024 * 1024) {
        setCancelErrorMsg('ขนาดไฟล์เอกสารการยกเลิกต้องไม่เกิน 3 MB');
        return;
      }
      setCancelErrorMsg('');
      setCancelFileName(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        setCancelFileData(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveCancelFile = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setCancelFileName('');
    setCancelFileData('');
  };

  // กำหนดให้มีแค่ ลากิจ (personal), ลาป่วย (sick), ลาพักผ่อน (vacation) ที่สามารถลาครึ่งวันได้
  const allowsHalfDay = ['vacation', 'personal', 'sick'].includes(leaveType);

  // Sync gender-restricted leaveType and half-day mode safely in useEffect (not during render)
  useEffect(() => {
    if (isMale && leaveType === 'maternity') {
      setLeaveType('vacation');
    } else if (!isMale && (leaveType === 'paternity' || leaveType === 'ordination' || leaveType === 'military')) {
      setLeaveType('vacation');
    }
  }, [isMale, leaveType]);

  useEffect(() => {
    if (!allowsHalfDay && durationMode !== 'full') {
      setDurationMode('full');
    }
  }, [allowsHalfDay, durationMode]);

  if (!isRequestModalOpen) return null;

  // Get quota info
  const getCurrentQuota = () => {
    const isSickAsActual = activeApplicant?.employmentType === 'พนักงานราชการ' || activeQuotas.sick?.isSickAsActual;
    switch (leaveType) {
      case 'vacation':
        return { name: 'ลาพักผ่อน', remaining: Number(activeQuotas.vacation?.remaining ?? 10), isActual: false };
      case 'personal':
        return { name: 'ลากิจ', remaining: Number(activeQuotas.personal?.remaining ?? (activeApplicant?.employmentType === 'พนักงานราชการ' ? 10 : 45)), isActual: false };
      case 'sick':
        return {
          name: 'ลาป่วย',
          remaining: isSickAsActual ? 999 : Number(activeQuotas.sick?.remaining ?? 60),
          isActual: isSickAsActual,
        };
      case 'maternity':
        return { name: 'ลาคลอดบุตร', remaining: Number(activeQuotas.maternity ? activeQuotas.maternity.remaining : 90), isActual: false };
      case 'paternity':
        return { name: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร', remaining: Number(activeQuotas.paternity?.remaining ?? 15), isActual: false };
      case 'ordination':
        return { name: 'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์', remaining: Number(activeQuotas.ordination?.remaining ?? 120), isActual: false };
      case 'military':
        return { name: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล', remaining: Number(activeQuotas.military?.remaining ?? 7), isActual: false };
      case 'study':
        return { name: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน', remaining: Number(activeQuotas.study?.remaining ?? 1460), isActual: false };
      case 'international':
        return { name: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ', remaining: Number(activeQuotas.international?.remaining ?? 1460), isActual: false };
      case 'spouse':
        return { name: 'ลาติดตามคู่สมรส', remaining: Number(activeQuotas.spouse?.remaining ?? 730), isActual: false };
      case 'rehab':
        return { name: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ', remaining: Number(activeQuotas.rehab?.remaining ?? 365), isActual: false };
      default:
        return { name: 'อื่นๆ', remaining: 10, isActual: false };
    }
  };

  const quotaInfo = getCurrentQuota();

  const formatThaiDate = (dateStr) => {
    if (!dateStr) return '';
    return formatThaiDateBE(dateStr);
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // 1. ตรวจสอบช่องที่บังคับกรอกทั้งหมดก่อน
    const missingItems = [];
    if (!startDate) missingItems.push('ตั้งแต่วันที่');
    if (!endDate) missingItems.push('ถึงวันที่');
    if (leaveType !== 'vacation' && !reason.trim()) {
      missingItems.push('เหตุผลการลา');
    }
    if (leaveType === 'sick' && daysCount >= 3 && !fileName && !fileData) {
      missingItems.push('เอกสารแนบ: ใบรับรองแพทย์ (จำเป็นสำหรับการลาป่วย 3 วันขึ้นไป)');
    }

    if (missingItems.length > 0) {
      const firstMsg =
        missingItems.length === 1
          ? `กรุณากรอก/แนบ ${missingItems[0]}`
          : 'กรุณากรอกข้อมูลในช่องที่บังคับให้ครบถ้วน';
      setErrorMsg(firstMsg);
      openValidationAlert('กรุณากรอกข้อมูลให้ครบถ้วน', missingItems);
      return;
    }

    // 2. ตรวจสอบวันหยุดและวันเสาร์-อาทิตย์เฉพาะประเภทที่ "นับเฉพาะวันทำการ" (ไม่บล็อคฝั่ง Admin)
    //    (ลาป่วย, ลากิจ, ลาไปช่วยเหลือภริยาที่คลอดบุตร, ลาพักผ่อน)
    if (!isAdmin && isWorkingDaysLeaveType(leaveType)) {
      const startHol = isDateHoliday(startDate);
      if (startHol) {
        const msg = `ไม่สามารถขอลาในวันหยุดได้ (${startHol.name})`;
        setErrorMsg(msg);
        openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
        return;
      }
      const endHol = isDateHoliday(endDate);
      if (endHol) {
        const msg = `ไม่สามารถขอลาในวันหยุดได้ (${endHol.name})`;
        setErrorMsg(msg);
        openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
        return;
      }
      if (isWeekendISO(startDate) || isWeekendISO(endDate)) {
        const msg = 'ประเภทการลานี้นับเฉพาะวันทำการ กรุณาเลือกวันเริ่มต้นและวันสิ้นสุดเป็นวันจันทร์–วันศุกร์';
        setErrorMsg(msg);
        openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
        return;
      }
      if (daysCount <= 0) {
        const msg = 'ช่วงวันที่ที่เลือกไม่มีวันทำการเลย (เป็นวันเสาร์-อาทิตย์หรือวันหยุดทั้งหมด) ไม่สามารถยื่นขอลาได้';
        setErrorMsg(msg);
        openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
        return;
      }
    }

    if (!allowsHalfDay && durationMode !== 'full') {
      const msg = 'ประเภทการลานี้ไม่สามารถลาครึ่งวันได้ ต้องลาเต็มวันเท่านั้น (มีเฉพาะลากิจ ลาป่วย ลาพักผ่อน)';
      setErrorMsg(msg);
      openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
      return;
    }

    const minAllowedIso = getMinLeaveDateISO(leaveType);
    if (!isAdmin && startDate < minAllowedIso) {
      let msg = 'การลาประเภทนี้ไม่สามารถลาย้อนหลังได้';
      if (leaveType === 'sick') {
        msg = 'การลาป่วยสามารถลาย้อนหลังได้ไม่เกิน 30 วัน';
      } else if (leaveType === 'maternity') {
        msg = 'การลาคลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 30 วัน';
      } else if (leaveType === 'paternity') {
        msg = 'การลาไปช่วยเหลือภริยาที่คลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 15 วัน';
      } else if (leaveType === 'rehab') {
        msg = 'การลาไปฟื้นฟูสมรรถภาพด้านอาชีพสามารถลาย้อนหลังได้ไม่เกิน 30 วัน';
      }
      setErrorMsg(msg);
      openValidationAlert('ไม่สามารถยื่นคำขอลาได้', [], msg);
      return;
    }
    if (daysCount > quotaInfo.remaining && !quotaInfo.isActual) {
      const msg = `จำนวนวันลาเกินโควตาคงเหลือ (${quotaInfo.remaining} วัน)`;
      setErrorMsg(msg);
      openValidationAlert('จำนวนวันลาเกินโควตาคงเหลือ', [], msg);
      return;
    }

    const typeLabels = {
      vacation: 'ลาพักผ่อน',
      personal: 'ลากิจ',
      sick: 'ลาป่วย',
      maternity: 'ลาคลอดบุตร',
      paternity: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร',
      ordination: 'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์',
      military: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล',
      study: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน',
      international: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ',
      spouse: 'ลาติดตามคู่สมรส',
      rehab: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ',
    };

    const dateRangeStr =
      startDate === endDate
        ? `${formatThaiDate(startDate)}${durationMode !== 'full' ? ' (ครึ่งวัน)' : ''}`
        : `${formatThaiDate(startDate)} – ${formatThaiDate(endDate)}`;

    const submittedTypeLabel =
      leaveType === 'ordination'
        ? ordinationSubType === 'hajj'
          ? 'ลาไปประกอบพิธีฮัจย์'
          : 'ลาอุปสมบท'
        : typeLabels[leaveType];

    const trimmedReason = reason.trim();
    const finalReason =
      leaveType === 'vacation'
        ? ''
        : leaveType === 'ordination' && ordinationSubType === 'hajj'
        ? trimmedReason
          ? trimmedReason.includes('ฮัจย์')
            ? trimmedReason
            : `[ไปประกอบพิธีฮัจย์] ${trimmedReason}`
          : '[ไปประกอบพิธีฮัจย์]'
        : trimmedReason;

    const payload = {
      type: submittedTypeLabel,
      typeKey: leaveType,
      ordinationSubType: leaveType === 'ordination' ? ordinationSubType : undefined,
      dateRange: dateRangeStr,
      startDate,
      endDate,
      days: daysCount,
      durationLabel:
        durationMode === 'half-morning'
          ? 'ครึ่งวันเช้า'
          : durationMode === 'half-afternoon'
          ? 'ครึ่งวันบ่าย'
          : 'เต็มวัน',
      reason: finalReason,
      contactAddress: contactAddress.trim(),
      substitute: leaveType === 'vacation' ? substitute.trim() : '',
      attachment: fileName,
      attachmentName: fileName,
      attachmentUrl: fileData,
      ...(isActingForOther ? { targetEmployee: selectedEmployeeObj, applicantName: selectedEmployeeObj?.name } : {}),
    };

    setErrorMsg('');
    setConfirmAction({ mode: 'leave', payload });
  };

  const executeLeaveSubmit = async () => {
    if (!confirmAction || confirmAction.mode !== 'leave' || isLeaveSubmitting) return;
    const { payload } = confirmAction;
    setIsLeaveSubmitting(true);
    try {
      const res = await submitLeaveRequest(payload);
      if (res && res.success === false) {
        setErrorMsg(res.message || 'ไม่สามารถยื่นคำขอลาได้ กรุณาลองใหม่อีกครั้ง');
        setConfirmAction(null);
        return;
      }

      const submittedRecord = {
        ...payload,
        ...(res && typeof res === 'object' ? res : {}),
        employeeName: activeApplicant?.name,
        title: activeApplicant?.title || activeApplicant?.position,
        department: activeApplicant?.department,
        phone: activeApplicant?.phone,
        email: activeApplicant?.email,
      };
      setLastSubmittedLeave(submittedRecord);
      setConfirmAction(null);
      setIsSuccess(true);
      setReason('');
      setContactAddress('');
      setSubstitute('');
      setFileName('');
      setFileData('');

      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.6 },
      });
    } finally {
      setIsLeaveSubmitting(false);
    }
  };

  const handleCancelSubmit = (e) => {
    e.preventDefault();

    const missingItems = [];
    if (!selectedCancelId || !selectedLeave) {
      missingItems.push('เลือกรายการลาที่ต้องการขอยกเลิก');
    } else if (activeCancelDates.length === 0 || computedCancelDays <= 0) {
      missingItems.push('เลือกวันที่ต้องการยกเลิกวันลา (อย่างน้อย 1 วัน)');
    }
    if (!cancelReason.trim()) {
      missingItems.push('เหตุผลการยกเลิกวันลา');
    }

    if (missingItems.length > 0) {
      const firstMsg =
        missingItems.length === 1
          ? `กรุณาระบุ ${missingItems[0]}`
          : 'กรุณากรอกข้อมูลการขอยกเลิกวันลาให้ครบถ้วน';
      setCancelErrorMsg(firstMsg);
      openValidationAlert('กรุณากรอกข้อมูลให้ครบถ้วน', missingItems);
      return;
    }

    const lastDate = getLastLeaveDateISO(selectedLeave);
    const today = getTodayThaiISO();
    if (lastDate && today > lastDate) {
      const msg = `ไม่สามารถยกเลิกคำขอนี้ได้ เนื่องจากพ้นกำหนดวันลาวันสุดท้าย (${formatThaiDateBE(lastDate)}) แล้ว ระบบอนุญาตให้ยกเลิกได้ถึงวันที่ลาวันสุดท้ายเท่านั้น`;
      setCancelErrorMsg(msg);
      openValidationAlert('ไม่สามารถขอยกเลิกวันลาได้', [], msg);
      return;
    }

    setCancelErrorMsg('');
    setConfirmAction({
      mode: 'cancel',
      payload: {
        requestId: selectedCancelId,
        selectedLeave,
        cancelReason: cancelReason.trim(),
        cancelAttachmentName: cancelFileName,
        cancelAttachmentUrl: cancelFileData,
        cancelStartDate: activeCancelDates[0] || selectedLeave.startDate,
        cancelEndDate: activeCancelDates[activeCancelDates.length - 1] || selectedLeave.endDate,
        cancelDates: activeCancelDates,
        cancelDays: computedCancelDays,
        remainingAfterCancel,
        cancelDateLabel: formatCancelDatesBE(
          activeCancelDates,
          activeCancelDates[0] || selectedLeave.startDate,
          activeCancelDates[activeCancelDates.length - 1] || selectedLeave.endDate,
          computedCancelDays
        ),
      },
    });
  };

  const executeCancelSubmit = async () => {
    if (!confirmAction || confirmAction.mode !== 'cancel' || isCancelSubmitting) return;
    const { payload } = confirmAction;
    setCancelErrorMsg('');
    setIsCancelSubmitting(true);
    try {
      const res = await submitCancelLeaveRequest(payload.requestId, {
        cancelReason: payload.cancelReason,
        cancelAttachmentName: payload.cancelAttachmentName,
        cancelAttachmentUrl: payload.cancelAttachmentUrl,
        cancelStartDate: payload.cancelStartDate,
        cancelEndDate: payload.cancelEndDate,
        cancelDates: payload.cancelDates,
        cancelDays: payload.cancelDays,
      });
      if (res?.success) {
        const lastReq = {
          ...payload.selectedLeave,
          cancelReason: payload.cancelReason,
          cancelStartDate: payload.cancelStartDate,
          cancelEndDate: payload.cancelEndDate,
          cancelDates: payload.cancelDates,
          cancelDays: payload.cancelDays,
          cancelRequestedAt: formatThaiDateBE(new Date()),
          cancelStatus: 'pending',
        };
        setLastCancelledReq(lastReq);
        setConfirmAction(null);
        setIsCancelSuccess(true);
      } else {
        setCancelErrorMsg(res?.error || 'ไม่สามารถส่งคำขอยกเลิกวันลาได้ กรุณาลองใหม่อีกครั้ง');
        setConfirmAction(null);
      }
    } finally {
      setIsCancelSubmitting(false);
    }
  };

  const getMiniStatusBadge = (status) => {
    if (status === 'อนุมัติ') {
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    }
    if (status === 'อยู่ระหว่างตรวจสอบ') {
      return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    }
    return 'bg-orange-100 text-orange-700 border-orange-200';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className={`bg-white rounded-2xl sm:rounded-3xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] transition-all duration-200 ${
          isSuccess || isCancelSuccess ? 'max-w-md sm:max-w-lg' : 'max-w-xl lg:max-w-[1180px]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-[#2E6F4E] text-white">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-emerald-300">
              {modalTab === 'leave' ? (
                <Calendar className="w-4 h-4" />
              ) : (
                <CalendarX2 className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg font-prompt">
                ขอลา / ยกเลิกวันลา
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsRequestModalOpen(false)}
            className="p-1.5 rounded-full hover:bg-white/15 text-emerald-100 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2-Tab Switcher: ขอลา (ซ้าย) | ขอยกเลิกการลา (ขวา) */}
        {!isSuccess && !isCancelSuccess && (
        <div className="px-6 pt-4 pb-2 bg-slate-50 border-b border-slate-200/80">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-200/70 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setModalTab('leave');
                setErrorMsg('');
              }}
              className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                modalTab === 'leave'
                  ? 'bg-[#2F855A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <CalendarPlus className="w-4 h-4" />
              <span>ขอลา</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModalTab('cancel');
                setCancelErrorMsg('');
              }}
              className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                modalTab === 'cancel'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <CalendarX2 className="w-4 h-4" />
              <span>ยกเลิกวันลา</span>
              {pendingCancelLeaves.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    modalTab === 'cancel'
                      ? 'bg-white/25 text-white'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {pendingCancelLeaves.length}
                </span>
              )}
            </button>
          </div>
        </div>
        )}

        {/* ==================== TAB 1: ขอลา (Preview ซ้าย | ฟอร์มขวา) ==================== */}
        {modalTab === 'leave' && (
          <>
            {isSuccess ? (
              <div className="p-8 text-center flex flex-col items-center justify-center space-y-3 animate-fade-in-up">
                <DinoMascot
                  pose="success"
                  size={135}
                  bubbleText="ส่งคำขอลาเรียบร้อยแล้วครับ!"
                />
                <h4 className="text-xl font-extrabold text-slate-800 font-prompt mt-1">
                  ส่งคำขอเรียบร้อยแล้ว!
                </h4>
                <p className="text-xs sm:text-sm text-slate-500 max-w-sm">
                  {lastSubmittedLeave?.employeeName && isActingForOther
                    ? `บันทึกคำขอลาให้ ${lastSubmittedLeave.employeeName} เรียบร้อยแล้ว`
                    : 'คำขอลาของคุณถูกส่งไปยังผู้ดูแลระบบเพื่อพิจารณาอนุญาตแล้ว'}
                </p>
                {lastSubmittedLeave && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSubmittedLeavePdf(lastSubmittedLeave)}
                    disabled={isDownloadingLeavePdf}
                    className="flex items-center space-x-2 px-5 py-2.5 rounded-2xl bg-[#2F855A] hover:bg-[#256F4A] text-white font-semibold text-xs sm:text-sm shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {isDownloadingLeavePdf ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4" />
                    )}
                    <span>ดาวน์โหลดแบบฟอร์มใบลา (PDF)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSuccess(false);
                    setLastSubmittedLeave(null);
                    setReason('');
                    setSubstitute('');
                    setFileName('');
                    setFileData('');
                    setIsRequestModalOpen(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium text-xs transition-colors"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row flex-1 min-h-0">
                {/* Panel ซ้าย: ตัวอย่างเอกสาร (เฉพาะหน้าจอใหญ่) */}
                <div className="hidden lg:flex flex-col w-[400px] xl:w-[460px] flex-shrink-0 bg-slate-100/80 border-r border-slate-200">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50/90 flex-shrink-0">
                    <div className="flex items-center space-x-1.5 text-slate-600">
                      <Eye className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold">
                        ตัวอย่างเอกสาร — {previewFormLabels[previewFormKey] || 'ใบขออนุมัติการลา'}
                      </span>
                    </div>
                    {isPreviewLoading && (
                      <div className="w-3.5 h-3.5 border-2 border-emerald-600/30 border-t-emerald-700 rounded-full animate-spin" />
                    )}
                  </div>
                  <div className="flex-1 min-h-0 p-3">
                    {previewUrl ? (
                      <iframe
                        key={previewUrl}
                        src={previewUrl}
                        title="ตัวอย่างเอกสารการลา"
                        className="w-full h-full rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="h-full rounded-xl border border-dashed border-slate-300 bg-white/70 flex flex-col items-center justify-center text-center px-6 space-y-2">
                        <FileText className="w-9 h-9 text-slate-300" />
                        <p className="text-xs font-semibold text-slate-500">
                          {isPreviewLoading ? 'กำลังสร้างตัวอย่างเอกสาร...' : 'ยังไม่มีตัวอย่างเอกสารแบบฟอร์มทางการ'}
                        </p>
                        {!isPreviewLoading && (
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            การลาประเภทนี้ไม่มีแบบฟอร์ม PDF ทางการ ระบบจะออกใบอนุมัติการลาแบบมาตรฐานให้แทน
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/90 text-[10px] text-slate-400 flex-shrink-0">
                    * ตัวอย่างนี้คือฉบับจริงที่จะพิมพ์ออกเป็น PDF และจะอัปเดตอัตโนมัติเมื่อคุณแก้ไขข้อมูลในฟอร์ม
                  </div>
                </div>
                <form noValidate onSubmit={handleSubmit} className="flex-1 min-w-0 p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
                {errorMsg && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 flex items-center space-x-2 text-xs">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Admin: เลือกพนักงานที่ต้องการลาให้ (ช่องค้นหา + dropdown ด้านข้าง และขึ้นรายชื่อให้กดเลือกด้านล่างเวลาค้นหา) */}
                {isAdmin && (
                  <div
                    ref={employeePickerRef}
                    className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="font-bold text-emerald-950 text-xs sm:text-sm flex items-center space-x-1.5">
                        <Users className="w-4 h-4 text-emerald-700" />
                        <span>ยื่นใบลาให้ (ผู้ขอลา)</span>
                      </label>
                      {isActingForOther && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                          โหมดลาแทนพนักงาน
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      {/* ช่องค้นหาชื่อพนักงานด้านซ้าย */}
                      <div className="sm:col-span-5 relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={employeeSearchQuery}
                          onFocus={() => {
                            if (employeeSearchQuery.trim() !== '') setIsEmployeeDropdownOpen(true);
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEmployeeSearchQuery(val);
                            setIsEmployeeDropdownOpen(val.trim() !== '');
                          }}
                          placeholder="ค้นหาชื่อ / สังกัด..."
                          className="w-full pl-8 pr-8 py-2 bg-white border border-emerald-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                        />
                        {employeeSearchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setEmployeeSearchQuery('');
                              setIsEmployeeDropdownOpen(false);
                            }}
                            aria-label="ล้างคำค้นหา"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Dropdown เลือกรายชื่อพนักงานด้านข้าง */}
                      <div className="sm:col-span-7">
                        <select
                          aria-label="เลือกพนักงานที่ต้องการลาให้"
                          value={selectedEmployeeId}
                          onChange={(e) => {
                            setSelectedEmployeeId(e.target.value);
                            setEmployeeSearchQuery('');
                            setIsEmployeeDropdownOpen(false);
                            setErrorMsg('');
                          }}
                          className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer"
                        >
                          <option value="">
                            ตัวฉันเอง ({currentUser?.name || 'ผู้ดูแลระบบ'})
                          </option>
                          {allOtherEmployees.map((emp) => {
                            const val = emp.id || emp.raw_id || emp.employeeId;
                            return (
                              <option key={val} value={val}>
                                {emp.name}
                                {emp.department ? ` — ${emp.department}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>

                    {/* รายชื่อผลการค้นหาแสดงด้านล่างเมื่อมีการพิมพ์ค้นหา */}
                    {isEmployeeDropdownOpen && employeeSearchQuery.trim() !== '' && (
                      <div className="max-h-52 overflow-y-auto bg-white border border-emerald-200 rounded-xl shadow-md divide-y divide-slate-100">
                        {selfMatchesSearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeId('');
                              setEmployeeSearchQuery('');
                              setIsEmployeeDropdownOpen(false);
                              setErrorMsg('');
                            }}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              !isActingForOther
                                ? 'bg-emerald-50 text-emerald-900 font-bold'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">
                                ตัวฉันเอง ({currentUser?.name || 'ผู้ดูแลระบบ'})
                              </div>
                              {currentUser?.department && (
                                <div className="text-[10px] text-slate-400 truncate">
                                  {currentUser.department}
                                </div>
                              )}
                            </div>
                            {!isActingForOther && (
                              <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                            )}
                          </button>
                        )}

                        {filteredEmployeesForSelect.map((emp) => {
                          const val = emp.id || emp.raw_id || emp.employeeId;
                          const isSelected =
                            selectedEmployeeObj &&
                            String(selectedEmployeeObj.id || selectedEmployeeObj.raw_id || selectedEmployeeObj.employeeId) ===
                              String(val);
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                setSelectedEmployeeId(String(val));
                                setEmployeeSearchQuery('');
                                setIsEmployeeDropdownOpen(false);
                                setErrorMsg('');
                              }}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-50 text-emerald-900 font-bold'
                                  : 'hover:bg-emerald-50/50 text-slate-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold truncate">{emp.name}</div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  {[emp.title || emp.position, emp.department].filter(Boolean).join(' • ') || '-'}
                                </div>
                              </div>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                              )}
                            </button>
                          );
                        })}

                        {!selfMatchesSearch && filteredEmployeesForSelect.length === 0 && (
                          <div className="px-3 py-3 text-center text-xs text-slate-400">
                            ไม่พบรายชื่อพนักงานที่ค้นหา
                          </div>
                        )}
                      </div>
                    )}

                    {isActingForOther && (
                      <div className="text-[11px] text-emerald-900 bg-white/85 border border-emerald-200/80 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="truncate">
                          กำลังยื่นใบลาให้: <strong>{selectedEmployeeObj.name}</strong>
                          {selectedEmployeeObj.title || selectedEmployeeObj.position
                            ? ` (${selectedEmployeeObj.title || selectedEmployeeObj.position})`
                            : ''}
                        </span>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {selectedEmployeeObj.department && (
                            <span className="text-emerald-700 font-semibold">
                              {selectedEmployeeObj.department}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeId('');
                              setEmployeeSearchQuery('');
                              setIsEmployeeDropdownOpen(false);
                              setErrorMsg('');
                            }}
                            className="text-[10px] font-bold text-slate-500 hover:text-rose-600 underline cursor-pointer"
                          >
                            เปลี่ยนเป็นตัวเอง
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Leave Type Selection */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-2">
                    ประเภทการลา <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {availableLeaveTypes.map((t) => {
                      let remBadge = '';
                      if (t.id === 'vacation') remBadge = `${activeQuotas.vacation?.remaining ?? 10} วัน`;
                      else if (t.id === 'personal') remBadge = `${activeQuotas.personal?.remaining ?? (activeApplicant?.employmentType === 'พนักงานราชการ' ? 10 : 45)} วัน`;
                      else if (t.id === 'sick') {
                        const isSickActual = activeApplicant?.employmentType === 'พนักงานราชการ' || activeQuotas.sick?.isSickAsActual;
                        remBadge = isSickActual ? 'เท่าที่ป่วยจริง' : `${activeQuotas.sick?.remaining ?? 60} วัน`;
                      } else if (t.id === 'maternity') remBadge = `${activeQuotas.maternity?.remaining ?? 90} วัน`;
                      else if (t.id === 'paternity') remBadge = `${activeQuotas.paternity?.remaining ?? 15} วัน`;
                      else if (t.id === 'ordination') remBadge = `${activeQuotas.ordination?.remaining ?? 120} วัน`;
                      else if (t.id === 'military') remBadge = `${activeQuotas.military?.remaining ?? 7} วัน`;
                      else if (t.id === 'study') {
                        const rem = activeQuotas.study?.remaining ?? 1460;
                        remBadge = rem === 1460 ? '4 ปี' : `${rem} วัน`;
                      } else if (t.id === 'international') {
                        const rem = activeQuotas.international?.remaining ?? 1460;
                        remBadge = rem === 1460 ? '4 ปี' : `${rem} วัน`;
                      } else if (t.id === 'spouse') {
                        const rem = activeQuotas.spouse?.remaining ?? 730;
                        remBadge = rem === 730 ? '2 ปี' : `${rem} วัน`;
                      } else if (t.id === 'rehab') {
                        const rem = activeQuotas.rehab?.remaining ?? 365;
                        remBadge = rem === 365 ? '12 เดือน' : `${rem} วัน`;
                      }

                      return (
                        <button
                          type="button"
                          key={t.id}
                          onClick={() => {
                            setLeaveType(t.id);
                            if (!['vacation', 'personal', 'sick'].includes(t.id)) {
                              setDurationMode('full');
                            }
                            setErrorMsg('');
                            if (!isAdmin) {
                              const minForNew = getMinLeaveDateISO(t.id);
                              const nextWorkingOnly = isWorkingDaysLeaveType(t.id);
                              const invalidForNewType =
                                startDate < minForNew ||
                                (nextWorkingOnly && (isWeekendISO(startDate) || Boolean(isDateHoliday(startDate))));
                              if (invalidForNewType) {
                                const safeInit = getInitialStartDate();
                                setStartDate(safeInit);
                                if (endDate < safeInit || (nextWorkingOnly && (isWeekendISO(endDate) || Boolean(isDateHoliday(endDate))))) {
                                  setEndDate(safeInit);
                                }
                              }
                            }
                          }}
                          className={`py-2 px-2 rounded-2xl border text-center transition-all ${
                            leaveType === t.id
                              ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-bold ring-2 ring-emerald-500/20'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-semibold">{t.label}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            เหลือ {remBadge}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sub-type selector for Ordination vs Hajj (separate PDF forms) */}
                {leaveType === 'ordination' && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3">
                    <label className="block text-xs font-semibold text-emerald-900 mb-2">
                      เลือกรูปแบบการลา (ระบบจะใช้แบบฟอร์มแยกตามที่เลือก)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'ordination', label: 'ไปอุปสมบท', desc: 'แบบใบลาอุปสมบท' },
                        { id: 'hajj', label: 'ไปประกอบพิธีฮัจย์', desc: 'แบบใบลาไปประกอบพิธีฮัจย์' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOrdinationSubType(opt.id)}
                          className={`py-2 px-3 rounded-xl border text-left transition-all ${
                            ordinationSubType === opt.id
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                              : 'bg-white border-emerald-200 text-slate-700 hover:bg-emerald-50'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              ordinationSubType === opt.id ? 'text-emerald-100' : 'text-slate-400'
                            }`}
                          >
                            {opt.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Duration Mode */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                    <label className="block font-semibold text-slate-700">ช่วงเวลา</label>
                    {!allowsHalfDay && (
                      <span className="text-[11px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                        *ประเภทการลานี้ต้องลาเต็มวันเท่านั้น (ไม่สามารถลาครึ่งวันได้)
                      </span>
                    )}
                  </div>
                  <div className="flex space-x-2">
                    {[
                      { id: 'full', label: 'เต็มวัน' },
                      { id: 'half-morning', label: 'ครึ่งวันเช้า' },
                      { id: 'half-afternoon', label: 'ครึ่งวันบ่าย' },
                    ].map((m) => {
                      const isDisabled = !allowsHalfDay && m.id !== 'full';
                      return (
                        <button
                          type="button"
                          key={m.id}
                          disabled={isDisabled}
                          onClick={() => {
                            if (isDisabled) return;
                            setDurationMode(m.id);
                            if (m.id !== 'full') {
                              setEndDate(startDate);
                            }
                          }}
                          title={isDisabled ? 'ประเภทการลานี้ไม่สามารถลาครึ่งวันได้ (มีเฉพาะลากิจ ลาป่วย ลาพักผ่อน)' : undefined}
                          className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-medium border transition-all ${
                            durationMode === m.id
                              ? 'bg-[#2F855A] text-white border-[#2F855A] shadow-xs'
                              : isDisabled
                              ? 'bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed opacity-50'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date Pickers (พ.ศ.) */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ตั้งแต่วันที่ <span className="text-red-500">*</span>
                      </label>
                      <ThaiDatePicker
                        value={startDate}
                        min={isAdmin ? undefined : getMinLeaveDateISO(leaveType)}
                        disableHolidays={isAdmin ? false : isWorkingDaysType}
                        disableWeekends={isAdmin ? false : isWorkingDaysType}
                        onChange={(val) => {
                          setStartDate(val);
                          if (durationMode !== 'full' || val > endDate) setEndDate(val);
                          setErrorMsg('');
                        }}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ถึงวันที่ <span className="text-red-500">*</span>
                      </label>
                      <ThaiDatePicker
                        value={endDate}
                        disabled={durationMode !== 'full'}
                        disableHolidays={isAdmin ? false : isWorkingDaysType}
                        disableWeekends={isAdmin ? false : isWorkingDaysType}
                        onChange={(val) => {
                          setEndDate(val);
                          setErrorMsg('');
                        }}
                        min={isAdmin ? (startDate || undefined) : (startDate || getMinLeaveDateISO(leaveType))}
                      />
                    </div>
                  </div>
                  {getBackdateNotice(leaveType) && (
                    <div className="text-[11px] px-1">
                      <span className="text-emerald-700 font-medium">
                        {getBackdateNotice(leaveType)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Calculated duration summary badge */}
                <div className="p-3 bg-emerald-50/80 rounded-2xl flex items-center justify-between text-xs text-emerald-900 border border-emerald-100">
                  <span className="font-medium">สรุปจำนวนวันลาที่ขอ:</span>
                  <span className="font-bold text-sm bg-white px-3 py-1 rounded-full shadow-xs border border-emerald-200 text-emerald-800 whitespace-nowrap">
                    {daysCount} วัน
                  </span>
                </div>

                {/* Reason (ไม่แสดงสำหรับลาพักผ่อน) */}
                {leaveType !== 'vacation' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      เหตุผลการลา <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      rows={2}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder="ระบุเหตุผลการลา เช่น พบแพทย์, ติดธุระส่วนตัว..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none resize-none"
                    />
                  </div>
                )}

                {/* Colleague handover (เฉพาะลาพักผ่อนเท่านั้น) */}
                {leaveType === 'vacation' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">ผู้ปฏิบัติงานแทน</label>
                    <input
                      type="text"
                      value={substitute}
                      onChange={(e) => setSubstitute(e.target.value)}
                      placeholder="ระบุชื่อ - นามสกุล ผู้ปฏิบัติงานแทน"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none text-slate-800 placeholder-slate-400"
                    />
                  </div>
                )}

                {/* ช่องทางติดต่อระหว่างการลา (ดึงเติมลงแบบฟอร์ม PDF อัตโนมัติ) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ในระหว่างการลาครั้งนี้จะติดต่อกับข้าพเจ้าได้ที่
                  </label>
                  <textarea
                    rows={2}
                    value={contactAddress}
                    onChange={(e) => {
                      setContactAddress(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder="ระบุที่อยู่หรือช่องทางติดต่อระหว่างการลา เช่น บ้านเลขที่ ... ต. ... อ. ... จ. ... หรือ โทร. ..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none resize-none text-slate-800 placeholder-slate-400"
                  />
                </div>

                {/* Attachment */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      เอกสารแนบ (PDF / รูปภาพ)
                      {leaveType === 'sick' && (
                        <span className="text-red-500 font-normal text-xs ml-1">
                          หากลาป่วย3วันขึ้นไปต้องแนบใบรับรองแพทย์
                        </span>
                      )}
                    </label>
                    <span className="text-[11px] text-slate-400">ขนาดไม่เกิน 3 MB</span>
                  </div>
                  <div className={`relative border-2 border-dashed ${
                    leaveType === 'sick' && daysCount >= 3 && !fileName
                      ? 'border-red-300 bg-red-50/40 hover:border-red-400'
                      : 'border-slate-200 hover:border-emerald-400 bg-slate-50/50'
                  } rounded-2xl p-3 text-center transition-colors`}>
                    <input
                      type="file"
                      accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-0"
                    />
                    <div className="flex items-center justify-between px-2 text-xs text-slate-500 relative z-10 pointer-events-none">
                      <div className="flex items-center space-x-2 truncate max-w-[85%]">
                        <UploadCloud className={`w-4 h-4 ${
                          leaveType === 'sick' && daysCount >= 3 && !fileName ? 'text-red-500' : 'text-emerald-600'
                        } flex-shrink-0`} />
                        <span className="truncate">
                          {fileName ? (
                            <span className="font-semibold text-emerald-700">{fileName}</span>
                          ) : leaveType === 'sick' && daysCount >= 3 ? (
                            <span className="text-red-500 font-medium">คลิกเพื่อแนบใบรับรองแพทย์ (จำเป็นสำหรับลาป่วย 3 วันขึ้นไป)</span>
                          ) : (
                            'คลิกเพื่อเลือกไฟล์ PDF หรือรูปภาพ (ไม่เกิน 3 MB)'
                          )}
                        </span>
                      </div>
                      {fileName && (
                        <button
                          type="button"
                          onClick={handleRemoveFile}
                          className="text-rose-500 hover:text-rose-700 p-1 pointer-events-auto transition-colors"
                          title="ลบไฟล์แนบ"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsRequestModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium transition-colors"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full bg-[#2F855A] hover:bg-[#256F4A] text-white font-semibold shadow-sm hover:shadow transition-all"
                  >
                    ยืนยันการขอลา
                  </button>
                </div>
                </form>
              </div>
            )}
          </>
        )}

        {/* ==================== TAB 2: ขอยกเลิกการลา (Preview ซ้าย | ฟอร์มขวา) ==================== */}
        {modalTab === 'cancel' && (
          <>
            {isCancelSuccess ? (
              <div className="p-8 text-center flex flex-col items-center justify-center space-y-3 animate-fade-in-up">
                <DinoMascot
                  pose="success"
                  size={135}
                  bubbleText="ยื่นขอยกเลิกวันลาเรียบร้อยแล้วครับ!"
                />
                <h4 className="text-xl font-extrabold text-slate-800 font-prompt mt-1">
                  ส่งคำขอยกเลิกวันลาเรียบร้อยแล้ว!
                </h4>
                <p className="text-xs sm:text-sm text-slate-500 max-w-sm">
                  คำขอยกเลิกวันลาของคุณถูกส่งไปยังผู้ดูแลระบบเพื่อพิจารณาอนุญาตแล้ว
                </p>
                {lastCancelledReq && (
                  <button
                    type="button"
                    onClick={() => handleDownloadCancelPdf(lastCancelledReq)}
                    disabled={isDownloadingCancelPdf}
                    className="flex items-center space-x-2 px-5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {isDownloadingCancelPdf ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4" />
                    )}
                    <span>ดาวน์โหลดใบขอยกเลิกวันลา (PDF)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsCancelSuccess(false);
                    setCancelReason('');
                    setCancelFileName('');
                    setCancelFileData('');
                    setSelectedCancelId('');
                    setSelectedCancelDates([]);
                    setLastCancelledReq(null);
                    setIsRequestModalOpen(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium text-xs transition-colors"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row flex-1 min-h-0">
                {/* Panel ซ้าย: ตัวอย่างใบขอยกเลิกวันลา (เฉพาะหน้าจอใหญ่) */}
                <div className="hidden lg:flex flex-col w-[400px] xl:w-[460px] flex-shrink-0 bg-slate-100/80 border-r border-slate-200">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50/90 flex-shrink-0">
                    <div className="flex items-center space-x-1.5 text-slate-600">
                      <Eye className="w-4 h-4 text-rose-600" />
                      <span className="text-xs font-bold">
                        ตัวอย่างเอกสาร — {previewFormLabels[previewFormKey] || 'แบบใบขอยกเลิกวันลา'}
                      </span>
                    </div>
                    {isPreviewLoading && (
                      <div className="w-3.5 h-3.5 border-2 border-rose-600/30 border-t-rose-600 rounded-full animate-spin" />
                    )}
                  </div>
                  <div className="flex-1 min-h-0 p-3 relative">
                    {isPreviewLoading && previewUrl && (
                      <div className="absolute top-5 right-5 z-10 px-2.5 py-1 rounded-full bg-rose-600/90 text-white text-[10px] font-semibold shadow-sm flex items-center gap-1.5 pointer-events-none">
                        <span className="w-2.5 h-2.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        กำลังอัปเดตตัวอย่าง...
                      </div>
                    )}
                    {previewUrl ? (
                      <iframe
                        key={previewUrl}
                        src={previewUrl}
                        title="ตัวอย่างใบขอยกเลิกวันลา"
                        className="w-full h-full rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="h-full rounded-xl border border-dashed border-slate-300 bg-white/70 flex flex-col items-center justify-center text-center px-6 space-y-2">
                        <FileText className="w-9 h-9 text-slate-300" />
                        <p className="text-xs font-semibold text-slate-500">
                          {isPreviewLoading
                            ? 'กำลังสร้างตัวอย่างเอกสาร...'
                            : selectedLeave
                            ? 'กำลังเตรียมตัวอย่างใบขอยกเลิก...' : 'เลือกรายการลาที่ต้องการยกเลิกก่อน'}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/90 text-[10px] text-slate-400 flex-shrink-0">
                    * ตัวอย่างนี้คือฉบับจริงที่จะพิมพ์ออกเป็น PDF และจะอัปเดตอัตโนมัติเมื่อคุณแก้ไขข้อมูลในฟอร์ม
                  </div>
                </div>
                <form noValidate onSubmit={handleCancelSubmit} className="flex-1 min-w-0 p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
                {cancelErrorMsg && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 flex items-center space-x-2 text-xs">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{cancelErrorMsg}</span>
                  </div>
                )}

                {/* Select Leave Request to Cancel */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block font-semibold text-slate-700">
                      {selectedLeave && !isSelectingCancelItem
                        ? 'รายการลาที่เลือกยกเลิก'
                        : 'เลือกรายการลาที่ต้องการขอยกเลิก'}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {selectedLeave && !isSelectingCancelItem && cancellableLeaves.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCancelId('');
                          setIsSelectingCancelItem(true);
                          setCancelErrorMsg('');
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 hover:underline"
                      >
                        เปลี่ยนรายการ ({cancellableLeaves.length})
                      </button>
                    )}
                  </div>

                  {cancellableLeaves.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80 text-center space-y-1.5">
                      <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="font-semibold text-slate-600 text-xs sm:text-sm">
                        ยังไม่มีรายการลาที่สามารถขอยกเลิกได้ในขณะนี้
                      </p>
                    </div>
                  ) : selectedLeave && !isSelectingCancelItem ? (
                    /* แสดงเฉพาะรายการที่เลือก ซ่อนรายการอื่นไว้ทั้งหมด */
                    <div className="p-3.5 rounded-2xl border bg-rose-50/80 border-rose-500 ring-2 ring-rose-500/15 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-bold text-slate-800 text-xs sm:text-sm">
                            {selectedLeave.type}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getMiniStatusBadge(selectedLeave.status)}`}
                          >
                            {selectedLeave.status}
                          </span>
                          {selectedLeave.cancelStatus === 'rejected' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 border border-red-200">
                              เคยไม่อนุญาตยกเลิก
                            </span>
                          )}
                        </div>
                        <div className="flex items-center flex-wrap gap-2 mt-1">
                          <span className="text-[11px] text-slate-600 truncate">
                            {selectedLeave.dateRange} ({selectedLeave.days} วัน)
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 flex-shrink-0">
                            <Clock className="w-2.5 h-2.5" />
                            ยกเลิกได้ถึง {formatThaiDateBE(getLastLeaveDateISO(selectedLeave))}
                          </span>
                        </div>
                      </div>
                      <div className="w-5 h-5 rounded-full border-2 border-rose-600 bg-rose-600 flex items-center justify-center flex-shrink-0">
                        <Check className="w-3 h-3 text-white stroke-[3]" />
                      </div>
                    </div>
                  ) : (
                    /* แสดงรายการทั้งหมดให้ผู้ใช้กดเลือก (เมื่อเลือกแล้วจะซ่อนรายการอื่นอัตโนมัติ) */
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {cancellableLeaves.map((req) => {
                        const isSelected = String(selectedCancelId) === String(req.id);
                        return (
                          <button
                            type="button"
                            key={req.id}
                            onClick={() => {
                              setSelectedCancelId(String(req.id));
                              setIsSelectingCancelItem(false);
                              setCancelErrorMsg('');
                            }}
                            className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-rose-50/80 border-rose-500 ring-2 ring-rose-500/15'
                                : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-rose-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span className="font-bold text-slate-800 text-xs sm:text-sm">
                                  {req.type}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getMiniStatusBadge(req.status)}`}
                                >
                                  {req.status}
                                </span>
                                {req.cancelStatus === 'rejected' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 border border-red-200">
                                    เคยไม่อนุญาตยกเลิก
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center flex-wrap gap-2 mt-1">
                                <span className="text-[11px] text-slate-500 truncate">
                                  {req.dateRange} ({req.days} วัน)
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 flex-shrink-0">
                                  <Clock className="w-2.5 h-2.5" />
                                  ยกเลิกได้ถึง {formatThaiDateBE(getLastLeaveDateISO(req))}
                                </span>
                              </div>
                            </div>
                            <div
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                                isSelected ? 'border-rose-600 bg-rose-600' : 'border-slate-300'
                              }`}
                            >
                              {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* รูปแบบการยกเลิกวันลา: ยกเลิกทั้งหมด (ค่าเริ่มต้น) หรือ ยกเลิกบางส่วน (ปฏิทินกดเลือกวันสีแดง) */}
                {selectedLeave && selectedLeaveAllDates.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-rose-50/50 border border-rose-200/80 space-y-2.5">
                    {canPartialCancel && (
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-rose-200/70">
                        <button
                          type="button"
                          onClick={() => {
                            setCancelMode('all');
                            setCancelErrorMsg('');
                          }}
                          className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                            cancelMode === 'all'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-rose-50/70 hover:text-rose-700'
                          }`}
                        >
                          ยกเลิกทั้งหมด
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelMode('partial');
                            setCancelErrorMsg('');
                          }}
                          className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                            cancelMode === 'partial'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-rose-50/70 hover:text-rose-700'
                          }`}
                        >
                          ยกเลิกบางส่วน (เลือกวันที่)
                        </button>
                      </div>
                    )}

                    {!isPartialCancelMode ? (
                      /* การ์ดสรุปสั้นๆ 1 แถวสำหรับโหมดยกเลิกทั้งหมด (ค่าเริ่มต้น) */
                      <div className="px-3 py-2.5 rounded-xl bg-white border border-rose-200/80 flex items-center gap-2 text-xs">
                        <CalendarX2 className="w-4 h-4 text-rose-600 flex-shrink-0" />
                        <span className="font-semibold text-rose-800 leading-snug">
                          ยกเลิกทั้งหมด {computedCancelDays} วัน (
                          {selectedLeave.startDate === (selectedLeave.endDate || selectedLeave.startDate)
                            ? formatThaiDateBE(selectedLeave.startDate)
                            : `${formatThaiDateBE(selectedLeave.startDate)} – ${formatThaiDateBE(selectedLeave.endDate)}`}
                          )
                        </span>
                      </div>
                    ) : (
                      /* ปฏิทินกดเลือกวันที่ต้องการยกเลิก (กดเลือกวันไหน ช่องนั้นจะขึ้นสีแดง) */
                      (() => {
                        const { year: calYear, month: calMonth } = cancelCalendarMonth;
                        const firstDow = new Date(calYear, calMonth, 1).getDay();
                        const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
                        const calCells = [];
                        for (let i = 0; i < firstDow; i += 1) calCells.push(null);
                        for (let d = 1; d <= daysInMonth; d += 1) {
                          const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                          calCells.push({ day: d, iso });
                        }

                        const sMatch = String(selectedLeave.startDate || '').match(/^(\d{4})-(\d{1,2})/);
                        const eMatch = String(selectedLeave.endDate || selectedLeave.startDate || '').match(/^(\d{4})-(\d{1,2})/);
                        const startYM = sMatch ? parseInt(sMatch[1], 10) * 12 + (parseInt(sMatch[2], 10) - 1) : calYear * 12 + calMonth;
                        const endYM = eMatch ? parseInt(eMatch[1], 10) * 12 + (parseInt(eMatch[2], 10) - 1) : startYM;
                        const curYM = calYear * 12 + calMonth;
                        const canPrevMonth = curYM > startYM;
                        const canNextMonth = curYM < endYM;

                        return (
                          <>
                            <div className="rounded-xl bg-white border border-rose-200/80 p-3 shadow-xs space-y-2.5">
                              {/* หัวปฏิทิน: เดือน/พ.ศ. + ปุ่มเลื่อนเดือน + เลือกทั้งหมด/ล้างที่เลือก */}
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={!canPrevMonth}
                                    onClick={() => {
                                      if (!canPrevMonth) return;
                                      setCancelCalendarMonth(
                                        calMonth === 0
                                          ? { year: calYear - 1, month: 11 }
                                          : { year: calYear, month: calMonth - 1 }
                                      );
                                    }}
                                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                    title="เดือนก่อนหน้า"
                                  >
                                    <ChevronLeft className="w-4 h-4" />
                                  </button>
                                  <span className="px-2 text-xs sm:text-sm font-bold text-slate-800 min-w-[118px] text-center">
                                    {THAI_MONTHS_FULL[calMonth]} {calYear + 543}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canNextMonth}
                                    onClick={() => {
                                      if (!canNextMonth) return;
                                      setCancelCalendarMonth(
                                        calMonth === 11
                                          ? { year: calYear + 1, month: 0 }
                                          : { year: calYear, month: calMonth + 1 }
                                      );
                                    }}
                                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                    title="เดือนถัดไป"
                                  >
                                    <ChevronRight className="w-4 h-4" />
                                  </button>
                                </div>

                                <div className="flex items-center gap-2 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCancelDates([...selectableCancelDates]);
                                      setCancelErrorMsg('');
                                    }}
                                    className="text-red-600 hover:text-red-800 font-semibold hover:underline"
                                  >
                                    เลือกทั้งหมด
                                  </button>
                                  <span className="text-slate-300">|</span>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCancelDates([])}
                                    className="text-slate-500 hover:text-slate-800 font-semibold hover:underline"
                                  >
                                    ล้างที่เลือก
                                  </button>
                                </div>
                              </div>

                              {/* ชื่อวัน อา–ส */}
                              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold">
                                {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map((wd, idx) => (
                                  <div
                                    key={wd}
                                    className={`py-1 ${idx === 0 || idx === 6 ? 'text-rose-400' : 'text-slate-400'}`}
                                  >
                                    {wd}
                                  </div>
                                ))}
                              </div>

                              {/* ตารางวันที่ของเดือน */}
                              <div className="grid grid-cols-7 gap-1">
                                {calCells.map((cell, idx) => {
                                  if (!cell) {
                                    return <div key={`empty-${idx}`} className="h-8" />;
                                  }
                                  const { day, iso } = cell;
                                  const isInSpan = selectedLeaveAllDateSet.has(iso);
                                  const isSelectable = selectableCancelDateSet.has(iso);
                                  const isSelectedToCancel = selectedCancelDates.includes(iso);

                                  if (!isInSpan) {
                                    return (
                                      <div
                                        key={iso}
                                        className="h-8 flex items-center justify-center rounded-lg text-xs text-slate-300 select-none"
                                      >
                                        {day}
                                      </div>
                                    );
                                  }

                                  if (!isSelectable) {
                                    return (
                                      <div
                                        key={iso}
                                        title="วันหยุด (ไม่ได้นับเป็นวันลา)"
                                        className="h-8 flex items-center justify-center rounded-lg text-xs bg-slate-100 text-slate-400 select-none"
                                      >
                                        {day}
                                      </div>
                                    );
                                  }

                                  return (
                                    <button
                                      key={iso}
                                      type="button"
                                      onClick={() => toggleCancelDate(iso)}
                                      title={
                                        isSelectedToCancel
                                          ? `เลือกยกเลิกวันที่ ${formatThaiDateBE(iso)} (คลิกอีกครั้งเพื่อเอาออก)`
                                          : `คลิกเพื่อยกเลิกวันที่ ${formatThaiDateBE(iso)}`
                                      }
                                      className={`h-8 rounded-lg text-xs transition-all flex items-center justify-center cursor-pointer ${
                                        isSelectedToCancel
                                          ? 'bg-red-600 text-white font-bold border border-red-600 shadow-sm ring-2 ring-red-200 hover:bg-red-700'
                                          : 'bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700'
                                      }`}
                                    >
                                      {day}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* คำอธิบายสี */}
                              <div className="pt-2 border-t border-slate-100 flex items-center flex-wrap gap-3 text-[10px] text-slate-500">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="w-3 h-3 rounded bg-red-600 inline-block" />
                                  วันที่เลือกยกเลิก
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="w-3 h-3 rounded bg-emerald-50 border border-emerald-300 inline-block" />
                                  วันลาเดิม (คลิกเพื่อเลือกยกเลิก)
                                </span>
                              </div>
                            </div>

                            {/* สรุปวันที่ที่เลือกยกเลิก */}
                            <div className="pt-1.5 flex items-center justify-between flex-wrap gap-1.5 text-[11px]">
                              {computedCancelDays > 0 ? (
                                <>
                                  <span className="text-red-700 font-semibold">
                                    {remainingAfterCancel > 0
                                      ? `ยกเลิกบางส่วน ${computedCancelDays} วัน (${formatCancelDatesBE(
                                          activeCancelDates,
                                          activeCancelDates[0],
                                          activeCancelDates[activeCancelDates.length - 1],
                                          computedCancelDays
                                        )})`
                                      : `ยกเลิกทั้งหมด ${computedCancelDays} วัน (${formatCancelDatesBE(
                                          activeCancelDates,
                                          activeCancelDates[0],
                                          activeCancelDates[activeCancelDates.length - 1],
                                          computedCancelDays
                                        )})`}
                                  </span>
                                  {remainingAfterCancel > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-white border border-rose-200 text-slate-600 font-medium">
                                      คงเหลือวันลาเดิม {remainingAfterCancel} วัน
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-rose-600 font-medium">
                                  กรุณาคลิกเลือกวันที่ต้องการยกเลิกบนปฏิทิน (ช่องที่เลือกจะเป็นสีแดง)
                                </span>
                              )}
                            </div>
                          </>
                        );
                      })()
                    )}
                  </div>
                )}

                {/* Cancel Reason */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    เหตุผลการยกเลิกวันลา <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={cancelReason}
                    disabled={cancellableLeaves.length === 0}
                    onChange={(e) => {
                      setCancelReason(e.target.value);
                      setCancelErrorMsg('');
                    }}
                    placeholder="ระบุเหตุผลที่ต้องการยกเลิกวันลา เช่น ติดภารกิจราชการเร่งด่วน, เปลี่ยนแปลงแผนการเดินทาง..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none resize-none disabled:opacity-50"
                  />
                </div>

                {/* Cancellation Document Attachment */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      แนบเอกสารการยกเลิกวันลา (PDF / รูปภาพ)
                    </label>
                    <span className="text-[11px] text-slate-400">ขนาดไม่เกิน 3 MB</span>
                  </div>
                  <div className="relative border-2 border-dashed border-rose-200 hover:border-rose-400 rounded-2xl p-4 text-center transition-colors bg-rose-50/30">
                    <input
                      type="file"
                      accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                      disabled={cancellableLeaves.length === 0}
                      onChange={handleCancelFileChange}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-0 disabled:cursor-not-allowed"
                    />
                    <div className="flex items-center justify-between px-2 text-xs text-slate-500 relative z-10 pointer-events-none">
                      <div className="flex items-center space-x-2.5 truncate max-w-[85%]">
                        <UploadCloud className="w-5 h-5 text-rose-500 flex-shrink-0" />
                        <span className="truncate">
                          {cancelFileName ? (
                            <span className="font-semibold text-rose-700">{cancelFileName}</span>
                          ) : (
                            'คลิกเพื่อแนบแบบฟอร์ม/เอกสารยกเลิกวันลา (PDF หรือรูปภาพ)'
                          )}
                        </span>
                      </div>
                      {cancelFileName && (
                        <button
                          type="button"
                          onClick={handleRemoveCancelFile}
                          className="text-rose-500 hover:text-rose-700 p-1 pointer-events-auto transition-colors"
                          title="ลบไฟล์แนบ"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Pending Cancellation Requests Notice */}
                {pendingCancelLeaves.length > 0 && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-amber-800 font-bold text-xs">
                      <Clock className="w-3.5 h-3.5" />
                      <span>คำขอยกเลิกที่อยู่ระหว่างรอพิจารณา ({pendingCancelLeaves.length} รายการ)</span>
                    </div>
                    <div className="space-y-1">
                      {pendingCancelLeaves.map((p) => (
                        <div key={p.id} className="text-[11px] text-amber-900/80 flex items-center justify-between">
                          <span className="truncate">{p.type} ({p.dateRange})</span>
                          <span className="font-semibold text-amber-700 flex-shrink-0 ml-2">รอ Admin พิจารณา</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer Buttons */}
                <div className="flex items-center justify-between flex-wrap gap-2 pt-3 border-t border-slate-100">
                  {selectedLeave ? (
                    <button
                      type="button"
                      onClick={() => handleDownloadCancelPdf()}
                      disabled={isDownloadingCancelPdf}
                      className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 font-semibold text-xs transition-all shadow-2xs hover:shadow-xs disabled:opacity-60"
                      title="ดาวน์โหลดแบบฟอร์มใบขอยกเลิกวันลา (PDF) ฉบับทางการ"
                    >
                      {isDownloadingCancelPdf ? (
                        <div className="w-3.5 h-3.5 border-2 border-rose-600/30 border-t-rose-600 rounded-full animate-spin" />
                      ) : (
                        <FileDown className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      <span>ดาวน์โหลดใบยกเลิก (PDF)</span>
                    </button>
                  ) : <div />}
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setIsRequestModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium transition-colors"
                    >
                      ปิด
                    </button>
                    <button
                      type="submit"
                      disabled={cancellableLeaves.length === 0 || isCancelSubmitting}
                      className="px-6 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold shadow-sm hover:shadow transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isCancelSubmitting ? 'กำลังส่งคำขอ...' : 'ยืนยันการยกเลิกวันลา'}
                    </button>
                  </div>
                </div>
                </form>
              </div>
            )}
          </>
        )}
      </div>

      {/* ป็อบอัพยืนยันอีกรอบก่อนส่ง (ทั้งขอลา และ ขอยกเลิกวันลา) */}
      {confirmAction && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isLeaveSubmitting && !isCancelSubmitting) {
              setConfirmAction(null);
            }
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Confirm Header */}
            <div
              className={`px-5 py-4 flex items-center justify-between text-white ${
                confirmAction.mode === 'leave' ? 'bg-[#2E6F4E]' : 'bg-rose-600'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
                  {confirmAction.mode === 'leave' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                  ) : (
                    <CalendarX2 className="w-4 h-4 text-rose-100" />
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-sm sm:text-base font-prompt">
                    {confirmAction.mode === 'leave'
                      ? 'ยืนยันการยื่นคำขอลาอีกครั้ง'
                      : 'ยืนยันการขอยกเลิกวันลาอีกครั้ง'}
                  </h4>
                  <p className="text-[11px] opacity-85">
                    กรุณาตรวจสอบรายละเอียดก่อนส่งคำขอเข้าระบบ
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isLeaveSubmitting || isCancelSubmitting}
                onClick={() => setConfirmAction(null)}
                className="p-1.5 rounded-full hover:bg-white/20 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Confirm Body */}
            <div className="p-5 space-y-4 text-xs sm:text-sm">
              {confirmAction.mode === 'leave' ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  {confirmAction.payload.applicantName && (
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                      <span className="text-slate-500 text-xs">ยื่นใบลาให้:</span>
                      <span className="font-bold text-slate-900 text-right">
                        {confirmAction.payload.applicantName}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">ประเภทการลา:</span>
                    <span className="font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200/70 text-xs">
                      {confirmAction.payload.type}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">ช่วงวันที่ลา:</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {confirmAction.payload.dateRange}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">จำนวนวันลา:</span>
                    <span className="font-bold text-emerald-700">
                      {confirmAction.payload.days} วัน ({confirmAction.payload.durationLabel})
                    </span>
                  </div>
                  {confirmAction.payload.substitute && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 text-xs">ผู้ปฏิบัติงานแทน:</span>
                      <span className="font-medium text-slate-700 text-right">
                        {confirmAction.payload.substitute}
                      </span>
                    </div>
                  )}
                  {confirmAction.payload.reason && (
                    <div className="pt-2 border-t border-slate-200/70">
                      <span className="text-slate-500 text-xs block mb-1">เหตุผลการลา:</span>
                      <p className="text-slate-700 text-xs bg-white p-2.5 rounded-xl border border-slate-200/70 break-words">
                        {confirmAction.payload.reason}
                      </p>
                    </div>
                  )}
                  {confirmAction.payload.contactAddress && (
                    <div className="pt-2 border-t border-slate-200/70">
                      <span className="text-slate-500 text-xs block mb-1">ติดต่อระหว่างลาได้ที่:</span>
                      <p className="text-slate-700 text-xs bg-white p-2.5 rounded-xl border border-slate-200/70 break-words">
                        {confirmAction.payload.contactAddress}
                      </p>
                    </div>
                  )}
                  {confirmAction.payload.attachmentName && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-slate-500 text-xs">เอกสารแนบ:</span>
                      <span className="font-medium text-emerald-700 text-xs truncate max-w-[200px]">
                        {confirmAction.payload.attachmentName}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-200/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">รายการลาเดิม:</span>
                    <span className="font-bold text-rose-800 bg-rose-100/80 px-2.5 py-0.5 rounded-lg border border-rose-200 text-xs">
                      {confirmAction.payload.selectedLeave?.type}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">ช่วงวันที่ลาเดิม:</span>
                    <span className="font-medium text-slate-700 text-right">
                      {confirmAction.payload.selectedLeave?.dateRange} ({confirmAction.payload.selectedLeave?.days} วัน)
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs">วันที่ต้องการยกเลิก:</span>
                    <span className="font-semibold text-rose-700 text-right">
                      {confirmAction.payload.cancelDateLabel} ({confirmAction.payload.cancelDays} วัน)
                    </span>
                  </div>
                  {confirmAction.payload.remainingAfterCancel > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 text-xs">คงเหลือวันลาเดิม:</span>
                      <span className="font-medium text-slate-700">
                        {confirmAction.payload.remainingAfterCancel} วัน
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-rose-200/70">
                    <span className="text-slate-500 text-xs block mb-1">เหตุผลการยกเลิกวันลา:</span>
                    <p className="text-slate-700 text-xs bg-white p-2.5 rounded-xl border border-rose-200/70 break-words">
                      {confirmAction.payload.cancelReason}
                    </p>
                  </div>
                  {confirmAction.payload.cancelAttachmentName && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-slate-500 text-xs">เอกสารแนบ:</span>
                      <span className="font-medium text-rose-700 text-xs truncate max-w-[200px]">
                        {confirmAction.payload.cancelAttachmentName}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] text-slate-500 text-center">
                {confirmAction.mode === 'leave'
                  ? 'หากข้อมูลถูกต้องครบถ้วน กรุณากดปุ่ม "ยืนยันการขอลา" เพื่อส่งคำขอไปยังผู้ดูแลระบบ'
                  : 'หากข้อมูลถูกต้องครบถ้วน กรุณากดปุ่ม "ยืนยันการยกเลิกวันลา" เพื่อส่งคำขอไปยังผู้ดูแลระบบ'}
              </p>

              {/* Confirm Footer Buttons */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isLeaveSubmitting || isCancelSubmitting}
                  onClick={() => setConfirmAction(null)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors disabled:opacity-50"
                >
                  กลับไปแก้ไข
                </button>
                <button
                  type="button"
                  disabled={isLeaveSubmitting || isCancelSubmitting}
                  onClick={
                    confirmAction.mode === 'leave' ? executeLeaveSubmit : executeCancelSubmit
                  }
                  className={`flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-xl text-white font-semibold text-xs shadow-sm transition-all disabled:opacity-60 ${
                    confirmAction.mode === 'leave'
                      ? 'bg-[#2F855A] hover:bg-[#256F4A]'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {(isLeaveSubmitting || isCancelSubmitting) ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>กำลังส่งคำขอ...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {confirmAction.mode === 'leave'
                          ? 'ยืนยันการขอลา'
                          : 'ยืนยันการยกเลิกวันลา'}
                      </span>
                    </>
                  )}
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
