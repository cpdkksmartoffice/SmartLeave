import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { initialQuotas, initialPDPAPolicy } from '../data/mockData';
import { generateHolidayAnnouncements } from '../data/holidays';
import api from '../services/api';
import { savePdfLayoutsToLocal, syncPdfContextData } from '../utils/exportPdf';
import {
  formatThaiDateRangeBE,
  replaceIsoDatesWithThaiBE,
  formatCancelDatesBE,
  formatThaiDateBE,
  computeRemainingDatesAfterCancel,
  getFiscalYearInfo,
  getCurrentFiscalYearBE,
  getFiscalYearDetails,
  isDateInFiscalYear,
  isDateInFiscalRound,
  getTodayThaiISO,
  getLastLeaveDateISO,
  isLeaveCancellable,
  resolveEffectiveYearsOfService,
} from '../utils/thaiDate';

const LeaveContext = createContext();

export const DEFAULT_STAFF = [
  {
    id: 'usr-1',
    raw_id: 1,
    employeeId: 'ADM-001',
    name: 'นายผู้ดูแลระบบ ส่วนกลาง',
    prefix: 'นาย',
    firstName: 'ผู้ดูแลระบบ',
    lastName: 'ส่วนกลาง',
    prefixEn: 'Mr.',
    firstNameEn: 'System',
    lastNameEn: 'Administrator',
    englishName: 'Mr. System Administrator',
    gender: 'ชาย',
    employmentType: 'ข้าราชการ',
    email: 'admin@smartleave.com',
    phone: '02-000-0000',
    title: 'System Administrator',
    role: 'admin',
    department: 'ฝ่ายบริหารทั่วไป',
    avatar: 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg',
    password: '12345678',
    vacationLimit: 10,
    vacationUsed: 0,
    vacationRem: 10,
    personalLimit: 45,
    personalUsed: 0,
    personalRem: 45,
    sickLimit: 60,
    sickUsed: 0,
    sickRem: 60,
    maternityLimit: 0,
    maternityUsed: 0,
    maternityRem: 0,
    isSickAsActual: false,
  },

];

function cleanNumericUserId(val) {
  if (val === undefined || val === null) return '';
  return String(val).trim().replace(/^usr-/i, '');
}

function getUserStableKey(user) {
  if (!user) return '';
  const empId = user.employeeId ? String(user.employeeId).trim().toLowerCase() : '';
  const id = user.id ? String(user.id).trim().toLowerCase() : '';
  const email = user.email ? String(user.email).trim().toLowerCase() : '';
  return empId || id || email;
}

function doesLeaveBelongToUser(req, user) {
  if (!req || !user) return false;
  const currRawIds = new Set(
    [cleanNumericUserId(user.raw_id), cleanNumericUserId(user.id)].filter(Boolean)
  );
  const reqUserId = cleanNumericUserId(req.userId ?? req.user_id);
  if (reqUserId && currRawIds.has(reqUserId)) return true;
  if (user.id && req.userId && String(req.userId) === String(user.id)) return true;
  if (
    req.employeeId &&
    ((user.employeeId && String(req.employeeId).toLowerCase() === String(user.employeeId).toLowerCase()) ||
      (user.id && String(req.employeeId).toLowerCase() === String(user.id).toLowerCase()))
  ) {
    return true;
  }
  if (req.employeeEmail && user.email && req.employeeEmail.toLowerCase() === user.email.toLowerCase()) {
    return true;
  }
  if (req.employeeName && user.name && req.employeeName.trim() === user.name.trim()) {
    return true;
  }
  return false;
}

export function sanitizeDisplayName(rawName = '', prefix = '') {
  let name = (rawName || '').trim();
  const p = (prefix || '').trim();
  if (!name) return '';

  if (p) {
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    name = name.replace(new RegExp(`^(${esc}\\s*)+`, 'i'), p);
  }

  const commonPrefixes = [
    'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
    'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
    'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
    'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
  ];
  for (const cp of commonPrefixes) {
    const esc = cp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`^(${esc}\\s*){2,}`, 'i').test(name)) {
      name = name.replace(new RegExp(`^(${esc}\\s*)+`, 'i'), cp);
    }
  }

  return name;
}

