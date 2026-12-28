import React, { useState } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  Briefcase,
  Building,
  Mail,
  Phone,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ChevronDown,
  UserCheck,
  Globe,
  Copy,
  Check,
  KeyRound,
  Clock,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useLeave, getVacationEntitlement } from '../context/LeaveContext';
import ThaiDatePicker from './ThaiDatePicker';
import { calculateServiceFromHireDate, formatThaiDateBE, getTodayThaiISO } from '../utils/thaiDate';
import ValidationAlertModal from './ValidationAlertModal';
import DinoMascot from './DinoMascot';

export const POSITIONS_BY_EMPLOYMENT_TYPE = {
  'ข้าราชการ': [
    'นักวิชาการสหกรณ์ชำนาญการ',
    'นักจัดการงานทั่วไป',
    'นักจัดการงานทั่วไปชำนาญการ',
    'นักวิชาการสหกรณ์ปฏิบัติการ',
    'นักวิชาการสหกรณ์ชำนาญการพิเศษ',
    'นิติการปฏิบัติการ',
    'นิติกรปฏิบัติการ',
    'นิติกรชำนาญการ',
    'เจ้าพนักงานส่งเสริมสหกรณ์ชำนาญงาน',
    'เจ้าพนักงานส่งเสริมสหกรณ์อาวุโส',
    'นายช่างโยธาอาวุโส',
  ],
  'พนักงานราชการ': [
    'นักวิเคราะห์นโยบายและแผน',
    'นักวิชาการมาตรฐานสินค้า',
    'นักวิชาการสหกรณ์',
    'เจ้าพนักงานธุรการ',
    'เจ้าพนักงานส่งเสริมสหกรณ์',
    'นิติกร',
    'เจ้าพนักงานการเงินและบัญชี',
  ],
  'ลูกจ้างประจำ': [
    'พนักงานขับรถยนต์',
    'พนักงานขับรถยนต์ ส2',
  ],
};

export const EMPLOYMENT_TYPE_OPTIONS = [
  'ข้าราชการ',
  'พนักงานราชการ',
  'ลูกจ้างประจำ',
];

export const JOB_TITLE_OPTIONS = Array.from(
  new Set([
    ...POSITIONS_BY_EMPLOYMENT_TYPE['ข้าราชการ'],
    ...POSITIONS_BY_EMPLOYMENT_TYPE['พนักงานราชการ'],
    'นักวิชาการมาตราฐานสินค้า',
    ...POSITIONS_BY_EMPLOYMENT_TYPE['ลูกจ้างประจำ'],
  ])
);

export const DEPARTMENT_OPTIONS = [
  'ฝ่ายบริหารทั่วไป',
  'กลุ่มจัดตั้งและส่งเสริมสหกรณ์',
  'กลุ่มส่งเสริมและพัฒนาการบริหารการจัดการสหกรณ์',
  'กลุ่มส่งเสริมและพัฒนาธุรกิจสหกรณ์',
  'กลุ่มตรวจการสหกรณ์',
  'กลุ่มส่งเสริมสหกรณ์ 1',
  'กลุ่มส่งเสริมสหกรณ์ 2',
  'กลุ่มส่งเสริมสหกรณ์ 3',
  'กลุ่มส่งเสริมสหกรณ์ 4',
  'กลุ่มส่งเสริมสหกรณ์ 5',
  'กลุ่มส่งเสริมสหกรณ์ 6',
  'กลุ่มส่งเสริมสหกรณ์ 7',
  'กลุ่มส่งเสริมสหกรณ์ 8',
  'นิคมสหกรณ์ดงมูล',
];

