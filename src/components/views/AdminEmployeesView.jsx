import React, { useState, useRef } from 'react';
import {
  Users,
  Search,
  Edit2,
  Shield,
  Download,
  X,
  Save,
  CalendarCheck,
  Clock,
  Plus,
  Trash2,
  UserPlus,
  Globe,
  Briefcase,
  Building,
  Mail,
  Phone,
  User,
  CheckCircle2,
  KeyRound,
  Eye,
  EyeOff,
  Lock,
  Camera,
  Upload,
  FileSpreadsheet,
} from 'lucide-react';
import { useLeave, getVacationEntitlement } from '../../context/LeaveContext';
import { downloadIndividualLeaveSummaryExcel } from '../../utils/exportLeaveSummaryExcel';
import { POSITIONS_BY_EMPLOYMENT_TYPE, JOB_TITLE_OPTIONS, DEPARTMENT_OPTIONS } from '../RegisterView';
import ValidationAlertModal from '../ValidationAlertModal';
import ThaiDatePicker from '../ThaiDatePicker';
import {
  getCurrentFiscalYearBE,
  isDateInFiscalYear,
  isDateInFiscalRound,
  getTodayThaiISO,
  formatThaiDateBE,
  calculateServiceFromHireDate,
  resolveEffectiveYearsOfService,
} from '../../utils/thaiDate';