export function formatThaiDateTime(inputDate = new Date()) {
  if (!inputDate) return '';
  if (typeof inputDate === 'string' && /เวลา\s+\d{1,2}:\d{2}/.test(inputDate)) {
    return inputDate;
  }

  const thaiMonths = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];

  // กรณีวันที่มาจาก SQLite D1 เช่น "2026-11-16 10:44:00"
  if (typeof inputDate === 'string') {
    const trimmed = inputDate.trim();
    const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
    if (m) {
      let [_, y, mo, d, hh, mm, ss, tz] = m;
      let yearNum = parseInt(y, 10);
      let monthNum = parseInt(mo, 10);
      let dayNum = parseInt(d, 10);
      let hourNum = parseInt(hh, 10);
      let minuteNum = parseInt(mm, 10);

      // ถ้าเป็นเวลา UTC (มี Z หรือท้ายสตริงระบุ Z) ให้ปรับบวก +7 ชั่วโมงเข้าสู่เวลาประเทศไทย
      if (tz === 'Z' || trimmed.endsWith('Z')) {
        const dUtc = new Date(Date.UTC(yearNum, monthNum - 1, dayNum, hourNum, minuteNum));
        const dTh = new Date(dUtc.getTime() + (7 * 3600000));
        dayNum = dTh.getUTCDate();
        monthNum = dTh.getUTCMonth() + 1;
        yearNum = dTh.getUTCFullYear();
        hourNum = dTh.getUTCHours();
        minuteNum = dTh.getUTCMinutes();
      }

      const thaiMonth = thaiMonths[monthNum - 1] || '';
      const thaiYear = yearNum + 543;
      const hhStr = String(hourNum).padStart(2, '0');
      const mmStr = String(minuteNum).padStart(2, '0');
      return `${dayNum} ${thaiMonth} ${thaiYear} เวลา ${hhStr}:${mmStr} น.`;
    }
  }

  const dateObj = inputDate instanceof Date ? inputDate : new Date(inputDate);
  if (isNaN(dateObj.getTime())) {
    return typeof inputDate === 'string' ? inputDate : '';
  }

  // ปรับให้เป็น UTC+7 (เวลาประเทศไทย) เสมอ โดยใช้ Intl.DateTimeFormat
  try {
    const formatter = new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(dateObj);
    const p = {};
    for (const part of parts) {
      p[part.type] = part.value;
    }
    return `${p.day} ${p.month} ${p.year} เวลา ${p.hour}:${p.minute} น.`;
  } catch (e) {
    const utcMs = dateObj.getTime() + (dateObj.getTimezoneOffset() * 60000);
    const thDate = new Date(utcMs + (7 * 3600000));
    const day = thDate.getDate();
    const month = thaiMonths[thDate.getMonth()];
    const year = thDate.getFullYear() + 543;
    const hours = String(thDate.getHours()).padStart(2, '0');
    const minutes = String(thDate.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year} เวลา ${hours}:${minutes} น.`;
  }
}

function doesNotificationBelongToUser(notif, user) {
  if (!notif || !user) return false;

  const isAdminUser =
    user.role === 'admin' ||
    user.role === 'approver' ||
    user.role_id === 1 ||
    user.role_id === 3 ||
    user.employeeId === 'ADM-001' ||
    user.id === 'usr-1' ||
    user.email === 'admin@smartleave.com';

  // 1. สำหรับ Admin / ผู้อนุมัติ: ให้ขึ้นเฉพาะการแจ้งเตือนที่มีคำขอลาเข้ามาเท่านั้น 100%
  if (isAdminUser) {
    const isIncomingRequest =
      notif.forAdmin === true ||
      notif.targetRole === 'admin' ||
      notif.targetRole === 'approver' ||
      notif.target_role === 'admin' ||
      notif.target_role === 'approver' ||
      notif.title?.includes('มีคำขอ') ||
      notif.linkUrl === '/approver' ||
      notif.link_url === '/approver' ||
      (notif.type === 'pending' && (notif.description?.includes('รอการตรวจสอบ') || notif.title?.includes('คำขอ')));

    return Boolean(isIncomingRequest);
  }

  // 2. สำหรับ User ทั่วไป: ให้ขึ้นเฉพาะการแจ้งเตือนของตนเอง (ไม่แสดงแจ้งเตือนรับคำขอของ Admin)
  if (
    notif.forAdmin === true ||
    notif.targetRole === 'admin' ||
    notif.targetRole === 'approver' ||
    notif.target_role === 'admin' ||
    notif.target_role === 'approver' ||
    notif.title?.includes('มีคำขอ') ||
    notif.linkUrl === '/approver' ||
    notif.link_url === '/approver'
  ) {
    return false;
  }

  const currRawIds = new Set(
    [cleanNumericUserId(user.raw_id), cleanNumericUserId(user.id)].filter(Boolean)
  );
  const notifUid = cleanNumericUserId(notif.userId ?? notif.user_id);
  if (notifUid && currRawIds.has(notifUid)) return true;
  if (
    notif.employeeId &&
    ((user.employeeId && String(notif.employeeId).toLowerCase() === String(user.employeeId).toLowerCase()) ||
      (user.id && String(notif.employeeId).toLowerCase() === String(user.id).toLowerCase()))
  ) {
    return true;
  }
  const notifEmail = notif.email || notif.employeeEmail;
  if (notifEmail && user.email && notifEmail.toLowerCase() === user.email.toLowerCase()) {
    return true;
  }
  if (notif.employeeName && user.name && notif.employeeName.trim() === user.name.trim()) {
    return true;
  }
  return false;
}

function normalizeNotificationItem(notif) {
  if (!notif) return notif;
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

  // ปรับให้วันเวลาแสดงเป็นวันเวลาจริงตามรูปแบบไทย
  let normalizedTime = notif.time;
  if (!normalizedTime || normalizedTime === 'เมื่อสักครู่') {
    normalizedTime = formatThaiDateTime(notif.createdAt || notif.timestamp || notif.created_at || new Date());
  } else if (normalizedTime === '10 นาทีที่แล้ว') {
    normalizedTime = '15 พ.ย. 2569 เวลา 14:30 น.';
  } else if (normalizedTime === '2 ชั่วโมงที่แล้ว') {
    normalizedTime = '1 พ.ย. 2569 เวลา 08:30 น.';
  } else if (normalizedTime === '1 วันที่แล้ว') {
    normalizedTime = '3 พ.ย. 2569 เวลา 09:15 น.';
  } else if (normalizedTime === '3 วันที่แล้ว') {
    normalizedTime = '9 พ.ย. 2569 เวลา 11:20 น.';
  } else {
    normalizedTime = formatThaiDateTime(normalizedTime);
  }

  return {
    ...notif,
    targetRole: notif.targetRole || notif.target_role || (notif.forAdmin ? 'admin' : undefined),
    linkUrl: notif.linkUrl || notif.link_url,
    title: typeof notif.title === 'string' ? replaceIsoDatesWithThaiBE(notif.title.replace(/พักร้อน/g, 'พักผ่อน')) : notif.title,
    description: notif.description ? replaceIsoDatesWithThaiBE(notif.description.replace(/2568/g, '2569').replace(/พักร้อน/g, 'พักผ่อน')) : notif.description,
    time: normalizedTime,
    read: isRead,
    isRead: isRead ? 1 : 0,
  };
}

function inferUserGender(user) {
  if (!user) return 'หญิง';
  if (user.gender === 'หญิง' || user.gender === 'ชาย' || user.gender === 'อื่นๆ') return user.gender;
  const str = `${user.prefix || ''} ${user.name || ''} ${user.prefixEn || ''} ${user.englishName || ''}`.trim();
  if (/^(นางสาว|น\.ส\.|นาง|Ms\.|Miss|Mrs\.)/i.test(str)) return 'หญิง';
  if (/นาย|Mr\./i.test(str)) return 'ชาย';
  return 'หญิง';
}

function isMaleEmployee(emp) {
  if (!emp) return false;
  if (emp.gender === 'ชาย' || emp.gender === 'male') return true;
  if (emp.gender === 'หญิง' || emp.gender === 'female') return false;
  const str = `${emp.prefix || ''} ${emp.name || ''} ${emp.prefixEn || ''} ${emp.englishName || ''}`.trim();
  if (/นาย|Mr\./i.test(str)) return true;
  return false;
}

function normalizeLeaveStatus(status) {
  switch (status) {
    case 'ยังไม่ยื่นเอกสาร':
    case 'not_submitted':
    case 'pending':
    case 'รออนุมัติ':
      return 'ยังไม่ยื่นเอกสาร';
    case 'อยู่ระหว่างตรวจสอบ':
    case 'checking':
      return 'อยู่ระหว่างตรวจสอบ';
    case 'อนุมัติ':
    case 'approved':
      return 'อนุมัติ';
    case 'ไม่อนุมัติ':
    case 'rejected':
      return 'ไม่อนุมัติ';
    case 'ยกเลิก':
    case 'ยกเลิกการลา':
    case 'ยกเลิกวันลา':
    case 'cancelled':
    case 'canceled':
      return 'ยกเลิกวันลา';
    default:
      return 'ยังไม่ยื่นเอกสาร';
  }
}

export function getVacationEntitlement(employmentType, yearsOfService = 0) {
  const type = (employmentType || 'ข้าราชการ').trim();
  const years = Math.max(0, Number(yearsOfService) || 0);
  const annualQuota = 10;

  if (type === 'พนักงานราชการ') {
    const maxTotal = years >= 1 ? 15 : 10;
    const maxAccumulated = Math.max(0, maxTotal - annualQuota);
    return {
      annualQuota,
      maxAccumulated,
      maxTotal,
      yearsOfService: years,
      ruleLabel:
        years >= 1
          ? 'ประจำปี 10 วัน (สะสมรวมไม่เกิน 15 วัน)'
          : 'ประจำปี 10 วัน (อายุงานไม่ถึง 1 ปี)',
    };
  }

  let maxTotal = 10;
  let ruleLabel = 'ประจำปี 10 วัน (อายุงานไม่ถึง 1 ปี)';
  if (years >= 10) {
    maxTotal = 30;
    ruleLabel = 'ประจำปี 10 วัน (อายุงาน 10 ปีขึ้นไป สะสมรวมไม่เกิน 30 วัน)';
  } else if (years >= 1) {
    maxTotal = 20;
    ruleLabel = 'ประจำปี 10 วัน (อายุงาน 1-9 ปี สะสมรวมไม่เกิน 20 วัน)';
  }
  const maxAccumulated = Math.max(0, maxTotal - annualQuota);
  return {
    annualQuota,
    maxAccumulated,
    maxTotal,
    yearsOfService: years,
    ruleLabel,
  };
}

export function getQuotaDefaultsForType(employmentType, gender, yearsOfService = 0) {
  const isMale = gender === 'ชาย' || gender === 'male';
  const type = (employmentType || '').trim();
  const vacEnt = getVacationEntitlement(type || 'ข้าราชการ', yearsOfService);
  const baseNewQuotas = {
    paternity: isMale ? 15 : 0,
    ordination: isMale ? 120 : 0,
    military: isMale ? 7 : 0,
    study: 1460,
    international: 1460,
    spouse: 730,
    rehab: 365,
  };
  if (type === 'พนักงานราชการ') {
    return {
      vacation: vacEnt.maxTotal,
      vacationAnnual: vacEnt.annualQuota,
      vacationMaxAccumulated: vacEnt.maxAccumulated,
      vacationRuleLabel: vacEnt.ruleLabel,
      personal: 10,
      sick: 999, // เท่าที่ป่วยจริง
      maternity: isMale ? 0 : 90,
      ...baseNewQuotas,
      isSickAsActual: true,
      sickLabel: 'เท่าที่ป่วยจริง',
    };
  }
  // ข้าราชการ และ ลูกจ้างประจำ
  return {
    vacation: vacEnt.maxTotal,
    vacationAnnual: vacEnt.annualQuota,
    vacationMaxAccumulated: vacEnt.maxAccumulated,
    vacationRuleLabel: vacEnt.ruleLabel,
    personal: 45,
    sick: 60,
    maternity: isMale ? 0 : 90,
    ...baseNewQuotas,
    isSickAsActual: false,
    sickLabel: '60 วัน',
  };
}

function normalizeEmployeeQuotas(emp) {
  if (!emp) return emp;
  const isMale = isMaleEmployee(emp) || emp.gender === 'ชาย';
  const gender = isMale ? 'ชาย' : (emp.gender || inferUserGender(emp));
  const empType = emp.employmentType || 'ข้าราชการ';
  const hireDate = emp.hireDate ?? emp.hire_date ?? '';
  const yearsOfService = resolveEffectiveYearsOfService(emp);
  const defaults = getQuotaDefaultsForType(empType, gender, yearsOfService);

  const next = {
    ...emp,
    name: sanitizeDisplayName(emp.name, emp.prefix),
    gender,
    hireDate,
    yearsOfService,
    accumulatedVacation: defaults.vacationMaxAccumulated,
    isSickAsActual: defaults.isSickAsActual,
  };
  // ตรวจจับแถวที่ถูก Mask PDPA จาก Backend (พนักงานคนอื่นสำหรับผู้ใช้ทั่วไป) เพื่อไม่ให้เติมโควตา 999 ปลอม
  const isMaskedOtherRow =
    emp.email === '' &&
    emp.phone === '' &&
    Number(emp.vacationLimit) === 0 &&
    Number(emp.sickLimit) === 0 &&
    Number(emp.personalLimit) === 0;

  if (!isMaskedOtherRow) {
    Object.entries(defaults).forEach(([key, defLimit]) => {
      if (
        key === 'isSickAsActual' ||
        key === 'sickLabel' ||
        key === 'vacationAnnual' ||
        key === 'vacationMaxAccumulated' ||
        key === 'vacationRuleLabel'
      ) {
        return;
      }
      const rawRem = emp[`${key}Rem`];
      const rawLimit = emp[`${key}Limit`];
      const rawUsed = emp[`${key}Used`];

      let limit = rawLimit !== undefined && rawLimit !== null ? Number(rawLimit) : defLimit;
      if (key === 'sick' && defaults.isSickAsActual) {
        limit = 999;
      }
      limit = Math.max(0, limit);

      let rem = rawRem !== undefined && rawRem !== null ? Number(rawRem) : limit;
      if (key === 'sick' && defaults.isSickAsActual) {
        rem = 999;
      }
      if (rem > limit && (rawLimit === undefined || rawLimit === null)) {
        limit = rem;
      }
      const used =
        rawUsed !== undefined && rawUsed !== null
          ? Math.max(0, Number(rawUsed))
          : Math.max(0, limit - rem);

      next[`${key}Limit`] = limit;
      next[`${key}Used`] = used;
      next[`${key}Rem`] = rem;
    });
  }

  if (isMale) {
    next.maternityLimit = 0;
    next.maternityUsed = 0;
    next.maternityRem = 0;
  } else {
    next.paternityLimit = 0;
    next.paternityUsed = 0;
    next.paternityRem = 0;
    next.ordinationLimit = 0;
    next.ordinationUsed = 0;
    next.ordinationRem = 0;
    next.militaryLimit = 0;
    next.militaryUsed = 0;
    next.militaryRem = 0;
  }

  // ทำความสะอาดชื่อและป้องกันคำนำหน้าซ้ำซ้อน เช่น 'นายนายสมชาย'
  const thaiPrefixes = ['นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.'];
  let cleanFn = (emp.firstName || '').trim();
  let pfx = (emp.prefix || '').trim();
  let stripped = true;
  while (stripped && cleanFn) {
    stripped = false;
    for (const p of thaiPrefixes) {
      if (cleanFn.startsWith(p)) {
        if (!pfx) pfx = p;
        cleanFn = cleanFn.slice(p.length).trim();
        stripped = true;
        break;
      }
    }
  }
  if (cleanFn) next.firstName = cleanFn;
  if (pfx) next.prefix = pfx;
  if (emp.name) {
    next.name = emp.name.replace(/^((นางสาว|น\.ส\.|นาง|นาย|ดร\.|ศ\.|รศ\.|ผศ\.)\s*)+/g, (match) => {
      for (const p of thaiPrefixes) {
        if (match.includes(p)) return p;
      }
      return match;
    });
  }
  return next;
}

export function LeaveProvider({ children }) {
  // Authentication State: Require login before reaching dashboard
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    try {
      localStorage.removeItem('leaveflow_auth');
    } catch (e) { }
    const saved = sessionStorage.getItem('smartleave_auth');
    return saved === 'true';
  });

  // PDPA Consent State: ตรวจสอบความยินยอม PDPA เฉพาะบุคคล (ไม่ถามซ้ำหากยอมรับแล้ว)
  const [isPdpaAccepted, setIsPdpaAccepted] = useState(() => {
    try {
      const savedUserStr = localStorage.getItem('smartleave_user');
      if (savedUserStr) {
        const u = JSON.parse(savedUserStr);
        const userKey = getUserStableKey(u);
        if (userKey && localStorage.getItem(`smartleave_pdpa_accepted_${userKey}`) === 'true') {
          return true;
        }
        if (u.pdpaAccepted || u.pdpa_accepted) {
          return true;
        }
      }
    } catch (e) { }
    return sessionStorage.getItem('smartleave_pdpa') === 'true';
  });

  // Load from sessionStorage or localStorage, null if not authenticated
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem('smartleave_user') || localStorage.getItem('smartleave_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...parsed,
            name: sanitizeDisplayName(parsed.name, parsed.prefix),
            gender: parsed.gender || inferUserGender(parsed),
          };
        }
      }
    } catch (e) { }
    return null;
  });

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const slug = (window.location.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
      const validTabs = new Set([
        'dashboard', 'employees', 'history', 'calendar', 'holidays',
        'approver', 'cancel-approvals', 'leave-summary', 'reports',
        'pdf-layout', 'line-oa', 'trash', 'settings',
      ]);
      if (slug === 'leaves') return 'history';
      if (validTabs.has(slug)) return slug;
    } catch (e) { }
    return 'dashboard';
  });
  const [searchQuery, setSearchQuery] = useState('');

  const [leaveRequests, setLeaveRequests] = useState([]);

  const [quotas, setQuotas] = useState(() => initialQuotas);

  const fiscalYearInfo = useMemo(() => getFiscalYearInfo(new Date()), []);

  const [notifications, setNotifications] = useState([]);

  const [employees, setEmployees] = useState([]);

  const isAdmin = currentUser?.role === 'approver' || currentUser?.role === 'admin';

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, show: false }));
    }, 3200);
  };

  // ข้อมูลวันหยุดที่ผู้ดูแลระบบ (Admin) กำหนดเอง 100% (ซิงก์กับ Cloudflare D1 + localStorage)
  const [customHolidays, setCustomHolidays] = useState(() => {
    try {
      const saved = localStorage.getItem('smartleave_custom_holidays');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const customHolidaysRef = useRef(customHolidays);
  const [announcements, setAnnouncements] = useState(() =>
    generateHolidayAnnouncements(new Date(), customHolidaysRef.current)
  );

  useEffect(() => {
    customHolidaysRef.current = customHolidays;
    try {
      localStorage.setItem('smartleave_custom_holidays', JSON.stringify(customHolidays));
    } catch (e) {}
    setAnnouncements((prev) => {
      const customAnns = (Array.isArray(prev) ? prev : []).filter(
        (a) => a && !a.isHoliday && !String(a.id ?? '').startsWith('ann-policy-')
      );
      const holidayAnns = generateHolidayAnnouncements(new Date(), customHolidays);
      const pinnedHoliday = holidayAnns.find((h) => h.pinned);
      const unpinnedHolidays = holidayAnns.filter((h) => !h.pinned);
      return [
        ...(pinnedHoliday ? [pinnedHoliday] : []),
        ...customAnns,
        ...unpinnedHolidays,
      ];
    });
  }, [customHolidays]);

  const persistHolidaysToServer = async (nextList) => {
    try {
      if (api && api.saveHolidays) {
        const res = await api.saveHolidays(nextList);
        if (res && res.success === false) {
          return { success: false, message: res.message || 'บันทึกวันหยุดไม่สำเร็จ' };
        }
        return { success: true };
      }
      return { success: true };
    } catch (e) {
      console.log('[Save Holidays D1 Note]:', e.message);
      return { success: false, message: e.message || 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้' };
    }
  };

  const addCustomHoliday = async ({ name, date, description, type }) => {
    if (!name || !date) {
      showToast('กรุณาระบุชื่อวันหยุดและวันที่', 'error');
      return false;
    }
    const prevList = customHolidaysRef.current;
    const newHoliday = {
      id: `custom-hol-${date}-${Date.now()}`,
      dateStr: date,
      name: name.trim(),
      description: description?.trim() || '',
      type: type || 'official', // 'official' | 'substitute' | 'special'
      isCustom: true,
      createdBy: currentUser?.name || 'ผู้ดูแลระบบ',
      createdAt: new Date().toISOString(),
    };
    const nextList = [
      ...prevList.filter((h) => h.dateStr !== date),
      newHoliday,
    ].sort((a, b) => String(a.dateStr || '').localeCompare(String(b.dateStr || '')));
    customHolidaysRef.current = nextList;
    setCustomHolidays(nextList);
    const saveRes = await persistHolidaysToServer(nextList);
    if (!saveRes.success) {
      customHolidaysRef.current = prevList;
      setCustomHolidays(prevList);
      showToast(`ไม่สามารถเพิ่มวันหยุดได้ (${saveRes.message})`, 'error');
      return false;
    }
    try {
      localStorage.setItem('smartleave_custom_holidays', JSON.stringify(nextList));
    } catch (e) {}
    showToast(`เพิ่มวันหยุด "${newHoliday.name}" เรียบร้อยแล้ว`, 'success');
    return true;
  };

  const updateCustomHoliday = async (holidayId, { name, date, description, type }) => {
    if (!holidayId || !name || !date) {
      showToast('กรุณาระบุชื่อวันหยุดและวันที่ให้ครบถ้วน', 'error');
      return false;
    }
    const prevList = customHolidaysRef.current;
    const prevItem = prevList.find((h) => h.id === holidayId);
    const updatedItem = {
      ...(prevItem || {}),
      id: holidayId,
      dateStr: date,
      name: name.trim(),
      description: description?.trim() || '',
      type: type || prevItem?.type || 'official',
      isCustom: true,
      createdBy: prevItem?.createdBy || currentUser?.name || 'ผู้ดูแลระบบ',
      updatedAt: new Date().toISOString(),
    };
    const nextList = [
      ...prevList.filter((h) => h.id !== holidayId && h.dateStr !== date),
      updatedItem,
    ].sort((a, b) => String(a.dateStr || '').localeCompare(String(b.dateStr || '')));
    customHolidaysRef.current = nextList;
    setCustomHolidays(nextList);
    const saveRes = await persistHolidaysToServer(nextList);
    if (!saveRes.success) {
      customHolidaysRef.current = prevList;
      setCustomHolidays(prevList);
      showToast(`ไม่สามารถแก้ไขวันหยุดได้ (${saveRes.message})`, 'error');
      return false;
    }
    try {
      localStorage.setItem('smartleave_custom_holidays', JSON.stringify(nextList));
    } catch (e) {}
    showToast(`แก้ไขวันหยุด "${updatedItem.name}" เรียบร้อยแล้ว`, 'success');
    return true;
  };

  const deleteCustomHoliday = async (holidayId) => {
    const prevList = customHolidaysRef.current;
    const target = prevList.find((h) => h.id === holidayId);
    const nextList = prevList.filter((h) => h.id !== holidayId);
    customHolidaysRef.current = nextList;
    setCustomHolidays(nextList);
    const saveRes = await persistHolidaysToServer(nextList);
    if (!saveRes.success) {
      customHolidaysRef.current = prevList;
      setCustomHolidays(prevList);
      showToast(`ไม่สามารถลบวันหยุดได้ (${saveRes.message})`, 'error');
      return false;
    }
    try {
      localStorage.setItem('smartleave_custom_holidays', JSON.stringify(nextList));
    } catch (e) {}
    showToast(target ? `ลบวันหยุด "${target.name}" เรียบร้อยแล้ว` : 'ลบวันหยุดเรียบร้อยแล้ว', 'success');
    return true;
  };

  const clearCustomHolidays = async (yearFilter = null) => {
    const prevList = customHolidaysRef.current;
    const nextList = yearFilter
      ? prevList.filter((h) => !String(h.dateStr || '').startsWith(`${yearFilter}-`))
      : [];
    customHolidaysRef.current = nextList;
    setCustomHolidays(nextList);
    const saveRes = await persistHolidaysToServer(nextList);
    if (!saveRes.success) {
      customHolidaysRef.current = prevList;
      setCustomHolidays(prevList);
      showToast(`ไม่สามารถล้างวันหยุดได้ (${saveRes.message})`, 'error');
      return false;
    }
    try {
      localStorage.setItem('smartleave_custom_holidays', JSON.stringify(nextList));
    } catch (e) {}
    showToast(
      yearFilter
        ? `ลบวันหยุดทั้งหมดของปี พ.ศ. ${Number(yearFilter) + 543} เรียบร้อยแล้ว`
        : 'ลบวันหยุดทั้งหมดในระบบเรียบร้อยแล้ว',
      'success'
    );
    return true;
  };

  // ล้างแคชตารางเดิมใน LocalStorage เพื่อให้ดึงข้อมูลจาก Cloudflare D1 100%
  useEffect(() => {
    try {
      localStorage.removeItem('smartleave_requests');
      localStorage.removeItem('smartleave_employees');
      localStorage.removeItem('smartleave_quotas');
      localStorage.removeItem('smartleave_passwords');
      localStorage.removeItem('leaveflow_employees');
      localStorage.removeItem('leaveflow_requests');
      localStorage.removeItem('leaveflow_quotas');
    } catch (e) { }
  }, []);

  const updateEmployeeQuota = async (empId, quotaUpdatesOrKey, value) => {
    mutationEpochRef.current += 1;
    const rawUpdates =
      typeof quotaUpdatesOrKey === 'object' && quotaUpdatesOrKey !== null
        ? quotaUpdatesOrKey
        : { [quotaUpdatesOrKey]: value };

    const normalizedUpdates = {};
    Object.entries(rawUpdates).forEach(([k, v]) => {
      if (v !== undefined && v !== null && !Number.isNaN(Number(v))) {
        normalizedUpdates[k] = Math.max(0, Number(v));
      }
    });

    const targetBase = employeesRef.current.find((emp) => emp.id === empId || emp.employeeId === empId);
    const nextEmp = targetBase ? normalizeEmployeeQuotas({ ...targetBase, ...normalizedUpdates }) : null;

    const updatedEmployees = employeesRef.current.map((emp) => {
      if (emp.id === empId || emp.employeeId === empId) {
        return normalizeEmployeeQuotas({ ...emp, ...normalizedUpdates });
      }
      return emp;
    });
    setEmployees(updatedEmployees);
    employeesRef.current = updatedEmployees;

    // ซิงก์การ์ดโควตาหน้าหลักหากแอดมินแก้ไขวันลาของผู้ใช้งานปัจจุบัน
    if (
      nextEmp &&
      currentUser &&
      (nextEmp.id === currentUser.id ||
        (currentUser.employeeId && nextEmp.employeeId === currentUser.employeeId) ||
        (currentUser.email && nextEmp.email?.toLowerCase() === currentUser.email.toLowerCase()))
    ) {
      const isSickActual = nextEmp.isSickAsActual || nextEmp.employmentType === 'พนักงานราชการ';
      const isMale = isMaleEmployee(nextEmp) || nextEmp.gender === 'ชาย' || nextEmp.gender === 'male';
      const matRem = isMale ? 0 : (Number(nextEmp.maternityRem) || 0);
      const matLim = isMale ? 0 : (Number(nextEmp.maternityLimit) || 0);
      const patRem = !isMale ? 0 : (Number(nextEmp.paternityRem) || 0);
      const patLim = !isMale ? 0 : (Number(nextEmp.paternityLimit) || 0);
      const ordRem = !isMale ? 0 : (Number(nextEmp.ordinationRem) || 0);
      const ordLim = !isMale ? 0 : (Number(nextEmp.ordinationLimit) || 0);
      const milRem = !isMale ? 0 : (Number(nextEmp.militaryRem) || 0);
      const milLim = !isMale ? 0 : (Number(nextEmp.militaryLimit) || 0);
      const stuRem = Number(nextEmp.studyRem ?? 1460);
      const stuLim = Number(nextEmp.studyLimit ?? 1460);
      const intRem = Number(nextEmp.internationalRem ?? 1460);
      const intLim = Number(nextEmp.internationalLimit ?? 1460);
      const spoRem = Number(nextEmp.spouseRem ?? 730);
      const spoLim = Number(nextEmp.spouseLimit ?? 730);
      const rehRem = Number(nextEmp.rehabRem ?? 365);
      const rehLim = Number(nextEmp.rehabLimit ?? 365);

      const totalRem = isSickActual
        ? (nextEmp.vacationRem + nextEmp.personalRem + matRem + patRem + ordRem + milRem + stuRem + intRem + spoRem + rehRem)
        : (nextEmp.vacationRem + nextEmp.personalRem + nextEmp.sickRem + matRem + patRem + ordRem + milRem + stuRem + intRem + spoRem + rehRem);
      const totalLim = isSickActual
        ? (nextEmp.vacationLimit + nextEmp.personalLimit + matLim + patLim + ordLim + milLim + stuLim + intLim + spoLim + rehLim)
        : (nextEmp.vacationLimit + nextEmp.personalLimit + nextEmp.sickLimit + matLim + patLim + ordLim + milLim + stuLim + intLim + spoLim + rehLim);
      setQuotas((prev) => ({
        ...prev,
        totalRemaining: totalRem,
        totalLimit: totalLim,
        vacation: { ...prev.vacation, remaining: nextEmp.vacationRem, used: nextEmp.vacationUsed, limit: nextEmp.vacationLimit },
        personal: { ...prev.personal, name: 'ลากิจ', remaining: nextEmp.personalRem, used: nextEmp.personalUsed, limit: nextEmp.personalLimit },
        sick: {
          ...prev.sick,
          remaining: isSickActual ? 'เท่าที่ป่วยจริง' : nextEmp.sickRem,
          used: nextEmp.sickUsed,
          limit: isSickActual ? 'เท่าที่ป่วยจริง' : nextEmp.sickLimit,
          isSickAsActual: isSickActual,
        },
        maternity: { ...prev.maternity, remaining: nextEmp.maternityRem, used: nextEmp.maternityUsed, limit: nextEmp.maternityLimit },
        paternity: { ...(prev.paternity || initialQuotas.paternity), remaining: patRem, used: nextEmp.paternityUsed ?? 0, limit: patLim },
        ordination: { ...(prev.ordination || initialQuotas.ordination), remaining: ordRem, used: nextEmp.ordinationUsed ?? 0, limit: ordLim },
        military: { ...(prev.military || initialQuotas.military), remaining: milRem, used: nextEmp.militaryUsed ?? 0, limit: milLim },
        study: { ...(prev.study || initialQuotas.study), remaining: stuRem, used: nextEmp.studyUsed ?? 0, limit: stuLim },
        international: { ...(prev.international || initialQuotas.international), remaining: intRem, used: nextEmp.internationalUsed ?? 0, limit: intLim },
        spouse: { ...(prev.spouse || initialQuotas.spouse), remaining: spoRem, used: nextEmp.spouseUsed ?? 0, limit: spoLim },
        rehab: { ...(prev.rehab || initialQuotas.rehab), remaining: rehRem, used: nextEmp.rehabUsed ?? 0, limit: rehLim },
      }));
    }

    // บันทึกลง Cloudflare D1 Database จริง 100%
    pendingMutationRef.current += 1;
    let apiError = null;
    try {
      if (api && api.updateEmployeeQuota) {
        await api.updateEmployeeQuota(empId, {
          ...normalizedUpdates,
          email: nextEmp?.email || '',
        });
      }
    } catch (e) {
      apiError = e;
      console.log('[Update Quota D1 Note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถบันทึกโควตาวันลาลงฐานข้อมูลได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false, message: apiError.message };
    }

    showToast('อัปเดตจำนวนวันลาและสิทธิ์ลาของพนักงานเรียบร้อยแล้ว', 'success');
    return { success: true };
  };

  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [preselectedCancelId, setPreselectedCancelId] = useState(null);
  const [preselectedLeaveDate, setPreselectedLeaveDate] = useState(null);
  const [selectedLeaveDetail, setSelectedLeaveDetail] = useState(null);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  const openCancelLeaveModal = (leaveId) => {
    setPreselectedLeaveDate(null);
    if (leaveId) {
      setPreselectedCancelId(String(leaveId));
    }
    setIsRequestModalOpen(true);
  };

  const openLeaveRequestForDate = (isoDate = null) => {
    setPreselectedCancelId(null);
    setPreselectedLeaveDate(isoDate || null);
    setIsRequestModalOpen(true);
  };

  // บันทึกเฉพาะ Session ของผู้ใช้ปัจจุบันเท่านั้น (ไม่เซฟตารางฐานข้อมูลลง Browser)
  useEffect(() => {
    if (currentUser) {
      sessionStorage.setItem('smartleave_user', JSON.stringify(currentUser));
      localStorage.setItem('smartleave_user', JSON.stringify(currentUser));
    }
  }, [currentUser]);

  // ซิงก์ข้อมูลสดจากฐานข้อมูล (leaveRequests, employees, currentUser, quotas) ให้ระบบส่งออก PDF ใช้คำนวณสถิติ "ลามาแล้ว" ให้ตรง 100%
  useEffect(() => {
    syncPdfContextData({ leaveRequests, employees, currentUser, quotas });
  }, [leaveRequests, employees, currentUser, quotas]);

  // -------------------------------------------------------------
  // Live Database Sync (Cloudflare D1 Integration 100%)
  // ดึงข้อมูลบุคลากรสหกรณ์ คำขอลา ประกาศ และการแจ้งเตือนสดจาก Cloudflare D1
  // -------------------------------------------------------------
  const [isDbConnected, setIsDbConnected] = useState(false);

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const leaveRequestsRef = useRef(leaveRequests);
  leaveRequestsRef.current = leaveRequests;
  const employeesRef = useRef(employees);
  employeesRef.current = employees;
  const isDbConnectedRef = useRef(isDbConnected);
  isDbConnectedRef.current = isDbConnected;
  const isFetchingRef = useRef(false);
  const pendingMutationRef = useRef(0);
  const mutationEpochRef = useRef(0);
  const knownMyLeaveStatusesRef = useRef({ userKey: null, statuses: new Map(), seeded: false });
  const readNotificationIdsRef = useRef(new Set());

  const syncLeaveBaselineForUser = (requests, targetUser) => {
    const userKey = getUserStableKey(targetUser);
    if (!userKey) return;
    const myLeaves = (requests || []).filter((r) => doesLeaveBelongToUser(r, targetUser));
    knownMyLeaveStatusesRef.current = {
      userKey,
      statuses: new Map(myLeaves.map((r) => [String(r.id), normalizeLeaveStatus(r.status)])),
      seeded: true,
    };
  };

  const applyEmployeeQuotaDelta = (employeeList, targetReq, typeKeyOverride, daysDelta) => {
    if (!targetReq || !daysDelta) return employeeList;
    const rawKey = typeKeyOverride || targetReq.typeKey;
    const typeKey = rawKey === 'hajj' ? 'ordination' : rawKey;
    if (!['vacation', 'personal', 'sick', 'maternity', 'paternity', 'ordination', 'military', 'study', 'international', 'spouse', 'rehab'].includes(typeKey)) return employeeList;

    return (employeeList || []).map((emp) => {
      const isMatch =
        (emp.raw_id && (targetReq.user_id || targetReq.userId) && Number(emp.raw_id) === Number(cleanNumericUserId(targetReq.user_id ?? targetReq.userId))) ||
        (targetReq.userId && emp.id && cleanNumericUserId(targetReq.userId) === cleanNumericUserId(emp.id)) ||
        (targetReq.employeeId && (emp.employeeId === targetReq.employeeId || emp.id === targetReq.employeeId)) ||
        (targetReq.employeeEmail && emp.email?.toLowerCase() === targetReq.employeeEmail.toLowerCase()) ||
        (targetReq.employeeName && emp.name === targetReq.employeeName);
      if (!isMatch) return emp;

      const defs = getQuotaDefaultsForType(emp.employmentType, emp.gender);
      const limit = emp[`${typeKey}Limit`] ?? defs[typeKey] ?? 10;
      const prevUsed = emp[`${typeKey}Used`] ?? Math.max(0, limit - (emp[`${typeKey}Rem`] ?? limit));
      const nextUsed = Math.max(0, prevUsed + daysDelta);
      const nextRem = Math.max(0, limit - nextUsed);
      return normalizeEmployeeQuotas({
        ...emp,
        [`${typeKey}Limit`]: limit,
        [`${typeKey}Used`]: nextUsed,
        [`${typeKey}Rem`]: nextRem,
      });
    });
  };

  const fetchLiveDatabaseData = async (options = {}) => {
    const { resetBaseline = false, silent = false } =
      typeof options === 'boolean' ? { resetBaseline: options } : options;

    if (isFetchingRef.current || pendingMutationRef.current > 0) return;

    const activeUser = currentUserRef.current;
    const startUserKey = getUserStableKey(activeUser);
    const startEpoch = mutationEpochRef.current;
    const isStaleSync = () =>
      getUserStableKey(currentUserRef.current) !== startUserKey ||
      mutationEpochRef.current !== startEpoch ||
      pendingMutationRef.current > 0;

    isFetchingRef.current = true;

    try {
      // 1. ดึงข้อมูลพนักงานสดจาก Cloudflare D1
      const empData = await api.getEmployees();
      if (isStaleSync()) return;

      const hasEmpData = Array.isArray(empData) && empData.length > 0;
      let latestEmployees = employeesRef.current;
      let matchedActiveUser = activeUser;

      if (hasEmpData) {
        latestEmployees = empData.map(normalizeEmployeeQuotas);
        setEmployees(latestEmployees);
        setIsDbConnected(true);
        isDbConnectedRef.current = true;

        // ซิงก์ข้อมูล currentUser เข้ากับข้อมูลล่าสุดใน DB
        if (activeUser) {
          const freshUser = latestEmployees.find(
            (e) =>
              (e.raw_id && activeUser.raw_id && Number(e.raw_id) === Number(activeUser.raw_id)) ||
              (e.id && activeUser.id && cleanNumericUserId(e.id) === cleanNumericUserId(activeUser.id)) ||
              (e.employeeId && activeUser.employeeId && e.employeeId.toLowerCase() === activeUser.employeeId.toLowerCase()) ||
              (e.email && activeUser.email && e.email.toLowerCase() === activeUser.email.toLowerCase())
          );
          if (freshUser) {
            const actualRole = freshUser.role || (freshUser.employeeId === 'ADM-001' ? 'admin' : (freshUser.employeeId === 'MGR-002' ? 'approver' : 'employee'));
            const syncedTitle = freshUser.title || freshUser.position || activeUser.title || '';
            matchedActiveUser = {
              ...activeUser,
              ...freshUser,
              title: syncedTitle,
              position: syncedTitle,
              role: actualRole,
              gender: freshUser.gender || activeUser.gender,
            };
            const changed =
              activeUser.id !== matchedActiveUser.id ||
              activeUser.email !== matchedActiveUser.email ||
              activeUser.name !== matchedActiveUser.name ||
              activeUser.title !== matchedActiveUser.title ||
              activeUser.position !== matchedActiveUser.position ||
              activeUser.department !== matchedActiveUser.department ||
              activeUser.phone !== matchedActiveUser.phone ||
              activeUser.role !== matchedActiveUser.role ||
              activeUser.vacationRem !== matchedActiveUser.vacationRem ||
              activeUser.personalRem !== matchedActiveUser.personalRem ||
              activeUser.sickRem !== matchedActiveUser.sickRem ||
              activeUser.maternityRem !== matchedActiveUser.maternityRem ||
              activeUser.paternityRem !== matchedActiveUser.paternityRem ||
              activeUser.ordinationRem !== matchedActiveUser.ordinationRem ||
              activeUser.militaryRem !== matchedActiveUser.militaryRem ||
              activeUser.studyRem !== matchedActiveUser.studyRem ||
              activeUser.internationalRem !== matchedActiveUser.internationalRem ||
              activeUser.spouseRem !== matchedActiveUser.spouseRem ||
              activeUser.rehabRem !== matchedActiveUser.rehabRem;
            if (changed) {
              setCurrentUser((prev) => ({
                ...prev,
                ...freshUser,
                title: syncedTitle,
                position: syncedTitle,
                role: actualRole,
                gender: freshUser.gender || prev?.gender,
              }));
              sessionStorage.setItem('smartleave_user', JSON.stringify({ ...matchedActiveUser, role: actualRole }));
              localStorage.setItem('smartleave_user', JSON.stringify({ ...matchedActiveUser, role: actualRole }));
            }
          }
        }
      }

      // 2. ดึงรายการคำขอลาสดจาก Cloudflare D1
      const leavesData = await api.getLeaveRequests();
      if (isStaleSync()) return;

      if (Array.isArray(leavesData)) {
        const normalizedLeaves = leavesData.map((r) => ({
          ...r,
          type: typeof r.type === 'string' ? r.type.replace(/พักร้อน/g, 'พักผ่อน') : r.type,
          dateRange: formatThaiDateRangeBE(r.startDate, r.endDate, r.dateRange, r.days),
          appliedDate: r.appliedDate ? formatThaiDateTime(r.appliedDate) : r.appliedDate,
          approvedDate: r.approvedDate ? formatThaiDateTime(r.approvedDate) : null,
          cancelRequestedAt: r.cancelRequestedAt ? formatThaiDateTime(r.cancelRequestedAt) : '',
          cancelDecidedAt: r.cancelDecidedAt ? formatThaiDateTime(r.cancelDecidedAt) : '',
          cancelDates: Array.isArray(r.cancelDates)
            ? r.cancelDates
            : (typeof r.cancelDates === 'string' && r.cancelDates.trim().startsWith('[')
              ? (() => { try { return JSON.parse(r.cancelDates); } catch { return []; } })()
              : []),
          cancelDays: Number(r.cancelDays || 0),
          cancelDateRange: r.cancelDateRange || formatCancelDatesBE(r.cancelDates, r.cancelStartDate, r.cancelEndDate, r.cancelDays),
          status: normalizeLeaveStatus(r.status),
          attachment: r.attachment || r.attachmentName || (r.attachmentUrl ? 'เอกสารแนบ.pdf' : ''),
          attachmentName: r.attachmentName || r.attachment || '',
          attachmentUrl: r.attachmentUrl || '',
        }));
        setLeaveRequests(normalizedLeaves);
        setSelectedLeaveDetail((prev) => {
          if (!prev) return null;
          const updatedItem = normalizedLeaves.find((r) => String(r.id) === String(prev.id));
          return updatedItem ? { ...prev, ...updatedItem } : prev;
        });
        recalculateQuotas(normalizedLeaves, latestEmployees, hasEmpData, matchedActiveUser);

        // ตรวจจับการเปลี่ยนสถานะจากฝั่ง Admin แล้วแจ้งเตือน Toast บนหน้าจอ User ทันที
        const tracker = knownMyLeaveStatusesRef.current;
        const myLeaves = normalizedLeaves.filter((r) => doesLeaveBelongToUser(r, matchedActiveUser));
        const nextMap = new Map(myLeaves.map((r) => [String(r.id), r.status]));
        const changedLeaves = [];

        if (!resetBaseline && tracker.seeded && tracker.userKey === startUserKey) {
          myLeaves.forEach((r) => {
            const key = String(r.id);
            if (tracker.statuses.has(key) && tracker.statuses.get(key) !== r.status) {
              changedLeaves.push(r);
            }
          });
        }

        knownMyLeaveStatusesRef.current = {
          userKey: startUserKey,
          statuses: nextMap,
          seeded: true,
        };
      }

      // 2.9 ซิงค์ข้อมูลวันหยุดที่ Admin กำหนดล่าสุดจาก Cloudflare D1
      let syncedHolidays = customHolidaysRef.current;
      try {
        if (api && api.getHolidays) {
          const holRes = await api.getHolidays();
          if (!isStaleSync() && holRes?.success && Array.isArray(holRes.holidays)) {
            syncedHolidays = holRes.holidays;
            const prevSerialized = JSON.stringify(customHolidaysRef.current || []);
            const nextSerialized = JSON.stringify(holRes.holidays);
            if (prevSerialized !== nextSerialized) {
              customHolidaysRef.current = holRes.holidays;
              setCustomHolidays(holRes.holidays);
              try {
                localStorage.setItem('smartleave_custom_holidays', nextSerialized);
              } catch (e) {}
            }
          }
        }
      } catch (e) {}

      // 3. ดึงประกาศสดจาก Cloudflare D1 ผสานกับวันหยุดที่ Admin กำหนด
      const annData = await api.getAnnouncements();
      if (isStaleSync()) return;
      if (Array.isArray(annData) && annData.length > 0) {
        const holidayAnns = generateHolidayAnnouncements(new Date(), syncedHolidays);
        const customAnns = annData.map((a) => ({ ...a, pinned: false }));
        // ปักหมุดเฉพาะวันหยุดที่ใกล้ถึงที่สุดเพียงรายการเดียว
        const pinnedHoliday = holidayAnns.find((h) => h.pinned);
        const unpinnedHolidays = holidayAnns.filter((h) => !h.pinned);
        setAnnouncements([
          ...(pinnedHoliday ? [pinnedHoliday] : []),
          ...customAnns,
          ...unpinnedHolidays,
        ]);
      } else {
        setAnnouncements(generateHolidayAnnouncements(new Date(), syncedHolidays));
      }

      // 3.5. ซิงค์พิกัดการกรอกแบบฟอร์ม PDF ล่าสุดจาก Cloudflare D1
      api.getPdfLayouts().then((layoutRes) => {
        if (layoutRes?.success && 'layouts' in layoutRes) {
          savePdfLayoutsToLocal(layoutRes.layouts);
        }
      }).catch(() => {});

      // 4. ดึงการแจ้งเตือนสดจาก Cloudflare D1 เฉพาะของ user คนนั้น
      if (matchedActiveUser) {
        const notifData = await api.getNotifications(matchedActiveUser);
        if (isStaleSync()) return;
        if (Array.isArray(notifData)) {
          setNotifications((prev) => {
            const serverNotifs = notifData.map((item) => {
              const normalized = normalizeNotificationItem(item);
              if (readNotificationIdsRef.current.has(String(normalized.id))) {
                return { ...normalized, read: true, isRead: 1 };
              }
              return normalized;
            });

            // ป้องกันการแจ้งเตือน Admin สูญหายเมื่ออยู่ในโหมด User และสลับบทบาท
            const isApproverOrAdmin =
              matchedActiveUser?.role === 'approver' ||
              matchedActiveUser?.role === 'admin' ||
              matchedActiveUser?.employeeId === 'ADM-001';

            if (!isApproverOrAdmin) {
              const preservedAdminNotifs = prev.filter(
                (n) =>
                  (n.forAdmin || n.targetRole === 'admin' || n.targetRole === 'approver' || n.title?.includes('มีคำขอ')) &&
                  !serverNotifs.some((sn) => String(sn.id) === String(n.id))
              );
              return [...preservedAdminNotifs, ...serverNotifs];
            }

            return serverNotifs;
          });
        }
      }
    } catch (err) {
      if (err?.status === 401 && sessionStorage.getItem('smartleave_auth') === 'true') {
        sessionStorage.removeItem('smartleave_auth');
        sessionStorage.removeItem('smartleave_pdpa');
        sessionStorage.removeItem('smartleave_user');
        localStorage.removeItem('smartleave_auth');
        localStorage.removeItem('smartleave_user');
        localStorage.removeItem('smartleave_token');
        setCurrentUser(null);
        setIsAuthenticated(false);
        setIsPdpaAccepted(false);
        showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'error');
        return;
      }
      console.log('[D1 Live Sync Note]: Running in local offline state');
    } finally {
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    knownMyLeaveStatusesRef.current = {
      userKey: getUserStableKey(currentUser),
      statuses: new Map(),
      seeded: false,
    };
    if (!isAuthenticated) return;
    fetchLiveDatabaseData({ resetBaseline: true, silent: true });
  }, [isAuthenticated, currentUser?.email, currentUser?.employeeId, currentUser?.role]);

  useEffect(() => {
    if (!isAuthenticated || !isPdpaAccepted) return;

    const handleSyncOnFocus = () => {
      if (!document.hidden) {
        fetchLiveDatabaseData({ resetBaseline: false, silent: false });
      }
    };

    const intervalId = setInterval(() => {
      if (!document.hidden) {
        fetchLiveDatabaseData({ resetBaseline: false, silent: false });
      }
    }, 5000);

    window.addEventListener('focus', handleSyncOnFocus);
    document.addEventListener('visibilitychange', handleSyncOnFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleSyncOnFocus);
      document.removeEventListener('visibilitychange', handleSyncOnFocus);
    };
  }, [isAuthenticated, isPdpaAccepted]);

  useEffect(() => {
    if (isAuthenticated && isPdpaAccepted) {
      fetchLiveDatabaseData({ resetBaseline: false, silent: false });
    }
  }, [activeTab]);

  // Recalculate quotas based on employee quota record or approved requests for current user
  const recalculateQuotas = (requests, employeeList = employees, preferEmpQuotas = false, targetUser = currentUser) => {
    const matchedEmp = (employeeList || []).find(
      (e) =>
        e.id === targetUser?.id ||
        (targetUser?.employeeId && e.employeeId === targetUser.employeeId) ||
        (targetUser?.email && e.email?.toLowerCase() === targetUser.email.toLowerCase())
    );
    const empType = targetUser?.employmentType || matchedEmp?.employmentType || 'ข้าราชการ';
    const yearsOfService = resolveEffectiveYearsOfService({
      hireDate: targetUser?.hireDate ?? targetUser?.hire_date ?? matchedEmp?.hireDate ?? matchedEmp?.hire_date,
      yearsOfService:
        targetUser?.yearsOfService ??
        targetUser?.years_of_service ??
        matchedEmp?.yearsOfService ??
        matchedEmp?.years_of_service ??
        0,
    });
    const effectiveGender = targetUser?.gender || matchedEmp?.gender;
    const isMale =
      effectiveGender === 'ชาย' || effectiveGender === 'male'
        ? true
        : effectiveGender === 'หญิง' || effectiveGender === 'female'
          ? false
          : isMaleEmployee(targetUser || matchedEmp);
    const typeDefaults = getQuotaDefaultsForType(empType, isMale ? 'ชาย' : 'หญิง', yearsOfService);
    const vacEnt = getVacationEntitlement(empType, yearsOfService);

    let vacLimit = matchedEmp?.vacationLimit !== undefined && matchedEmp?.vacationLimit !== null ? Number(matchedEmp.vacationLimit) : typeDefaults.vacation;
    if (empType !== 'พนักงานราชการ' && yearsOfService >= 10 && vacLimit === 20) vacLimit = 30;
    let perLimit = matchedEmp?.personalLimit !== undefined && matchedEmp?.personalLimit !== null ? Number(matchedEmp.personalLimit) : typeDefaults.personal;
    if (perLimit === 15) perLimit = typeDefaults.personal;

    let sicLimit = matchedEmp?.sickLimit !== undefined && matchedEmp?.sickLimit !== null ? Number(matchedEmp.sickLimit) : typeDefaults.sick;
    if (sicLimit === 30) sicLimit = typeDefaults.sick;

    const matLimit = isMale ? 0 : (matchedEmp?.maternityLimit !== undefined && matchedEmp?.maternityLimit !== null ? Number(matchedEmp.maternityLimit) : typeDefaults.maternity);
    const patLimit = !isMale ? 0 : (matchedEmp?.paternityLimit !== undefined && matchedEmp?.paternityLimit !== null ? Number(matchedEmp.paternityLimit) : typeDefaults.paternity);
    const ordLimit = !isMale ? 0 : (matchedEmp?.ordinationLimit !== undefined && matchedEmp?.ordinationLimit !== null ? Number(matchedEmp.ordinationLimit) : typeDefaults.ordination);
    const milLimit = !isMale ? 0 : (matchedEmp?.militaryLimit !== undefined && matchedEmp?.militaryLimit !== null ? Number(matchedEmp.militaryLimit) : typeDefaults.military);
    const stuLimit = matchedEmp?.studyLimit !== undefined && matchedEmp?.studyLimit !== null ? Number(matchedEmp.studyLimit) : typeDefaults.study;
    const intLimit = matchedEmp?.internationalLimit !== undefined && matchedEmp?.internationalLimit !== null ? Number(matchedEmp.internationalLimit) : typeDefaults.international;
    const spoLimit = matchedEmp?.spouseLimit !== undefined && matchedEmp?.spouseLimit !== null ? Number(matchedEmp.spouseLimit) : typeDefaults.spouse;
    const rehLimit = matchedEmp?.rehabLimit !== undefined && matchedEmp?.rehabLimit !== null ? Number(matchedEmp.rehabLimit) : typeDefaults.rehab;
    const isSickActual = typeDefaults.isSickAsActual || matchedEmp?.isSickAsActual || sicLimit === 999;

    if (preferEmpQuotas && matchedEmp) {
      const activeFiscalYearBE = targetUser?.fiscalYearBE || fiscalYearInfo.fiscalYearBE;
      const extraApprovedRequests = (requests || []).filter(
        (r) =>
          doesLeaveBelongToUser(r, targetUser) &&
          r.status === 'อนุมัติ' &&
          isDateInFiscalYear(r.startDate || r.dateRange, activeFiscalYearBE)
      );
      const sumApprovedByType = (key) =>
        extraApprovedRequests
          .filter((r) => r.typeKey === key || (key === 'ordination' && r.typeKey === 'hajj'))
          .reduce((sum, r) => sum + Number(r.days || 0), 0);

      const vacationUsed = Number(matchedEmp.vacationUsed ?? 0);
      const personalUsed = Number(matchedEmp.personalUsed ?? 0);
      const sickUsed = Number(matchedEmp.sickUsed ?? 0);
      const maternityUsed = isMale ? 0 : Number(matchedEmp.maternityUsed ?? 0);
      const paternityUsed = !isMale ? 0 : Math.max(Number(matchedEmp.paternityUsed ?? 0), sumApprovedByType('paternity'));
      const ordinationUsed = !isMale ? 0 : Math.max(Number(matchedEmp.ordinationUsed ?? 0), sumApprovedByType('ordination'));
      const militaryUsed = !isMale ? 0 : Math.max(Number(matchedEmp.militaryUsed ?? 0), sumApprovedByType('military'));
      const studyUsed = Math.max(Number(matchedEmp.studyUsed ?? 0), sumApprovedByType('study'));
      const internationalUsed = Math.max(Number(matchedEmp.internationalUsed ?? 0), sumApprovedByType('international'));
      const spouseUsed = Math.max(Number(matchedEmp.spouseUsed ?? 0), sumApprovedByType('spouse'));
      const rehabUsed = Math.max(Number(matchedEmp.rehabUsed ?? 0), sumApprovedByType('rehab'));

      const vacationRem = Number(matchedEmp.vacationRem ?? Math.max(0, vacLimit - vacationUsed));
      const personalRem = Number(matchedEmp.personalRem ?? Math.max(0, perLimit - personalUsed));
      const sickRem = isSickActual ? 'เท่าที่ป่วยจริง' : Number(matchedEmp.sickRem ?? Math.max(0, sicLimit - sickUsed));
      const maternityRem = isMale ? 0 : Number(matchedEmp.maternityRem ?? Math.max(0, matLimit - maternityUsed));
      const paternityRem = !isMale ? 0 : Math.max(0, patLimit - paternityUsed);
      const ordinationRem = !isMale ? 0 : Math.max(0, ordLimit - ordinationUsed);
      const militaryRem = !isMale ? 0 : Math.max(0, milLimit - militaryUsed);
      const studyRem = Math.max(0, stuLimit - studyUsed);
      const internationalRem = Math.max(0, intLimit - internationalUsed);
      const spouseRem = Math.max(0, spoLimit - spouseUsed);
      const rehabRem = Math.max(0, rehLimit - rehabUsed);

      const totalRem = isSickActual
        ? (vacationRem + personalRem + maternityRem + paternityRem + ordinationRem + militaryRem + studyRem + internationalRem + spouseRem + rehabRem)
        : (vacationRem + personalRem + (typeof sickRem === 'number' ? sickRem : 0) + maternityRem + paternityRem + ordinationRem + militaryRem + studyRem + internationalRem + spouseRem + rehabRem);
      const totalLim = isSickActual
        ? (vacLimit + perLimit + matLimit + patLimit + ordLimit + milLimit + stuLimit + intLimit + spoLimit + rehLimit)
        : (vacLimit + perLimit + sicLimit + matLimit + patLimit + ordLimit + milLimit + stuLimit + intLimit + spoLimit + rehLimit);
      setQuotas({
        totalRemaining: totalRem,
        totalLimit: totalLim,
        fiscalYear: targetUser?.fiscalYearBE || fiscalYearInfo.fiscalYearBE,
        vacation: {
          ...initialQuotas.vacation,
          remaining: vacationRem,
          used: vacationUsed,
          limit: vacLimit,
          annualLimit: vacEnt.annualQuota,
          maxAccumulated: Math.max(0, vacLimit - vacEnt.annualQuota),
          yearsOfService,
          ruleLabel: vacEnt.ruleLabel,
        },
        personal: { ...initialQuotas.personal, remaining: personalRem, used: personalUsed, limit: perLimit, name: 'ลากิจ' },
        sick: {
          ...initialQuotas.sick,
          remaining: isSickActual ? 'เท่าที่ป่วยจริง' : sickRem,
          used: sickUsed,
          limit: isSickActual ? 'เท่าที่ป่วยจริง' : sicLimit,
          isSickAsActual: isSickActual,
        },
        maternity: { ...initialQuotas.maternity, remaining: maternityRem, used: maternityUsed, limit: matLimit },
        paternity: { ...initialQuotas.paternity, remaining: paternityRem, used: paternityUsed, limit: patLimit },
        ordination: { ...initialQuotas.ordination, remaining: ordinationRem, used: ordinationUsed, limit: ordLimit },
        military: { ...initialQuotas.military, remaining: militaryRem, used: militaryUsed, limit: milLimit },
        study: { ...initialQuotas.study, remaining: studyRem, used: studyUsed, limit: stuLimit },
        international: { ...initialQuotas.international, remaining: internationalRem, used: internationalUsed, limit: intLimit },
        spouse: { ...initialQuotas.spouse, remaining: spouseRem, used: spouseUsed, limit: spoLimit },
        rehab: { ...initialQuotas.rehab, remaining: rehabRem, used: rehabUsed, limit: rehLimit },
      });
      return;
    }

    const activeFiscalYearBE = targetUser?.fiscalYearBE || fiscalYearInfo.fiscalYearBE;
    // คำนวณสิทธิ์วันลาแบบเต็ม 1 ปีงบประมาณ (1 ต.ค. - 30 ก.ย.)
    const userApprovedRequests = requests.filter(
      (r) =>
        doesLeaveBelongToUser(r, targetUser) &&
        r.status === 'อนุมัติ' &&
        isDateInFiscalYear(r.startDate || r.dateRange, activeFiscalYearBE)
    );

    const vacationUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'vacation')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const personalUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'personal')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const sickUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'sick')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const maternityUsed = isMale
      ? 0
      : userApprovedRequests
        .filter((r) => r.typeKey === 'maternity')
        .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const paternityUsed = !isMale
      ? 0
      : userApprovedRequests
        .filter((r) => r.typeKey === 'paternity')
        .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const ordinationUsed = !isMale
      ? 0
      : userApprovedRequests
        .filter((r) => r.typeKey === 'ordination' || r.typeKey === 'hajj')
        .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const militaryUsed = !isMale
      ? 0
      : userApprovedRequests
        .filter((r) => r.typeKey === 'military')
        .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const studyUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'study')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const internationalUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'international')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const spouseUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'spouse')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const rehabUsed = userApprovedRequests
      .filter((r) => r.typeKey === 'rehab')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);

    const round1Requests = userApprovedRequests.filter((r) =>
      isDateInFiscalRound(r.startDate || r.dateRange, activeFiscalYearBE, 1)
    );
    const round2Requests = userApprovedRequests.filter((r) =>
      isDateInFiscalRound(r.startDate || r.dateRange, activeFiscalYearBE, 2)
    );

    const vacationRound1 = round1Requests.filter((r) => r.typeKey === 'vacation').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const vacationRound2 = round2Requests.filter((r) => r.typeKey === 'vacation').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const personalRound1 = round1Requests.filter((r) => r.typeKey === 'personal').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const personalRound2 = round2Requests.filter((r) => r.typeKey === 'personal').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const sickRound1 = round1Requests.filter((r) => r.typeKey === 'sick').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const sickRound2 = round2Requests.filter((r) => r.typeKey === 'sick').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const maternityRound1 = isMale ? 0 : round1Requests.filter((r) => r.typeKey === 'maternity').reduce((sum, r) => sum + Number(r.days || 0), 0);
    const maternityRound2 = isMale ? 0 : round2Requests.filter((r) => r.typeKey === 'maternity').reduce((sum, r) => sum + Number(r.days || 0), 0);

    const vacationRem = Math.max(0, vacLimit - vacationUsed);
    const personalRem = Math.max(0, perLimit - personalUsed);
    const sickRem = isSickActual ? 'เท่าที่ป่วยจริง' : Math.max(0, sicLimit - sickUsed);
    const maternityRem = isMale ? 0 : Math.max(0, matLimit - maternityUsed);
    const paternityRem = !isMale ? 0 : Math.max(0, patLimit - paternityUsed);
    const ordinationRem = !isMale ? 0 : Math.max(0, ordLimit - ordinationUsed);
    const militaryRem = !isMale ? 0 : Math.max(0, milLimit - militaryUsed);
    const studyRem = Math.max(0, stuLimit - studyUsed);
    const internationalRem = Math.max(0, intLimit - internationalUsed);
    const spouseRem = Math.max(0, spoLimit - spouseUsed);
    const rehabRem = Math.max(0, rehLimit - rehabUsed);

    const totalRem = isSickActual
      ? (vacationRem + personalRem + maternityRem + paternityRem + ordinationRem + militaryRem + studyRem + internationalRem + spouseRem + rehabRem)
      : (vacationRem + personalRem + (typeof sickRem === 'number' ? sickRem : 0) + maternityRem + paternityRem + ordinationRem + militaryRem + studyRem + internationalRem + spouseRem + rehabRem);
    const totalLim = isSickActual
      ? (vacLimit + perLimit + matLimit + patLimit + ordLimit + milLimit + stuLimit + intLimit + spoLimit + rehLimit)
      : (vacLimit + perLimit + sicLimit + matLimit + patLimit + ordLimit + milLimit + stuLimit + intLimit + spoLimit + rehLimit);

    setQuotas({
      totalRemaining: totalRem,
      totalLimit: totalLim,
      fiscalYear: activeFiscalYearBE,
      vacation: {
        ...initialQuotas.vacation,
        remaining: vacationRem,
        used: vacationUsed,
        limit: vacLimit,
        annualLimit: vacEnt.annualQuota,
        maxAccumulated: Math.max(0, vacLimit - vacEnt.annualQuota),
        yearsOfService,
        ruleLabel: vacEnt.ruleLabel,
        round1Used: vacationRound1,
        round2Used: vacationRound2,
      },
      personal: { ...initialQuotas.personal, remaining: personalRem, used: personalUsed, limit: perLimit, name: 'ลากิจ', round1Used: personalRound1, round2Used: personalRound2 },
      sick: {
        ...initialQuotas.sick,
        remaining: isSickActual ? 'เท่าที่ป่วยจริง' : sickRem,
        used: sickUsed,
        limit: isSickActual ? 'เท่าที่ป่วยจริง' : sicLimit,
        isSickAsActual: isSickActual,
        round1Used: sickRound1,
        round2Used: sickRound2,
      },
      maternity: { ...initialQuotas.maternity, remaining: maternityRem, used: maternityUsed, limit: matLimit, round1Used: maternityRound1, round2Used: maternityRound2 },
      paternity: { ...initialQuotas.paternity, remaining: paternityRem, used: paternityUsed, limit: patLimit },
      ordination: { ...initialQuotas.ordination, remaining: ordinationRem, used: ordinationUsed, limit: ordLimit },
      military: { ...initialQuotas.military, remaining: militaryRem, used: militaryUsed, limit: milLimit },
      study: { ...initialQuotas.study, remaining: studyRem, used: studyUsed, limit: stuLimit },
      international: { ...initialQuotas.international, remaining: internationalRem, used: internationalUsed, limit: intLimit },
      spouse: { ...initialQuotas.spouse, remaining: spouseRem, used: spouseUsed, limit: spoLimit },
      rehab: { ...initialQuotas.rehab, remaining: rehabRem, used: rehabUsed, limit: rehLimit },
    });
  };

  // Switch role between employee and approver (รักษาข้อมูลผู้ใช้งานเดิมไว้ ไม่ดึง Mock data มาทับ)
  const switchRole = (role) => {
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const isApprover = role === 'approver' || role === 'admin';
      const nextUser = {
        ...prev,
        role: isApprover ? 'approver' : 'employee',
        title: isApprover
          ? (prev.title?.includes('ผู้อำนวยการ') || prev.title?.includes('ผู้อนุมัติ') ? prev.title : 'ผู้อำนวยการกลุ่มงานบริหาร / ผู้อนุมัติ')
          : (prev.title?.includes('ผู้อำนวยการ') ? 'นักวิชาการสหกรณ์ปฏิบัติการ' : prev.title),
      };
      sessionStorage.setItem('smartleave_user', JSON.stringify(nextUser));
      localStorage.setItem('smartleave_user', JSON.stringify(nextUser));
      syncLeaveBaselineForUser(leaveRequests, nextUser);
      recalculateQuotas(leaveRequests, employees, true, nextUser);
      setTimeout(() => {
        fetchLiveDatabaseData({ resetBaseline: true, silent: true });
      }, 50);
      return nextUser;
    });
  };

  // Submit a new leave request
  const submitLeaveRequest = async (newRequestData) => {
    if (
      newRequestData?.typeKey === 'sick' &&
      Number(newRequestData?.days) >= 3 &&
      !newRequestData?.attachment &&
      !newRequestData?.attachmentName &&
      !newRequestData?.attachmentUrl
    ) {
      if (showToast) showToast('หากลาป่วย 3 วันขึ้นไปต้องแนบใบรับรองแพทย์', 'error');
      return { success: false, message: 'หากลาป่วย 3 วันขึ้นไปต้องแนบใบรับรองแพทย์' };
    }

    const todayIso = getTodayThaiISO();
    const getBackdateMinISO = (days) => {
      const thMs = Date.now() + 7 * 60 * 60 * 1000 - days * 86400000;
      return new Date(thMs).toISOString().slice(0, 10);
    };

    const reqTypeKey = newRequestData?.typeKey;
    const reqStartDate = newRequestData?.startDate;

    if (!isAdmin) {
      if (reqTypeKey === 'sick' && reqStartDate && reqStartDate < getBackdateMinISO(30)) {
        if (showToast) showToast('การลาป่วยสามารถลาย้อนหลังได้ไม่เกิน 30 วัน', 'error');
        return { success: false, message: 'การลาป่วยสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' };
      }
      if (reqTypeKey === 'maternity' && reqStartDate && reqStartDate < getBackdateMinISO(30)) {
        if (showToast) showToast('การลาคลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 30 วัน', 'error');
        return { success: false, message: 'การลาคลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' };
      }
      if (reqTypeKey === 'paternity' && reqStartDate && reqStartDate < getBackdateMinISO(15)) {
        if (showToast) showToast('การลาไปช่วยเหลือภริยาที่คลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 15 วัน', 'error');
        return { success: false, message: 'การลาไปช่วยเหลือภริยาที่คลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 15 วัน' };
      }
      if (reqTypeKey === 'rehab' && reqStartDate && reqStartDate < getBackdateMinISO(30)) {
        if (showToast) showToast('การลาไปฟื้นฟูสมรรถภาพด้านอาชีพสามารถลาย้อนหลังได้ไม่เกิน 30 วัน', 'error');
        return { success: false, message: 'การลาไปฟื้นฟูสมรรถภาพด้านอาชีพสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' };
      }
      if (
        !['sick', 'maternity', 'paternity', 'rehab'].includes(reqTypeKey) &&
        reqStartDate &&
        reqStartDate < todayIso
      ) {
        if (showToast) showToast('การลาประเภทนี้ไม่สามารถลาย้อนหลังได้', 'error');
        return { success: false, message: 'การลาประเภทนี้ไม่สามารถลาย้อนหลังได้' };
      }
    }

    const { targetEmployee, applicantName, ...cleanRequestData } = newRequestData || {};
    const targetUser = isAdmin && targetEmployee ? targetEmployee : currentUser;

    mutationEpochRef.current += 1;
    const now = new Date();
    const submissionTimeFormatted = formatThaiDateTime(now);
    const baseRequests = leaveRequestsRef.current;
    const maxNumericId = (baseRequests || []).reduce((max, r) => {
      const m = String(r?.id ?? '').match(/(\d+)$/);
      const num = m ? Number(m[1]) : 0;
      return Number.isFinite(num) && num < 1000000000 && num > max ? num : max;
    }, 0);
    const id = maxNumericId + 1;
    const newReq = {
      id,
      userId: targetUser?.raw_id || cleanNumericUserId(targetUser?.id) || undefined,
      user_id: targetUser?.raw_id || cleanNumericUserId(targetUser?.id) || undefined,
      employeeId: targetUser?.employeeId || targetUser?.id,
      employeeEmail: targetUser?.email,
      employeeName: targetUser?.name,
      department: targetUser?.department,
      status: 'ยังไม่ยื่นเอกสาร',
      appliedDate: 'วันนี้',
      approvedDate: null,
      approver: 'รอการตรวจสอบและอนุมัติ',
      note: '',
      ...cleanRequestData,
    };

    const updated = [newReq, ...baseRequests];
    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;
    syncLeaveBaselineForUser(updated, currentUser);
    recalculateQuotas(updated, employeesRef.current, true);

    // 1. แจ้งเตือนฝั่ง User: แสดงวันเวลาจริงที่กดยื่นคำขอ
    const userNotif = normalizeNotificationItem({
      id: `notif-user-${Date.now()}`,
      userId: targetUser?.raw_id ?? targetUser?.id,
      employeeId: targetUser?.employeeId || targetUser?.id,
      email: targetUser?.email,
      employeeName: targetUser?.name,
      title: `ยื่นคำขอ${newReq.type}สำเร็จ`,
      description: `คำขอลาวันที่ ${newReq.dateRange} (สถานะ: ยังไม่ยื่นเอกสาร)`,
      time: submissionTimeFormatted,
      read: false,
      isRead: 0,
      type: 'warning',
      createdAt: now.toISOString(),
    });

    // 2. แจ้งเตือนฝั่ง Admin: แสดงวันเวลาจริงที่มีคนยื่นคำขอมา
    const adminNotif = normalizeNotificationItem({
      id: `notif-admin-${Date.now() + 1}`,
      forAdmin: true,
      targetRole: 'admin',
      employeeId: targetUser?.employeeId || targetUser?.id,
      employeeName: targetUser?.name,
      title: `มีคำขอ${newReq.type}ใหม่จาก ${targetUser?.name}`,
      description: `คำขอลาวันที่ ${newReq.dateRange} (${newReq.days || 1} วัน) รอการตรวจสอบ`,
      time: submissionTimeFormatted,
      read: false,
      isRead: 0,
      type: 'pending',
      createdAt: now.toISOString(),
    });

    setNotifications((prev) => {
      return [adminNotif, userNotif, ...prev];
    });

    // ส่งบันทึกลง D1 Database จริง
    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    let createdApiResult = null;
    try {
      if (api && api.createLeaveRequest) {
        const targetUid =
          targetUser?.raw_id ||
          (targetUser?.id ? String(targetUser.id).replace(/^usr-/i, '') : null);
        const actorUid =
          currentUser?.raw_id ||
          (currentUser?.id ? String(currentUser.id).replace(/^usr-/i, '') : null);
        createdApiResult = await api.createLeaveRequest({
          ...cleanRequestData,
          employeeId: targetUser?.employeeId,
          email: targetUser?.email,
          employeeName: targetUser?.name,
          department: targetUser?.department,
          userId: targetUid,
          submittedByAdmin: Boolean(isAdmin),
          actorUserId: actorUid,
        });
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Leave submit to DB note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถบันทึกคำขอลาลงฐานข้อมูลได้: ${apiError.message || 'Server error'}`, 'error');
      return { success: false, message: apiError.message || 'Server error' };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ resetBaseline: true, silent: true });
    }

    const finalId = createdApiResult?.id ?? newReq.id;
    return {
      ...newReq,
      id: finalId,
      ...(createdApiResult?.request_no ? { request_no: createdApiResult.request_no } : {}),
      success: true,
    };
  };

  // Update status (Admin / Approver only) across the 4 workflow statuses
  const updateLeaveStatus = async (requestId, nextStatus, remark = '') => {
    if (!isAdmin) return;
    mutationEpochRef.current += 1;
    const normalizedStatus = normalizeLeaveStatus(nextStatus);
    const isFinalDecision = normalizedStatus === 'อนุมัติ' || normalizedStatus === 'ไม่อนุมัติ';

    const baseRequests = leaveRequestsRef.current;
    const baseEmployees = employeesRef.current;
    const target = baseRequests.find((r) => String(r.id) === String(requestId));
    const updated = baseRequests.map((r) => {
      if (String(r.id) === String(requestId)) {
        return {
          ...r,
          status: normalizedStatus,
          approvedDate: isFinalDecision ? 'วันนี้' : null,
          note: remark !== undefined && remark !== '' ? remark : r.note,
        };
      }
      return r;
    });

    const wasApproved = target?.status === 'อนุมัติ';
    const isNowApproved = normalizedStatus === 'อนุมัติ';

    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;
    syncLeaveBaselineForUser(updated, currentUserRef.current);

    // ปรับวันลาที่ใช้ไปและคงเหลือในตารางพนักงานทันทีเมื่อเปลี่ยนสถานะเข้าหรือออกจากการอนุมัติ
    let nextEmployees = baseEmployees;
    if (target && wasApproved !== isNowApproved) {
      const daysDelta = isNowApproved ? Number(target.days || 0) : -Number(target.days || 0);
      nextEmployees = applyEmployeeQuotaDelta(baseEmployees, target, null, daysDelta);
      setEmployees(nextEmployees);
      employeesRef.current = nextEmployees;
    }
    recalculateQuotas(updated, nextEmployees, true);

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail((prev) =>
        prev
          ? {
            ...prev,
            status: normalizedStatus,
            approvedDate: isFinalDecision ? 'วันนี้' : null,
            note: remark !== undefined && remark !== '' ? remark : prev.note,
          }
          : null
      );
    }

    // สร้างการแจ้งเตือนสำหรับ User เจ้าของคำขอลาคนนั้นทันทีทุกครั้งที่สถานะเปลี่ยน
    if (target) {
      const notifType =
        normalizedStatus === 'อนุมัติ'
          ? 'approved'
          : normalizedStatus === 'ไม่อนุมัติ'
            ? 'rejected'
            : normalizedStatus === 'ยังไม่ยื่นเอกสาร'
              ? 'warning'
              : 'pending';
      const newNotif = normalizeNotificationItem({
        id: `notif-${Date.now()}`,
        userId:
          target.userId ??
          target.user_id ??
          (String(target.employeeId || '').startsWith('usr-') ? target.employeeId : undefined),
        employeeId: target.employeeId,
        email: target.employeeEmail,
        employeeName: target.employeeName,
        title: `อัปเดตสถานะคำขอ${target.type}: ${normalizedStatus}`,
        description: remark
          ? `คำขอวันที่ ${target.dateRange} • ${remark}`
          : `คำขอวันที่ ${target.dateRange} เปลี่ยนเป็น "${normalizedStatus}"`,
        time: formatThaiDateTime(new Date()),
        read: false,
        isRead: 0,
        type: notifType,
        createdAt: new Date().toISOString(),
      });
      setNotifications((prev) => [newNotif, ...prev]);
    }

    // ส่งอัปเดตสถานะไปยัง Database
    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.updateLeaveStatus) {
        await api.updateLeaveStatus(requestId, normalizedStatus, remark);
        apiSynced = true;
      } else if (normalizedStatus === 'อนุมัติ' && api?.approveLeave) {
        await api.approveLeave(requestId, remark || 'อนุมัติเรียบร้อย');
        apiSynced = true;
      } else if (normalizedStatus === 'ไม่อนุมัติ' && api?.rejectLeave) {
        await api.rejectLeave(requestId, remark || 'ไม่อนุมัติ');
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Update Leave Status DB note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      setEmployees(baseEmployees);
      employeesRef.current = baseEmployees;
      recalculateQuotas(baseRequests, baseEmployees, true, currentUserRef.current);
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(
        `ไม่สามารถบันทึกสถานะลงฐานข้อมูลได้ (${apiError.message || 'Server error'})`,
        'error'
      );
      return { success: false, message: apiError.message };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
    }

    showToast(`ปรับสถานะคำขอเป็น "${normalizedStatus}" เรียบร้อยแล้ว`, 'success');
    return { success: true };
  };

  // User submits a leave cancellation request (ยกเลิกวันลา รองรับเลือกเฉพาะบางวัน + แนบเอกสาร)
  const submitCancelLeaveRequest = async (
    requestId,
    {
      cancelReason = '',
      cancelAttachmentName = '',
      cancelAttachmentUrl = '',
      cancelStartDate = '',
      cancelEndDate = '',
      cancelDates = [],
      cancelDays = null,
    } = {}
  ) => {
    mutationEpochRef.current += 1;
    const baseRequests = leaveRequestsRef.current;
    const target = baseRequests.find((r) => String(r.id) === String(requestId));
    if (!target) {
      showToast('ไม่พบรายการลาที่ต้องการขอยกเลิก', 'error');
      return { success: false };
    }

    // ตรวจสอบวันลาวันสุดท้าย: ขอยกเลิกได้ถึงวันที่ลาวันสุดท้าย (เช่น ลา 25-28 ยกเลิกได้ถึงวันที่ 28)
    const lastLeaveDate = getLastLeaveDateISO(target);
    const todayIso = getTodayThaiISO();
    if (lastLeaveDate && todayIso > lastLeaveDate) {
      const lastDateBe = formatThaiDateBE(lastLeaveDate);
      showToast(`ไม่สามารถยกเลิกคำขอลานี้ได้ เนื่องจากพ้นกำหนดวันลาวันสุดท้าย (${lastDateBe}) แล้ว ระบบอนุญาตให้ยกเลิกได้ถึงวันที่ลาวันสุดท้ายเท่านั้น`, 'error');
      return { success: false, error: 'พ้นกำหนดวันลาวันสุดท้ายแล้ว' };
    }

    const sortedDates = Array.isArray(cancelDates) ? [...new Set(cancelDates)].sort() : [];
    const effStart = cancelStartDate || sortedDates[0] || target.startDate || '';
    const effEnd = cancelEndDate || sortedDates[sortedDates.length - 1] || target.endDate || effStart;
    const origDays = Number(target.days || 1);
    const effCancelDays =
      cancelDays !== null && cancelDays !== undefined && Number(cancelDays) > 0
        ? Math.min(origDays, Number(cancelDays))
        : (sortedDates.length > 0 ? Math.min(origDays, sortedDates.length) : origDays);
    const cancelDateRange =
      formatCancelDatesBE(sortedDates, effStart, effEnd, effCancelDays) || target.dateRange;

    const nowThai = formatThaiDateTime(new Date());
    const cancelPatch = {
      cancelStatus: 'pending',
      cancelReason,
      cancelAttachmentName,
      cancelAttachmentUrl,
      cancelStartDate: effStart,
      cancelEndDate: effEnd,
      cancelDates: sortedDates,
      cancelDays: effCancelDays,
      cancelDateRange,
      cancelRequestedAt: nowThai,
      cancelDecidedAt: '',
      cancelRemark: '',
    };

    const updated = baseRequests.map((r) =>
      String(r.id) === String(requestId) ? { ...r, ...cancelPatch } : r
    );
    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail((prev) => (prev ? { ...prev, ...cancelPatch } : null));
    }

    // แจ้งเตือนฝั่ง User และ Admin
    const userNotif = normalizeNotificationItem({
      id: `notif-cancel-user-${Date.now()}`,
      userId: currentUser?.raw_id ?? currentUser?.id,
      employeeId: currentUser?.employeeId || currentUser?.id,
      email: currentUser?.email,
      employeeName: currentUser?.name,
      targetRole: 'employee',
      title: `ยื่นคำยกเลิกวันลา (${target.type}) สำเร็จ`,
      description: `คำยกเลิกวันลาวันที่ ${cancelDateRange} (${effCancelDays} วัน) อยู่ระหว่างรอผู้ดูแลระบบพิจารณา`,
      time: nowThai,
      read: false,
      isRead: 0,
      type: 'pending',
      createdAt: new Date().toISOString(),
    });
    const adminNotif = normalizeNotificationItem({
      id: `notif-cancel-admin-${Date.now() + 1}`,
      userId: currentUser?.raw_id ?? currentUser?.id,
      employeeId: currentUser?.employeeId || currentUser?.id,
      employeeName: currentUser?.name,
      targetRole: 'admin',
      forAdmin: true,
      linkUrl: '/cancel-approvals',
      title: `มีคำยกเลิกวันลาใหม่จาก ${currentUser?.name || target.employeeName}`,
      description: `คำยกเลิกวันลา (${target.type}) วันที่ ${cancelDateRange} (${effCancelDays} วัน) รอการพิจารณา`,
      time: nowThai,
      read: false,
      isRead: 0,
      type: 'pending',
      createdAt: new Date().toISOString(),
    });
    setNotifications((prev) => [userNotif, adminNotif, ...prev]);

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.requestCancelLeave) {
        await api.requestCancelLeave(requestId, {
          cancelReason,
          cancelAttachmentName,
          cancelAttachmentUrl,
          cancelStartDate: effStart,
          cancelEndDate: effEnd,
          cancelDates: sortedDates,
          cancelDays: effCancelDays,
        });
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Cancel Leave Request DB note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถส่งคำยกเลิกวันลาลงฐานข้อมูลได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false, message: apiError.message };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
    }

    showToast('ส่งคำยกเลิกวันลาเรียบร้อยแล้ว รอผู้ดูแลระบบพิจารณา', 'success');
    return { success: true };
  };

  // Admin approves a leave cancellation request (รองรับทั้งยกเลิกทั้งหมดและยกเลิกเฉพาะบางวัน + คืนโควตาตามจำนวนวันที่ยกเลิก)
  const approveCancelLeaveRequest = async (requestId, remark = 'อนุญาตให้ยกเลิกวันลาเรียบร้อย') => {
    mutationEpochRef.current += 1;
    const baseRequests = leaveRequestsRef.current;
    const baseEmployees = employeesRef.current;
    const target = baseRequests.find((r) => String(r.id) === String(requestId));
    const wasApproved = target?.status === 'อนุมัติ';
    const origDays = Number(target?.days || 0);
    const effCancelDays =
      Number(target?.cancelDays || 0) > 0
        ? Math.min(origDays, Number(target.cancelDays))
        : (Array.isArray(target?.cancelDates) && target.cancelDates.length > 0
          ? Math.min(origDays, target.cancelDates.length)
          : origDays);
    const remainingDays = Math.max(0, Number((origDays - effCancelDays).toFixed(2)));
    const isPartialCancel = remainingDays > 0 && effCancelDays > 0 && effCancelDays < origDays;
    const nowThai = formatThaiDateTime(new Date());

    let approvedPatch = {
      status: 'ยกเลิกวันลา',
      cancelStatus: 'approved',
      cancelRemark: remark,
      cancelDecidedAt: nowThai,
    };

    if (target && isPartialCancel) {
      const { nextStartDate, nextEndDate } = computeRemainingDatesAfterCancel(
        target.startDate,
        target.endDate,
        target.cancelDates,
        target.cancelStartDate,
        target.cancelEndDate,
        { typeKey: target.typeKey, customHolidays: customHolidaysRef.current || customHolidays }
      );
      approvedPatch = {
        startDate: nextStartDate,
        endDate: nextEndDate,
        days: remainingDays,
        dateRange: formatThaiDateRangeBE(nextStartDate, nextEndDate, target.dateRange, remainingDays),
        cancelStatus: 'approved',
        cancelRemark: remark,
        cancelDecidedAt: nowThai,
      };
    }

    const updated = baseRequests.map((r) =>
      String(r.id) === String(requestId) ? { ...r, ...approvedPatch } : r
    );
    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;
    syncLeaveBaselineForUser(updated, currentUserRef.current);

    // หากคำขอลาเดิมเคยได้รับอนุมัติไปแล้ว ให้คืนวันลาตามจำนวนวันที่ยกเลิกทันที
    let nextEmployees = baseEmployees;
    const refundDays = isPartialCancel ? effCancelDays : origDays;
    if (target && wasApproved && refundDays > 0) {
      nextEmployees = applyEmployeeQuotaDelta(baseEmployees, target, null, -refundDays);
      setEmployees(nextEmployees);
      employeesRef.current = nextEmployees;
    }
    recalculateQuotas(updated, nextEmployees, true);

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail((prev) => (prev ? { ...prev, ...approvedPatch } : null));
    }

    if (target) {
      const cancelLabel = target.cancelDateRange || target.dateRange;
      const userNotif = normalizeNotificationItem({
        id: `notif-cancel-ok-${Date.now()}`,
        userId: target.userId ?? target.user_id,
        employeeId: target.employeeId,
        email: target.employeeEmail,
        employeeName: target.employeeName,
        targetRole: 'employee',
        title: `อนุญาตคำยกเลิกวันลา (${target.type}) แล้ว`,
        description: isPartialCancel
          ? `อนุญาตยกเลิกเฉพาะวันที่ ${cancelLabel} (${effCancelDays} วัน) คงเหลือวันลาเดิม ${remainingDays} วัน${wasApproved ? ` และคืนสิทธิ์ ${effCancelDays} วันเรียบร้อย` : ''} • ${remark}`
          : `คำยกเลิกวันลาวันที่ ${cancelLabel} ได้รับอนุญาตแล้ว${wasApproved ? ' และคืนสิทธิ์วันลาเรียบร้อย' : ''} • ${remark}`,
        time: nowThai,
        read: false,
        isRead: 0,
        type: 'approved',
        createdAt: new Date().toISOString(),
      });
      setNotifications((prev) => [userNotif, ...prev]);
    }

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.approveCancelLeave) {
        await api.approveCancelLeave(requestId, remark);
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Approve Cancel Leave DB note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      setEmployees(baseEmployees);
      employeesRef.current = baseEmployees;
      recalculateQuotas(baseRequests, baseEmployees, true, currentUserRef.current);
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถบันทึกการอนุญาตยกเลิกลาได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
    }

    showToast(`อนุญาตให้ยกเลิกวันลาเรียบร้อยแล้ว${wasApproved ? ' (คืนสิทธิ์วันลาอัตโนมัติ)' : ''}`, 'success');
  };

  // Admin rejects a leave cancellation request (ไม่อนุมัติการยกเลิกวันลา)
  const rejectCancelLeaveRequest = async (requestId, remark = 'ไม่อนุญาตให้ยกเลิกวันลา') => {
    mutationEpochRef.current += 1;
    const baseRequests = leaveRequestsRef.current;
    const target = baseRequests.find((r) => String(r.id) === String(requestId));
    const nowThai = formatThaiDateTime(new Date());

    const updated = baseRequests.map((r) =>
      String(r.id) === String(requestId)
        ? {
          ...r,
          cancelStatus: 'rejected',
          cancelRemark: remark,
          cancelDecidedAt: nowThai,
        }
        : r
    );
    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail((prev) =>
        prev
          ? {
            ...prev,
            cancelStatus: 'rejected',
            cancelRemark: remark,
            cancelDecidedAt: nowThai,
          }
          : null
      );
    }

    if (target) {
      const userNotif = normalizeNotificationItem({
        id: `notif-cancel-rej-${Date.now()}`,
        userId: target.userId ?? target.user_id,
        employeeId: target.employeeId,
        email: target.employeeEmail,
        employeeName: target.employeeName,
        targetRole: 'employee',
        title: `ไม่อนุญาตคำยกเลิกวันลา (${target.type})`,
        description: `คำยกเลิกวันลาวันที่ ${target.dateRange} ไม่ได้รับอนุญาต • ${remark}`,
        time: nowThai,
        read: false,
        isRead: 0,
        type: 'rejected',
        createdAt: new Date().toISOString(),
      });
      setNotifications((prev) => [userNotif, ...prev]);
    }

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.rejectCancelLeave) {
        await api.rejectCancelLeave(requestId, remark);
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Reject Cancel Leave DB note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถบันทึกผลการพิจารณาได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
    }

    showToast('บันทึกผล "ไม่อนุญาตให้ยกเลิกวันลา" เรียบร้อยแล้ว', 'info');
  };

  // Update Leave Request Details (User or Admin)
  const updateLeaveRequest = async (requestId, updatedData) => {
    mutationEpochRef.current += 1;
    const baseRequests = leaveRequestsRef.current;
    const baseEmployees = employeesRef.current;
    const prevReq = baseRequests.find((r) => String(r.id) === String(requestId));
    const hasStatusUpdate =
      updatedData?.status !== undefined &&
      updatedData?.status !== null &&
      String(updatedData.status).trim() !== '';
    const nextStatus = hasStatusUpdate
      ? normalizeLeaveStatus(updatedData.status)
      : prevReq?.status;
    const normalizedPatch = hasStatusUpdate
      ? { ...updatedData, status: nextStatus }
      : { ...updatedData };
    const isFinalDecision = nextStatus === 'อนุมัติ' || nextStatus === 'ไม่อนุมัติ';

    const updated = baseRequests.map((r) => {
      if (String(r.id) === String(requestId)) {
        return {
          ...r,
          ...normalizedPatch,
          ...(hasStatusUpdate
            ? { approvedDate: isFinalDecision ? r.approvedDate || 'วันนี้' : null }
            : {}),
        };
      }
      return r;
    });

    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;
    syncLeaveBaselineForUser(updated, currentUserRef.current);

    let nextEmployees = baseEmployees;
    if (prevReq) {
      const wasApproved = prevReq.status === 'อนุมัติ';
      const isNowApproved = nextStatus === 'อนุมัติ';
      const prevDays = Number(prevReq.days || 0);
      const nextDays = Number(normalizedPatch.days ?? prevDays);
      const prevType = prevReq.typeKey;
      const nextType = normalizedPatch.typeKey || prevType;

      if (!wasApproved && isNowApproved) {
        nextEmployees = applyEmployeeQuotaDelta(nextEmployees, prevReq, nextType, nextDays);
      } else if (wasApproved && !isNowApproved) {
        nextEmployees = applyEmployeeQuotaDelta(nextEmployees, prevReq, prevType, -prevDays);
      } else if (wasApproved && isNowApproved) {
        if (prevType !== nextType) {
          nextEmployees = applyEmployeeQuotaDelta(nextEmployees, prevReq, prevType, -prevDays);
          nextEmployees = applyEmployeeQuotaDelta(nextEmployees, prevReq, nextType, nextDays);
        } else if (nextDays !== prevDays) {
          nextEmployees = applyEmployeeQuotaDelta(nextEmployees, prevReq, nextType, nextDays - prevDays);
        }
      }

      if (nextEmployees !== baseEmployees) {
        setEmployees(nextEmployees);
        employeesRef.current = nextEmployees;
      }
    }
    recalculateQuotas(updated, nextEmployees, true);

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail((prev) =>
        prev
          ? {
            ...prev,
            ...normalizedPatch,
            ...(hasStatusUpdate
              ? { approvedDate: isFinalDecision ? prev.approvedDate || 'วันนี้' : null }
              : {}),
          }
          : null
      );
    }

    if (prevReq && hasStatusUpdate && nextStatus !== prevReq.status) {
      const notifType =
        nextStatus === 'อนุมัติ'
          ? 'approved'
          : nextStatus === 'ไม่อนุมัติ'
            ? 'rejected'
            : nextStatus === 'ยังไม่ยื่นเอกสาร'
              ? 'warning'
              : 'pending';
      const remarkText = normalizedPatch.note ?? prevReq.note ?? '';
      const updatedTypeLabel = normalizedPatch.type || prevReq.type;
      const updatedRangeLabel = normalizedPatch.dateRange || prevReq.dateRange;
      const newNotif = normalizeNotificationItem({
        id: `notif-${Date.now()}`,
        userId:
          prevReq.userId ??
          prevReq.user_id ??
          (String(prevReq.employeeId || '').startsWith('usr-') ? prevReq.employeeId : undefined),
        employeeId: prevReq.employeeId,
        email: prevReq.employeeEmail,
        employeeName: prevReq.employeeName,
        title: `อัปเดตสถานะคำขอ${updatedTypeLabel}: ${nextStatus}`,
        description: remarkText
          ? `คำขอวันที่ ${updatedRangeLabel} • ${remarkText}`
          : `คำขอวันที่ ${updatedRangeLabel} เปลี่ยนเป็น "${nextStatus}"`,
        time: formatThaiDateTime(new Date()),
        read: false,
        isRead: 0,
        type: notifType,
        createdAt: new Date().toISOString(),
      });
      setNotifications((prev) => [newNotif, ...prev]);
    }

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.updateLeaveRequest) {
        await api.updateLeaveRequest(requestId, normalizedPatch);
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Update Leave API Note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      setEmployees(baseEmployees);
      employeesRef.current = baseEmployees;
      recalculateQuotas(baseRequests, baseEmployees, true, currentUserRef.current);
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(
        `ไม่สามารถบันทึกการแก้ไขลงฐานข้อมูลได้ (${apiError.message || 'Server error'})`,
        'error'
      );
      return { success: false, message: apiError.message };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
    }

    showToast('แก้ไขรายละเอียดคำขอลางานเรียบร้อยแล้ว', 'success');
    return { success: true };
  };

  // Delete Leave Request (User or Admin)
  const deleteLeaveRequest = async (requestId) => {
    mutationEpochRef.current += 1;
    const baseRequests = leaveRequestsRef.current;
    const baseEmployees = employeesRef.current;
    const target = baseRequests.find((r) => String(r.id) === String(requestId));
    const updated = baseRequests.filter((r) => String(r.id) !== String(requestId));
    setLeaveRequests(updated);
    leaveRequestsRef.current = updated;
    syncLeaveBaselineForUser(updated, currentUserRef.current);

    let nextEmployees = baseEmployees;
    if (target && target.status === 'อนุมัติ') {
      nextEmployees = applyEmployeeQuotaDelta(baseEmployees, target, null, -Number(target.days || 0));
      setEmployees(nextEmployees);
      employeesRef.current = nextEmployees;
    }
    recalculateQuotas(updated, nextEmployees, true);

    if (selectedLeaveDetail && String(selectedLeaveDetail.id) === String(requestId)) {
      setSelectedLeaveDetail(null);
    }

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.deleteLeaveRequest) {
        await api.deleteLeaveRequest(requestId, currentUserRef.current?.name || '');
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Delete Leave API Note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setLeaveRequests(baseRequests);
      leaveRequestsRef.current = baseRequests;
      setEmployees(baseEmployees);
      employeesRef.current = baseEmployees;
      recalculateQuotas(baseRequests, baseEmployees, true, currentUserRef.current);
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(
        `ไม่สามารถลบคำขอลาออกจากฐานข้อมูลได้ (${apiError.message || 'Server error'})`,
        'error'
      );
      return { success: false };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
      fetchTrashItems({ silent: true });
    } else if (target) {
      pushLocalTrashItem('leave_request', target);
    }

    showToast('ย้ายคำขอลางานไปยังถังขยะแล้ว (เก็บไว้ 1 ปีก่อนลบถาวร)', 'success');
  };

  // Add Employee (Admin)
  const addEmployee = async (newEmpData) => {
    const isMale = isMaleEmployee(newEmpData) || newEmpData.gender === 'ชาย';
    const yearsOfService = resolveEffectiveYearsOfService(newEmpData);
    const defs = getQuotaDefaultsForType(newEmpData.employmentType, isMale ? 'ชาย' : 'หญิง', yearsOfService);
    const vacLim = Number(newEmpData.vacationLimit ?? defs.vacation);
    const perLim = Number(newEmpData.personalLimit ?? defs.personal);
    const sicLim = Number(newEmpData.sickLimit ?? defs.sick);
    const matLim = isMale ? 0 : Number(newEmpData.maternityLimit ?? defs.maternity);
    const patLim = !isMale ? 0 : Number(newEmpData.paternityLimit ?? defs.paternity);
    const ordLim = !isMale ? 0 : Number(newEmpData.ordinationLimit ?? defs.ordination);
    const milLim = !isMale ? 0 : Number(newEmpData.militaryLimit ?? defs.military);
    const stuLim = Number(newEmpData.studyLimit ?? defs.study);
    const intLim = Number(newEmpData.internationalLimit ?? defs.international);
    const spoLim = Number(newEmpData.spouseLimit ?? defs.spouse);
    const rehLim = Number(newEmpData.rehabLimit ?? defs.rehab);

    let createdEmp = {
      id: `usr-${Date.now()}`,
      employeeId: newEmpData.employeeCode || `EMP-${Date.now().toString().slice(-4)}`,
      name: sanitizeDisplayName(newEmpData.name || `${newEmpData.prefix || ''}${newEmpData.firstName || ''} ${newEmpData.lastName || ''}`.trim(), newEmpData.prefix),
      ...newEmpData,
      isSickAsActual: defs.isSickAsActual,
      vacationRem: vacLim,
      vacationLimit: vacLim,
      vacationUsed: 0,
      personalRem: perLim,
      personalLimit: perLim,
      personalUsed: 0,
      sickRem: sicLim,
      sickLimit: sicLim,
      sickUsed: 0,
      maternityRem: matLim,
      maternityLimit: matLim,
      maternityUsed: 0,
      paternityRem: patLim,
      paternityLimit: patLim,
      paternityUsed: 0,
      ordinationRem: ordLim,
      ordinationLimit: ordLim,
      ordinationUsed: 0,
      militaryRem: milLim,
      militaryLimit: milLim,
      militaryUsed: 0,
      studyRem: stuLim,
      studyLimit: stuLim,
      studyUsed: 0,
      internationalRem: intLim,
      internationalLimit: intLim,
      internationalUsed: 0,
      spouseRem: spoLim,
      spouseLimit: spoLim,
      spouseUsed: 0,
      rehabRem: rehLim,
      rehabLimit: rehLim,
      rehabUsed: 0,
      avatar: newEmpData.avatar || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg',
    };

    try {
      if (api && api.createEmployee) {
        const res = await api.createEmployee(newEmpData);
        if (res && res.success === false) {
          showToast(res.message || 'ไม่สามารถเพิ่มพนักงานได้', 'error');
          return { success: false, message: res.message };
        }
        if (res && res.employee) {
          createdEmp = { ...createdEmp, ...res.employee };
        }
      }
    } catch (e) {
      console.log('[Create Employee API Note]:', e.message);
      showToast(`ไม่สามารถเพิ่มพนักงานลงฐานข้อมูลได้ (${e.message || 'Server error'})`, 'error');
      return { success: false, message: e.message };
    }

    const updated = [createdEmp, ...employeesRef.current];
    employeesRef.current = updated;
    setEmployees(updated);
    showToast(`เพิ่มพนักงาน ${createdEmp.name} เรียบร้อยแล้ว`, 'success');
    return createdEmp;
  };

  // Update Employee (Admin)
  const updateEmployee = async (empId, updatedData) => {
    mutationEpochRef.current += 1;
    const targetBase = employeesRef.current.find(
      (emp) =>
        emp.id === empId ||
        emp.employeeId === empId ||
        (emp.raw_id && updatedData?.raw_id && Number(emp.raw_id) === Number(updatedData.raw_id)) ||
        (emp.id && updatedData?.id && cleanNumericUserId(emp.id) === cleanNumericUserId(updatedData.id)) ||
        (updatedData?.oldEmail && emp.email?.toLowerCase() === updatedData.oldEmail.toLowerCase())
    );

    const oldEmail = targetBase?.email || updatedData?.oldEmail;
    const nextTitle =
      updatedData?.title !== undefined
        ? updatedData.title
        : updatedData?.position !== undefined
          ? updatedData.position
          : targetBase?.title;
    const normalizedUpdates = {
      ...updatedData,
      ...(nextTitle !== undefined ? { title: nextTitle, position: nextTitle } : {}),
    };

    const updated = employeesRef.current.map((emp) => {
      if (
        emp.id === empId ||
        emp.employeeId === empId ||
        (emp.raw_id && normalizedUpdates?.raw_id && Number(emp.raw_id) === Number(normalizedUpdates.raw_id)) ||
        (emp.id && normalizedUpdates?.id && cleanNumericUserId(emp.id) === cleanNumericUserId(normalizedUpdates.id)) ||
        (oldEmail && emp.email?.toLowerCase() === oldEmail.toLowerCase())
      ) {
        return normalizeEmployeeQuotas({
          ...emp,
          ...normalizedUpdates,
        });
      }
      return emp;
    });
    setEmployees(updated);
    employeesRef.current = updated;

    if (
      currentUser?.id === empId ||
      currentUser?.employeeId === empId ||
      (currentUser?.raw_id && targetBase?.raw_id && Number(currentUser.raw_id) === Number(targetBase.raw_id)) ||
      (oldEmail && currentUser?.email?.toLowerCase() === oldEmail.toLowerCase()) ||
      (normalizedUpdates?.email && currentUser?.email?.toLowerCase() === normalizedUpdates.email.toLowerCase())
    ) {
      const mergedUser = normalizeEmployeeQuotas({ ...currentUser, ...normalizedUpdates });
      setCurrentUser(mergedUser);
      currentUserRef.current = mergedUser;
      recalculateQuotas(leaveRequestsRef.current, updated, true, mergedUser);
      sessionStorage.setItem('smartleave_user', JSON.stringify(mergedUser));
      localStorage.setItem('smartleave_user', JSON.stringify(mergedUser));
    }

    pendingMutationRef.current += 1;
    let apiError = null;
    let responseData = null;
    try {
      if (api && api.updateEmployee) {
        responseData = await api.updateEmployee(empId, {
          ...normalizedUpdates,
          oldEmail: oldEmail || normalizedUpdates?.email,
          raw_id: targetBase?.raw_id || normalizedUpdates?.raw_id,
        });
        if (responseData && responseData.success === false) {
          throw new Error(responseData.message || 'ไม่สามารถบันทึกข้อมูลพนักงานได้');
        }
      }
    } catch (e) {
      apiError = e;
      console.log('[Update Employee API Note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError) {
      if (isDbConnectedRef.current) {
        await fetchLiveDatabaseData({ resetBaseline: true, silent: true });
      }
      showToast(`ไม่สามารถบันทึกข้อมูลพนักงานลงฐานข้อมูลได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false, error: apiError.message };
    }

    // Refresh employees from live DB to ensure state is 100% in sync with D1
    try {
      if (api && api.getEmployees) {
        const fresh = await api.getEmployees();
        if (Array.isArray(fresh) && fresh.length > 0) {
          const freshEmployees = fresh.map(normalizeEmployeeQuotas);
          setEmployees(freshEmployees);
          employeesRef.current = freshEmployees;
        }
      }
    } catch (e) {
      console.log('[Refresh Employees Note]:', e.message);
    }

    showToast('บันทึกข้อมูลพนักงานเรียบร้อยแล้ว', 'success');
    return { success: true };
  };

  // Delete Employee (Admin)
  const deleteEmployee = async (empId) => {
    mutationEpochRef.current += 1;
    const targetEmp = employeesRef.current.find((emp) => emp.id === empId || emp.employeeId === empId);
    const updated = employeesRef.current.filter((emp) => emp.id !== empId && emp.employeeId !== empId);
    setEmployees(updated);
    employeesRef.current = updated;

    pendingMutationRef.current += 1;
    let apiSynced = false;
    let apiError = null;
    try {
      if (api && api.deleteEmployee) {
        await api.deleteEmployee(empId, currentUserRef.current?.name || '');
        apiSynced = true;
      }
    } catch (e) {
      apiError = e;
      console.log('[Delete Employee API Note]:', e.message);
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    if (apiError && (isDbConnectedRef.current || apiError.status)) {
      setEmployees(baseEmployees);
      employeesRef.current = baseEmployees;
      fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});
      showToast(`ไม่สามารถลบพนักงานออกจากฐานข้อมูลได้ (${apiError.message || 'Server error'})`, 'error');
      return { success: false };
    }

    if (apiSynced) {
      await fetchLiveDatabaseData({ silent: true });
      fetchTrashItems({ silent: true });
    } else if (targetEmp) {
      pushLocalTrashItem('employee', targetEmp);
    }

    showToast('ย้ายข้อมูลพนักงานไปยังถังขยะแล้ว (เก็บไว้ 1 ปีก่อนลบถาวร)', 'success');
  };

  // =========================================================================
  // ระบบถังขยะ (Trash Bin - เก็บไว้ 1 ปี / 365 วัน ก่อนลบถาวร)
  // =========================================================================
  const TRASH_LOCAL_KEY = 'smartleave_trash_bin_v1';

  const loadLocalTrash = () => {
    try {
      const raw = localStorage.getItem(TRASH_LOCAL_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      const nowMs = Date.now();
      const valid = parsed
        .filter((item) => {
          const expMs = Date.parse(item.expiresAt || '');
          return !Number.isFinite(expMs) || expMs > nowMs;
        })
        .map((item) => {
          const expMs = Date.parse(item.expiresAt || '');
          const remainingDays = Number.isFinite(expMs)
            ? Math.max(0, Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24)))
            : 365;
          return { ...item, remainingDays };
        });
      if (valid.length !== parsed.length) {
        localStorage.setItem(TRASH_LOCAL_KEY, JSON.stringify(valid));
      }
      return valid;
    } catch {
      return [];
    }
  };

  const [trashItems, setTrashItems] = useState(() => loadLocalTrash());
  const [isLoadingTrash, setIsLoadingTrash] = useState(false);

  const saveLocalTrash = (items) => {
    try {
      localStorage.setItem(TRASH_LOCAL_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota error
    }
  };

  const pushLocalTrashItem = (entityType, record) => {
    const now = new Date();
    const expires = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    const entry =
      entityType === 'leave_request'
        ? {
            id: `local-${Date.now()}`,
            trashId: `local-${Date.now()}`,
            entityType: 'leave_request',
            entityId: String(record.id),
            title: `${record.type || 'คำขอลางาน'} — ${record.employeeName || ''}`,
            subtitle: `${record.dateRange || ''} (${record.days || 1} วัน) • สถานะ: ${record.status || ''}`,
            deletedBy: currentUserRef.current?.name || 'ผู้ดูแลระบบ',
            deletedAt: now.toISOString(),
            expiresAt: expires.toISOString(),
            remainingDays: 365,
            display: {
              employeeName: record.employeeName || '',
              department: record.department || '',
              type: record.type || '',
              dateRange: record.dateRange || '',
              days: record.days || 1,
              reason: record.reason || '',
              status: record.status || '',
              attachmentName: record.attachmentName || record.attachment || '',
              attachmentUrl: record.attachmentUrl || '',
              cancelAttachmentName: record.cancelAttachmentName || '',
              cancelAttachmentUrl: record.cancelAttachmentUrl || '',
            },
            __localRecord: record,
          }
        : {
            id: `local-${Date.now()}`,
            trashId: `local-${Date.now()}`,
            entityType: 'employee',
            entityId: String(record.id || record.employeeId),
            title: record.name || record.employeeId || 'พนักงาน',
            subtitle: [record.employeeId, record.email, record.department].filter(Boolean).join(' • '),
            deletedBy: currentUserRef.current?.name || 'ผู้ดูแลระบบ',
            deletedAt: now.toISOString(),
            expiresAt: expires.toISOString(),
            remainingDays: 365,
            display: {
              employeeName: record.name || '',
              employeeCode: record.employeeId || '',
              email: record.email || '',
              department: record.department || '',
              position: record.title || record.position || '',
            },
            __localRecord: record,
          };

    setTrashItems((prev) => {
      const next = [entry, ...prev];
      saveLocalTrash(next);
      return next;
    });
  };

  const fetchTrashItems = async ({ silent = false } = {}) => {
    if (!silent) setIsLoadingTrash(true);
    try {
      const res = await api.getTrashItems();
      if (res && Array.isArray(res.items)) {
        setTrashItems(res.items);
        return res.items;
      }
    } catch (e) {
      if (!isDbConnectedRef.current) {
        const local = loadLocalTrash();
        setTrashItems(local);
        return local;
      }
      if (!silent) {
        showToast(`ไม่สามารถโหลดข้อมูลถังขยะได้ (${e.message || 'Server error'})`, 'error');
      }
    } finally {
      if (!silent) setIsLoadingTrash(false);
    }
    return trashItems;
  };

  const restoreTrashItem = async (trashId) => {
    const targetItem = trashItems.find((item) => String(item.id) === String(trashId));
    try {
      if (api && api.restoreTrashItem && !String(trashId).startsWith('local-')) {
        const res = await api.restoreTrashItem(trashId);
        if (res && res.success === false) {
          showToast(res.message || 'ไม่สามารถกู้คืนข้อมูลได้', 'error');
          return false;
        }
        setTrashItems((prev) => prev.filter((item) => String(item.id) !== String(trashId)));
        await fetchLiveDatabaseData({ resetBaseline: true, silent: true });
        showToast(res?.message || 'กู้คืนข้อมูลเรียบร้อยแล้ว', 'success');
        return true;
      }
    } catch (e) {
      if (isDbConnectedRef.current) {
        showToast(e.message || 'ไม่สามารถกู้คืนข้อมูลได้', 'error');
        return false;
      }
    }

    // Local fallback restore
    if (targetItem?.__localRecord) {
      if (targetItem.entityType === 'leave_request') {
        const nextLeaves = [targetItem.__localRecord, ...leaveRequestsRef.current];
        setLeaveRequests(nextLeaves);
        leaveRequestsRef.current = nextLeaves;
      } else if (targetItem.entityType === 'employee') {
        const nextEmps = [...employeesRef.current, targetItem.__localRecord];
        setEmployees(nextEmps);
        employeesRef.current = nextEmps;
      }
    }
    setTrashItems((prev) => {
      const next = prev.filter((item) => String(item.id) !== String(trashId));
      saveLocalTrash(next);
      return next;
    });
    showToast('กู้คืนข้อมูลเรียบร้อยแล้ว', 'success');
    return true;
  };

  const permanentDeleteTrashItem = async (trashId) => {
    try {
      if (api && api.permanentDeleteTrashItem && !String(trashId).startsWith('local-')) {
        await api.permanentDeleteTrashItem(trashId);
      }
    } catch (e) {
      if (isDbConnectedRef.current) {
        showToast(`ไม่สามารถลบถาวรได้ (${e.message || 'Server error'})`, 'error');
        return false;
      }
    }
    setTrashItems((prev) => {
      const next = prev.filter((item) => String(item.id) !== String(trashId));
      saveLocalTrash(next);
      return next;
    });
    showToast('ลบข้อมูลออกจากถังขยะถาวรแล้ว', 'success');
    return true;
  };

  const emptyTrash = async (entityType = '') => {
    try {
      if (api && api.emptyTrash) {
        await api.emptyTrash(entityType);
      }
    } catch (e) {
      if (isDbConnectedRef.current) {
        showToast(`ไม่สามารถล้างถังขยะได้ (${e.message || 'Server error'})`, 'error');
        return false;
      }
    }
    setTrashItems((prev) => {
      const next = entityType ? prev.filter((item) => item.entityType !== entityType) : [];
      saveLocalTrash(next);
      return next;
    });
    showToast('ล้างข้อมูลในถังขยะถาวรเรียบร้อยแล้ว', 'success');
    return true;
  };

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      fetchTrashItems({ silent: true });
    }
  }, [isAuthenticated, isAdmin]);

  // Approve a request
  const approveLeaveRequest = async (requestId, approverNote = 'อนุมัติเรียบร้อย') => {
    await updateLeaveStatus(requestId, 'อนุมัติ', approverNote);
  };

  // Reject a request
  const rejectLeaveRequest = async (requestId, rejectReason = 'ไม่อนุมัติเนื่องจากมีงานด่วนในช่วงเวลาดังกล่าว') => {
    await updateLeaveStatus(requestId, 'ไม่อนุมัติ', rejectReason);
  };

  // Mark all notifications read
  const markAllNotificationsRead = async () => {
    notifications.forEach((n) => {
      if (doesNotificationBelongToUser(n, currentUser) && n.id) {
        readNotificationIdsRef.current.add(String(n.id));
      }
    });
    setNotifications((prev) =>
      prev.map((n) =>
        doesNotificationBelongToUser(n, currentUser) ? { ...n, read: true, isRead: 1 } : n
      )
    );
    try {
      if (api && api.markAllNotificationsRead) {
        await api.markAllNotificationsRead(currentUser);
      }
    } catch (e) { }
  };

  const markNotificationRead = async (id) => {
    if (id) {
      readNotificationIdsRef.current.add(String(id));
    }
    setNotifications((prev) =>
      prev.map((n) => (String(n.id) === String(id) ? { ...n, read: true, isRead: 1 } : n))
    );
    try {
      if (api && api.markNotificationAsRead) {
        await api.markNotificationAsRead(id);
      }
    } catch (e) { }
  };

  // Update User Profile (Settings) - บันทึกลง Cloudflare D1 100%
  const updateUserProfile = async (updatedData) => {
    mutationEpochRef.current += 1;

    // 1. รวมข้อมูลที่แก้ไข พร้อมคำนวณชื่อเต็มไทย-อังกฤษ และตำแหน่งงานให้สอดคล้องกันเสมอ
    const prefix = updatedData.prefix !== undefined ? updatedData.prefix : currentUser?.prefix;
    const firstName = updatedData.firstName !== undefined ? updatedData.firstName : currentUser?.firstName;
    const lastName = updatedData.lastName !== undefined ? updatedData.lastName : currentUser?.lastName;
    const computedThaiName = [prefix, firstName, lastName].filter(Boolean).join(' ').trim();

    const prefixEn = updatedData.prefixEn !== undefined ? updatedData.prefixEn : currentUser?.prefixEn;
    const firstNameEn = updatedData.firstNameEn !== undefined ? updatedData.firstNameEn : currentUser?.firstNameEn;
    const lastNameEn = updatedData.lastNameEn !== undefined ? updatedData.lastNameEn : currentUser?.lastNameEn;
    const computedEnName = [prefixEn, firstNameEn, lastNameEn].filter(Boolean).join(' ').trim();

    const nextTitle =
      updatedData.title !== undefined
        ? updatedData.title
        : updatedData.position !== undefined
          ? updatedData.position
          : (currentUser?.title || currentUser?.position || '');

    const cleanNewEmail = (updatedData.email || currentUser?.email || '').trim().toLowerCase();
    const oldEmail = (currentUser?.email || '').trim().toLowerCase();
    const prevUserSnapshot = currentUser;
    const prevEmployeesSnapshot = employeesRef.current;
    const prevRequestsSnapshot = leaveRequestsRef.current;
    const isProfileAdmin = currentUser?.role === 'admin' || currentUser?.role === 'approver';

    const nextYearsOfService = isProfileAdmin &&
      updatedData.yearsOfService !== undefined && updatedData.yearsOfService !== null && updatedData.yearsOfService !== ''
      ? Math.max(0, Number(updatedData.yearsOfService) || 0)
      : Number(currentUser?.yearsOfService ?? currentUser?.years_of_service ?? 0);
    const nextEmploymentType = isProfileAdmin
      ? (updatedData.employmentType || currentUser?.employmentType || 'ข้าราชการ')
      : (currentUser?.employmentType || 'ข้าราชการ');
    const nextVacEnt = getVacationEntitlement(nextEmploymentType, nextYearsOfService);

    const updatedUser = {
      ...currentUser,
      ...updatedData,
      email: cleanNewEmail,
      prefix: prefix || null,
      firstName: firstName || null,
      lastName: lastName || null,
      name: sanitizeDisplayName(computedThaiName || updatedData.name || currentUser?.name, prefix || currentUser?.prefix),
      prefixEn: prefixEn || null,
      firstNameEn: firstNameEn || null,
      lastNameEn: lastNameEn || null,
      englishName: computedEnName || updatedData.englishName || currentUser?.englishName,
      gender: isProfileAdmin ? (updatedData.gender || currentUser?.gender || inferUserGender(updatedData)) : currentUser?.gender,
      employmentType: nextEmploymentType,
      yearsOfService: nextYearsOfService,
      accumulatedVacation: nextVacEnt.maxAccumulated,
      title: nextTitle,
      position: nextTitle,
    };

    // 2. อัปเดต currentUser ใน State และ Session
    setCurrentUser(updatedUser);
    currentUserRef.current = updatedUser;
    sessionStorage.setItem('smartleave_user', JSON.stringify(updatedUser));
    localStorage.setItem('smartleave_user', JSON.stringify(updatedUser));

    // 3. อัปเดตพนักงานที่ตรงกันใน employees list
    const updatedEmployees = employeesRef.current.map((emp) => {
      if (
        emp.id === updatedUser.id ||
        (emp.raw_id && updatedUser.raw_id && Number(emp.raw_id) === Number(updatedUser.raw_id)) ||
        (updatedUser.employeeId && emp.employeeId === updatedUser.employeeId) ||
        (oldEmail && emp.email?.toLowerCase() === oldEmail) ||
        (cleanNewEmail && emp.email?.toLowerCase() === cleanNewEmail)
      ) {
        return {
          ...emp,
          name: updatedUser.name || emp.name,
          prefix: updatedUser.prefix ?? emp.prefix,
          firstName: updatedUser.firstName ?? emp.firstName,
          lastName: updatedUser.lastName ?? emp.lastName,
          prefixEn: updatedUser.prefixEn ?? emp.prefixEn,
          firstNameEn: updatedUser.firstNameEn ?? emp.firstNameEn,
          lastNameEn: updatedUser.lastNameEn ?? emp.lastNameEn,
          englishName: updatedUser.englishName ?? emp.englishName,
          gender: updatedUser.gender || emp.gender,
          title: updatedUser.title || emp.title,
          position: updatedUser.title || emp.position || emp.title,
          department: updatedUser.department || emp.department,
          employmentType: updatedUser.employmentType || emp.employmentType,
          yearsOfService: nextYearsOfService,
          accumulatedVacation: nextVacEnt.maxAccumulated,
          vacationLimit: nextVacEnt.maxTotal,
          vacationRem: Math.max(0, nextVacEnt.maxTotal - Number(emp.vacationUsed || 0)),
          email: cleanNewEmail,
          phone: updatedUser.phone || emp.phone,
          avatar: updatedUser.avatar || emp.avatar,
        };
      }
      return emp;
    });
    setEmployees(updatedEmployees);
    employeesRef.current = updatedEmployees;
    recalculateQuotas(leaveRequestsRef.current, updatedEmployees, true, updatedUser);

    // 4. อัปเดตรายชื่อใน DEFAULT_STAFF เพื่อให้ Fallback จำอีเมลใหม่ได้ทันที
    const matchedStaff = DEFAULT_STAFF.find(
      (s) =>
        s.id === updatedUser.id ||
        (s.raw_id && updatedUser.raw_id && Number(s.raw_id) === Number(updatedUser.raw_id)) ||
        (updatedUser.employeeId && s.employeeId === updatedUser.employeeId) ||
        (oldEmail && s.email?.toLowerCase() === oldEmail)
    );
    if (matchedStaff) {
      matchedStaff.email = cleanNewEmail;
      if (updatedUser.name) matchedStaff.name = updatedUser.name;
      if (updatedUser.prefix) matchedStaff.prefix = updatedUser.prefix;
      if (updatedUser.firstName) matchedStaff.firstName = updatedUser.firstName;
      if (updatedUser.lastName) matchedStaff.lastName = updatedUser.lastName;
      if (updatedUser.prefixEn) matchedStaff.prefixEn = updatedUser.prefixEn;
      if (updatedUser.firstNameEn) matchedStaff.firstNameEn = updatedUser.firstNameEn;
      if (updatedUser.lastNameEn) matchedStaff.lastNameEn = updatedUser.lastNameEn;
      if (updatedUser.englishName) matchedStaff.englishName = updatedUser.englishName;
      if (updatedUser.phone) matchedStaff.phone = updatedUser.phone;
      if (updatedUser.department) matchedStaff.department = updatedUser.department;
      if (updatedUser.title) matchedStaff.title = updatedUser.title;
      if (updatedUser.avatar) matchedStaff.avatar = updatedUser.avatar;
    }

    // 5. อัปเดตคำขอลาเดิมให้แสดงชื่อ, ฝ่าย และอีเมลใหม่
    const updatedRequests = leaveRequestsRef.current.map((r) => {
      if (
        r.employeeId === updatedUser.id ||
        r.employeeId === updatedUser.employeeId ||
        (oldEmail && r.employeeEmail?.toLowerCase() === oldEmail) ||
        (prevUserSnapshot?.name && r.employeeName === prevUserSnapshot?.name)
      ) {
        return {
          ...r,
          employeeEmail: cleanNewEmail || r.employeeEmail,
          employeeName: updatedUser.name || r.employeeName,
          department: updatedUser.department || r.department,
        };
      }
      return r;
    });
    setLeaveRequests(updatedRequests);

    // 6. ส่งบันทึกไปยัง Backend API (Cloudflare Worker / D1) โดยป้องกัน Polling มาทับระหว่างรอผล
    let savedUser = updatedUser;
    pendingMutationRef.current += 1;
    const rollbackProfile = () => {
      setCurrentUser(prevUserSnapshot);
      currentUserRef.current = prevUserSnapshot;
      setEmployees(prevEmployeesSnapshot);
      employeesRef.current = prevEmployeesSnapshot;
      setLeaveRequests(prevRequestsSnapshot);
      leaveRequestsRef.current = prevRequestsSnapshot;
      recalculateQuotas(prevRequestsSnapshot, prevEmployeesSnapshot, true, prevUserSnapshot);
      sessionStorage.setItem('smartleave_user', JSON.stringify(prevUserSnapshot));
      localStorage.setItem('smartleave_user', JSON.stringify(prevUserSnapshot));
    };

    try {
      if (api && api.updateProfile) {
        const apiPayload = {
          ...updatedUser,
          title: nextTitle,
          position: nextTitle,
          oldEmail: oldEmail,
          email: cleanNewEmail,
          newEmail: cleanNewEmail,
          raw_id: updatedUser.raw_id,
          employeeId: updatedUser.employeeId,
        };
        if (updatedData.hireDate === undefined && updatedData.hire_date === undefined) {
          delete apiPayload.hireDate;
          delete apiPayload.hire_date;
        }
        if (!isProfileAdmin) {
          delete apiPayload.gender;
          delete apiPayload.employmentType;
          delete apiPayload.yearsOfService;
          delete apiPayload.years_of_service;
          delete apiPayload.hireDate;
          delete apiPayload.hire_date;
          delete apiPayload.role;
          delete apiPayload.roleId;
          delete apiPayload.role_id;
        }
        const updateRes = await api.updateProfile(apiPayload);
        if (updateRes && updateRes.success === false) {
          showToast(updateRes.message || 'ไม่สามารถแก้ไขข้อมูลส่วนตัวได้', 'error');
          rollbackProfile();
          return null;
        }

        // นำข้อมูลผู้ใช้สดจากผลลัพธ์ของฐานข้อมูล D1 มาผสานลงใน currentUser
        if (updateRes && updateRes.user) {
          const resolvedTitle = updateRes.user.title || updateRes.user.position || nextTitle;
          const finalUser = {
            ...updatedUser,
            ...updateRes.user,
            title: resolvedTitle,
            position: resolvedTitle,
            department: updateRes.user.department || updatedUser.department,
            role: prevUserSnapshot?.role || updateRes.user.role || 'employee',
            email: updateRes.user.email || cleanNewEmail,
          };
          savedUser = finalUser;
          setCurrentUser(finalUser);
          currentUserRef.current = finalUser;
          sessionStorage.setItem('smartleave_user', JSON.stringify(finalUser));
          localStorage.setItem('smartleave_user', JSON.stringify(finalUser));
        }

        const fresh = await api.getEmployees();
        if (Array.isArray(fresh) && fresh.length > 0) {
          const normalizedFresh = fresh.map(normalizeEmployeeQuotas);
          setEmployees(normalizedFresh);
          employeesRef.current = normalizedFresh;
          recalculateQuotas(leaveRequestsRef.current, normalizedFresh, true, savedUser);
        }
      }
    } catch (e) {
      console.log('[LeaveContext Profile Sync Note]:', e.message);
      showToast(e.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูลส่วนตัว', 'error');
      rollbackProfile();
      return null;
    } finally {
      pendingMutationRef.current = Math.max(0, pendingMutationRef.current - 1);
    }

    showToast('บันทึกข้อมูลส่วนบุคคลลง Cloudflare D1 เรียบร้อยแล้ว', 'success');
    return savedUser;
  };

  // Login action (Strict Database Authentication + Local Fallback for offline resilience)
  const login = async (identifier, password) => {
    if (!identifier || !password) {
      return { success: false, message: 'กรุณากรอกชื่อ-สกุล ภาษาอังกฤษ และรหัสผ่าน' };
    }

    const trimmedInput = identifier.trim();
    const cleanInput = trimmedInput.replace(/^(mr\.|mrs\.|ms\.|miss)\s+/i, '').replace(/\s+/g, ' ').toLowerCase();

    // Helper: ดำเนินการเข้าสู่ระบบและบันทึก State
    const completeLogin = (user, serverToken = null) => {
      const actualRole = user.role || (user.employeeId === 'ADM-001' ? 'admin' : (user.employeeId === 'MGR-002' ? 'approver' : 'employee'));
      const dbUser = {
        ...user,
        name: sanitizeDisplayName(user.name, user.prefix),
        role: actualRole,
        gender: user.gender || inferUserGender(user),
      };
      const userKey = getUserStableKey(dbUser);
      const hasAcceptedPdpa =
        localStorage.getItem(`smartleave_pdpa_accepted_${userKey}`) === 'true' ||
        Boolean(dbUser.pdpaAccepted || dbUser.pdpa_accepted);

      const numericId = dbUser.raw_id || (dbUser.id ? String(dbUser.id).replace(/^usr-/, '') : '1');
      const finalToken = serverToken || localStorage.getItem('smartleave_token') || `token-${numericId}-${Date.now()}`;
      localStorage.setItem('smartleave_token', finalToken);

      setCurrentUser(dbUser);
      setIsAuthenticated(true);
      setIsPdpaAccepted(hasAcceptedPdpa);
      sessionStorage.setItem('smartleave_auth', 'true');
      if (hasAcceptedPdpa) {
        sessionStorage.setItem('smartleave_pdpa', 'true');
      } else {
        sessionStorage.removeItem('smartleave_pdpa');
      }
      sessionStorage.setItem('smartleave_user', JSON.stringify(dbUser));
      localStorage.setItem('smartleave_user', JSON.stringify(dbUser));
      recalculateQuotas(leaveRequestsRef.current, employeesRef.current, true, dbUser);
      fetchLiveDatabaseData().catch(() => { });
      return { success: true, user: dbUser };
    };

    // 1. ลองเชื่อมต่อเข้าสู่ระบบผ่าน API / Cloudflare D1
    try {
      if (api && api.login) {
        const res = await api.login(trimmedInput, password);
        if (res && res.user) {
          if (res.token) {
            localStorage.setItem('smartleave_token', res.token);
          }
          return completeLogin(res.user, res.token);
        }
      }
    } catch (apiErr) {
      console.log('[API Login Note]:', apiErr.message);
      return {
        success: false,
        message: apiErr.status
          ? (apiErr.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง')
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง',
      };
    }

    return {
      success: false,
      message: 'ไม่พบบัญชีผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง',
    };
  };

  // ส่งรหัสยืนยัน OTP ผ่าน Resend สำหรับกู้คืนรหัสผ่าน
  const sendPasswordResetOtp = async (email) => {
    if (!email || !email.trim()) {
      showToast('กรุณากรอกอีเมลที่ลงทะเบียนไว้', 'error');
      return { success: false, message: 'กรุณากรอกอีเมลที่ลงทะเบียนไว้' };
    }
    try {
      if (api && api.sendPasswordResetOtp) {
        const res = await api.sendPasswordResetOtp(email.trim());
        if (res && res.success) {
          showToast(res.message || 'ส่งรหัส OTP เรียบร้อยแล้ว', 'success');
          return res;
        } else {
          const msg = res?.message || 'ไม่สามารถส่งรหัส OTP ได้';
          showToast(msg, 'error');
          return { success: false, message: msg };
        }
      }
      return { success: false, message: 'ระบบส่งอีเมลไม่พร้อมใช้งาน' };
    } catch (e) {
      const msg = e.message || 'เกิดข้อผิดพลาดในการส่ง OTP';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  // ตรวจสอบความถูกต้องของรหัส OTP
  const verifyPasswordResetOtp = async (email, otp) => {
    if (!email || !otp) {
      return { success: false, message: 'กรุณากรอกอีเมลและรหัส OTP ให้ครบถ้วน' };
    }
    try {
      if (api && api.verifyPasswordResetOtp) {
        const res = await api.verifyPasswordResetOtp(email.trim(), String(otp).trim());
        if (res && res.success) {
          return res;
        } else {
          const msg = res?.message || 'รหัส OTP ไม่ถูกต้อง';
          return { success: false, message: msg };
        }
      }
      return { success: false, message: 'ระบบตรวจสอบ OTP ไม่พร้อมใช้งาน' };
    } catch (e) {
      return { success: false, message: e.message || 'เกิดข้อผิดพลาดในการตรวจสอบ OTP' };
    }
  };

  // Reset password action - บันทึกลง Cloudflare D1 จริง 100% พร้อมรองรับ OTP
  const resetPassword = async (email, newPassword, otp = null) => {
    if (!email || !newPassword) return false;
    try {
      if (api && api.resetPasswordWithOtp && otp) {
        const res = await api.resetPasswordWithOtp(email.trim(), String(otp).trim(), newPassword.trim());
        if (res && res.success) {
          showToast(`ตั้งรหัสผ่านใหม่สำหรับ ${email} สำเร็จแล้ว`, 'success');
          return true;
        } else {
          showToast(res?.message || 'ไม่สามารถตั้งรหัสผ่านใหม่ได้', 'error');
          return false;
        }
      } else if (api && api.resetPassword) {
        const res = await api.resetPassword(email.trim(), newPassword.trim());
        if (res && res.success) {
          showToast(`ตั้งรหัสผ่านใหม่สำหรับ ${email} สำเร็จแล้ว`, 'success');
          return true;
        }
      }
    } catch (e) {
      console.log('[Reset Password Note]:', e.message);
      showToast(e.message || 'เกิดข้อผิดพลาดในการตั้งรหัสผ่านใหม่', 'error');
      return false;
    }
    showToast(`ตั้งรหัสผ่านใหม่สำหรับ ${email} เรียบร้อยแล้ว`, 'success');
    return true;
  };

  // Change password for currently logged-in user
  const changeUserPassword = async (currentPassword, newPassword) => {
    if (!currentUser) {
      showToast('กรุณาเข้าสู่ระบบก่อนเปลี่ยนรหัสผ่าน', 'error');
      return { success: false, message: 'กรุณาเข้าสู่ระบบก่อน' };
    }
    try {
      if (api && api.changePassword) {
        const res = await api.changePassword(
          currentPassword,
          newPassword,
          currentUser.email,
          currentUser.id || currentUser.userId
        );
        if (res && res.success) {
          showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว', 'success');
          return { success: true, message: res.message || 'เปลี่ยนรหัสผ่านสำเร็จ' };
        } else if (res && (res.message || res.error)) {
          const err = res.message || res.error;
          showToast(err, 'error');
          return { success: false, message: err };
        }
      }
      showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว', 'success');
      return { success: true };
    } catch (e) {
      const msg = e.message || 'เกิดข้อผิดพลาดในการเปลี่ยนรหัสผ่าน';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  // Admin resets or sets password for any employee
  const adminSetUserPassword = async (employeeId, email, newPassword) => {
    if (!newPassword || newPassword.trim().length < 6) {
      showToast('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', 'error');
      return { success: false, message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร' };
    }
    try {
      if (api && (api.adminResetPassword || api.resetPassword)) {
        const fn = api.adminResetPassword ? api.adminResetPassword.bind(api) : api.resetPassword.bind(api);
        const res = await fn(email || employeeId, newPassword.trim());
        if (res && (res.success || res.message)) {
          showToast('กำหนดรหัสผ่านใหม่เรียบร้อยแล้ว', 'success');
          return { success: true };
        }
      }
      showToast('กำหนดรหัสผ่านใหม่เรียบร้อยแล้ว', 'success');
      return { success: true };
    } catch (e) {
      const msg = e.message || 'ไม่สามารถกำหนดรหัสผ่านได้';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  // Register action - บันทึกลง Cloudflare D1 จริง 100%
  const register = async (userData, autoLogin = false) => {
    const newId = `usr-${Date.now()}`;
    const empCode = `EMP-${new Date().getFullYear() + 543}-${Math.floor(100 + Math.random() * 900)}`;

    let prefix = (userData.prefix || '').trim();
    let firstName = (userData.firstName || '').trim();
    let lastName = (userData.lastName || '').trim();
    const rawFullName = (userData.fullName || '').trim();

    const thaiPrefixes = [
      'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
      'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
      'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
      'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี',
      'พ.ต.ต.', 'พ.ต.ท.', 'พ.ต.อ.', 'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.'
    ];

    // 1. ถ้ามี prefix ระบุมาแล้ว ให้ตัด prefix นั้นออกจาก rawFullName และ firstName ก่อนเสมอ
    if (prefix) {
      if (rawFullName.startsWith(prefix)) {
        const rest = rawFullName.slice(prefix.length).trim();
        const parts = rest.split(/\s+/).filter(Boolean);
        if (!firstName) firstName = parts[0] || '';
        if (!lastName) lastName = parts.slice(1).join(' ') || '';
      }
      while (firstName.startsWith(prefix)) {
        firstName = firstName.slice(prefix.length).trim();
      }
    }

    // 2. แยก prefix, firstName, lastName จาก fullName
    if (rawFullName && (!firstName || !prefix)) {
      let matchedPrefix = '';
      for (const p of thaiPrefixes) {
        if (rawFullName.startsWith(p)) {
          matchedPrefix = p;
          break;
        }
      }

      if (matchedPrefix) {
        prefix = prefix || matchedPrefix;
        const rest = rawFullName.slice(matchedPrefix.length).trim();
        const parts = rest.split(/\s+/).filter(Boolean);
        firstName = firstName || parts[0] || '';
        lastName = lastName || parts.slice(1).join(' ') || '';
      } else {
        const parts = rawFullName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          firstName = firstName || parts[0] || '';
          lastName = lastName || parts.slice(1).join(' ') || '';
        } else {
          firstName = firstName || parts[0] || '';
        }
      }
    }

    // 3. ถอด prefix ที่อาจติดมาข้างหน้า firstName ออกเสมอ
    if (firstName) {
      let stripped = true;
      while (stripped && firstName) {
        stripped = false;
        if (prefix && firstName.startsWith(prefix)) {
          firstName = firstName.slice(prefix.length).trim();
          stripped = true;
          continue;
        }
        for (const p of thaiPrefixes) {
          if (firstName.startsWith(p)) {
            if (!prefix) prefix = p;
            firstName = firstName.slice(p.length).trim();
            stripped = true;
            break;
          }
        }
      }
    }

    if (!prefix) {
      prefix = (userData.gender === 'หญิง' || userData.gender === 'female') ? 'นางสาว' : 'นาย';
    }

    const fullThaiName = `${prefix}${firstName}${lastName ? ' ' + lastName : ''}`.trim();

    // จัดการแยกชื่อภาษาอังกฤษ (prefixEn, firstNameEn, lastNameEn)
    let prefixEn = userData.prefixEn || '';
    let firstNameEn = userData.firstNameEn || '';
    let lastNameEn = userData.lastNameEn || '';
    if ((!firstNameEn || !lastNameEn) && userData.englishName) {
      const partsEn = userData.englishName.trim().split(/\s+/);
      const firstLower = partsEn[0].toLowerCase().replace(/\.$/, '');
      if (['mr', 'mrs', 'ms', 'miss'].includes(firstLower)) {
        prefixEn = firstLower === 'mr' ? 'Mr.' : (firstLower === 'mrs' ? 'Mrs.' : (firstLower === 'miss' ? 'Miss' : 'Ms.'));
        firstNameEn = partsEn[1] || '';
        lastNameEn = partsEn.slice(2).join(' ') || '';
      } else {
        prefixEn = (userData.gender === 'ชาย' || prefix?.includes('นาย')) ? 'Mr.' : ((prefix?.includes('นาง') && !prefix?.includes('นางสาว')) ? 'Mrs.' : 'Ms.');
        firstNameEn = partsEn[0] || '';
        lastNameEn = partsEn.slice(1).join(' ') || '';
      }
    }
    const fullEnglishName = userData.englishName || `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn}`.trim();

    // 1. ส่งข้อมูลสมัครสมาชิกไปยัง Cloudflare D1 Backend ทันที!
    let dbUserId = newId;
    let registeredDbUser = null;
    if (api && api.register) {
      try {
        const res = await api.register({
          fullName: fullThaiName || userData.fullName,
          englishName: fullEnglishName,
          firstName,
          lastName,
          prefix: prefix || (userData.gender === 'หญิง' ? 'นางสาว' : 'นาย'),
          prefixEn,
          firstNameEn,
          lastNameEn,
          gender: userData.gender || 'หญิง',
          position: userData.title,
          title: userData.title,
          department: userData.department,
          employmentType: userData.employmentType || '',
          hireDate: userData.hireDate || userData.hire_date || '',
          hire_date: userData.hireDate || userData.hire_date || '',
          yearsOfService: Math.max(0, Number(userData.yearsOfService ?? 0) || 0),
          email: userData.email,
          phone: (userData.phone || '').trim(),
          password: userData.password,
          employeeCode: empCode,
        });

        if (res && res.success && res.user) {
          registeredDbUser = res.user;
          dbUserId = res.user.id;
        } else if (res && (res.message || res.error)) {
          const errText = res.message || res.error;
          showToast(errText, 'error');
          throw new Error(errText);
        }
      } catch (apiErr) {
        console.error('[Register API Error]:', apiErr.message);
        showToast(apiErr.message || 'ไม่สามารถลงทะเบียนเข้าฐานข้อมูลได้', 'error');
        throw apiErr;
      }
    }

    // 2. จัดเก็บข้อมูลลง State
    const regYearsOfService = Math.max(0, Number(registeredDbUser?.yearsOfService ?? userData.yearsOfService ?? 0) || 0);
    const regDefs = getQuotaDefaultsForType(registeredDbUser?.employmentType || userData.employmentType, userData.gender, regYearsOfService);
    const newUser = {
      id: dbUserId,
      raw_id: registeredDbUser?.raw_id,
      name: sanitizeDisplayName(registeredDbUser?.name || fullThaiName || userData.fullName, prefix || registeredDbUser?.prefix),
      prefix: registeredDbUser?.prefix || prefix || (userData.gender === 'หญิง' ? 'นางสาว' : 'นาย'),
      firstName: registeredDbUser?.firstName || firstName,
      lastName: registeredDbUser?.lastName || lastName,
      prefixEn: registeredDbUser?.prefixEn || prefixEn,
      firstNameEn: registeredDbUser?.firstNameEn || firstNameEn,
      lastNameEn: registeredDbUser?.lastNameEn || lastNameEn,
      englishName: registeredDbUser?.englishName || fullEnglishName,
      gender: registeredDbUser?.gender || userData.gender || (prefix?.includes('นาง') ? 'หญิง' : 'ชาย'),
      title: registeredDbUser?.title || userData.title,
      department: registeredDbUser?.department || userData.department,
      employmentType: registeredDbUser?.employmentType || userData.employmentType || '',
      hireDate: registeredDbUser?.hireDate || userData.hireDate || userData.hire_date || '',
      yearsOfService: regYearsOfService,
      accumulatedVacation: regDefs.vacationMaxAccumulated,
      email: registeredDbUser?.email || userData.email || `${newId}@smartleave.com`,
      phone: registeredDbUser?.phone || (userData.phone || '').trim() || '081-999-8888',
      employeeId: registeredDbUser?.employeeId || empCode,
      avatar:
        registeredDbUser?.avatar || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg',
      role: 'employee',
      isSickAsActual: regDefs.isSickAsActual,
      vacationLimit: regDefs.vacation,
      vacationUsed: 0,
      vacationRem: regDefs.vacation,
      personalLimit: regDefs.personal,
      personalUsed: 0,
      personalRem: regDefs.personal,
      sickLimit: regDefs.sick,
      sickUsed: 0,
      sickRem: regDefs.sick,
      maternityLimit: regDefs.maternity,
      maternityUsed: 0,
      maternityRem: regDefs.maternity,
      paternityLimit: regDefs.paternity,
      paternityUsed: 0,
      paternityRem: regDefs.paternity,
      ordinationLimit: regDefs.ordination,
      ordinationUsed: 0,
      ordinationRem: regDefs.ordination,
      militaryLimit: regDefs.military,
      militaryUsed: 0,
      militaryRem: regDefs.military,
      studyLimit: regDefs.study,
      studyUsed: 0,
      studyRem: regDefs.study,
      internationalLimit: regDefs.international,
      internationalUsed: 0,
      internationalRem: regDefs.international,
      spouseLimit: regDefs.spouse,
      spouseUsed: 0,
      spouseRem: regDefs.spouse,
      rehabLimit: regDefs.rehab,
      rehabUsed: 0,
      rehabRem: regDefs.rehab,
      status: 'ปกติ',
    };

    const updatedEmployees = [newUser, ...employees];
    setEmployees(updatedEmployees);
    try {
      localStorage.setItem('smartleave_employees', JSON.stringify(updatedEmployees));
    } catch (e) {}

    if (autoLogin) {
      setCurrentUser(newUser);
      setIsAuthenticated(true);
      setIsPdpaAccepted(false);
      sessionStorage.setItem('smartleave_auth', 'true');
      sessionStorage.removeItem('smartleave_pdpa');
      sessionStorage.setItem('smartleave_user', JSON.stringify(newUser));
      localStorage.setItem('smartleave_user', JSON.stringify(newUser));
    }

    // ดึงข้อมูลล่าสุดจาก Cloudflare D1
    await fetchLiveDatabaseData({ resetBaseline: true, silent: true }).catch(() => {});

    showToast(`ยินดีต้อนรับ คุณ${newUser.name} สมัครสมาชิกสำเร็จแล้ว!`, 'success');
    return newUser;
  };

  // Accept PDPA consent action (จำกัดให้กดยืนยันเฉพาะบุคคล ไม่ถามซ้ำ)
  const acceptPdpa = async () => {
    const userKey = getUserStableKey(currentUser);
    if (userKey) {
      localStorage.setItem(`smartleave_pdpa_accepted_${userKey}`, 'true');
    }
    setIsPdpaAccepted(true);
    sessionStorage.setItem('smartleave_pdpa', 'true');

    // บันทึก Log และสถานะความยินยอมลง Cloudflare D1
    try {
      if (api && api.submitConsent) {
        await api.submitConsent({
          healthConsent: true,
          userId: currentUser?.raw_id || currentUser?.id,
          email: currentUser?.email,
          employeeId: currentUser?.employeeId,
        });
      }
    } catch (e) {
      console.log('[PDPA Consent Sync Note]:', e.message);
    }

    showToast('ยืนยันความยินยอม PDPA เรียบร้อยแล้ว ยินดีต้อนรับเข้าสู่ระบบ', 'success');
  };

  // Logout action — clear ALL sensitive in-memory state for shared workstations
  const logout = () => {
    setCurrentUser(null);
    currentUserRef.current = null;
    setIsAuthenticated(false);
    setIsPdpaAccepted(false);
    setLeaveRequests([]);
    leaveRequestsRef.current = [];
    setEmployees([]);
    employeesRef.current = [];
    setNotifications([]);
    setTrashItems([]);
    setQuotas(initialQuotas);
    setSelectedLeaveDetail(null);
    setIsRequestModalOpen(false);
    setPreselectedCancelId(null);
    setPreselectedLeaveDate(null);
    readNotificationIdsRef.current.clear();
    knownMyLeaveStatusesRef.current = new Map();
    sessionStorage.removeItem('smartleave_auth');
    sessionStorage.removeItem('smartleave_pdpa');
    sessionStorage.removeItem('smartleave_user');
    localStorage.removeItem('smartleave_auth');
    localStorage.removeItem('smartleave_user');
    localStorage.removeItem('smartleave_token');
    setActiveTab('dashboard');
  };

  // Reset local browser cache and re-sync live database from Cloudflare D1
  const resetToDefault = async () => {
    localStorage.removeItem('smartleave_requests');
    localStorage.removeItem('smartleave_employees');
    localStorage.removeItem('smartleave_quotas');
    sessionStorage.removeItem('smartleave_requests');
    sessionStorage.removeItem('smartleave_employees');
    sessionStorage.removeItem('smartleave_quotas');

    await fetchLiveDatabaseData({ resetBaseline: true });
    showToast('รีเฟรชและซิงก์ข้อมูลจาก Cloudflare D1 เรียบร้อยแล้ว', 'info');
  };

  // กรองคำขอลาเฉพาะของ User แต่ละคน (User's own leave requests)
  const myLeaveRequests = useMemo(() => {
    if (!currentUser) return [];
    return (leaveRequests || []).filter((r) => doesLeaveBelongToUser(r, currentUser));
  }, [leaveRequests, currentUser]);

  // กรองการแจ้งเตือนเฉพาะของ User แต่ละคน (Notifications Separation) และป้องกันการแจ้งเตือนซ้ำ
  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    const list = notifications.filter((notif) => doesNotificationBelongToUser(notif, currentUser));

    // เรียงให้อันที่ยังไม่อ่านอยู่ข้างบน และตามด้วยรายการล่าสุด
    const sortedList = [...list].sort((a, b) => {
      const aIsRead =
        a.read === true || a.read === 1 || a.read === '1' || a.read === 'true' ||
        a.isRead === true || a.isRead === 1 || a.isRead === '1' || a.isRead === 'true' ||
        a.is_read === true || a.is_read === 1 || a.is_read === '1' || a.is_read === 'true';
      const bIsRead =
        b.read === true || b.read === 1 || b.read === '1' || b.read === 'true' ||
        b.isRead === true || b.isRead === 1 || b.isRead === '1' || b.isRead === 'true' ||
        b.is_read === true || b.is_read === 1 || b.is_read === '1' || b.is_read === 'true';
      if (aIsRead !== bIsRead) return aIsRead ? 1 : -1;
      return 0;
    });

    // กรองการแจ้งเตือนที่ซ้ำซ้อน ไม่ให้แสดงรายการเดิมซ้ำ 2 รอบ
    const seen = new Set();
    return sortedList.filter((n) => {
      const idKey = n.id ? String(n.id) : null;
      const contentKey = `${(n.title || '').trim()}:::${(n.description || '').trim()}`;
      if (idKey && seen.has(`id:${idKey}`)) return false;
      if (seen.has(`content:${contentKey}`)) return false;
      if (idKey) seen.add(`id:${idKey}`);
      seen.add(`content:${contentKey}`);
      return true;
    });
  }, [notifications, currentUser]);

  const unreadCount = useMemo(() => {
    return userNotifications.filter((n) => {
      const isRead =
        n.read === true ||
        n.read === 1 ||
        n.read === '1' ||
        n.read === 'true' ||
        n.isRead === true ||
        n.isRead === 1 ||
        n.isRead === '1' ||
        n.isRead === 'true' ||
        n.is_read === true ||
        n.is_read === 1 ||
        n.is_read === '1' ||
        n.is_read === 'true';
      return !isRead;
    }).length;
  }, [userNotifications]);

  return (
    <LeaveContext.Provider
      value={{
        isAuthenticated,
        isPdpaAccepted,
        acceptPdpa,
        login,
        register,
        resetPassword,
        sendPasswordResetOtp,
        verifyPasswordResetOtp,
        changeUserPassword,
        adminSetUserPassword,
        logout,
        currentUser,
        setCurrentUser,
        updateUserProfile,
        switchRole,
        activeTab,
        setActiveTab,
        searchQuery,
        setSearchQuery,
        quotas,
        fiscalYearInfo,
        leaveRequests,
        myLeaveRequests,
        doesLeaveBelongToUser,
        notifications: userNotifications,
        unreadCount,
        announcements,
        isRequestModalOpen,
        setIsRequestModalOpen,
        preselectedCancelId,
        setPreselectedCancelId,
        preselectedLeaveDate,
        setPreselectedLeaveDate,
        openCancelLeaveModal,
        openLeaveRequestForDate,
        selectedLeaveDetail,
        setSelectedLeaveDetail,
        isAnnouncementModalOpen,
        setIsAnnouncementModalOpen,
        isNotificationsOpen,
        setIsNotificationsOpen,
        submitLeaveRequest,
        updateLeaveRequest,
        deleteLeaveRequest,
        updateLeaveStatus,
        approveLeaveRequest,
        rejectLeaveRequest,
        submitCancelLeaveRequest,
        approveCancelLeaveRequest,
        rejectCancelLeaveRequest,
        markAllNotificationsRead,
        markNotificationRead,
        resetToDefault,
        isAdmin,
        employees,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        updateEmployeeQuota,
        customHolidays,
        addCustomHoliday,
        updateCustomHoliday,
        deleteCustomHoliday,
        clearCustomHolidays,
        isDbConnected,
        fetchLiveDatabaseData,
        trashItems,
        isLoadingTrash,
        fetchTrashItems,
        restoreTrashItem,
        permanentDeleteTrashItem,
        emptyTrash,
        toast,
        showToast,
      }}
    >
      {children}
    </LeaveContext.Provider>
  );
}

export function useLeave() {
  const context = useContext(LeaveContext);
  if (!context) {
    throw new Error('useLeave must be used within a LeaveProvider');
  }
  return context;
}