export default function RegisterView({ onSwitchToLogin }) {
  const { register, login } = useLeave();

  const [prefixChoice, setPrefixChoice] = useState('นาย'); // 'นาย' | 'นาง' | 'นางสาว' | 'อื่นๆ'
  const [customPrefix, setCustomPrefix] = useState('');

  const [formData, setFormData] = useState({
    fullName: '',
    englishName: '',
    gender: 'ชาย',
    email: '',
    phone: '',
    hireDate: '',
    title: '',
    department: '',
    employmentType: '',
    password: '',
    confirmPassword: '',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [validationAlert, setValidationAlert] = useState({
    isOpen: false,
    title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    message: '',
    items: [],
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [registeredInfo, setRegisteredInfo] = useState(null);
  const [copied, setCopied] = useState(false);

  const availablePositions = formData.employmentType
    ? POSITIONS_BY_EMPLOYMENT_TYPE[formData.employmentType] || []
    : [];

  const handleEmploymentTypeChange = (e) => {
    const nextType = e.target.value;
    const allowed = POSITIONS_BY_EMPLOYMENT_TYPE[nextType] || [];
    setFormData((prev) => ({
      ...prev,
      employmentType: nextType,
      title: allowed.includes(prev.title) ? prev.title : '',
    }));
    setError('');
  };

  const handlePrefixChoiceChange = (e) => {
    const val = e.target.value;
    setPrefixChoice(val);
    if (val === 'นาย') {
      setFormData((prev) => ({ ...prev, gender: 'ชาย' }));
    } else if (val === 'นาง' || val === 'นางสาว') {
      setFormData((prev) => ({ ...prev, gender: 'หญิง' }));
    }
    setError('');
  };

  const handleGenderChange = (val) => {
    if (prefixChoice !== 'อื่นๆ') {
      if (val === 'ชาย' && (prefixChoice === 'นาง' || prefixChoice === 'นางสาว')) {
        setPrefixChoice('นาย');
      } else if (val === 'หญิง' && prefixChoice === 'นาย') {
        setPrefixChoice('นางสาว');
      }
    }
    setFormData((prev) => ({ ...prev, gender: val }));
    setError('');
  };

  const handleNameChange = (e) => {
    let val = e.target.value;
    // หากพิมพ์คำนำหน้าซ้ำเข้ามา ให้ตัดออกเพื่อให้คำนำหน้าอยู่ใน dropdown
    const thaiPrefixes = [
      'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
      'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
      'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
    ];
    if (prefixChoice === 'อื่นๆ' && customPrefix.trim()) {
      if (val.startsWith(customPrefix.trim())) {
        val = val.slice(customPrefix.trim().length).trim();
      }
    }
    for (const p of thaiPrefixes) {
      if (val.startsWith(p)) {
        val = val.slice(p.length).trim();
        break;
      }
    }
    setFormData((prev) => ({
      ...prev,
      fullName: val,
    }));
    setError('');
  };

  const handleEnglishNameChange = (e) => {
    let val = e.target.value;
    // ตัดคำนำหน้า เช่น Mr. / Mrs. / Miss / Ms. / Dr. ออกอัตโนมัติ เพื่อให้เป็นชื่อภาษาอังกฤษล้วนสำหรับเข้าสู่ระบบ
    val = val.replace(/^(mr\.|mrs\.|miss|ms\.|dr\.)\s*/i, '');
    setFormData((prev) => ({
      ...prev,
      englishName: val,
    }));
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // 1. Validation: รวบรวมช่องที่บังคับกรอกทั้งหมดที่ผู้ใช้ลืมกรอก
    const chosenPrefix = prefixChoice === 'อื่นๆ' ? customPrefix.trim() : prefixChoice;
    const cleanEnName = formData.englishName.trim().replace(/^(mr\.|mrs\.|miss|ms\.|dr\.)\s*/i, '');
    const missingItems = [];

    if (!chosenPrefix) {
      missingItems.push(prefixChoice === 'อื่นๆ' ? 'คำนำหน้าชื่อ (กรุณาระบุเอง)' : 'คำนำหน้าชื่อ');
    }
    if (!formData.fullName.trim()) {
      missingItems.push('ชื่อจริง และ นามสกุล (ภาษาไทย)');
    }
    if (!cleanEnName) {
      missingItems.push('ชื่อ - นามสกุล (ภาษาอังกฤษ)');
    }
    if (!formData.gender) {
      missingItems.push('เพศ');
    }
    if (!formData.employmentType) {
      missingItems.push('ประเภทการจ้างงาน');
    }
    if (!formData.hireDate) {
      missingItems.push('วัน/เดือน/ปีที่เริ่มงาน');
    }
    if (!formData.title.trim()) {
      missingItems.push('ตำแหน่งงาน');
    }
    if (!formData.department.trim()) {
      missingItems.push('สังกัดกลุ่ม / ฝ่าย');
    }
    if (!formData.email.trim()) {
      missingItems.push('อีเมล');
    }
    if (!formData.phone.trim()) {
      missingItems.push('เบอร์โทรศัพท์');
    }
    if (!formData.password) {
      missingItems.push('รหัสผ่าน');
    }
    if (!formData.confirmPassword) {
      missingItems.push('ยืนยันรหัสผ่าน');
    }

    if (missingItems.length > 0) {
      const msg =
        missingItems.length === 1
          ? `กรุณากรอก/เลือก ${missingItems[0]}`
          : `กรุณากรอกข้อมูลให้ครบถ้วน (ยังขาดอีก ${missingItems.length} ช่อง)`;
      setError(msg);
      setValidationAlert({
        isOpen: true,
        title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
        message: '',
        items: missingItems,
      });
      return;
    }

    // 2. ตรวจสอบรูปแบบข้อมูล
    if (/[\u0E00-\u0E7F]/.test(cleanEnName)) {
      const msg = 'กรุณากรอกชื่อภาษาอังกฤษเป็นตัวอักษรภาษาอังกฤษ (A-Z)';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'ข้อมูลไม่ถูกต้อง', message: msg, items: [] });
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email.trim())) {
      const msg = 'กรุณากรอกอีเมลให้ถูกต้องตามรูปแบบ (เช่น name@example.com)';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รูปแบบอีเมลไม่ถูกต้อง', message: msg, items: [] });
      return;
    }
    const phoneDigits = formData.phone.replace(/[\s-]/g, '');
    if (!/^0\d{8,9}$/.test(phoneDigits)) {
      const msg = 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0 เช่น 081-234-5678)';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง', message: msg, items: [] });
      return;
    }
    if (formData.password.length < 8) {
      const msg = 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รหัสผ่านไม่ถูกต้อง', message: msg, items: [] });
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      const msg = 'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รหัสผ่านไม่ตรงกัน', message: msg, items: [] });
      return;
    }

    setIsLoading(true);
    setError('');

    setTimeout(async () => {
      try {
        let cleanFullName = formData.fullName.trim();
        // หากมีคำนำหน้าซ้ำซ้อนในช่องกรอกชื่อ ให้ตัดออกเสมอ
        if (chosenPrefix && cleanFullName.startsWith(chosenPrefix)) {
          cleanFullName = cleanFullName.slice(chosenPrefix.length).trim();
        }
        const commonPrefixes = [
          'นางสาว', 'น.ส.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
          'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี', 'พันเอก', 'พันโท', 'พันตรี',
          'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี'
        ];
        for (const p of commonPrefixes) {
          if (cleanFullName.startsWith(p)) {
            cleanFullName = cleanFullName.slice(p.length).trim();
            break;
          }
        }
        const parts = cleanFullName.split(/\s+/).filter(Boolean);
        const firstName = parts[0] || cleanFullName;
        const lastName = parts.slice(1).join(' ') || '';
        const fullThai = `${chosenPrefix}${firstName}${lastName ? ' ' + lastName : ''}`.trim();

        const serviceCalc = calculateServiceFromHireDate(formData.hireDate);
        const computedYears = serviceCalc ? serviceCalc.years : 0;

        // Register through LeaveContext into D1 Database (autoLogin = false เพื่อให้แสดงหน้าต่างแจ้งข้อมูลเข้าสู่ระบบแก่ผู้ใช้ก่อน)
        const newUser = await register({
          prefix: chosenPrefix,
          firstName,
          lastName,
          prefixEn: '',
          fullName: fullThai,
          englishName: cleanEnName,
          gender: formData.gender,
          title: formData.title.trim(),
          department: formData.department.trim(),
          employmentType: formData.employmentType,
          hireDate: formData.hireDate,
          hire_date: formData.hireDate,
          yearsOfService: computedYears,
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          password: formData.password,
        }, false);

        // Fire celebratory confetti
        confetti({
          particleCount: 120,
          spread: 75,
          origin: { y: 0.6 },
        });

        setRegisteredInfo({
          ...newUser,
          prefix: chosenPrefix,
          fullName: fullThai,
          englishName: cleanEnName,
          email: formData.email.trim(),
          password: formData.password,
        });
        setIsSuccessModalOpen(true);
      } catch (err) {
        setError(err.message || 'เกิดข้อผิดพลาดในการลงทะเบียน');
      } finally {
        setIsLoading(false);
      }
    }, 500);
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center p-3 sm:p-6 lg:p-8 relative overflow-hidden font-prompt">
      {/* Decorative background glow & shapes */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-200/40 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-96 h-96 bg-teal-200/30 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

      {/* Main Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[680px]">

        {/* Left Side: Brand Visual & Feature Highlights (5 of 12 cols) */}
        <div className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#2E6F4E] via-[#38845D] to-[#45966C] p-8 sm:p-10 text-white flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-10 -left-10 w-64 h-64 bg-lime-400/10 rounded-full blur-3xl pointer-events-none" />

          {/* Top Brand Logo */}
          <div className="relative z-10">
            <div className="flex items-center space-x-3.5">
              <div className="w-16 h-16 rounded-full bg-white/10 p-1.5 shadow-lg shadow-emerald-950/40 border-2 border-white/20 backdrop-blur-xs flex items-center justify-center flex-shrink-0">
                <img
                  src="/logo.png"
                  alt="สำนักงานสหกรณ์จังหวัดขอนแก่น"
                  className="w-full h-full object-contain drop-shadow"
                />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white font-prompt">
                  SmartLeave
                </h1>
                <p className="text-xs font-medium text-emerald-200/90 leading-tight">
                  สำนักงานสหกรณ์จังหวัดขอนแก่น
                </p>
                <p className="text-[10.5px] text-emerald-300/70 mt-0.5">
                  ระบบบริหารจัดการวันเวลาของการลา
                </p>
              </div>
            </div>

            {/* Intro text */}
            <div className="mt-8 space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                เริ่มต้นใช้งานระบบ SmartLeave วันนี้
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/75 leading-relaxed">
                ลงทะเบียนเพื่อเข้าถึงระบบยื่นคำขอลาออนไลน์ ติดตามวันลาคงเหลือ และเชื่อมต่อกับปฏิทินขององค์กร
              </p>
            </div>
          </div>

          {/* Feature highlights */}
          <div className="relative z-10 my-8 space-y-3.5">
            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">รับสิทธิวันลาทันที</p>
                <p className="text-emerald-200/70 text-[11px]">ได้รับโควตาลาพักผ่อน ลากิจ ลาป่วย และลาคลอดอัตโนมัติ</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">ปฏิทินกลางขององค์กร</p>
                <p className="text-emerald-200/70 text-[11px]">ซิงก์ตารางวันลาร่วมกับบุคลากรในฝ่ายได้ทันที</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-lime-400/20 text-lime-300 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">ความปลอดภัยสูงสุด</p>
                <p className="text-emerald-200/70 text-[11px]">ข้อมูลถูกจัดเก็บและเข้าถึงได้เฉพาะผู้มีสิทธิ์</p>
              </div>
            </div>
          </div>

          {/* Bottom Copyright */}
          <div className="relative z-10 pt-4 border-t border-emerald-800/40 text-[11px] text-emerald-300/60 flex items-center justify-between">
            <span>© พ.ศ. 2569 SmartLeave</span>
            <span>ระบบทรัพยากรบุคคลดิจิทัล</span>
          </div>
        </div>

        {/* Right Side: Registration Form (7 of 12 cols) */}
        <div className="lg:col-span-7 p-5 sm:p-10 flex flex-col justify-between overflow-y-auto">
          <div>
            {/* Mobile Brand Header */}
            <div className="flex lg:hidden items-center space-x-3 mb-6 pb-4 border-b border-slate-100">
              <div className="w-12 h-12 rounded-full p-1 bg-emerald-50 border border-emerald-200 shadow-xs flex items-center justify-center flex-shrink-0">
                <img
                  src="/logo.png"
                  alt="สำนักงานสหกรณ์จังหวัดขอนแก่น"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#1E5638] font-prompt leading-tight">SmartLeave</h1>
                <p className="text-xs text-slate-500 font-medium">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
              </div>
            </div>

            {/* Top Switcher Link */}
            <div className="flex items-center justify-between mb-4">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-100">
                ลงทะเบียนสมาชิกใหม่
              </span>
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center space-x-1"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-0.5" />
                <span>กลับสู่หน้าเข้าสู่ระบบ</span>
              </button>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 font-prompt">
              สร้างบัญชีผู้ใช้ใหม่
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              กรอกข้อมูลส่วนบุคคล ตำแหน่งงาน และสังกัดกลุ่ม/ฝ่ายเพื่อลงทะเบียน
            </p>

            {/* Error Message */}
            {error && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 flex items-center space-x-2 text-xs animate-in fade-in">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Form */}
            <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-3.5 text-xs sm:text-sm">

              {/* 1. คำนำหน้า และ ชื่อ - นามสกุล (ภาษาไทย) */}
              <div>
                <label htmlFor="register-full-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  คำนำหน้า และ ชื่อ - นามสกุล (ภาษาไทย) <span className="text-red-500">*</span>
                </label>
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-4 sm:col-span-3">
                      <div className="relative">
                        <select
                          id="register-prefix"
                          name="prefix"
                          aria-label="คำนำหน้าชื่อ (ภาษาไทย)"
                          value={prefixChoice}
                          onChange={handlePrefixChoiceChange}
                          className="w-full pl-2.5 pr-7 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 font-semibold focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all cursor-pointer appearance-none"
                        >
                          <option value="นาย">นาย</option>
                          <option value="นาง">นาง</option>
                          <option value="นางสาว">นางสาว</option>
                          <option value="อื่นๆ">อื่นๆ</option>
                        </select>
                        <div className="absolute inset-y-0 right-0 pr-2 flex items-center pointer-events-none text-slate-400">
                          <ChevronDown className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    </div>
                    <div className="col-span-8 sm:col-span-9">
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                          <User className="w-4 h-4" />
                        </div>
                        <input
                          id="register-full-name"
                          name="fullName"
                          type="text"
                          autoComplete="name"
                          value={formData.fullName}
                          onChange={handleNameChange}
                          placeholder="ชื่อจริง และนามสกุล (เช่น ชาญชัย มิ่งขวัญ)"
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {/* เมื่อเลือก "อื่นๆ" ให้แสดงช่องกรอกคำนำหน้าเอง */}
                  {prefixChoice === 'อื่นๆ' && (
                    <div className="flex items-center space-x-2 p-2.5 bg-emerald-50/70 border border-emerald-300 rounded-xl animate-in fade-in slide-in-from-top-1 duration-150">
                      <span className="text-xs font-bold text-emerald-800 flex-shrink-0">
                        ระบุคำนำหน้า:
                      </span>
                      <input
                        id="register-custom-prefix"
                        name="customPrefix"
                        aria-label="ระบุคำนำหน้า"
                        type="text"
                        value={customPrefix}
                        onChange={(e) => {
                          setCustomPrefix(e.target.value);
                          setError('');
                        }}
                        placeholder="พิมพ์คำนำหน้าของท่าน เช่น ว่าที่ ร.ต., ผศ., อาจารย์, พันเอก"
                        className="flex-1 px-3 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all font-medium"
                        autoFocus
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* 1.2 ชื่อ - นามสกุล (ภาษาอังกฤษ) */}
              <div>
                <label htmlFor="register-english-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อ - นามสกุล ภาษาอังกฤษ (English Name) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Globe className="w-4 h-4" />
                  </div>
                  <input
                    id="register-english-name"
                    name="englishName"
                    type="text"
                    autoComplete="username"
                    value={formData.englishName}
                    onChange={handleEnglishNameChange}
                    placeholder="เช่น Somchai Mankhong"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                  />
                </div>
              </div>

              {/* 1.5 เพศ */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  เพศ <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="เพศ">
                  {[
                    { value: 'ชาย', label: 'ชาย' },
                    { value: 'หญิง', label: 'หญิง' },
                  ].map((option) => {
                    const isSelected = formData.gender === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleGenderChange(option.value)}
                        className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-medium transition-all flex items-center justify-center ${
                          isSelected
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-900 font-semibold ring-2 ring-emerald-500/20'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. ประเภทการจ้างงาน และ วัน/เดือน/ปีที่เริ่มงาน (2 columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="register-employment-type" className="block text-xs font-semibold text-slate-700 mb-1">
                    ประเภทการจ้างงาน <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <select
                      id="register-employment-type"
                      name="employmentType"
                      aria-label="ประเภทการจ้างงาน"
                      value={formData.employmentType}
                      onChange={handleEmploymentTypeChange}
                      className={`w-full max-w-full truncate pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all appearance-none cursor-pointer ${
                        formData.employmentType ? 'text-slate-800' : 'text-slate-400'
                      }`}
                    >
                      <option value="" className="text-slate-400">
                        -- เลือกประเภทการจ้างงาน --
                      </option>
                      {EMPLOYMENT_TYPE_OPTIONS.map((empType) => (
                        <option key={empType} value={empType} className="text-slate-800">
                          {empType}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                      <ChevronDown className="w-4 h-4" />
                    </div>
                  </div>
                </div>

                {/* วัน/เดือน/ปีที่เริ่มงาน (พ.ศ.) */}
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    วัน/เดือน/ปีที่เริ่มงาน (พ.ศ.) <span className="text-red-500">*</span>
                  </label>
                  <ThaiDatePicker
                    value={formData.hireDate}
                    disableHolidays={false}
                    disableWeekends={false}
                    yearRangePast={60}
                    yearRangeFuture={1}
                    max={getTodayThaiISO()}
                    placeholder="เลือกวัน/เดือน/ปีที่เริ่มงาน"
                    onChange={(isoVal) => {
                      setFormData((prev) => ({ ...prev, hireDate: isoVal }));
                      setError('');
                    }}
                  />
                </div>
              </div>

              {formData.hireDate && (() => {
                const serviceInfo = calculateServiceFromHireDate(formData.hireDate);
                return (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-[11px] text-emerald-800 flex flex-wrap items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                      <span>
                        เริ่มงาน <strong>{formatThaiDateBE(formData.hireDate)}</strong>
                      </span>
                    </span>
                    {serviceInfo && (
                      <span className="font-semibold text-emerald-900">
                        อายุงาน: {serviceInfo.label}
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* 2.5 ตำแหน่งงาน และ สังกัดกลุ่ม/ฝ่าย (2 columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* ตำแหน่งงาน */}
                <div className="min-w-0">
                  <label htmlFor="register-job-title" className="block text-xs font-semibold text-slate-700 mb-1">
                    ตำแหน่งงาน (Job Title) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <select
                      id="register-job-title"
                      name="title"
                      aria-label="ตำแหน่งงาน"
                      value={formData.title}
                      disabled={!formData.employmentType}
                      onChange={(e) => {
                        setFormData((prev) => ({ ...prev, title: e.target.value }));
                        setError('');
                      }}
                      className={`w-full max-w-full truncate pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all appearance-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        formData.title ? 'text-slate-800' : 'text-slate-400'
                      }`}
                    >
                      <option value="" className="text-slate-400">
                        {formData.employmentType
                          ? `-- เลือกตำแหน่ง (${formData.employmentType}) --`
                          : '-- กรุณาเลือกประเภทการจ้างงานก่อน --'}
                      </option>
                      {formData.title && !availablePositions.includes(formData.title) && (
                        <option value={formData.title} className="text-slate-800">
                          {formData.title}
                        </option>
                      )}
                      {availablePositions.map((jobTitle) => (
                        <option key={jobTitle} value={jobTitle} className="text-slate-800">
                          {jobTitle}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                      <ChevronDown className="w-4 h-4" />
                    </div>
                  </div>
                </div>

                {/* สังกัดกลุ่ม/ฝ่าย */}
                <div className="min-w-0">
                  <label htmlFor="register-department" className="block text-xs font-semibold text-slate-700 mb-1">
                    สังกัดกลุ่ม / ฝ่าย <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Building className="w-4 h-4" />
                    </div>
                    <select
                      id="register-department"
                      name="department"
                      aria-label="สังกัดกลุ่ม / ฝ่าย"
                      value={formData.department}
                      onChange={(e) => {
                        setFormData((prev) => ({ ...prev, department: e.target.value }));
                        setError('');
                      }}
                      className={`w-full max-w-full truncate pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all appearance-none cursor-pointer ${
                        formData.department ? 'text-slate-800' : 'text-slate-400'
                      }`}
                    >
                      <option value="" className="text-slate-400">
                        -- เลือกสังกัดกลุ่ม / ฝ่าย --
                      </option>
                      {DEPARTMENT_OPTIONS.map((dept) => (
                        <option key={dept} value={dept} className="text-slate-800">
                          {dept}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                      <ChevronDown className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              </div>

              {/* อีเมล และ เบอร์โทรศัพท์ (2 columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="register-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    อีเมล (Email) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={(e) => {
                        setFormData({ ...formData, email: e.target.value });
                        setError('');
                      }}
                      placeholder="กรอกอีเมลของท่าน"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="register-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    เบอร์โทรศัพท์ <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Phone className="w-4 h-4" />
                    </div>
                    <input
                      id="register-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={15}
                      required
                      value={formData.phone}
                      onChange={(e) => {
                        const filtered = e.target.value.replace(/[^0-9-\s]/g, '');
                        setFormData({ ...formData, phone: filtered });
                        setError('');
                      }}
                      placeholder="เช่น 081-234-5678"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* 3. รหัสผ่าน และ ยืนยันรหัสผ่าน (2 columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* รหัสผ่าน */}
                <div>
                  <label htmlFor="register-password" className="block text-xs font-semibold text-slate-700 mb-1">
                    รหัสผ่าน <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="register-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={formData.password}
                      onChange={(e) => {
                        setFormData({ ...formData, password: e.target.value });
                        setError('');
                      }}
                      placeholder="อย่างน้อย 8 ตัวอักษร"
                      className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* ยืนยันรหัสผ่าน */}
                <div>
                  <label htmlFor="register-confirm-password" className="block text-xs font-semibold text-slate-700 mb-1">
                    ยืนยันรหัสผ่าน <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="register-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={formData.confirmPassword}
                      onChange={(e) => {
                        setFormData({ ...formData, confirmPassword: e.target.value });
                        setError('');
                      }}
                      placeholder="พิมพ์รหัสผ่านซ้ำอีกครั้ง"
                      className={`w-full pl-10 pr-10 py-2.5 bg-slate-50 border rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all ${formData.confirmPassword && formData.password !== formData.confirmPassword
                          ? 'border-red-300 bg-red-50/20'
                          : 'border-slate-200'
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Password matching hint */}
              {formData.confirmPassword && (
                <div className="text-[11px] flex items-center space-x-1 mt-0.5">
                  {formData.password === formData.confirmPassword ? (
                    <span className="text-emerald-700 flex items-center">
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      รหัสผ่านตรงกันสมบูรณ์
                    </span>
                  ) : (
                    <span className="text-red-500 flex items-center">
                      <AlertCircle className="w-3.5 h-3.5 mr-1" />
                      รหัสผ่านไม่ตรงกัน
                    </span>
                  )}
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full mt-3 py-3 px-4 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-950/10 hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70 group"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>ยืนยันการสมัครสมาชิก</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>
            </form>

            {/* Switch to login link */}
            <div className="mt-4 text-center">
              <p className="text-xs text-slate-600">
                มีบัญชีผู้ใช้อยู่แล้ว?{' '}
                <button
                  type="button"
                  onClick={onSwitchToLogin}
                  className="font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  เข้าสู่ระบบที่นี่
                </button>
              </p>
            </div>
          </div>

          {/* Footer note */}
          <div className="mt-4 pt-3 border-t border-slate-100 text-center">
            <p className="text-[11px] text-slate-400">
              การสมัครสมาชิกนี้ถือว่ายอมรับนโยบายการใช้งานระบบลางานขององค์กร
            </p>
          </div>
        </div>

      </div>

      {/* Registration Success & Login Credentials Dialog (แจ้งข้อมูลสำหรับเข้าสู่ระบบแก่ผู้ใช้) */}
      {isSuccessModalOpen && registeredInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col p-6 sm:p-8 animate-in zoom-in-95 duration-200 max-h-[95dvh] overflow-y-auto">
            
            {/* Top Icon & Dino Mascot */}
            <div className="flex flex-col items-center text-center">
              <DinoMascot
                pose="success"
                src="/Dino-mascot1.png"
                size={120}
                className="filter drop-shadow-md"
                bubbleText="สมัครสำเร็จแล้วครับ! จดจำข้อมูลเข้าสู่ระบบด้านล่างนี้นะครับ ✨"
              />
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mt-2 shadow-xs border border-emerald-200">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-slate-800 font-prompt mt-3">
                สมัครสมาชิกสำเร็จเรียบร้อยแล้ว!
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                ยินดีต้อนรับ คุณ{registeredInfo.fullName} เข้าสู่ระบบ SmartLeave
              </p>
            </div>

            {/* Prominent Login Credentials Box */}
            <div className="mt-5 p-4 sm:p-5 bg-gradient-to-br from-emerald-50 via-teal-50/50 to-emerald-50/80 rounded-2xl border-2 border-emerald-500/30 space-y-3.5">
              <div className="flex items-center space-x-2 text-emerald-900 font-bold text-xs sm:text-sm border-b border-emerald-200/80 pb-2">
                <KeyRound className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                <span>ข้อมูลที่ต้องใช้ในการเข้าสู่ระบบ (Login Credentials)</span>
              </div>

              {/* 1. English Name (Username) */}
              <div>
                <span className="text-[11px] font-bold text-slate-700 block mb-1">
                  1. ช่อง &quot;ชื่อ-สกุล ภาษาอังกฤษ&quot; (ใช้เป็นชื่อผู้ใช้เข้าสู่ระบบ):
                </span>
                <div className="flex items-center justify-between bg-white px-3.5 py-2.5 rounded-xl border border-emerald-300 shadow-xs gap-2">
                  <span className="font-mono font-bold text-sm sm:text-base text-emerald-950 truncate select-all">
                    {registeredInfo.englishName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(registeredInfo.englishName);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="text-[11px] font-semibold px-2.5 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-lg transition-colors flex items-center space-x-1 flex-shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                  </button>
                </div>
                <p className="text-[10.5px] text-emerald-800/90 mt-1 pl-1">
                  *หรือสามารถใช้อีเมล: <span className="font-semibold">{registeredInfo.email}</span> เข้าสู่ระบบได้เช่นกัน
                </p>
              </div>

              {/* 2. Password */}
              <div>
                <span className="text-[11px] font-bold text-slate-700 block mb-1">
                  2. ช่อง &quot;รหัสผ่าน&quot; (Password):
                </span>
                <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 flex items-center justify-between shadow-xs">
                  <span>รหัสผ่านที่คุณได้ตั้งไว้ตอนสมัคร</span>
                  <Lock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 ml-2" />
                </div>
              </div>
            </div>

            {/* Note */}
            <div className="mt-3.5 text-[11px] text-slate-600 bg-amber-50/90 border border-amber-200 p-3 rounded-xl flex items-start space-x-2">
              <span className="text-amber-600 font-bold flex-shrink-0">💡</span>
              <p>
                <strong>คำแนะนำ:</strong> เมื่อกดปุ่ม &quot;ไปยังหน้าเข้าสู่ระบบ&quot; ระบบจะนำชื่อภาษาอังกฤษไปกรอกในช่องเข้าสู่ระบบให้ท่านโดยอัตโนมัติ
              </p>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => onSwitchToLogin(registeredInfo.englishName)}
                className="flex-1 py-3 px-4 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-xs sm:text-sm font-semibold shadow-md shadow-emerald-950/10 hover:shadow-lg transition-all flex items-center justify-center space-x-2"
              >
                <span>ไปยังหน้าเข้าสู่ระบบ</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await login(registeredInfo.englishName, formData.password);
                }}
                className="py-3 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center space-x-1"
              >
                <span>เข้าสู่ระบบทันที</span>
              </button>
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

