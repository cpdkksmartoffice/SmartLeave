/**
 * CLOUDFLARE PAGES FUNCTIONS: Backend API Layer
 * ไฟล์นี้ทำหน้าที่เป็น Serverless API เชื่อมต่อระหว่างหน้าเว็บ React และฐานข้อมูล Cloudflare D1
 * จัดเก็บข้อมูล 100% บน Cloudflare D1 พร้อมระบบ Dynamic SQL Migration อัตโนมัติ
 * Routing Path: /api/*
 */

// Helper สำหรับตอบกลับ JSON พร้อม CORS
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Deleted-By',
    },
  });
}

const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function formatThaiDateBE(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const m = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return dateStr.trim();
  let y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10) - 1;
  const d = parseInt(m[3], 10);
  if (y < 2400) y += 543;
  const monthName = THAI_MONTHS_SHORT[mo];
  return monthName && !Number.isNaN(d) ? `${d} ${monthName} ${y}` : dateStr.trim();
}

function formatThaiDateRangeBE(startDate, endDate, totalDays = null) {
  const s = formatThaiDateBE(startDate);
  if (!s) return '';
  if (!endDate || String(startDate).trim() === String(endDate).trim()) {
    return Number(totalDays) === 0.5 ? `${s} (ครึ่งวัน)` : s;
  }
  const e = formatThaiDateBE(endDate);
  return e ? `${s} – ${e}` : s;
}

function formatThaiDateTimeBE(date = new Date()) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const thDate = new Date(d.getTime() + (7 * 60 + d.getTimezoneOffset()) * 60 * 1000);
  const day = thDate.getDate();
  const month = THAI_MONTHS_SHORT[thDate.getMonth()];
  let year = thDate.getFullYear();
  if (year < 2400) year += 543;
  const hours = String(thDate.getHours()).padStart(2, '0');
  const minutes = String(thDate.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} เวลา ${hours}:${minutes} น.`;
}

function enumerateIsoDatesWorker(startIso, endIso, maxDays = 120) {
  if (!startIso || typeof startIso !== 'string') return [];
  const sMatch = startIso.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!sMatch) return [];
  const start = new Date(Date.UTC(parseInt(sMatch[1], 10), parseInt(sMatch[2], 10) - 1, parseInt(sMatch[3], 10)));
  let end = start;
  if (endIso && typeof endIso === 'string') {
    const eMatch = endIso.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (eMatch) {
      end = new Date(Date.UTC(parseInt(eMatch[1], 10), parseInt(eMatch[2], 10) - 1, parseInt(eMatch[3], 10)));
    }
  }
  if (end < start) end = start;
  const out = [];
  const cur = new Date(start.getTime());
  while (cur <= end && out.length < maxDays) {
    out.push(`${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}-${String(cur.getUTCDate()).padStart(2, '0')}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function parseCancelDatesList(rawCancelDates, cancelStartDate, cancelEndDate) {
  let arr = [];
  if (Array.isArray(rawCancelDates)) {
    arr = rawCancelDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(d));
  } else if (typeof rawCancelDates === 'string' && rawCancelDates.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawCancelDates);
      if (Array.isArray(parsed)) {
        arr = parsed.filter((d) => typeof d === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(d));
      }
    } catch (e) { }
  }
  if (arr.length === 0 && cancelStartDate) {
    arr = enumerateIsoDatesWorker(cancelStartDate, cancelEndDate || cancelStartDate);
  }
  return [...new Set(arr)].sort();
}

function formatCancelDatesBEWorker(rawCancelDates, cancelStartDate, cancelEndDate, cancelDays = null) {
  const arr = parseCancelDatesList(rawCancelDates, cancelStartDate, cancelEndDate);
  if (arr.length === 1) {
    const label = formatThaiDateBE(arr[0]);
    return Number(cancelDays) === 0.5 ? `${label} (ครึ่งวัน)` : label;
  }
  if (arr.length > 1) {
    const fullSpan = enumerateIsoDatesWorker(arr[0], arr[arr.length - 1]);
    if (fullSpan.length === arr.length) {
      return `${formatThaiDateBE(arr[0])} – ${formatThaiDateBE(arr[arr.length - 1])}`;
    }
    return arr.map((d) => formatThaiDateBE(d)).join(', ');
  }
  if (cancelStartDate) {
    return formatThaiDateRangeBE(cancelStartDate, cancelEndDate || cancelStartDate, cancelDays);
  }
  return '';
}

// -------------------------------------------------------------
// VACATION ENTITLEMENT RULE: คำนวณสิทธิ์ลาพักผ่อนประจำปีและสะสมตามประเภทบุคลากรและอายุงาน
// - ข้าราชการ / ลูกจ้างประจำ: ประจำปี 10 วัน, อายุงาน 1-9 ปี สะสมรวมไม่เกิน 20 วัน, 10 ปีขึ้นไป สะสมรวมไม่เกิน 30 วัน (< 1 ปี ได้ 10 วัน)
// - พนักงานราชการ: ประจำปี 10 วัน, อายุงาน >= 1 ปี สะสมรวมไม่เกิน 15 วัน (< 1 ปี ได้ 10 วัน)
// -------------------------------------------------------------
function calculateYearsFromHireDate(hireDateStr) {
  if (!hireDateStr || typeof hireDateStr !== 'string') return null;
  const m = hireDateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const hYear = parseInt(m[1], 10);
  const hMonth = parseInt(m[2], 10) - 1;
  const hDay = parseInt(m[3], 10);
  const nowThai = new Date(Date.now() + 7 * 60 * 60 * 1000);
  let years = nowThai.getUTCFullYear() - hYear;
  let months = nowThai.getUTCMonth() - hMonth;
  if (nowThai.getUTCDate() < hDay) months -= 1;
  if (months < 0) years -= 1;
  return Math.max(0, years);
}

function resolveUserYearsOfService(hireDateStr, fallbackYears = 0) {
  const fromHire = calculateYearsFromHireDate(hireDateStr);
  if (fromHire !== null) return fromHire;
  return Math.max(0, Number(fallbackYears) || 0);
}

function getVacationQuotaByRule(employmentType, yearsOfService = 0) {
  const empType = String(employmentType || 'ข้าราชการ').trim();
  const years = Math.max(0, Number(yearsOfService) || 0);
  if (empType === 'พนักงานราชการ') {
    return years >= 1 ? 15.0 : 10.0;
  }
  if (years >= 10) return 30.0;
  if (years >= 1) return 20.0;
  return 10.0;
}

// -------------------------------------------------------------
// DYNAMIC SQL SCHEMA MIGRATION: ตรวจสอบและสร้างคอลัมน์อัตโนมัติหากยังไม่มีใน D1
// -------------------------------------------------------------
const SCHEMA_COLUMNS = {
  users: {
    prefix_en: 'TEXT',
    first_name_en: 'TEXT',
    last_name_en: 'TEXT',
    english_name: 'TEXT',
    gender: "TEXT DEFAULT 'หญิง'",
    employment_type: "TEXT DEFAULT 'ข้าราชการ'",
    hire_date: 'TEXT',
    years_of_service: 'REAL DEFAULT 0',
    phone: "TEXT DEFAULT '081-234-5678'",
    department_id: 'INTEGER',
    position: 'TEXT',
    avatar_url: 'TEXT',
  },
  leave_requests: {
    contact_address: 'TEXT',
    rejection_reason: 'TEXT',
    approved_at: 'TEXT',
    substitute_user_id: 'INTEGER',
    substitute_name: 'TEXT',
    review_stage: "TEXT DEFAULT 'not_submitted'",
    attachment_url: 'TEXT',
    attachment_name: 'TEXT',
    cancel_status: "TEXT DEFAULT ''",
    cancel_reason: 'TEXT',
    cancel_attachment_url: 'TEXT',
    cancel_attachment_name: 'TEXT',
    cancel_requested_at: 'TEXT',
    cancel_decided_at: 'TEXT',
    cancel_remark: 'TEXT',
    cancel_start_date: 'TEXT',
    cancel_end_date: 'TEXT',
    cancel_dates: 'TEXT',
    cancel_days: 'REAL',
  },
  employee_leave_quotas: {
    carry_over_days: 'REAL DEFAULT 0.0',
    used_days: 'REAL DEFAULT 0.0',
    pending_days: 'REAL DEFAULT 0.0',
  },
  notifications: {
    user_id: 'INTEGER',
    title: 'TEXT',
    description: 'TEXT',
    type: "TEXT DEFAULT 'info'",
    link_url: 'TEXT',
    is_read: 'INTEGER DEFAULT 0',
    target_role: 'TEXT',
    created_at: "TEXT DEFAULT (datetime('now', '+7 hours'))",
  },
  pdpa_consents: {
    user_id: 'INTEGER',
    user_email: 'TEXT',
    policy_id: 'INTEGER DEFAULT 1',
    consent_type: "TEXT DEFAULT 'GENERAL_TERMS'",
    is_granted: 'INTEGER DEFAULT 1',
    granted_at: "TEXT DEFAULT (datetime('now', '+7 hours'))",
    accepted_at: "TEXT DEFAULT (datetime('now', '+7 hours'))",
    revoked_at: 'TEXT',
    policy_version: "TEXT DEFAULT '1.0'",
    ip_address: 'TEXT',
    user_agent: 'TEXT',
  },
};

// แปลงสถานะระหว่าง Frontend (4 สถานะภาษาไทย) กับ D1 CHECK constraint
// D1 constraint: CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))
const VALID_DB_STATUSES = new Set(['pending', 'approved', 'rejected', 'cancelled']);

function mapLeaveStatusToDb(rawStatus) {
  const s = typeof rawStatus === 'string' ? rawStatus.trim() : '';
  const lower = s.toLowerCase();
  if (s === 'อนุมัติ' || lower === 'approved') {
    return { dbStatus: 'approved', reviewStage: 'approved', displayStatus: 'อนุมัติ' };
  }
  if (s === 'ไม่อนุมัติ' || lower === 'rejected') {
    return { dbStatus: 'rejected', reviewStage: 'rejected', displayStatus: 'ไม่อนุมัติ' };
  }
  if (s === 'ยกเลิก' || s === 'ยกเลิกการลา' || s === 'ยกเลิกวันลา' || lower === 'cancelled' || lower === 'canceled') {
    return { dbStatus: 'cancelled', reviewStage: 'cancelled', displayStatus: 'ยกเลิกวันลา' };
  }
  if (
    s === 'อยู่ระหว่างตรวจสอบ' ||
    s === 'รออนุมัติ' ||
    lower === 'checking' ||
    lower === 'reviewing' ||
    lower === 'in_review' ||
    lower === 'pending'
  ) {
    return { dbStatus: 'pending', reviewStage: 'checking', displayStatus: 'อยู่ระหว่างตรวจสอบ' };
  }
  return { dbStatus: 'pending', reviewStage: 'not_submitted', displayStatus: 'ยังไม่ยื่นเอกสาร' };
}

function mapDbRowToDisplayStatus(dbStatus, reviewStage) {
  const st = typeof dbStatus === 'string' ? dbStatus.trim() : '';
  const stLower = st.toLowerCase();
  const stage = typeof reviewStage === 'string' ? reviewStage.trim().toLowerCase() : '';
  if (st === 'ยกเลิก' || st === 'ยกเลิกการลา' || st === 'ยกเลิกวันลา' || stLower === 'cancelled' || stLower === 'canceled' || stage === 'cancelled') {
    return 'ยกเลิกวันลา';
  }
  if (st === 'อนุมัติ' || stLower === 'approved' || stage === 'approved') {
    return 'อนุมัติ';
  }
  if (st === 'ไม่อนุมัติ' || stLower === 'rejected' || stage === 'rejected') {
    return 'ไม่อนุมัติ';
  }
  if (
    st === 'อยู่ระหว่างตรวจสอบ' ||
    st === 'รออนุมัติ' ||
    stage === 'checking' ||
    stage === 'reviewing' ||
    stage === 'in_review'
  ) {
    return 'อยู่ระหว่างตรวจสอบ';
  }
  return 'ยังไม่ยื่นเอกสาร';
}

const COOPERATIVE_DEPARTMENTS = [
  { id: 1, code: 'DEP-ADMIN', nameTh: 'ฝ่ายบริหารทั่วไป', nameEn: 'General Administration Division' },
  { id: 2, code: 'DEP-ESTAB', nameTh: 'กลุ่มจัดตั้งและส่งเสริมสหกรณ์', nameEn: 'Cooperative Establishment and Promotion Group' },
  { id: 3, code: 'DEP-MGT', nameTh: 'กลุ่มส่งเสริมและพัฒนาการบริหารการจัดการสหกรณ์', nameEn: 'Cooperative Management and Administration Development Group' },
  { id: 4, code: 'DEP-BIZ', nameTh: 'กลุ่มส่งเสริมและพัฒนาธุรกิจสหกรณ์', nameEn: 'Cooperative Business Development Group' },
  { id: 5, code: 'DEP-AUD', nameTh: 'กลุ่มตรวจการสหกรณ์', nameEn: 'Cooperative Auditing and Inspection Group' },
  { id: 6, code: 'DEP-CP1', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 1', nameEn: 'Cooperative Promotion Group 1' },
  { id: 7, code: 'DEP-CP2', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 2', nameEn: 'Cooperative Promotion Group 2' },
  { id: 8, code: 'DEP-CP3', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 3', nameEn: 'Cooperative Promotion Group 3' },
  { id: 9, code: 'DEP-CP4', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 4', nameEn: 'Cooperative Promotion Group 4' },
  { id: 10, code: 'DEP-CP5', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 5', nameEn: 'Cooperative Promotion Group 5' },
  { id: 11, code: 'DEP-CP6', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 6', nameEn: 'Cooperative Promotion Group 6' },
  { id: 12, code: 'DEP-CP7', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 7', nameEn: 'Cooperative Promotion Group 7' },
  { id: 13, code: 'DEP-CP8', nameTh: 'กลุ่มส่งเสริมสหกรณ์ 8', nameEn: 'Cooperative Promotion Group 8' },
  { id: 14, code: 'DEP-DONGMUN', nameTh: 'นิคมสหกรณ์ดงมูล', nameEn: 'Dong Mun Cooperative Settlement' },
];

/**
 * ค้นหา department_id จากชื่อฝ่าย/กลุ่มงาน หรือสร้างใหม่อัตโนมัติใน D1 หากยังไม่มีในตาราง departments
 */
async function resolveOrCreateDepartmentId(db, departmentName, fallbackId = null) {
  const cleanDept = typeof departmentName === 'string' ? departmentName.trim().replace(/\s+/g, ' ') : '';
  if (!cleanDept) return fallbackId;

  const exactMatch = await db.prepare(
    'SELECT department_id FROM departments WHERE TRIM(name_th) = ? LIMIT 1'
  ).bind(cleanDept).first().catch(() => null);
  if (exactMatch && exactMatch.department_id) return exactMatch.department_id;

  const likeMatch = await db.prepare(
    'SELECT department_id FROM departments WHERE name_th LIKE ? ORDER BY LENGTH(name_th) ASC LIMIT 1'
  ).bind(`%${cleanDept}%`).first().catch(() => null);
  if (likeMatch && likeMatch.department_id) return likeMatch.department_id;

  const canonical = COOPERATIVE_DEPARTMENTS.find((d) => d.nameTh === cleanDept);
  const baseCode = canonical ? canonical.code : `DEP-${Date.now().toString().slice(-6)}`;
  const nameEn = canonical ? canonical.nameEn : cleanDept;

  try {
    const ins = await db.prepare(
      'INSERT INTO departments (code, name_th, name_en) VALUES (?, ?, ?)'
    ).bind(baseCode, cleanDept, nameEn).run();
    if (ins?.meta?.last_row_id) return ins.meta.last_row_id;
  } catch (e) {
    try {
      const retryCode = `${baseCode}-${Date.now().toString().slice(-4)}`;
      const ins2 = await db.prepare(
        'INSERT INTO departments (code, name_th, name_en) VALUES (?, ?, ?)'
      ).bind(retryCode, cleanDept, nameEn).run();
      if (ins2?.meta?.last_row_id) return ins2.meta.last_row_id;
    } catch (e2) { }
  }

  const created = await db.prepare(
    'SELECT department_id FROM departments WHERE TRIM(name_th) = ? LIMIT 1'
  ).bind(cleanDept).first().catch(() => null);
  return created?.department_id || fallbackId;
}

/**
 * เลือกค่าตำแหน่งงาน โดยให้ความสำคัญกับ title (ฟิลด์หลักที่หน้าแก้ไขใช้งาน) ก่อน position เพื่อไม่ให้ค่าเก่าทับค่าใหม่
 */
function resolvePositionValue(title, position, fallback = null) {
  if (typeof title === 'string' && title.trim()) return title.trim();
  if (typeof position === 'string' && position.trim()) return position.trim();
  return fallback;
}

function formatRequestCode(requestId, requestNo = '') {
  if (requestId !== undefined && requestId !== null && /^\d+$/.test(String(requestId).trim())) {
    return `SL-${String(requestId).trim().padStart(4, '0')}`;
  }
  const str = String(requestNo || '').trim();
  const slMatch = str.match(/^SL-(\d+)$/i);
  if (slMatch) return `SL-${slMatch[1].padStart(4, '0')}`;
  return str || 'SL-0000';
}

async function findLeaveRequest(db, rawLeaveId) {
  const cleanId = String(rawLeaveId || '').trim();
  if (!cleanId) return null;
  const slNumMatch = cleanId.match(/^SL-0*(\d+)$/i);
  const numericCandidate = /^\d+$/.test(cleanId) ? Number(cleanId) : (slNumMatch ? Number(slNumMatch[1]) : null);
  if (numericCandidate !== null && Number.isFinite(numericCandidate)) {
    const byId = await db.prepare(`
      SELECT lr.*, lt.name_th as type_name
      FROM leave_requests lr
      LEFT JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
      WHERE lr.request_id = ? OR lr.request_no = ?
      LIMIT 1
    `).bind(numericCandidate, cleanId).first().catch(() => null);
    if (byId) return byId;
  }
  return await db.prepare(`
    SELECT lr.*, lt.name_th as type_name
    FROM leave_requests lr
    LEFT JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
    WHERE lr.request_no = ?
    LIMIT 1
  `).bind(cleanId).first().catch(() => null);
}

function extractFiscalYear(dateStr) {
  if (typeof dateStr === 'string') {
    const trimmed = dateStr.trim();
    if (/^\d{4}$/.test(trimmed)) {
      let y = Number(trimmed);
      if (y > 2400) y -= 543;
      if (y >= 2000 && y <= 2200) return y;
    }
    const m = trimmed.match(/^(\d{4})-(\d{1,2})/);
    if (m) {
      let y = Number(m[1]);
      const month = Number(m[2]);
      if (y > 2400) y -= 543;
      if (month >= 10) y += 1; // 1 ต.ค. เป็นต้นไป เข้าสู่ปีงบประมาณถัดไป
      if (y >= 2000 && y <= 2200) return y;
    }
  }
  const parsed = dateStr ? new Date(dateStr) : null;
  if (parsed && !Number.isNaN(parsed.getTime())) {
    let y = parsed.getFullYear();
    if (y > 2400) y -= 543;
    const month = parsed.getMonth() + 1;
    if (month >= 10) y += 1;
    return y;
  }
  const now = new Date();
  let y = now.getFullYear();
  if (now.getMonth() + 1 >= 10) y += 1;
  return y;
}

function extractFiscalRound(dateStr) {
  if (typeof dateStr === 'string') {
    const m = dateStr.trim().match(/^\d{4}-(\d{1,2})/);
    if (m) {
      const month = Number(m[1]);
      return (month >= 10 || month <= 3) ? 1 : 2;
    }
  }
  const parsed = dateStr ? new Date(dateStr) : null;
  if (parsed && !Number.isNaN(parsed.getTime())) {
    const month = parsed.getMonth() + 1;
    return (month >= 10 || month <= 3) ? 1 : 2;
  }
  const now = new Date();
  const month = now.getMonth() + 1;
  return (month >= 10 || month <= 3) ? 1 : 2;
}

async function resolveSubstituteUserId(db, rawSub) {
  if (!rawSub || (typeof rawSub !== 'string' && typeof rawSub !== 'number')) return null;
  const clean = String(rawSub).trim();
  if (!clean || clean === 'ไม่มี' || clean === '-') return null;

  const cleanNumeric = clean.replace(/^usr-/i, '').trim();
  if (/^\d+$/.test(cleanNumeric)) {
    const byId = await db.prepare('SELECT user_id FROM users WHERE user_id = ? LIMIT 1')
      .bind(Number(cleanNumeric)).first().catch(() => null);
    if (byId) return byId.user_id;
  }

  const byCodeOrEmail = await db.prepare(
    'SELECT user_id FROM users WHERE LOWER(employee_code) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1'
  ).bind(clean, clean).first().catch(() => null);
  if (byCodeOrEmail) return byCodeOrEmail.user_id;

  const byFullName = await db.prepare(`
    SELECT user_id
    FROM users
    WHERE TRIM((CASE WHEN prefix IS NOT NULL AND prefix != '' THEN prefix ELSE '' END) || first_name || ' ' || last_name) = ?
       OR TRIM((CASE WHEN prefix IS NOT NULL AND prefix != '' THEN prefix || ' ' ELSE '' END) || first_name || ' ' || last_name) = ?
       OR TRIM(first_name || ' ' || last_name) = ?
    LIMIT 1
  `).bind(clean, clean, clean).first().catch(() => null);
  return byFullName ? byFullName.user_id : null;
}

function escapeHtmlWorker(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isWorkingDaysTypeWorker(code) {
  return ['vacation', 'personal', 'sick', 'paternity'].includes(String(code || '').trim().toLowerCase());
}

function isWeekendIsoWorker(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return false;
  const dt = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  const dow = dt.getUTCDay();
  return dow === 0 || dow === 6;
}

async function loadCustomHolidaySetWorker(db) {
  const set = new Set();
  if (!db) return set;
  try {
    const row = await db.prepare(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'custom_holidays_v1'"
    ).first().catch(() => null);
    if (row && row.setting_value) {
      const list = JSON.parse(row.setting_value);
      if (Array.isArray(list)) {
        for (const h of list) {
          if (h && typeof h.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(h.dateStr.trim())) {
            set.add(h.dateStr.trim().slice(0, 10));
          }
        }
      }
    }
  } catch (e) { }
  return set;
}

function countLeaveDaysWorker(typeCode, startIso, endIso, holidaySet = new Set()) {
  const sm = String(startIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const em = String(endIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!sm || !em) return 0;
  const startUtc = Date.UTC(parseInt(sm[1], 10), parseInt(sm[2], 10) - 1, parseInt(sm[3], 10));
  const endUtc = Date.UTC(parseInt(em[1], 10), parseInt(em[2], 10) - 1, parseInt(em[3], 10));
  if (endUtc < startUtc) return 0;
  if (!isWorkingDaysTypeWorker(typeCode)) {
    return Math.round((endUtc - startUtc) / 86400000) + 1;
  }
  let count = 0;
  const cur = new Date(startUtc);
  let guard = 0;
  while (cur.getTime() <= endUtc && guard < 2000) {
    const iso = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}-${String(cur.getUTCDate()).padStart(2, '0')}`;
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6 && !holidaySet.has(iso)) {
      count += 1;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard += 1;
  }
  return count;
}

async function verifyLineSignature(rawBody, signatureHeader, channelSecret) {
  if (!channelSecret || !signatureHeader) return false;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(String(channelSecret)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(rawBody || '')));
    const bytes = new Uint8Array(sigBuf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const expectedB64 = btoa(binary);
    return constantTimeEqual(String(signatureHeader).trim(), expectedB64);
  } catch {
    return false;
  }
}

async function adjustUserLeaveQuota(db, userId, leaveTypeId, fiscalYear, deltaDays) {
  if (!userId || !leaveTypeId || !deltaDays) return;
  const delta = Number(deltaDays);
  if (!Number.isFinite(delta) || delta === 0) return;
  const year = Number(fiscalYear) || extractFiscalYear();
  const typeIdNum = Number(leaveTypeId);

  const u = await db.prepare(
    'SELECT employment_type, hire_date, years_of_service, gender, prefix FROM users WHERE user_id = ? LIMIT 1'
  ).bind(userId).first().catch(() => null);
  const empType = String(u?.employment_type || 'ข้าราชการ').trim();
  const isGovEmp = empType === 'พนักงานราชการ';
  const isMale = Boolean(u && (u.gender === 'ชาย' || (u.prefix && u.prefix.includes('นาย'))));
  const effYears = resolveUserYearsOfService(u?.hire_date, u?.years_of_service ?? 0);

  const existing = await db.prepare(`
    SELECT quota_id, total_quota, used_days, remaining_days
    FROM employee_leave_quotas
    WHERE user_id = ? AND leave_type_id = ? AND fiscal_year = ?
    LIMIT 1
  `).bind(userId, leaveTypeId, year).first().catch(() => null);

  if (existing) {
    let totalQuota = Number(existing.total_quota ?? 0);
    if (typeIdNum === 2 && isGovEmp) {
      totalQuota = 999.0;
    }
    const nextUsed = Math.max(0, Number(existing.used_days ?? 0) + delta);
    const nextRem = typeIdNum === 2 && isGovEmp ? 999.0 : Math.max(0, totalQuota - nextUsed);
    await db.prepare(`
      UPDATE employee_leave_quotas
      SET total_quota = ?,
          used_days = ?,
          remaining_days = ?,
          updated_at = datetime('now', 'localtime')
      WHERE quota_id = ?
    `).bind(totalQuota, nextUsed, nextRem, existing.quota_id).run().catch(() => { });
    return;
  }

  let defaultTotal = 10.0;
  if (typeIdNum === 1) {
    defaultTotal = getVacationQuotaByRule(empType, effYears);
  } else if (typeIdNum === 2) {
    defaultTotal = isGovEmp ? 999.0 : 60.0;
  } else if (typeIdNum === 3) {
    defaultTotal = isGovEmp ? 10.0 : 45.0;
  } else if (typeIdNum === 4) {
    defaultTotal = isMale ? 0.0 : 90.0;
  } else {
    const lt = await db.prepare('SELECT default_days_per_year FROM leave_types WHERE leave_type_id = ? LIMIT 1')
      .bind(leaveTypeId).first().catch(() => null);
    if (lt && lt.default_days_per_year !== undefined && lt.default_days_per_year !== null) {
      defaultTotal = Number(lt.default_days_per_year);
    }
  }

  const nextUsed = Math.max(0, delta);
  const nextRem = typeIdNum === 2 && isGovEmp ? 999.0 : Math.max(0, defaultTotal - nextUsed);
  await db.prepare(`
    INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
  `).bind(userId, leaveTypeId, year, defaultTotal, nextUsed, nextRem).run().catch(() => { });
}

async function upsertEmployeeQuotaType(db, userId, leaveTypeId, fiscalYear, defaultLimit, limitVal, usedVal, remVal) {
  const hasLimit = limitVal !== undefined && limitVal !== null && !Number.isNaN(Number(limitVal));
  const hasUsed = usedVal !== undefined && usedVal !== null && !Number.isNaN(Number(usedVal));
  const hasRem = remVal !== undefined && remVal !== null && !Number.isNaN(Number(remVal));
  if (!hasLimit && !hasUsed && !hasRem) return;

  const year = Number(fiscalYear) || extractFiscalYear();
  const existing = await db.prepare(`
    SELECT quota_id, total_quota, used_days, remaining_days
    FROM employee_leave_quotas
    WHERE user_id = ? AND leave_type_id = ? AND fiscal_year = ?
    LIMIT 1
  `).bind(userId, leaveTypeId, year).first().catch(() => null);

  let total = hasLimit ? Math.max(0, Number(limitVal)) : Number(existing?.total_quota ?? defaultLimit);
  let rem = hasRem ? Math.max(0, Number(remVal)) : Number(existing?.remaining_days ?? total);
  let used;
  if (hasUsed) {
    used = Math.max(0, Number(usedVal));
    if (!hasRem) {
      rem = Math.max(0, total - used);
    }
  } else {
    used = Math.max(0, total - rem);
  }
  if (hasRem && !hasLimit && rem > total) {
    total = rem;
    used = 0;
  }

  await db.prepare(`
    INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
  `).bind(userId, leaveTypeId, year, total, used, rem).run().catch(() => { });
}

async function createLeaveStatusNotification(db, reqInfo, displayStatus, remark = '', env = null, baseUrl = '') {
  if (!reqInfo || !reqInfo.user_id) return;
  const notifType =
    displayStatus === 'อนุมัติ'
      ? 'approved'
      : displayStatus === 'ไม่อนุมัติ'
        ? 'rejected'
        : displayStatus === 'ยังไม่ยื่นเอกสาร'
          ? 'warning'
          : 'pending';
  const reqNoText = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
  const typeText = reqInfo.type_name ? ` (${reqInfo.type_name})` : '';
  const dateText = reqInfo.start_date
    ? formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, reqInfo.total_days)
    : '';
  const cleanRemark = typeof remark === 'string' ? remark.trim() : '';
  const notifTitle = `อัปเดตสถานะคำขอลา: ${displayStatus}`;
  const notifDesc = `คำขอลา ${reqNoText}${typeText}${dateText ? ` วันที่ ${dateText}` : ''} เปลี่ยนสถานะเป็น "${displayStatus}"${cleanRemark ? ` • หมายเหตุ: ${cleanRemark}` : ''}`;

  try {
    await db.prepare(`
      INSERT INTO notifications (user_id, title, description, type, is_read, target_role, created_at)
      VALUES (?, ?, ?, ?, 0, 'employee', datetime('now', '+7 hours'))
    `).bind(reqInfo.user_id, notifTitle, notifDesc, notifType).run();
  } catch (notifErr) {
    console.log('[Notification Insert Note]:', notifErr.message);
  }

  // ส่งอีเมลแจ้งเตือนผู้ใช้งานเมื่อคำขอได้รับการ "อนุมัติ" หรือ "ไม่อนุมัติ"
  if (env && (displayStatus === 'อนุมัติ' || displayStatus === 'ไม่อนุมัติ')) {
    await notifyUserLeaveDecisionEmail({
      env,
      reqInfo,
      displayStatus,
      remark: cleanRemark,
      baseUrl,
    }).catch((err) => console.error('[Email User Decision Error]:', err?.message));
  }
}

// ฟังก์ชันแยกชื่อภาษาอังกฤษเป็น คำนำหน้า, ชื่อ, นามสกุล
function parseEnglishName(rawName, gender = '', prefixTh = '') {
  let prefixEn = '';
  let firstNameEn = '';
  let lastNameEn = '';

  if (!rawName || typeof rawName !== 'string') {
    if (gender === 'ชาย' || prefixTh?.includes('นาย')) prefixEn = 'Mr.';
    else if (prefixTh?.includes('นาง') && !prefixTh?.includes('นางสาว')) prefixEn = 'Mrs.';
    else prefixEn = 'Ms.';
    return { prefixEn, firstNameEn: '', lastNameEn: '', fullNameEn: '' };
  }

  const trimmed = rawName.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    if (gender === 'ชาย' || prefixTh?.includes('นาย')) prefixEn = 'Mr.';
    else if (prefixTh?.includes('นาง') && !prefixTh?.includes('นางสาว')) prefixEn = 'Mrs.';
    else prefixEn = 'Ms.';
    return { prefixEn, firstNameEn: '', lastNameEn: '', fullNameEn: '' };
  }

  const firstPartLower = parts[0].toLowerCase().replace(/\.$/, '');
  if (['mr', 'mrs', 'ms', 'miss'].includes(firstPartLower)) {
    if (firstPartLower === 'mr') prefixEn = 'Mr.';
    else if (firstPartLower === 'mrs') prefixEn = 'Mrs.';
    else if (firstPartLower === 'miss') prefixEn = 'Miss';
    else prefixEn = 'Ms.';

    firstNameEn = parts[1] || '';
    lastNameEn = parts.slice(2).join(' ') || '';
  } else {
    if (gender === 'ชาย' || prefixTh?.includes('นาย')) prefixEn = 'Mr.';
    else if (prefixTh?.includes('นาง') && !prefixTh?.includes('นางสาว')) prefixEn = 'Mrs.';
    else prefixEn = 'Ms.';

    firstNameEn = parts[0] || '';
    lastNameEn = parts.slice(1).join(' ') || '';
  }

  const fullNameEn = `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn}`.trim();
  return { prefixEn, firstNameEn, lastNameEn, fullNameEn };
}

// ฟังก์ชันแยกชื่อภาษาไทยเป็น คำนำหน้า, ชื่อจริง, นามสกุล
function parseThaiName(rawName, fallbackGender = '') {
  let prefix = '';
  let firstName = '';
  let lastName = '';
  if (!rawName || typeof rawName !== 'string') {
    prefix = fallbackGender === 'หญิง' ? 'นางสาว' : (fallbackGender === 'ชาย' ? 'นาย' : '');
    return { prefix, firstName: '', lastName: '', fullNameTh: '' };
  }

  const trimmed = rawName.trim();
  const prefixes = ['นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.', 'พ.ต.ต.', 'พ.ต.ท.', 'พ.ต.อ.', 'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.'];
  let foundPrefix = false;
  for (const p of prefixes) {
    if (trimmed.startsWith(p)) {
      prefix = p;
      const rest = trimmed.slice(p.length).trim();
      const parts = rest.split(/\s+/).filter(Boolean);
      firstName = parts[0] || '';
      lastName = parts.slice(1).join(' ') || '';
      foundPrefix = true;
      break;
    }
  }

  if (!foundPrefix) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      firstName = parts[0] || '';
      lastName = parts.slice(1).join(' ') || '';
    } else {
      firstName = parts[0] || '';
    }
    if (!prefix && fallbackGender) {
      prefix = fallbackGender === 'หญิง' ? 'นางสาว' : (fallbackGender === 'ชาย' ? 'นาย' : '');
    }
  }

  // ป้องกันกรณีคำนำหน้าซ้ำซ้อนใน firstName
  let stripped = true;
  while (stripped && firstName) {
    stripped = false;
    for (const p of prefixes) {
      if (firstName.startsWith(p)) {
        if (!prefix) prefix = p;
        firstName = firstName.slice(p.length).trim();
        stripped = true;
        break;
      }
    }
  }

  const fullNameTh = `${prefix || ''}${firstName} ${lastName || ''}`.trim();
  return { prefix, firstName, lastName, fullNameTh };
}

function sanitizeThaiNameParts({ prefix = '', firstName = '', lastName = '', fullName = '', gender = '' } = {}) {
  const prefixes = [
    'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
    'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
    'พล.อ.', 'พล.ท.', 'พล.ต.', 'พ.อ.', 'พ.ท.', 'พ.ต.',
    'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี',
    'พ.ต.ต.', 'พ.ต.ท.', 'พ.ต.อ.', 'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.'
  ];
  let pfx = (prefix || '').trim();
  let fn = (firstName || '').trim();
  let ln = (lastName || '').trim();

  const raw = (typeof fullName === 'string' && fullName.trim()) || '';
  if (pfx && raw.startsWith(pfx)) {
    const withoutPfx = raw.slice(pfx.length).trim();
    if (!fn) {
      const parts = withoutPfx.split(/\s+/).filter(Boolean);
      fn = parts[0] || '';
      if (!ln) ln = parts.slice(1).join(' ') || '';
    }
  }

  if ((!fn || !pfx) && raw) {
    const parsed = parseThaiName(raw, gender);
    if (!pfx) pfx = parsed.prefix;
    if (!fn) fn = parsed.firstName;
    if (!ln) ln = parsed.lastName;
  }

  // ถอด pfx ของตัวเองออกจาก fn เสมอ
  if (pfx) {
    while (fn.startsWith(pfx)) {
      fn = fn.slice(pfx.length).trim();
    }
  }

  let stripped = true;
  while (stripped && fn) {
    stripped = false;
    if (pfx && fn.startsWith(pfx)) {
      fn = fn.slice(pfx.length).trim();
      stripped = true;
      continue;
    }
    for (const p of prefixes) {
      if (fn.startsWith(p)) {
        if (!pfx) pfx = p;
        fn = fn.slice(p.length).trim();
        stripped = true;
        break;
      }
    }
  }

  if (!pfx) {
    pfx = gender === 'ชาย' ? 'นาย' : 'นางสาว';
  }

  const fullNameTh = `${pfx}${fn}${ln ? ' ' + ln : ''}`.trim();
  return { prefix: pfx, firstName: fn, lastName: ln, fullNameTh };
}

async function ensureTableColumns(db, tableName, columnSpecs) {
  try {
    const tableInfo = await db.prepare(`PRAGMA table_info(${tableName})`).all();
    const existing = new Set((tableInfo.results || []).map((c) => c.name.toLowerCase()));
    for (const [col, spec] of Object.entries(columnSpecs)) {
      if (!existing.has(col.toLowerCase())) {
        await db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${col} ${spec}`).run().catch(() => { });
      }
    }
  } catch (err) {
    // กรณี PRAGMA ทำงานไม่ได้ ให้รัน ALTER TABLE แบบ Idempotent ตรงๆ
    for (const [col, spec] of Object.entries(columnSpecs)) {
      await db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${col} ${spec}`).run().catch(() => { });
    }
  }
}

/**
 * ส่งอีเมลรหัส OTP ผ่าน Google Apps Script Web App (ส่งได้ทุกอีเมล ฟรี 100%)
 * @param {string} scriptUrl - URL ของ Google Apps Script Web App
 * @param {string} toEmail - อีเมลผู้รับ
 * @param {string} otpCode - รหัส OTP 6 หลัก
 * @param {string} userName - ชื่อผู้ใช้งาน (ถ้ามี)
 */
async function sendOtpEmailWithGoogleScript({ scriptUrl, toEmail, otpCode, userName }) {
  if (!scriptUrl || scriptUrl.trim() === '') {
    return {
      success: false,
      error: 'GOOGLE_SCRIPT_URL_NOT_CONFIGURED',
      message: 'ยังไม่ได้ระบุ GOOGLE_SCRIPT_URL ในระบบ',
    };
  }

  const greeting = userName ? `เรียน คุณ${escapeHtmlWorker(userName)}` : 'เรียน ผู้ใช้งานระบบ SmartLeave';

  const htmlContent = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>รหัสยืนยัน OTP สำหรับกู้คืนรหัสผ่าน</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
          <tr>
            <td style="background: linear-gradient(135deg, #0F3D24 0%, #155A32 100%); padding: 36px 32px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">SmartLeave</h1>
              <p style="margin: 6px 0 0 0; color: #a7f3d0; font-size: 13px; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 36px 32px;">
              <h2 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #0f172a; text-align: center;">
                รหัสยืนยัน OTP สำหรับกู้คืนรหัสผ่าน
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569; text-align: center;">
                ${greeting} มีการร้องขอตั้งรหัสผ่านใหม่สำหรับบัญชีระบบ SmartLeave ของท่าน กรุณานำรหัสยืนยันตัวตน 6 หลักด้านล่างนี้ไปกรอกในระบบ
              </p>
              
              <div style="background: #f0fdf4; border: 2px dashed #16a34a; border-radius: 16px; padding: 24px; text-align: center; margin: 28px 0;">
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: 800; letter-spacing: 10px; color: #155A32; display: inline-block;">
                  ${escapeHtmlWorker(otpCode)}
                </span>
                <p style="margin: 12px 0 0 0; font-size: 12px; color: #15803d; font-weight: 600;">
                  ⏱️ รหัสนี้มีอายุการใช้งาน 5 นาที
                </p>
              </div>

              <div style="background-color: #f8fafc; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 8px; margin: 20px 0;">
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748b;">
                  🔒 <strong>คำเตือนความปลอดภัย:</strong> โปรดอย่าเปิดเผยรหัส OTP นี้แก่ผู้อื่น เจ้าหน้าที่สำนักงานสหกรณ์จะไม่มีการสอบถามรหัสนี้จากท่านในทุกกรณี หากท่านไม่ได้ทำรายการนี้ โปรดติดต่อผู้ดูแลระบบทันที
                </p>
              </div>

              <p style="margin: 28px 0 0 0; font-size: 13px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 20px;">
                อีเมลนี้เป็นระบบอัตโนมัติ กรุณาอย่าตอบกลับ
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const response = await fetch(scriptUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: toEmail,
        subject: `[SmartLeave] รหัสยืนยัน OTP: ${otpCode} สำหรับกู้คืนรหัสผ่าน`,
        html: htmlContent,
        text: `รหัส OTP สำหรับกู้คืนรหัสผ่าน SmartLeave ของคุณคือ ${otpCode} (มีอายุ 5 นาที)`,
        otp: otpCode,
      }),
      redirect: 'follow',
    });

    const respText = await response.text();
    let respJson = null;
    try {
      respJson = JSON.parse(respText);
    } catch (e) { }

    if (!response.ok) {
      return {
        success: false,
        error: `GAS_HTTP_${response.status}`,
        message: `Google Apps Script ตอบกลับ HTTP ${response.status} — กรุณาตรวจสอบ URL (/exec) และการตั้งค่าสิทธิ์ Who has access เป็น Anyone`,
      };
    }

    if (respJson && respJson.success === false) {
      return {
        success: false,
        error: respJson.error || 'Google Apps Script ส่งอีเมลไม่สำเร็จ',
        message: `Google Apps Script ส่งอีเมลไม่สำเร็จ: ${respJson.error || 'ไม่ทราบสาเหตุ'}`,
      };
    }

    if (!respJson || respJson.success !== true) {
      const isHtmlAuth = /accounts\.google\.com|ServiceLogin|<html/i.test(respText);
      return {
        success: false,
        error: isHtmlAuth ? 'GAS_AUTH_OR_HTML_RESPONSE' : 'GAS_INVALID_RESPONSE',
        message: isHtmlAuth
          ? 'Google Apps Script ส่งหน้าเว็บ HTML/ล็อกอินกลับมาแทน JSON — กรุณาตรวจสอบว่าใช้ลิงก์ลงท้าย /exec และตั้งค่า Deploy → Who has access เป็น Anyone (ทุกคน)'
          : 'Google Apps Script ไม่ตอบกลับสถานะสำเร็จ (JSON success: true) — กรุณาตรวจสอบโค้ดและ Executions log ใน Apps Script',
      };
    }

    return {
      success: true,
      message: 'ส่งรหัส OTP ผ่าน Google Apps Script เรียบร้อยแล้ว',
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อไปยัง Google Apps Script',
    };
  }
}

/**
 * ส่งอีเมลรหัส OTP ผ่าน Resend API (Fallback)
 */
async function sendOtpEmailWithResend({ apiKey, toEmail, otpCode, userName, fromEmail }) {
  if (!apiKey || apiKey.trim() === '' || apiKey === 're_your_api_key_here') {
    return {
      success: false,
      error: 'RESEND_API_KEY_NOT_CONFIGURED',
      message: 'ยังไม่ได้ระบุ RESEND_API_KEY ในระบบ',
    };
  }

  const sender = fromEmail && fromEmail.trim() ? fromEmail.trim() : 'SmartLeave <onboarding@resend.dev>';
  const greeting = userName ? `เรียน คุณ${escapeHtmlWorker(userName)}` : 'เรียน ผู้ใช้งานระบบ SmartLeave';

  const htmlContent = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>รหัสยืนยัน OTP สำหรับกู้คืนรหัสผ่าน</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05); border: 1px solid #e2e8f0;">
          <tr>
            <td style="background: linear-gradient(135deg, #0F3D24 0%, #155A32 100%); padding: 36px 32px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">SmartLeave</h1>
              <p style="margin: 6px 0 0 0; color: #a7f3d0; font-size: 13px; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 36px 32px;">
              <h2 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #0f172a; text-align: center;">
                รหัสยืนยัน OTP สำหรับกู้คืนรหัสผ่าน
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569; text-align: center;">
                ${greeting} มีการร้องขอตั้งรหัสผ่านใหม่สำหรับบัญชีระบบ SmartLeave ของท่าน กรุณานำรหัสยืนยันตัวตน 6 หลักด้านล่างนี้ไปกรอกในระบบ
              </p>
              
              <div style="background: #f0fdf4; border: 2px dashed #16a34a; border-radius: 16px; padding: 24px; text-align: center; margin: 28px 0;">
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: 800; letter-spacing: 10px; color: #155A32; display: inline-block;">
                  ${escapeHtmlWorker(otpCode)}
                </span>
                <p style="margin: 12px 0 0 0; font-size: 12px; color: #15803d; font-weight: 600;">
                  ⏱️ รหัสนี้มีอายุการใช้งาน 5 นาที
                </p>
              </div>

              <div style="background-color: #f8fafc; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 8px; margin: 20px 0;">
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748b;">
                  🔒 <strong>คำเตือนความปลอดภัย:</strong> โปรดอย่าเปิดเผยรหัส OTP นี้แก่ผู้อื่น เจ้าหน้าที่สำนักงานสหกรณ์จะไม่มีการสอบถามรหัสนี้จากท่านในทุกกรณี หากท่านไม่ได้ทำรายการนี้ โปรดติดต่อผู้ดูแลระบบทันที
                </p>
              </div>

              <p style="margin: 28px 0 0 0; font-size: 13px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 20px;">
                อีเมลนี้เป็นระบบอัตโนมัติ กรุณาอย่าตอบกลับ
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: sender,
        to: [toEmail],
        subject: `[SmartLeave] รหัสยืนยัน OTP: ${otpCode} สำหรับกู้คืนรหัสผ่าน`,
        html: htmlContent,
        text: `รหัส OTP สำหรับกู้คืนรหัสผ่าน SmartLeave ของคุณคือ ${otpCode} (มีอายุ 5 นาที)`,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        success: false,
        error: data.message || `Resend API Error: ${response.status}`,
      };
    }

    return {
      success: true,
      data,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Network error while calling Resend API',
    };
  }
}

/**
 * ส่งอีเมล OTP โดยเลือกระหว่าง Google Apps Script (ลำดับแรก) หรือ Resend (สำรอง)
 */
async function sendOtpEmail({ scriptUrl, apiKey, toEmail, otpCode, userName, fromEmail }) {
  if (scriptUrl && scriptUrl.trim()) {
    return await sendOtpEmailWithGoogleScript({ scriptUrl, toEmail, otpCode, userName });
  }
  if (apiKey && apiKey.trim() && apiKey !== 're_your_api_key_here') {
    return await sendOtpEmailWithResend({ apiKey, toEmail, otpCode, userName, fromEmail });
  }
  return {
    success: false,
    error: 'EMAIL_SERVICE_NOT_CONFIGURED',
    message: 'ยังไม่ได้ระบุ GOOGLE_SCRIPT_URL หรือ RESEND_API_KEY ในระบบ',
  };
}

/**
 * ฟังก์ชันกลางสำหรับส่งอีเมลแจ้งเตือนทุกประเภทของ SmartLeave ผ่าน Google Apps Script หรือ Resend API
 */
async function sendSmartLeaveEmail({ env, toEmail, toName, subject, htmlContent, textContent }) {
  if (!toEmail || typeof toEmail !== 'string' || !toEmail.includes('@')) {
    return { success: false, error: 'INVALID_TO_EMAIL' };
  }

  const cleanEmail = toEmail.trim().toLowerCase();

  // ดึงค่า GOOGLE_SCRIPT_URL และ RESEND_API_KEY จาก env หรือ system_settings
  let scriptUrl = env.GOOGLE_SCRIPT_URL || '';
  let resendApiKey = env.RESEND_API_KEY || '';

  try {
    const settingRows = await env.DB.prepare(
      "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('google_script_url', 'resend_api_key')"
    ).all().catch(() => ({ results: [] }));
    for (const row of (settingRows?.results || [])) {
      if (row.setting_key === 'google_script_url' && row.setting_value) {
        scriptUrl = row.setting_value;
      }
      if (row.setting_key === 'resend_api_key' && row.setting_value) {
        resendApiKey = row.setting_value;
      }
    }
  } catch (err) { }

  if (!scriptUrl && !resendApiKey) {
    console.warn('[sendSmartLeaveEmail] ยังไม่ได้ตั้งค่า GOOGLE_SCRIPT_URL หรือ RESEND_API_KEY');
    return { success: false, error: 'EMAIL_SERVICE_NOT_CONFIGURED' };
  }

  // ส่งผ่าน Google Apps Script (ลำดับแรก - ส่งฟรีทุกอีเมล)
  if (scriptUrl && scriptUrl.trim()) {
    try {
      const response = await fetch(scriptUrl.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: cleanEmail,
          subject,
          html: htmlContent,
          text: textContent || subject,
          type: 'leave_notification',
        }),
        redirect: 'follow',
      });
      const respText = await response.text();
      let respJson = null;
      try { respJson = JSON.parse(respText); } catch (e) { }
      if (!response.ok) {
        console.error('[sendSmartLeaveEmail GAS HTTP error]:', response.status);
      } else if (respJson && respJson.success === true) {
        return { success: true, provider: 'google_script' };
      } else if (respJson && respJson.success === false) {
        console.error('[sendSmartLeaveEmail GAS returned error]:', respJson.error);
      } else {
        const isHtmlAuth = /accounts\.google\.com|ServiceLogin|<html/i.test(respText);
        console.error(
          '[sendSmartLeaveEmail GAS invalid response]:',
          isHtmlAuth ? 'HTML/Login redirect (check /exec URL and Who has access = Anyone)' : respText.slice(0, 200)
        );
      }
    } catch (err) {
      console.error('[sendSmartLeaveEmail GAS fetch error]:', err?.message);
    }
  }

  // ส่งผ่าน Resend API (สำรอง)
  if (resendApiKey && resendApiKey.trim() && resendApiKey !== 're_your_api_key_here') {
    try {
      const fromEmail = env.RESEND_FROM_EMAIL || 'SmartLeave <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendApiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [cleanEmail],
          subject,
          html: htmlContent,
          text: textContent || subject,
        }),
      });
      if (res.ok) {
        return { success: true, provider: 'resend' };
      } else {
        const errData = await res.json().catch(() => ({}));
        console.error('[sendSmartLeaveEmail Resend returned error]:', errData);
      }
    } catch (err) {
      console.error('[sendSmartLeaveEmail Resend fetch error]:', err?.message);
    }
  }

  return { success: false, error: 'SEND_FAILED' };
}

// -----------------------------------------------------------------------------
// HTML Email Templates (Branded with SmartLeave & สำนักงานสหกรณ์จังหวัดขอนแก่น)
// -----------------------------------------------------------------------------

function getNewLeaveAdminEmailHtml({ reqNo, requesterName, typeName, dateRangeText, totalDays, reason, substituteName, submitDateTime, actionUrl }) {
  const safeReqNo = escapeHtmlWorker(reqNo);
  const safeRequesterName = escapeHtmlWorker(requesterName);
  const safeTypeName = escapeHtmlWorker(typeName);
  const safeDateRangeText = escapeHtmlWorker(dateRangeText);
  const safeTotalDays = escapeHtmlWorker(totalDays);
  const safeReason = escapeHtmlWorker(reason);
  const safeSubstituteName = escapeHtmlWorker(substituteName);
  const safeSubmitDateTime = escapeHtmlWorker(submitDateTime);
  const safeActionUrl = escapeHtmlWorker(actionUrl);
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>มีคำขอลาใหม่รอการตรวจสอบ</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06); border: 1px solid #e2e8f0;">
          <tr>
            <td style="background: linear-gradient(135deg, #0F3D24 0%, #155A32 100%); padding: 28px 24px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">SmartLeave</h1>
              <p style="margin: 4px 0 0 0; color: #a7f3d0; font-size: 13px; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px 24px;">
              <div style="display: inline-block; background-color: #fef3c7; color: #92400e; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 9999px; margin-bottom: 16px;">
                🔔 มีคำขอลาใหม่เข้าสู่ระบบ
              </div>
              <h2 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 700; color: #0f172a;">
                เรียน ผู้ดูแลระบบ / ผู้อนุมัติ
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569;">
                มีคำขอลางานใหม่ยื่นเข้ามาในระบบ SmartLeave รอให้ท่านพิจารณาตรวจสอบรายละเอียดดังนี้:
              </p>

              <table role="presentation" width="100%" style="background-color: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; margin-bottom: 24px; border-collapse: separate; border-spacing: 0;">
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; width: 35%; border-bottom: 1px solid #e2e8f0;">เลขที่คำขอ</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeReqNo}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ผู้ยื่นคำขอ</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeRequesterName}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ประเภทการลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #15803d; border-bottom: 1px solid #e2e8f0;">${safeTypeName}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ช่วงวันที่ลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeDateRangeText}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">จำนวนวันลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeTotalDays} วัน</td>
                </tr>
                ${reason ? `<tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">เหตุผลการลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #334155; border-bottom: 1px solid #e2e8f0;">${safeReason}</td>
                </tr>` : ''}
                ${substituteName ? `<tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ผู้ปฏิบัติงานแทน</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #334155; border-bottom: 1px solid #e2e8f0;">${safeSubstituteName}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b;">วันที่ยื่นคำขอ</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #475569;">${safeSubmitDateTime}</td>
                </tr>
              </table>

              <div style="text-align: center; margin: 28px 0 16px 0;">
                <a href="${safeActionUrl}" target="_blank" style="display: inline-block; background-color: #15803d; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 28px; border-radius: 10px; box-shadow: 0 4px 6px rgba(21, 128, 61, 0.2);">
                  เข้าสู่ระบบเพื่อพิจารณาคำขอลา &rarr;
                </a>
              </div>

              <p style="margin: 24px 0 0 0; font-size: 12px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 16px;">
                อีเมลแจ้งเตือนอัตโนมัติจากระบบ SmartLeave สำนักงานสหกรณ์จังหวัดขอนแก่น
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function getApprovedEmailHtml({ userName, reqNo, typeName, dateRangeText, totalDays, remark, decisionDateTime, actionUrl }) {
  const safeUserName = escapeHtmlWorker(userName);
  const safeReqNo = escapeHtmlWorker(reqNo);
  const safeTypeName = escapeHtmlWorker(typeName);
  const safeDateRangeText = escapeHtmlWorker(dateRangeText);
  const safeTotalDays = escapeHtmlWorker(totalDays);
  const safeRemark = escapeHtmlWorker(remark);
  const safeDecisionDateTime = escapeHtmlWorker(decisionDateTime);
  const safeActionUrl = escapeHtmlWorker(actionUrl);
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>คำขอลาได้รับการอนุมัติ</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06); border: 1px solid #e2e8f0;">
          <tr>
            <td style="background: linear-gradient(135deg, #0F3D24 0%, #155A32 100%); padding: 28px 24px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">SmartLeave</h1>
              <p style="margin: 4px 0 0 0; color: #a7f3d0; font-size: 13px; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px 24px;">
              <div style="display: inline-block; background-color: #dcfce7; color: #166534; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 9999px; margin-bottom: 16px;">
                ✅ ได้รับการอนุมัติเรียบร้อยแล้ว
              </div>
              <h2 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 700; color: #0f172a;">
                เรียน คุณ${safeUserName}
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569;">
                คำขอลาของท่านได้รับการ <strong style="color: #15803d;">อนุมัติ</strong> เรียบร้อยแล้ว โดยมีรายละเอียดดังนี้:
              </p>

              <table role="presentation" width="100%" style="background-color: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; margin-bottom: 24px; border-collapse: separate; border-spacing: 0;">
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; width: 35%; border-bottom: 1px solid #e2e8f0;">เลขที่คำขอ</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeReqNo}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ประเภทการลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #15803d; border-bottom: 1px solid #e2e8f0;">${safeTypeName}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ช่วงวันที่ลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeDateRangeText}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">จำนวนวันลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeTotalDays} วัน</td>
                </tr>
                ${remark ? `<tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ความเห็นผู้อนุมัติ</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #334155; border-bottom: 1px solid #e2e8f0;">${safeRemark}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b;">วันที่พิจารณา</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #475569;">${safeDecisionDateTime}</td>
                </tr>
              </table>

              <div style="text-align: center; margin: 28px 0 16px 0;">
                <a href="${safeActionUrl}" target="_blank" style="display: inline-block; background-color: #15803d; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 28px; border-radius: 10px; box-shadow: 0 4px 6px rgba(21, 128, 61, 0.2);">
                  ดูรายละเอียดประวัติการลา &rarr;
                </a>
              </div>

              <p style="margin: 24px 0 0 0; font-size: 12px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 16px;">
                อีเมลแจ้งเตือนอัตโนมัติจากระบบ SmartLeave สำนักงานสหกรณ์จังหวัดขอนแก่น
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function getRejectedEmailHtml({ userName, reqNo, typeName, dateRangeText, totalDays, reasonText, decisionDateTime, actionUrl }) {
  const safeUserName = escapeHtmlWorker(userName);
  const safeReqNo = escapeHtmlWorker(reqNo);
  const safeTypeName = escapeHtmlWorker(typeName);
  const safeDateRangeText = escapeHtmlWorker(dateRangeText);
  const safeTotalDays = escapeHtmlWorker(totalDays);
  const safeReasonText = escapeHtmlWorker(reasonText);
  const safeDecisionDateTime = escapeHtmlWorker(decisionDateTime);
  const safeActionUrl = escapeHtmlWorker(actionUrl);
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>คำขอลาไม่ได้รับการอนุมัติ</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06); border: 1px solid #e2e8f0;">
          <tr>
            <td style="background: linear-gradient(135deg, #991b1b 0%, #b91c1c 100%); padding: 28px 24px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">SmartLeave</h1>
              <p style="margin: 4px 0 0 0; color: #fecaca; font-size: 13px; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px 24px;">
              <div style="display: inline-block; background-color: #fee2e2; color: #991b1b; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 9999px; margin-bottom: 16px;">
                ❌ ไม่ได้รับการอนุมัติ
              </div>
              <h2 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 700; color: #0f172a;">
                เรียน คุณ${safeUserName}
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569;">
                คำขอลาของท่าน <strong style="color: #dc2626;">ไม่ได้รับการอนุมัติ</strong> โดยมีรายละเอียดดังต่อไปนี้:
              </p>

              <table role="presentation" width="100%" style="background-color: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; margin-bottom: 24px; border-collapse: separate; border-spacing: 0;">
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; width: 35%; border-bottom: 1px solid #e2e8f0;">เลขที่คำขอ</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeReqNo}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ประเภทการลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #334155; border-bottom: 1px solid #e2e8f0;">${safeTypeName}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">ช่วงวันที่ลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeDateRangeText}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b; border-bottom: 1px solid #e2e8f0;">จำนวนวันลา</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeTotalDays} วัน</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #b91c1c; font-weight: 600; border-bottom: 1px solid #e2e8f0;">เหตุผลที่ไม่อนุมัติ</td>
                  <td style="padding: 12px 16px; font-size: 13px; font-weight: 600; color: #b91c1c; background-color: #fef2f2; border-bottom: 1px solid #e2e8f0;">${safeReasonText}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 13px; color: #64748b;">วันที่พิจารณา</td>
                  <td style="padding: 12px 16px; font-size: 13px; color: #475569;">${safeDecisionDateTime}</td>
                </tr>
              </table>

              <div style="text-align: center; margin: 28px 0 16px 0;">
                <a href="${safeActionUrl}" target="_blank" style="display: inline-block; background-color: #475569; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 28px; border-radius: 10px;">
                  เข้าสู่ระบบ SmartLeave &rarr;
                </a>
              </div>

              <p style="margin: 24px 0 0 0; font-size: 12px; color: #94a3b8; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 16px;">
                หากมีข้อสงสัยเกี่ยวกับผลการพิจารณา กรุณาติดต่อผู้บังคับบัญชาหรือผู้ดูแลระบบ<br/>
                อีเมลแจ้งเตือนอัตโนมัติจากระบบ SmartLeave สำนักงานสหกรณ์จังหวัดขอนแก่น
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// -----------------------------------------------------------------------------
// Notification Dispatchers (Admin & User)
// -----------------------------------------------------------------------------

/**
 * ส่งอีเมลแจ้งเตือนไปยัง Admin และ ผู้อนุมัติ เมื่อมีคำขอลาใหม่เข้าสู่ระบบ
 */
async function notifyAdminNewLeaveRequestEmail({ env, reqInfo, requester, baseUrl }) {
  if (!env || !reqInfo) return;

  try {
    // 1. ดึงอีเมลผู้ดูแลระบบ (Admin: role_id = 1) และผู้อนุมัติ (Approver: role_id = 3) ที่เปิดใช้งาน
    const adminRows = await env.DB.prepare(
      "SELECT email, prefix, first_name, last_name, english_name FROM users WHERE (role_id = 1 OR role_id = 3) AND is_active = 1 AND email IS NOT NULL AND email LIKE '%@%'"
    ).all().catch(() => ({ results: [] }));

    const adminEmails = new Set();
    for (const row of (adminRows?.results || [])) {
      if (row.email && row.email.includes('@')) {
        adminEmails.add(row.email.trim().toLowerCase());
      }
    }

    // 2. ตรวจสอบอีเมล admin เพิ่มเติมจาก system_settings (ถ้ามี)
    try {
      const extraSetting = await env.DB.prepare(
        "SELECT setting_value FROM system_settings WHERE setting_key = 'admin_notification_email'"
      ).first().catch(() => null);
      if (extraSetting && extraSetting.setting_value) {
        extraSetting.setting_value.split(',').forEach((em) => {
          const clean = em.trim().toLowerCase();
          if (clean.includes('@')) adminEmails.add(clean);
        });
      }
    } catch (e) { }

    if (adminEmails.size === 0) {
      console.log('[notifyAdminNewLeaveRequestEmail] ไม่พบบัญชีอีเมล Admin/Approver ที่เปิดใช้งาน');
      return;
    }

    const reqNo = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
    const requesterName = requester?.name || 'เจ้าหน้าที่';
    const typeName = reqInfo.type_name || 'การลา';
    const totalDays = Number(reqInfo.total_days || 1);
    const dateRangeText = formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, totalDays);
    const submitDateTime = formatThaiDateTimeBE(new Date());
    const actionUrl = baseUrl ? `${baseUrl}/approver` : 'https://smartleave.pages.dev';

    const subject = `[SmartLeave] มีคำขอลาใหม่: ${reqNo} จาก ${requesterName} (${typeName})`;
    const htmlContent = getNewLeaveAdminEmailHtml({
      reqNo,
      requesterName,
      typeName,
      dateRangeText,
      totalDays,
      reason: reqInfo.reason,
      substituteName: reqInfo.substitute_name,
      submitDateTime,
      actionUrl,
    });
    const textContent = `มีคำขอลาใหม่รอการตรวจสอบ: ${reqNo}\nผู้ยื่นคำขอ: ${requesterName}\nประเภท: ${typeName}\nช่วงวันที่: ${dateRangeText} (${totalDays} วัน)\nเหตุผล: ${reqInfo.reason || '-'}\nเข้าสู่ระบบเพื่อพิจารณา: ${actionUrl}`;

    for (const toEmail of adminEmails) {
      await sendSmartLeaveEmail({
        env,
        toEmail,
        toName: 'ผู้ดูแลระบบ',
        subject,
        htmlContent,
        textContent,
      }).catch((err) => console.error(`[notifyAdminNewLeaveRequestEmail -> ${toEmail} Error]:`, err?.message));
    }
  } catch (err) {
    console.error('[notifyAdminNewLeaveRequestEmail Error]:', err?.message);
  }
}

/**
 * ส่งอีเมลแจ้งเตือนไปยัง User เมื่อคำขอลาได้รับการ "อนุมัติ" หรือ "ไม่อนุมัติ"
 */
async function notifyUserLeaveDecisionEmail({ env, reqInfo, displayStatus, remark, baseUrl }) {
  if (!env || !reqInfo || !reqInfo.user_id) return;
  // ส่งเฉพาะกรณี "อนุมัติ" หรือ "ไม่อนุมัติ" ตามคำขอของผู้ใช้
  if (displayStatus !== 'อนุมัติ' && displayStatus !== 'ไม่อนุมัติ') return;

  try {
    const user = await env.DB.prepare(
      'SELECT email, prefix, first_name, last_name, english_name FROM users WHERE user_id = ?'
    ).bind(reqInfo.user_id).first().catch(() => null);

    if (!user || !user.email || !user.email.includes('@')) {
      console.log(`[notifyUserLeaveDecisionEmail] ผู้ใช้งาน user_id #${reqInfo.user_id} ไม่มีอีเมลในระบบ`);
      return;
    }

    const userName = `${user.prefix || ''}${user.first_name || ''} ${user.last_name || ''}`.trim() || user.english_name || 'ผู้ใช้งาน';
    const reqNo = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
    let typeName = reqInfo.type_name || '';
    if (!typeName && reqInfo.leave_type_id) {
      const lt = await env.DB.prepare('SELECT name_th FROM leave_types WHERE leave_type_id = ?').bind(reqInfo.leave_type_id).first().catch(() => null);
      if (lt?.name_th) typeName = lt.name_th;
    }
    if (!typeName) typeName = 'การลา';

    const totalDays = Number(reqInfo.total_days || 1);
    const dateRangeText = formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, totalDays);
    const decisionDateTime = formatThaiDateTimeBE(new Date());
    const actionUrl = baseUrl ? `${baseUrl}/history` : 'https://smartleave.pages.dev';

    const isApproved = displayStatus === 'อนุมัติ';
    const subject = isApproved
      ? `[SmartLeave] คำขอลา ${reqNo} ได้รับการอนุมัติแล้ว`
      : `[SmartLeave] คำขอลา ${reqNo} ไม่ได้รับการอนุมัติ`;

    const cleanRemark = typeof remark === 'string' ? remark.trim() : (reqInfo.rejection_reason || '');

    const htmlContent = isApproved
      ? getApprovedEmailHtml({ userName, reqNo, typeName, dateRangeText, totalDays, remark: cleanRemark, decisionDateTime, actionUrl })
      : getRejectedEmailHtml({ userName, reqNo, typeName, dateRangeText, totalDays, reasonText: cleanRemark || 'ติดภารกิจราชการเร่งด่วน', decisionDateTime, actionUrl });

    const textContent = isApproved
      ? `เรียน คุณ${userName}\nคำขอลา ${reqNo} (${typeName}) วันที่ ${dateRangeText} (${totalDays} วัน) ได้รับการอนุมัติเรียบร้อยแล้ว\nตรวจสอบรายละเอียดได้ที่: ${actionUrl}`
      : `เรียน คุณ${userName}\nคำขอลา ${reqNo} (${typeName}) วันที่ ${dateRangeText} (${totalDays} วัน) ไม่ได้รับการอนุมัติ\nเหตุผล: ${cleanRemark || 'ไม่ระบุ'}\nเข้าสู่ระบบ SmartLeave: ${actionUrl}`;

    await sendSmartLeaveEmail({
      env,
      toEmail: user.email.trim(),
      toName: userName,
      subject,
      htmlContent,
      textContent,
    });
  } catch (err) {
    console.error('[notifyUserLeaveDecisionEmail Error]:', err?.message);
  }
}

async function autoMigrateDatabase(db) {
  // สร้างตารางโครงสร้างพื้นฐานทั้งหมด (Core Master Tables) หากยังไม่มี
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS departments (
      department_id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      name_en TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS roles (
      role_id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      description TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      prefix TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      prefix_en TEXT,
      first_name_en TEXT,
      last_name_en TEXT,
      english_name TEXT,
      gender TEXT DEFAULT 'หญิง',
      employment_type TEXT DEFAULT 'ข้าราชการ',
      hire_date TEXT,
      years_of_service REAL DEFAULT 0,
      phone TEXT DEFAULT '081-234-5678',
      department_id INTEGER,
      role_id INTEGER NOT NULL DEFAULT 4,
      position TEXT,
      avatar_url TEXT,
      is_active INTEGER DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS leave_types (
      leave_type_id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_th TEXT NOT NULL,
      name_en TEXT,
      default_days_per_year REAL NOT NULL DEFAULT 0.0,
      is_paid INTEGER DEFAULT 1,
      requires_attachment INTEGER DEFAULT 0,
      min_days_notice INTEGER DEFAULT 0,
      color_hex TEXT DEFAULT '#16a34a',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS employee_leave_quotas (
      quota_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      leave_type_id INTEGER NOT NULL,
      fiscal_year INTEGER NOT NULL,
      total_quota REAL NOT NULL,
      carry_over_days REAL DEFAULT 0.0,
      used_days REAL DEFAULT 0.0,
      pending_days REAL DEFAULT 0.0,
      remaining_days REAL NOT NULL,
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(user_id, leave_type_id, fiscal_year)
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS leave_requests (
      request_id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_no TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      leave_type_id INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      total_days REAL NOT NULL,
      reason TEXT NOT NULL,
      contact_address TEXT,
      contact_phone TEXT,
      attachment_url TEXT,
      attachment_name TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
      review_stage TEXT DEFAULT 'not_submitted',
      approver_id INTEGER,
      approved_at TEXT,
      rejection_reason TEXT,
      substitute_user_id INTEGER,
      substitute_name TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours')),
      updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS notifications (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT DEFAULT 'info',
      link_url TEXT,
      is_read INTEGER DEFAULT 0,
      target_role TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS hire_date_change_requests (
      request_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      employee_code TEXT,
      employee_name TEXT NOT NULL,
      department TEXT,
      position TEXT,
      employment_type TEXT,
      old_hire_date TEXT,
      requested_hire_date TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      admin_remark TEXT,
      decided_by INTEGER,
      decided_at TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS announcements (
      announcement_id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      badge TEXT DEFAULT 'ทั่วไป',
      is_pinned INTEGER DEFAULT 0,
      created_by INTEGER,
      expires_at TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS pdpa_consents (
      consent_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_email TEXT,
      policy_id INTEGER DEFAULT 1,
      consent_type TEXT DEFAULT 'GENERAL_TERMS',
      is_granted INTEGER DEFAULT 1,
      granted_at TEXT DEFAULT (datetime('now', '+7 hours')),
      accepted_at TEXT DEFAULT (datetime('now', '+7 hours')),
      revoked_at TEXT,
      policy_version TEXT DEFAULT '1.0',
      ip_address TEXT,
      user_agent TEXT
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS pdpa_audit_logs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      policy_version TEXT DEFAULT 'v1.0',
      details TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS password_reset_otps (
      otp_id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      otp_code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      is_used INTEGER DEFAULT 0,
      attempts INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });

  await db.prepare(`
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
  `).run().catch(() => { });

  await ensureTrashTable(db);
  await ensureD1UsageTable(db);

  for (const [table, specs] of Object.entries(SCHEMA_COLUMNS)) {
    await ensureTableColumns(db, table, specs);
  }

  // ทำความสะอาด first_name ในกรณีที่มี prefix ปะปนอยู่ (แก้ไขปัญหาชื่อซ้ำซ้อน เช่น 'นายนาย...' หรือ 'ร้อยเอกร้อยเอก...')
  try {
    const usersWithPrefixInName = await db.prepare("SELECT user_id, prefix, first_name, gender FROM users WHERE first_name IS NOT NULL AND first_name != ''").all();
    const thaiPrefixes = [
      'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
      'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
      'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
    ];
    for (const u of (usersWithPrefixInName.results || [])) {
      let changed = false;
      let fn = (u.first_name || '').trim();
      let pfx = (u.prefix || '').trim();
      if (pfx && fn.startsWith(pfx)) {
        while (fn.startsWith(pfx)) {
          fn = fn.slice(pfx.length).trim();
        }
        changed = true;
      }
      for (const p of thaiPrefixes) {
        if (fn.startsWith(p)) {
          if (!pfx) pfx = p;
          fn = fn.slice(p.length).trim();
          changed = true;
        }
      }
      if (changed) {
        await db.prepare("UPDATE users SET prefix = ?, first_name = ? WHERE user_id = ?")
          .bind(pfx, fn, u.user_id).run().catch(() => { });
      }
    }
  } catch (cleanNameErr) { }

  // แยกชื่อภาษาอังกฤษเป็น prefix_en, first_name_en, last_name_en อัตโนมัติสำหรับแถวเดิมที่ยังไม่ได้แยก
  try {
    const existingUsers = await db.prepare("SELECT user_id, english_name, gender, prefix FROM users WHERE (first_name_en IS NULL OR first_name_en = '') AND english_name IS NOT NULL AND english_name != ''").all();
    for (const u of (existingUsers.results || [])) {
      const parsed = parseEnglishName(u.english_name, u.gender, u.prefix);
      await db.prepare("UPDATE users SET prefix_en = ?, first_name_en = ?, last_name_en = ? WHERE user_id = ?")
        .bind(parsed.prefixEn || '', parsed.firstNameEn || '', parsed.lastNameEn || '', u.user_id).run().catch(() => { });
    }
  } catch (migErr) { }

  // อัปเดต review_stage ให้คำขอลาเดิมที่มีอยู่แล้วในฐานข้อมูล (รวมกรณี ALTER TABLE ... DEFAULT 'not_submitted')
  try {
    await db.prepare("UPDATE leave_requests SET review_stage = 'approved' WHERE status IN ('approved', 'อนุมัติ') AND COALESCE(review_stage, '') != 'approved'").run().catch(() => { });
    await db.prepare("UPDATE leave_requests SET review_stage = 'rejected' WHERE status IN ('rejected', 'ไม่อนุมัติ') AND COALESCE(review_stage, '') != 'rejected'").run().catch(() => { });
    await db.prepare("UPDATE leave_requests SET review_stage = 'cancelled' WHERE status IN ('cancelled', 'ยกเลิก', 'ยกเลิกการลา', 'ยกเลิกวันลา') AND COALESCE(review_stage, '') != 'cancelled'").run().catch(() => { });
    await db.prepare("UPDATE leave_requests SET review_stage = 'checking' WHERE status IN ('อยู่ระหว่างตรวจสอบ', 'รออนุมัติ') AND COALESCE(review_stage, '') != 'checking'").run().catch(() => { });
    await db.prepare("UPDATE leave_requests SET review_stage = 'not_submitted' WHERE review_stage IS NULL OR review_stage = ''").run().catch(() => { });
  } catch (stageMigErr) { }

  // ปรับปรุงโควตาวันลาและประเภทการลาให้ตรงตามระเบียบใหม่ (รันครั้งเดียวเท่านั้น เพื่อไม่ให้เขียนทับค่าที่ Admin กำหนดเองภายหลัง)
  try {
    await db.prepare("UPDATE leave_types SET default_days_per_year = 60.00 WHERE code = 'sick'").run().catch(() => { });
    await db.prepare("UPDATE leave_types SET default_days_per_year = 45.00 WHERE code = 'personal'").run().catch(() => { });
    await db.prepare("UPDATE leave_types SET name_th = 'ลาพักผ่อน (ประจำปี)' WHERE code = 'vacation' AND name_th LIKE '%พักร้อน%'").run().catch(() => { });

    const quotaMigDone = await db.prepare(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'quota_rules_migrated_v1' LIMIT 1"
    ).first().catch(() => null);
    if (!quotaMigDone) {
      await db.prepare(`
        UPDATE employee_leave_quotas
        SET total_quota = 60.0, remaining_days = MAX(0.0, 60.0 - used_days)
        WHERE leave_type_id = 2 AND total_quota = 30.0
          AND user_id IN (SELECT user_id FROM users WHERE employment_type IN ('ข้าราชการ', 'ลูกจ้างประจำ') OR employment_type IS NULL)
      `).run().catch(() => { });

      await db.prepare(`
        UPDATE employee_leave_quotas
        SET total_quota = 45.0, remaining_days = MAX(0.0, 45.0 - used_days)
        WHERE leave_type_id = 3 AND (total_quota = 15.0 OR total_quota = 10.0)
          AND user_id IN (SELECT user_id FROM users WHERE employment_type IN ('ข้าราชการ', 'ลูกจ้างประจำ') OR employment_type IS NULL)
      `).run().catch(() => { });

      await db.prepare(`
        UPDATE employee_leave_quotas
        SET total_quota = 10.0, remaining_days = MAX(0.0, 10.0 - used_days)
        WHERE leave_type_id = 3 AND user_id IN (SELECT user_id FROM users WHERE employment_type = 'พนักงานราชการ')
      `).run().catch(() => { });

      await db.prepare(`
        UPDATE employee_leave_quotas
        SET total_quota = 999.0, remaining_days = 999.0
        WHERE leave_type_id = 2 AND user_id IN (SELECT user_id FROM users WHERE employment_type = 'พนักงานราชการ')
      `).run().catch(() => { });

      await db.prepare(`
        UPDATE employee_leave_quotas
        SET total_quota = 30.0, remaining_days = MAX(0.0, 30.0 - used_days)
        WHERE leave_type_id = 1 AND total_quota = 20.0
          AND user_id IN (
            SELECT user_id FROM users
            WHERE (employment_type IN ('ข้าราชการ', 'ลูกจ้างประจำ') OR employment_type IS NULL)
              AND COALESCE(years_of_service, 0) >= 10
          )
      `).run().catch(() => { });

      await db.prepare(
        "INSERT OR REPLACE INTO system_settings (setting_key, setting_value, updated_at) VALUES ('quota_rules_migrated_v1', '1', datetime('now', 'localtime'))"
      ).run().catch(() => { });
    }
  } catch (quotaMigErr) { }
}

// -------------------------------------------------------------
// SEED DATA: ข้อมูลตั้งต้น 14 แผนกสหกรณ์, สิทธิ์ และผู้ดูแลระบบหลักใน D1
// -------------------------------------------------------------
const MASTER_LEAVE_TYPES = [
  { id: 1, code: 'vacation', nameTh: 'ลาพักผ่อน (ประจำปี)', nameEn: 'Annual Vacation Leave', defaultDays: 10.0, isPaid: 1, reqAttach: 0, minNotice: 3, color: '#155A32' },
  { id: 2, code: 'sick', nameTh: 'ลาป่วย', nameEn: 'Sick Leave', defaultDays: 60.0, isPaid: 1, reqAttach: 1, minNotice: 0, color: '#ef4444' },
  { id: 3, code: 'personal', nameTh: 'ลากิจส่วนตัว', nameEn: 'Personal Business Leave', defaultDays: 45.0, isPaid: 1, reqAttach: 0, minNotice: 1, color: '#0d9488' },
  { id: 4, code: 'maternity', nameTh: 'ลาคลอดบุตร', nameEn: 'Maternity Leave', defaultDays: 90.0, isPaid: 1, reqAttach: 1, minNotice: 15, color: '#ec4899' },
  { id: 5, code: 'ordination', nameTh: 'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์', nameEn: 'Religious / Ordination / Hajj Leave', defaultDays: 120.0, isPaid: 1, reqAttach: 1, minNotice: 30, color: '#8b5cf6' },
  { id: 6, code: 'military', nameTh: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล', nameEn: 'Military Service Leave', defaultDays: 7.0, isPaid: 1, reqAttach: 1, minNotice: 15, color: '#64748b' },
  { id: 7, code: 'paternity', nameTh: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร', nameEn: 'Paternity Leave', defaultDays: 15.0, isPaid: 1, reqAttach: 1, minNotice: 0, color: '#0ea5e9' },
  { id: 8, code: 'study', nameTh: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน', nameEn: 'Study / Training Leave', defaultDays: 1460.0, isPaid: 1, reqAttach: 1, minNotice: 30, color: '#7c3aed' },
  { id: 9, code: 'international', nameTh: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ', nameEn: 'International Organization Leave', defaultDays: 1460.0, isPaid: 1, reqAttach: 1, minNotice: 30, color: '#2563eb' },
  { id: 10, code: 'spouse', nameTh: 'ลาติดตามคู่สมรส', nameEn: 'Spouse Accompanying Leave', defaultDays: 730.0, isPaid: 0, reqAttach: 1, minNotice: 30, color: '#fb7185' },
  { id: 11, code: 'rehab', nameTh: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ', nameEn: 'Vocational Rehabilitation Leave', defaultDays: 365.0, isPaid: 1, reqAttach: 1, minNotice: 0, color: '#0d9488' },
];

async function resolveOrSeedLeaveType(db, rawTypeKey) {
  const key = String(rawTypeKey || 'vacation').trim().toLowerCase();
  const normalizedKey = key === 'hajj' ? 'ordination' : key;
  let found = await db.prepare('SELECT leave_type_id, code, name_th FROM leave_types WHERE LOWER(code) = ? LIMIT 1')
    .bind(normalizedKey).first().catch(() => null);
  if (found) return found;

  const master = MASTER_LEAVE_TYPES.find((t) => t.code === normalizedKey);
  if (!master) return null;

  await db.prepare(
    'INSERT OR IGNORE INTO leave_types (leave_type_id, code, name_th, name_en, default_days_per_year, is_paid, requires_attachment, min_days_notice, color_hex) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(master.id, master.code, master.nameTh, master.nameEn, master.defaultDays, master.isPaid, master.reqAttach, master.minNotice, master.color).run().catch(() => { });

  found = await db.prepare('SELECT leave_type_id, code, name_th FROM leave_types WHERE LOWER(code) = ? LIMIT 1')
    .bind(normalizedKey).first().catch(() => null);
  return found || null;
}

async function seedMasterData(db) {
  // นำเข้า 14 แผนกสหกรณ์, สิทธิ์ และประเภทวันลาแบบ Idempotent 100%
  await db.batch([
    ...COOPERATIVE_DEPARTMENTS.map((d) =>
      db.prepare('INSERT OR IGNORE INTO departments (department_id, code, name_th, name_en) VALUES (?, ?, ?, ?)')
        .bind(d.id, d.code, d.nameTh, d.nameEn)
    ),
    db.prepare("INSERT OR IGNORE INTO roles (role_id, code, name_th, description) VALUES (1, 'SYSTEM_ADMIN', 'ผู้ดูแลระบบสูงสุด', 'จัดการโครงสร้างระบบ การตั้งค่า และผู้ใช้งานทั้งหมด')"),
    db.prepare("INSERT OR IGNORE INTO roles (role_id, code, name_th, description) VALUES (2, 'HR_ADMIN', 'ฝ่ายทรัพยากรบุคคล (HR)', 'บริหารจัดการสถิติวันลา ตรวจสอบความยินยอม PDPA และรายงาน')"),
    db.prepare("INSERT OR IGNORE INTO roles (role_id, code, name_th, description) VALUES (3, 'APPROVER', 'ผู้อำนวยการ / หัวหน้ากลุ่มงาน (ผู้อนุมัติ)', 'พิจารณาอนุมัติหรือปฏิเสธคำขอลางานของเจ้าหน้าที่ในสังกัด')"),
    db.prepare("INSERT OR IGNORE INTO roles (role_id, code, name_th, description) VALUES (4, 'EMPLOYEE', 'เจ้าหน้าที่ / นักวิชาการสหกรณ์', 'ยื่นคำขอลางาน ตรวจสอบโควตา และจัดการสิทธิ PDPA ของตนเอง')"),
    ...MASTER_LEAVE_TYPES.map((lt) =>
      db.prepare('INSERT OR IGNORE INTO leave_types (leave_type_id, code, name_th, name_en, default_days_per_year, is_paid, requires_attachment, min_days_notice, color_hex) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(lt.id, lt.code, lt.nameTh, lt.nameEn, lt.defaultDays, lt.isPaid, lt.reqAttach, lt.minNotice, lt.color)
    ),
  ]).catch(() => { });

  // ป้องกันกรณี department_id 1..5 ถูกข้อมูลตัวอย่างเดิมจองไว้ ให้เพิ่มแผนกสหกรณ์ที่ยังไม่มีครบทั้ง 14 แผนก
  for (const d of COOPERATIVE_DEPARTMENTS) {
    await resolveOrCreateDepartmentId(db, d.nameTh, d.id).catch(() => { });
  }

  // 2. นำเข้าบัญชีผู้ดูแลระบบตั้งต้น (เฉพาะกรณีที่ในระบบยังไม่มี Admin ใดๆ เลยเท่านั้น)
  // หากมีบัญชี Admin อื่นสมัครเข้ามาแล้ว บัญชีแอดมินตั้งต้นนี้จะสามารถถูกลบออกได้และไม่ถูกสร้างซ้ำ
  try {
    const existingAdmin = await db.prepare(
      "SELECT user_id FROM users WHERE (role_id = 1 OR role_id = 3) AND is_active = 1 LIMIT 1"
    ).first().catch(() => null);

    // หากไม่มีผู้ดูแลระบบ (Admin) หรือผู้อนุมัติใดๆ หลงเหลืออยู่ในระบบเลย ให้กู้คืนบัญชีผู้ดูแลระบบหลัก ADM-001 ทันที
    if (!existingAdmin) {
      const seedYear = extractFiscalYear();
      const hashedAdminPw = await hashPassword('12345678');
      await db.prepare(`
        INSERT OR IGNORE INTO users (user_id, employee_code, email, password_hash, prefix, first_name, last_name, prefix_en, first_name_en, last_name_en, english_name, gender, employment_type, phone, department_id, role_id, position, avatar_url, is_active)
        VALUES (1, 'ADM-001', 'admin@smartleave.com', ?, 'นาย', 'ผู้ดูแลระบบ', 'ส่วนกลาง', 'Mr.', 'System', 'Administrator', 'Mr. System Administrator', 'ชาย', 'ข้าราชการ', '02-000-0000', 1, 1, 'System Administrator', 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg', 1)
      `).bind(hashedAdminPw).run().catch(() => { });

      await db.batch([
        db.prepare("INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (1, 1, ?, 10.0, 0.0, 10.0)").bind(seedYear),
        db.prepare("INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (1, 2, ?, 60.0, 0.0, 60.0)").bind(seedYear),
        db.prepare("INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (1, 3, ?, 45.0, 0.0, 45.0)").bind(seedYear),
        db.prepare("INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (1, 4, ?, 0.0, 0.0, 0.0)").bind(seedYear),
      ]).catch(() => { });
    }
  } catch (seedErr) {
    console.log('[Seed Admin Note]:', seedErr.message);
  }
}

// ============================================================================
// LINE OA Group Daily Leave Summary Engine (ชื่อจริง ไม่เอาคำนำหน้า แยกประเภทลา)
// ============================================================================
const THAI_DAYS_FULL = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];
const THAI_MONTHS_FULL_WORKER = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const LINE_LEAVE_TYPE_ORDER = [
  { key: 'vacation', label: 'ลาพักผ่อน', icon: '🌿' },
  { key: 'sick', label: 'ลาป่วย', icon: '🤒' },
  { key: 'personal', label: 'ลากิจส่วนตัว', icon: '📌' },
  { key: 'maternity', label: 'ลาคลอดบุตร', icon: '👶' },
  { key: 'paternity', label: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร', icon: '👨‍👩‍👧' },
  { key: 'ordination', label: 'ลาอุปสมบท', icon: '🙏' },
  { key: 'hajj', label: 'ลาไปประกอบพิธีฮัจย์', icon: '🕌' },
  { key: 'military', label: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล', icon: '🎖️' },
  { key: 'study', label: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน', icon: '📚' },
  { key: 'international', label: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ', icon: '🌐' },
  { key: 'spouse', label: 'ลาติดตามคู่สมรส', icon: '💑' },
  { key: 'rehab', label: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ', icon: '🩺' },
];

function getThailandNowParts(now = new Date()) {
  const thMs = now.getTime() + 7 * 60 * 60 * 1000;
  const th = new Date(thMs);
  const y = th.getUTCFullYear();
  const m = String(th.getUTCMonth() + 1).padStart(2, '0');
  const d = String(th.getUTCDate()).padStart(2, '0');
  const hh = String(th.getUTCHours()).padStart(2, '0');
  const mm = String(th.getUTCMinutes()).padStart(2, '0');
  return {
    isoDate: `${y}-${m}-${d}`,
    hhmm: `${hh}:${mm}`,
    dayOfWeek: th.getUTCDay(), // 0=Sun, 6=Sat
  };
}

function formatThaiFullDateLine(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return String(isoDate || '');
  let y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10) - 1;
  const d = parseInt(m[3], 10);
  const dt = new Date(Date.UTC(y > 2400 ? y - 543 : y, mo, d));
  const dayName = THAI_DAYS_FULL[dt.getUTCDay()] || '';
  const monthName = THAI_MONTHS_FULL_WORKER[mo] || '';
  const yearBE = y < 2400 ? y + 543 : y;
  return `${dayName}ที่ ${d} ${monthName} ${yearBE}`;
}

function stripThaiPrefixForLine(firstName, lastName, fallbackName = '') {
  const prefixes = [
    'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.', 'นางสาว', 'น.ส.', 'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี',
    'พันเอก', 'พันโท', 'พันตรี', 'พล.ต.ต.', 'พ.ต.อ.', 'พ.ต.ท.', 'พ.ต.ต.',
    'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.', 'จ.ส.อ.', 'ส.ต.อ.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
  ];
  const cleanPart = (raw) => {
    let s = String(raw || '').trim();
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of prefixes) {
        if (s.startsWith(p)) {
          s = s.slice(p.length).trim();
          changed = true;
        }
      }
    }
    return s;
  };
  const fn = cleanPart(firstName);
  const ln = String(lastName || '').trim();
  if (fn || ln) {
    return `${fn} ${ln}`.replace(/\s+/g, ' ').trim();
  }
  return cleanPart(fallbackName).replace(/\s+/g, ' ').trim() || 'ไม่ระบุชื่อ';
}

function resolveLineLeaveType(typeCode, typeNameTh, reasonText) {
  const code = String(typeCode || '').trim().toLowerCase();
  const name = String(typeNameTh || '').replace(/พักร้อน/g, 'พักผ่อน').trim();
  const reason = String(reasonText || '');

  if (code === 'vacation' || name.includes('พักผ่อน')) return LINE_LEAVE_TYPE_ORDER[0];
  if (code === 'sick' || name.includes('ป่วย')) return LINE_LEAVE_TYPE_ORDER[1];
  if (code === 'personal' || name.includes('กิจ')) return LINE_LEAVE_TYPE_ORDER[2];
  if (code === 'paternity' || name.includes('ภริยา')) return LINE_LEAVE_TYPE_ORDER[4];
  if (code === 'maternity' || name.includes('คลอด')) return LINE_LEAVE_TYPE_ORDER[3];
  if (code === 'hajj' || (code === 'ordination' && reason.includes('ฮัจย์')) || (name.includes('ฮัจย์') && !name.includes('อุปสมบท'))) {
    return LINE_LEAVE_TYPE_ORDER[6];
  }
  if (code === 'ordination' || name.includes('อุปสมบท')) return LINE_LEAVE_TYPE_ORDER[5];
  if (code === 'military' || name.includes('ตรวจเลือก') || name.includes('เตรียมพล')) return LINE_LEAVE_TYPE_ORDER[7];
  if (code === 'study' || name.includes('ศึกษา') || name.includes('ฝึกอบรม')) return LINE_LEAVE_TYPE_ORDER[8];
  if (code === 'international' || name.includes('ระหว่างประเทศ')) return LINE_LEAVE_TYPE_ORDER[9];
  if (code === 'spouse' || name.includes('คู่สมรส')) return LINE_LEAVE_TYPE_ORDER[10];
  if (code === 'rehab' || name.includes('ฟื้นฟู')) return LINE_LEAVE_TYPE_ORDER[11];
  return { key: code || 'other', label: name || 'ลาอื่นๆ', icon: '📄' };
}

async function loadLineOaConfig(env) {
  const defaults = {
    channelAccessToken: env?.LINE_CHANNEL_ACCESS_TOKEN || '',
    groupId: env?.LINE_GROUP_ID || '',
    enabled: false,
    sendTime: '08:30',
    onlyApproved: false,
    skipWeekendsAndHolidays: true,
    skipIfEmpty: false,
    detectedGroups: [],
    lastSentDate: '',
    lastSentAt: '',
    lastStatus: '',
  };
  try {
    const row = await env.DB.prepare(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'line_oa_config_v1'"
    ).first().catch(() => null);
    if (row && row.setting_value) {
      const parsed = JSON.parse(row.setting_value);
      return {
        ...defaults,
        ...parsed,
        channelAccessToken: parsed.channelAccessToken || defaults.channelAccessToken,
        groupId: parsed.groupId !== undefined ? parsed.groupId : defaults.groupId,
        detectedGroups: Array.isArray(parsed.detectedGroups) ? parsed.detectedGroups : [],
      };
    }
  } catch (e) { }
  return defaults;
}

async function saveLineOaConfig(db, config) {
  await db.prepare(
    "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('line_oa_config_v1', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
  ).bind(JSON.stringify(config)).run().catch(() => { });
}

async function buildDailyLeaveSummaryForLine(db, targetIsoDate, { onlyApproved = false } = {}) {
  const { results } = await db.prepare(`
    SELECT
      lr.request_id,
      lr.user_id,
      lr.start_date,
      lr.end_date,
      lr.total_days,
      lr.status,
      lr.review_stage,
      lr.reason,
      lr.cancel_status,
      lr.cancel_dates,
      lr.cancel_start_date,
      lr.cancel_end_date,
      u.first_name,
      u.last_name,
      lt.code as type_code,
      lt.name_th as type_name
    FROM leave_requests lr
    LEFT JOIN users u ON lr.user_id = u.user_id
    JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
    WHERE lr.start_date <= ? AND lr.end_date >= ?
    ORDER BY lt.leave_type_id ASC, u.first_name ASC, u.last_name ASC
  `).bind(targetIsoDate, targetIsoDate).all().catch(() => ({ results: [] }));

  const groupsMap = new Map();
  const uniquePeople = new Set();
  const holidaySet = await loadCustomHolidaySetWorker(db);
  const isTargetOffDay = isWeekendIsoWorker(targetIsoDate) || holidaySet.has(targetIsoDate);

  for (const row of (results || [])) {
    const dbStatus = String(row.status || '').toLowerCase();
    if (dbStatus === 'rejected' || dbStatus === 'cancelled' || dbStatus === 'canceled') continue;
    if (onlyApproved && dbStatus !== 'approved') continue;
    if (isTargetOffDay && isWorkingDaysTypeWorker(row.type_code)) continue;

    // ตรวจสอบว่าวันที่ targetIsoDate ถูกยกเลิกวันลา (อนุมัติยกเลิกแล้ว) หรือไม่
    if (String(row.cancel_status || '').toLowerCase() === 'approved') {
      const cancelledList = parseCancelDatesList(row.cancel_dates, row.cancel_start_date, row.cancel_end_date);
      if (cancelledList.includes(targetIsoDate)) continue;
    }

    const typeMeta = resolveLineLeaveType(row.type_code, row.type_name, row.reason);
    const realName = stripThaiPrefixForLine(row.first_name, row.last_name, `บุคลากร #${row.user_id}`);
    const isHalfDay = Number(row.total_days) === 0.5;
    const personKey = `${row.user_id || realName}`;

    if (!groupsMap.has(typeMeta.key)) {
      groupsMap.set(typeMeta.key, {
        key: typeMeta.key,
        label: typeMeta.label,
        icon: typeMeta.icon,
        people: [],
        seenKeys: new Set(),
      });
    }
    const grp = groupsMap.get(typeMeta.key);
    if (!grp.seenKeys.has(personKey)) {
      grp.seenKeys.add(personKey);
      grp.people.push({
        userId: row.user_id,
        name: realName,
        isHalfDay,
        status: mapDbRowToDisplayStatus(row.status, row.review_stage),
      });
      uniquePeople.add(personKey);
    }
  }

  // จัดเรียงกลุ่มตามลำดับมาตรฐานประเภทการลา
  const orderIndex = new Map(LINE_LEAVE_TYPE_ORDER.map((t, idx) => [t.key, idx]));
  const groups = Array.from(groupsMap.values())
    .sort((a, b) => (orderIndex.get(a.key) ?? 99) - (orderIndex.get(b.key) ?? 99))
    .map(({ seenKeys, ...rest }) => rest);

  const dateHeading = formatThaiFullDateLine(targetIsoDate);
  const totalPeople = uniquePeople.size;

  const lines = [
    '📋 สรุปผู้ลางานประจำวัน',
    dateHeading,
    'สำนักงานสหกรณ์จังหวัดขอนแก่น',
    '────────────────',
  ];

  if (groups.length === 0) {
    lines.push('✅ วันนี้ไม่มีเจ้าหน้าที่ลางาน');
    lines.push('ปฏิบัติราชการครบทุกคน');
  } else {
    lines.push(`รวมผู้ลาทั้งหมด ${totalPeople} คน`);
    for (const grp of groups) {
      lines.push('');
      lines.push(`${grp.icon} ${grp.label} (${grp.people.length} คน)`);
      grp.people.forEach((p, idx) => {
        const suffix = p.isHalfDay ? ' (ครึ่งวัน)' : '';
        lines.push(`${idx + 1}. ${p.name}${suffix}`);
      });
    }
  }

  lines.push('────────────────');
  lines.push('ระบบจัดการวันลา SmartLeave');

  return {
    date: targetIsoDate,
    dateHeading,
    totalPeople,
    groups,
    message: lines.join('\n'),
  };
}

async function pushLineOaMessage(channelAccessToken, toId, text) {
  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${channelAccessToken}`,
    },
    body: JSON.stringify({
      to: toId,
      messages: [{ type: 'text', text }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LINE API HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  return true;
}

async function replyLineOaMessage(channelAccessToken, replyToken, text) {
  if (!channelAccessToken || !replyToken) return;
  await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${channelAccessToken}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [{ type: 'text', text }],
    }),
  }).catch(() => { });
}

async function fetchLineGroupName(channelAccessToken, groupId) {
  if (!channelAccessToken || !groupId) return '';
  try {
    const res = await fetch(`https://api.line.me/v2/bot/group/${encodeURIComponent(groupId)}/summary`, {
      headers: { Authorization: `Bearer ${channelAccessToken}` },
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return data.groupName || '';
    }
  } catch (e) { }
  return '';
}

async function isCustomHolidayDate(db, isoDate) {
  try {
    const row = await db.prepare(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'custom_holidays_v1'"
    ).first().catch(() => null);
    if (row && row.setting_value) {
      const list = JSON.parse(row.setting_value);
      if (Array.isArray(list)) {
        return list.some((h) => h && h.dateStr === isoDate);
      }
    }
  } catch (e) { }
  return false;
}

async function dispatchDailyLineSummary(env, { targetDate = null, overrideGroupId = null, onlyApproved = null, isCron = false } = {}) {
  const config = await loadLineOaConfig(env);
  const nowTh = getThailandNowParts();
  const dateToRun = targetDate || nowTh.isoDate;

  if (isCron) {
    if (!config.enabled) return { skipped: true, reason: 'disabled' };
    if (config.lastSentDate === dateToRun) return { skipped: true, reason: 'already_sent_today' };
    const configuredTime = /^\d{2}:\d{2}$/.test(config.sendTime || '') ? config.sendTime : '08:30';
    if (nowTh.hhmm < configuredTime) return { skipped: true, reason: 'before_send_time' };
    if (config.skipWeekendsAndHolidays) {
      if (nowTh.dayOfWeek === 0 || nowTh.dayOfWeek === 6) {
        return { skipped: true, reason: 'weekend' };
      }
      if (await isCustomHolidayDate(env.DB, dateToRun)) {
        return { skipped: true, reason: 'holiday' };
      }
    }
  }

  const token = String(config.channelAccessToken || '').trim();
  const rawTargets = String(overrideGroupId !== null ? overrideGroupId : (config.groupId || '')).trim();
  const targetIds = rawTargets
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!token) {
    return { success: false, error: 'ยังไม่ได้ตั้งค่า LINE Channel Access Token' };
  }
  if (targetIds.length === 0) {
    return { success: false, error: 'ยังไม่ได้ระบุ Group ID ของกลุ่ม LINE' };
  }

  const effectiveOnlyApproved = onlyApproved !== null ? Boolean(onlyApproved) : Boolean(config.onlyApproved);
  const summary = await buildDailyLeaveSummaryForLine(env.DB, dateToRun, { onlyApproved: effectiveOnlyApproved });

  if (isCron && config.skipIfEmpty && summary.totalPeople === 0) {
    config.lastSentDate = dateToRun;
    config.lastSentAt = formatThaiDateTimeBE(new Date());
    config.lastStatus = 'ข้ามการส่ง (วันนี้ไม่มีผู้ลางาน)';
    await saveLineOaConfig(env.DB, config);
    return { skipped: true, reason: 'empty', summary };
  }

  const errors = [];
  let sentCount = 0;
  for (const gid of targetIds) {
    try {
      await pushLineOaMessage(token, gid, summary.message);
      sentCount++;
    } catch (err) {
      errors.push(`${gid}: ${err.message}`);
    }
  }

  const sentAt = formatThaiDateTimeBE(new Date());
  if (sentCount > 0) {
    config.lastSentDate = dateToRun;
    config.lastSentAt = sentAt;
    config.lastStatus = errors.length > 0
      ? `ส่งสำเร็จ ${sentCount}/${targetIds.length} กลุ่ม`
      : `ส่งสำเร็จ (${sentCount} กลุ่ม • ผู้ลา ${summary.totalPeople} คน)`;
    await saveLineOaConfig(env.DB, config);
  } else {
    config.lastStatus = `ส่งไม่สำเร็จ: ${errors.join('; ').slice(0, 150)}`;
    await saveLineOaConfig(env.DB, config);
  }

  return {
    success: sentCount > 0,
    sentCount,
    totalTargets: targetIds.length,
    errors,
    summary,
    sentAt,
  };
}

async function processLineWebhookEvents(env, events) {
  if (!env?.DB || !Array.isArray(events) || events.length === 0) return;
  try {
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS system_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now', 'localtime'))
      )
    `).run().catch(() => { });

    const cfg = await loadLineOaConfig(env);
    let configChanged = false;
    const detected = Array.isArray(cfg.detectedGroups) ? [...cfg.detectedGroups] : [];

    for (const ev of events) {
      const src = ev?.source || {};
      const gid = src.groupId || src.roomId || '';
      if (gid && /^[CR][0-9a-f]{32}$/i.test(String(gid).trim())) {
        const existingIdx = detected.findIndex((g) => g.groupId === gid);
        let groupName = existingIdx >= 0 ? detected[existingIdx].groupName : '';
        if (!groupName && cfg.channelAccessToken && src.groupId) {
          groupName = await fetchLineGroupName(cfg.channelAccessToken, gid);
        }
        const entry = {
          groupId: gid,
          groupName: groupName || (src.roomId ? 'ห้องแชท LINE' : 'กลุ่ม LINE'),
          detectedAt: formatThaiDateTimeBE(new Date()),
        };
        if (existingIdx >= 0) detected[existingIdx] = entry;
        else detected.unshift(entry);
        configChanged = true;
      }

      // คำสั่งลัดในกลุ่ม LINE: พิมพ์ "สรุปวันลา" หรือ "groupid"
      if (ev?.type === 'message' && ev?.message?.type === 'text' && ev.replyToken && cfg.channelAccessToken) {
        const cmd = String(ev.message.text || '').trim().toLowerCase();
        if (cmd === 'สรุปวันลา' || cmd === '/สรุปวันลา' || cmd === '!สรุปวันลา') {
          const todayIso = getThailandNowParts().isoDate;
          const summary = await buildDailyLeaveSummaryForLine(env.DB, todayIso, {
            onlyApproved: Boolean(cfg.onlyApproved),
          });
          await replyLineOaMessage(cfg.channelAccessToken, ev.replyToken, summary.message);
        } else if ((cmd === 'groupid' || cmd === 'ไอดีกลุ่ม' || cmd === '/groupid') && gid) {
          await replyLineOaMessage(
            cfg.channelAccessToken,
            ev.replyToken,
            `📌 Group ID ของกลุ่มนี้คือ:\n${gid}\n\nนำรหัสนี้ไปวางในหน้า "แจ้งเตือน LINE OA" ของระบบ SmartLeave ได้เลยครับ`
          );
        }
      }
    }

    if (configChanged) {
      cfg.detectedGroups = detected.slice(0, 20);
      await saveLineOaConfig(env.DB, cfg);
    }
  } catch (err) {
    console.error('[LINE Webhook Async Error]:', err?.message || err);
  }
}

let isDbInitialized = false;

// ============================================================================
// Security Helpers: PBKDF2-SHA256 Password Hashing & HMAC-SHA256 Auth Tokens
// ============================================================================
function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function base64UrlEncodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeStr(str) {
  return base64UrlEncodeBytes(new TextEncoder().encode(str));
}

function base64UrlDecodeStr(b64url) {
  const padded = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function hashPassword(plainPassword) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(plainPassword)),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPassword(plainPassword, storedHash, user = null) {
  if (typeof plainPassword !== 'string' || !plainPassword || !storedHash) {
    return { valid: false, needsRehash: false };
  }
  const stored = String(storedHash);
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const salt = hexToBytes(parts[1]);
    const expectedHex = parts[2];
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(plainPassword),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    const actualHex = bytesToHex(new Uint8Array(derived));
    return { valid: constantTimeEqual(actualHex, expectedHex), needsRehash: false };
  }

  // Legacy seeded bcrypt placeholder for default ADM-001 account only
  if (stored === 'default_hash' || stored.startsWith('$2a$')) {
    const isSeededAdmin = user && (user.employee_code === 'ADM-001' || Number(user.role_id) === 1);
    if (isSeededAdmin && plainPassword === 'Admin@Leave2026!') {
      return { valid: true, needsRehash: true };
    }
    return { valid: false, needsRehash: false };
  }

  // Legacy plaintext password stored before PBKDF2 upgrade -> verify exact match and auto-upgrade
  if (constantTimeEqual(stored, plainPassword)) {
    return { valid: true, needsRehash: true };
  }
  return { valid: false, needsRehash: false };
}

function getAuthSecret(env) {
  return env?.AUTH_SECRET || env?.JWT_SECRET || 'smartleave-khonkaen-hmac-v1-2026';
}

async function signHmac(message, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return base64UrlEncodeBytes(new Uint8Array(sig));
}

async function createAuthToken(user, env) {
  const payload = {
    uid: Number(user.user_id),
    roleId: Number(user.role_id || 4),
    emp: user.employee_code || '',
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const encoded = base64UrlEncodeStr(JSON.stringify(payload));
  const sig = await signHmac(`slv1.${encoded}`, getAuthSecret(env));
  return `slv1.${encoded}.${sig}`;
}

async function verifyAuthToken(token, env) {
  if (!token || typeof token !== 'string' || !token.startsWith('slv1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [ver, encoded, sig] = parts;
  if (ver !== 'slv1' || !encoded || !sig) return null;
  const expectedSig = await signHmac(`slv1.${encoded}`, getAuthSecret(env));
  if (!constantTimeEqual(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(base64UrlDecodeStr(encoded));
    if (!payload?.uid || !payload?.exp || Date.now() > Number(payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

function isValidIsoDate(str) {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isSafeAttachmentUrl(url) {
  if (url === null || url === undefined) return true;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) return true;
  if (lower.startsWith('data:application/pdf;base64,')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  return false;
}

async function getAuthUser(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const payload = await verifyAuthToken(token, env);
  if (!payload || !env?.DB) return null;
  const user = await env.DB.prepare(`
    SELECT u.user_id, u.employee_code, u.email, u.role_id, u.prefix, u.first_name, u.last_name, r.code as role_code
    FROM users u
    LEFT JOIN roles r ON u.role_id = r.role_id
    WHERE u.user_id = ? AND u.is_active = 1
    LIMIT 1
  `).bind(Number(payload.uid)).first().catch(() => null);
  if (!user) return null;
  const isAdmin = Number(user.role_id) === 1 || Number(user.role_id) === 3 ||
    user.role_code === 'SYSTEM_ADMIN' || user.role_code === 'APPROVER';
  return {
    userId: Number(user.user_id),
    roleId: Number(user.role_id),
    roleCode: user.role_code || '',
    isAdmin,
    employeeCode: user.employee_code || '',
    email: user.email || '',
    name: `${user.prefix || ''}${user.first_name || ''} ${user.last_name || ''}`.trim(),
  };
}

async function ensureTrashTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS trash_bin (
      trash_id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('leave_request', 'employee')),
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT,
      deleted_by TEXT,
      payload_json TEXT NOT NULL,
      deleted_at TEXT NOT NULL DEFAULT (datetime('now', '+7 hours')),
      expires_at TEXT NOT NULL DEFAULT (datetime('now', '+7 hours', '+365 days'))
    )
  `).run().catch(() => { });
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_trash_bin_expires ON trash_bin(expires_at)').run().catch(() => { });
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_trash_bin_deleted ON trash_bin(deleted_at)').run().catch(() => { });
}

async function purgeExpiredTrash(db) {
  try {
    await ensureTrashTable(db);
    const res = await db.prepare("DELETE FROM trash_bin WHERE expires_at <= datetime('now', '+7 hours')").run();
    return Number(res?.meta?.changes || 0);
  } catch (err) {
    console.error('[Trash Purge Error]:', err?.message || err);
    return 0;
  }
}

function computeTrashRemainingDays(expiresAtStr) {
  if (!expiresAtStr) return 0;
  const iso = String(expiresAtStr).replace(' ', 'T') + '+07:00';
  const expMs = Date.parse(iso);
  if (!Number.isFinite(expMs)) return 0;
  const diffMs = expMs - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

// =====================================================================
// CLOUDFLARE D1 USAGE & QUOTA TRACKER + ANALYTICS API
// =====================================================================
const D1_ANALYTICS_CONFIG_KEY = 'cloudflare_d1_analytics_config_v1';

const D1_PLAN_LIMITS = {
  free: {
    id: 'free',
    label: 'Workers Free Plan',
    rowsReadPerDay: 5_000_000,
    rowsWrittenPerDay: 100_000,
    rowsReadPerMonth: null,
    rowsWrittenPerMonth: null,
    maxDbSizeBytes: 500 * 1024 * 1024, // 500 MB ต่อฐานข้อมูล
    accountStorageBytes: 5 * 1024 * 1024 * 1024, // 5 GB รวมทั้งบัญชี
    maxDatabases: 10,
    queriesPerInvocation: 50,
    timeTravelDays: 7,
  },
  paid: {
    id: 'paid',
    label: 'Workers Paid Plan ($5/เดือน)',
    rowsReadPerDay: null,
    rowsWrittenPerDay: null,
    rowsReadPerMonth: 25_000_000_000,
    rowsWrittenPerMonth: 50_000_000,
    maxDbSizeBytes: 10 * 1024 * 1024 * 1024, // 10 GB ต่อฐานข้อมูล
    accountStorageBytes: 5 * 1024 * 1024 * 1024, // 5 GB รวมในแพ็กเกจเริ่มต้น
    maxDatabases: 50_000,
    queriesPerInvocation: 1000,
    timeTravelDays: 30,
  },
};

const D1_TABLE_LABELS = {
  users: 'ข้อมูลบุคลากร / ผู้ใช้งาน',
  departments: 'แผนก / ฝ่าย / กลุ่มงาน',
  roles: 'บทบาทและสิทธิ์ผู้ใช้งาน',
  leave_types: 'ประเภทการลา',
  employee_leave_quotas: 'โควตาวันลาประจำปี',
  leave_requests: 'คำขอลาและประวัติการลา',
  notifications: 'การแจ้งเตือนในระบบ',
  announcements: 'ประกาศข่าวสาร',
  pdpa_consents: 'ความยินยอม PDPA',
  pdpa_audit_logs: 'บันทึกตรวจสอบ PDPA (Audit Logs)',
  password_reset_otps: 'รหัส OTP รีเซ็ตรหัสผ่าน',
  system_settings: 'การตั้งค่าระบบ (JSON/Layout/LINE)',
  trash_bin: 'ถังขยะ (เก็บชั่วคราว 1 ปี)',
  d1_usage_daily: 'สถิติการใช้งานฐานข้อมูล D1 รายวัน',
};

const D1_WRITE_SQL_REGEX = /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|VACUUM|REINDEX)\b/i;

const d1UsageBuffer = new Map();
let d1UsageLastFlushMs = 0;
let d1UsageHasEverFlushed = false;
let d1UsageFlushPromise = null;
let d1UsageTableReady = false;

function getBangkokDateISO(date = new Date()) {
  const thMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(thMs).toISOString().slice(0, 10);
}

function getUtcDateISO(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function shiftDateISO(isoDate, deltaDays) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getMonthKeyFromISO(isoDate) {
  return String(isoDate || '').slice(0, 7);
}

function formatShortThaiDateFromISO(isoDate) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate || '');
  const d = parseInt(m[3], 10);
  const mo = parseInt(m[2], 10) - 1;
  const yBE = parseInt(m[1], 10) + 543;
  return `${d} ${THAI_MONTHS_SHORT[mo] || m[2]} ${String(yBE).slice(-2)}`;
}

function formatMonthThaiLabel(monthKey) {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return String(monthKey || '');
  const mo = parseInt(m[2], 10) - 1;
  const yBE = parseInt(m[1], 10) + 543;
  return `${THAI_MONTHS_SHORT[mo] || m[2]} ${yBE}`;
}

function getWeekMondayISO(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return dt.toISOString().slice(0, 10);
}

function formatWeekThaiRange(weekStartISO) {
  const weekEndISO = shiftDateISO(weekStartISO, 6);
  const s = formatShortThaiDateFromISO(weekStartISO);
  const e = formatShortThaiDateFromISO(weekEndISO);
  return `${s} – ${e}`;
}

async function ensureD1UsageTable(db) {
  if (!db) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS d1_usage_daily (
      usage_date TEXT PRIMARY KEY,
      read_queries INTEGER NOT NULL DEFAULT 0,
      write_queries INTEGER NOT NULL DEFAULT 0,
      rows_read INTEGER NOT NULL DEFAULT 0,
      rows_written INTEGER NOT NULL DEFAULT 0,
      api_requests INTEGER NOT NULL DEFAULT 0,
      total_duration_ms REAL NOT NULL DEFAULT 0,
      db_size_bytes INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
    )
  `).run().catch(() => { });
  d1UsageTableReady = true;
}

function getOrCreateUsageBucket(usageDate) {
  let bucket = d1UsageBuffer.get(usageDate);
  if (!bucket) {
    bucket = {
      readQueries: 0,
      writeQueries: 0,
      rowsRead: 0,
      rowsWritten: 0,
      apiRequests: 0,
      totalDurationMs: 0,
      dbSizeBytes: 0,
    };
    d1UsageBuffer.set(usageDate, bucket);
  }
  return bucket;
}

function recordD1UsageMetrics(delta = {}) {
  const usageDate = delta.usageDate || getBangkokDateISO();
  const bucket = getOrCreateUsageBucket(usageDate);
  bucket.readQueries += Number(delta.readQueries || 0);
  bucket.writeQueries += Number(delta.writeQueries || 0);
  bucket.rowsRead += Number(delta.rowsRead || 0);
  bucket.rowsWritten += Number(delta.rowsWritten || 0);
  bucket.apiRequests += Number(delta.apiRequests || 0);
  bucket.totalDurationMs += Number(delta.totalDurationMs || 0);
  const size = Number(delta.dbSizeBytes || 0);
  if (size > 0) {
    bucket.dbSizeBytes = size;
  }
}

function shouldFlushD1Usage(force = false) {
  if (d1UsageBuffer.size === 0) return false;
  if (force || !d1UsageHasEverFlushed) return true;
  if (Date.now() - d1UsageLastFlushMs >= 10_000) return true;
  let totalWrites = 0;
  let totalQueries = 0;
  for (const b of d1UsageBuffer.values()) {
    totalWrites += b.writeQueries;
    totalQueries += b.readQueries + b.writeQueries;
  }
  return totalWrites >= 5 || totalQueries >= 15;
}

async function flushD1UsageBuffer(rawDb, { force = false } = {}) {
  if (!rawDb || !shouldFlushD1Usage(force)) return;
  if (d1UsageFlushPromise) {
    await d1UsageFlushPromise.catch(() => { });
    if (!shouldFlushD1Usage(force)) return;
  }

  const snapshot = [];
  for (const [usageDate, bucket] of d1UsageBuffer.entries()) {
    if (
      bucket.readQueries === 0 &&
      bucket.writeQueries === 0 &&
      bucket.rowsRead === 0 &&
      bucket.rowsWritten === 0 &&
      bucket.apiRequests === 0 &&
      bucket.dbSizeBytes === 0
    ) {
      d1UsageBuffer.delete(usageDate);
      continue;
    }
    snapshot.push([usageDate, { ...bucket }]);
    d1UsageBuffer.delete(usageDate);
  }
  if (snapshot.length === 0) return;

  const task = (async () => {
    try {
      if (!d1UsageTableReady) {
        await ensureD1UsageTable(rawDb);
      }
      const stmts = snapshot.map(([usageDate, b]) =>
        rawDb.prepare(`
          INSERT INTO d1_usage_daily (
            usage_date, read_queries, write_queries, rows_read, rows_written,
            api_requests, total_duration_ms, db_size_bytes, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+7 hours'))
          ON CONFLICT(usage_date) DO UPDATE SET
            read_queries = d1_usage_daily.read_queries + excluded.read_queries,
            write_queries = d1_usage_daily.write_queries + excluded.write_queries,
            rows_read = d1_usage_daily.rows_read + excluded.rows_read,
            rows_written = d1_usage_daily.rows_written + excluded.rows_written,
            api_requests = d1_usage_daily.api_requests + excluded.api_requests,
            total_duration_ms = d1_usage_daily.total_duration_ms + excluded.total_duration_ms,
            db_size_bytes = CASE
              WHEN excluded.db_size_bytes > 0 THEN excluded.db_size_bytes
              ELSE d1_usage_daily.db_size_bytes
            END,
            updated_at = datetime('now', '+7 hours')
        `).bind(
          usageDate,
          Math.max(0, Math.round(b.readQueries)),
          Math.max(0, Math.round(b.writeQueries)),
          Math.max(0, Math.round(b.rowsRead)),
          Math.max(0, Math.round(b.rowsWritten)),
          Math.max(0, Math.round(b.apiRequests)),
          Math.max(0, Number(b.totalDurationMs.toFixed(2))),
          Math.max(0, Math.round(b.dbSizeBytes))
        )
      );
      if (stmts.length === 1) {
        await stmts[0].run();
      } else {
        await rawDb.batch(stmts);
      }
      d1UsageLastFlushMs = Date.now();
      d1UsageHasEverFlushed = true;
    } catch (err) {
      // หาก flush ล้มเหลว (เช่น ตารางยังไม่พร้อม) ให้คืนค่ากลับเข้า buffer
      for (const [usageDate, b] of snapshot) {
        recordD1UsageMetrics({ usageDate, ...b });
      }
      console.warn('[D1 Usage Flush Warning]:', err?.message || err);
    } finally {
      d1UsageFlushPromise = null;
    }
  })();

  d1UsageFlushPromise = task;
  await task;
}

function recordStatementMeta(isWrite, meta, fallbackRows = 0) {
  const rowsRead = Number(meta?.rows_read);
  const rowsWritten = Number(meta?.rows_written);
  const sizeAfter = Number(meta?.size_after || 0);
  const duration = Number(meta?.duration || meta?.timings?.sql_duration_ms || 0);
  recordD1UsageMetrics({
    readQueries: isWrite ? 0 : 1,
    writeQueries: isWrite ? 1 : 0,
    rowsRead: Number.isFinite(rowsRead) ? rowsRead : (isWrite ? 0 : fallbackRows),
    rowsWritten: Number.isFinite(rowsWritten) ? rowsWritten : (isWrite ? Number(meta?.changes || 0) : 0),
    totalDurationMs: Number.isFinite(duration) ? duration : 0,
    dbSizeBytes: sizeAfter > 0 ? sizeAfter : 0,
  });
}

function wrapPreparedStatement(rawStmt, sql) {
  const isWrite = D1_WRITE_SQL_REGEX.test(String(sql || ''));
  return {
    _rawStmt: rawStmt,
    _isWrite: isWrite,
    bind(...args) {
      const bound = rawStmt.bind(...args);
      return wrapPreparedStatement(bound, sql);
    },
    async all() {
      const res = await rawStmt.all();
      recordStatementMeta(isWrite, res?.meta, Array.isArray(res?.results) ? res.results.length : 0);
      return res;
    },
    async run() {
      const res = await rawStmt.run();
      recordStatementMeta(isWrite, res?.meta, 0);
      return res;
    },
    async first(colName) {
      const res = colName !== undefined ? await rawStmt.first(colName) : await rawStmt.first();
      // คงการเรียก .first() ตรงๆ เพื่อไม่เพิ่มจำนวน rows_read เกินจำเป็น
      const hasRow = res !== null && res !== undefined;
      recordD1UsageMetrics({
        readQueries: isWrite ? 0 : 1,
        writeQueries: isWrite ? 1 : 0,
        rowsRead: !isWrite && hasRow ? 1 : 0,
        rowsWritten: isWrite && hasRow ? 1 : 0,
      });
      return res;
    },
    async raw(options) {
      const res = options !== undefined ? await rawStmt.raw(options) : await rawStmt.raw();
      const rowCount = Array.isArray(res) ? res.length : 0;
      recordD1UsageMetrics({
        readQueries: isWrite ? 0 : 1,
        writeQueries: isWrite ? 1 : 0,
        rowsRead: isWrite ? 0 : rowCount,
      });
      return res;
    },
  };
}

function wrapDbWithUsageTracker(rawDb) {
  if (!rawDb) return rawDb;
  return {
    prepare(sql) {
      return wrapPreparedStatement(rawDb.prepare(sql), sql);
    },
    async batch(stmts) {
      const arr = Array.isArray(stmts) ? stmts : [];
      const rawStmts = arr.map((s) => (s && s._rawStmt ? s._rawStmt : s));
      const results = await rawDb.batch(rawStmts);
      if (Array.isArray(results)) {
        results.forEach((res, idx) => {
          const isWrite = Boolean(arr[idx]?._isWrite);
          recordStatementMeta(isWrite, res?.meta, Array.isArray(res?.results) ? res.results.length : 0);
        });
      }
      return results;
    },
    async exec(sql) {
      const res = await rawDb.exec(sql);
      recordD1UsageMetrics({ writeQueries: 1 });
      return res;
    },
    dump() {
      return rawDb.dump();
    },
    withSession(constraintOrBookmark) {
      return rawDb.withSession ? rawDb.withSession(constraintOrBookmark) : rawDb;
    },
  };
}

function maskToken(token) {
  const s = String(token || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

async function loadD1AnalyticsConfig(env, rawDb) {
  const defaults = {
    plan: 'free',
    accountId: String(env?.CF_ACCOUNT_ID || '').trim(),
    databaseId: String(env?.CF_D1_DATABASE_ID || '').trim(),
    apiToken: String(env?.CF_API_TOKEN || '').trim(),
  };
  try {
    const row = await rawDb.prepare(
      'SELECT setting_value FROM system_settings WHERE setting_key = ?'
    ).bind(D1_ANALYTICS_CONFIG_KEY).first().catch(() => null);
    if (row?.setting_value) {
      const parsed = JSON.parse(row.setting_value);
      return {
        plan: parsed.plan === 'paid' ? 'paid' : 'free',
        accountId: String(parsed.accountId || defaults.accountId || '').trim(),
        databaseId: String(parsed.databaseId || defaults.databaseId || '').trim(),
        apiToken: String(parsed.apiToken || defaults.apiToken || '').trim(),
      };
    }
  } catch { }
  return defaults;
}

async function saveD1AnalyticsConfig(rawDb, config) {
  await rawDb.prepare(
    "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now', '+7 hours')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
  ).bind(D1_ANALYTICS_CONFIG_KEY, JSON.stringify({
    plan: config.plan === 'paid' ? 'paid' : 'free',
    accountId: String(config.accountId || '').trim(),
    databaseId: String(config.databaseId || '').trim(),
    apiToken: String(config.apiToken || '').trim(),
  })).run();
}

async function fetchCloudflareD1GraphQL({ accountId, databaseId, apiToken, startDate, endDate }) {
  const utcTodayISO = getUtcDateISO();
  const minAllowedStart = shiftDateISO(utcTodayISO, -30); // Cloudflare D1 Analytics เก็บข้อมูลย้อนหลังสูงสุด ~31 วัน
  const effectiveStart = startDate < minAllowedStart ? minAllowedStart : startDate;

  const filterObj = {
    date_geq: effectiveStart,
    date_leq: endDate,
  };
  if (databaseId) {
    filterObj.databaseId = databaseId;
  }

  const query = `
    query D1UsageMetrics($accountTag: String!, $filter: AccountD1AnalyticsAdaptiveGroupsFilter_InputObject!, $storageFilter: AccountD1StorageAdaptiveGroupsFilter_InputObject!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          d1AnalyticsAdaptiveGroups(
            limit: 1000
            filter: $filter
            orderBy: [date_ASC]
          ) {
            dimensions {
              date
            }
            sum {
              readQueries
              writeQueries
              rowsRead
              rowsWritten
            }
            avg {
              queryBatchTimeMs
            }
          }
          d1StorageAdaptiveGroups(
            limit: 1000
            filter: $storageFilter
            orderBy: [date_ASC]
          ) {
            dimensions {
              date
            }
            max {
              databaseSizeBytes
            }
          }
        }
      }
    }
  `;

  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      variables: {
        accountTag: accountId,
        filter: filterObj,
        storageFilter: filterObj,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Cloudflare API ตอบกลับ HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
    throw new Error(payload.errors[0]?.message || 'Cloudflare GraphQL query error');
  }

  const accountNode = payload?.data?.viewer?.accounts?.[0];
  if (!accountNode) {
    throw new Error('ไม่พบข้อมูลบัญชี Cloudflare ตาม Account ID ที่ระบุ');
  }

  const dailyMap = new Map();
  for (const row of (accountNode.d1AnalyticsAdaptiveGroups || [])) {
    const dateKey = row?.dimensions?.date;
    if (!dateKey) continue;
    const prev = dailyMap.get(dateKey) || {
      date: dateKey,
      readQueries: 0,
      writeQueries: 0,
      rowsRead: 0,
      rowsWritten: 0,
      apiRequests: 0,
      totalDurationMs: 0,
      dbSizeBytes: 0,
      fromCloudflare: true,
    };
    const rq = Number(row?.sum?.readQueries || 0);
    const wq = Number(row?.sum?.writeQueries || 0);
    const avgMs = Number(row?.avg?.queryBatchTimeMs || 0);
    prev.readQueries += rq;
    prev.writeQueries += wq;
    prev.rowsRead += Number(row?.sum?.rowsRead || 0);
    prev.rowsWritten += Number(row?.sum?.rowsWritten || 0);
    prev.totalDurationMs += avgMs * Math.max(1, rq + wq);
    prev.fromCloudflare = true;
    dailyMap.set(dateKey, prev);
  }

  let latestStorageBytes = 0;
  for (const row of (accountNode.d1StorageAdaptiveGroups || [])) {
    const dateKey = row?.dimensions?.date;
    const size = Number(row?.max?.databaseSizeBytes || 0);
    if (size > latestStorageBytes) latestStorageBytes = size;
    if (!dateKey) continue;
    const prev = dailyMap.get(dateKey) || {
      date: dateKey,
      readQueries: 0,
      writeQueries: 0,
      rowsRead: 0,
      rowsWritten: 0,
      apiRequests: 0,
      totalDurationMs: 0,
      dbSizeBytes: 0,
      fromCloudflare: true,
    };
    prev.dbSizeBytes = Math.max(prev.dbSizeBytes, size);
    dailyMap.set(dateKey, prev);
  }

  return { dailyMap, latestStorageBytes, rangeStart: effectiveStart, rangeEnd: endDate };
}

async function inspectD1StorageAndTables(rawDb) {
  let dbSizeBytes = 0;
  try {
    const probe = await rawDb.prepare('SELECT 1 as ok').all();
    dbSizeBytes = Number(probe?.meta?.size_after || 0);
  } catch { }

  let tableNames = [];
  try {
    const tblRes = await rawDb.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
    ).all();
    tableNames = (tblRes?.results || [])
      .map((r) => String(r?.name || '').trim())
      .filter((name) => /^[A-Za-z0-9_]+$/.test(name));
    if (!dbSizeBytes) {
      dbSizeBytes = Number(tblRes?.meta?.size_after || 0);
    }
  } catch { }

  const tables = [];
  let totalRows = 0;
  if (tableNames.length > 0) {
    try {
      const countStmts = tableNames.map((name) => rawDb.prepare(`SELECT COUNT(*) AS cnt FROM "${name}"`));
      const batchRes = await rawDb.batch(countStmts);
      batchRes.forEach((res, idx) => {
        const name = tableNames[idx];
        const rowCount = Number(res?.results?.[0]?.cnt || 0);
        const sizeAfter = Number(res?.meta?.size_after || 0);
        if (sizeAfter > dbSizeBytes) dbSizeBytes = sizeAfter;
        totalRows += rowCount;
        tables.push({
          name,
          label: D1_TABLE_LABELS[name] || name,
          rows: rowCount,
        });
      });
    } catch { }
  }

  tables.sort((a, b) => b.rows - a.rows);
  const formattedTables = tables.map((t) => ({
    ...t,
    sharePct: totalRows > 0 ? Number(((t.rows / totalRows) * 100).toFixed(1)) : 0,
  }));

  return { dbSizeBytes, totalTables: formattedTables.length, totalRows, tables: formattedTables };
}

async function buildD1UsageReport({ env, rawDb, period = 'daily', source = 'auto', days = 30 }) {
  await ensureD1UsageTable(rawDb);
  await flushD1UsageBuffer(rawDb, { force: true });

  const config = await loadD1AnalyticsConfig(env, rawDb);
  const limits = D1_PLAN_LIMITS[config.plan] || D1_PLAN_LIMITS.free;
  const bangkokTodayISO = getBangkokDateISO();
  const utcTodayISO = getUtcDateISO();
  const lookbackStart = shiftDateISO(bangkokTodayISO, -365);

  const storageInfo = await inspectD1StorageAndTables(rawDb);

  // ดึงข้อมูลจากตารางติดตามภายใน (d1_usage_daily)
  const localDailyMap = new Map();
  let trackingSince = null;
  try {
    const localRows = await rawDb.prepare(`
      SELECT usage_date, read_queries, write_queries, rows_read, rows_written,
             api_requests, total_duration_ms, db_size_bytes, updated_at
      FROM d1_usage_daily
      WHERE usage_date >= ?
      ORDER BY usage_date ASC
    `).bind(lookbackStart).all();
    for (const r of (localRows?.results || [])) {
      const dateKey = String(r.usage_date || '').trim();
      if (!dateKey) continue;
      if (!trackingSince || dateKey < trackingSince) trackingSince = dateKey;
      localDailyMap.set(dateKey, {
        date: dateKey,
        readQueries: Number(r.read_queries || 0),
        writeQueries: Number(r.write_queries || 0),
        rowsRead: Number(r.rows_read || 0),
        rowsWritten: Number(r.rows_written || 0),
        apiRequests: Number(r.api_requests || 0),
        totalDurationMs: Number(r.total_duration_ms || 0),
        dbSizeBytes: Number(r.db_size_bytes || 0),
        fromCloudflare: false,
      });
    }
  } catch { }

  // ดึงจาก Cloudflare GraphQL Analytics API หากตั้งค่าไว้
  const isCfConfigured = Boolean(config.accountId && config.apiToken);
  let dataSource = 'local';
  let cloudflareError = null;
  let cfDailyMap = null;
  let cfLatestStorageBytes = 0;

  if (isCfConfigured && source !== 'local') {
    try {
      const cfRes = await fetchCloudflareD1GraphQL({
        accountId: config.accountId,
        databaseId: config.databaseId,
        apiToken: config.apiToken,
        startDate: shiftDateISO(utcTodayISO, -30),
        endDate: utcTodayISO,
      });
      cfDailyMap = cfRes.dailyMap;
      cfLatestStorageBytes = cfRes.latestStorageBytes;
      dataSource = 'cloudflare';
    } catch (err) {
      cloudflareError = err?.message || 'ไม่สามารถเชื่อมต่อ Cloudflare Analytics API ได้';
      dataSource = 'local';
    }
  }

  // ใช้รอบวัน UTC เมื่อดึงจาก Cloudflare Analytics เพื่อตรงกับรอบรีเซ็ต 00:00 UTC บน Cloudflare Dashboard
  const todayISO = dataSource === 'cloudflare' ? utcTodayISO : bangkokTodayISO;
  const currentMonthKey = getMonthKeyFromISO(todayISO);

  // ผสานข้อมูลรายวัน (หากมี Cloudflare Analytics ให้ใช้เป็นหลักในกรอบ 31 วันล่าสุด และคง local tracker สำหรับเดือนก่อนหน้า)
  const mergedMap = new Map(localDailyMap);
  if (cfDailyMap && dataSource === 'cloudflare') {
    for (const [dateKey, cfEntry] of cfDailyMap.entries()) {
      const localEntry = localDailyMap.get(dateKey);
      mergedMap.set(dateKey, {
        ...cfEntry,
        apiRequests: localEntry?.apiRequests || 0,
        dbSizeBytes: cfEntry.dbSizeBytes || localEntry?.dbSizeBytes || 0,
      });
    }
  }

  const effectiveDbSizeBytes = storageInfo.dbSizeBytes || cfLatestStorageBytes || (mergedMap.get(todayISO)?.dbSizeBytes || 0);

  // ยอดวันนี้
  const todayRaw = mergedMap.get(todayISO) || {
    date: todayISO,
    readQueries: 0,
    writeQueries: 0,
    rowsRead: 0,
    rowsWritten: 0,
    apiRequests: 0,
    totalDurationMs: 0,
    dbSizeBytes: effectiveDbSizeBytes,
  };
  const todayMetrics = {
    ...todayRaw,
    dbSizeBytes: effectiveDbSizeBytes,
    avgDurationMs: (todayRaw.readQueries + todayRaw.writeQueries) > 0
      ? Number((todayRaw.totalDurationMs / (todayRaw.readQueries + todayRaw.writeQueries)).toFixed(2))
      : 0,
  };

  // ยอดเดือนปัจจุบัน
  const thisMonthTotals = {
    month: currentMonthKey,
    label: formatMonthThaiLabel(currentMonthKey),
    readQueries: 0,
    writeQueries: 0,
    rowsRead: 0,
    rowsWritten: 0,
    apiRequests: 0,
    totalDurationMs: 0,
  };
  for (const [dateKey, entry] of mergedMap.entries()) {
    if (getMonthKeyFromISO(dateKey) === currentMonthKey) {
      thisMonthTotals.readQueries += entry.readQueries;
      thisMonthTotals.writeQueries += entry.writeQueries;
      thisMonthTotals.rowsRead += entry.rowsRead;
      thisMonthTotals.rowsWritten += entry.rowsWritten;
      thisMonthTotals.apiRequests += entry.apiRequests;
      thisMonthTotals.totalDurationMs += entry.totalDurationMs;
    }
  }

  // สร้าง series ตาม period
  const normalizedPeriod = period === 'weekly' || period === 'monthly' ? period : 'daily';
  const clampedDays = Math.min(30, Math.max(7, Number(days) || 30));
  const series = [];

  if (normalizedPeriod === 'daily') {
    for (let i = clampedDays - 1; i >= 0; i--) {
      const dateKey = shiftDateISO(todayISO, -i);
      const entry = mergedMap.get(dateKey);
      const isToday = dateKey === todayISO;
      const readQ = entry?.readQueries || 0;
      const writeQ = entry?.writeQueries || 0;
      const rowsRead = entry?.rowsRead || 0;
      const rowsWritten = entry?.rowsWritten || 0;
      const apiReq = entry?.apiRequests || 0;
      const dur = entry?.totalDurationMs || 0;
      const dbBytes = entry?.dbSizeBytes || (isToday ? effectiveDbSizeBytes : 0);
      series.push({
        key: dateKey,
        label: formatShortThaiDateFromISO(dateKey),
        shortLabel: `${parseInt(dateKey.slice(8, 10), 10)}/${parseInt(dateKey.slice(5, 7), 10)}`,
        daysCount: 1,
        readQueries: readQ,
        writeQueries: writeQ,
        rowsRead,
        rowsWritten,
        apiRequests: apiReq,
        avgDurationMs: (readQ + writeQ) > 0 ? Number((dur / (readQ + writeQ)).toFixed(2)) : 0,
        dbSizeBytes: dbBytes,
        readLimit: limits.rowsReadPerDay || (limits.rowsReadPerMonth ? Math.round(limits.rowsReadPerMonth / 30) : null),
        writeLimit: limits.rowsWrittenPerDay || (limits.rowsWrittenPerMonth ? Math.round(limits.rowsWrittenPerMonth / 30) : null),
        source: entry?.fromCloudflare ? 'cloudflare' : 'local',
        isCurrent: isToday,
      });
    }
  } else if (normalizedPeriod === 'weekly') {
    const currentWeekStart = getWeekMondayISO(todayISO);
    const weekBuckets = new Map();
    for (let w = 11; w >= 0; w--) {
      const wkStart = shiftDateISO(currentWeekStart, -w * 7);
      weekBuckets.set(wkStart, {
        key: wkStart,
        label: formatWeekThaiRange(wkStart),
        shortLabel: `${parseInt(wkStart.slice(8, 10), 10)}/${parseInt(wkStart.slice(5, 7), 10)}`,
        daysCount: 7,
        readQueries: 0,
        writeQueries: 0,
        rowsRead: 0,
        rowsWritten: 0,
        apiRequests: 0,
        totalDurationMs: 0,
        dbSizeBytes: 0,
        hasCloudflare: false,
        isCurrent: wkStart === currentWeekStart,
      });
    }
    for (const [dateKey, entry] of mergedMap.entries()) {
      const wkStart = getWeekMondayISO(dateKey);
      const b = weekBuckets.get(wkStart);
      if (!b) continue;
      b.readQueries += entry.readQueries;
      b.writeQueries += entry.writeQueries;
      b.rowsRead += entry.rowsRead;
      b.rowsWritten += entry.rowsWritten;
      b.apiRequests += entry.apiRequests;
      b.totalDurationMs += entry.totalDurationMs;
      if (entry.dbSizeBytes > b.dbSizeBytes) b.dbSizeBytes = entry.dbSizeBytes;
      if (entry.fromCloudflare) b.hasCloudflare = true;
    }
    for (const b of weekBuckets.values()) {
      const totalQ = b.readQueries + b.writeQueries;
      series.push({
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        daysCount: b.daysCount,
        readQueries: b.readQueries,
        writeQueries: b.writeQueries,
        rowsRead: b.rowsRead,
        rowsWritten: b.rowsWritten,
        apiRequests: b.apiRequests,
        avgDurationMs: totalQ > 0 ? Number((b.totalDurationMs / totalQ).toFixed(2)) : 0,
        dbSizeBytes: b.isCurrent ? Math.max(b.dbSizeBytes, effectiveDbSizeBytes) : b.dbSizeBytes,
        readLimit: limits.rowsReadPerDay ? limits.rowsReadPerDay * 7 : (limits.rowsReadPerMonth ? Math.round((limits.rowsReadPerMonth / 30) * 7) : null),
        writeLimit: limits.rowsWrittenPerDay ? limits.rowsWrittenPerDay * 7 : (limits.rowsWrittenPerMonth ? Math.round((limits.rowsWrittenPerMonth / 30) * 7) : null),
        source: b.hasCloudflare ? 'cloudflare' : 'local',
        isCurrent: b.isCurrent,
      });
    }
  } else {
    // monthly (12 เดือนล่าสุด)
    const [curY, curM] = todayISO.split('-').map(Number);
    const monthBuckets = new Map();
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(curY, curM - 1 - i, 1));
      const mKey = dt.toISOString().slice(0, 7);
      const daysInMonth = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
      monthBuckets.set(mKey, {
        key: mKey,
        label: formatMonthThaiLabel(mKey),
        shortLabel: THAI_MONTHS_SHORT[dt.getUTCMonth()] || mKey.slice(5, 7),
        daysCount: daysInMonth,
        readQueries: 0,
        writeQueries: 0,
        rowsRead: 0,
        rowsWritten: 0,
        apiRequests: 0,
        totalDurationMs: 0,
        dbSizeBytes: 0,
        hasCloudflare: false,
        isCurrent: mKey === currentMonthKey,
      });
    }
    for (const [dateKey, entry] of mergedMap.entries()) {
      const mKey = getMonthKeyFromISO(dateKey);
      const b = monthBuckets.get(mKey);
      if (!b) continue;
      b.readQueries += entry.readQueries;
      b.writeQueries += entry.writeQueries;
      b.rowsRead += entry.rowsRead;
      b.rowsWritten += entry.rowsWritten;
      b.apiRequests += entry.apiRequests;
      b.totalDurationMs += entry.totalDurationMs;
      if (entry.dbSizeBytes > b.dbSizeBytes) b.dbSizeBytes = entry.dbSizeBytes;
      if (entry.fromCloudflare) b.hasCloudflare = true;
    }
    for (const b of monthBuckets.values()) {
      const totalQ = b.readQueries + b.writeQueries;
      series.push({
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        daysCount: b.daysCount,
        readQueries: b.readQueries,
        writeQueries: b.writeQueries,
        rowsRead: b.rowsRead,
        rowsWritten: b.rowsWritten,
        apiRequests: b.apiRequests,
        avgDurationMs: totalQ > 0 ? Number((b.totalDurationMs / totalQ).toFixed(2)) : 0,
        dbSizeBytes: b.isCurrent ? Math.max(b.dbSizeBytes, effectiveDbSizeBytes) : b.dbSizeBytes,
        readLimit: limits.rowsReadPerMonth || (limits.rowsReadPerDay ? limits.rowsReadPerDay * b.daysCount : null),
        writeLimit: limits.rowsWrittenPerMonth || (limits.rowsWrittenPerDay ? limits.rowsWrittenPerDay * b.daysCount : null),
        source: b.hasCloudflare ? 'cloudflare' : 'local',
        isCurrent: b.isCurrent,
      });
    }
  }

  // สรุปผลรวมสำหรับช่วงที่เลือก
  const periodSummary = series.reduce((acc, item) => {
    acc.totalRowsRead += item.rowsRead;
    acc.totalRowsWritten += item.rowsWritten;
    acc.totalReadQueries += item.readQueries;
    acc.totalWriteQueries += item.writeQueries;
    acc.totalApiRequests += item.apiRequests;
    if (item.rowsRead > acc.peakRowsRead) {
      acc.peakRowsRead = item.rowsRead;
      acc.peakRowsReadLabel = item.label;
    }
    if (item.rowsWritten > acc.peakRowsWritten) {
      acc.peakRowsWritten = item.rowsWritten;
      acc.peakRowsWrittenLabel = item.label;
    }
    return acc;
  }, {
    totalRowsRead: 0,
    totalRowsWritten: 0,
    totalReadQueries: 0,
    totalWriteQueries: 0,
    totalApiRequests: 0,
    peakRowsRead: 0,
    peakRowsReadLabel: '-',
    peakRowsWritten: 0,
    peakRowsWrittenLabel: '-',
  });
  const totalSlots = Math.max(1, series.length);
  periodSummary.avgRowsRead = Math.round(periodSummary.totalRowsRead / totalSlots);
  periodSummary.avgRowsWritten = Math.round(periodSummary.totalRowsWritten / totalSlots);

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    todayDate: todayISO,
    period: normalizedPeriod,
    days: clampedDays,
    dataSource,
    isCloudflareConfigured: isCfConfigured,
    cloudflareError,
    trackingSince,
    plan: config.plan,
    limits,
    allPlans: D1_PLAN_LIMITS,
    today: todayMetrics,
    thisMonth: thisMonthTotals,
    storage: {
      dbSizeBytes: effectiveDbSizeBytes,
      maxDbSizeBytes: limits.maxDbSizeBytes,
      accountStorageBytes: limits.accountStorageBytes,
      remainingDbBytes: Math.max(0, limits.maxDbSizeBytes - effectiveDbSizeBytes),
      usagePct: limits.maxDbSizeBytes > 0
        ? Number(((effectiveDbSizeBytes / limits.maxDbSizeBytes) * 100).toFixed(4))
        : 0,
      totalTables: storageInfo.totalTables,
      totalRows: storageInfo.totalRows,
    },
    tables: storageInfo.tables,
    periodSummary,
    series,
    config: {
      plan: config.plan,
      accountId: config.accountId,
      databaseId: config.databaseId,
      hasApiToken: Boolean(config.apiToken),
      maskedApiToken: maskToken(config.apiToken),
    },
  };
}

// Export สำหรับ Cloudflare Workers (Worker Fetch Event + Daily Cron Trigger)
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // ถ้าไม่ใช่เส้นทาง API ให้เรียก static assets (รองรับ SPA fallback ไปที่ /index.html เสมอ)
    if (!url.pathname.startsWith('/api')) {
      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        if (assetRes.status === 404 && request.method === 'GET' && !url.pathname.includes('.')) {
          return env.ASSETS.fetch(new Request(new URL('/', url.origin), request));
        }
        return assetRes;
      }
      if (request.method === 'GET') {
        return Response.redirect(new URL('/', url.origin).toString(), 302);
      }
      return jsonResponse({ success: false, message: 'Not Found' }, 404);
    }
    return onRequest({ request, env, waitUntil: ctx?.waitUntil?.bind(ctx) });
  },
  async scheduled(event, env, ctx) {
    if (!env.DB) return;
    const rawDb = env.DB;
    const trackedEnv = { ...env, DB: wrapDbWithUsageTracker(rawDb) };
    if (!isDbInitialized) {
      await autoMigrateDatabase(rawDb).catch(() => { });
      await seedMasterData(rawDb).catch(() => { });
      isDbInitialized = true;
    }
    const task = Promise.allSettled([
      dispatchDailyLineSummary(trackedEnv, { isCron: true }).catch((err) => {
        console.error('[LINE OA Cron Error]:', err?.message || err);
      }),
      purgeExpiredTrash(trackedEnv.DB).catch((err) => {
        console.error('[Trash Cron Error]:', err?.message || err);
      }),
    ]).finally(() => flushD1UsageBuffer(rawDb, { force: true }));
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};

export async function onRequest(context) {
  let { request, env } = context;
  const url = new URL(request.url);
  // ตัด /api ออก และตัด trailing slash เพื่อป้องกัน route mismatch
  const rawPath = url.pathname.replace(/^\/api/, '');
  const path = (rawPath === '' || rawPath === '/') ? '/' : rawPath.replace(/\/$/, '');
  const method = request.method;

  // Handle CORS Preflight
  if (method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Deleted-By',
      },
    });
  }

  // Fast-path สำหรับ LINE OA Webhook: ตอบ 200 OK ทันทีก่อนรัน Auto-Migration เพื่อไม่ให้ LINE Verify timeout
  if (path === '/line/webhook' && (method === 'POST' || method === 'GET')) {
    if (method === 'GET') {
      return jsonResponse({ success: true, status: 'LINE webhook ready' });
    }
    const rawBody = await request.text().catch(() => '');
    const channelSecret = env.LINE_CHANNEL_SECRET || (env.DB ? (await loadLineOaConfig(env)).channelSecret : '') || '';
    if (channelSecret) {
      const sig = request.headers.get('X-Line-Signature') || request.headers.get('x-line-signature') || '';
      const validSig = await verifyLineSignature(rawBody, sig, channelSecret);
      if (!validSig) {
        return jsonResponse({ success: false, message: 'Invalid LINE webhook signature' }, 401);
      }
    }
    let body = {};
    try { body = JSON.parse(rawBody || '{}'); } catch { body = {}; }
    const events = Array.isArray(body.events) ? body.events : [];
    if (events.length > 0 && env.DB) {
      const work = processLineWebhookEvents(env, events);
      if (typeof context.waitUntil === 'function') {
        context.waitUntil(work);
      } else {
        await work;
      }
    }
    return jsonResponse({ success: true });
  }

  // ตรวจสอบว่ามี D1 Binding หรือไม่
  if (!env.DB) {
    return jsonResponse(
      { error: 'D1 Database binding (env.DB) not found. กรุณาตรวจสอบ wrangler.toml' },
      500
    );
  }

  const rawDb = env.DB;
  const shouldTrackD1Usage = !path.startsWith('/admin/d1-usage');
  if (shouldTrackD1Usage) {
    env = { ...env, DB: wrapDbWithUsageTracker(rawDb) };
    recordD1UsageMetrics({ apiRequests: 1 });
  }

  // 1. ตรวจสอบและทำ Auto-Migration โครงสร้างตารางใน Cloudflare D1 (รันครั้งแรกเพียงครั้งเดียวต่อ Worker Instance เพื่อประหยัดโควตาการเขียน D1 100%)
  if (!isDbInitialized) {
    try {
      await autoMigrateDatabase(rawDb);
      await seedMasterData(rawDb);
      isDbInitialized = true;
    } catch (initErr) {
      console.log('[D1 Auto-Migration Note]:', initErr.message);
    }
  }

  try {
    // -------------------------------------------------------------
    // 0. ทดสอบการเชื่อมต่อ D1 (Health Check)
    // GET /api/health
    // -------------------------------------------------------------
    if (path === '/health' && method === 'GET') {
      const result = await env.DB.prepare('SELECT 1 as is_connected').first();
      return jsonResponse({
        status: 'ok',
        database: 'Cloudflare D1',
        connected: result?.is_connected === 1,
      });
    }

    // -------------------------------------------------------------
    // 0.05 ตรวจสอบสิทธิ์ผู้ใช้ปัจจุบัน (Authentication & RBAC Gate)
    // -------------------------------------------------------------
    const authUser = await getAuthUser(request, env);

    const isPublicRoute =
      (path === '/health' && method === 'GET') ||
      (path === '/auth/login' && method === 'POST') ||
      (path === '/auth/register' && method === 'POST') ||
      (path === '/auth/send-otp' && method === 'POST') ||
      (path === '/auth/verify-otp' && method === 'POST') ||
      (path === '/auth/reset-password' && method === 'POST');

    if (!isPublicRoute && !authUser) {
      return jsonResponse({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนใช้งาน (Unauthorized)' }, 401);
    }

    const isAdminOnlyRoute =
      path === '/seed' ||
      (path === '/employees' && method === 'POST') ||
      (path.match(/^\/employees\/([^/]+)$/) && (method === 'PUT' || method === 'POST' || method === 'DELETE')) ||
      (path.match(/^\/employees\/([^/]+)\/quotas$/) && (method === 'PUT' || method === 'POST')) ||
      (path.match(/^\/leaves\/([^/]+)$/) && (method === 'PUT' || method === 'PATCH' || method === 'DELETE')) ||
      (path.match(/^\/leaves\/([^/]+)\/(status|approve|reject|cancel|cancel-approve|cancel-reject)$/) && method === 'POST') ||
      (path === '/settings/holidays' && method === 'POST') ||
      (path === '/settings/pdf-layouts' && method === 'POST') ||
      path === '/settings/email-config' ||
      path === '/settings/test-email' ||
      path === '/settings/line-config' ||
      path === '/line/daily-summary-preview' ||
      path === '/line/send-daily-summary' ||
      path === '/trash' ||
      path.startsWith('/trash/') ||
      path === '/admin/d1-usage' ||
      path.startsWith('/admin/d1-usage/');

    if (isAdminOnlyRoute && (!authUser || !authUser.isAdmin)) {
      return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์เข้าถึงส่วนนี้ (เฉพาะผู้ดูแลระบบ)' }, 403);
    }

    // -------------------------------------------------------------
    // 0.1 ซิงก์โครงสร้างตารางหลักเข้า D1 (Initialize Master Schema)
    // GET or POST /api/seed
    // -------------------------------------------------------------
    if (path === '/seed') {
      await autoMigrateDatabase(env.DB);
      await seedMasterData(env.DB);

      return jsonResponse({
        success: true,
        message: 'โครงสร้างตารางหลัก Cloudflare D1 พร้อมใช้งานเรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 1. ตรวจสอบสถานะผู้ใช้ปัจจุบัน (Current Session / Me)
    // GET /api/auth/me
    // -------------------------------------------------------------
    if (path === '/auth/me' && method === 'GET') {
      const userId = authUser?.userId;
      if (!userId) {
        return jsonResponse({ success: false, message: 'Unauthorized' }, 401);
      }
      const user = await env.DB.prepare(`
        SELECT u.*, d.name_th as department_name, r.code as role_code
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        LEFT JOIN roles r ON u.role_id = r.role_id
        WHERE u.user_id = ? AND u.is_active = 1
      `).bind(userId).first();

      if (!user) {
        return jsonResponse({ success: false, message: 'User not found' }, 404);
      }

      let pdpaAccepted = false;
      try {
        const consent = await env.DB.prepare(
          'SELECT consent_id FROM pdpa_consents WHERE user_id = ? AND (COALESCE(is_granted, 0) = 1 OR accepted_at IS NOT NULL) LIMIT 1'
        ).bind(user.user_id).first();
        if (consent) pdpaAccepted = true;
      } catch (e) { }

      const gender = user.gender || (user.prefix?.includes('นาง') ? 'หญิง' : (user.prefix?.includes('นาย') ? 'ชาย' : ''));
      let prefix = user.prefix ? user.prefix.trim() : '';
      let cleanFn = (user.first_name || '').trim();
      const thaiPrefixes = [
        'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
        'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
        'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
      ];
      if (prefix && cleanFn.startsWith(prefix)) {
        while (cleanFn.startsWith(prefix)) {
          cleanFn = cleanFn.slice(prefix.length).trim();
        }
      }
      for (const p of thaiPrefixes) {
        if (cleanFn.startsWith(p)) {
          if (!prefix) prefix = p;
          cleanFn = cleanFn.slice(p.length).trim();
        }
      }
      const displayName = `${prefix}${cleanFn}${user.last_name ? ' ' + user.last_name : ''}`.trim();
      const prefixEn = user.prefix_en || (gender === 'ชาย' ? 'Mr.' : 'Ms.');
      const firstNameEn = user.first_name_en || (user.english_name ? parseEnglishName(user.english_name, gender, prefix).firstNameEn : '');
      const lastNameEn = user.last_name_en || (user.english_name ? parseEnglishName(user.english_name, gender, prefix).lastNameEn : '');
      const fullEnglishName = user.english_name || `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn}`.trim();

      return jsonResponse({
        success: true,
        user: {
          id: `usr-${user.user_id}`,
          raw_id: user.user_id,
          userId: user.user_id,
          pdpaAccepted,
          name: displayName,
          prefix: user.prefix || '',
          firstName: cleanFn || user.first_name || "",
          lastName: user.last_name || '',
          prefixEn,
          firstNameEn,
          lastNameEn,
          englishName: fullEnglishName,
          gender,
          employmentType: user.employment_type || 'ข้าราชการ',
          hireDate: user.hire_date || '',
          yearsOfService: resolveUserYearsOfService(user.hire_date, user.years_of_service ?? 0),
          email: user.email,
          phone: user.phone || '081-234-5678',
          title: user.position || (user.role_id === 3 ? 'ผู้อำนวยการกลุ่มงานบริหาร / ผู้อนุมัติ' : 'นักวิชาการสหกรณ์ปฏิบัติการ'),
          role: user.role_id === 1 ? 'admin' : (user.role_id === 3 ? 'approver' : 'employee'),
          department: user.department_name || 'สำนักงานสหกรณ์จังหวัดขอนแก่น',
          employeeId: user.employee_code,
          avatar: user.avatar_url || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg',
        },
      });
    }

    // -------------------------------------------------------------
    // 1.1 เข้าสู่ระบบ (Login) - ตรวจสอบกับฐานข้อมูล Cloudflare D1 จริง 100%
    // POST /api/auth/login
    // -------------------------------------------------------------
    if (path === '/auth/login' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email, englishName, username, identifier, password } = body;
      const rawInput = (englishName || username || identifier || email || '').trim();

      if (!rawInput) {
        return jsonResponse({ success: false, message: 'กรุณากรอกชื่อ-สกุล ภาษาอังกฤษ' }, 400);
      }
      if (!password) {
        return jsonResponse({ success: false, message: 'กรุณากรอกรหัสผ่าน' }, 400);
      }

      // ทำความสะอาดชื่อภาษาอังกฤษ เช่น ตัดคำนำหน้า Mr./Mrs./Ms./Miss และช่องว่างส่วนเกิน
      const cleanInput = rawInput.replace(/^(mr\.|mrs\.|ms\.|miss)\s+/i, '').replace(/\s+/g, ' ').trim();
      const parts = cleanInput.split(' ');
      const inputFirst = parts[0] || cleanInput;
      const inputLast = parts.slice(1).join(' ') || '';

      // ดึงข้อมูลผู้ใช้จากตาราง users ใน D1 โดยค้นหาจากชื่อ-สกุล ภาษาอังกฤษ (หรือ fallback ด้วย employee_code และ email)
      let user = await env.DB.prepare(`
        SELECT u.*, d.name_th as department_name, r.code as role_code
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        LEFT JOIN roles r ON u.role_id = r.role_id
        WHERE u.is_active = 1 AND (
          LOWER(TRIM(u.english_name)) = LOWER(?)
          OR LOWER(TRIM(u.english_name)) = LOWER(?)
          OR LOWER(TRIM(REPLACE(REPLACE(REPLACE(REPLACE(u.english_name, 'Mr. ', ''), 'Ms. ', ''), 'Mrs. ', ''), 'Miss ', ''))) = LOWER(?)
          OR LOWER(TRIM(COALESCE(u.first_name_en, '') || ' ' || COALESCE(u.last_name_en, ''))) = LOWER(?)
          OR LOWER(TRIM(COALESCE(u.first_name_en, '') || ' ' || COALESCE(u.last_name_en, ''))) = LOWER(?)
          OR (LOWER(TRIM(COALESCE(u.first_name_en, ''))) = LOWER(?) AND LOWER(TRIM(COALESCE(u.last_name_en, ''))) = LOWER(?))
          OR LOWER(TRIM(COALESCE(u.first_name_en, ''))) = LOWER(?)
          OR LOWER(u.email) = LOWER(?)
          OR LOWER(u.employee_code) = LOWER(?)
        )
        ORDER BY
          CASE
            WHEN LOWER(TRIM(u.english_name)) = LOWER(?) THEN 1
            WHEN LOWER(TRIM(COALESCE(u.first_name_en, '') || ' ' || COALESCE(u.last_name_en, ''))) = LOWER(?) THEN 2
            ELSE 3
          END
        LIMIT 1
      `).bind(
        rawInput,
        cleanInput,
        cleanInput,
        rawInput,
        cleanInput,
        inputFirst,
        inputLast,
        cleanInput,
        rawInput,
        rawInput,
        rawInput,
        cleanInput
      ).first().catch(() => null);

      // จัดการ Alias สำหรับ Admin และระบบกู้คืนบัญชีผู้ดูแลระบบฉุกเฉิน
      if (!user) {
        const lower = rawInput.toLowerCase();
        const isAdminAttempt = (
          lower === 'system administrator' ||
          lower === 'administrator' ||
          lower === 'admin' ||
          lower === 'admin@smartleave.com' ||
          lower === 'adm-001'
        );

        if (isAdminAttempt) {
          user = await env.DB.prepare(`
            SELECT u.*, d.name_th as department_name, r.code as role_code
            FROM users u
            LEFT JOIN departments d ON u.department_id = d.department_id
            LEFT JOIN roles r ON u.role_id = r.role_id
            WHERE (u.employee_code = 'ADM-001' OR u.role_id = 1) AND u.is_active = 1
            LIMIT 1
          `).first().catch(() => null);

          // กรณีฉุกเฉิน: หากระบบไม่มี Admin ใดๆ หลงเหลืออยู่เลย (0 Admin) ให้กู้คืนบัญชี ADM-001 อัตโนมัติทันที
          if (!user) {
            const anyActiveAdmin = await env.DB.prepare(
              "SELECT user_id FROM users WHERE (role_id = 1 OR role_id = 3) AND is_active = 1 LIMIT 1"
            ).first().catch(() => null);

            if (!anyActiveAdmin) {
              await seedMasterData(env.DB);
              user = await env.DB.prepare(`
                SELECT u.*, d.name_th as department_name, r.code as role_code
                FROM users u
                LEFT JOIN departments d ON u.department_id = d.department_id
                LEFT JOIN roles r ON u.role_id = r.role_id
                WHERE u.employee_code = 'ADM-001' AND u.is_active = 1
                LIMIT 1
              `).first().catch(() => null);
            }
          }
        }
      }

      // หากไม่พบบัญชีในฐานข้อมูล D1 ปฏิเสธการเข้าสู่ระบบทันที 100%!
      if (!user) {
        return jsonResponse({
          success: false,
          message: 'ไม่พบบัญชีผู้ใช้จากชื่อ-สกุล ภาษาอังกฤษนี้ กรุณาตรวจสอบการสะกดหรือสมัครสมาชิกใหม่',
        }, 401);
      }

      // ตรวจสอบความถูกต้องของรหัสผ่านด้วย PBKDF2-SHA256 (ไม่มีรหัสผ่าน backdoor)
      const pwCheck = await verifyPassword(password, user.password_hash, user);
      if (!pwCheck.valid) {
        return jsonResponse({
          success: false,
          message: 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง',
        }, 401);
      }

      // อัปเกรดรหัสผ่านเดิมเป็น PBKDF2 hash อัตโนมัติเมื่อล็อกอินสำเร็จ
      if (pwCheck.needsRehash) {
        const upgradedHash = await hashPassword(password);
        await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', '+7 hours') WHERE user_id = ?")
          .bind(upgradedHash, user.user_id).run().catch(() => { });
      }

      const gender = user.gender || (user.prefix?.includes('นาง') ? 'หญิง' : (user.prefix?.includes('นาย') ? 'ชาย' : ''));
      let prefix = user.prefix ? user.prefix.trim() : '';
      let cleanFn = (user.first_name || '').trim();
      const thaiPrefixes = [
        'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
        'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
        'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
      ];
      if (prefix && cleanFn.startsWith(prefix)) {
        while (cleanFn.startsWith(prefix)) {
          cleanFn = cleanFn.slice(prefix.length).trim();
        }
      }
      for (const p of thaiPrefixes) {
        if (cleanFn.startsWith(p)) {
          if (!prefix) prefix = p;
          cleanFn = cleanFn.slice(p.length).trim();
        }
      }
      const displayName = `${prefix}${cleanFn}${user.last_name ? ' ' + user.last_name : ''}`.trim();
      const prefixEn = user.prefix_en || (gender === 'ชาย' ? 'Mr.' : 'Ms.');
      const firstNameEn = user.first_name_en || (user.english_name ? parseEnglishName(user.english_name, gender, prefix).firstNameEn : '');
      const lastNameEn = user.last_name_en || (user.english_name ? parseEnglishName(user.english_name, gender, prefix).lastNameEn : '');
      const fullEnglishName = user.english_name || `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn}`.trim();

      // ตรวจสอบสถานะการยอมรับ PDPA จากฐานข้อมูล Cloudflare D1
      let pdpaAccepted = false;
      try {
        const consent = await env.DB.prepare(
          'SELECT consent_id FROM pdpa_consents WHERE user_id = ? AND (COALESCE(is_granted, 0) = 1 OR accepted_at IS NOT NULL) LIMIT 1'
        ).bind(user.user_id).first();
        if (consent) pdpaAccepted = true;
      } catch (e) { }

      const signedToken = await createAuthToken(user, env);

      return jsonResponse({
        success: true,
        token: signedToken,
        user: {
          id: `usr-${user.user_id}`,
          raw_id: user.user_id,
          pdpaAccepted,
          name: displayName,
          prefix: user.prefix || '',
          firstName: user.first_name || '',
          lastName: user.last_name || '',
          prefixEn,
          firstNameEn,
          lastNameEn,
          englishName: fullEnglishName,
          gender,
          employmentType: user.employment_type || 'ข้าราชการ',
          hireDate: user.hire_date || '',
          yearsOfService: resolveUserYearsOfService(user.hire_date, user.years_of_service ?? 0),
          email: user.email,
          phone: user.phone || '081-234-5678',
          title: user.position || (user.role_id === 3 ? 'ผู้อำนวยการกลุ่มงานบริหาร / ผู้อนุมัติ' : 'นักวิชาการสหกรณ์ปฏิบัติการ'),
          role: user.role_id === 1 ? 'admin' : (user.role_id === 3 ? 'approver' : 'employee'),
          department: user.department_name || 'สำนักงานสหกรณ์จังหวัดขอนแก่น',
          employeeId: user.employee_code,
          avatar: user.avatar_url || 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg',
        },
      });
    }

    // -------------------------------------------------------------
    // 1.1 ส่งรหัส OTP ทางอีเมล (Send OTP Email via Google Script or Resend)
    // POST /api/auth/send-otp
    // -------------------------------------------------------------
    if (path === '/auth/send-otp' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email } = body;
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return jsonResponse({ success: false, message: 'กรุณากรอกอีเมลที่ถูกต้อง' }, 400);
      }

      const cleanEmail = email.trim().toLowerCase();

      // ตรวจสอบว่ามีอีเมลนี้อยู่ในระบบหรือไม่
      const user = await env.DB.prepare(
        'SELECT user_id, prefix, first_name, last_name, english_name, email FROM users WHERE LOWER(TRIM(email)) = ?'
      ).bind(cleanEmail).first().catch((err) => {
        console.error('[send-otp find user error]:', err.message);
        return null;
      });

      if (!user) {
        return jsonResponse({
          success: false,
          message: 'ไม่พบที่อยู่อีเมลนี้ในระบบ SmartLeave กรุณาตรวจสอบอีเมลหรือติดต่อผู้ดูแลระบบ',
        }, 404);
      }

      // ดึงค่า URL ของ Google Apps Script หรือ API key จาก env หรือ system_settings
      let scriptUrl = env.GOOGLE_SCRIPT_URL || '';
      let resendApiKey = env.RESEND_API_KEY || '';

      try {
        const settingRows = await env.DB.prepare(
          "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('google_script_url', 'resend_api_key')"
        ).all().catch(() => ({ results: [] }));
        for (const row of (settingRows?.results || [])) {
          if (row.setting_key === 'google_script_url' && row.setting_value) {
            scriptUrl = row.setting_value;
          }
          if (row.setting_key === 'resend_api_key' && row.setting_value) {
            resendApiKey = row.setting_value;
          }
        }
      } catch (err) { }

      if (!scriptUrl && !resendApiKey) {
        return jsonResponse({
          success: false,
          message: 'ระบบยังไม่ได้ตั้งค่า GOOGLE_SCRIPT_URL (หรือ RESEND_API_KEY) กรุณาติดต่อผู้ดูแลระบบเพื่อเปิดใช้งานการส่ง OTP',
        }, 500);
      }

      // สุ่มรหัส OTP 6 หลัก
      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      // กำหนดหมดอายุ 5 นาที (ISO String)
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();

      // ตรวจสอบให้แน่ใจว่ามีตาราง password_reset_otps (พร้อมคอลัมน์ attempts)
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS password_reset_otps (
          otp_id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL,
          otp_code TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          is_used INTEGER DEFAULT 0,
          attempts INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now', '+7 hours'))
        )
      `).run().catch(() => { });
      await ensureTableColumns(env.DB, 'password_reset_otps', { attempts: 'INTEGER DEFAULT 0' }).catch(() => { });

      // Cooldown 60 วินาทีต่ออีเมลเพื่อป้องกันการสแปมขอ OTP ซ้ำ
      const recentOtp = await env.DB.prepare(
        "SELECT rowid FROM password_reset_otps WHERE TRIM(LOWER(email)) = ? AND created_at >= datetime('now', '+7 hours', '-60 seconds') LIMIT 1"
      ).bind(cleanEmail).first().catch(() => null);
      if (recentOtp) {
        return jsonResponse({
          success: false,
          message: 'กรุณารอ 60 วินาทีก่อนขอรหัส OTP ใหม่อีกครั้ง',
        }, 429);
      }

      // ยกเลิกรหัส OTP เดิมที่ยังไม่ได้ใช้ของอีเมลนี้
      await env.DB.prepare(
        "UPDATE password_reset_otps SET is_used = 1 WHERE TRIM(LOWER(email)) = ? AND (is_used = 0 OR is_used = '0' OR is_used IS NULL)"
      ).bind(cleanEmail).run().catch(() => { });

      // บันทึก OTP ลงตาราง
      const insertOtpRes = await env.DB.prepare(
        'INSERT INTO password_reset_otps (email, otp_code, expires_at, is_used) VALUES (?, ?, ?, 0)'
      ).bind(cleanEmail, otpCode, expiresAt).run().catch((err) => {
        console.error('[send-otp insert error]:', err?.message);
        return null;
      });

      if (!insertOtpRes) {
        return jsonResponse({
          success: false,
          message: 'ไม่สามารถบันทึกรหัส OTP ลงฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง',
        }, 500);
      }

      const userName = `${user.prefix || ''}${user.first_name || ''} ${user.last_name || ''}`.trim() || user.english_name || 'ผู้ใช้งาน';

      // ส่งอีเมลผ่าน Google Apps Script (หรือ Resend สำรอง)
      const sendResult = await sendOtpEmail({
        scriptUrl,
        apiKey: resendApiKey,
        toEmail: cleanEmail,
        otpCode,
        userName,
        fromEmail: env.RESEND_FROM_EMAIL || 'SmartLeave <onboarding@resend.dev>',
      });

      if (!sendResult.success) {
        return jsonResponse({
          success: false,
          message: sendResult.message || sendResult.error || 'ไม่สามารถส่งรหัส OTP ทางอีเมลได้ กรุณาลองใหม่อีกครั้ง',
        }, 500);
      }

      return jsonResponse({
        success: true,
        message: `ระบบได้ส่งรหัส OTP 6 หลักไปยังอีเมล ${cleanEmail} แล้ว รหัสมีอายุ 5 นาที`,
      });
    }

    // -------------------------------------------------------------
    // 1.2 ตรวจสอบรหัส OTP (Verify OTP Code)
    // POST /api/auth/verify-otp
    // -------------------------------------------------------------
    if (path === '/auth/verify-otp' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email, otp } = body;
      if (!email || !otp) {
        return jsonResponse({ success: false, message: 'กรุณาระบุอีเมลและรหัส OTP ให้ครบถ้วน' }, 400);
      }

      const cleanEmail = email.trim().toLowerCase();
      const cleanOtp = String(otp).trim().replace(/\D/g, '');

      if (cleanOtp.length < 6) {
        return jsonResponse({ success: false, message: 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก' }, 400);
      }

      // ดึงประวัติ OTP ทั้งหมดของอีเมลนี้ (5 รายการล่าสุด) เพื่อตรวจสอบสถานะอย่างละเอียด
      // ใช้ rowid, * เพื่อรองรับทั้งตารางที่ใช้ otp_id หรือ id
      let otpsForEmail = [];
      try {
        const queryRes = await env.DB.prepare(
          `SELECT rowid, * 
           FROM password_reset_otps 
           WHERE TRIM(LOWER(email)) = ? 
           ORDER BY rowid DESC LIMIT 5`
        ).bind(cleanEmail).all();
        otpsForEmail = queryRes?.results || [];
      } catch (err) {
        console.error('[verify-otp db query error]:', err?.message);
        return jsonResponse({
          success: false,
          message: `เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล D1: ${err?.message || 'DB Query Error'}`,
        }, 500);
      }

      // 1) หากไม่พบประวัติ OTP สำหรับอีเมลนี้เลย
      if (otpsForEmail.length === 0) {
        const userExists = await env.DB.prepare(
          'SELECT email FROM users WHERE TRIM(LOWER(email)) = ? LIMIT 1'
        ).bind(cleanEmail).first().catch(() => null);

        if (!userExists) {
          return jsonResponse({
            success: false,
            message: `ไม่พบที่อยู่อีเมล "${cleanEmail}" ในฐานข้อมูลผู้ใช้งาน กรุณาตรวจสอบอีเมลให้ถูกต้อง`,
          }, 404);
        }

        return jsonResponse({
          success: false,
          message: `ยังไม่มีประวัติการส่งรหัส OTP ไปยังอีเมล "${cleanEmail}" กรุณากดปุ่ม "ส่งรหัส OTP" ก่อน`,
        }, 400);
      }

      // 2) ตรวจสอบว่ารหัสที่กรอก ตรงกับ OTP รายการใดในประวัติของอีเมลนี้หรือไม่
      const matchingOtpRow = otpsForEmail.find((row) => {
        const dbCodeStr = String(row.otp_code).trim().replace(/\D/g, '');
        return dbCodeStr === cleanOtp || Number(dbCodeStr) === Number(cleanOtp);
      });

      if (!matchingOtpRow) {
        await ensureTableColumns(env.DB, 'password_reset_otps', { attempts: 'INTEGER DEFAULT 0' }).catch(() => { });
        const latestActive = otpsForEmail.find((r) => Number(r.is_used) === 0 || String(r.is_used) === '0' || r.is_used === null);
        if (latestActive) {
          const activeRowId = latestActive.rowid ?? latestActive.otp_id ?? latestActive.id;
          const nextAttempts = Number(latestActive.attempts || 0) + 1;
          if (nextAttempts >= 5) {
            await env.DB.prepare('UPDATE password_reset_otps SET attempts = ?, is_used = 1 WHERE rowid = ?')
              .bind(nextAttempts, activeRowId).run().catch(() => { });
            return jsonResponse({
              success: false,
              message: 'กรอกรหัส OTP ผิดเกินกำหนด (5 ครั้ง) รหัสนี้ถูกยกเลิกแล้ว กรุณาขอรหัส OTP ใหม่',
            }, 429);
          }
          await env.DB.prepare('UPDATE password_reset_otps SET attempts = ? WHERE rowid = ?')
            .bind(nextAttempts, activeRowId).run().catch(() => { });
        }
        return jsonResponse({
          success: false,
          message: 'รหัส OTP 6 หลักไม่ถูกต้อง กรุณาตรวจสอบรหัสล่าสุดจากอีเมลของคุณอีกครั้ง',
        }, 400);
      }

      // 3) หากรหัสตรง แต่ถูกใช้งานหรือถูกยกเลิกไปแล้ว (เช่น มีการกดขอรหัสใหม่ซ้ำ)
      if (Number(matchingOtpRow.is_used) === 1 || String(matchingOtpRow.is_used) === '1') {
        return jsonResponse({
          success: false,
          message: 'รหัส OTP นี้ถูกยกเลิกแล้ว (เนื่องจากมีการกดขอรหัสใหม่ซ้ำ หรือถูกใช้งานไปแล้ว) กรุณาใช้รหัส OTP จากอีเมลฉบับล่าสุด',
        }, 400);
      }

      // 4) ตรวจสอบเวลาหมดอายุ (5 นาที)
      const now = new Date();
      const expiresAt = new Date(matchingOtpRow.expires_at);
      if (Number.isNaN(expiresAt.getTime()) || now > expiresAt) {
        return jsonResponse({
          success: false,
          message: 'รหัส OTP นี้หมดอายุแล้ว (อายุการใช้งาน 5 นาที) กรุณากดขอรหัสใหม่อีกครั้ง',
        }, 400);
      }

      // รหัสถูกต้อง ครบถ้วน ไม่หมดอายุ และยังไม่ถูกใช้งาน
      const otpRecordId = matchingOtpRow.rowid ?? matchingOtpRow.otp_id ?? matchingOtpRow.id;
      return jsonResponse({
        success: true,
        message: 'ตรวจสอบรหัส OTP ถูกต้องเรียบร้อย',
        otpId: otpRecordId,
      });
    }

    // -------------------------------------------------------------
    // 1.3 รีเซ็ต/จัดการรหัสผ่าน (Reset Password - Admin & Self with OTP)
    // POST /api/auth/reset-password
    // -------------------------------------------------------------
    if (path === '/auth/reset-password' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email, userId, newPassword, otp } = body;
      if ((!email && !userId) || !newPassword) {
        return jsonResponse({ success: false, message: 'กรุณากรอกข้อมูลบัญชีผู้ใช้และรหัสผ่านใหม่' }, 400);
      }
      if (typeof newPassword !== 'string' || newPassword.trim().length < 8) {
        return jsonResponse({ success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
      }

      // บังคับความปลอดภัย: ต้องยืนยันด้วย OTP หรือต้องเป็นผู้ดูแลระบบ (Admin) ที่ล็อกอินอยู่เท่านั้น
      const isAdminReset = Boolean(authUser && authUser.isAdmin);
      if (!isAdminReset && (!otp || !email)) {
        return jsonResponse({
          success: false,
          message: 'กรุณายืนยันรหัส OTP จากอีเมลก่อนตั้งรหัสผ่านใหม่ (หรือดำเนินการผ่านบัญชีผู้ดูแลระบบ)',
        }, 401);
      }

      // หากไม่ใช่การรีเซ็ตโดย Admin (หรือมีการส่ง OTP มาด้วย) ให้ตรวจสอบความถูกต้องและหมดอายุของ OTP
      if (!isAdminReset || (otp && email)) {
        const cleanEmail = email.trim().toLowerCase();
        const cleanOtp = String(otp).trim().replace(/\D/g, '');

        let otpsForEmail = [];
        try {
          const queryRes = await env.DB.prepare(
            `SELECT rowid, * 
             FROM password_reset_otps 
             WHERE TRIM(LOWER(email)) = ? 
             ORDER BY rowid DESC LIMIT 5`
          ).bind(cleanEmail).all();
          otpsForEmail = queryRes?.results || [];
        } catch (err) {
          console.error('[reset-password otp error]:', err?.message);
        }

        const matchingOtpRow = otpsForEmail.find((row) => {
          const dbCodeStr = String(row.otp_code).trim().replace(/\D/g, '');
          return dbCodeStr === cleanOtp || Number(dbCodeStr) === Number(cleanOtp);
        });

        if (!matchingOtpRow) {
          await ensureTableColumns(env.DB, 'password_reset_otps', { attempts: 'INTEGER DEFAULT 0' }).catch(() => { });
          const latestActive = otpsForEmail.find((r) => Number(r.is_used) === 0 || String(r.is_used) === '0' || r.is_used === null);
          if (latestActive) {
            const activeRowId = latestActive.rowid ?? latestActive.otp_id ?? latestActive.id;
            const nextAttempts = Number(latestActive.attempts || 0) + 1;
            if (nextAttempts >= 5) {
              await env.DB.prepare('UPDATE password_reset_otps SET attempts = ?, is_used = 1 WHERE rowid = ?')
                .bind(nextAttempts, activeRowId).run().catch(() => { });
              return jsonResponse({
                success: false,
                message: 'กรอกรหัส OTP ผิดเกินกำหนด (5 ครั้ง) รหัสนี้ถูกยกเลิกแล้ว กรุณาขอรหัส OTP ใหม่',
              }, 429);
            }
            await env.DB.prepare('UPDATE password_reset_otps SET attempts = ? WHERE rowid = ?')
              .bind(nextAttempts, activeRowId).run().catch(() => { });
          }
          return jsonResponse({ success: false, message: 'รหัส OTP ไม่ถูกต้อง กรุณาตรวจสอบรหัสจากอีเมลล่าสุดอีกครั้ง' }, 400);
        }

        if (Number(matchingOtpRow.is_used) === 1 || String(matchingOtpRow.is_used) === '1') {
          return jsonResponse({ success: false, message: 'รหัส OTP นี้ถูกใช้งานหรือถูกยกเลิกไปแล้ว กรุณากดขอรหัสใหม่' }, 400);
        }

        const now = new Date();
        const expiresAt = new Date(matchingOtpRow.expires_at);
        if (Number.isNaN(expiresAt.getTime()) || now > expiresAt) {
          return jsonResponse({ success: false, message: 'รหัส OTP นี้หมดอายุแล้ว (อายุการใช้งาน 5 นาที) กรุณากดขอรหัสใหม่' }, 400);
        }

        // ทำเครื่องหมายว่า OTP ถูกใช้งานแล้ว (ใช้ rowid เพื่อรองรับทั้ง otp_id และ id)
        const otpRecordId = matchingOtpRow.rowid ?? matchingOtpRow.otp_id ?? matchingOtpRow.id;
        await env.DB.prepare('UPDATE password_reset_otps SET is_used = 1 WHERE rowid = ?')
          .bind(otpRecordId).run().catch(() => { });
      }

      const hashedNewPassword = await hashPassword(newPassword.trim());

      let updateResult = null;
      if (isAdminReset && !otp) {
        if (userId) {
          const cleanId = String(userId).replace(/^usr-/, '');
          if (/^\d+$/.test(cleanId)) {
            updateResult = await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE user_id = ?")
              .bind(hashedNewPassword, Number(cleanId)).run().catch(() => null);
          }
          if (!updateResult || updateResult.meta?.changes === 0) {
            updateResult = await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE employee_code = ?")
              .bind(hashedNewPassword, String(userId).trim()).run().catch(() => null);
          }
        }
        if ((!updateResult || updateResult.meta?.changes === 0) && email) {
          updateResult = await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE LOWER(TRIM(email)) = ?")
            .bind(hashedNewPassword, String(email).trim().toLowerCase()).run().catch(() => null);
        }
      } else {
        // บังคับความปลอดภัย: เมื่อรีเซ็ตด้วย OTP ต้องเปลี่ยนรหัสผ่านเฉพาะบัญชีที่มีอีเมลตรงกับ OTP เท่านั้น (ไม่สนใจ body.userId)
        updateResult = await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE LOWER(TRIM(email)) = ?")
          .bind(hashedNewPassword, String(email).trim().toLowerCase()).run().catch(() => null);
      }

      if (!updateResult || updateResult.meta?.changes === 0) {
        return jsonResponse({ success: false, message: 'ไม่พบบัญชีผู้ใช้นี้ในระบบ' }, 404);
      }
      return jsonResponse({ success: true, message: 'บันทึกรหัสผ่านใหม่เรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // 1.4 การตั้งค่าระบบอีเมลและ OTP (Email & OTP Settings)
    // GET /api/settings/email-config, POST /api/settings/email-config
    // -------------------------------------------------------------
    if (path === '/settings/email-config' && method === 'GET') {
      let googleScriptUrl = env.GOOGLE_SCRIPT_URL || '';
      let resendApiKey = env.RESEND_API_KEY ? 'configured' : '';
      let adminNotificationEmail = '';
      try {
        const rows = await env.DB.prepare("SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('google_script_url', 'resend_api_key', 'admin_notification_email')").all().catch(() => ({ results: [] }));
        for (const r of (rows.results || [])) {
          if (r.setting_key === 'google_script_url' && r.setting_value) googleScriptUrl = r.setting_value;
          if (r.setting_key === 'resend_api_key' && r.setting_value) resendApiKey = 'configured';
          if (r.setting_key === 'admin_notification_email' && r.setting_value) adminNotificationEmail = r.setting_value;
        }
      } catch (err) { }
      return jsonResponse({
        success: true,
        googleScriptUrl: googleScriptUrl ? `${googleScriptUrl.slice(0, 35)}...` : '',
        adminNotificationEmail,
        isGoogleScriptConfigured: Boolean(googleScriptUrl),
        isResendConfigured: Boolean(resendApiKey),
        activeProvider: googleScriptUrl ? 'google_script' : (resendApiKey ? 'resend' : 'none'),
      });
    }

    if (path === '/settings/email-config' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { googleScriptUrl, resendApiKey, adminNotificationEmail } = body;
      if (googleScriptUrl !== undefined) {
        await env.DB.prepare(
          "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('google_script_url', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
        ).bind(String(googleScriptUrl).trim()).run().catch(() => { });
      }
      if (resendApiKey !== undefined) {
        await env.DB.prepare(
          "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('resend_api_key', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
        ).bind(String(resendApiKey).trim()).run().catch(() => { });
      }
      if (adminNotificationEmail !== undefined) {
        await env.DB.prepare(
          "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('admin_notification_email', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
        ).bind(String(adminNotificationEmail).trim()).run().catch(() => { });
      }
      return jsonResponse({ success: true, message: 'บันทึกการตั้งค่าระบบอีเมลเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // 1.5 การตั้งค่าพิกัดกรอกแบบฟอร์ม PDF (PDF Layout Settings)
    // GET /api/settings/pdf-layouts, POST /api/settings/pdf-layouts
    // -------------------------------------------------------------
    if (path === '/settings/pdf-layouts' && method === 'GET') {
      let layouts = null;
      let updatedAt = null;
      try {
        const row = await env.DB.prepare(
          "SELECT setting_value, updated_at FROM system_settings WHERE setting_key = 'pdf_layouts_v1'"
        ).first().catch(() => null);
        if (row && row.setting_value) {
          layouts = JSON.parse(row.setting_value);
          updatedAt = row.updated_at || null;
        }
      } catch (err) {
        layouts = null;
      }
      return jsonResponse({
        success: true,
        layouts,
        updatedAt,
      });
    }

    if (path === '/settings/pdf-layouts' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { layouts, reset } = body;

      if (reset || layouts === null) {
        await env.DB.prepare("DELETE FROM system_settings WHERE setting_key = 'pdf_layouts_v1'")
          .run()
          .catch(() => { });
        return jsonResponse({
          success: true,
          layouts: null,
          message: 'รีเซ็ตพิกัดแบบฟอร์ม PDF กลับเป็นค่าเริ่มต้นเรียบร้อยแล้ว',
        });
      }

      if (!layouts || typeof layouts !== 'object') {
        return jsonResponse({ success: false, message: 'รูปแบบข้อมูลพิกัด PDF ไม่ถูกต้อง' }, 400);
      }

      const serialized = JSON.stringify(layouts);
      await env.DB.prepare(
        "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('pdf_layouts_v1', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
      )
        .bind(serialized)
        .run()
        .catch(() => { });

      return jsonResponse({
        success: true,
        layouts,
        message: 'บันทึกตำแหน่งกรอกแบบฟอร์ม PDF ลงฐานข้อมูลเรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 1.6 การจัดการวันหยุดโดยผู้ดูแลระบบ (Admin Custom Holidays)
    // GET /api/settings/holidays, POST /api/settings/holidays
    // -------------------------------------------------------------
    if (path === '/settings/holidays' && method === 'GET') {
      let holidays = [];
      let updatedAt = null;
      try {
        const row = await env.DB.prepare(
          "SELECT setting_value, updated_at FROM system_settings WHERE setting_key = 'custom_holidays_v1'"
        ).first().catch(() => null);
        if (row && row.setting_value) {
          const parsed = JSON.parse(row.setting_value);
          if (Array.isArray(parsed)) holidays = parsed;
          updatedAt = row.updated_at || null;
        }
      } catch (err) {
        holidays = [];
      }
      return jsonResponse({
        success: true,
        holidays,
        updatedAt,
      });
    }

    if (path === '/settings/holidays' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { holidays } = body;

      if (!Array.isArray(holidays)) {
        return jsonResponse({ success: false, message: 'รูปแบบข้อมูลวันหยุดไม่ถูกต้อง' }, 400);
      }

      const serialized = JSON.stringify(holidays);
      await env.DB.prepare(
        "INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES ('custom_holidays_v1', ?, datetime('now', 'localtime')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at"
      )
        .bind(serialized)
        .run()
        .catch(() => { });

      return jsonResponse({
        success: true,
        holidays,
        message: 'บันทึกข้อมูลวันหยุดลงฐานข้อมูลเรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 1.7 ระบบสรุปรายวันเข้ากลุ่ม LINE OA (LINE Messaging API)
    // GET/POST /api/settings/line-config
    // GET /api/line/daily-summary-preview
    // POST /api/line/send-daily-summary
    // POST /api/line/webhook
    // -------------------------------------------------------------
    if (path === '/settings/line-config' && method === 'GET') {
      const cfg = await loadLineOaConfig(env);
      const token = String(cfg.channelAccessToken || '').trim();
      return jsonResponse({
        success: true,
        config: {
          hasToken: Boolean(token),
          tokenPreview: token ? `${token.slice(0, 8)}...${token.slice(-6)}` : '',
          groupId: cfg.groupId || '',
          enabled: Boolean(cfg.enabled),
          sendTime: cfg.sendTime || '08:30',
          onlyApproved: Boolean(cfg.onlyApproved),
          skipWeekendsAndHolidays: cfg.skipWeekendsAndHolidays !== false,
          skipIfEmpty: Boolean(cfg.skipIfEmpty),
          detectedGroups: Array.isArray(cfg.detectedGroups) ? cfg.detectedGroups : [],
          lastSentDate: cfg.lastSentDate || '',
          lastSentAt: cfg.lastSentAt || '',
          lastStatus: cfg.lastStatus || '',
        },
      });
    }

    if (path === '/settings/line-config' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const prev = await loadLineOaConfig(env);
      const next = {
        ...prev,
        ...(body.channelAccessToken !== undefined && String(body.channelAccessToken).trim() !== ''
          ? { channelAccessToken: String(body.channelAccessToken).trim() }
          : {}),
        ...(body.clearToken ? { channelAccessToken: '' } : {}),
        ...(body.groupId !== undefined ? { groupId: String(body.groupId).trim() } : {}),
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(body.sendTime !== undefined && /^\d{2}:\d{2}$/.test(String(body.sendTime).trim())
          ? { sendTime: String(body.sendTime).trim() }
          : {}),
        ...(body.onlyApproved !== undefined ? { onlyApproved: Boolean(body.onlyApproved) } : {}),
        ...(body.skipWeekendsAndHolidays !== undefined
          ? { skipWeekendsAndHolidays: Boolean(body.skipWeekendsAndHolidays) }
          : {}),
        ...(body.skipIfEmpty !== undefined ? { skipIfEmpty: Boolean(body.skipIfEmpty) } : {}),
      };
      await saveLineOaConfig(env.DB, next);
      return jsonResponse({
        success: true,
        message: 'บันทึกการตั้งค่ากลุ่ม LINE OA เรียบร้อยแล้ว',
      });
    }

    if (path === '/line/daily-summary-preview' && method === 'GET') {
      const targetDate = url.searchParams.get('date') || getThailandNowParts().isoDate;
      const onlyApprovedParam = url.searchParams.get('onlyApproved');
      const cfg = await loadLineOaConfig(env);
      const onlyApproved =
        onlyApprovedParam !== null
          ? onlyApprovedParam === '1' || onlyApprovedParam === 'true'
          : Boolean(cfg.onlyApproved);
      const summary = await buildDailyLeaveSummaryForLine(env.DB, targetDate, { onlyApproved });
      return jsonResponse({ success: true, ...summary });
    }

    if (path === '/line/send-daily-summary' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const result = await dispatchDailyLineSummary(env, {
        targetDate: body.date || null,
        overrideGroupId: body.groupId !== undefined && String(body.groupId).trim() !== '' ? String(body.groupId).trim() : null,
        onlyApproved: body.onlyApproved !== undefined ? Boolean(body.onlyApproved) : null,
        isCron: false,
      });
      if (!result.success) {
        return jsonResponse(
          {
            success: false,
            message: result.error || (result.errors || []).join('; ') || 'ไม่สามารถส่งข้อความเข้ากลุ่ม LINE ได้',
            errors: result.errors || [],
          },
          400
        );
      }
      return jsonResponse({
        success: true,
        message: `ส่งสรุปผู้ลางานประจำวันเข้ากลุ่ม LINE สำเร็จ (${result.sentCount} กลุ่ม • ผู้ลา ${result.summary.totalPeople} คน)`,
        ...result,
      });
    }

    // -------------------------------------------------------------
    // ทดสอบส่งอีเมลระบบ (Test Email Dispatcher)
    // POST /api/settings/test-email
    // -------------------------------------------------------------
    if (path === '/settings/test-email' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email } = body;
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return jsonResponse({ success: false, message: 'กรุณาระบุที่อยู่อีเมลที่ต้องการทดสอบส่ง' }, 400);
      }
      const testResult = await sendSmartLeaveEmail({
        env,
        toEmail: email.trim(),
        toName: 'ผู้ทดสอบระบบ',
        subject: '[SmartLeave] ทดสอบการส่งอีเมลแจ้งเตือนระบบ',
        htmlContent: `<div style="font-family: sans-serif; padding: 20px; line-height: 1.6;">
          <h2 style="color: #15803d;">✅ ทดสอบการส่งอีเมล SmartLeave สำเร็จ</h2>
          <p>นี่คืออีเมลทดสอบการเชื่อมต่อระบบแจ้งเตือน SmartLeave สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
          <p><strong>เวลาที่ส่ง:</strong> ${formatThaiDateTimeBE(new Date())}</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="font-size: 12px; color: #64748b;">อีเมลนี้ส่งผ่านระบบบริการอีเมลอัตโนมัติของ SmartLeave</p>
        </div>`,
        textContent: `ทดสอบการส่งอีเมล SmartLeave สำเร็จ เมื่อ ${formatThaiDateTimeBE(new Date())}`,
      });

      if (testResult.success) {
        return jsonResponse({ success: true, message: `ส่งอีเมลทดสอบไปยัง ${email} สำเร็จเรียบร้อย (${testResult.provider})` });
      }
      return jsonResponse({ success: false, message: `ส่งอีเมลทดสอบไม่สำเร็จ: ${testResult.error || 'กรุณาตรวจสอบ GOOGLE_SCRIPT_URL หรือ RESEND_API_KEY'}` }, 500);
    }

    // -------------------------------------------------------------
    // 1.3 เปลี่ยนรหัสผ่านสำหรับผู้ใช้งาน (Change Password - Self)
    // POST /api/auth/change-password
    // -------------------------------------------------------------
    if (path === '/auth/change-password' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { email, userId, currentPassword, newPassword } = body;
      if (!currentPassword || !newPassword) {
        return jsonResponse({ success: false, message: 'กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่' }, 400);
      }
      if (typeof newPassword !== 'string' || newPassword.trim().length < 8) {
        return jsonResponse({ success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
      }

      // ตรวจสอบสิทธิ์เจ้าของบัญชี (ห้ามพนักงานเปลี่ยนรหัสผ่านของผู้อื่น)
      let user = null;
      if (userId) {
        const cleanId = String(userId).replace(/^usr-/, '');
        if (/^\d+$/.test(cleanId)) {
          user = await env.DB.prepare('SELECT user_id, email, password_hash FROM users WHERE user_id = ?').bind(Number(cleanId)).first().catch(() => null);
        }
        if (!user) {
          user = await env.DB.prepare('SELECT user_id, email, password_hash FROM users WHERE employee_code = ?').bind(String(userId).trim()).first().catch(() => null);
        }
      }
      if (!user && email) {
        user = await env.DB.prepare('SELECT user_id, email, password_hash FROM users WHERE LOWER(email) = LOWER(?)').bind(String(email).trim()).first().catch(() => null);
      }

      if (!authUser.isAdmin) {
        if ((userId || email) && (!user || Number(user.user_id) !== Number(authUser.userId))) {
          return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์เปลี่ยนรหัสผ่านของผู้อื่น' }, 403);
        }
        if (!user) {
          user = await env.DB.prepare('SELECT user_id, email, password_hash FROM users WHERE user_id = ?').bind(authUser.userId).first().catch(() => null);
        }
      }

      if (!user) {
        return jsonResponse({ success: false, message: 'ไม่พบบัญชีผู้ใช้งานในระบบ' }, 404);
      }

      const pwCheck = await verifyPassword(currentPassword, user.password_hash, user);
      if (!pwCheck.valid) {
        return jsonResponse({ success: false, message: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }, 400);
      }

      const hashedNewPassword = await hashPassword(newPassword.trim());
      await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE user_id = ?")
        .bind(hashedNewPassword, user.user_id).run();

      return jsonResponse({ success: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // 2. ลงทะเบียนพนักงานใหม่ (Register) - เพิ่มลง D1 100% พร้อม Auto-Migrate
    // POST /api/auth/register
    // -------------------------------------------------------------
    if (path === '/auth/register' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      let {
        firstName, lastName, fullName, prefix,
        prefixEn, firstNameEn, lastNameEn, englishName,
        employeeCode, email, department, position, title, gender, employmentType, yearsOfService, years_of_service, phone, password
      } = body;

      const rawThai = (typeof fullName === 'string' && fullName.trim()) || '';
      const cleanThai = sanitizeThaiNameParts({
        prefix,
        firstName,
        lastName,
        fullName: rawThai,
        gender
      });
      prefix = cleanThai.prefix;
      firstName = cleanThai.firstName;
      lastName = cleanThai.lastName;

      // จัดการแยกชื่อภาษาอังกฤษ (prefix_en, first_name_en, last_name_en)
      if ((!firstNameEn || !lastNameEn) && englishName) {
        const parsedEn = parseEnglishName(englishName, gender, prefix);
        prefixEn = prefixEn || parsedEn.prefixEn;
        firstNameEn = firstNameEn || parsedEn.firstNameEn;
        lastNameEn = lastNameEn || parsedEn.lastNameEn;
      }
      if (!prefixEn) {
        prefixEn = (gender === 'ชาย' || prefix?.includes('นาย')) ? 'Mr.' : ((prefix?.includes('นาง') && !prefix?.includes('นางสาว')) ? 'Mrs.' : 'Ms.');
      }
      const fullEnglishName = englishName || `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn || ''} ${lastNameEn || ''}`.trim();

      const userGender = gender || (prefix?.includes('นาง') ? 'หญิง' : 'ชาย');
      const empType = employmentType || 'ข้าราชการ';
      const rawRegHireDate = body.hireDate ?? body.hire_date;
      const userHireDate = (typeof rawRegHireDate === 'string' && rawRegHireDate.trim()) ? rawRegHireDate.trim() : null;

      // ตรวจสอบความถูกต้องของข้อมูลสมัครสมาชิก
      if (typeof password !== 'string' || password.trim().length < 8) {
        return jsonResponse({ success: false, message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
      }
      const rawRegEmail = typeof email === 'string' ? email.trim() : '';
      if (!rawRegEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawRegEmail)) {
        return jsonResponse({ success: false, message: 'กรุณาระบุรูปแบบอีเมลให้ถูกต้อง' }, 400);
      }
      if (!firstName && !rawThai && !firstNameEn && !englishName) {
        return jsonResponse({ success: false, message: 'กรุณาระบุชื่อผู้ใช้งาน' }, 400);
      }
      if (userHireDate && !isValidIsoDate(userHireDate)) {
        return jsonResponse({ success: false, message: 'รูปแบบวันที่เริ่มงานไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
      }

      const userYearsOfService = resolveUserYearsOfService(userHireDate, yearsOfService ?? years_of_service ?? 0);
      const jobPosition = resolvePositionValue(title, position, 'เจ้าหน้าที่สหกรณ์');
      const avatarUrl = 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg';

      // กำหนดรหัสพนักงานและตรวจสอบความซ้ำซ้อน
      let finalEmpCode = employeeCode ? String(employeeCode).trim() : `EMP-${Date.now().toString().slice(-4)}`;
      const existingCode = await env.DB.prepare('SELECT user_id FROM users WHERE employee_code = ?')
        .bind(finalEmpCode).first().catch(() => null);
      if (existingCode) {
        finalEmpCode = `EMP-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
      }

      const regEmail = rawRegEmail;

      // ตรวจสอบความซ้ำซ้อนของอีเมลในฐานข้อมูล
      const existingEmail = await env.DB.prepare('SELECT user_id, email FROM users WHERE LOWER(email) = LOWER(?)')
        .bind(regEmail).first().catch(() => null);
      if (existingEmail) {
        return jsonResponse({
          success: false,
          message: `อีเมล ${regEmail} มีผู้ใช้งานในระบบแล้ว กรุณาใช้อีเมลอื่นหรือเข้าสู่ระบบ`
        }, 400);
      }

      // ค้นหา department_id หรือเพิ่มแผนกใหม่หากยังไม่มี
      const deptId = await resolveOrCreateDepartmentId(env.DB, department, 1);

      // ตรวจสอบและเพิ่มคอลัมน์ใหม่ใน users อัตโนมัติ (Dynamic Migration)
      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);

      // ไม่อนุญาตให้สมัครสมาชิกสาธารณะเป็น Admin/Approver เอง (ต้องเป็น Admin ล็อกอินอยู่เท่านั้น)
      const requestedRoleId = (body.role === 'admin' || body.role === 'SYSTEM_ADMIN' || body.roleId === 1 || body.role_id === 1)
        ? 1
        : ((body.role === 'approver' || body.role === 'APPROVER' || body.roleId === 3 || body.role_id === 3) ? 3 : 4);
      const finalRoleId = (authUser && authUser.isAdmin) ? requestedRoleId : 4;
      const hashedRegPassword = await hashPassword(password || '12345678');

      let insert;
      try {
        insert = await env.DB.prepare(`
          INSERT INTO users (employee_code, email, password_hash, prefix, first_name, last_name, prefix_en, first_name_en, last_name_en, english_name, gender, employment_type, hire_date, years_of_service, phone, role_id, department_id, position, avatar_url, is_active)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).bind(
          finalEmpCode,
          regEmail,
          hashedRegPassword,
          prefix || '',
          firstName || 'เจ้าหน้าที่',
          lastName || '',
          prefixEn || 'Mr.',
          firstNameEn || '',
          lastNameEn || '',
          fullEnglishName || '',
          userGender,
          empType,
          userHireDate,
          userYearsOfService,
          phone || '081-999-8888',
          finalRoleId,
          deptId,
          jobPosition,
          avatarUrl
        ).run();
      } catch (insertErr) {
        console.error('[Register Insert Error]:', insertErr.message);
        return jsonResponse({
          success: false,
          message: `ไม่สามารถบันทึกข้อมูลสมาชิกลงฐานข้อมูลได้: ${insertErr.message}`
        }, 500);
      }

      let newUserId = insert?.meta?.last_row_id || insert?.meta?.lastRowId;
      if (!newUserId) {
        const created = await env.DB.prepare('SELECT user_id FROM users WHERE employee_code = ? OR LOWER(email) = LOWER(?)')
          .bind(finalEmpCode, regEmail).first().catch(() => null);
        if (created && created.user_id) newUserId = created.user_id;
      }

      // สร้างโควตาวันลาเริ่มต้นประจำปีให้พนักงานใหม่ใน D1
      if (newUserId) {
        const currentYear = extractFiscalYear();
        const isGov = empType === 'พนักงานราชการ';
        const vacQuota = getVacationQuotaByRule(empType, userYearsOfService);
        const matQuota = userGender === 'ชาย' ? 0.0 : 90.0;
        const sicQuota = isGov ? 999.0 : 60.0;
        const perQuota = isGov ? 10.0 : 45.0;
        try {
          await env.DB.batch([
            env.DB.prepare('INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (?, 1, ?, ?, 0.0, ?)').bind(newUserId, currentYear, vacQuota, vacQuota),
            env.DB.prepare('INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (?, 2, ?, ?, 0.0, ?)').bind(newUserId, currentYear, sicQuota, sicQuota),
            env.DB.prepare('INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (?, 3, ?, ?, 0.0, ?)').bind(newUserId, currentYear, perQuota, perQuota),
            env.DB.prepare('INSERT OR IGNORE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, used_days, remaining_days) VALUES (?, 4, ?, ?, 0.0, ?)').bind(newUserId, currentYear, matQuota, matQuota),
          ]);
        } catch (qErr) {
          console.log('[Register Quota Init Note]:', qErr.message);
        }
      }

      return jsonResponse({
        success: true,
        user: {
          id: `usr-${newUserId}`,
          raw_id: newUserId,
          name: `${prefix}${firstName} ${lastName}`.trim(),
          prefix,
          firstName,
          lastName,
          prefixEn,
          firstNameEn,
          lastNameEn,
          englishName: fullEnglishName,
          gender: userGender,
          employmentType: empType,
          hireDate: userHireDate || '',
          yearsOfService: userYearsOfService,
          title: jobPosition,
          email: regEmail,
          phone: phone || '081-999-8888',
          role: 'employee',
          department: department || 'สำนักงานสหกรณ์จังหวัดขอนแก่น',
          employeeId: finalEmpCode,
          avatar: avatarUrl,
        },
      });
    }

    // -------------------------------------------------------------
    // 3. ดึงรายการคำขอลางานทั้งหมด (Get Leaves)
    // GET /api/leaves
    // -------------------------------------------------------------
    if (path === '/leaves' && method === 'GET') {
      await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });
      const { results } = await env.DB.prepare(`
        SELECT 
          lr.request_id as id,
          lr.request_no,
          lr.user_id,
          lr.user_id as userId,
          COALESCE(u.employee_code, ('USR-' || lr.user_id)) as employeeId,
          COALESCE(u.email, '') as employeeEmail,
          COALESCE(((CASE WHEN u.prefix IS NOT NULL AND u.prefix != '' THEN u.prefix ELSE '' END) || u.first_name || ' ' || u.last_name), ('ผู้ใช้งานรหัส #' || lr.user_id)) as employeeName,
          COALESCE(d.name_th, 'สำนักงานสหกรณ์จังหวัดขอนแก่น') as department,
          lt.name_th as type,
          lt.code as typeKey,
          CASE WHEN lr.start_date = lr.end_date THEN lr.start_date ELSE (lr.start_date || ' ถึง ' || lr.end_date) END as dateRange,
          lr.start_date as startDate,
          lr.end_date as endDate,
          lr.total_days as days,
          lr.status as dbStatus,
          lr.review_stage as reviewStage,
          lr.reason,
          COALESCE(lr.contact_address, '') as contactAddress,
          COALESCE(lr.rejection_reason, '') as note,
          COALESCE(lr.attachment_url, '') as attachmentUrl,
          COALESCE(lr.attachment_name, '') as attachmentName,
          COALESCE(lr.attachment_name, CASE WHEN lr.attachment_url IS NOT NULL AND lr.attachment_url != '' THEN 'เอกสารแนบ.pdf' ELSE '' END) as attachment,
          COALESCE(lr.cancel_status, '') as cancelStatus,
          COALESCE(lr.cancel_reason, '') as cancelReason,
          COALESCE(lr.cancel_attachment_url, '') as cancelAttachmentUrl,
          COALESCE(lr.cancel_attachment_name, '') as cancelAttachmentName,
          COALESCE(lr.cancel_requested_at, '') as cancelRequestedAt,
          COALESCE(lr.cancel_decided_at, '') as cancelDecidedAt,
          COALESCE(lr.cancel_remark, '') as cancelRemark,
          COALESCE(lr.cancel_start_date, '') as cancelStartDate,
          COALESCE(lr.cancel_end_date, '') as cancelEndDate,
          COALESCE(lr.cancel_dates, '') as cancelDates,
          COALESCE(lr.cancel_days, 0) as cancelDays,
          COALESCE(
            CASE WHEN sub.user_id IS NOT NULL THEN ((CASE WHEN sub.prefix IS NOT NULL AND sub.prefix != '' THEN sub.prefix ELSE '' END) || sub.first_name || ' ' || sub.last_name) END,
            NULLIF(lr.substitute_name, ''),
            ''
          ) as substitute,
          CASE WHEN app.user_id IS NOT NULL THEN ((CASE WHEN app.prefix IS NOT NULL AND app.prefix != '' THEN app.prefix ELSE '' END) || app.first_name || ' ' || app.last_name) ELSE '' END as approver,
          COALESCE(lr.approved_at, '') as approvedDate,
          lr.created_at as appliedDate
        FROM leave_requests lr
        LEFT JOIN users u ON lr.user_id = u.user_id
        JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
        LEFT JOIN departments d ON u.department_id = d.department_id
        LEFT JOIN users sub ON lr.substitute_user_id = sub.user_id
        LEFT JOIN users app ON lr.approver_id = app.user_id
        ORDER BY lr.created_at DESC, lr.request_id DESC
      `).all();

      const formattedLeaves = (results || []).map((row) => {
        const displayStatus = mapDbRowToDisplayStatus(row.dbStatus, row.reviewStage);
        const { dbStatus, reviewStage, ...rest } = row;
        const cancelDatesArr = parseCancelDatesList(rest.cancelDates, rest.cancelStartDate, rest.cancelEndDate);
        const isOwnOrAdmin = authUser.isAdmin || Number(rest.user_id ?? rest.userId) === Number(authUser.userId);
        return {
          ...rest,
          ...(isOwnOrAdmin
            ? {}
            : {
                reason: '',
                contactAddress: '',
                note: '',
                attachmentUrl: '',
                attachmentName: '',
                attachment: '',
                cancelReason: '',
                cancelRemark: '',
                cancelAttachmentUrl: '',
                cancelAttachmentName: '',
              }),
          cancelDates: cancelDatesArr,
          cancelDateRange: formatCancelDatesBEWorker(cancelDatesArr, rest.cancelStartDate, rest.cancelEndDate, rest.cancelDays),
          dateRange: formatThaiDateRangeBE(rest.startDate, rest.endDate, rest.days) || rest.dateRange,
          approvedDate: rest.approvedDate || null,
          status: displayStatus,
        };
      });

      return jsonResponse(formattedLeaves);
    }

    // -------------------------------------------------------------
    // 3.0 ดึงรายชื่อพนักงานทั้งหมด (Get All Employees)
    // GET /api/employees
    // -------------------------------------------------------------
    if (path === '/employees' && method === 'GET') {
      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);
      const urlObj = new URL(request.url);
      const yearQuery = urlObj.searchParams.get('year') || urlObj.searchParams.get('fiscalYear');
      const currentYear = yearQuery ? extractFiscalYear(yearQuery) : extractFiscalYear();
      const { results } = await env.DB.prepare(`
        SELECT 
          u.user_id as raw_id,
          ('usr-' || u.user_id) as id,
          ((CASE WHEN u.prefix IS NOT NULL AND u.prefix != '' THEN u.prefix ELSE '' END) || u.first_name || ' ' || u.last_name) as name,
          COALESCE(u.prefix, '') as prefix,
          COALESCE(u.first_name, '') as firstName,
          COALESCE(u.last_name, '') as lastName,
          COALESCE(u.prefix_en, '') as prefixEn,
          COALESCE(u.first_name_en, '') as firstNameEn,
          COALESCE(u.last_name_en, '') as lastNameEn,
          COALESCE(u.english_name, ((CASE WHEN u.prefix_en IS NOT NULL AND u.prefix_en != '' THEN u.prefix_en || ' ' ELSE '' END) || COALESCE(u.first_name_en, '') || ' ' || COALESCE(u.last_name_en, ''))) as englishName,
          COALESCE(u.gender, CASE WHEN u.prefix LIKE '%นาง%' THEN 'หญิง' ELSE 'ชาย' END) as gender,
          COALESCE(u.employment_type, 'ข้าราชการ') as employmentType,
          COALESCE(u.hire_date, '') as hireDate,
          COALESCE(u.years_of_service, 0) as yearsOfService,
          u.email,
          COALESCE(u.phone, '081-234-5678') as phone,
          u.employee_code as employeeId,
          COALESCE(u.position, 'เจ้าหน้าที่สหกรณ์') as title,
          COALESCE(d.name_th, 'สำนักงานสหกรณ์จังหวัดขอนแก่น') as department,
          COALESCE(u.avatar_url, 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg') as avatar,
          CASE WHEN u.role_id = 1 THEN 'admin' WHEN u.role_id = 3 THEN 'approver' ELSE 'employee' END as role,
          COALESCE(q_vacation.total_quota, CASE WHEN u.employment_type = 'พนักงานราชการ' THEN CASE WHEN COALESCE(u.years_of_service, 0) >= 1 THEN 15.0 ELSE 10.0 END WHEN COALESCE(u.years_of_service, 0) >= 10 THEN 30.0 WHEN COALESCE(u.years_of_service, 0) >= 1 THEN 20.0 ELSE 10.0 END) as vacationLimit,
          COALESCE(q_vacation.used_days, 0.0) as vacationUsed,
          COALESCE(q_vacation.remaining_days, CASE WHEN u.employment_type = 'พนักงานราชการ' THEN CASE WHEN COALESCE(u.years_of_service, 0) >= 1 THEN 15.0 ELSE 10.0 END WHEN COALESCE(u.years_of_service, 0) >= 10 THEN 30.0 WHEN COALESCE(u.years_of_service, 0) >= 1 THEN 20.0 ELSE 10.0 END) as vacationRem,
          COALESCE(q_personal.total_quota, CASE WHEN u.employment_type = 'พนักงานราชการ' THEN 10.0 ELSE 45.0 END) as personalLimit,
          COALESCE(q_personal.used_days, 0.0) as personalUsed,
          COALESCE(q_personal.remaining_days, CASE WHEN u.employment_type = 'พนักงานราชการ' THEN 10.0 ELSE 45.0 END) as personalRem,
          CASE WHEN u.employment_type = 'พนักงานราชการ' THEN 999.0 ELSE COALESCE(q_sick.total_quota, 60.0) END as sickLimit,
          COALESCE(q_sick.used_days, 0.0) as sickUsed,
          CASE WHEN u.employment_type = 'พนักงานราชการ' THEN 999.0 ELSE COALESCE(q_sick.remaining_days, 60.0) END as sickRem,
          COALESCE(q_maternity.total_quota, CASE WHEN u.gender = 'ชาย' OR u.prefix LIKE 'นาย%' THEN 0.0 ELSE 90.0 END) as maternityLimit,
          COALESCE(q_maternity.used_days, 0.0) as maternityUsed,
          COALESCE(q_maternity.remaining_days, CASE WHEN u.gender = 'ชาย' OR u.prefix LIKE 'นาย%' THEN 0.0 ELSE 90.0 END) as maternityRem,
          'ปกติ' as status
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        LEFT JOIN employee_leave_quotas q_vacation ON u.user_id = q_vacation.user_id AND q_vacation.leave_type_id = 1 AND q_vacation.fiscal_year = ?
        LEFT JOIN employee_leave_quotas q_personal ON u.user_id = q_personal.user_id AND q_personal.leave_type_id = 3 AND q_personal.fiscal_year = ?
        LEFT JOIN employee_leave_quotas q_sick ON u.user_id = q_sick.user_id AND q_sick.leave_type_id = 2 AND q_sick.fiscal_year = ?
        LEFT JOIN employee_leave_quotas q_maternity ON u.user_id = q_maternity.user_id AND q_maternity.leave_type_id = 4 AND q_maternity.fiscal_year = ?
        WHERE u.is_active = 1
        ORDER BY u.user_id ASC
      `).bind(currentYear, currentYear, currentYear, currentYear).all();

      // ดึงโควตาและยอดใช้จริงของประเภทการลาที่เหลือทั้ง 7 ประเภท (5-11: อุปสมบท, ตรวจเลือกฯ, ช่วยเหลือภริยาฯ, ศึกษาดูงาน, ระหว่างประเทศ, ติดตามคู่สมรส, ฟื้นฟูฯ)
      const EXTRA_QUOTA_DEFAULTS = {
        paternity: { maleOnly: true, defaultLimit: 15.0 },
        ordination: { maleOnly: true, defaultLimit: 120.0 },
        military: { maleOnly: true, defaultLimit: 7.0 },
        study: { maleOnly: false, defaultLimit: 1460.0 },
        international: { maleOnly: false, defaultLimit: 1460.0 },
        spouse: { maleOnly: false, defaultLimit: 730.0 },
        rehab: { maleOnly: false, defaultLimit: 365.0 },
      };

      const extraQuotaMap = new Map();
      const extraUsedFallbackMap = new Map();

      const extraQuotasRes = await env.DB.prepare(`
        SELECT q.user_id, LOWER(lt.code) as code, q.total_quota, q.used_days, q.remaining_days
        FROM employee_leave_quotas q
        JOIN leave_types lt ON q.leave_type_id = lt.leave_type_id
        WHERE q.fiscal_year = ?
          AND LOWER(lt.code) IN ('ordination', 'military', 'paternity', 'study', 'international', 'spouse', 'rehab')
      `).bind(currentYear).all().catch(() => ({ results: [] }));

      for (const qRow of (extraQuotasRes?.results || [])) {
        const keyCode = qRow.code === 'hajj' ? 'ordination' : qRow.code;
        extraQuotaMap.set(`${qRow.user_id}:${keyCode}`, qRow);
      }

      const approvedExtraLeavesRes = await env.DB.prepare(`
        SELECT lr.user_id, LOWER(lt.code) as code, lr.start_date, lr.total_days
        FROM leave_requests lr
        JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
        WHERE lr.status = 'approved'
          AND LOWER(lt.code) IN ('ordination', 'hajj', 'military', 'paternity', 'study', 'international', 'spouse', 'rehab')
      `).all().catch(() => ({ results: [] }));

      for (const lrRow of (approvedExtraLeavesRes?.results || [])) {
        if (extractFiscalYear(lrRow.start_date) !== Number(currentYear)) continue;
        const keyCode = lrRow.code === 'hajj' ? 'ordination' : lrRow.code;
        const mapKey = `${lrRow.user_id}:${keyCode}`;
        extraUsedFallbackMap.set(mapKey, (extraUsedFallbackMap.get(mapKey) || 0) + Number(lrRow.total_days || 0));
      }

      const employeesList = (results || []).map((row) => {
        let cleanFn = (row.firstName || '').trim();
        let pfx = (row.prefix || '').trim();
        const thaiPrefixes = ['นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.'];
        for (const p of thaiPrefixes) {
          if (cleanFn.startsWith(p)) {
            if (!pfx) pfx = p;
            cleanFn = cleanFn.slice(p.length).trim();
          }
        }
        let cleanName = (row.name || '').replace(/^((นางสาว|น\.ส\.|นาง|นาย|ดร\.|ศ\.|รศ\.|ผศ\.)\s*)+/g, (match) => {
          for (const p of thaiPrefixes) {
            if (match.includes(p)) return p;
          }
          return match;
        });
        if (!cleanName) cleanName = `${pfx}${cleanFn} ${row.lastName || ''}`.trim();
        const computedYears = resolveUserYearsOfService(row.hireDate, row.yearsOfService ?? 0);
        const rawGender = String(row.gender || '').trim().toLowerCase();
        const isMale =
          rawGender === 'ชาย' || rawGender === 'male'
            ? true
            : (rawGender === 'หญิง' || rawGender === 'female'
              ? false
              : (String(pfx || '').includes('นาย') || /\bMr\./i.test(String(row.englishName || ''))));

        const extraFields = {};
        for (const [code, meta] of Object.entries(EXTRA_QUOTA_DEFAULTS)) {
          const mapKey = `${row.raw_id}:${code}`;
          if (meta.maleOnly && !isMale) {
            extraFields[`${code}Limit`] = 0;
            extraFields[`${code}Used`] = 0;
            extraFields[`${code}Rem`] = 0;
            continue;
          }
          const qRow = extraQuotaMap.get(mapKey);
          const fallbackUsed = extraUsedFallbackMap.get(mapKey) || 0;
          if (qRow) {
            const total = Number(qRow.total_quota ?? meta.defaultLimit);
            const used = Math.max(Number(qRow.used_days ?? 0), fallbackUsed);
            const rem = Math.max(0, total - used);
            extraFields[`${code}Limit`] = total;
            extraFields[`${code}Used`] = used;
            extraFields[`${code}Rem`] = rem;
          } else {
            extraFields[`${code}Limit`] = meta.defaultLimit;
            extraFields[`${code}Used`] = fallbackUsed;
            extraFields[`${code}Rem`] = Math.max(0, meta.defaultLimit - fallbackUsed);
          }
        }

        const isOwnOrAdmin = authUser.isAdmin || Number(row.raw_id) === Number(authUser.userId);
        if (!isOwnOrAdmin) {
          const maskedExtra = {};
          for (const code of Object.keys(EXTRA_QUOTA_DEFAULTS)) {
            maskedExtra[`${code}Limit`] = 0;
            maskedExtra[`${code}Used`] = 0;
            maskedExtra[`${code}Rem`] = 0;
          }
          return {
            ...row,
            ...maskedExtra,
            phone: '',
            email: '',
            hireDate: '',
            yearsOfService: 0,
            vacationLimit: 0,
            vacationUsed: 0,
            vacationRem: 0,
            personalLimit: 0,
            personalUsed: 0,
            personalRem: 0,
            sickLimit: 0,
            sickUsed: 0,
            sickRem: 0,
            maternityLimit: 0,
            maternityUsed: 0,
            maternityRem: 0,
            prefix: pfx,
            firstName: cleanFn,
            name: cleanName,
          };
        }

        return {
          ...row,
          ...extraFields,
          prefix: pfx,
          firstName: cleanFn,
          name: cleanName,
          hireDate: row.hireDate || '',
          yearsOfService: computedYears,
        };
      });

      return jsonResponse(employeesList);
    }

    // -------------------------------------------------------------
    // 3.0.1 เพิ่มพนักงานใหม่โดย Admin (Create Employee)
    // POST /api/employees
    // -------------------------------------------------------------
    if (path === '/employees' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      let {
        prefix, firstName, lastName, fullName,
        prefixEn, firstNameEn, lastNameEn, englishName,
        employeeCode, email, phone, title, position, department,
        gender, employmentType, hireDate, hire_date, yearsOfService, years_of_service, role, password,
        vacationLimit, personalLimit, sickLimit, maternityLimit
      } = body;

      const rawThai = (typeof fullName === 'string' && fullName.trim()) || '';
      const cleanThai = sanitizeThaiNameParts({
        prefix,
        firstName,
        lastName,
        fullName: rawThai,
        gender
      });
      prefix = cleanThai.prefix;
      firstName = cleanThai.firstName;
      lastName = cleanThai.lastName;

      if ((!firstNameEn || !lastNameEn) && englishName) {
        const parsedEn = parseEnglishName(englishName, gender, prefix);
        prefixEn = prefixEn || parsedEn.prefixEn;
        firstNameEn = firstNameEn || parsedEn.firstNameEn;
        lastNameEn = lastNameEn || parsedEn.lastNameEn;
      }
      if (!prefixEn) {
        prefixEn = (gender === 'ชาย' || prefix?.includes('นาย')) ? 'Mr.' : ((prefix?.includes('นาง') && !prefix?.includes('นางสาว')) ? 'Mrs.' : 'Ms.');
      }
      const fullEnglishName = englishName || `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn || ''} ${lastNameEn || ''}`.trim();

      const empCode = employeeCode || `EMP-${Date.now().toString().slice(-4)}`;
      const jobPosition = resolvePositionValue(title, position, 'เจ้าหน้าที่สหกรณ์');
      const userGender = gender || (prefix?.includes('นาง') ? 'หญิง' : 'ชาย');
      const empType = employmentType || 'ข้าราชการ';
      const userHireDate = (typeof hireDate === 'string' && hireDate.trim())
        ? hireDate.trim()
        : ((typeof hire_date === 'string' && hire_date.trim()) ? hire_date.trim() : null);
      const userYearsOfService = resolveUserYearsOfService(userHireDate, yearsOfService ?? years_of_service ?? 0);
      const roleId = (role === 'admin' || role === 'SYSTEM_ADMIN') ? 1 : ((role === 'approver' || role === 'APPROVER') ? 3 : 4);
      const userEmail = (email && String(email).trim()) ? String(email).trim().toLowerCase() : `${empCode.toLowerCase()}@smartleave.com`;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) {
        return jsonResponse({ success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' }, 400);
      }
      if (userHireDate && !isValidIsoDate(userHireDate)) {
        return jsonResponse({ success: false, message: 'รูปแบบวันที่เริ่มงานไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
      }
      if (password !== undefined && password !== null && String(password).trim() !== '' && String(password).trim().length < 8) {
        return jsonResponse({ success: false, message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
      }
      const dupEmp = await env.DB.prepare(
        'SELECT user_id, email, employee_code FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?) LIMIT 1'
      ).bind(userEmail, empCode).first().catch(() => null);
      if (dupEmp) {
        return jsonResponse({ success: false, message: 'อีเมลหรือรหัสพนักงานนี้มีอยู่ในระบบแล้ว' }, 400);
      }
      const userPhone = phone || '081-234-5678';
      const avatarUrl = 'https://i.pinimg.com/736x/f5/47/d8/f547d800625af9056d62efe8969aeea0.jpg';

      const deptId = await resolveOrCreateDepartmentId(env.DB, department, 6);

      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);

      const hashedEmpPassword = await hashPassword((password && String(password).trim()) ? String(password).trim() : '12345678');

      const insertRes = await env.DB.prepare(`
        INSERT INTO users (employee_code, email, password_hash, prefix, first_name, last_name, prefix_en, first_name_en, last_name_en, english_name, gender, employment_type, hire_date, years_of_service, phone, role_id, department_id, position, avatar_url, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).bind(
        empCode,
        userEmail,
        hashedEmpPassword,
        prefix || '',
        firstName || 'เจ้าหน้าที่',
        lastName || '',
        prefixEn || '',
        firstNameEn || '',
        lastNameEn || '',
        fullEnglishName || '',
        userGender,
        empType,
        userHireDate,
        userYearsOfService,
        userPhone,
        roleId,
        deptId,
        jobPosition,
        avatarUrl
      ).run();

      const newUserId = insertRes.meta?.last_row_id;
      const isGov = empType === 'พนักงานราชการ';
      const defaultVac = getVacationQuotaByRule(empType, userYearsOfService);
      const defaultPer = isGov ? 10.0 : 45.0;
      const defaultSic = isGov ? 999.0 : 60.0;
      const vacLim = vacationLimit !== undefined ? Number(vacationLimit) : defaultVac;
      const perLim = personalLimit !== undefined ? Number(personalLimit) : defaultPer;
      const sicLim = sickLimit !== undefined ? Number(sickLimit) : defaultSic;
      const matLim = maternityLimit !== undefined ? Number(maternityLimit) : (userGender === 'ชาย' ? 0.0 : 90.0);

      if (newUserId) {
        const curYear = extractFiscalYear();
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, remaining_days, used_days) VALUES (?, 1, ?, ?, ?, 0.0)")
            .bind(newUserId, curYear, vacLim, vacLim),
          env.DB.prepare("INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, remaining_days, used_days) VALUES (?, 2, ?, ?, ?, 0.0)")
            .bind(newUserId, curYear, sicLim, sicLim),
          env.DB.prepare("INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, remaining_days, used_days) VALUES (?, 3, ?, ?, ?, 0.0)")
            .bind(newUserId, curYear, perLim, perLim),
          env.DB.prepare("INSERT OR REPLACE INTO employee_leave_quotas (user_id, leave_type_id, fiscal_year, total_quota, remaining_days, used_days) VALUES (?, 4, ?, ?, ?, 0.0)")
            .bind(newUserId, curYear, matLim, matLim),
        ]).catch(() => { });
      }

      return jsonResponse({
        success: true,
        message: 'เพิ่มพนักงานใหม่ลง Cloudflare D1 เรียบร้อยแล้ว',
        employee: {
          id: `usr-${newUserId}`,
          raw_id: newUserId,
          employeeId: empCode,
          name: `${prefix || ''}${firstName || ''} ${lastName || ''}`.trim(),
          prefix: prefix || '',
          firstName: firstName || '',
          lastName: lastName || '',
          prefixEn: prefixEn || '',
          firstNameEn: firstNameEn || '',
          lastNameEn: lastNameEn || '',
          englishName: fullEnglishName || '',
          email: userEmail,
          phone: userPhone,
          title: jobPosition,
          department: department || 'กลุ่มส่งเสริมสหกรณ์ 1',
          gender: userGender,
          employmentType: empType,
          hireDate: userHireDate || '',
          yearsOfService: userYearsOfService,
          role: roleId === 1 ? 'admin' : (roleId === 3 ? 'approver' : 'employee'),
          vacationLimit: vacLim,
          vacationUsed: 0,
          vacationRem: vacLim,
          personalLimit: perLim,
          personalUsed: 0,
          personalRem: perLim,
          sickLimit: sicLim,
          sickUsed: 0,
          sickRem: sicLim,
          maternityLimit: matLim,
          maternityUsed: 0,
          maternityRem: matLim,
          avatar: avatarUrl
        }
      });
    }

    // -------------------------------------------------------------
    // 3.0.2 แก้ไขข้อมูลพนักงานโดย Admin (Update Employee Profile & Quota)
    // PUT or POST /api/employees/:id
    // -------------------------------------------------------------
    if (path.match(/^\/employees\/([^/]+)$/) && (method === 'PUT' || method === 'POST') && !path.endsWith('/quotas')) {
      const idMatch = path.match(/^\/employees\/([^/]+)$/);
      const empIdStr = idMatch[1];
      const body = await request.json().catch(() => ({}));

      const cleanId = empIdStr.replace(/^usr-/, '');
      let user = null;
      if (/^\d+$/.test(cleanId)) {
        user = await env.DB.prepare('SELECT user_id, employee_code, email, gender, prefix, employment_type, hire_date, years_of_service FROM users WHERE user_id = ?').bind(Number(cleanId)).first().catch(() => null);
      }
      if (!user) {
        user = await env.DB.prepare('SELECT user_id, employee_code, email, gender, prefix, employment_type, hire_date, years_of_service FROM users WHERE employee_code = ? OR LOWER(email) = LOWER(?)')
          .bind(empIdStr, empIdStr).first().catch(() => null);
      }

      if (!user) {
        return jsonResponse({ error: 'ไม่พบพนักงานที่ต้องการแก้ไข' }, 404);
      }

      const uId = user.user_id;
      let {
        prefix, firstName, lastName, name, fullName,
        prefixEn, firstNameEn, lastNameEn, englishName,
        phone, title, position, department, gender, employmentType, hireDate, hire_date, yearsOfService, years_of_service, role, avatar, email
      } = body;
      const hasHireDateField = hireDate !== undefined || hire_date !== undefined;
      const nextHireDate = hasHireDateField
        ? (String(hireDate ?? hire_date ?? '').trim() || null)
        : (user.hire_date ?? null);
      if (nextHireDate && !isValidIsoDate(nextHireDate)) {
        return jsonResponse({ success: false, message: 'รูปแบบวันที่เริ่มงานไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
      }
      if (avatar !== undefined && avatar !== null && !isSafeAttachmentUrl(avatar)) {
        return jsonResponse({ success: false, message: 'รูปแบบรูปภาพโปรไฟล์หรือ URL ไม่ปลอดภัยหรือไม่รองรับ' }, 400);
      }
      const rawPwInput = body.newPassword !== undefined ? body.newPassword : body.password;
      if (rawPwInput !== undefined && rawPwInput !== null && String(rawPwInput).trim() !== '' && String(rawPwInput).trim().length < 8) {
        return jsonResponse({ success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
      }
      const yearsFromHire = calculateYearsFromHireDate(nextHireDate);
      const parsedYears =
        yearsFromHire !== null
          ? yearsFromHire
          : (yearsOfService !== undefined && yearsOfService !== null && yearsOfService !== ''
            ? Math.max(0, Number(yearsOfService) || 0)
            : (years_of_service !== undefined && years_of_service !== null && years_of_service !== ''
              ? Math.max(0, Number(years_of_service) || 0)
              : null));

      // จัดการตรวจสอบและอัปเดตอีเมล (หากแอดมินแก้ไขอีเมลพนักงาน)
      let updateEmail = (typeof email === 'string' && email.trim()) ? email.trim().toLowerCase() : null;
      if (updateEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updateEmail)) {
        return jsonResponse({ success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' }, 400);
      }
      if (updateEmail && updateEmail !== user.email?.toLowerCase()) {
        const dupUser = await env.DB.prepare('SELECT user_id FROM users WHERE LOWER(email) = ? AND user_id != ?')
          .bind(updateEmail, uId).first().catch(() => null);
        if (dupUser) {
          return jsonResponse({ error: 'อีเมลนี้ถูกใช้งานโดยบัญชีอื่นในระบบแล้ว' }, 400);
        }
      }

      const rawThai = (typeof name === 'string' && name.trim()) || (typeof fullName === 'string' && fullName.trim()) || '';
      const cleanThai = sanitizeThaiNameParts({
        prefix: prefix || user.prefix,
        firstName,
        lastName,
        fullName: rawThai,
        gender: gender || user.gender
      });
      prefix = cleanThai.prefix;
      firstName = cleanThai.firstName;
      lastName = cleanThai.lastName;

      if (firstNameEn || lastNameEn) {
        prefixEn = (typeof prefixEn === 'string' && prefixEn.trim()) ? prefixEn.trim() : (gender === 'ชาย' ? 'Mr.' : 'Ms.');
        firstNameEn = (typeof firstNameEn === 'string') ? firstNameEn.trim() : '';
        lastNameEn = (typeof lastNameEn === 'string') ? lastNameEn.trim() : '';
      } else if (englishName && typeof englishName === 'string') {
        const parsedEn = parseEnglishName(englishName, gender, prefix);
        prefixEn = parsedEn.prefixEn;
        firstNameEn = parsedEn.firstNameEn;
        lastNameEn = parsedEn.lastNameEn;
      }
      const fullEn = englishName || (firstNameEn ? `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn || ''}`.trim() : null);

      let roleId = null;
      if (role) {
        roleId = (role === 'admin' || role === 'SYSTEM_ADMIN') ? 1 : ((role === 'approver' || role === 'APPROVER') ? 3 : 4);
      }

      const deptId = await resolveOrCreateDepartmentId(env.DB, department, null);
      const nextPosition = resolvePositionValue(title, position, null);

      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);

      await env.DB.prepare(`
        UPDATE users
        SET prefix = COALESCE(?, prefix),
            first_name = COALESCE(?, first_name),
            last_name = COALESCE(?, last_name),
            prefix_en = COALESCE(?, prefix_en),
            first_name_en = COALESCE(?, first_name_en),
            last_name_en = COALESCE(?, last_name_en),
            english_name = COALESCE(?, english_name),
            gender = COALESCE(?, gender),
            employment_type = COALESCE(?, employment_type),
            hire_date = ?,
            years_of_service = COALESCE(?, years_of_service),
            email = COALESCE(?, email),
            phone = COALESCE(?, phone),
            position = COALESCE(?, position),
            department_id = COALESCE(?, department_id),
            role_id = COALESCE(?, role_id),
            avatar_url = COALESCE(?, avatar_url),
            updated_at = datetime('now', 'localtime')
        WHERE user_id = ?
      `).bind(
        prefix ?? null,
        firstName ?? null,
        lastName ?? null,
        prefixEn ?? null,
        firstNameEn ?? null,
        lastNameEn ?? null,
        fullEn ?? null,
        gender ?? null,
        employmentType ?? null,
        nextHireDate,
        parsedYears,
        updateEmail ?? null,
        phone ?? null,
        nextPosition,
        deptId ?? null,
        roleId ?? null,
        avatar ?? null,
        uId
      ).run();

      // หากแอดมินกำหนดรหัสผ่านใหม่มาด้วย ให้อัปเดตรหัสผ่านแบบ PBKDF2 hash ลงตาราง users ทันที
      const rawPassword = body.newPassword || body.password;
      if (rawPassword && typeof rawPassword === 'string' && rawPassword.trim().length >= 8) {
        const hashedEmpPw = await hashPassword(rawPassword.trim());
        await env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE user_id = ?")
          .bind(hashedEmpPw, uId).run().catch((e) => console.log('[Update Emp Password Note]:', e.message));
      }

      // หากมีการส่งโควตาวันลามาด้วย หรือมีการเปลี่ยนประเภทการจ้างงาน/อายุงาน/เพศ ให้ปรับปรุงพร้อมกัน
      const curYear = extractFiscalYear();
      const effectiveGender = gender || user.gender || (user.prefix?.includes('นาย') ? 'ชาย' : 'หญิง');
      const effectiveEmpType = employmentType || user.employment_type || 'ข้าราชการ';
      const effectiveYears = parsedYears !== null ? parsedYears : Number(user.years_of_service ?? 0);
      const defaultVac = getVacationQuotaByRule(effectiveEmpType, effectiveYears);
      const defaultPer = effectiveEmpType === 'พนักงานราชการ' ? 10.0 : 45.0;
      const defaultSic = effectiveEmpType === 'พนักงานราชการ' ? 999.0 : 60.0;
      const defaultMat = (effectiveGender === 'ชาย' || String(effectiveGender).toLowerCase() === 'male') ? 0.0 : 90.0;

      const empTypeChanged = employmentType !== undefined && employmentType !== null && String(employmentType).trim() !== String(user.employment_type || '').trim();
      const genderChanged = gender !== undefined && gender !== null && String(gender).trim() !== String(user.gender || '').trim();
      const hireOrYearsChanged = (parsedYears !== null && parsedYears !== Number(user.years_of_service ?? 0)) || (nextHireDate !== (user.hire_date ?? null));

      const vacLimitToSave = body.vacationLimit !== undefined ? body.vacationLimit : ((empTypeChanged || hireOrYearsChanged) ? defaultVac : undefined);
      const sicLimitToSave = body.sickLimit !== undefined ? body.sickLimit : (empTypeChanged ? defaultSic : undefined);
      const perLimitToSave = body.personalLimit !== undefined ? body.personalLimit : (empTypeChanged ? defaultPer : undefined);
      const matLimitToSave = body.maternityLimit !== undefined ? body.maternityLimit : (genderChanged ? defaultMat : undefined);

      await upsertEmployeeQuotaType(env.DB, uId, 1, curYear, defaultVac, vacLimitToSave, body.vacationUsed, body.vacationRem);
      await upsertEmployeeQuotaType(env.DB, uId, 2, curYear, defaultSic, sicLimitToSave, body.sickUsed, body.sickRem);
      await upsertEmployeeQuotaType(env.DB, uId, 3, curYear, defaultPer, perLimitToSave, body.personalUsed, body.personalRem);
      await upsertEmployeeQuotaType(env.DB, uId, 4, curYear, defaultMat, matLimitToSave, body.maternityUsed, body.maternityRem);

      return jsonResponse({
        success: true,
        message: 'อัปเดตข้อมูลพนักงานใน Cloudflare D1 เรียบร้อยแล้ว'
      });
    }

    // -------------------------------------------------------------
    // 3.0.3 ลบ / ระงับการใช้งานพนักงานโดย Admin (Delete Employee)
    // DELETE /api/employees/:id
    // -------------------------------------------------------------
    if (path.match(/^\/employees\/([^/]+)$/) && method === 'DELETE') {
      const idMatch = path.match(/^\/employees\/([^/]+)$/);
      const empIdStr = idMatch[1];
      const cleanId = empIdStr.replace(/^usr-/, '');

      let user = null;
      if (/^\d+$/.test(cleanId)) {
        user = await env.DB.prepare('SELECT user_id, role_id, employee_code, email FROM users WHERE user_id = ?').bind(Number(cleanId)).first().catch(() => null);
      }
      if (!user) {
        user = await env.DB.prepare('SELECT user_id, role_id, employee_code, email FROM users WHERE employee_code = ? OR LOWER(email) = LOWER(?)').bind(empIdStr, empIdStr).first().catch(() => null);
      }

      if (!user) {
        return jsonResponse({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งานที่ต้องการลบในระบบ Cloudflare D1' }, 404);
      }

      // ตรวจสอบเงื่อนไขการลบบัญชีผู้ดูแลระบบ (Admin)
      const isAdminTarget = user.role_id === 1 || user.employee_code === 'ADM-001';
      if (isAdminTarget) {
        // ตรวจสอบว่ามีบัญชีผู้ดูแลระบบ (Admin) อื่นที่ยังคงเปิดใช้งานอยู่ในระบบหรือไม่
        const otherAdmin = await env.DB.prepare(
          'SELECT user_id FROM users WHERE (role_id = 1 OR role_id = 3) AND is_active = 1 AND user_id != ? LIMIT 1'
        ).bind(user.user_id).first().catch(() => null);

        if (!otherAdmin) {
          return jsonResponse({
            success: false,
            message: 'ไม่สามารถลบบัญชีผู้ดูแลระบบ (Admin) คนเดียวในระบบได้ กรุณาสร้างหรือแต่งตั้งบัญชีผู้ดูแลระบบอื่นก่อนดำเนินการ',
          }, 400);
        }
      }

      // เก็บสำเนาข้อมูลพนักงาน (พร้อมโควตาและประวัติการลา) ลงถังขยะ 1 ปี (365 วัน) ก่อนลบออกจากตารางหลัก
      await ensureTrashTable(env.DB);
      const fullUserRow = await env.DB.prepare(`
        SELECT u.*, d.name_th as department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        WHERE u.user_id = ?
      `).bind(user.user_id).first().catch(() => null);
      const userQuotasRes = await env.DB.prepare('SELECT * FROM employee_leave_quotas WHERE user_id = ?')
        .bind(user.user_id).all().catch(() => ({ results: [] }));
      const userLeavesRes = await env.DB.prepare('SELECT * FROM leave_requests WHERE user_id = ?')
        .bind(user.user_id).all().catch(() => ({ results: [] }));

      const fullName = fullUserRow
        ? `${fullUserRow.prefix || ''}${fullUserRow.first_name || ''} ${fullUserRow.last_name || ''}`.trim()
        : (user.employee_code || user.email);
      const empSubtitleParts = [
        user.employee_code,
        user.email,
        fullUserRow?.department_name || '',
      ].filter(Boolean);
      const empLeavesCount = (userLeavesRes.results || []).length;
      if (empLeavesCount > 0) {
        empSubtitleParts.push(`ประวัติการลา ${empLeavesCount} รายการ`);
      }

      const rawDeletedBy = request.headers.get('X-Deleted-By');
      const deletedByName = rawDeletedBy ? decodeURIComponent(rawDeletedBy) : 'ผู้ดูแลระบบ';

      const trashInsert = await env.DB.prepare(`
        INSERT INTO trash_bin (
          entity_type, entity_id, title, subtitle, deleted_by, payload_json, deleted_at, expires_at
        )
        VALUES (
          'employee', ?, ?, ?, ?, ?,
          datetime('now', '+7 hours'),
          datetime('now', '+7 hours', '+365 days')
        )
      `).bind(
        String(user.user_id),
        fullName || 'พนักงาน',
        empSubtitleParts.join(' • '),
        deletedByName,
        JSON.stringify({
          user: fullUserRow || user,
          quotas: userQuotasRes.results || [],
          leaveRequests: userLeavesRes.results || [],
          display: {
            employeeName: fullName,
            employeeCode: user.employee_code,
            email: user.email,
            department: fullUserRow?.department_name || '',
            position: fullUserRow?.position || '',
            leaveCount: empLeavesCount,
          },
        })
      ).run();

      // ลบข้อมูลผู้ใช้งานออกจากตารางหลัก (ข้อมูลถูกสำรองไว้ในถังขยะแล้ว 365 วัน)
      await env.DB.batch([
        env.DB.prepare('DELETE FROM employee_leave_quotas WHERE user_id = ?').bind(user.user_id),
        env.DB.prepare('DELETE FROM notifications WHERE user_id = ?').bind(user.user_id),
        env.DB.prepare('DELETE FROM leave_requests WHERE user_id = ?').bind(user.user_id),
        env.DB.prepare('DELETE FROM users WHERE user_id = ?').bind(user.user_id),
      ]);

      return jsonResponse({
        success: true,
        movedToTrash: true,
        trashId: trashInsert?.meta?.last_row_id || null,
        message: 'ย้ายข้อมูลพนักงานไปยังถังขยะแล้ว (เก็บไว้ 1 ปีก่อนลบถาวร)',
      });
    }

    // -------------------------------------------------------------
    // 3.1 ดึงโควตาวันลา (Get Quotas)
    // GET /api/quotas
    // -------------------------------------------------------------
    if (path === '/quotas' && method === 'GET') {
      const qUserId = url.searchParams.get('userId');
      const qEmpId = url.searchParams.get('employeeId');
      const qEmail = url.searchParams.get('email');
      const qYearParam = url.searchParams.get('year');
      const qYear = qYearParam ? extractFiscalYear(qYearParam) : extractFiscalYear();

      let user = null;
      if (qUserId) {
        const cleanUid = String(qUserId).replace(/^usr-/, '').trim();
        if (/^\d+$/.test(cleanUid)) {
          user = await env.DB.prepare('SELECT user_id FROM users WHERE user_id = ? LIMIT 1').bind(Number(cleanUid)).first().catch(() => null);
        }
      }
      if (!user && (qEmpId || qEmail)) {
        user = await env.DB.prepare('SELECT user_id FROM users WHERE LOWER(employee_code) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1')
          .bind(qEmpId || '', qEmail || '').first().catch(() => null);
      }

      if (!authUser.isAdmin) {
        if ((qUserId || qEmpId || qEmail) && (!user || Number(user.user_id) !== Number(authUser.userId))) {
          return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์ดูโควตาวันลาของผู้อื่น' }, 403);
        }
        user = { user_id: authUser.userId };
      } else if (!user) {
        return jsonResponse([]);
      }
      const userId = user.user_id;

      const { results } = await env.DB.prepare(`
        SELECT 
          lt.code as typeKey,
          lt.name_th as name,
          q.total_quota as totalLimit,
          q.used_days as used,
          q.remaining_days as remaining,
          lt.color_hex as color
        FROM employee_leave_quotas q
        JOIN leave_types lt ON q.leave_type_id = lt.leave_type_id
        WHERE q.user_id = ? AND q.fiscal_year = ?
      `).bind(userId, qYear).all();

      return jsonResponse(results || []);
    }

    // -------------------------------------------------------------
    // 3.2 อัปเดตโควตาวันลาพนักงาน (Update Employee Quotas)
    // PUT or POST /api/employees/:id/quotas
    // -------------------------------------------------------------
    if (path.match(/^\/employees\/([^/]+)\/quotas$/) && (method === 'PUT' || method === 'POST')) {
      const idMatch = path.match(/^\/employees\/([^/]+)\/quotas$/);
      const rawParam = idMatch[1];
      const cleanId = rawParam.replace(/^usr-/, '').trim();
      const body = await request.json().catch(() => ({}));
      const currentYear = extractFiscalYear(body.year || body.fiscalYear);

      let user = null;
      if (/^\d+$/.test(cleanId)) {
        user = await env.DB.prepare('SELECT user_id, gender, prefix, employment_type FROM users WHERE user_id = ? LIMIT 1').bind(Number(cleanId)).first().catch(() => null);
      }
      if (!user) {
        user = await env.DB.prepare('SELECT user_id, gender, prefix, employment_type FROM users WHERE LOWER(employee_code) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1')
          .bind(rawParam, body.email || rawParam).first().catch(() => null);
      }
      if (!user && body.email) {
        user = await env.DB.prepare('SELECT user_id, gender, prefix, employment_type FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1')
          .bind(body.email).first().catch(() => null);
      }

      if (user) {
        const isGov = user.employment_type === 'พนักงานราชการ';
        const defaultPer = isGov ? 10.0 : 45.0;
        const defaultSic = isGov ? 999.0 : 60.0;
        const defaultMat = (user.gender === 'ชาย' || user.prefix?.includes('นาย')) ? 0.0 : 90.0;
        await upsertEmployeeQuotaType(env.DB, user.user_id, 1, currentYear, 10.0, body.vacationLimit, body.vacationUsed, body.vacationRem);
        await upsertEmployeeQuotaType(env.DB, user.user_id, 2, currentYear, defaultSic, body.sickLimit, body.sickUsed, body.sickRem);
        await upsertEmployeeQuotaType(env.DB, user.user_id, 3, currentYear, defaultPer, body.personalLimit, body.personalUsed, body.personalRem);
        await upsertEmployeeQuotaType(env.DB, user.user_id, 4, currentYear, defaultMat, body.maternityLimit, body.maternityUsed, body.maternityRem);
        for (const lt of MASTER_LEAVE_TYPES.filter((t) => t.id >= 5)) {
          const lim = body[`${lt.code}Limit`];
          const used = body[`${lt.code}Used`];
          const rem = body[`${lt.code}Rem`];
          if (lim !== undefined || used !== undefined || rem !== undefined) {
            const resolved = await resolveOrSeedLeaveType(env.DB, lt.code);
            if (resolved) {
              await upsertEmployeeQuotaType(env.DB, user.user_id, resolved.leave_type_id, currentYear, lt.defaultDays, lim, used, rem);
            }
          }
        }
        return jsonResponse({ success: true, message: 'บันทึกโควตาวันลาลง Cloudflare D1 เรียบร้อยแล้ว' });
      }
      return jsonResponse({ success: false, message: 'ไม่พบพนักงานที่ต้องการปรับปรุงโควตา' }, 404);
    }

    // -------------------------------------------------------------
    // 3.3 ดึงประกาศ (Get Announcements)
    // GET /api/announcements
    // -------------------------------------------------------------
    if (path === '/announcements' && method === 'GET') {
      const { results } = await env.DB.prepare(`
        SELECT announcement_id as id, title, content, badge, is_pinned as isPinned, created_at as date
        FROM announcements
        ORDER BY is_pinned DESC, created_at DESC
      `).all().catch(() => ({ results: [] }));

      return jsonResponse(results || []);
    }

    // -------------------------------------------------------------
    // 3.4 ดึงการแจ้งเตือน (Get Notifications) - แยกตามผู้ใช้แต่ละบุคคล
    // GET /api/notifications
    // -------------------------------------------------------------
    if (path === '/notifications' && method === 'GET') {
      const url = new URL(request.url);
      const queryUserId = url.searchParams.get('userId');
      const queryEmpCode = url.searchParams.get('employeeId');
      const queryEmail = url.searchParams.get('email');
      const queryRole = url.searchParams.get('role');

      const isAdminRequest = Boolean(authUser && authUser.isAdmin);
      let targetUserId = null;

      if (isAdminRequest) {
        if (queryUserId) {
          const cleanId = String(queryUserId).replace(/^usr-/, '');
          if (/^\d+$/.test(cleanId)) targetUserId = Number(cleanId);
        }
        if (!targetUserId && (queryEmpCode || queryEmail)) {
          const u = await env.DB.prepare('SELECT user_id FROM users WHERE employee_code = ? OR email = ?')
            .bind(queryEmpCode || '', queryEmail || '').first().catch(() => null);
          if (u) targetUserId = u.user_id;
        }
      } else {
        targetUserId = authUser.userId;
      }

      let results = [];
      if (isAdminRequest) {
        // สำหรับหน้า Admin: แสดงรายการแจ้งเตือนคำขอลาที่ส่งเข้ามา
        const q = await env.DB.prepare(`
          SELECT notification_id as id, user_id as userId, title, description, type, link_url as linkUrl, is_read as isRead, target_role as targetRole, created_at as time
          FROM notifications
          WHERE target_role = 'admin' OR target_role = 'approver' OR title LIKE '%มีคำขอ%'
          ORDER BY created_at DESC, notification_id DESC
          LIMIT 100
        `).all().catch(() => ({ results: [] }));

        // กรองรายการแจ้งเตือนซ้ำ (Deduplicate) ไม่ให้แสดงคำขอเดิมซ้ำ 2 รอบ
        const seen = new Set();
        const uniqueResults = [];
        for (const item of (q.results || [])) {
          const dedupeKey = `${(item.title || '').trim()}:::${(item.description || '').trim()}`;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            uniqueResults.push(item);
          }
        }
        results = uniqueResults.slice(0, 50);
      } else if (targetUserId) {
        // สำหรับ User ทั่วไป: แสดงเฉพาะคำขอของตนเอง (ไม่แสดงแจ้งเตือนของ Admin)
        const q = await env.DB.prepare(`
          SELECT notification_id as id, user_id as userId, title, description, type, link_url as linkUrl, is_read as isRead, target_role as targetRole, created_at as time
          FROM notifications
          WHERE user_id = ? AND (target_role IS NULL OR target_role != 'admin')
          ORDER BY created_at DESC, notification_id DESC
          LIMIT 100
        `).bind(targetUserId).all().catch(() => ({ results: [] }));

        const seen = new Set();
        const uniqueResults = [];
        for (const item of (q.results || [])) {
          const dedupeKey = `${(item.title || '').trim()}:::${(item.description || '').trim()}`;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            uniqueResults.push(item);
          }
        }
        results = uniqueResults.slice(0, 50);
      } else {
        const q = await env.DB.prepare(`
          SELECT notification_id as id, user_id as userId, title, description, type, link_url as linkUrl, is_read as isRead, target_role as targetRole, created_at as time
          FROM notifications
          WHERE target_role IS NULL OR target_role != 'admin'
          ORDER BY created_at DESC, notification_id DESC
          LIMIT 100
        `).all().catch(() => ({ results: [] }));

        const seen = new Set();
        const uniqueResults = [];
        for (const item of (q.results || [])) {
          const dedupeKey = `${(item.title || '').trim()}:::${(item.description || '').trim()}`;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            uniqueResults.push(item);
          }
        }
        results = uniqueResults.slice(0, 50);
      }

      return jsonResponse(results || []);
    }

    // -------------------------------------------------------------
    // 3.5 ทำเครื่องหมายอ่านการแจ้งเตือน (Mark Read)
    // -------------------------------------------------------------
    if (path === '/notifications/read-all' && (method === 'PUT' || method === 'POST')) {
      if (authUser.isAdmin) {
        await env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE target_role IN ('admin', 'approver') OR title LIKE '%มีคำขอ%' OR user_id = ?")
          .bind(authUser.userId).run().catch(() => { });
      } else {
        await env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND (target_role IS NULL OR target_role != 'admin')")
          .bind(authUser.userId).run().catch(() => { });
      }
      return jsonResponse({ success: true });
    }

    if (path.match(/^\/notifications\/([^/]+)\/read$/) && (method === 'PUT' || method === 'POST')) {
      const idMatch = path.match(/^\/notifications\/([^/]+)\/read$/);
      const notifId = idMatch[1];
      const cleanNumId = notifId.replace(/^notif-admin-/, '').replace(/^notif-user-/, '').replace(/^notif-/, '');
      if (!authUser.isAdmin) {
        const targetIdStr = /^\d+$/.test(notifId) ? notifId : (/^\d+$/.test(cleanNumId) ? cleanNumId : '');
        if (!targetIdStr) {
          return jsonResponse({ success: false, message: 'รหัสการแจ้งเตือนไม่ถูกต้อง' }, 400);
        }
        await env.DB.prepare(
          "UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ? AND (target_role IS NULL OR target_role != 'admin')"
        ).bind(Number(targetIdStr), authUser.userId).run().catch(() => { });
        return jsonResponse({ success: true });
      }
      if (/^\d+$/.test(notifId)) {
        await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE notification_id = ?').bind(Number(notifId)).run().catch(() => { });
      } else if (/^\d+$/.test(cleanNumId)) {
        await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE notification_id = ?').bind(Number(cleanNumId)).run().catch(() => { });
      } else {
        await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE notification_id = ? OR target_role = ?')
          .bind(notifId, notifId).run().catch(() => { });
      }
      return jsonResponse({ success: true });
    }

    // -------------------------------------------------------------
    // 4. ยื่นคำขอลางานใหม่ (Create Leave Request)
    // POST /api/leaves
    // -------------------------------------------------------------
    if (path === '/leaves' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { typeKey, startDate, endDate, days, reason, contactAddress, contact_address, substitute, status, attachment, attachmentName, attachmentUrl } = body;

      const tempReqNo = `TMP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

      // หา leave_type_id จาก code (seed อัตโนมัติหากเป็นประเภทมาตรฐานที่ยังไม่มีใน DB, ปฏิเสธหากไม่รู้จัก)
      const leaveType = await resolveOrSeedLeaveType(env.DB, typeKey || 'vacation');
      if (!leaveType) {
        return jsonResponse({ success: false, message: `ไม่พบประเภทการลา "${typeKey}" ในระบบ` }, 400);
      }
      const typeId = leaveType.leave_type_id;
      const typeName = leaveType.name_th || 'ลาพักผ่อน (ประจำปี)';

      // หา user_id ของเจ้าหน้าที่ผู้ยื่นคำขออย่างปลอดภัย (ห้ามพนักงานยื่นแทนผู้อื่น)
      let userId = null;
      let requesterRoleId = null;
      const cleanBodyUid = body.userId !== undefined && body.userId !== null
        ? String(body.userId).replace(/^usr-/i, '').trim()
        : '';
      if (/^\d+$/.test(cleanBodyUid)) {
        const foundById = await env.DB.prepare('SELECT user_id, role_id FROM users WHERE user_id = ? LIMIT 1')
          .bind(Number(cleanBodyUid)).first().catch(() => null);
        if (foundById) {
          userId = foundById.user_id;
          requesterRoleId = foundById.role_id;
        }
      }
      if (!userId && (body.employeeId || body.email)) {
        const found = await env.DB.prepare(
          'SELECT user_id, role_id FROM users WHERE LOWER(employee_code) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1'
        ).bind(body.employeeId || '', body.email || '').first().catch(() => null);
        if (found) {
          userId = found.user_id;
          requesterRoleId = found.role_id;
        }
      }

      if (!authUser.isAdmin) {
        if (userId && Number(userId) !== Number(authUser.userId)) {
          return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์ยื่นคำขอลาแทนผู้อื่น' }, 403);
        }
        userId = authUser.userId;
        requesterRoleId = authUser.roleId;
      } else if (!userId) {
        userId = authUser.userId;
        requesterRoleId = authUser.roleId;
      }

      const targetUser = await env.DB.prepare(
        'SELECT user_id, role_id, gender, prefix, english_name, employment_type, hire_date, years_of_service FROM users WHERE user_id = ? LIMIT 1'
      ).bind(userId).first().catch(() => null);
      if (!targetUser) {
        return jsonResponse({ success: false, message: 'ไม่พบข้อมูลผู้ยื่นคำขอในระบบ' }, 400);
      }

      const getThaiDateISO = (offsetDays = 0) => {
        const thMs = Date.now() + 7 * 60 * 60 * 1000 - offsetDays * 24 * 60 * 60 * 1000;
        return new Date(thMs).toISOString().slice(0, 10);
      };
      const todayStr = getThaiDateISO(0);
      const safeStart = startDate ? String(startDate).trim() : todayStr;
      const safeEnd = endDate ? String(endDate).trim() : safeStart;

      // ตรวจสอบรูปแบบวันที่ ช่วงวันที่ และจำนวนวันลาอย่างเข้มงวด
      if (!isValidIsoDate(safeStart) || !isValidIsoDate(safeEnd)) {
        return jsonResponse({ success: false, message: 'รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
      }
      if (safeEnd < safeStart) {
        return jsonResponse({ success: false, message: 'วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น' }, 400);
      }
      if (days !== undefined && days !== null && (!Number.isFinite(Number(days)) || Number(days) <= 0)) {
        return jsonResponse({ success: false, message: 'จำนวนวันลาต้องมากกว่า 0 วัน' }, 400);
      }
      const safeDays = days !== undefined && days !== null ? Number(days) : 1.0;

      const normalizedTypeCode = String(leaveType.code || typeKey || 'vacation').toLowerCase();

      // ตรวจสอบการลาครึ่งวัน (อนุญาตเฉพาะ vacation, personal, sick)
      if (!['vacation', 'personal', 'sick'].includes(normalizedTypeCode)) {
        if (safeDays < 1 || safeDays % 1 !== 0) {
          return jsonResponse({
            success: false,
            message: 'ประเภทการลานี้ไม่สามารถลาครึ่งวันได้ ต้องเป็นจำนวนเต็มวันเท่านั้น (อนุญาตเฉพาะลาพักผ่อน ลากิจ ลาป่วย)',
          }, 400);
        }
      }

      // ตรวจสอบความสอดคล้องของจำนวนวันลากับช่วงวันที่เลือกจริงฝั่ง Server (ป้องกันยิงแก้ days เอง)
      const leaveHolidaySet = await loadCustomHolidaySetWorker(env.DB);
      const expectedDays = countLeaveDaysWorker(normalizedTypeCode, safeStart, safeEnd, leaveHolidaySet);
      const calendarSpanDays = countLeaveDaysWorker('maternity', safeStart, safeEnd, leaveHolidaySet);

      if (safeDays === 0.5) {
        if (!['vacation', 'personal', 'sick'].includes(normalizedTypeCode) || safeStart !== safeEnd || expectedDays !== 1) {
          return jsonResponse({
            success: false,
            message: 'การลาครึ่งวัน (0.5 วัน) ใช้ได้เฉพาะการลาวันเดียวในวันทำการเท่านั้น',
          }, 400);
        }
      } else if (!Number.isInteger(safeDays)) {
        return jsonResponse({
          success: false,
          message: 'จำนวนวันลาต้องเป็นจำนวนเต็มวันหรือครึ่งวัน (0.5 วัน) เท่านั้น',
        }, 400);
      }

      if (!authUser.isAdmin) {
        if (expectedDays <= 0) {
          return jsonResponse({
            success: false,
            message: 'ช่วงวันที่ที่เลือกไม่มีวันทำการที่สามารถลาได้',
          }, 400);
        }
        if (safeDays !== 0.5 && safeDays !== expectedDays) {
          return jsonResponse({
            success: false,
            message: `จำนวนวันลา (${safeDays} วัน) ไม่ตรงกับช่วงวันที่ที่เลือก (${expectedDays} วัน)`,
          }, 400);
        }
      } else if (safeDays > calendarSpanDays) {
        return jsonResponse({
          success: false,
          message: `จำนวนวันลา (${safeDays} วัน) เกินช่วงวันที่ที่เลือก (${calendarSpanDays} วัน)`,
        }, 400);
      }

      // ตรวจสอบสิทธิ์ตามเพศ (ยึด gender ที่ระบุใน DB เป็นหลัก)
      const rawTargetGender = String(targetUser.gender || '').trim().toLowerCase();
      const targetIsMale =
        rawTargetGender === 'ชาย' || rawTargetGender === 'male'
          ? true
          : (rawTargetGender === 'หญิง' || rawTargetGender === 'female'
            ? false
            : (String(targetUser.prefix || '').includes('นาย') || /\bMr\./i.test(String(targetUser.english_name || ''))));
      if (normalizedTypeCode === 'maternity' && targetIsMale) {
        return jsonResponse({ success: false, message: 'ลาคลอดบุตรใช้ได้เฉพาะเจ้าหน้าที่หญิงเท่านั้น' }, 400);
      }
      if (['paternity', 'ordination', 'military'].includes(normalizedTypeCode) && !targetIsMale) {
        return jsonResponse({ success: false, message: 'ประเภทการลานี้ใช้ได้เฉพาะเจ้าหน้าที่ชายเท่านั้น' }, 400);
      }

      // ตรวจสอบโควตาวันลาคงเหลือ (ยกเว้นลาป่วยของพนักงานราชการ = เท่าที่ป่วยจริง)
      const targetEmpType = String(targetUser.employment_type || 'ข้าราชการ').trim();
      const targetIsGovEmp = targetEmpType === 'พนักงานราชการ';
      if (!(normalizedTypeCode === 'sick' && targetIsGovEmp)) {
        const reqFiscalYear = extractFiscalYear(safeStart);
        const qRow = await env.DB.prepare(
          'SELECT total_quota, used_days, remaining_days FROM employee_leave_quotas WHERE user_id = ? AND leave_type_id = ? AND fiscal_year = ? LIMIT 1'
        ).bind(userId, typeId, reqFiscalYear).first().catch(() => null);
        let remainingQuota;
        if (qRow && qRow.remaining_days !== undefined && qRow.remaining_days !== null) {
          remainingQuota = Number(qRow.remaining_days);
        } else {
          const masterLt = MASTER_LEAVE_TYPES.find((t) => t.code === normalizedTypeCode);
          if (normalizedTypeCode === 'vacation') {
            remainingQuota = getVacationQuotaByRule(targetEmpType, resolveUserYearsOfService(targetUser.hire_date, targetUser.years_of_service ?? 0));
          } else if (normalizedTypeCode === 'personal') {
            remainingQuota = targetIsGovEmp ? 10.0 : 45.0;
          } else if (normalizedTypeCode === 'sick') {
            remainingQuota = 60.0;
          } else if (normalizedTypeCode === 'maternity') {
            remainingQuota = 90.0;
          } else {
            remainingQuota = masterLt ? Number(masterLt.defaultDays) : 10.0;
          }
        }
        if (safeDays > remainingQuota) {
          return jsonResponse({
            success: false,
            message: `วันลาคงเหลือไม่เพียงพอ (ขอลา ${safeDays} วัน แต่คงเหลือ ${remainingQuota} วัน)`,
          }, 400);
        }

        // ตรวจสอบรวมคำขอลาที่รออนุมัติ (pending) ในปีงบประมาณเดียวกัน เพื่อป้องกันการยื่นเกินโควตา
        const pendingRowsRes = await env.DB.prepare(
          "SELECT start_date, total_days FROM leave_requests WHERE user_id = ? AND leave_type_id = ? AND status = 'pending'"
        ).bind(userId, typeId).all().catch(() => ({ results: [] }));
        let existingPendingDays = 0;
        for (const pRow of (pendingRowsRes?.results || [])) {
          if (extractFiscalYear(pRow.start_date) === reqFiscalYear) {
            existingPendingDays += Number(pRow.total_days || 0);
          }
        }
        if (safeDays + existingPendingDays > remainingQuota) {
          return jsonResponse({
            success: false,
            message: `วันลาคงเหลือไม่เพียงพอเมื่อรวมคำขอที่รอพิจารณา (ขอลา ${safeDays} วัน + รอพิจารณา ${existingPendingDays} วัน แต่คงเหลือ ${remainingQuota} วัน)`,
          }, 400);
        }
      }

      const safeReason = reason !== undefined && reason !== null ? String(reason) : '';
      // ป้องกันพนักงานตั้งสถานะเป็น 'อนุมัติ' เองตอนยื่นคำขอ (อนุญาตเฉพาะ Admin)
      const mapped = mapLeaveStatusToDb(authUser.isAdmin ? (status || 'ยังไม่ยื่นเอกสาร') : 'ยังไม่ยื่นเอกสาร');
      const substituteUserId = substitute ? await resolveSubstituteUserId(env.DB, substitute) : null;
      const substituteName = substitute && String(substitute).trim() ? String(substitute).trim() : null;

      const safeAttachmentUrl = (typeof attachmentUrl === 'string' && attachmentUrl.trim())
        ? attachmentUrl.trim()
        : ((typeof attachment === 'string' && attachment.startsWith('data:')) ? attachment.trim() : null);
      const safeAttachmentName = (typeof attachmentName === 'string' && attachmentName.trim())
        ? attachmentName.trim()
        : ((typeof attachment === 'string' && !attachment.startsWith('data:')) ? attachment.trim() : null);

      if (!isSafeAttachmentUrl(safeAttachmentUrl)) {
        return jsonResponse({ success: false, message: 'รูปแบบไฟล์แนบหรือ URL ไม่ปลอดภัยหรือไม่รองรับ' }, 400);
      }

      if (normalizedTypeCode === 'sick' && safeDays >= 3 && !safeAttachmentUrl && !safeAttachmentName) {
        return jsonResponse({ success: false, message: 'หากลาป่วย3วันขึ้นไปต้องแนบใบรับรองแพทย์' }, 400);
      }

      const getBackdateMinISO = (d) => getThaiDateISO(d);
      const isRequesterAdmin = Boolean(authUser.isAdmin);

      if (!isRequesterAdmin) {
        if (normalizedTypeCode === 'sick' && safeStart < getBackdateMinISO(30)) {
          return jsonResponse({ success: false, message: 'การลาป่วยสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' }, 400);
        }
        if (normalizedTypeCode === 'maternity' && safeStart < getBackdateMinISO(30)) {
          return jsonResponse({ success: false, message: 'การลาคลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' }, 400);
        }
        if (normalizedTypeCode === 'paternity' && safeStart < getBackdateMinISO(15)) {
          return jsonResponse({ success: false, message: 'การลาไปช่วยเหลือภริยาที่คลอดบุตรสามารถลาย้อนหลังได้ไม่เกิน 15 วัน' }, 400);
        }
        if (normalizedTypeCode === 'rehab' && safeStart < getBackdateMinISO(30)) {
          return jsonResponse({ success: false, message: 'การลาไปฟื้นฟูสมรรถภาพด้านอาชีพสามารถลาย้อนหลังได้ไม่เกิน 30 วัน' }, 400);
        }
        if (!['sick', 'maternity', 'paternity', 'rehab'].includes(normalizedTypeCode) && safeStart < todayStr) {
          return jsonResponse({ success: false, message: 'การลาประเภทนี้ไม่สามารถลาย้อนหลังได้' }, 400);
        }
      }

      await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });

      // ตรวจสอบวันลาทับซ้อนกับคำขอลาเดิมที่ยังใช้งานอยู่ (ยกเว้นรายการที่ไม่อนุมัติหรือยกเลิกแล้ว)
      const overlappingRes = await env.DB.prepare(`
        SELECT request_id, request_no, start_date, end_date, total_days, status
        FROM leave_requests
        WHERE user_id = ?
          AND status NOT IN ('rejected', 'cancelled')
          AND start_date <= ?
          AND end_date >= ?
      `).bind(userId, safeEnd, safeStart).all().catch(() => ({ results: [] }));
      const overlappingRows = overlappingRes?.results || [];
      if (overlappingRows.length > 0) {
        const isSameSingleHalfDay =
          safeStart === safeEnd &&
          Number(safeDays) === 0.5 &&
          overlappingRows.length === 1 &&
          overlappingRows[0].start_date === safeStart &&
          overlappingRows[0].end_date === safeEnd &&
          Number(overlappingRows[0].total_days) <= 0.5;

        if (!isSameSingleHalfDay) {
          const dup = overlappingRows[0];
          const dupRange = formatThaiDateRangeBE(dup.start_date, dup.end_date, dup.total_days);
          return jsonResponse({
            success: false,
            message: `ช่วงวันที่เลือกทับซ้อนกับคำขอลาเดิมของคุณ (${dup.request_no || `#${dup.request_id}`} วันที่ ${dupRange}) กรุณาตรวจสอบและเลือกวันที่ใหม่`,
          }, 400);
        }
      }

      const safeContactAddress =
        typeof contactAddress === 'string'
          ? contactAddress.trim()
          : (typeof contact_address === 'string' ? contact_address.trim() : '');

      const insertRes = await env.DB.prepare(`
        INSERT INTO leave_requests (
          request_no, user_id, leave_type_id, start_date, end_date, total_days, reason, contact_address,
          substitute_user_id, substitute_name, status, review_stage, attachment_url, attachment_name,
          approved_at, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'approved' THEN datetime('now', '+7 hours') ELSE NULL END, datetime('now', '+7 hours'), datetime('now', '+7 hours'))
      `).bind(
        tempReqNo,
        userId,
        typeId,
        safeStart,
        safeEnd,
        safeDays,
        safeReason,
        safeContactAddress || null,
        substituteUserId,
        substituteName,
        mapped.dbStatus,
        mapped.reviewStage,
        safeAttachmentUrl,
        safeAttachmentName,
        mapped.dbStatus
      ).run();

      const createdId = insertRes.meta?.last_row_id || tempReqNo;
      const reqNo = formatRequestCode(createdId, tempReqNo);
      if (insertRes.meta?.last_row_id) {
        await env.DB.prepare('UPDATE leave_requests SET request_no = ? WHERE request_id = ?')
          .bind(reqNo, insertRes.meta.last_row_id).run().catch(() => { });
      }

      if (mapped.dbStatus === 'approved') {
        const fiscalYear = extractFiscalYear(safeStart);
        await adjustUserLeaveQuota(env.DB, userId, typeId, fiscalYear, safeDays);
      }

      // 1. ดึงชื่อผู้ยื่นคำขอ
      const requester = await env.DB.prepare('SELECT first_name, last_name, prefix FROM users WHERE user_id = ?').bind(userId).first().catch(() => null);
      const requesterName = requester ? `${requester.prefix || ''}${requester.first_name} ${requester.last_name || ''}`.trim() : (body.employeeName || 'เจ้าหน้าที่');

      // 2. สร้างการแจ้งเตือนสำหรับผู้ยื่นคำขอคนนั้น (+7 ชั่วโมง)
      const notifType =
        mapped.displayStatus === 'อนุมัติ'
          ? 'approved'
          : mapped.displayStatus === 'ไม่อนุมัติ'
            ? 'rejected'
            : mapped.displayStatus === 'ยังไม่ยื่นเอกสาร'
              ? 'warning'
              : 'pending';
      const rangeBE = formatThaiDateRangeBE(safeStart, safeEnd, safeDays);
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, is_read, target_role, created_at)
        VALUES (?, ?, ?, ?, 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        userId,
        `ยื่นคำขอลา${typeName ? ` (${typeName})` : ''}สำเร็จ`,
        `คำขอลา ${reqNo} (${rangeBE}) สถานะ: ${mapped.displayStatus}`,
        notifType
      ).run().catch(() => { });

      // 3. สร้างการแจ้งเตือนสำหรับ Admin / ผู้อนุมัติ ทันทีเมื่อมีคำขอส่งเข้ามา (+7 ชั่วโมง)
      // บันทึกระดับกลุ่ม Admin (target_role = 'admin')
      const adminNotifTitle = `มีคำขอ${typeName ? ` (${typeName})` : ''}ใหม่จาก ${requesterName}`;
      const adminNotifDesc = `คำขอลา ${reqNo} วันที่ ${rangeBE} (${safeDays} วัน) รอการตรวจสอบ`;

      await ensureTableColumns(env.DB, 'notifications', SCHEMA_COLUMNS.notifications).catch(() => { });

      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, link_url, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'pending', '/approver', 0, 'admin', datetime('now', '+7 hours'))
      `).bind(userId || 1, adminNotifTitle, adminNotifDesc).run().catch(() => { });

      // 4. ส่งอีเมลแจ้งเตือน
      const baseUrl = new URL(request.url).origin;
      if (mapped.displayStatus === 'อนุมัติ') {
        // หากเป็นการสร้างคำขอที่อนุมัติทันที -> แจ้งเตือน User
        await notifyUserLeaveDecisionEmail({
          env,
          reqInfo: {
            user_id: userId,
            request_no: reqNo,
            type_name: typeName,
            start_date: safeStart,
            end_date: safeEnd,
            total_days: safeDays,
            rejection_reason: '',
          },
          displayStatus: 'อนุมัติ',
          remark: '',
          baseUrl,
        }).catch((err) => console.error('[Email User Approved on submit error]:', err?.message));
      } else {
        // คำขอลาใหม่ (รอตรวจสอบ) -> แจ้งเตือนไปยัง Admin ตามเงื่อนไข "ของ admin ให้แจ้งแค่มีคำขอเข้า"
        await notifyAdminNewLeaveRequestEmail({
          env,
          reqInfo: {
            request_no: reqNo,
            type_name: typeName,
            start_date: safeStart,
            end_date: safeEnd,
            total_days: safeDays,
            reason: safeReason,
            substitute_name: body.substitute || null,
          },
          requester: {
            name: requesterName,
            department: requester?.department_name || body.department || 'สำนักงานสหกรณ์จังหวัดขอนแก่น',
          },
          baseUrl,
        }).catch((err) => console.error('[Email Admin New Leave Notify error]:', err?.message));
      }

      return jsonResponse({
        success: true,
        id: createdId,
        request_no: reqNo,
        status: mapped.displayStatus,
      });
    }

    // -------------------------------------------------------------
    // 4.1 แก้ไขรายละเอียดคำขอลา (Edit Leave Request Details)
    // PUT or PATCH /api/leaves/:id
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)$/) && (method === 'PUT' || method === 'PATCH') && !path.includes('/status') && !path.includes('/approve') && !path.includes('/reject') && !path.includes('/cancel')) {
      const idMatch = path.match(/^\/leaves\/([^/]+)$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const { typeKey, startDate, endDate, days, reason, contactAddress, contact_address, substitute, status, note, attachment, attachmentName, attachmentUrl } = body;

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ต้องการแก้ไข' }, 404);
      }
      await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });

      if (!authUser.isAdmin && Number(reqInfo.user_id) !== Number(authUser.userId)) {
        return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์แก้ไขคำขอลาของผู้อื่น' }, 403);
      }

      const prevDisplayStatusEarly = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      if (!authUser.isAdmin && prevDisplayStatusEarly === 'อนุมัติ') {
        return jsonResponse({ success: false, message: 'ไม่สามารถแก้ไขคำขอลาที่ได้รับการอนุมัติแล้วได้ กรุณาติดต่อผู้ดูแลระบบ' }, 403);
      }

      const prevTypeId = reqInfo.leave_type_id;
      let typeId = prevTypeId;
      let nextTypeName = reqInfo.type_name || '';
      if (typeKey) {
        const lt = await resolveOrSeedLeaveType(env.DB, typeKey);
        if (!lt) {
          return jsonResponse({ success: false, message: `ไม่พบประเภทการลา "${typeKey}" ในระบบ` }, 400);
        }
        typeId = lt.leave_type_id;
        nextTypeName = lt.name_th || nextTypeName;
      }

      const prevDays = Number(reqInfo.total_days || 0);
      const parsedDays =
        days !== undefined && days !== null && !Number.isNaN(Number(days))
          ? Number(days)
          : prevDays;
      const safeStart =
        startDate !== undefined && startDate !== null && String(startDate).trim() !== ''
          ? String(startDate).trim()
          : reqInfo.start_date;
      const safeEnd =
        endDate !== undefined && endDate !== null && String(endDate).trim() !== ''
          ? String(endDate).trim()
          : reqInfo.end_date;

      if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
        return jsonResponse({ success: false, message: 'จำนวนวันลาต้องมากกว่า 0 วัน' }, 400);
      }
      if (!isValidIsoDate(safeStart) || !isValidIsoDate(safeEnd)) {
        return jsonResponse({ success: false, message: 'รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
      }
      if (safeEnd < safeStart) {
        return jsonResponse({ success: false, message: 'วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น' }, 400);
      }

      // ตรวจสอบกฎประเภทการลา (ครึ่งวัน / เพศ / ช่วงวันทับซ้อน)
      const ltRowForEdit = await env.DB.prepare('SELECT code FROM leave_types WHERE leave_type_id = ? LIMIT 1')
        .bind(typeId).first().catch(() => null);
      const nextTypeCode = String(typeKey || ltRowForEdit?.code || 'vacation').toLowerCase();

      if (!['vacation', 'personal', 'sick'].includes(nextTypeCode)) {
        if (parsedDays < 1 || parsedDays % 1 !== 0) {
          return jsonResponse({
            success: false,
            message: 'ประเภทการลานี้ไม่สามารถลาครึ่งวันได้ ต้องเป็นจำนวนเต็มวันเท่านั้น (อนุญาตเฉพาะลาพักผ่อน ลากิจ ลาป่วย)',
          }, 400);
        }
      }

      const editTargetUser = await env.DB.prepare(
        'SELECT gender, prefix, english_name FROM users WHERE user_id = ? LIMIT 1'
      ).bind(reqInfo.user_id).first().catch(() => null);
      if (editTargetUser) {
        const rawEditGender = String(editTargetUser.gender || '').trim().toLowerCase();
        const targetIsMale =
          rawEditGender === 'ชาย' || rawEditGender === 'male'
            ? true
            : (rawEditGender === 'หญิง' || rawEditGender === 'female'
              ? false
              : (String(editTargetUser.prefix || '').includes('นาย') || /\bMr\./i.test(String(editTargetUser.english_name || ''))));
        if (nextTypeCode === 'maternity' && targetIsMale) {
          return jsonResponse({ success: false, message: 'ลาคลอดบุตรใช้ได้เฉพาะเจ้าหน้าที่หญิงเท่านั้น' }, 400);
        }
        if (['paternity', 'ordination', 'military'].includes(nextTypeCode) && !targetIsMale) {
          return jsonResponse({ success: false, message: 'ประเภทการลานี้ใช้ได้เฉพาะเจ้าหน้าที่ชายเท่านั้น' }, 400);
        }
      }

      const editOverlapRes = await env.DB.prepare(`
        SELECT request_id, request_no, start_date, end_date, total_days, status
        FROM leave_requests
        WHERE user_id = ?
          AND request_id != ?
          AND status NOT IN ('rejected', 'cancelled')
          AND start_date <= ?
          AND end_date >= ?
      `).bind(reqInfo.user_id, reqInfo.request_id, safeEnd, safeStart).all().catch(() => ({ results: [] }));
      const editOverlapRows = editOverlapRes?.results || [];
      if (editOverlapRows.length > 0) {
        const isSameSingleHalfDay =
          safeStart === safeEnd &&
          Number(parsedDays) === 0.5 &&
          editOverlapRows.length === 1 &&
          editOverlapRows[0].start_date === safeStart &&
          editOverlapRows[0].end_date === safeEnd &&
          Number(editOverlapRows[0].total_days) <= 0.5;
        if (!isSameSingleHalfDay) {
          const dup = editOverlapRows[0];
          const dupRange = formatThaiDateRangeBE(dup.start_date, dup.end_date, dup.total_days);
          return jsonResponse({
            success: false,
            message: `ช่วงวันที่เลือกทับซ้อนกับคำขอลาเดิม (${dup.request_no || `#${dup.request_id}`} วันที่ ${dupRange})`,
          }, 400);
        }
      }
      const safeReason =
        reason !== undefined && reason !== null
          ? String(reason)
          : (reqInfo.reason ?? '');
      const rawContactEdit = contactAddress !== undefined ? contactAddress : contact_address;
      const safeContactAddress =
        rawContactEdit !== undefined && rawContactEdit !== null
          ? (String(rawContactEdit).trim() || null)
          : (reqInfo.contact_address ?? null);
      const safeNote = authUser.isAdmin
        ? (note !== undefined && note !== null ? String(note) : (reqInfo.rejection_reason ?? null))
        : (reqInfo.rejection_reason ?? null);

      let nextSubUserId = reqInfo.substitute_user_id ?? null;
      let nextSubName = reqInfo.substitute_name ?? null;
      if (substitute !== undefined) {
        const cleanSub = substitute !== null ? String(substitute).trim() : '';
        nextSubName = cleanSub || null;
        nextSubUserId = cleanSub ? await resolveSubstituteUserId(env.DB, cleanSub) : null;
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      const hasStatusUpdate = authUser.isAdmin && status !== undefined && status !== null && String(status).trim() !== '';
      const mappedStatus = hasStatusUpdate
        ? mapLeaveStatusToDb(status)
        : mapLeaveStatusToDb(prevDisplayStatus);
      const isFinalDecision = mappedStatus.dbStatus === 'approved' || mappedStatus.dbStatus === 'rejected';

      const safeDbStatus = VALID_DB_STATUSES.has(mappedStatus.dbStatus) ? mappedStatus.dbStatus : 'pending';

      let nextAttachmentUrl = reqInfo.attachment_url ?? null;
      let nextAttachmentName = reqInfo.attachment_name ?? null;
      if (attachmentUrl !== undefined) nextAttachmentUrl = (typeof attachmentUrl === 'string' && attachmentUrl.trim()) ? attachmentUrl.trim() : null;
      else if (attachment !== undefined && typeof attachment === 'string' && attachment.startsWith('data:')) nextAttachmentUrl = attachment.trim();
      if (attachmentName !== undefined) nextAttachmentName = (typeof attachmentName === 'string' && attachmentName.trim()) ? attachmentName.trim() : null;
      else if (attachment !== undefined && typeof attachment === 'string' && !attachment.startsWith('data:')) nextAttachmentName = attachment.trim();

      if (!isSafeAttachmentUrl(nextAttachmentUrl)) {
        return jsonResponse({ success: false, message: 'รูปแบบไฟล์แนบหรือ URL ไม่ปลอดภัยหรือไม่รองรับ' }, 400);
      }

      await env.DB.prepare(`
        UPDATE leave_requests
        SET leave_type_id = ?,
            start_date = ?,
            end_date = ?,
            total_days = ?,
            reason = ?,
            contact_address = ?,
            substitute_user_id = ?,
            substitute_name = ?,
            rejection_reason = ?,
            status = ?,
            review_stage = ?,
            attachment_url = COALESCE(?, attachment_url),
            attachment_name = COALESCE(?, attachment_name),
            approved_at = CASE WHEN ? = 1 THEN COALESCE(approved_at, datetime('now', 'localtime')) ELSE NULL END,
            updated_at = datetime('now', 'localtime')
        WHERE request_id = ?
      `).bind(
        typeId,
        safeStart,
        safeEnd,
        parsedDays,
        safeReason,
        safeContactAddress,
        nextSubUserId,
        nextSubName,
        safeNote,
        safeDbStatus,
        mappedStatus.reviewStage,
        nextAttachmentUrl,
        nextAttachmentName,
        isFinalDecision ? 1 : 0,
        reqInfo.request_id
      ).run();

      const wasApproved = prevDisplayStatus === 'อนุมัติ';
      const isNowApproved = mappedStatus.displayStatus === 'อนุมัติ';
      const prevYear = extractFiscalYear(reqInfo.start_date);
      const nextYear = extractFiscalYear(safeStart);

      if (!wasApproved && isNowApproved) {
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, typeId, nextYear, parsedDays);
      } else if (wasApproved && !isNowApproved) {
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, prevTypeId, prevYear, -prevDays);
      } else if (wasApproved && isNowApproved) {
        if (prevTypeId !== typeId || prevYear !== nextYear) {
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, prevTypeId, prevYear, -prevDays);
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, typeId, nextYear, parsedDays);
        } else if (parsedDays !== prevDays) {
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, typeId, nextYear, parsedDays - prevDays);
        }
      }

      if (hasStatusUpdate && mappedStatus.displayStatus !== prevDisplayStatus) {
        await createLeaveStatusNotification(
          env.DB,
          { ...reqInfo, type_name: nextTypeName, start_date: safeStart, end_date: safeEnd },
          mappedStatus.displayStatus,
          safeNote || '',
          env,
          new URL(request.url).origin
        );
      }

      return jsonResponse({
        success: true,
        id: reqInfo.request_id,
        status: mappedStatus.displayStatus,
        message: 'อัปเดตรายละเอียดคำขอลางานใน Cloudflare D1 เรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 4.2 ลบคำขอลางาน (Delete Leave Request)
    // DELETE /api/leaves/:id
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)$/) && method === 'DELETE') {
      const idMatch = path.match(/^\/leaves\/([^/]+)$/);
      const leaveId = idMatch[1];

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      let trashId = null;
      if (reqInfo) {
        if (!authUser.isAdmin && Number(reqInfo.user_id) !== Number(authUser.userId)) {
          return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์ลบคำขอลาของผู้อื่น' }, 403);
        }
        const delPrevStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
        if (!authUser.isAdmin && delPrevStatus === 'อนุมัติ') {
          return jsonResponse({ success: false, message: 'ไม่สามารถลบคำขอลาที่ได้รับการอนุมัติแล้วได้ กรุณายื่นคำขอยกเลิกวันลาแทน' }, 403);
        }
        await ensureTrashTable(env.DB);
        const fullLeaveMeta = await env.DB.prepare(`
          SELECT
            lr.*,
            COALESCE(u.employee_code, ('USR-' || lr.user_id)) as employee_code,
            COALESCE(((CASE WHEN u.prefix IS NOT NULL AND u.prefix != '' THEN u.prefix ELSE '' END) || u.first_name || ' ' || u.last_name), ('ผู้ใช้งานรหัส #' || lr.user_id)) as employee_name,
            COALESCE(d.name_th, 'สำนักงานสหกรณ์จังหวัดขอนแก่น') as department_name,
            COALESCE(lt.name_th, 'ลางาน') as leave_type_name,
            COALESCE(lt.code, 'vacation') as leave_type_code
          FROM leave_requests lr
          LEFT JOIN users u ON lr.user_id = u.user_id
          LEFT JOIN departments d ON u.department_id = d.department_id
          LEFT JOIN leave_types lt ON lr.leave_type_id = lt.leave_type_id
          WHERE lr.request_id = ?
        `).bind(reqInfo.request_id).first().catch(() => null);

        const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
        const formattedRange = formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, reqInfo.total_days) ||
          (reqInfo.start_date === reqInfo.end_date ? reqInfo.start_date : `${reqInfo.start_date} ถึง ${reqInfo.end_date}`);
        const leaveTypeName = fullLeaveMeta?.leave_type_name || 'คำขอลางาน';
        const employeeName = fullLeaveMeta?.employee_name || `ผู้ใช้งาน #${reqInfo.user_id}`;
        const rawDeletedBy = request.headers.get('X-Deleted-By');
        const deletedByName = rawDeletedBy ? decodeURIComponent(rawDeletedBy) : 'ผู้ใช้งาน/ผู้ดูแลระบบ';

        const trashInsert = await env.DB.prepare(`
          INSERT INTO trash_bin (
            entity_type, entity_id, title, subtitle, deleted_by, payload_json, deleted_at, expires_at
          )
          VALUES (
            'leave_request', ?, ?, ?, ?, ?,
            datetime('now', '+7 hours'),
            datetime('now', '+7 hours', '+365 days')
          )
        `).bind(
          String(reqInfo.request_id),
          `${leaveTypeName} — ${employeeName}`,
          `${formattedRange} (${reqInfo.total_days} วัน) • สถานะ: ${prevDisplayStatus}`,
          deletedByName,
          JSON.stringify({
            leaveRequest: reqInfo,
            display: {
              requestNo: reqInfo.request_no || '',
              employeeName,
              employeeCode: fullLeaveMeta?.employee_code || '',
              department: fullLeaveMeta?.department_name || '',
              type: leaveTypeName,
              typeKey: fullLeaveMeta?.leave_type_code || 'vacation',
              startDate: reqInfo.start_date,
              endDate: reqInfo.end_date,
              dateRange: formattedRange,
              days: Number(reqInfo.total_days || 0),
              reason: reqInfo.reason || '',
              status: prevDisplayStatus,
              attachmentName: reqInfo.attachment_name || '',
              attachmentUrl: reqInfo.attachment_url || '',
              cancelAttachmentName: reqInfo.cancel_attachment_name || '',
              cancelAttachmentUrl: reqInfo.cancel_attachment_url || '',
            },
          })
        ).run();
        trashId = trashInsert?.meta?.last_row_id || null;

        if (prevDisplayStatus === 'อนุมัติ') {
          const year = extractFiscalYear(reqInfo.start_date);
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -Number(reqInfo.total_days || 0));
        }

        await env.DB.prepare('DELETE FROM leave_requests WHERE request_id = ?')
          .bind(reqInfo.request_id).run();
      }

      return jsonResponse({
        success: true,
        movedToTrash: true,
        trashId,
        message: 'ย้ายคำขอลางานไปยังถังขยะแล้ว (เก็บไว้ 1 ปีก่อนลบถาวร)',
      });
    }

    // -------------------------------------------------------------
    // 5. ปรับสถานะคำขอลา พร้อมบันทึกแจ้งเตือนไปยังผู้ใช้เฉพาะคน
    // POST /api/leaves/:id/status
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/status$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/status$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const { status, remark } = body;

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      const wasApproved = prevDisplayStatus === 'อนุมัติ';
      const mapped = mapLeaveStatusToDb(status || 'อยู่ระหว่างตรวจสอบ');
      if (reqInfo.status === 'cancelled' && mapped.dbStatus !== 'cancelled') {
        return jsonResponse({ success: false, message: 'ไม่สามารถเปลี่ยนสถานะคำขอลาที่ถูกยกเลิกไปแล้วได้' }, 400);
      }
      const isNowApproved = mapped.displayStatus === 'อนุมัติ';
      const isFinalDecision = mapped.dbStatus === 'approved' || mapped.dbStatus === 'rejected';

      const cleanRemark =
        typeof remark === 'string'
          ? remark.trim()
          : remark !== undefined && remark !== null
            ? String(remark)
            : undefined;
      const nextRemark =
        cleanRemark !== undefined && cleanRemark !== ''
          ? cleanRemark
          : (reqInfo.rejection_reason ?? null);

      const safeDbStatus = VALID_DB_STATUSES.has(mapped.dbStatus) ? mapped.dbStatus : 'pending';

      await env.DB.prepare(`
        UPDATE leave_requests
        SET status = ?,
            review_stage = ?,
            rejection_reason = ?,
            approved_at = CASE WHEN ? = 1 THEN datetime('now', 'localtime') ELSE NULL END,
            updated_at = datetime('now', 'localtime')
        WHERE request_id = ?
      `).bind(
        safeDbStatus,
        mapped.reviewStage,
        nextRemark,
        isFinalDecision ? 1 : 0,
        reqInfo.request_id
      ).run();

      // จัดการตัด/คืนโควตาวันลาเฉพาะเมื่อมีการเปลี่ยนเข้าหรือออกจากการอนุมัติ
      const year = extractFiscalYear(reqInfo.start_date);
      const totalDays = Number(reqInfo.total_days || 0);
      if (!wasApproved && isNowApproved) {
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, totalDays);
      } else if (wasApproved && !isNowApproved) {
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -totalDays);
      }

      // สร้างการแจ้งเตือนใน D1 สำหรับ User เจ้าของคำขอลาคนนั้นๆ โดยเฉพาะ
      await createLeaveStatusNotification(env.DB, reqInfo, mapped.displayStatus, cleanRemark || '', env, new URL(request.url).origin);

      return jsonResponse({
        success: true,
        message: `ปรับสถานะคำขอเป็น "${mapped.displayStatus}" และแจ้งเตือนให้ผู้ใช้งานทราบเรียบร้อยแล้ว`,
        requestId: reqInfo.request_id,
        status: mapped.displayStatus,
      });
    }

    // -------------------------------------------------------------
    // 5.3 อนุมัติคำขอลา (Approve Leave)
    // POST /api/leaves/:id/approve
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/approve$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/approve$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const remarkText = (typeof body.remark === 'string' && body.remark.trim()) ? body.remark.trim() : 'อนุมัติเรียบร้อย';

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }
      if (reqInfo.status === 'cancelled') {
        return jsonResponse({ success: false, message: 'ไม่สามารถอนุมัติคำขอลาที่ถูกยกเลิกไปแล้วได้' }, 400);
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      const wasApproved = prevDisplayStatus === 'อนุมัติ';

      await env.DB.prepare(`
        UPDATE leave_requests
        SET status = 'approved',
            review_stage = 'approved',
            approved_at = datetime('now', 'localtime'),
            rejection_reason = ?,
            updated_at = datetime('now', 'localtime')
        WHERE request_id = ?
      `).bind(remarkText, reqInfo.request_id).run();

      if (!wasApproved) {
        const year = extractFiscalYear(reqInfo.start_date);
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, Number(reqInfo.total_days || 0));
      }

      await createLeaveStatusNotification(env.DB, reqInfo, 'อนุมัติ', remarkText, env, new URL(request.url).origin);

      // ทำเครื่องหมายแจ้งเตือนคำขอนี้ในฝั่ง Admin เป็นอ่านแล้วอัตโนมัติ
      const reqCode = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
      await env.DB.prepare(`
        UPDATE notifications SET is_read = 1
        WHERE (target_role IN ('admin', 'approver') OR title LIKE '%มีคำขอ%')
          AND description LIKE ?
      `).bind(`%${reqCode}%`).run().catch(() => { });

      return jsonResponse({
        success: true,
        requestId: reqInfo.request_id,
        status: 'อนุมัติ',
        message: 'อนุมัติคำขอลางานและตัดโควตาใน Cloudflare D1 สำเร็จ',
      });
    }

    // -------------------------------------------------------------
    // 6. ปฏิเสธคำขอลา (Reject Leave)
    // POST /api/leaves/:id/reject
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/reject$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/reject$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const remarkText = (typeof body.remark === 'string' && body.remark.trim()) ? body.remark.trim() : 'ไม่อนุมัติ';

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      const wasApproved = prevDisplayStatus === 'อนุมัติ';

      await env.DB.prepare(`
        UPDATE leave_requests
        SET status = 'rejected',
            review_stage = 'rejected',
            approved_at = datetime('now', 'localtime'),
            rejection_reason = ?,
            updated_at = datetime('now', 'localtime')
        WHERE request_id = ?
      `).bind(remarkText, reqInfo.request_id).run();

      if (wasApproved) {
        const year = extractFiscalYear(reqInfo.start_date);
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -Number(reqInfo.total_days || 0));
      }

      await createLeaveStatusNotification(env.DB, reqInfo, 'ไม่อนุมัติ', remarkText, env, new URL(request.url).origin);

      // ทำเครื่องหมายแจ้งเตือนคำขอนี้ในฝั่ง Admin เป็นอ่านแล้วอัตโนมัติ
      const reqCode = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
      await env.DB.prepare(`
        UPDATE notifications SET is_read = 1
        WHERE (target_role IN ('admin', 'approver') OR title LIKE '%มีคำขอ%')
          AND description LIKE ?
      `).bind(`%${reqCode}%`).run().catch(() => { });

      return jsonResponse({
        success: true,
        requestId: reqInfo.request_id,
        status: 'ไม่อนุมัติ',
        message: 'ปฏิเสธคำขอลางานใน Cloudflare D1 เรียบร้อย',
      });
    }

    // -------------------------------------------------------------
    // 6.1 ยกเลิกคำขอลา (Cancel Leave)
    // POST /api/leaves/:id/cancel
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/cancel$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/cancel$/);
      const leaveId = idMatch[1];
      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }
      if (!authUser.isAdmin && Number(reqInfo.user_id) !== Number(authUser.userId)) {
        return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์ยกเลิกคำขอลาของผู้อื่น' }, 403);
      }

      // ตรวจสอบวันลาวันสุดท้าย: ยกเลิกได้ถึงวันที่ลาวันสุดท้าย (เช่น ลา 25-28 ยกเลิกได้ถึงวันที่ 28)
      const lastLeaveDate = reqInfo.end_date || reqInfo.start_date;
      const todayThai = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
      if (lastLeaveDate && todayThai > lastLeaveDate) {
        return jsonResponse({
          error: `ไม่สามารถยกเลิกคำขอนี้ได้ เนื่องจากพ้นกำหนดวันลาวันสุดท้าย (${lastLeaveDate}) แล้ว ระบบอนุญาตให้ยกเลิกได้ถึงวันที่ลาวันสุดท้ายเท่านั้น`
        }, 400);
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      if (reqInfo.status === 'cancelled' || prevDisplayStatus === 'ยกเลิกวันลา') {
        return jsonResponse({ success: false, message: 'คำขอนี้ถูกยกเลิกไปแล้ว' }, 400);
      }
      const wasApproved = prevDisplayStatus === 'อนุมัติ';

      await env.DB.prepare(`
        UPDATE leave_requests
        SET status = 'cancelled',
            review_stage = 'cancelled',
            cancel_status = 'approved',
            approved_at = NULL,
            updated_at = datetime('now', 'localtime')
        WHERE request_id = ?
      `).bind(reqInfo.request_id).run();

      if (wasApproved) {
        const year = extractFiscalYear(reqInfo.start_date);
        await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -Number(reqInfo.total_days || 0));
      }

      return jsonResponse({ success: true, message: 'ยกเลิกคำขอลางานใน Cloudflare D1 เรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // 6.2 ยื่นคำขอยกเลิกวันลา (User Request Leave Cancellation)
    // POST /api/leaves/:id/cancel-request
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/cancel-request$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/cancel-request$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const cancelReason = typeof body.cancelReason === 'string' ? body.cancelReason.trim() : '';
      const cancelAttachmentName = typeof body.cancelAttachmentName === 'string' ? body.cancelAttachmentName.trim() : '';
      const cancelAttachmentUrl = typeof body.cancelAttachmentUrl === 'string' ? body.cancelAttachmentUrl.trim() : '';

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ต้องการยกเลิก' }, 404);
      }
      if (!authUser.isAdmin && Number(reqInfo.user_id) !== Number(authUser.userId)) {
        return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์ยื่นขอยกเลิกคำขอลาของผู้อื่น' }, 403);
      }

      if (reqInfo.status === 'cancelled') {
        return jsonResponse({ success: false, message: 'ไม่สามารถยื่นขอยกเลิกคำขอที่ถูกยกเลิกไปแล้ว' }, 400);
      }
      if (reqInfo.status === 'rejected') {
        return jsonResponse({ success: false, message: 'ไม่สามารถยื่นขอยกเลิกคำขอที่ไม่ได้รับอนุมัติ' }, 400);
      }
      if (reqInfo.cancel_status === 'pending') {
        return jsonResponse({ success: false, message: 'คำขอนี้มีคำขอยกเลิกที่อยู่ระหว่างรอพิจารณาอยู่แล้ว' }, 400);
      }
      if (!isSafeAttachmentUrl(cancelAttachmentUrl)) {
        return jsonResponse({ success: false, message: 'รูปแบบไฟล์แนบหรือ URL ไม่ปลอดภัยหรือไม่รองรับ' }, 400);
      }

      // ตรวจสอบวันลาวันสุดท้าย: ขอยกเลิกได้ถึงวันที่ลาวันสุดท้าย (เช่น ลา 25-28 ยกเลิกได้ถึงวันที่ 28)
      const lastLeaveDate = reqInfo.end_date || reqInfo.start_date;
      const todayThai = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
      if (lastLeaveDate && todayThai > lastLeaveDate) {
        return jsonResponse({
          error: `ไม่สามารถยื่นขอยกเลิกคำขอนี้ได้ เนื่องจากพ้นกำหนดวันลาวันสุดท้าย (${lastLeaveDate}) แล้ว ระบบอนุญาตให้ยกเลิกได้ถึงวันที่ลาวันสุดท้ายเท่านั้น`
        }, 400);
      }

      if (body.cancelStartDate && (!isValidIsoDate(String(body.cancelStartDate)) || String(body.cancelStartDate).trim() < reqInfo.start_date || String(body.cancelStartDate).trim() > reqInfo.end_date)) {
        return jsonResponse({ success: false, message: 'วันที่เริ่มต้นที่ขอยกเลิกไม่อยู่ในช่วงวันที่ลาของคำขอนี้ หรือรูปแบบวันที่ไม่ถูกต้อง' }, 400);
      }
      if (body.cancelEndDate && (!isValidIsoDate(String(body.cancelEndDate)) || String(body.cancelEndDate).trim() < reqInfo.start_date || String(body.cancelEndDate).trim() > reqInfo.end_date)) {
        return jsonResponse({ success: false, message: 'วันที่สิ้นสุดที่ขอยกเลิกไม่อยู่ในช่วงวันที่ลาของคำขอนี้ หรือรูปแบบวันที่ไม่ถูกต้อง' }, 400);
      }

      const origDays = Number(reqInfo.total_days || 1);
      const cancelHolidaySet = await loadCustomHolidaySetWorker(env.DB);
      const cancelLtRow = await env.DB.prepare('SELECT code FROM leave_types WHERE leave_type_id = ? LIMIT 1')
        .bind(reqInfo.leave_type_id).first().catch(() => null);
      const cancelTypeCode = String(cancelLtRow?.code || 'vacation').toLowerCase();
      const rawDates = parseCancelDatesList(body.cancelDates, body.cancelStartDate || reqInfo.start_date, body.cancelEndDate || reqInfo.end_date);
      for (const cd of rawDates) {
        if (!isValidIsoDate(cd) || cd < reqInfo.start_date || cd > reqInfo.end_date) {
          return jsonResponse({ success: false, message: 'วันที่ขอยกเลิกไม่อยู่ในช่วงวันที่ลาของคำขอนี้ หรือรูปแบบวันที่ไม่ถูกต้อง' }, 400);
        }
      }
      const validSelectedDays = origDays === 0.5
        ? 0.5
        : (rawDates.length > 0
          ? (isWorkingDaysTypeWorker(cancelTypeCode)
            ? rawDates.filter((d) => !isWeekendIsoWorker(d) && !cancelHolidaySet.has(d)).length
            : rawDates.length)
          : origDays);
      if (origDays !== 0.5 && validSelectedDays <= 0) {
        return jsonResponse({ success: false, message: 'วันที่เลือกยกเลิกไม่มีวันทำการที่ใช้ลา' }, 400);
      }

      const safeCancelStart = rawDates.length > 0 ? rawDates[0] : (body.cancelStartDate || reqInfo.start_date);
      const safeCancelEnd = rawDates.length > 0 ? rawDates[rawDates.length - 1] : (body.cancelEndDate || reqInfo.end_date);
      const maxAllowedCancelDays = Math.min(origDays, validSelectedDays);
      const hasCancelDays = body.cancelDays !== undefined && body.cancelDays !== null;
      const parsedCancelDays = Number(body.cancelDays);
      if (hasCancelDays) {
        if (!Number.isFinite(parsedCancelDays) || parsedCancelDays <= 0) {
          return jsonResponse({ success: false, message: 'จำนวนวันที่ขอยกเลิกไม่ถูกต้อง' }, 400);
        }
        if (origDays === 0.5 && parsedCancelDays !== 0.5) {
          return jsonResponse({ success: false, message: 'คำขอลาครึ่งวันสามารถยกเลิกได้ครั้งละ 0.5 วันเท่านั้น' }, 400);
        }
        if (origDays !== 0.5) {
          const isValidFraction = Number.isInteger(parsedCancelDays) || (parsedCancelDays === 0.5 && rawDates.length === 1);
          if (!isValidFraction || parsedCancelDays > maxAllowedCancelDays) {
            return jsonResponse({
              success: false,
              message: `จำนวนวันที่ขอยกเลิก (${parsedCancelDays} วัน) ไม่สอดคล้องกับวันที่ที่เลือก (สูงสุด ${maxAllowedCancelDays} วัน)`,
            }, 400);
          }
        }
      }
      const safeCancelDays = hasCancelDays ? parsedCancelDays : maxAllowedCancelDays;
      const cancelDatesJson = rawDates.length > 0 ? JSON.stringify(rawDates) : null;

      await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });

      await env.DB.prepare(`
        UPDATE leave_requests
        SET cancel_status = 'pending',
            cancel_reason = ?,
            cancel_attachment_url = ?,
            cancel_attachment_name = ?,
            cancel_start_date = ?,
            cancel_end_date = ?,
            cancel_dates = ?,
            cancel_days = ?,
            cancel_requested_at = datetime('now', '+7 hours'),
            cancel_decided_at = NULL,
            cancel_remark = NULL,
            updated_at = datetime('now', '+7 hours')
        WHERE request_id = ?
      `).bind(
        cancelReason,
        cancelAttachmentUrl || null,
        cancelAttachmentName || null,
        safeCancelStart || null,
        safeCancelEnd || null,
        cancelDatesJson,
        safeCancelDays,
        reqInfo.request_id
      ).run();

      const requester = await env.DB.prepare('SELECT first_name, last_name, prefix FROM users WHERE user_id = ?')
        .bind(reqInfo.user_id).first().catch(() => null);
      const requesterName = requester
        ? `${requester.prefix || ''}${requester.first_name} ${requester.last_name || ''}`.trim()
        : 'เจ้าหน้าที่';
      const reqCode = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
      const typeName = (reqInfo.type_name || 'การลา').replace(/พักร้อน/g, 'พักผ่อน');

      const cancelRangeBE = formatCancelDatesBEWorker(rawDates, safeCancelStart, safeCancelEnd, safeCancelDays)
        || formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, reqInfo.total_days);

      // แจ้งเตือนผู้ยื่นคำขอ
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'pending', 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        reqInfo.user_id,
        `ยื่นคำขอยกเลิกวันลา (${typeName}) สำเร็จ`,
        `คำขอยกเลิกวันลา ${reqCode} วันที่ ${cancelRangeBE} (${safeCancelDays} วัน) อยู่ระหว่างรอผู้ดูแลระบบพิจารณา`
      ).run().catch(() => { });

      // แจ้งเตือน Admin / ผู้อนุมัติ
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, link_url, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'pending', '/cancel-approvals', 0, 'admin', datetime('now', '+7 hours'))
      `).bind(
        reqInfo.user_id || 1,
        `มีคำขอยกเลิกวันลาใหม่จาก ${requesterName}`,
        `คำขอยกเลิกวันลา ${reqCode} (${typeName}) วันที่ ${cancelRangeBE} (${safeCancelDays} วัน) รอการพิจารณา`
      ).run().catch(() => { });

      return jsonResponse({
        success: true,
        requestId: reqInfo.request_id,
        cancelStatus: 'pending',
        cancelDays: safeCancelDays,
        cancelDateRange: cancelRangeBE,
        message: 'ส่งคำขอยกเลิกวันลาเรียบร้อยแล้ว รอผู้ดูแลระบบพิจารณา',
      });
    }

    // -------------------------------------------------------------
    // 6.3 อนุญาตคำขอยกเลิกวันลา (Admin Approve Leave Cancellation — รองรับทั้งยกเลิกทั้งหมดและยกเลิกบางวัน)
    // POST /api/leaves/:id/cancel-approve
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/cancel-approve$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/cancel-approve$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const remarkText = (typeof body.remark === 'string' && body.remark.trim())
        ? body.remark.trim()
        : 'อนุญาตให้ยกเลิกวันลาเรียบร้อย';

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }
      if (reqInfo.cancel_status !== 'pending' || reqInfo.status === 'cancelled') {
        return jsonResponse({ success: false, message: 'คำขอนี้ไม่ได้อยู่ในสถานะรอพิจารณาการยกเลิก หรือดำเนินการไปแล้ว' }, 400);
      }

      const prevDisplayStatus = mapDbRowToDisplayStatus(reqInfo.status, reqInfo.review_stage);
      const wasApproved = prevDisplayStatus === 'อนุมัติ';
      const origDays = Number(reqInfo.total_days || 0);
      const cancelDatesArr = parseCancelDatesList(reqInfo.cancel_dates, reqInfo.cancel_start_date, reqInfo.cancel_end_date);
      const storedCancelDays = Number(reqInfo.cancel_days || 0);
      const effectiveCancelDays = storedCancelDays > 0
        ? Math.min(origDays, storedCancelDays)
        : (cancelDatesArr.length > 0 ? Math.min(origDays, cancelDatesArr.length) : origDays);

      const remainingDays = Math.max(0, Number((origDays - effectiveCancelDays).toFixed(2)));
      const isPartialCancel = remainingDays > 0 && effectiveCancelDays > 0 && effectiveCancelDays < origDays;

      const cancelRangeBE = formatCancelDatesBEWorker(cancelDatesArr, reqInfo.cancel_start_date, reqInfo.cancel_end_date, effectiveCancelDays)
        || formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, reqInfo.total_days);

      if (isPartialCancel) {
        // ยกเลิกเฉพาะบางวัน: คงสถานะลาเดิมไว้ ปรับช่วงวันที่และจำนวนวันคงเหลือ (ตัดเสาร์-อาทิตย์และวันหยุดออกสำหรับประเภทวันทำการ)
        const allDates = enumerateIsoDatesWorker(reqInfo.start_date, reqInfo.end_date);
        const cancelSet = new Set(cancelDatesArr);
        const rawRemDates = allDates.filter((d) => !cancelSet.has(d));
        const approveLtRow = await env.DB.prepare('SELECT code FROM leave_types WHERE leave_type_id = ? LIMIT 1')
          .bind(reqInfo.leave_type_id).first().catch(() => null);
        const approveHolidaySet = await loadCustomHolidaySetWorker(env.DB);
        const filteredRemDates = isWorkingDaysTypeWorker(approveLtRow?.code)
          ? rawRemDates.filter((d) => !isWeekendIsoWorker(d) && !approveHolidaySet.has(d))
          : rawRemDates;
        const remDates = filteredRemDates.length > 0 ? filteredRemDates : rawRemDates;
        const nextStart = remDates.length > 0 ? remDates[0] : reqInfo.start_date;
        const nextEnd = remDates.length > 0 ? remDates[remDates.length - 1] : reqInfo.end_date;

        await env.DB.prepare(`
          UPDATE leave_requests
          SET start_date = ?,
              end_date = ?,
              total_days = ?,
              cancel_status = 'approved',
              cancel_remark = ?,
              cancel_decided_at = datetime('now', '+7 hours'),
              updated_at = datetime('now', '+7 hours')
          WHERE request_id = ?
        `).bind(nextStart, nextEnd, remainingDays, remarkText, reqInfo.request_id).run();

        // คืนเฉพาะจำนวนวันที่ยกเลิก (ถ้าเดิมเคยอนุมัติแล้ว)
        if (wasApproved && effectiveCancelDays > 0) {
          const year = extractFiscalYear(reqInfo.start_date);
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -effectiveCancelDays);
        }
      } else {
        // ยกเลิกทั้งหมด
        await env.DB.prepare(`
          UPDATE leave_requests
          SET status = 'cancelled',
              review_stage = 'cancelled',
              cancel_status = 'approved',
              cancel_remark = ?,
              cancel_decided_at = datetime('now', '+7 hours'),
              updated_at = datetime('now', '+7 hours')
          WHERE request_id = ?
        `).bind(remarkText, reqInfo.request_id).run();

        if (wasApproved && origDays > 0) {
          const year = extractFiscalYear(reqInfo.start_date);
          await adjustUserLeaveQuota(env.DB, reqInfo.user_id, reqInfo.leave_type_id, year, -origDays);
        }
      }

      const reqCode = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
      const typeName = (reqInfo.type_name || 'การลา').replace(/พักร้อน/g, 'พักผ่อน');

      // แจ้งเตือน User เจ้าของคำขอ
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'approved', 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        reqInfo.user_id,
        `อนุญาตคำขอยกเลิกวันลา (${typeName}) แล้ว`,
        isPartialCancel
          ? `อนุญาตยกเลิกวันลา ${reqCode} เฉพาะวันที่ ${cancelRangeBE} (${effectiveCancelDays} วัน) คงเหลือวันลาเดิม ${remainingDays} วัน${wasApproved ? ` และคืนสิทธิ์ ${effectiveCancelDays} วันเรียบร้อย` : ''} (${remarkText})`
          : `คำขอยกเลิกวันลา ${reqCode} (${cancelRangeBE}) ได้รับอนุญาตแล้ว${wasApproved ? ' และคืนสิทธิ์วันลาเรียบร้อย' : ''} (${remarkText})`
      ).run().catch(() => { });

      // ทำเครื่องหมายแจ้งเตือนคำขอยกเลิกนี้ฝั่ง Admin เป็นอ่านแล้ว
      await env.DB.prepare(`
        UPDATE notifications SET is_read = 1
        WHERE (target_role IN ('admin', 'approver') OR title LIKE '%มีคำขอยกเลิก%')
          AND description LIKE ?
      `).bind(`%${reqCode}%`).run().catch(() => { });

      return jsonResponse({
        success: true,
        requestId: reqInfo.request_id,
        status: isPartialCancel ? prevDisplayStatus : 'ยกเลิกวันลา',
        cancelStatus: 'approved',
        isPartialCancel,
        cancelledDays: effectiveCancelDays,
        remainingDays,
        quotaRefunded: wasApproved,
        message: 'อนุญาตให้ยกเลิกวันลาเรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 6.4 ไม่อนุญาตคำขอยกเลิกวันลา (Admin Reject Leave Cancellation)
    // POST /api/leaves/:id/cancel-reject
    // -------------------------------------------------------------
    if (path.match(/^\/leaves\/([^/]+)\/cancel-reject$/) && method === 'POST') {
      const idMatch = path.match(/^\/leaves\/([^/]+)\/cancel-reject$/);
      const leaveId = idMatch[1];
      const body = await request.json().catch(() => ({}));
      const remarkText = (typeof body.remark === 'string' && body.remark.trim())
        ? body.remark.trim()
        : 'ไม่อนุญาตให้ยกเลิกวันลา';

      const reqInfo = await findLeaveRequest(env.DB, leaveId);
      if (!reqInfo) {
        return jsonResponse({ error: 'ไม่พบคำขอลางานที่ระบุ' }, 404);
      }
      if (reqInfo.cancel_status !== 'pending') {
        return jsonResponse({ success: false, message: 'คำขอนี้ไม่ได้อยู่ในสถานะรอพิจารณาการยกเลิก หรือดำเนินการไปแล้ว' }, 400);
      }

      await env.DB.prepare(`
        UPDATE leave_requests
        SET cancel_status = 'rejected',
            cancel_remark = ?,
            cancel_decided_at = datetime('now', '+7 hours'),
            updated_at = datetime('now', '+7 hours')
        WHERE request_id = ?
      `).bind(remarkText, reqInfo.request_id).run();

      const reqCode = formatRequestCode(reqInfo.request_id, reqInfo.request_no);
      const typeName = (reqInfo.type_name || 'การลา').replace(/พักร้อน/g, 'พักผ่อน');

      const rangeBE = formatThaiDateRangeBE(reqInfo.start_date, reqInfo.end_date, reqInfo.total_days);

      // แจ้งเตือน User เจ้าของคำขอ
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'rejected', 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        reqInfo.user_id,
        `ไม่อนุญาตคำขอยกเลิกวันลา (${typeName})`,
        `คำขอยกเลิกวันลา ${reqCode} (${rangeBE}) ไม่ได้รับอนุญาต (${remarkText})`
      ).run().catch(() => { });

      // ทำเครื่องหมายแจ้งเตือนคำขอยกเลิกนี้ฝั่ง Admin เป็นอ่านแล้ว
      await env.DB.prepare(`
        UPDATE notifications SET is_read = 1
        WHERE (target_role IN ('admin', 'approver') OR title LIKE '%มีคำขอยกเลิก%')
          AND description LIKE ?
      `).bind(`%${reqCode}%`).run().catch(() => { });

      return jsonResponse({
        success: true,
        requestId: reqInfo.request_id,
        cancelStatus: 'rejected',
        message: 'ไม่อนุญาตให้ยกเลิกวันลาเรียบร้อยแล้ว',
      });
    }

    // -------------------------------------------------------------
    // 7. บันทึกความยินยอม PDPA (Consent) - บันทึกลง D1 ต่อผู้ใช้รายบุคคล
    // POST /api/pdpa/consent
    // -------------------------------------------------------------
    if (path === '/pdpa/consent' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const { healthConsent, userId, email, employeeId } = body;

      let targetUserId = null;
      if (userId) {
        const clean = String(userId).replace(/^usr-/, '');
        if (/^\d+$/.test(clean)) targetUserId = Number(clean);
      }
      if (!targetUserId && (email || employeeId)) {
        const u = await env.DB.prepare('SELECT user_id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?)')
          .bind(email || '', employeeId || '').first().catch(() => null);
        if (u) targetUserId = u.user_id;
      }

      if (!authUser.isAdmin) {
        const hasOtherIdentifier = Boolean(userId || email || employeeId);
        if (hasOtherIdentifier) {
          if (targetUserId && Number(targetUserId) !== Number(authUser.userId)) {
            return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์บันทึกความยินยอม PDPA แทนผู้อื่น' }, 403);
          }
          if (userId && !targetUserId) {
            return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์บันทึกความยินยอม PDPA แทนผู้อื่น' }, 403);
          }
          if (email && String(email).trim().toLowerCase() !== String(authUser.email || '').trim().toLowerCase()) {
            return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์บันทึกความยินยอม PDPA แทนผู้อื่น' }, 403);
          }
          if (employeeId && String(employeeId).trim().toLowerCase() !== String(authUser.employeeCode || '').trim().toLowerCase()) {
            return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์บันทึกความยินยอม PDPA แทนผู้อื่น' }, 403);
          }
        }
      }

      await ensureTableColumns(env.DB, 'pdpa_consents', SCHEMA_COLUMNS.pdpa_consents).catch(() => { });
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS pdpa_audit_logs (
          log_id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER,
          action TEXT NOT NULL,
          policy_version TEXT DEFAULT 'v1.0',
          details TEXT,
          ip_address TEXT,
          user_agent TEXT,
          created_at TEXT DEFAULT (datetime('now', '+7 hours'))
        )
      `).run().catch(() => { });

      const effectiveUserId = authUser.isAdmin ? (targetUserId || authUser?.userId || null) : authUser.userId;
      if (effectiveUserId) {
        const existingConsent = await env.DB.prepare(
          'SELECT consent_id FROM pdpa_consents WHERE user_id = ? LIMIT 1'
        ).bind(effectiveUserId).first().catch(() => null);

        if (existingConsent) {
          await env.DB.prepare(`
            UPDATE pdpa_consents
            SET is_granted = 1,
                granted_at = datetime('now', '+7 hours'),
                accepted_at = datetime('now', '+7 hours'),
                revoked_at = NULL
            WHERE consent_id = ?
          `).bind(existingConsent.consent_id).run().catch(() => { });
        } else {
          await env.DB.prepare(`
            INSERT INTO pdpa_consents (user_id, user_email, policy_id, consent_type, is_granted, granted_at, accepted_at, policy_version)
            VALUES (?, ?, 1, 'GENERAL_TERMS', 1, datetime('now', '+7 hours'), datetime('now', '+7 hours'), '1.0')
          `).bind(effectiveUserId, email || authUser?.email || '').run().catch(() => { });
        }
      }

      await env.DB.prepare(`
        INSERT INTO pdpa_audit_logs (user_id, action, policy_version, details, ip_address)
        VALUES (?, ?, 'v1.0', ?, 'Cloudflare Edge')
      `).bind(
        effectiveUserId,
        healthConsent ? 'AGREE_NOTICE_AND_HEALTH_DATA' : 'AGREE_NOTICE_ONLY',
        `User ${effectiveUserId || 'anonymous'} submitted consent choice: Health=${Boolean(healthConsent)}`
      ).run().catch(() => { });

      return jsonResponse({ success: true, message: 'บันทึกความยินยอม PDPA ลงฐานข้อมูล D1 สำเร็จ' });
    }

    // -------------------------------------------------------------
    // 8. อัปเดตข้อมูลผู้ใช้ (Update User Profile)
    // PUT or POST /api/users/profile
    // -------------------------------------------------------------
    if ((path === '/users/profile' || path === '/auth/profile') && (method === 'PUT' || method === 'POST')) {
      const body = await request.json().catch(() => ({}));
      let {
        name, fullName, email, phone, title, position, department, avatar, employeeId, gender, employmentType,
        yearsOfService, years_of_service,
        prefix, firstName, lastName,
        prefixEn, firstNameEn, lastNameEn, englishName
      } = body;
      const parsedProfileYears =
        yearsOfService !== undefined && yearsOfService !== null && yearsOfService !== ''
          ? Math.max(0, Number(yearsOfService) || 0)
          : (years_of_service !== undefined && years_of_service !== null && years_of_service !== ''
            ? Math.max(0, Number(years_of_service) || 0)
            : null);

      const rawThaiName = (typeof name === 'string' && name.trim()) || (typeof fullName === 'string' && fullName.trim()) || '';
      if (firstName || lastName) {
        // คงคำนำหน้าเดิมในฐานข้อมูลหากไม่ได้ส่ง prefix หรือ gender มาด้วย (ป้องกันการเขียนทับเป็น 'นาย')
        prefix = (typeof prefix === 'string' && prefix.trim())
          ? prefix.trim()
          : (rawThaiName ? parseThaiName(rawThaiName, gender).prefix : (gender === 'หญิง' ? 'นางสาว' : (gender === 'ชาย' ? 'นาย' : null)));
        firstName = (typeof firstName === 'string') ? firstName.trim() : '';
        lastName = (typeof lastName === 'string') ? lastName.trim() : '';
        if (prefix && firstName.startsWith(prefix)) {
          while (firstName.startsWith(prefix)) {
            firstName = firstName.slice(prefix.length).trim();
          }
        }
      } else if (rawThaiName) {
        const parsedTh = parseThaiName(rawThaiName, gender);
        prefix = parsedTh.prefix || null;
        firstName = parsedTh.firstName;
        lastName = parsedTh.lastName;
        if (prefix && firstName.startsWith(prefix)) {
          while (firstName.startsWith(prefix)) {
            firstName = firstName.slice(prefix.length).trim();
          }
        }
      }
      if (!prefix && gender) {
        prefix = gender === 'หญิง' ? 'นางสาว' : (gender === 'ชาย' ? 'นาย' : null);
      }

      // จัดการแยกชื่อภาษาอังกฤษ (prefix_en, first_name_en, last_name_en)
      if (firstNameEn || lastNameEn) {
        prefixEn = (typeof prefixEn === 'string' && prefixEn.trim()) ? prefixEn.trim() : (gender === 'ชาย' ? 'Mr.' : 'Ms.');
        firstNameEn = (typeof firstNameEn === 'string') ? firstNameEn.trim() : '';
        lastNameEn = (typeof lastNameEn === 'string') ? lastNameEn.trim() : '';
      } else if (englishName && typeof englishName === 'string') {
        const parsedEn = parseEnglishName(englishName, gender, prefix);
        prefixEn = parsedEn.prefixEn;
        firstNameEn = parsedEn.firstNameEn;
        lastNameEn = parsedEn.lastNameEn;
      }
      if (!prefixEn && (firstNameEn || englishName || gender || prefix)) {
        prefixEn = (gender === 'ชาย' || prefix?.includes('นาย')) ? 'Mr.' : ((prefix?.includes('นาง') && !prefix?.includes('นางสาว')) ? 'Mrs.' : 'Ms.');
      }
      const fullEnglishName = englishName || (firstNameEn ? `${prefixEn ? prefixEn + ' ' : ''}${firstNameEn} ${lastNameEn || ''}`.trim() : null);

      // 1. ระบุผู้ใช้จากรหัส ID ใน Body เป็นหลัก (raw_id, user_id, userId, id)
      const rawId = body.raw_id || body.user_id || body.userId || body.id;
      const cleanId = rawId ? String(rawId).replace(/^usr-/, '').trim() : '';
      const validUid = /^\d+$/.test(cleanId) ? Number(cleanId) : null;

      let user = null;
      if (validUid) {
        user = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(validUid).first().catch(() => null);
      }

      // 2. หากยังไม่พบ ค้นหาจาก oldEmail, email, employee_code, หรือ english_name
      if (!user) {
        const searchOldEmail = (body.oldEmail ? String(body.oldEmail).trim() : '') || '';
        const searchEmail = (email ? String(email).trim() : '') || '';
        const searchCode = (employeeId ? String(employeeId).trim() : '') || (body.employee_code ? String(body.employee_code).trim() : '') || '';
        const searchEn = (englishName ? String(englishName).trim() : '') || '';

        user = await env.DB.prepare(`
          SELECT * FROM users 
          WHERE (LOWER(email) = LOWER(?) AND ? != '')
             OR (LOWER(email) = LOWER(?) AND ? != '')
             OR (LOWER(employee_code) = LOWER(?) AND ? != '')
             OR (LOWER(english_name) = LOWER(?) AND ? != '')
          LIMIT 1
        `).bind(
          searchOldEmail, searchOldEmail,
          searchEmail, searchEmail,
          searchCode, searchCode,
          searchEn, searchEn
        ).first().catch(() => null);
      }

      // 3. Fallback: ใช้ผู้ใช้จาก Verified Auth Token เท่านั้น
      if (!user && authUser?.userId) {
        user = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(authUser.userId).first().catch(() => null);
      }

      // ตรวจสอบสิทธิ์เจ้าของบัญชี (ห้ามพนักงานแก้ไขข้อมูลส่วนตัวของผู้อื่น)
      if (!authUser.isAdmin && (!user || Number(user.user_id) !== Number(authUser.userId))) {
        return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์แก้ไขข้อมูลส่วนตัวของผู้อื่น' }, 403);
      }

      if (!user || !user.user_id) {
        return jsonResponse({
          success: false,
          message: 'ไม่พบบัญชีผู้ใช้งานในระบบฐานข้อมูล Cloudflare D1 ที่ต้องการแก้ไข',
        }, 404);
      }

      const targetUserId = user.user_id;

      // ตรวจสอบความถูกต้องและไม่ซ้ำของอีเมลใหม่
      let updateEmail = (typeof email === 'string' && email.trim()) ? email.trim().toLowerCase() : null;
      if (updateEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updateEmail)) {
        return jsonResponse({ success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' }, 400);
      }
      if (updateEmail && updateEmail !== user.email?.toLowerCase()) {
        const dupUser = await env.DB.prepare('SELECT user_id FROM users WHERE LOWER(email) = ? AND user_id != ?')
          .bind(updateEmail, targetUserId).first().catch(() => null);
        if (dupUser) {
          return jsonResponse({ success: false, message: 'อีเมลนี้ถูกใช้งานโดยบัญชีอื่นในระบบแล้ว' }, 400);
        }
      }

      if (avatar !== undefined && avatar !== null && !isSafeAttachmentUrl(avatar)) {
        return jsonResponse({ success: false, message: 'รูปแบบรูปภาพโปรไฟล์หรือ URL ไม่ปลอดภัยหรือไม่รองรับ' }, 400);
      }

      try {
        await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);

        const deptId = await resolveOrCreateDepartmentId(env.DB, department, user.department_id || null);
        const nextPosition = resolvePositionValue(title, position, null);

        const rawProfileHire = body.hireDate !== undefined ? body.hireDate : body.hire_date;
        const nextProfileHireDate = (typeof rawProfileHire === 'string' && rawProfileHire.trim())
          ? rawProfileHire.trim()
          : (user.hire_date ?? null);
        if (nextProfileHireDate && !isValidIsoDate(nextProfileHireDate)) {
          return jsonResponse({ success: false, message: 'รูปแบบวันที่เริ่มงานไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' }, 400);
        }
        const effectiveProfileYears = rawProfileHire !== undefined
          ? resolveUserYearsOfService(nextProfileHireDate, parsedProfileYears ?? user.years_of_service ?? 0)
          : parsedProfileYears;

        // ป้องกันผู้ใช้ทั่วไปเปลี่ยนแปลงประเภทบุคลากร อายุงาน วันเริ่มงาน เพศ หรือสิทธิ์ผู้ใช้งานด้วยตนเอง
        if (!authUser.isAdmin) {
          const curEmpType = String(user.employment_type || 'ข้าราชการ').trim();
          const curGender = String(user.gender || (user.prefix?.includes('นาง') ? 'หญิง' : 'ชาย')).trim();
          const curHireDate = String(user.hire_date || '').trim();
          const curEffectiveYears = resolveUserYearsOfService(user.hire_date, user.years_of_service ?? 0);

          const triedChangeEmpType = employmentType !== undefined && String(employmentType).trim() !== '' && String(employmentType).trim() !== curEmpType;
          const triedChangeGender = body.gender !== undefined && String(body.gender).trim() !== '' && String(body.gender).trim() !== curGender;
          const triedChangeHireDate = rawProfileHire !== undefined && String(rawProfileHire || '').trim() !== curHireDate;
          const triedChangeYears = parsedProfileYears !== null && parsedProfileYears !== curEffectiveYears;
          const triedChangeRole =
            (body.role !== undefined && String(body.role).trim().toLowerCase() !== 'employee') ||
            body.roleId !== undefined ||
            body.role_id !== undefined;

          if (triedChangeEmpType || triedChangeGender || triedChangeHireDate || triedChangeYears || triedChangeRole) {
            return jsonResponse({
              success: false,
              message: 'ไม่มีสิทธิ์เปลี่ยนแปลงประเภทบุคลากร อายุงาน วันเริ่มงาน เพศ หรือสิทธิ์ผู้ใช้งานด้วยตนเอง กรุณาติดต่อผู้ดูแลระบบ',
            }, 403);
          }
        }

        // บันทึกและแทนที่ข้อมูลส่วนตัวลงในตาราง users ในฐานข้อมูล D1
        await env.DB.prepare(`
          UPDATE users 
          SET prefix = COALESCE(?, prefix),
              first_name = COALESCE(?, first_name),
              last_name = COALESCE(?, last_name),
              prefix_en = COALESCE(?, prefix_en),
              first_name_en = COALESCE(?, first_name_en),
              last_name_en = COALESCE(?, last_name_en),
              english_name = COALESCE(?, english_name),
              gender = COALESCE(?, gender),
              employment_type = COALESCE(?, employment_type),
              hire_date = ?,
              years_of_service = COALESCE(?, years_of_service),
              email = COALESCE(?, email),
              phone = COALESCE(?, phone),
              position = COALESCE(?, position),
              department_id = COALESCE(?, department_id),
              avatar_url = COALESCE(?, avatar_url),
              updated_at = datetime('now', 'localtime')
          WHERE user_id = ?
        `).bind(
          prefix || null,
          firstName || null,
          lastName || null,
          prefixEn || null,
          firstNameEn || null,
          lastNameEn || null,
          fullEnglishName || null,
          authUser.isAdmin ? (gender || null) : null,
          authUser.isAdmin ? (employmentType || null) : null,
          authUser.isAdmin ? nextProfileHireDate : (user.hire_date ?? null),
          authUser.isAdmin ? effectiveProfileYears : null,
          updateEmail || null,
          phone || null,
          nextPosition,
          deptId,
          avatar || null,
          targetUserId
        ).run();

        // อัปเดตโควตาลาพักผ่อนใน employee_leave_quotas อัตโนมัติ (เฉพาะเมื่อผู้ดูแลระบบเป็นผู้แก้ไข)
        if (authUser.isAdmin && (effectiveProfileYears !== null || employmentType || rawProfileHire !== undefined)) {
          const nextEmpType = employmentType || user.employment_type || 'ข้าราชการ';
          const nextYears = effectiveProfileYears !== null ? effectiveProfileYears : Number(user.years_of_service ?? 0);
          const nextVacLimit = getVacationQuotaByRule(nextEmpType, nextYears);
          const curYear = extractFiscalYear();
          const curVacRow = await env.DB.prepare(
            'SELECT used_days FROM employee_leave_quotas WHERE user_id = ? AND leave_type_id = 1 AND fiscal_year = ? LIMIT 1'
          ).bind(targetUserId, curYear).first().catch(() => null);
          const usedVac = Number(curVacRow?.used_days ?? 0);
          const remVac = Math.max(0, nextVacLimit - usedVac);
          await upsertEmployeeQuotaType(env.DB, targetUserId, 1, curYear, nextVacLimit, nextVacLimit, usedVac, remVac);
        }

        // ดึงข้อมูลผู้ใช้ล่าสุดหลังอัปเดตจาก D1 โดยตรงเพื่อส่งกลับให้ Frontend
        const freshUser = await env.DB.prepare(`
          SELECT u.*, d.name_th as department_name, r.code as role_code
          FROM users u
          LEFT JOIN departments d ON u.department_id = d.department_id
          LEFT JOIN roles r ON u.role_id = r.role_id
          WHERE u.user_id = ?
        `).bind(targetUserId).first().catch(() => null);

        return jsonResponse({
          success: true,
          message: 'บันทึกและอัปเดตข้อมูลส่วนบุคคลลงฐานข้อมูล Cloudflare D1 เรียบร้อยแล้ว',
          user: freshUser ? {
            id: `usr-${freshUser.user_id}`,
            raw_id: freshUser.user_id,
            userId: freshUser.user_id,
            employeeId: freshUser.employee_code,
            name: `${freshUser.prefix || ''}${freshUser.first_name} ${freshUser.last_name}`.trim(),
            prefix: freshUser.prefix,
            firstName: freshUser.first_name,
            lastName: freshUser.last_name,
            prefixEn: freshUser.prefix_en,
            firstNameEn: freshUser.first_name_en,
            lastNameEn: freshUser.last_name_en,
            englishName: freshUser.english_name,
            gender: freshUser.gender,
            employmentType: freshUser.employment_type,
            hireDate: freshUser.hire_date || '',
            yearsOfService: Number(freshUser.years_of_service ?? 0),
            email: freshUser.email,
            phone: freshUser.phone,
            title: freshUser.position,
            position: freshUser.position,
            department: freshUser.department_name || department,
            avatar: freshUser.avatar_url,
            role: (freshUser.role_code || '').toLowerCase() === 'system_admin' ? 'admin' : (freshUser.role_code || 'employee').toLowerCase(),
          } : {
            ...body,
            id: `usr-${targetUserId}`,
            raw_id: targetUserId,
            userId: targetUserId,
            email: updateEmail || email,
            prefix,
            firstName,
            lastName,
            prefixEn,
            firstNameEn,
            lastNameEn,
            englishName: fullEnglishName || '',
            gender: gender || (prefix?.includes('นาง') ? 'หญิง' : 'ชาย'),
            employmentType: employmentType || 'ข้าราชการ',
          },
        });
      } catch (dbErr) {
        console.error('[D1 Update Profile Error]:', dbErr);
        return jsonResponse({
          success: false,
          message: `เกิดข้อผิดพลาดในการบันทึกข้อมูลลงฐานข้อมูล D1: ${dbErr.message}`,
        }, 500);
      }
    }

    // -------------------------------------------------------------
    // 9.5 คำขอแก้ไขวัน/เดือน/ปีที่เริ่มงาน (ต้องแจ้งเตือนและให้ Admin ยืนยัน)
    // POST /api/hire-date-requests
    // GET  /api/hire-date-requests
    // GET  /api/hire-date-requests/:id
    // POST /api/hire-date-requests/:id/approve
    // POST /api/hire-date-requests/:id/reject
    // -------------------------------------------------------------
    if (path === '/hire-date-requests' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const rawRequested = body.requestedHireDate ?? body.hireDate ?? body.hire_date ?? '';
      const requestedHireDate = typeof rawRequested === 'string' ? rawRequested.trim() : '';

      if (!requestedHireDate || !isValidIsoDate(requestedHireDate)) {
        return jsonResponse({
          success: false,
          message: 'กรุณาระบุวัน/เดือน/ปีที่เริ่มงานที่ต้องการแก้ไขให้ถูกต้อง (YYYY-MM-DD)',
        }, 400);
      }

      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);

      const targetUser = await env.DB.prepare(`
        SELECT u.*, d.name_th as department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        WHERE u.user_id = ?
        LIMIT 1
      `).bind(authUser.userId).first().catch(() => null);

      if (!targetUser || !targetUser.user_id) {
        return jsonResponse({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งานในระบบ' }, 404);
      }

      const dbOldHireDate = String(targetUser.hire_date || '').trim();
      const rawBodyOldHire = body.oldHireDate ?? body.old_hire_date ?? '';
      const bodyOldHireDate =
        typeof rawBodyOldHire === 'string' && isValidIsoDate(rawBodyOldHire.trim())
          ? rawBodyOldHire.trim()
          : '';
      const oldHireDate = dbOldHireDate || bodyOldHireDate;
      const oldYearsOfService = resolveUserYearsOfService(oldHireDate, targetUser.years_of_service ?? 0);
      if (oldHireDate && oldHireDate === requestedHireDate) {
        return jsonResponse({
          success: false,
          message: 'วันเริ่มงานที่ระบุตรงกับข้อมูลเดิมอยู่แล้ว',
        }, 400);
      }

      const employeeName = `${targetUser.prefix || ''}${targetUser.first_name || ''} ${targetUser.last_name || ''}`.trim() || targetUser.email || 'พนักงาน';
      const deptName = targetUser.department_name || 'สำนักงานสหกรณ์จังหวัดขอนแก่น';
      const posName = targetUser.position || 'เจ้าหน้าที่';
      const empType = targetUser.employment_type || 'ข้าราชการ';

      // ยกเลิกคำขอเดิมที่ยังค้างอยู่ของผู้ใช้คนเดียวกัน เพื่อใช้คำขอล่าสุดแทน
      await env.DB.prepare(`
        UPDATE hire_date_change_requests
        SET status = 'superseded'
        WHERE user_id = ? AND status = 'pending'
      `).bind(targetUser.user_id).run().catch(() => { });

      const ins = await env.DB.prepare(`
        INSERT INTO hire_date_change_requests (
          user_id, employee_code, employee_name, department, position, employment_type,
          old_hire_date, requested_hire_date, status, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now', '+7 hours'))
      `).bind(
        targetUser.user_id,
        targetUser.employee_code || '',
        employeeName,
        deptName,
        posName,
        empType,
        oldHireDate || null,
        requestedHireDate
      ).run();

      const newReqId = ins?.meta?.last_row_id || ins?.meta?.lastRowId;
      const oldThai = oldHireDate
        ? formatThaiDateBE(oldHireDate)
        : (oldYearsOfService > 0 ? `อายุงานเดิม ${oldYearsOfService} ปี` : 'ยังไม่ได้ระบุ');
      const newThai = formatThaiDateBE(requestedHireDate);

      // แจ้งเตือนผู้ดูแลระบบ (Admin) เพื่อตรวจสอบและกดยืนยันการเปลี่ยนวันเริ่มงาน
      const adminTitle = `มีคำขอแก้ไขวันเริ่มงานจาก ${employeeName}`;
      const adminDesc = `พนักงาน: ${employeeName} ขอแก้ไขวันเริ่มงานเป็น ${newThai} (เดิม: ${oldThai}) — กรุณาตรวจสอบและยืนยันการเปลี่ยน สามารถตรวจสอบได้ที่ https://dpis.cpd.go.th`;
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, link_url, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'hire_date_request', ?, 0, 'admin', datetime('now', '+7 hours'))
      `).bind(
        targetUser.user_id,
        adminTitle,
        adminDesc,
        `/hire-date-request/${newReqId}`
      ).run().catch(() => { });

      // แจ้งเตือนกลับไปยังพนักงานเจ้าของคำขอ
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, link_url, is_read, target_role, created_at)
        VALUES (?, ?, ?, 'pending', '/settings', 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        targetUser.user_id,
        'ส่งคำขอแก้ไขวันเริ่มงานแล้ว',
        `ระบบได้ส่งคำขอแก้ไขวันเริ่มงานเป็น ${newThai} ไปยังผู้ดูแลระบบเพื่อตรวจสอบและยืนยันแล้ว`
      ).run().catch(() => { });

      return jsonResponse({
        success: true,
        message: 'ส่งข้อความแจ้งเตือนคำขอแก้ไขวันเริ่มงานไปยังผู้ดูแลระบบเพื่อยืนยันแล้ว',
        request: {
          id: newReqId,
          userId: targetUser.user_id,
          employeeCode: targetUser.employee_code || '',
          employeeName,
          department: deptName,
          position: posName,
          employmentType: empType,
          oldHireDate: oldHireDate || '',
          oldYearsOfService,
          requestedHireDate,
          status: 'pending',
          verifyUrl: 'https://dpis.cpd.go.th',
        },
      });
    }

    if (path === '/hire-date-requests' && method === 'GET') {
      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);
      const q = authUser.isAdmin
        ? await env.DB.prepare(`
            SELECT r.*, u.hire_date as current_hire_date, u.years_of_service as current_years_of_service, u.employment_type as current_emp_type
            FROM hire_date_change_requests r
            LEFT JOIN users u ON r.user_id = u.user_id
            ORDER BY r.created_at DESC, r.request_id DESC
            LIMIT 100
          `).all().catch(() => ({ results: [] }))
        : await env.DB.prepare(`
            SELECT r.*, u.hire_date as current_hire_date, u.years_of_service as current_years_of_service, u.employment_type as current_emp_type
            FROM hire_date_change_requests r
            LEFT JOIN users u ON r.user_id = u.user_id
            WHERE r.user_id = ?
            ORDER BY r.created_at DESC, r.request_id DESC
            LIMIT 20
          `).bind(authUser.userId).all().catch(() => ({ results: [] }));

      const items = (q.results || []).map((r) => {
        const effOldHire = r.old_hire_date || (r.status === 'pending' ? (r.current_hire_date || '') : '');
        return {
          id: r.request_id,
          userId: r.user_id,
          employeeCode: r.employee_code || '',
          employeeName: r.employee_name || '',
          department: r.department || '',
          position: r.position || '',
          employmentType: r.current_emp_type || r.employment_type || 'ข้าราชการ',
          oldHireDate: effOldHire,
          currentHireDate: r.current_hire_date || '',
          oldYearsOfService: resolveUserYearsOfService(effOldHire, r.current_years_of_service ?? 0),
          requestedHireDate: r.requested_hire_date || '',
          status: r.status || 'pending',
          adminRemark: r.admin_remark || '',
          decidedBy: r.decided_by || null,
          decidedAt: r.decided_at || '',
          createdAt: r.created_at || '',
          verifyUrl: 'https://dpis.cpd.go.th',
        };
      });
      return jsonResponse({ success: true, requests: items });
    }

    if (path.match(/^\/hire-date-requests\/(\d+)$/) && method === 'GET') {
      await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users);
      const reqId = Number(path.match(/^\/hire-date-requests\/(\d+)$/)[1]);
      const row = await env.DB.prepare(`
        SELECT r.*, u.hire_date as current_hire_date, u.years_of_service as current_years_of_service, u.employment_type as current_emp_type
        FROM hire_date_change_requests r
        LEFT JOIN users u ON r.user_id = u.user_id
        WHERE r.request_id = ?
        LIMIT 1
      `).bind(reqId).first().catch(() => null);

      if (!row) {
        return jsonResponse({ success: false, message: 'ไม่พบคำขอแก้ไขวันเริ่มงานนี้' }, 404);
      }
      if (!authUser.isAdmin && Number(row.user_id) !== Number(authUser.userId)) {
        return jsonResponse({ success: false, message: 'ไม่มีสิทธิ์เข้าถึงคำขอนี้' }, 403);
      }

      const effOldHire = row.old_hire_date || (row.status === 'pending' ? (row.current_hire_date || '') : '');
      return jsonResponse({
        success: true,
        request: {
          id: row.request_id,
          userId: row.user_id,
          employeeCode: row.employee_code || '',
          employeeName: row.employee_name || '',
          department: row.department || '',
          position: row.position || '',
          employmentType: row.current_emp_type || row.employment_type || 'ข้าราชการ',
          oldHireDate: effOldHire,
          currentHireDate: row.current_hire_date || '',
          oldYearsOfService: resolveUserYearsOfService(effOldHire, row.current_years_of_service ?? 0),
          requestedHireDate: row.requested_hire_date || '',
          status: row.status || 'pending',
          adminRemark: row.admin_remark || '',
          decidedBy: row.decided_by || null,
          decidedAt: row.decided_at || '',
          createdAt: row.created_at || '',
          verifyUrl: 'https://dpis.cpd.go.th',
        },
      });
    }

    if (path.match(/^\/hire-date-requests\/(\d+)\/(approve|reject)$/) && method === 'POST') {
      if (!authUser.isAdmin) {
        return jsonResponse({ success: false, message: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถยืนยันหรือปฏิเสธคำขอได้' }, 403);
      }
      const m = path.match(/^\/hire-date-requests\/(\d+)\/(approve|reject)$/);
      const reqId = Number(m[1]);
      const action = m[2]; // 'approve' | 'reject'
      const body = await request.json().catch(() => ({}));
      const adminRemark = typeof body.remark === 'string' ? body.remark.trim() : '';

      const row = await env.DB.prepare('SELECT * FROM hire_date_change_requests WHERE request_id = ? LIMIT 1')
        .bind(reqId).first().catch(() => null);
      if (!row) {
        return jsonResponse({ success: false, message: 'ไม่พบคำขอแก้ไขวันเริ่มงานนี้' }, 404);
      }
      if (row.status !== 'pending') {
        return jsonResponse({
          success: false,
          message: row.status === 'approved'
            ? 'คำขอนี้ได้รับการยืนยันไปแล้ว'
            : 'คำขอนี้ถูกดำเนินการไปแล้ว',
        }, 400);
      }

      const newThai = formatThaiDateBE(row.requested_hire_date);
      const nextStatus = action === 'approve' ? 'approved' : 'rejected';

      if (action === 'approve') {
        const userRow = await env.DB.prepare('SELECT * FROM users WHERE user_id = ? LIMIT 1')
          .bind(row.user_id).first().catch(() => null);
        if (!userRow) {
          return jsonResponse({ success: false, message: 'ไม่พบบัญชีพนักงานในฐานข้อมูล' }, 404);
        }

        const nextYears = resolveUserYearsOfService(row.requested_hire_date, 0);
        await env.DB.prepare(`
          UPDATE users
          SET hire_date = ?,
              years_of_service = ?,
              updated_at = datetime('now', '+7 hours')
          WHERE user_id = ?
        `).bind(row.requested_hire_date, nextYears, row.user_id).run();

        // อัปเดตสิทธิ์วันลาพักผ่อนประจำปีตามอายุงานใหม่อัตโนมัติ
        const empType = userRow.employment_type || row.employment_type || 'ข้าราชการ';
        const nextVacLimit = getVacationQuotaByRule(empType, nextYears);
        const curYear = extractFiscalYear();
        const curVacRow = await env.DB.prepare(
          'SELECT used_days FROM employee_leave_quotas WHERE user_id = ? AND leave_type_id = 1 AND fiscal_year = ? LIMIT 1'
        ).bind(row.user_id, curYear).first().catch(() => null);
        const usedVac = Number(curVacRow?.used_days ?? 0);
        const remVac = Math.max(0, nextVacLimit - usedVac);
        await upsertEmployeeQuotaType(env.DB, row.user_id, 1, curYear, nextVacLimit, nextVacLimit, usedVac, remVac);
      }

      await env.DB.prepare(`
        UPDATE hire_date_change_requests
        SET status = ?,
            admin_remark = ?,
            decided_by = ?,
            decided_at = datetime('now', '+7 hours')
        WHERE request_id = ?
      `).bind(nextStatus, adminRemark || null, authUser.userId, reqId).run();

      // ทำเครื่องหมายอ่านการแจ้งเตือนฝั่ง Admin ของคำขอนี้
      await env.DB.prepare(`
        UPDATE notifications
        SET is_read = 1
        WHERE link_url = ? AND target_role = 'admin'
      `).bind(`/hire-date-request/${reqId}`).run().catch(() => { });

      // แจ้งเตือนผลกลับไปยังพนักงาน
      await env.DB.prepare(`
        INSERT INTO notifications (user_id, title, description, type, link_url, is_read, target_role, created_at)
        VALUES (?, ?, ?, ?, '/settings', 0, 'employee', datetime('now', '+7 hours'))
      `).bind(
        row.user_id,
        action === 'approve' ? 'อนุมัติการแก้ไขวันเริ่มงานแล้ว' : 'ไม่อนุมัติคำขอแก้ไขวันเริ่มงาน',
        action === 'approve'
          ? `ผู้ดูแลระบบยืนยันเปลี่ยนวันเริ่มงานของท่านเป็น ${newThai} เรียบร้อยแล้ว${adminRemark ? ` (หมายเหตุ: ${adminRemark})` : ''}`
          : `คำขอเปลี่ยนวันเริ่มงานเป็น ${newThai} ไม่ได้รับการอนุมัติ${adminRemark ? ` (เหตุผล: ${adminRemark})` : ''}`,
        action === 'approve' ? 'approved' : 'rejected'
      ).run().catch(() => { });

      return jsonResponse({
        success: true,
        message: action === 'approve'
          ? `ยืนยันเปลี่ยนวันเริ่มงานของ ${row.employee_name} เป็น ${newThai} เรียบร้อยแล้ว`
          : `ปฏิเสธคำขอแก้ไขวันเริ่มงานของ ${row.employee_name} เรียบร้อยแล้ว`,
        request: {
          id: row.request_id,
          userId: row.user_id,
          employeeName: row.employee_name,
          oldHireDate: row.old_hire_date || '',
          requestedHireDate: row.requested_hire_date,
          status: nextStatus,
          adminRemark,
        },
      });
    }

    // -------------------------------------------------------------
    // 10. ระบบถังขยะ (Trash Bin - เก็บไว้ 1 ปี / 365 วัน ก่อนลบถาวร)
    // GET    /api/trash
    // POST   /api/trash/:id/restore
    // DELETE /api/trash/:id
    // DELETE /api/trash  |  POST /api/trash/empty
    // -------------------------------------------------------------
    if (path === '/trash' && method === 'GET') {
      const purgedCount = await purgeExpiredTrash(env.DB);
      const entityTypeFilter = url.searchParams.get('entityType') || '';
      const query = entityTypeFilter
        ? env.DB.prepare('SELECT * FROM trash_bin WHERE entity_type = ? ORDER BY deleted_at DESC, trash_id DESC').bind(entityTypeFilter)
        : env.DB.prepare('SELECT * FROM trash_bin ORDER BY deleted_at DESC, trash_id DESC');
      const { results } = await query.all();

      const items = (results || []).map((row) => {
        let parsed = {};
        try {
          parsed = JSON.parse(row.payload_json || '{}');
        } catch {
          parsed = {};
        }
        return {
          id: row.trash_id,
          trashId: row.trash_id,
          entityType: row.entity_type,
          entityId: row.entity_id,
          title: row.title,
          subtitle: row.subtitle || '',
          deletedBy: row.deleted_by || 'ผู้ดูแลระบบ',
          deletedAt: row.deleted_at,
          expiresAt: row.expires_at,
          remainingDays: computeTrashRemainingDays(row.expires_at),
          display: parsed.display || {},
        };
      });

      return jsonResponse({
        success: true,
        retentionDays: 365,
        purgedCount,
        items,
      });
    }

    if (path.match(/^\/trash\/(\d+)\/restore$/) && method === 'POST') {
      await ensureTrashTable(env.DB);
      const trashId = Number(path.match(/^\/trash\/(\d+)\/restore$/)[1]);
      const row = await env.DB.prepare('SELECT * FROM trash_bin WHERE trash_id = ?').bind(trashId).first();
      if (!row) {
        return jsonResponse({ success: false, message: 'ไม่พบรายการในถังขยะ (อาจถูกลบถาวรหรือกู้คืนไปแล้ว)' }, 404);
      }

      let payload = {};
      try {
        payload = JSON.parse(row.payload_json || '{}');
      } catch {
        return jsonResponse({ success: false, message: 'ข้อมูลสำรองในถังขยะไม่สมบูรณ์ ไม่สามารถกู้คืนได้' }, 400);
      }

      if (row.entity_type === 'leave_request') {
        const lr = payload.leaveRequest;
        if (!lr) {
          return jsonResponse({ success: false, message: 'ไม่พบข้อมูลคำขอลาในถังขยะ' }, 400);
        }

        // ตรวจสอบว่าผู้ใช้เจ้าของคำขอยังอยู่ในระบบหรือไม่
        const ownerExists = await env.DB.prepare('SELECT user_id FROM users WHERE user_id = ? LIMIT 1')
          .bind(lr.user_id).first().catch(() => null);
        if (!ownerExists) {
          return jsonResponse({
            success: false,
            message: 'ไม่สามารถกู้คืนคำขอลานี้ได้ เนื่องจากบัญชีพนักงานเจ้าของคำขอถูกลบอยู่ กรุณากู้คืนบัญชีพนักงานก่อน',
          }, 400);
        }

        await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });

        // ป้องกัน request_no ชนกับรายการใหม่ที่อาจสร้างขึ้นภายหลัง
        let restoreReqNo = lr.request_no || `LR-RES-${Date.now()}`;
        const dupReqNo = await env.DB.prepare('SELECT request_id FROM leave_requests WHERE request_no = ? LIMIT 1')
          .bind(restoreReqNo).first().catch(() => null);
        if (dupReqNo) {
          restoreReqNo = `${restoreReqNo}-R${Date.now().toString().slice(-4)}`;
        }

        const safeStatus = VALID_DB_STATUSES.has(lr.status) ? lr.status : 'pending';
        await env.DB.prepare(`
          INSERT INTO leave_requests (
            request_no, user_id, leave_type_id, start_date, end_date, total_days, reason,
            substitute_user_id, substitute_name, status, review_stage, approver_id, approved_at,
            rejection_reason, attachment_url, attachment_name,
            cancel_status, cancel_reason, cancel_attachment_url, cancel_attachment_name,
            cancel_requested_at, cancel_decided_at, cancel_remark,
            cancel_start_date, cancel_end_date, cancel_dates, cancel_days,
            created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+7 hours'))
        `).bind(
          restoreReqNo,
          lr.user_id,
          lr.leave_type_id,
          lr.start_date,
          lr.end_date,
          Number(lr.total_days || 1),
          lr.reason || '',
          lr.substitute_user_id ?? null,
          lr.substitute_name ?? null,
          safeStatus,
          lr.review_stage || 'not_submitted',
          lr.approver_id ?? null,
          lr.approved_at ?? null,
          lr.rejection_reason ?? null,
          lr.attachment_url ?? null,
          lr.attachment_name ?? null,
          lr.cancel_status ?? '',
          lr.cancel_reason ?? null,
          lr.cancel_attachment_url ?? null,
          lr.cancel_attachment_name ?? null,
          lr.cancel_requested_at ?? null,
          lr.cancel_decided_at ?? null,
          lr.cancel_remark ?? null,
          lr.cancel_start_date ?? null,
          lr.cancel_end_date ?? null,
          lr.cancel_dates ?? null,
          lr.cancel_days ?? null,
          lr.created_at || new Date().toISOString()
        ).run();

        // คืนยอดการใช้วันลาหากคำขอเดิมเป็นสถานะอนุมัติ
        const restoredDisplayStatus = mapDbRowToDisplayStatus(safeStatus, lr.review_stage);
        if (restoredDisplayStatus === 'อนุมัติ') {
          const year = extractFiscalYear(lr.start_date);
          await adjustUserLeaveQuota(env.DB, lr.user_id, lr.leave_type_id, year, Number(lr.total_days || 0));
        }

        await env.DB.prepare('DELETE FROM trash_bin WHERE trash_id = ?').bind(trashId).run();
        return jsonResponse({ success: true, entityType: 'leave_request', message: 'กู้คืนคำขอลางานเรียบร้อยแล้ว' });
      }

      if (row.entity_type === 'employee') {
        const u = payload.user;
        if (!u) {
          return jsonResponse({ success: false, message: 'ไม่พบข้อมูลพนักงานในถังขยะ' }, 400);
        }

        await ensureTableColumns(env.DB, 'users', SCHEMA_COLUMNS.users).catch(() => { });
        await ensureTableColumns(env.DB, 'leave_requests', SCHEMA_COLUMNS.leave_requests).catch(() => { });

        // ตรวจสอบว่าอีเมลหรือรหัสพนักงานซ้ำกับที่มีอยู่แล้วหรือไม่
        const conflict = await env.DB.prepare(
          'SELECT user_id, email, employee_code FROM users WHERE LOWER(email) = LOWER(?) OR employee_code = ? LIMIT 1'
        ).bind(u.email || '', u.employee_code || '').first().catch(() => null);
        if (conflict) {
          return jsonResponse({
            success: false,
            message: `ไม่สามารถกู้คืนได้ เนื่องจากอีเมล (${u.email}) หรือรหัสพนักงาน (${u.employee_code}) มีใช้งานอยู่ในระบบแล้ว`,
          }, 409);
        }

        // ตรวจสอบว่า user_id เดิมยังว่างอยู่หรือไม่ เพื่อรักษาความเชื่อมโยงเดิม
        const idOccupied = u.user_id
          ? await env.DB.prepare('SELECT user_id FROM users WHERE user_id = ? LIMIT 1').bind(u.user_id).first().catch(() => null)
          : true;

        let restoredUserId;
        if (!idOccupied && u.user_id) {
          await env.DB.prepare(`
            INSERT INTO users (
              user_id, employee_code, email, password_hash, prefix, first_name, last_name,
              prefix_en, first_name_en, last_name_en, english_name, gender, employment_type,
              hire_date, years_of_service, phone, department_id, role_id, position, avatar_url,
              is_active, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, datetime('now', '+7 hours'))
          `).bind(
            u.user_id,
            u.employee_code,
            u.email,
            u.password_hash || 'restored',
            u.prefix ?? null,
            u.first_name || '',
            u.last_name || '',
            u.prefix_en ?? null,
            u.first_name_en ?? null,
            u.last_name_en ?? null,
            u.english_name ?? null,
            u.gender || 'หญิง',
            u.employment_type || 'ข้าราชการ',
            u.hire_date ?? null,
            Number(u.years_of_service ?? 0),
            u.phone ?? null,
            u.department_id ?? null,
            u.role_id || 4,
            u.position ?? null,
            u.avatar_url ?? null,
            u.created_at || new Date().toISOString()
          ).run();
          restoredUserId = u.user_id;
        } else {
          const insUser = await env.DB.prepare(`
            INSERT INTO users (
              employee_code, email, password_hash, prefix, first_name, last_name,
              prefix_en, first_name_en, last_name_en, english_name, gender, employment_type,
              hire_date, years_of_service, phone, department_id, role_id, position, avatar_url,
              is_active, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, datetime('now', '+7 hours'))
          `).bind(
            u.employee_code,
            u.email,
            u.password_hash || 'restored',
            u.prefix ?? null,
            u.first_name || '',
            u.last_name || '',
            u.prefix_en ?? null,
            u.first_name_en ?? null,
            u.last_name_en ?? null,
            u.english_name ?? null,
            u.gender || 'หญิง',
            u.employment_type || 'ข้าราชการ',
            u.hire_date ?? null,
            Number(u.years_of_service ?? 0),
            u.phone ?? null,
            u.department_id ?? null,
            u.role_id || 4,
            u.position ?? null,
            u.avatar_url ?? null,
            u.created_at || new Date().toISOString()
          ).run();
          restoredUserId = insUser?.meta?.last_row_id;
        }

        // กู้คืนโควตาวันลา
        for (const q of (payload.quotas || [])) {
          await env.DB.prepare(`
            INSERT OR REPLACE INTO employee_leave_quotas (
              user_id, leave_type_id, fiscal_year, total_quota, carry_over_days,
              used_days, pending_days, remaining_days, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+7 hours'))
          `).bind(
            restoredUserId,
            q.leave_type_id,
            q.fiscal_year,
            Number(q.total_quota ?? 0),
            Number(q.carry_over_days ?? 0),
            Number(q.used_days ?? 0),
            Number(q.pending_days ?? 0),
            Number(q.remaining_days ?? 0)
          ).run().catch(() => { });
        }

        // กู้คืนประวัติการลาของพนักงาน
        for (const lr of (payload.leaveRequests || [])) {
          let restoreReqNo = lr.request_no || `LR-RES-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const dupReq = await env.DB.prepare('SELECT request_id FROM leave_requests WHERE request_no = ? LIMIT 1')
            .bind(restoreReqNo).first().catch(() => null);
          if (dupReq) {
            restoreReqNo = `${restoreReqNo}-R${Date.now().toString().slice(-4)}`;
          }
          const safeStatus = VALID_DB_STATUSES.has(lr.status) ? lr.status : 'pending';
          await env.DB.prepare(`
            INSERT INTO leave_requests (
              request_no, user_id, leave_type_id, start_date, end_date, total_days, reason,
              substitute_user_id, substitute_name, status, review_stage, approver_id, approved_at,
              rejection_reason, attachment_url, attachment_name,
              cancel_status, cancel_reason, cancel_attachment_url, cancel_attachment_name,
              cancel_requested_at, cancel_decided_at, cancel_remark,
              cancel_start_date, cancel_end_date, cancel_dates, cancel_days,
              created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+7 hours'))
          `).bind(
            restoreReqNo,
            restoredUserId,
            lr.leave_type_id,
            lr.start_date,
            lr.end_date,
            Number(lr.total_days || 1),
            lr.reason || '',
            lr.substitute_user_id ?? null,
            lr.substitute_name ?? null,
            safeStatus,
            lr.review_stage || 'not_submitted',
            lr.approver_id ?? null,
            lr.approved_at ?? null,
            lr.rejection_reason ?? null,
            lr.attachment_url ?? null,
            lr.attachment_name ?? null,
            lr.cancel_status ?? '',
            lr.cancel_reason ?? null,
            lr.cancel_attachment_url ?? null,
            lr.cancel_attachment_name ?? null,
            lr.cancel_requested_at ?? null,
            lr.cancel_decided_at ?? null,
            lr.cancel_remark ?? null,
            lr.cancel_start_date ?? null,
            lr.cancel_end_date ?? null,
            lr.cancel_dates ?? null,
            lr.cancel_days ?? null,
            lr.created_at || new Date().toISOString()
          ).run().catch(() => { });
        }

        await env.DB.prepare('DELETE FROM trash_bin WHERE trash_id = ?').bind(trashId).run();
        return jsonResponse({ success: true, entityType: 'employee', message: 'กู้คืนข้อมูลพนักงานและประวัติการลาเรียบร้อยแล้ว' });
      }

      return jsonResponse({ success: false, message: 'ไม่รองรับประเภทข้อมูลนี้' }, 400);
    }

    if (path.match(/^\/trash\/(\d+)$/) && method === 'DELETE') {
      await ensureTrashTable(env.DB);
      const trashId = Number(path.match(/^\/trash\/(\d+)$/)[1]);
      await env.DB.prepare('DELETE FROM trash_bin WHERE trash_id = ?').bind(trashId).run();
      return jsonResponse({ success: true, message: 'ลบข้อมูลออกจากถังขยะถาวรแล้ว' });
    }

    if ((path === '/trash' && method === 'DELETE') || (path === '/trash/empty' && method === 'POST')) {
      await ensureTrashTable(env.DB);
      const body = method === 'POST' ? await request.json().catch(() => ({})) : {};
      const entityType = body.entityType || url.searchParams.get('entityType') || '';
      if (entityType) {
        await env.DB.prepare('DELETE FROM trash_bin WHERE entity_type = ?').bind(entityType).run();
      } else {
        await env.DB.prepare('DELETE FROM trash_bin').run();
      }
      return jsonResponse({ success: true, message: 'ล้างข้อมูลในถังขยะถาวรเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // 10. ระบบติดตามการใช้งานฐานข้อมูล Cloudflare D1 (Admin Only)
    // -------------------------------------------------------------
    if (path === '/admin/d1-usage' && method === 'GET') {
      const period = url.searchParams.get('period') || 'daily';
      const source = url.searchParams.get('source') || 'auto';
      const days = url.searchParams.get('days') || '30';
      const report = await buildD1UsageReport({
        env,
        rawDb,
        period,
        source,
        days,
      });
      return jsonResponse(report);
    }

    if (path === '/admin/d1-usage/config' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const current = await loadD1AnalyticsConfig(env, rawDb);
      const nextConfig = {
        plan: body.plan === 'paid' ? 'paid' : (body.plan === 'free' ? 'free' : current.plan),
        accountId: body.accountId !== undefined ? String(body.accountId || '').trim() : current.accountId,
        databaseId: body.databaseId !== undefined ? String(body.databaseId || '').trim() : current.databaseId,
        apiToken: body.clearApiToken
          ? ''
          : (typeof body.apiToken === 'string' && body.apiToken.trim() !== ''
            ? body.apiToken.trim()
            : current.apiToken),
      };

      await saveD1AnalyticsConfig(rawDb, nextConfig);

      let testResult = null;
      if (body.testConnection && nextConfig.accountId && nextConfig.apiToken) {
        try {
          const utcTodayISO = getUtcDateISO();
          await fetchCloudflareD1GraphQL({
            accountId: nextConfig.accountId,
            databaseId: nextConfig.databaseId,
            apiToken: nextConfig.apiToken,
            startDate: shiftDateISO(utcTodayISO, -6),
            endDate: utcTodayISO,
          });
          testResult = { success: true, message: 'เชื่อมต่อ Cloudflare GraphQL Analytics API สำเร็จ' };
        } catch (testErr) {
          testResult = { success: false, message: testErr?.message || 'เชื่อมต่อไม่สำเร็จ' };
        }
      }

      return jsonResponse({
        success: true,
        message: 'บันทึกการตั้งค่า Cloudflare D1 เรียบร้อยแล้ว',
        config: {
          plan: nextConfig.plan,
          accountId: nextConfig.accountId,
          databaseId: nextConfig.databaseId,
          hasApiToken: Boolean(nextConfig.apiToken),
          maskedApiToken: maskToken(nextConfig.apiToken),
        },
        testResult,
      });
    }

    // หากไม่ตรงกับเส้นทางใดๆ
    return jsonResponse({ message: `API endpoint '${path}' not found` }, 404);

  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  } finally {
    if (shouldTrackD1Usage) {
      const flushTask = flushD1UsageBuffer(rawDb);
      if (typeof context.waitUntil === 'function') {
        context.waitUntil(flushTask);
      } else {
        await flushTask.catch(() => { });
      }
    }
  }
}