const LEAVE_QUOTA_TYPES = [
  { key: 'vacation', label: 'ลาพักผ่อน', dotColor: 'bg-emerald-500', textColor: 'text-emerald-700' },
  { key: 'personal', label: 'ลากิจส่วนตัว', dotColor: 'bg-teal-500', textColor: 'text-teal-700' },
  { key: 'sick', label: 'ลาป่วย', dotColor: 'bg-rose-500', textColor: 'text-rose-600' },
  { key: 'maternity', label: 'ลาคลอดบุตร', dotColor: 'bg-pink-500', textColor: 'text-pink-600' },
  { key: 'paternity', label: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร', dotColor: 'bg-sky-500', textColor: 'text-sky-700' },
  { key: 'ordination', label: 'ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์', dotColor: 'bg-amber-500', textColor: 'text-amber-700' },
  { key: 'military', label: 'ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล', dotColor: 'bg-indigo-500', textColor: 'text-indigo-700' },
  { key: 'study', label: 'ลาไปศึกษา ฝึกอบรม หรือดูงาน', dotColor: 'bg-violet-500', textColor: 'text-violet-700' },
  { key: 'international', label: 'ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ', dotColor: 'bg-blue-500', textColor: 'text-blue-700' },
  { key: 'spouse', label: 'ลาติดตามคู่สมรส', dotColor: 'bg-rose-400', textColor: 'text-rose-600' },
  { key: 'rehab', label: 'ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ', dotColor: 'bg-teal-600', textColor: 'text-teal-800' },
];

function matchesEmployee(req, emp) {
  if (!req || !emp) return false;
  if (emp.raw_id && req.user_id && Number(req.user_id) === Number(emp.raw_id)) return true;
  if (req.userId && emp.id && (`usr-${req.userId}` === emp.id || String(req.userId) === String(emp.raw_id))) return true;
  if (emp.employeeId && req.employeeId && (req.employeeId === emp.employeeId || req.employeeId === emp.id)) return true;
  if (emp.id && req.employeeId === emp.id) return true;
  if (emp.email && req.employeeEmail && emp.email.toLowerCase() === req.employeeEmail.toLowerCase()) return true;
  if (emp.name && req.employeeName && req.employeeName.trim() === emp.name.trim()) return true;
  return false;
}

function isMaleEmployee(emp) {
  if (!emp) return false;
  if (emp.gender === 'ชาย') return true;
  if (emp.gender === 'หญิง') return false;
  const str = `${emp.prefix || ''} ${emp.name || ''} ${emp.prefixEn || ''} ${emp.englishName || ''}`.trim();
  if (/นาย|Mr\./i.test(str)) return true;
  return false;
}

export default function AdminEmployeesView() {
  const { employees, leaveRequests, updateEmployeeQuota, addEmployee, updateEmployee, deleteEmployee, adminSetUserPassword, showToast } = useLeave();
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [editingEmp, setEditingEmp] = useState(null);
  const [activeEditTab, setActiveEditTab] = useState('profile'); // 'profile' | 'quotas'
  const [showAddModal, setShowAddModal] = useState(false);
  const [deletingEmp, setDeletingEmp] = useState(null);
  const [validationAlert, setValidationAlert] = useState({
    isOpen: false,
    title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    message: '',
    items: [],
  });

  // Edit modal show password toggle
  const [showEditPassword, setShowEditPassword] = useState(false);
  const editAvatarInputRef = useRef(null);

  const handleEditAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      if (showToast) showToast('กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง (PNG, JPG, WEBP)', 'error');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      if (showToast) showToast('ไฟล์รูปภาพมีขนาดใหญ่เกิน 10MB กรุณาเลือกรูปภาพที่มีขนาดเล็กลง', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 400;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        setEditForm((prev) => ({ ...prev, avatar: dataUrl }));
        if (showToast) showToast('นำเข้ารูปภาพจากเครื่องสำเร็จแล้ว กรุณากดปุ่ม "บันทึกข้อมูล"', 'success');
      };
      img.onerror = () => {
        if (showToast) showToast('เกิดข้อผิดพลาดในการอ่านไฟล์รูปภาพ', 'error');
      };
      img.src = event.target.result;
    };
    reader.onerror = () => {
      if (showToast) showToast('ไม่สามารถอ่านไฟล์ได้', 'error');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Modal edit form state (Profile + Quotas)
  const [editForm, setEditForm] = useState({
    prefix: '',
    firstName: '',
    lastName: '',
    name: '',
    prefixEn: 'Mr.',
    firstNameEn: '',
    lastNameEn: '',
    englishName: '',
    gender: 'หญิง',
    employmentType: 'ข้าราชการ',
    hireDate: '',
    yearsOfService: 0,
    title: '',
    department: '',
    role: 'employee',
    email: '',
    phone: '',
    avatar: '',
    newPassword: '',
    vacationLimit: 10,
    vacationUsed: 0,
    vacationRem: 10,
    personalLimit: 45,
    personalUsed: 0,
    personalRem: 45,
    sickLimit: 60,
    sickUsed: 0,
    sickRem: 60,
    maternityLimit: 90,
    maternityUsed: 0,
    maternityRem: 90,
    paternityLimit: 15,
    paternityUsed: 0,
    paternityRem: 15,
    ordinationLimit: 120,
    ordinationUsed: 0,
    ordinationRem: 120,
    militaryLimit: 7,
    militaryUsed: 0,
    militaryRem: 7,
    studyLimit: 1460,
    studyUsed: 0,
    studyRem: 1460,
    internationalLimit: 1460,
    internationalUsed: 0,
    internationalRem: 1460,
    spouseLimit: 730,
    spouseUsed: 0,
    spouseRem: 730,
    rehabLimit: 365,
    rehabUsed: 0,
    rehabRem: 365,
  });

  const [addForm, setAddForm] = useState({
    prefix: 'นางสาว',
    firstName: '',
    lastName: '',
    prefixEn: 'Miss',
    firstNameEn: '',
    lastNameEn: '',
    gender: 'หญิง',
    employmentType: 'ข้าราชการ',
    hireDate: '',
    yearsOfService: 0,
    title: 'นักวิชาการสหกรณ์ปฏิบัติการ',
    department: 'กลุ่มส่งเสริมสหกรณ์ 1',
    role: 'employee',
    email: '',
    phone: '081-234-5678',
    password: 'password123',
    vacationLimit: 10,
    personalLimit: 45,
    sickLimit: 60,
    maternityLimit: 90,
    paternityLimit: 15,
    ordinationLimit: 120,
    militaryLimit: 7,
    studyLimit: 1460,
    internationalLimit: 1460,
    spouseLimit: 730,
    rehabLimit: 365,
  });

  const getEmployeeLeaveStats = (emp) => {
    const isMale = isMaleEmployee(emp);
    const empType = emp.employmentType || 'ข้าราชการ';
    const hireDate = emp.hireDate ?? emp.hire_date ?? '';
    const serviceInfo = calculateServiceFromHireDate(hireDate);
    const yearsOfService = resolveEffectiveYearsOfService(emp);
    const serviceLabel = serviceInfo ? serviceInfo.label : `${yearsOfService} ปี`;
    const vacEntitlement = getVacationEntitlement(empType, yearsOfService);
    const isSickAsActual = empType === 'พนักงานราชการ' || emp.isSickAsActual || Number(emp.sickLimit) === 999;
    const defaultPersonal = empType === 'พนักงานราชการ' ? 10 : 45;
    const defaultSick = isSickAsActual ? 999 : 60;

    const fiscalYearBE = getCurrentFiscalYearBE();
    const approvedLeaves = (leaveRequests || []).filter(
      (r) =>
        r.status === 'อนุมัติ' &&
        matchesEmployee(r, emp) &&
        isDateInFiscalYear(r.startDate || r.dateRange, fiscalYearBE)
    );
    const byTypeCount = {
      vacation: approvedLeaves.filter((r) => r.typeKey === 'vacation').length,
      personal: approvedLeaves.filter((r) => r.typeKey === 'personal').length,
      sick: approvedLeaves.filter((r) => r.typeKey === 'sick').length,
      maternity: isMale ? 0 : approvedLeaves.filter((r) => r.typeKey === 'maternity').length,
      paternity: !isMale ? 0 : approvedLeaves.filter((r) => r.typeKey === 'paternity').length,
      ordination: !isMale ? 0 : approvedLeaves.filter((r) => r.typeKey === 'ordination' || r.typeKey === 'hajj').length,
      military: !isMale ? 0 : approvedLeaves.filter((r) => r.typeKey === 'military').length,
      study: approvedLeaves.filter((r) => r.typeKey === 'study').length,
      international: approvedLeaves.filter((r) => r.typeKey === 'international').length,
      spouse: approvedLeaves.filter((r) => r.typeKey === 'spouse').length,
      rehab: approvedLeaves.filter((r) => r.typeKey === 'rehab').length,
    };

    const vacationLimit = Number(emp.vacationLimit ?? vacEntitlement.maxTotal);
    const vacationUsed = Number(
      emp.vacationUsed ?? Math.max(0, vacationLimit - Number(emp.vacationRem ?? vacationLimit))
    );
    const vacationRem = Number(emp.vacationRem ?? Math.max(0, vacationLimit - vacationUsed));

    const personalLimit = Number(emp.personalLimit ?? defaultPersonal);
    const personalRem = Number(emp.personalRem ?? personalLimit);
    const personalUsed = Number(emp.personalUsed ?? Math.max(0, personalLimit - personalRem));

    const sickLimit = isSickAsActual ? 999 : Number(emp.sickLimit ?? defaultSick);
    const sickRem = isSickAsActual ? 999 : Number(emp.sickRem ?? sickLimit);
    const sickUsed = Number(emp.sickUsed ?? (isSickAsActual ? 0 : Math.max(0, sickLimit - sickRem)));

    const maternityLimit = isMale ? 0 : Number(emp.maternityLimit ?? 90);
    const maternityRem = isMale ? 0 : Number(emp.maternityRem ?? maternityLimit);
    const maternityUsed = isMale ? 0 : Number(emp.maternityUsed ?? Math.max(0, maternityLimit - maternityRem));

    const sumApprovedDays = (key) =>
      approvedLeaves
        .filter((r) => r.typeKey === key || (key === 'ordination' && r.typeKey === 'hajj'))
        .reduce((sum, r) => sum + Number(r.days || 0), 0);

    const paternityLimit = !isMale ? 0 : Number(emp.paternityLimit ?? 15);
    const paternityUsed = !isMale ? 0 : Math.max(Number(emp.paternityUsed ?? 0), sumApprovedDays('paternity'));
    const paternityRem = !isMale ? 0 : Math.max(0, paternityLimit - paternityUsed);

    const ordinationLimit = !isMale ? 0 : Number(emp.ordinationLimit ?? 120);
    const ordinationUsed = !isMale ? 0 : Math.max(Number(emp.ordinationUsed ?? 0), sumApprovedDays('ordination'));
    const ordinationRem = !isMale ? 0 : Math.max(0, ordinationLimit - ordinationUsed);

    const militaryLimit = !isMale ? 0 : Number(emp.militaryLimit ?? 7);
    const militaryUsed = !isMale ? 0 : Math.max(Number(emp.militaryUsed ?? 0), sumApprovedDays('military'));
    const militaryRem = !isMale ? 0 : Math.max(0, militaryLimit - militaryUsed);

    const studyLimit = Number(emp.studyLimit ?? 1460);
    const studyUsed = Math.max(Number(emp.studyUsed ?? 0), sumApprovedDays('study'));
    const studyRem = Math.max(0, studyLimit - studyUsed);

    const internationalLimit = Number(emp.internationalLimit ?? 1460);
    const internationalUsed = Math.max(Number(emp.internationalUsed ?? 0), sumApprovedDays('international'));
    const internationalRem = Math.max(0, internationalLimit - internationalUsed);

    const spouseLimit = Number(emp.spouseLimit ?? 730);
    const spouseUsed = Math.max(Number(emp.spouseUsed ?? 0), sumApprovedDays('spouse'));
    const spouseRem = Math.max(0, spouseLimit - spouseUsed);

    const rehabLimit = Number(emp.rehabLimit ?? 365);
    const rehabUsed = Math.max(Number(emp.rehabUsed ?? 0), sumApprovedDays('rehab'));
    const rehabRem = Math.max(0, rehabLimit - rehabUsed);

    const totalUsedDays = vacationUsed + personalUsed + sickUsed + maternityUsed + paternityUsed + ordinationUsed + militaryUsed + studyUsed + internationalUsed + spouseUsed + rehabUsed;
    const femaleMatRem = isMale ? 0 : maternityRem;
    const femaleMatLimit = isMale ? 0 : maternityLimit;
    const maleOnlyRem = isMale ? (paternityRem + ordinationRem + militaryRem) : 0;
    const maleOnlyLimit = isMale ? (paternityLimit + ordinationLimit + militaryLimit) : 0;
    const commonNewRem = studyRem + internationalRem + spouseRem + rehabRem;
    const commonNewLimit = studyLimit + internationalLimit + spouseLimit + rehabLimit;
    const generalRem = isSickAsActual
      ? (vacationRem + personalRem + femaleMatRem + maleOnlyRem + commonNewRem)
      : (vacationRem + personalRem + sickRem + femaleMatRem + maleOnlyRem + commonNewRem);
    const generalLimit = isSickAsActual
      ? (vacationLimit + personalLimit + femaleMatLimit + maleOnlyLimit + commonNewLimit)
      : (vacationLimit + personalLimit + sickLimit + femaleMatLimit + maleOnlyLimit + commonNewLimit);

    return {
      approvedLeaves,
      approvedCount: approvedLeaves.length,
      byTypeCount,
      vacationLimit,
      vacationUsed,
      vacationRem,
      personalLimit,
      personalUsed,
      personalRem,
      sickLimit,
      sickUsed,
      sickRem,
      maternityLimit,
      maternityUsed,
      maternityRem,
      paternityLimit,
      paternityUsed,
      paternityRem,
      ordinationLimit,
      ordinationUsed,
      ordinationRem,
      militaryLimit,
      militaryUsed,
      militaryRem,
      studyLimit,
      studyUsed,
      studyRem,
      internationalLimit,
      internationalUsed,
      internationalRem,
      spouseLimit,
      spouseUsed,
      spouseRem,
      rehabLimit,
      rehabUsed,
      rehabRem,
      totalUsedDays,
      generalRem,
      generalLimit,
      isMale,
      isSickAsActual,
      hireDate,
      serviceLabel,
      yearsOfService,
      vacEntitlement,
    };
  };

  const filteredEmployees = employees.filter((emp) => {
    const q = search.toLowerCase().trim();
    const matchSearch =
      !q ||
      (emp.name || '').toLowerCase().includes(q) ||
      (emp.englishName || '').toLowerCase().includes(q) ||
      (emp.title || '').toLowerCase().includes(q);
    const matchDept = departmentFilter === 'all' || (emp.department || '').includes(departmentFilter);
    return matchSearch && matchDept;
  });

  const handleOpenEdit = (emp) => {
    const stats = getEmployeeLeaveStats(emp);
    setEditingEmp(emp);
    setActiveEditTab('profile');

    let prefix = emp.prefix || '';
    let firstName = emp.firstName || '';
    let lastName = emp.lastName || '';
    if (!firstName && emp.name) {
      const parts = emp.name.trim().split(/\s+/);
      if (['นาย', 'นาง', 'นางสาว'].includes(parts[0])) {
        prefix = parts[0];
        firstName = parts[1] || '';
        lastName = parts.slice(2).join(' ') || '';
      } else {
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ') || '';
      }
    }

    let prefixEn = emp.prefixEn || (emp.gender === 'ชาย' ? 'Mr.' : 'Ms.');
    let firstNameEn = emp.firstNameEn || '';
    let lastNameEn = emp.lastNameEn || '';
    if (!firstNameEn && emp.englishName) {
      const parts = emp.englishName.trim().split(/\s+/);
      const firstLower = parts[0].toLowerCase().replace(/\.$/, '');
      if (['mr', 'mrs', 'ms', 'miss'].includes(firstLower)) {
        prefixEn = firstLower === 'mr' ? 'Mr.' : (firstLower === 'mrs' ? 'Mrs.' : (firstLower === 'miss' ? 'Miss' : 'Ms.'));
        firstNameEn = parts[1] || '';
        lastNameEn = parts.slice(2).join(' ') || '';
      } else {
        firstNameEn = parts[0] || '';
        lastNameEn = parts.slice(1).join(' ') || '';
      }
    }

    const isMale = isMaleEmployee(emp) || stats.isMale;

    setEditForm({
      prefix,
      firstName,
      lastName,
      name: emp.name || '',
      prefixEn,
      firstNameEn,
      lastNameEn,
      englishName: emp.englishName || `${prefixEn} ${firstNameEn} ${lastNameEn}`.trim(),
      gender: emp.gender || (isMale ? 'ชาย' : 'หญิง'),
      employmentType: emp.employmentType || 'ข้าราชการ',
      hireDate: stats.hireDate || '',
      yearsOfService: stats.yearsOfService,
      title: emp.title || '',
      department: emp.department || '',
      role: emp.role || 'employee',
      email: emp.email || '',
      phone: emp.phone || '',
      avatar: emp.avatar || '',
      newPassword: '',
      vacationLimit: stats.vacationLimit,
      vacationUsed: stats.vacationUsed,
      vacationRem: stats.vacationRem,
      personalLimit: stats.personalLimit,
      personalUsed: stats.personalUsed,
      personalRem: stats.personalRem,
      sickLimit: stats.sickLimit,
      sickUsed: stats.sickUsed,
      sickRem: stats.sickRem,
      maternityLimit: isMale ? 0 : stats.maternityLimit,
      maternityUsed: isMale ? 0 : stats.maternityUsed,
      maternityRem: isMale ? 0 : stats.maternityRem,
      paternityLimit: !isMale ? 0 : stats.paternityLimit,
      paternityUsed: !isMale ? 0 : stats.paternityUsed,
      paternityRem: !isMale ? 0 : stats.paternityRem,
      ordinationLimit: !isMale ? 0 : stats.ordinationLimit,
      ordinationUsed: !isMale ? 0 : stats.ordinationUsed,
      ordinationRem: !isMale ? 0 : stats.ordinationRem,
      militaryLimit: !isMale ? 0 : stats.militaryLimit,
      militaryUsed: !isMale ? 0 : stats.militaryUsed,
      militaryRem: !isMale ? 0 : stats.militaryRem,
      studyLimit: stats.studyLimit,
      studyUsed: stats.studyUsed,
      studyRem: stats.studyRem,
      internationalLimit: stats.internationalLimit,
      internationalUsed: stats.internationalUsed,
      internationalRem: stats.internationalRem,
      spouseLimit: stats.spouseLimit,
      spouseUsed: stats.spouseUsed,
      spouseRem: stats.spouseRem,
      rehabLimit: stats.rehabLimit,
      rehabUsed: stats.rehabUsed,
      rehabRem: stats.rehabRem,
    });
  };

  const handleQuotaFieldChange = (typeKey, part, rawValue) => {
    const isEmpty = rawValue === '';
    const numVal = isEmpty ? 0 : Math.max(0, parseFloat(rawValue) || 0);
    const inputVal = isEmpty ? '' : rawValue;

    setEditForm((prev) => {
      const curLimit = prev[`${typeKey}Limit`] === '' ? 0 : Number(prev[`${typeKey}Limit`] || 0);
      const curUsed = prev[`${typeKey}Used`] === '' ? 0 : Number(prev[`${typeKey}Used`] || 0);

      if (part === 'Limit') {
        const nextRem = Math.max(0, numVal - curUsed);
        return {
          ...prev,
          [`${typeKey}Limit`]: inputVal,
          [`${typeKey}Rem`]: nextRem,
        };
      }

      if (part === 'Used') {
        const nextRem = Math.max(0, curLimit - numVal);
        return {
          ...prev,
          [`${typeKey}Used`]: inputVal,
          [`${typeKey}Rem`]: nextRem,
        };
      }

      if (numVal > curLimit) {
        return {
          ...prev,
          [`${typeKey}Limit`]: numVal,
          [`${typeKey}Used`]: 0,
          [`${typeKey}Rem`]: inputVal,
        };
      }
      return {
        ...prev,
        [`${typeKey}Used`]: Math.max(0, curLimit - numVal),
        [`${typeKey}Rem`]: inputVal,
      };
    });
  };

  const handleQuotaFieldBlur = (typeKey, part) => {
    setEditForm((prev) => {
      if (prev[`${typeKey}${part}`] === '') {
        return { ...prev, [`${typeKey}${part}`]: 0 };
      }
      return prev;
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingEmp) return;

    const missingItems = [];
    if (!editForm.firstName?.trim() && !editForm.name?.trim()) {
      missingItems.push('ชื่อจริง (ภาษาไทย)');
    }
    if (!editForm.email?.trim()) {
      missingItems.push('อีเมล');
    }
    if (missingItems.length > 0) {
      setValidationAlert({
        isOpen: true,
        title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
        message: '',
        items: missingItems,
      });
      return;
    }

    if (editForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.email.trim())) {
      const msg = 'กรุณาระบุรูปแบบอีเมลให้ถูกต้อง';
      if (showToast) showToast(msg, 'error');
      setValidationAlert({
        isOpen: true,
        title: 'รูปแบบอีเมลไม่ถูกต้อง',
        message: msg,
        items: [],
      });
      return;
    }

    let cleanEditFn = editForm.firstName ? editForm.firstName.trim() : '';
    let pfx = editForm.prefix || '';
    const thaiPrefixes = ['นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.'];
    for (const p of thaiPrefixes) {
      if (cleanEditFn.startsWith(p)) {
        if (!pfx) pfx = p;
        cleanEditFn = cleanEditFn.slice(p.length).trim();
      }
    }
    const fullThaiName = cleanEditFn
      ? `${pfx || ''}${cleanEditFn} ${editForm.lastName || ''}`.trim()
      : editForm.name;
    const fullEnglishName = editForm.firstNameEn
      ? `${editForm.prefixEn ? editForm.prefixEn + ' ' : ''}${editForm.firstNameEn} ${editForm.lastNameEn || ''}`.trim()
      : editForm.englishName;

    const isMale = editForm.gender === 'ชาย';

    const effectiveEditYears = editForm.hireDate
      ? (calculateServiceFromHireDate(editForm.hireDate)?.years ?? 0)
      : Math.max(0, Number(editForm.yearsOfService) || 0);

    const safeQuotaVal = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? 0 : Math.max(0, Number(v)));

    const payload = {
      ...editingEmp,
      ...editForm,
      title: editForm.title,
      position: editForm.title,
      email: editForm.email ? editForm.email.trim().toLowerCase() : '',
      oldEmail: editingEmp.email,
      gender: editForm.gender || (isMale ? 'ชาย' : 'หญิง'),
      hireDate: editForm.hireDate || '',
      yearsOfService: effectiveEditYears,
      name: fullThaiName,
      englishName: fullEnglishName,
      vacationLimit: safeQuotaVal(editForm.vacationLimit),
      vacationUsed: safeQuotaVal(editForm.vacationUsed),
      vacationRem: safeQuotaVal(editForm.vacationRem),
      personalLimit: safeQuotaVal(editForm.personalLimit),
      personalUsed: safeQuotaVal(editForm.personalUsed),
      personalRem: safeQuotaVal(editForm.personalRem),
      sickLimit: safeQuotaVal(editForm.sickLimit),
      sickUsed: safeQuotaVal(editForm.sickUsed),
      sickRem: safeQuotaVal(editForm.sickRem),
      maternityLimit: isMale ? 0 : safeQuotaVal(editForm.maternityLimit),
      maternityUsed: isMale ? 0 : safeQuotaVal(editForm.maternityUsed),
      maternityRem: isMale ? 0 : safeQuotaVal(editForm.maternityRem),
      paternityLimit: !isMale ? 0 : safeQuotaVal(editForm.paternityLimit),
      paternityUsed: !isMale ? 0 : safeQuotaVal(editForm.paternityUsed),
      paternityRem: !isMale ? 0 : safeQuotaVal(editForm.paternityRem),
      ordinationLimit: !isMale ? 0 : safeQuotaVal(editForm.ordinationLimit),
      ordinationUsed: !isMale ? 0 : safeQuotaVal(editForm.ordinationUsed),
      ordinationRem: !isMale ? 0 : safeQuotaVal(editForm.ordinationRem),
      militaryLimit: !isMale ? 0 : safeQuotaVal(editForm.militaryLimit),
      militaryUsed: !isMale ? 0 : safeQuotaVal(editForm.militaryUsed),
      militaryRem: !isMale ? 0 : safeQuotaVal(editForm.militaryRem),
      studyLimit: safeQuotaVal(editForm.studyLimit),
      studyUsed: safeQuotaVal(editForm.studyUsed),
      studyRem: safeQuotaVal(editForm.studyRem),
      internationalLimit: safeQuotaVal(editForm.internationalLimit),
      internationalUsed: safeQuotaVal(editForm.internationalUsed),
      internationalRem: safeQuotaVal(editForm.internationalRem),
      spouseLimit: safeQuotaVal(editForm.spouseLimit),
      spouseUsed: safeQuotaVal(editForm.spouseUsed),
      spouseRem: safeQuotaVal(editForm.spouseRem),
      rehabLimit: safeQuotaVal(editForm.rehabLimit),
      rehabUsed: safeQuotaVal(editForm.rehabUsed),
      rehabRem: safeQuotaVal(editForm.rehabRem),
    };

    if (editForm.newPassword && editForm.newPassword.trim()) {
      if (editForm.newPassword.trim().length < 8) {
        const msg = 'กำหนดรหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
        if (showToast) showToast(msg, 'error');
        setValidationAlert({
          isOpen: true,
          title: 'รหัสผ่านไม่ถูกต้อง',
          message: msg,
          items: [],
        });
        return;
      }
      payload.newPassword = editForm.newPassword.trim();
    }

    let result = null;
    if (updateEmployee) {
      result = await updateEmployee(editingEmp.id, payload);
    } else {
      result = await updateEmployeeQuota(editingEmp.id, payload);
    }

    if (result && result.success === false) {
      return;
    }

    setEditingEmp(null);
  };

  const handleSaveAdd = async (e) => {
    e.preventDefault();
    const missingItems = [];
    if (!addForm.firstName.trim()) missingItems.push('ชื่อจริง (ภาษาไทย)');
    if (!addForm.email?.trim()) missingItems.push('อีเมล');
    if (!addForm.password?.trim()) missingItems.push('รหัสผ่านเริ่มต้น');
    if (missingItems.length > 0) {
      setValidationAlert({
        isOpen: true,
        title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
        message: '',
        items: missingItems,
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addForm.email.trim())) {
      const msg = 'กรุณาระบุรูปแบบอีเมลให้ถูกต้อง';
      if (showToast) showToast(msg, 'error');
      setValidationAlert({
        isOpen: true,
        title: 'รูปแบบอีเมลไม่ถูกต้อง',
        message: msg,
        items: [],
      });
      return;
    }
    if (addForm.password.trim().length < 8) {
      const msg = 'รหัสผ่านเริ่มต้นต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
      if (showToast) showToast(msg, 'error');
      setValidationAlert({
        isOpen: true,
        title: 'รหัสผ่านไม่ถูกต้อง',
        message: msg,
        items: [],
      });
      return;
    }

    let cleanAddFn = addForm.firstName.trim();
    let pfx = addForm.prefix || '';
    const thaiPrefixes = ['นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.'];
    for (const p of thaiPrefixes) {
      if (cleanAddFn.startsWith(p)) {
        if (!pfx) pfx = p;
        cleanAddFn = cleanAddFn.slice(p.length).trim();
      }
    }
    const fullThaiName = `${pfx || ''}${cleanAddFn} ${addForm.lastName || ''}`.trim();
    const fullEnglishName = addForm.firstNameEn
      ? `${addForm.prefixEn ? addForm.prefixEn + ' ' : ''}${addForm.firstNameEn} ${addForm.lastNameEn || ''}`.trim()
      : '';

    const isMale = addForm.gender === 'ชาย' || isMaleEmployee({ ...addForm, name: fullThaiName, englishName: fullEnglishName });

    const isGovEmp = addForm.employmentType === 'พนักงานราชการ';
    const addYears = addForm.hireDate
      ? (calculateServiceFromHireDate(addForm.hireDate)?.years ?? 0)
      : Math.max(0, Number(addForm.yearsOfService) || 0);
    const addVacDefault = getVacationEntitlement(addForm.employmentType, addYears).maxTotal;
    const parseLimitOrDefault = (val, def) => (val !== '' && val !== null && val !== undefined && Number.isFinite(Number(val)) ? Math.max(0, Number(val)) : def);
    const addMatLim = isMale ? 0 : parseLimitOrDefault(addForm.maternityLimit, 90);
    const payload = {
      ...addForm,
      gender: isMale ? 'ชาย' : addForm.gender,
      hireDate: addForm.hireDate || '',
      yearsOfService: addYears,
      name: fullThaiName,
      englishName: fullEnglishName,
      vacationLimit: parseLimitOrDefault(addForm.vacationLimit, addVacDefault),
      personalLimit: parseLimitOrDefault(addForm.personalLimit, isGovEmp ? 10 : 45),
      sickLimit: isGovEmp ? 999 : parseLimitOrDefault(addForm.sickLimit, 60),
      maternityLimit: addMatLim,
      maternityUsed: 0,
      maternityRem: addMatLim,
    };

    if (addEmployee) {
      const addRes = await addEmployee(payload);
      if (addRes && addRes.success === false) return;
    }
    setAddForm((p) => ({
      ...p,
      firstName: '',
      lastName: '',
      firstNameEn: '',
      lastNameEn: '',
      email: '',
      phone: '',
      password: '',
      hireDate: '',
      yearsOfService: 0,
    }));
    setShowAddModal(false);
  };

  const handleConfirmDelete = async () => {
    if (!deletingEmp) return;
    if (deleteEmployee) {
      await deleteEmployee(deletingEmp.id);
    }
    setDeletingEmp(null);
  };

  const handleExportIndividualExcel = (emp) => {
    try {
      downloadIndividualLeaveSummaryExcel({
        employee: emp,
        leaveRequests,
      });
      if (showToast) showToast(`ส่งออกสรุปวันลารายบุคคลของ ${emp.name} (.xlsx) เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      console.error('Individual Excel export error:', err);
      if (showToast) showToast('เกิดข้อผิดพลาดในการส่งออก Excel รายบุคคล', 'error');
    }
  };

  const handleExportCsv = () => {
    const fiscalYearBE = getCurrentFiscalYearBE();
    const headers = [
      'รหัสพนักงาน',
      'ชื่อ-นามสกุล',
      'ประเภทบุคลากร',
      'อายุงาน (ปี)',
      'ตำแหน่ง',
      'ฝ่าย/กลุ่มงาน',
      `ลาไปแล้วทั้งปีงบฯ ${fiscalYearBE} (ครั้ง)`,
      `ใช้ไปรวมทั้งปี (วัน)`,
      `รอบที่ 1 (1 ต.ค. ${fiscalYearBE - 1} - 31 มี.ค. ${fiscalYearBE}) ใช้ไป (วัน)`,
      `รอบที่ 2 (1 เม.ย. ${fiscalYearBE} - 30 ก.ย. ${fiscalYearBE}) ใช้ไป (วัน)`,
      'สิทธิ์ลาพักผ่อนตลอดปี (คงเหลือ/สิทธิ์)',
      'สิทธิ์ลากิจตลอดปี (คงเหลือ/สิทธิ์)',
      'สิทธิ์ลาป่วยตลอดปี (คงเหลือ/สิทธิ์)',
      'สิทธิ์ลาคลอดตลอดปี (คงเหลือ/สิทธิ์)',
    ];

    const rows = filteredEmployees.map((emp) => {
      const s = getEmployeeLeaveStats(emp);
      const isMale = isMaleEmployee(emp) || s.isMale;
      const r1Days = (s.approvedLeaves || [])
        .filter((lr) => isDateInFiscalRound(lr.startDate || lr.dateRange, fiscalYearBE, 1))
        .reduce((sum, lr) => sum + (Number(lr.days) || 0), 0);
      const r2Days = (s.approvedLeaves || [])
        .filter((lr) => isDateInFiscalRound(lr.startDate || lr.dateRange, fiscalYearBE, 2))
        .reduce((sum, lr) => sum + (Number(lr.days) || 0), 0);

      return [
        emp.employeeId || emp.id,
        `"${(emp.name || '').replace(/"/g, '""')}"`,
        `"${(emp.employmentType || 'ข้าราชการ').replace(/"/g, '""')}"`,
        s.yearsOfService,
        `"${(emp.title || '').replace(/"/g, '""')}"`,
        `"${(emp.department || '').replace(/"/g, '""')}"`,
        s.approvedCount,
        s.totalUsedDays,
        Number(r1Days.toFixed(2)),
        Number(r2Days.toFixed(2)),
        `${s.vacationRem}/${s.vacationLimit}`,
        `${s.personalRem}/${s.personalLimit}`,
        s.isSickAsActual ? 'เท่าที่ป่วยจริง' : `${s.sickRem}/${s.sickLimit}`,
        isMale ? '-' : `${s.maternityRem}/${s.maternityLimit}`,
      ];
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ข้อมูลวันลาพนักงาน_ปีงบ${fiscalYearBE}_แบ่ง2รอบ_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (showToast) showToast(`ส่งออกข้อมูลวันลาพนักงาน ปีงบประมาณ ${fiscalYearBE} (แบ่ง 2 รอบ) เรียบร้อยแล้ว`, 'success');
  };

  // รวมตัวเลือกฝ่าย/กลุ่มงานให้ครบถ้วนเหมือนหน้าตั้งค่าระบบ (DEPARTMENT_OPTIONS) และฝ่ายที่มีในฐานข้อมูล
  const uniqueDepartments = Array.from(
    new Set([
      ...DEPARTMENT_OPTIONS,
      ...employees.map((e) => e.department).filter(Boolean),
    ])
  );
  const departments = [
    { id: 'all', label: 'ทุกฝ่าย / กลุ่มงาน' },
    ...uniqueDepartments.map((d) => ({ id: d, label: d })),
  ];

  const editingStats = editingEmp ? getEmployeeLeaveStats(editingEmp) : null;
  const isEditingMale = editForm.gender === 'ชาย';
  const editMaternityRem = isEditingMale ? 0 : Number(editForm.maternityRem || 0);
  const editMaternityLimit = isEditingMale ? 0 : Number(editForm.maternityLimit || 0);
  const editMaternityUsed = isEditingMale ? 0 : Number(editForm.maternityUsed || 0);

  const previewGeneralRem =
    Number(editForm.vacationRem || 0) +
    Number(editForm.personalRem || 0) +
    Number(editForm.sickRem || 0) +
    editMaternityRem;
  const previewGeneralLimit =
    Number(editForm.vacationLimit || 0) +
    Number(editForm.personalLimit || 0) +
    Number(editForm.sickLimit || 0) +
    editMaternityLimit;
  const previewGeneralUsed =
    Number(editForm.vacationUsed || 0) +
    Number(editForm.personalUsed || 0) +
    Number(editForm.sickUsed || 0) +
    editMaternityUsed;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
              Admin & HR Only
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-800 font-prompt mt-1">
            จัดการข้อมูลพนักงานและวันลา (Staff & Leave Management)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            ดูจำนวนครั้งที่ลา และแก้ไขจำนวนวันลาของพนักงานแต่ละบุคคล
          </p>
        </div>

        <div className="flex items-center space-x-3 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-xs"
          >
            <UserPlus className="w-4 h-4 text-emerald-200" />
            <span>เพิ่มพนักงานใหม่</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="flex items-center space-x-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs sm:text-sm font-medium transition-all shadow-xs"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>ส่งออกรายงาน CSV</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-8 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อพนักงาน หรือตำแหน่ง..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
          />
        </div>

        <div className="sm:col-span-4">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none text-slate-700"
          >
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Employees Table */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold">
              <tr>
                <th className="py-3 px-4">พนักงาน</th>
                <th className="py-3 px-4">ฝ่าย / แผนก</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">ลาไปแล้ว</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">ลาพักผ่อน</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">ลากิจ</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">ลาป่วย</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">ลาคลอด</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  <span className="sr-only">แก้ไขวันลา</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 text-xs sm:text-sm">
                    <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const s = getEmployeeLeaveStats(emp);
                  const isMale = isMaleEmployee(emp) || s.isMale;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-3">
                          <img
                            src={emp.avatar}
                            alt={emp.name}
                            className="w-10 h-10 rounded-full object-cover ring-2 ring-slate-200 flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                              <p className="font-bold text-slate-900">{emp.name}</p>
                              {(emp.gender || (isMale ? 'ชาย' : '')) && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    (emp.gender || (isMale ? 'ชาย' : '')) === 'หญิง'
                                      ? 'bg-pink-50 text-pink-700 border border-pink-200/60'
                                      : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                  }`}
                                >
                                  {emp.gender || (isMale ? 'ชาย' : '')}
                                </span>
                              )}
                              {emp.employmentType && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                  {emp.employmentType}
                                </span>
                              )}
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200/70"
                                title={s.hireDate ? `วันเริ่มงาน: ${formatThaiDateBE(s.hireDate)}` : undefined}
                              >
                                อายุงาน {s.serviceLabel}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              {emp.title}{' '}
                              {emp.englishName && (
                                <span className="text-slate-400 font-normal">({emp.englishName})</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-600 max-w-[180px]">{emp.department}</td>

                      {/* Leave frequency count */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(emp)}
                          className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold transition-colors ${
                            s.approvedCount > 0
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                          title="คลิกเพื่อดูรายละเอียดและแก้ไขวันลา"
                        >
                          <CalendarCheck className="w-3.5 h-3.5" />
                          <span>{s.approvedCount} ครั้ง</span>
                        </button>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          ใช้ไป {s.totalUsedDays} วัน
                        </div>
                      </td>

                      {/* Vacation */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="font-bold text-emerald-700">
                          {s.vacationRem} / {s.vacationLimit} วัน
                        </div>
                        <div className="text-[11px] text-slate-400">
                          ใช้ {s.vacationUsed} วัน
                          {s.byTypeCount.vacation > 0 ? ` (${s.byTypeCount.vacation} ครั้ง)` : ''}
                        </div>
                      </td>

                      {/* Personal */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="font-bold text-teal-700">
                          {s.personalRem} / {s.personalLimit} วัน
                        </div>
                        <div className="text-[11px] text-slate-400">
                          ใช้ {s.personalUsed} วัน
                          {s.byTypeCount.personal > 0 ? ` (${s.byTypeCount.personal} ครั้ง)` : ''}
                        </div>
                      </td>

                      {/* Sick */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="font-bold text-rose-600">
                          {s.isSickAsActual ? 'เท่าที่ป่วยจริง' : `${s.sickRem} / ${s.sickLimit} วัน`}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          ใช้ {s.sickUsed} วัน
                          {s.byTypeCount.sick > 0 ? ` (${s.byTypeCount.sick} ครั้ง)` : ''}
                        </div>
                      </td>

                      {/* Maternity */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {isMale ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : (
                          <>
                            <div className="font-bold text-pink-600">
                              {s.maternityRem} / {s.maternityLimit} วัน
                            </div>
                            <div className="text-[11px] text-slate-400">
                              ใช้ {s.maternityUsed} วัน
                              {s.byTypeCount.maternity > 0 ? ` (${s.byTypeCount.maternity} ครั้ง)` : ''}
                            </div>
                          </>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end space-x-1.5">
                          <button
                            type="button"
                            onClick={() => handleExportIndividualExcel(emp)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 font-semibold text-xs transition-colors inline-flex items-center space-x-1"
                            title="ส่งออกสรุปวันลารายบุคคลเป็น Excel (.xlsx)"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Excel</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(emp)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-semibold text-xs transition-colors inline-flex items-center space-x-1"
                            title="แก้ไขข้อมูลและสิทธิ์วันลา"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingEmp(emp)}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-400 font-semibold text-xs transition-colors inline-flex items-center"
                            title="ลบพนักงานออกจากระบบ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Employee Cards (lg:hidden) */}
        <div className="lg:hidden divide-y divide-slate-100">
          {filteredEmployees.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400 text-xs sm:text-sm">
              <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไขการค้นหา
            </div>
          ) : (
            filteredEmployees.map((emp) => {
              const s = getEmployeeLeaveStats(emp);
              const isMale = isMaleEmployee(emp) || s.isMale;
              return (
                <div key={emp.id} className="p-4 hover:bg-slate-50/80 transition-colors space-y-3">
                  {/* Top: Avatar, Name, Gender & Dept */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center space-x-3 min-w-0">
                      <img
                        src={emp.avatar}
                        alt={emp.name}
                        className="w-12 h-12 rounded-full object-cover ring-2 ring-slate-200 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5 flex-wrap gap-1">
                          <p className="font-bold text-sm text-slate-900 truncate">{emp.name}</p>
                          {(emp.gender || (isMale ? 'ชาย' : '')) && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                (emp.gender || (isMale ? 'ชาย' : '')) === 'หญิง'
                                  ? 'bg-pink-50 text-pink-700 border border-pink-200/60'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                              }`}
                            >
                              {emp.gender || (isMale ? 'ชาย' : '')}
                            </span>
                          )}
                          {emp.employmentType && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                              {emp.employmentType}
                            </span>
                          )}
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200/70"
                            title={s.hireDate ? `วันเริ่มงาน: ${formatThaiDateBE(s.hireDate)}` : undefined}
                          >
                            อายุงาน {s.serviceLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate">{emp.title}</p>
                        <p className="text-[11px] text-slate-400 truncate">{emp.department}</p>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        <CalendarCheck className="w-3.5 h-3.5" />
                        <span>ลา {s.approvedCount} ครั้ง</span>
                      </span>
                      <p className="text-[10px] text-slate-400 mt-0.5">ใช้ไป {s.totalUsedDays} วัน</p>
                    </div>
                  </div>

                  {/* Quota Chips Grid (2x2) */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-2xl border border-slate-100">
                    <div className="p-2 bg-white rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block font-medium">ลาพักผ่อน</span>
                      <span className="font-bold text-emerald-700">{s.vacationRem}/{s.vacationLimit} วัน</span>
                      <span className="text-[10px] text-slate-400 block">ใช้ {s.vacationUsed} วัน</span>
                    </div>

                    <div className="p-2 bg-white rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block font-medium">ลากิจ</span>
                      <span className="font-bold text-teal-700">{s.personalRem}/{s.personalLimit} วัน</span>
                      <span className="text-[10px] text-slate-400 block">ใช้ {s.personalUsed} วัน</span>
                    </div>

                    <div className="p-2 bg-white rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block font-medium">ลาป่วย</span>
                      <span className="font-bold text-rose-600">
                        {s.isSickAsActual ? 'เท่าที่ป่วยจริง' : `${s.sickRem}/${s.sickLimit} วัน`}
                      </span>
                      <span className="text-[10px] text-slate-400 block">ใช้ {s.sickUsed} วัน</span>
                    </div>

                    <div className="p-2 bg-white rounded-xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 block font-medium">ลาคลอด</span>
                      {isMale ? (
                        <span className="font-bold text-slate-400">-</span>
                      ) : (
                        <span className="font-bold text-pink-600">{s.maternityRem}/{s.maternityLimit} วัน</span>
                      )}
                      <span className="text-[10px] text-slate-400 block">
                        {isMale ? '-' : `ใช้ ${s.maternityUsed} วัน`}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end space-x-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleExportIndividualExcel(emp)}
                      className="py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 font-bold text-xs transition-colors flex items-center justify-center space-x-1.5"
                      title="ส่งออกสรุปวันลารายบุคคลเป็น Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel รายบุคคล</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(emp)}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-bold text-xs transition-colors flex items-center justify-center space-x-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>แก้ไขข้อมูลและสิทธิ์</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingEmp(emp)}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-400 font-bold text-xs transition-colors flex items-center justify-center"
                      title="ลบพนักงาน"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Edit Employee & Quota Modal */}
      {editingEmp && editingStats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-[#2E6F4E] text-white flex-shrink-0">
              <div className="flex items-center space-x-2.5">
                <Shield className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-base font-prompt">
                  แก้ไขข้อมูลและสิทธิ์: {editingEmp.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="p-1 rounded-full hover:bg-white/15 text-emerald-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: Left Tab Navigation + Right Form Content */}
            <div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-hidden">
              {/* Left Sidebar Tabs */}
              <aside className="sm:w-56 flex-shrink-0 bg-slate-50/90 border-b sm:border-b-0 sm:border-r border-slate-200 p-3 flex sm:flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveEditTab('profile')}
                  className={`flex-1 sm:flex-none w-full px-3.5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all flex items-center space-x-2.5 text-left cursor-pointer ${
                    activeEditTab === 'profile'
                      ? 'bg-[#2F855A] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-emerald-800 border border-transparent hover:border-slate-200/80'
                  }`}
                >
                  <User className="w-4 h-4 flex-shrink-0" />
                  <span>ข้อมูลส่วนตัวและสิทธิ์</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEditTab('quotas')}
                  className={`flex-1 sm:flex-none w-full px-3.5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all flex items-center space-x-2.5 text-left cursor-pointer ${
                    activeEditTab === 'quotas'
                      ? 'bg-[#2F855A] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-emerald-800 border border-transparent hover:border-slate-200/80'
                  }`}
                >
                  <CalendarCheck className="w-4 h-4 flex-shrink-0" />
                  <span>สิทธิ์และโควตาวันลา</span>
                </button>
              </aside>

              <form noValidate onSubmit={handleSaveEdit} className="flex-1 min-w-0 p-5 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
              {/* Employee & Leave Summary Header */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="file"
                  ref={editAvatarInputRef}
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={handleEditAvatarChange}
                  className="hidden"
                />
                <div className="flex items-center space-x-3">
                  <div className="relative group">
                    <img
                      src={editForm.avatar || editingEmp.avatar}
                      alt={editingEmp.name}
                      className="w-12 h-12 rounded-full object-cover ring-2 ring-white shadow-xs cursor-pointer group-hover:opacity-85 transition-opacity"
                      onClick={() => editAvatarInputRef.current?.click()}
                      title="คลิกเพื่อนำเข้ารูปภาพจากเครื่อง"
                    />
                    <button
                      type="button"
                      onClick={() => editAvatarInputRef.current?.click()}
                      className="absolute -bottom-1 -right-1 p-1 bg-[#2F855A] text-white rounded-full shadow-xs hover:bg-[#256F4A] transition-colors"
                      title="คลิกเพื่อนำเข้ารูปภาพจากเครื่อง"
                    >
                      <Camera className="w-3 h-3" />
                    </button>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-800">{editingEmp.name}</p>
                      <button
                        type="button"
                        onClick={() => editAvatarInputRef.current?.click()}
                        className="text-[11px] text-[#2F855A] hover:text-[#256F4A] hover:underline flex items-center gap-1 font-medium bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200/60"
                        title="นำเข้ารูปภาพจากเครื่อง"
                      >
                        <Upload className="w-3 h-3" />
                        <span>เปลี่ยนรูป</span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-500">
                      {editingEmp.title} • {editingEmp.department}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-xl bg-amber-100 text-amber-800 font-bold text-xs">
                    ลาไปแล้ว {editingStats.approvedCount} ครั้ง
                  </span>
                  <span className="px-3 py-1 rounded-xl bg-emerald-100 text-[#2F855A] font-bold text-xs">
                    คงเหลือรวม {previewGeneralRem} / {previewGeneralLimit} วัน
                  </span>
                </div>
              </div>

              {activeEditTab === 'profile' ? (
                /* Profile & Role Tab */
                <div className="space-y-4">
                  {/* ชื่อภาษาไทย */}
                  <div className="space-y-2">
                    <label className="font-bold text-slate-700 flex items-center space-x-1.5">
                      <span>ชื่อ - นามสกุล (ภาษาไทย)</span>
                    </label>
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4 sm:col-span-3">
                        <select
                          value={editForm.prefix}
                          onChange={(e) => setEditForm((p) => ({ ...p, prefix: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        >
                          <option value="นาย">นาย</option>
                          <option value="นาง">นาง</option>
                          <option value="นางสาว">นางสาว</option>
                          <option value="">(ไม่มี)</option>
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-5">
                        <input
                          type="text"
                          placeholder="ชื่อจริง (ภาษาไทย)"
                          value={editForm.firstName}
                          onChange={(e) => setEditForm((p) => ({ ...p, firstName: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-4">
                        <input
                          type="text"
                          placeholder="นามสกุล"
                          value={editForm.lastName}
                          onChange={(e) => setEditForm((p) => ({ ...p, lastName: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ชื่อภาษาอังกฤษ */}
                  <div className="space-y-2">
                    <label className="font-bold text-slate-700 flex items-center space-x-1.5">
                      <Globe className="w-3.5 h-3.5 text-blue-500" />
                      <span>ชื่อ - นามสกุล (ภาษาอังกฤษ)</span>
                    </label>
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4 sm:col-span-3">
                        <select
                          value={editForm.prefixEn}
                          onChange={(e) => setEditForm((p) => ({ ...p, prefixEn: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        >
                          <option value="Mr.">Mr.</option>
                          <option value="Mrs.">Mrs.</option>
                          <option value="Miss">Miss</option>
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-5">
                        <input
                          type="text"
                          placeholder="First Name (EN)"
                          value={editForm.firstNameEn}
                          onChange={(e) => setEditForm((p) => ({ ...p, firstNameEn: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-4">
                        <input
                          type="text"
                          placeholder="Last Name (EN)"
                          value={editForm.lastNameEn}
                          onChange={(e) => setEditForm((p) => ({ ...p, lastNameEn: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* เพศ, ประเภทบุคลากร & อายุงาน */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">เพศ</label>
                        <select
                          value={editForm.gender}
                          onChange={(e) => {
                            const newGender = e.target.value;
                            setEditForm((p) => ({
                              ...p,
                              gender: newGender,
                              ...(newGender === 'ชาย'
                                ? {
                                    maternityLimit: 0,
                                    maternityUsed: 0,
                                    maternityRem: 0,
                                    ...(Number(p.paternityLimit) === 0 ? { paternityLimit: 15, paternityUsed: 0, paternityRem: 15 } : {}),
                                    ...(Number(p.ordinationLimit) === 0 ? { ordinationLimit: 120, ordinationUsed: 0, ordinationRem: 120 } : {}),
                                    ...(Number(p.militaryLimit) === 0 ? { militaryLimit: 7, militaryUsed: 0, militaryRem: 7 } : {}),
                                  }
                                : {
                                    ...(Number(p.maternityLimit) === 0 ? { maternityLimit: 90, maternityUsed: 0, maternityRem: 90 } : {}),
                                    paternityLimit: 0,
                                    paternityUsed: 0,
                                    paternityRem: 0,
                                    ordinationLimit: 0,
                                    ordinationUsed: 0,
                                    ordinationRem: 0,
                                    militaryLimit: 0,
                                    militaryUsed: 0,
                                    militaryRem: 0,
                                  })
                            }));
                          }}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        >
                          <option value="หญิง">หญิง</option>
                          <option value="ชาย">ชาย</option>
                          <option value="อื่นๆ">อื่นๆ</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ประเภทบุคลากร</label>
                        <select
                          value={editForm.employmentType}
                          onChange={(e) => {
                            const newType = e.target.value;
                            const isGovEmp = newType === 'พนักงานราชการ';
                            setEditForm((p) => {
                              const newPer = isGovEmp ? 10 : 45;
                              const newSic = isGovEmp ? 999 : 60;
                              const newVac = getVacationEntitlement(newType, Number(p.yearsOfService) || 0).maxTotal;
                              return {
                                ...p,
                                employmentType: newType,
                                vacationLimit: newVac,
                                vacationRem: Math.max(0, newVac - Number(p.vacationUsed || 0)),
                                personalLimit: newPer,
                                personalRem: Math.max(0, newPer - Number(p.personalUsed || 0)),
                                sickLimit: newSic,
                                sickRem: isGovEmp ? 999 : Math.max(0, newSic - Number(p.sickUsed || 0)),
                              };
                            });
                          }}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                        >
                          <option value="ข้าราชการ">ข้าราชการ</option>
                          <option value="พนักงานราชการ">พนักงานราชการ</option>
                          <option value="ลูกจ้างประจำ">ลูกจ้างประจำ</option>
                          <option value="ลูกจ้างชั่วคราว">ลูกจ้างชั่วคราว</option>
                        </select>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 flex items-center space-x-1">
                            <Clock className="w-3.5 h-3.5 text-emerald-600" />
                            <span>วันที่เริ่มงาน (พ.ศ.)</span>
                          </label>
                          {editForm.hireDate && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditForm((p) => {
                                  const newVac = getVacationEntitlement(p.employmentType, 0).maxTotal;
                                  return {
                                    ...p,
                                    hireDate: '',
                                    yearsOfService: 0,
                                    vacationLimit: newVac,
                                    vacationRem: Math.max(0, newVac - Number(p.vacationUsed || 0)),
                                  };
                                });
                              }}
                              className="text-[10px] text-slate-400 hover:text-rose-600 underline cursor-pointer"
                            >
                              ล้างวันที่
                            </button>
                          )}
                        </div>
                        <ThaiDatePicker
                          value={editForm.hireDate}
                          disableHolidays={false}
                          disableWeekends={false}
                          yearRangePast={60}
                          yearRangeFuture={1}
                          max={getTodayThaiISO()}
                          placeholder="เลือกวัน/เดือน/ปี เริ่มงาน"
                          onChange={(isoVal) => {
                            const calc = calculateServiceFromHireDate(isoVal);
                            const nextYears = calc ? calc.years : 0;
                            setEditForm((p) => {
                              const newVac = getVacationEntitlement(p.employmentType, nextYears).maxTotal;
                              return {
                                ...p,
                                hireDate: isoVal,
                                yearsOfService: nextYears,
                                vacationLimit: newVac,
                                vacationRem: Math.max(0, newVac - Number(p.vacationUsed || 0)),
                              };
                            });
                          }}
                        />
                      </div>
                    </div>
                    {(() => {
                      const calcService = calculateServiceFromHireDate(editForm.hireDate);
                      const effYears = calcService ? calcService.years : Number(editForm.yearsOfService) || 0;
                      const serviceText = calcService ? calcService.label : `${effYears} ปี`;
                      const vacPreview = getVacationEntitlement(editForm.employmentType, effYears);
                      return (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-[11px] text-emerald-800 flex flex-wrap items-center justify-between gap-1">
                          <span>
                            {editForm.hireDate ? `เริ่มงาน ${formatThaiDateBE(editForm.hireDate)} • ` : ''}
                            อายุงาน <strong>{serviceText}</strong> ({editForm.employmentType || 'ข้าราชการ'}):
                          </span>
                          <span className="font-bold">
                            {vacPreview.ruleLabel} (สูงสุด {vacPreview.maxTotal} วัน)
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* ตำแหน่ง & แผนก */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                        <span>ตำแหน่ง</span>
                      </label>
                      <select
                        value={editForm.title}
                        onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      >
                        <option value="" disabled>-- เลือกตำแหน่งงาน --</option>
                        {(() => {
                          const list =
                            editForm.employmentType && POSITIONS_BY_EMPLOYMENT_TYPE[editForm.employmentType]
                              ? POSITIONS_BY_EMPLOYMENT_TYPE[editForm.employmentType]
                              : JOB_TITLE_OPTIONS;
                          return (
                            <>
                              {editForm.title && !list.includes(editForm.title) && (
                                <option value={editForm.title}>{editForm.title}</option>
                              )}
                              {list.map((job) => (
                                <option key={job} value={job}>
                                  {job}
                                </option>
                              ))}
                            </>
                          );
                        })()}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-400" />
                        <span>กลุ่ม / ฝ่าย / แผนก</span>
                      </label>
                      <select
                        value={editForm.department}
                        onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      >
                        <option value="" disabled>-- เลือกสังกัดกลุ่ม / ฝ่าย --</option>
                        {editForm.department && !DEPARTMENT_OPTIONS.includes(editForm.department) && (
                          <option value={editForm.department}>{editForm.department}</option>
                        )}
                        {DEPARTMENT_OPTIONS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* สิทธิ์เข้าใช้งาน & ข้อมูลติดต่อ */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                        <Shield className="w-3.5 h-3.5 text-amber-500" />
                        <span>สิทธิ์การใช้งาน</span>
                      </label>
                      <select
                        value={editForm.role}
                        onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      >
                        <option value="employee">ผู้ใช้งานทั่วไป (User)</option>
                        <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        <span>อีเมล</span>
                      </label>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>เบอร์โทรศัพท์</span>
                      </label>
                      <input
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                      />
                    </div>

                    {/* Password Management in Edit Modal */}
                    <div className="pt-3 border-t border-slate-100 col-span-1 sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 flex items-center space-x-1.5 text-xs sm:text-sm">
                          <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                          <span>กำหนดรหัสผ่านใหม่ (หากต้องการเปลี่ยน)</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => setEditForm((p) => ({ ...p, newPassword: '12345678' }))}
                          className="text-[11px] text-amber-700 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200 transition-colors"
                        >
                          ใช้รหัสเริ่มต้น 12345678
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showEditPassword ? 'text' : 'password'}
                          value={editForm.newPassword || ''}
                          onChange={(e) => setEditForm((p) => ({ ...p, newPassword: e.target.value }))}
                          placeholder="เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน (อย่างน้อย 8 ตัวอักษร)"
                          minLength={8}
                          className={`w-full px-3 py-2 pr-10 bg-slate-50 border ${
                            editForm.newPassword && editForm.newPassword.trim().length < 8
                              ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                              : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-500/20'
                          } rounded-xl text-slate-700 font-medium focus:ring-2 outline-none text-xs sm:text-sm`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                        >
                          {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {editForm.newPassword && editForm.newPassword.trim().length > 0 && editForm.newPassword.trim().length < 8 ? (
                        <p className="text-[11px] text-rose-500 mt-1 font-medium">
                          * รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร (ปัจจุบัน {editForm.newPassword.trim().length} ตัวอักษร)
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-400 mt-1">
                          หากระบุและกดบันทึก รหัสผ่านของพนักงานคนนี้จะถูกอัปเดตลงฐานข้อมูลทันที
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* Quota Management Tab */
                <div className="space-y-4">
                  {/* Approved Leave History Snapshot for this Employee */}
                  {editingStats.approvedLeaves.length > 0 && (
                    <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-100 space-y-2">
                      <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-900">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span>รายการที่อนุมัติแล้ว ({editingStats.approvedCount} ครั้ง)</span>
                      </div>
                      <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                        {editingStats.approvedLeaves.map((lr) => (
                          <div
                            key={lr.id}
                            className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-amber-100/80 text-slate-700"
                          >
                            <span className="font-semibold">{lr.type}</span>
                            <span className="text-slate-500">{lr.dateRange}</span>
                            <span className="font-bold text-emerald-700">{lr.days} วัน</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4 Leave-Type Editable Grid */}
                  <div className="space-y-2.5">
                    <div className="hidden sm:grid grid-cols-12 gap-2 px-3 text-[11px] font-bold text-slate-500">
                      <div className="col-span-4">ประเภทการลา</div>
                      <div className="col-span-3 text-center">สิทธิ์รวมต่อปี (วัน)</div>
                      <div className="col-span-2 text-center">ใช้ไปแล้ว (วัน)</div>
                      <div className="col-span-3 text-center">คงเหลือ (วัน)</div>
                    </div>

                    {LEAVE_QUOTA_TYPES.filter((lt) => {
                      const isMale = editForm.gender === 'ชาย';
                      if (lt.key === 'maternity' && isMale) return false;
                      if ((lt.key === 'paternity' || lt.key === 'ordination' || lt.key === 'military') && !isMale) return false;
                      return true;
                    }).map((lt) => (
                      <div
                        key={lt.key}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-2xl bg-slate-50/70 border border-slate-200/70"
                      >
                        <div className="sm:col-span-4 flex items-center justify-between sm:justify-start sm:space-x-2">
                          <div className="flex items-center space-x-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${lt.dotColor}`} />
                            <div>
                              <p className={`font-bold text-xs sm:text-sm ${lt.textColor}`}>{lt.label}</p>
                              <p className="text-[11px] text-slate-400">
                                อนุมัติแล้ว {editingStats.byTypeCount[lt.key]} ครั้ง
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="sm:hidden block text-[11px] text-slate-500 mb-1">
                            สิทธิ์รวมต่อปี (วัน)
                          </label>
                          {lt.key === 'sick' && editForm.employmentType === 'พนักงานราชการ' ? (
                            <div className="w-full py-2 text-center bg-rose-50 border border-rose-200 rounded-xl font-bold text-xs text-rose-700">
                              เท่าที่ป่วยจริง
                            </div>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={editForm[`${lt.key}Limit`]}
                              onChange={(e) => handleQuotaFieldChange(lt.key, 'Limit', e.target.value)}
                              onBlur={() => handleQuotaFieldBlur(lt.key, 'Limit')}
                              className="w-full px-3 py-1.5 text-center bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                            />
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label className="sm:hidden block text-[11px] text-slate-500 mb-1">
                            ใช้ไปแล้ว (วัน)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={editForm[`${lt.key}Used`]}
                            onChange={(e) => handleQuotaFieldChange(lt.key, 'Used', e.target.value)}
                            onBlur={() => handleQuotaFieldBlur(lt.key, 'Used')}
                            className="w-full px-3 py-1.5 text-center bg-white border border-slate-200 rounded-xl font-semibold text-amber-700 outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="sm:hidden block text-[11px] text-slate-500 mb-1">
                            คงเหลือ (วัน)
                          </label>
                          {lt.key === 'sick' && editForm.employmentType === 'พนักงานราชการ' ? (
                            <div className="w-full py-2 text-center bg-emerald-50 border border-emerald-200 rounded-xl font-bold text-xs text-emerald-800">
                              เท่าที่ป่วยจริง
                            </div>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={editForm[`${lt.key}Rem`]}
                              onChange={(e) => handleQuotaFieldChange(lt.key, 'Rem', e.target.value)}
                              onBlur={() => handleQuotaFieldBlur(lt.key, 'Rem')}
                              className="w-full px-3 py-1.5 text-center bg-white border border-emerald-200 rounded-xl font-bold text-[#2F855A] outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>
                        สรุปสิทธิ์ลารวม {isEditingMale ? '(ลาพักผ่อน + ลากิจ + ลาป่วย)' : '(ลาพักผ่อน + ลากิจ + ลาป่วย + ลาคลอด)'}:
                      </strong>{' '}
                      ใช้ไปแล้ว <strong>{previewGeneralUsed}</strong> วัน
                    </span>
                    <span className="font-bold text-[#2F855A]">
                      คงเหลือ {previewGeneralRem} จาก {previewGeneralLimit} วัน
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingEmp(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white font-semibold text-xs shadow-sm transition-all"
                >
                  <Save className="w-4 h-4" />
                  <span>บันทึกการแก้ไข</span>
                </button>
              </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-[#2E6F4E] text-white">
              <div className="flex items-center space-x-2.5">
                <UserPlus className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-base font-prompt">เพิ่มพนักงานใหม่เข้าสู่ระบบ</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-full hover:bg-white/15 text-emerald-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveAdd} className="p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
              {/* ชื่อภาษาไทย */}
              <div className="space-y-2">
                <label className="font-bold text-slate-700 flex items-center space-x-1.5">
                  <span>ชื่อ - นามสกุล (ภาษาไทย) *</span>
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4 sm:col-span-3">
                    <select
                      value={addForm.prefix}
                      onChange={(e) => setAddForm((p) => ({ ...p, prefix: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    >
                      <option value="นาย">นาย</option>
                      <option value="นาง">นาง</option>
                      <option value="นางสาว">นางสาว</option>
                    </select>
                  </div>
                  <div className="col-span-4 sm:col-span-5">
                    <input
                      type="text"
                      required
                      placeholder="ชื่อจริง (ภาษาไทย)"
                      value={addForm.firstName}
                      onChange={(e) => setAddForm((p) => ({ ...p, firstName: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-4">
                    <input
                      type="text"
                      placeholder="นามสกุล"
                      value={addForm.lastName}
                      onChange={(e) => setAddForm((p) => ({ ...p, lastName: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* ชื่อภาษาอังกฤษ */}
              <div className="space-y-2">
                <label className="font-bold text-slate-700 flex items-center space-x-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-500" />
                  <span>ชื่อ - นามสกุล (ภาษาอังกฤษ)</span>
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4 sm:col-span-3">
                    <select
                      value={addForm.prefixEn}
                      onChange={(e) => setAddForm((p) => ({ ...p, prefixEn: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    >
                      <option value="Mr.">Mr.</option>
                      <option value="Mrs.">Mrs.</option>
                      <option value="Miss">Miss</option>
                    </select>
                  </div>
                  <div className="col-span-4 sm:col-span-5">
                    <input
                      type="text"
                      placeholder="First Name (EN)"
                      value={addForm.firstNameEn}
                      onChange={(e) => setAddForm((p) => ({ ...p, firstNameEn: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-4">
                    <input
                      type="text"
                      placeholder="Last Name (EN)"
                      value={addForm.lastNameEn}
                      onChange={(e) => setAddForm((p) => ({ ...p, lastNameEn: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* เพศ, ประเภทบุคลากร & อายุงาน */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">เพศ</label>
                    <select
                      value={addForm.gender}
                      onChange={(e) => {
                        const newGender = e.target.value;
                        setAddForm((p) => ({
                          ...p,
                          gender: newGender,
                          maternityLimit: newGender === 'ชาย' ? 0 : (Number(p.maternityLimit) === 0 ? 90 : p.maternityLimit),
                        }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    >
                      <option value="หญิง">หญิง</option>
                      <option value="ชาย">ชาย</option>
                      <option value="อื่นๆ">อื่นๆ</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ประเภทบุคลากร</label>
                    <select
                      value={addForm.employmentType}
                      onChange={(e) => {
                        const newType = e.target.value;
                        const isGovEmp = newType === 'พนักงานราชการ';
                        setAddForm((p) => ({
                          ...p,
                          employmentType: newType,
                          vacationLimit: getVacationEntitlement(newType, Number(p.yearsOfService) || 0).maxTotal,
                          personalLimit: isGovEmp ? 10 : 45,
                          sickLimit: isGovEmp ? 999 : 60,
                        }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                    >
                      <option value="ข้าราชการ">ข้าราชการ</option>
                      <option value="พนักงานราชการ">พนักงานราชการ</option>
                      <option value="ลูกจ้างประจำ">ลูกจ้างประจำ</option>
                      <option value="ลูกจ้างชั่วคราว">ลูกจ้างชั่วคราว</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 flex items-center space-x-1">
                        <Clock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>วันที่เริ่มงาน (พ.ศ.)</span>
                      </label>
                      {addForm.hireDate && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddForm((p) => ({
                              ...p,
                              hireDate: '',
                              yearsOfService: 0,
                              vacationLimit: getVacationEntitlement(p.employmentType, 0).maxTotal,
                            }));
                          }}
                          className="text-[10px] text-slate-400 hover:text-rose-600 underline cursor-pointer"
                        >
                          ล้างวันที่
                        </button>
                      )}
                    </div>
                    <ThaiDatePicker
                      value={addForm.hireDate}
                      disableHolidays={false}
                      disableWeekends={false}
                      yearRangePast={60}
                      yearRangeFuture={1}
                      max={getTodayThaiISO()}
                      placeholder="เลือกวัน/เดือน/ปี เริ่มงาน"
                      onChange={(isoVal) => {
                        const calc = calculateServiceFromHireDate(isoVal);
                        const nextYears = calc ? calc.years : 0;
                        setAddForm((p) => ({
                          ...p,
                          hireDate: isoVal,
                          yearsOfService: nextYears,
                          vacationLimit: getVacationEntitlement(p.employmentType, nextYears).maxTotal,
                        }));
                      }}
                    />
                  </div>
                </div>
                {(() => {
                  const calcService = calculateServiceFromHireDate(addForm.hireDate);
                  const effYears = calcService ? calcService.years : Number(addForm.yearsOfService) || 0;
                  const serviceText = calcService ? calcService.label : `${effYears} ปี`;
                  const vacPreview = getVacationEntitlement(addForm.employmentType, effYears);
                  return (
                    <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-[11px] text-emerald-800 flex flex-wrap items-center justify-between gap-1">
                      <span>
                        {addForm.hireDate ? `เริ่มงาน ${formatThaiDateBE(addForm.hireDate)} • ` : ''}
                        อายุงาน <strong>{serviceText}</strong> ({addForm.employmentType || 'ข้าราชการ'}):
                      </span>
                      <span className="font-bold">
                        {vacPreview.ruleLabel} (สูงสุด {vacPreview.maxTotal} วัน)
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* ตำแหน่ง & แผนก */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                    <span>ตำแหน่ง</span>
                  </label>
                  <select
                    value={addForm.title}
                    onChange={(e) => setAddForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                  >
                    <option value="" disabled>-- เลือกตำแหน่งงาน --</option>
                    {addForm.title && !JOB_TITLE_OPTIONS.includes(addForm.title) && (
                      <option value={addForm.title}>{addForm.title}</option>
                    )}
                    {(addForm.employmentType && POSITIONS_BY_EMPLOYMENT_TYPE[addForm.employmentType]
                      ? POSITIONS_BY_EMPLOYMENT_TYPE[addForm.employmentType]
                      : JOB_TITLE_OPTIONS
                    ).map((job) => (
                      <option key={job} value={job}>
                        {job}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                    <Building className="w-3.5 h-3.5 text-slate-400" />
                    <span>กลุ่ม / ฝ่าย / แผนก</span>
                  </label>
                  <select
                    value={addForm.department}
                    onChange={(e) => setAddForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                  >
                    <option value="" disabled>-- เลือกสังกัดกลุ่ม / ฝ่าย --</option>
                    {addForm.department && !DEPARTMENT_OPTIONS.includes(addForm.department) && (
                      <option value={addForm.department}>{addForm.department}</option>
                    )}
                    {DEPARTMENT_OPTIONS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* สิทธิ์เข้าใช้งาน, อีเมล & เบอร์โทร */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                    <Shield className="w-3.5 h-3.5 text-amber-500" />
                    <span>สิทธิ์การใช้งาน</span>
                  </label>
                  <select
                    value={addForm.role}
                    onChange={(e) => setAddForm((p) => ({ ...p, role: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                  >
                    <option value="employee">ผู้ใช้งานทั่วไป (User)</option>
                    <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>อีเมล</span>
                  </label>
                  <input
                    type="email"
                    placeholder="example@domain.com"
                    value={addForm.email}
                    onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>เบอร์โทรศัพท์</span>
                  </label>
                  <input
                    type="text"
                    value={addForm.phone}
                    onChange={(e) => setAddForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                  />
                </div>
              </div>

              {/* รหัสผ่านเริ่มต้น */}
              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                  <span>รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัวอักษร)</span>
                </label>
                <input
                  type="password"
                  placeholder="กำหนดรหัสผ่านอย่างน้อย 8 ตัวอักษร"
                  value={addForm.password || ''}
                  onChange={(e) => setAddForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
                />
              </div>

              {/* กำหนดโควตาวันลาเริ่มต้น */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="font-bold text-slate-700 flex items-center space-x-1.5">
                  <CalendarCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>กำหนดโควตาวันลาเริ่มต้นต่อปี (วัน)</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-emerald-700 mb-1">ลาพักผ่อน</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.vacationLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, vacationLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-teal-700 mb-1">ลากิจส่วนตัว</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.personalLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, personalLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-rose-600 mb-1">ลาป่วย</span>
                    {addForm.employmentType === 'พนักงานราชการ' ? (
                      <div className="w-full py-1 text-center bg-rose-50 border border-rose-200 rounded-lg text-xs font-bold text-rose-700">
                        เท่าที่ป่วยจริง
                      </div>
                    ) : (
                      <input
                        type="number"
                        min="0"
                        value={addForm.sickLimit}
                        onChange={(e) => setAddForm((p) => ({ ...p, sickLimit: e.target.value }))}
                        className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                      />
                    )}
                  </div>
                  {addForm.gender !== 'ชาย' ? (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="block text-[11px] font-bold text-pink-600 mb-1 truncate">ลาคลอดบุตร</span>
                      <input
                        type="number"
                        min="0"
                        value={addForm.maternityLimit}
                        onChange={(e) => setAddForm((p) => ({ ...p, maternityLimit: e.target.value }))}
                        className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="block text-[11px] font-bold text-sky-700 mb-1 truncate">ลาช่วยภริยาคลอด</span>
                        <input
                          type="number"
                          min="0"
                          value={addForm.paternityLimit}
                          onChange={(e) => setAddForm((p) => ({ ...p, paternityLimit: e.target.value }))}
                          className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                        />
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="block text-[11px] font-bold text-amber-700 mb-1 truncate">ลาอุปสมบท/ฮัจย์</span>
                        <input
                          type="number"
                          min="0"
                          value={addForm.ordinationLimit}
                          onChange={(e) => setAddForm((p) => ({ ...p, ordinationLimit: e.target.value }))}
                          className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                        />
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="block text-[11px] font-bold text-indigo-700 mb-1 truncate">ลาตรวจเลือกทหาร</span>
                        <input
                          type="number"
                          min="0"
                          value={addForm.militaryLimit}
                          onChange={(e) => setAddForm((p) => ({ ...p, militaryLimit: e.target.value }))}
                          className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                        />
                      </div>
                    </>
                  )}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-violet-700 mb-1 truncate">ลาไปศึกษา/อบรม</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.studyLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, studyLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-blue-700 mb-1 truncate">ลาไปองค์กรระหว่างประเทศ</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.internationalLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, internationalLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-rose-600 mb-1 truncate">ลาติดตามคู่สมรส</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.spouseLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, spouseLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="block text-[11px] font-bold text-teal-800 mb-1 truncate">ลาฟื้นฟูสมรรถภาพ</span>
                    <input
                      type="number"
                      min="0"
                      value={addForm.rehabLimit}
                      onChange={(e) => setAddForm((p) => ({ ...p, rehabLimit: e.target.value }))}
                      className="w-full px-2 py-1 text-center bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white font-semibold text-xs shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>บันทึกพนักงานใหม่</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Employee Confirmation Modal */}
      {deletingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 bg-rose-700 text-white">
              <div className="flex items-center space-x-2.5">
                <Trash2 className="w-5 h-5 text-rose-200" />
                <h3 className="font-bold text-base font-prompt">ยืนยันการลบ / ระงับการใช้งาน</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingEmp(null)}
                className="p-1 rounded-full hover:bg-white/15 text-rose-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm">
              <div className="flex items-center space-x-3 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <img
                  src={deletingEmp.avatar}
                  alt={deletingEmp.name}
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-white shadow-xs"
                />
                <div>
                  <p className="font-bold text-slate-800">{deletingEmp.name}</p>
                  <p className="text-xs text-slate-500">
                    รหัส: {deletingEmp.employeeId || deletingEmp.id} • {deletingEmp.department}
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-100 text-rose-900 space-y-1">
                <p className="font-bold text-xs">คุณต้องการลบหรือระงับการใช้งานพนักงานคนนี้หรือไม่?</p>
                <p className="text-[11px] text-rose-700 leading-relaxed">
                  บัญชีนี้จะไม่สามารถเข้าสู่ระบบ SmartLeave ได้อีก แต่ประวัติคำขอลาเดิมยังคงถูกบันทึกไว้ในฐานข้อมูลอย่างปลอดภัย
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingEmp(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>ยืนยันการลบพนักงาน</span>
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
