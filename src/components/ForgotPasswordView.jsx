import React, { useState, useEffect, useRef } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useLeave } from '../context/LeaveContext';
import DinoMascot from './DinoMascot';
import ValidationAlertModal from './ValidationAlertModal';

export default function ForgotPasswordView({ onSwitchToLogin }) {
  const { resetPassword, sendPasswordResetOtp, verifyPasswordResetOtp } = useLeave();

  // Form states
  const [email, setEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpSent, setOtpSent] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [countdown, setCountdown] = useState(0);

  // Flow step: 'verify-otp' | 'reset-password' | 'done'
  const [step, setStep] = useState('verify-otp');

  // Password reset states
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [validationAlert, setValidationAlert] = useState({
    isOpen: false,
    title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    message: '',
    items: [],
  });
  const [isVerifying, setIsVerifying] = useState(false);

  // Refs for 6-digit OTP inputs
  const otpInputsRef = useRef([]);

  // Countdown timer for resending OTP
  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setTimeout(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearTimeout(timer);
  }, [countdown]);

  // Handle Send OTP via Resend
  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setError('');

    const emailTrim = email.trim();
    if (!emailTrim) {
      const msg = 'กรุณากรอกอีเมลที่ลงทะเบียนไว้';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'กรุณากรอกข้อมูลให้ครบถ้วน', message: '', items: ['อีเมลที่ลงทะเบียนไว้'] });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailTrim)) {
      const msg = 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รูปแบบอีเมลไม่ถูกต้อง', message: msg, items: [] });
      return;
    }

    setIsSendingOtp(true);
    try {
      const res = await sendPasswordResetOtp(emailTrim);
      if (res && res.success) {
        setOtpSent(true);
        setCountdown(60);
        setOtpDigits(['', '', '', '', '', '']);

        // Focus first OTP input box
        setTimeout(() => {
          if (otpInputsRef.current[0]) {
            otpInputsRef.current[0].focus();
          }
        }, 100);
      } else {
        setError(res?.message || 'ไม่สามารถส่งรหัส OTP ได้ กรุณาลองใหม่อีกครั้ง');
      }
    } catch (err) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการส่ง OTP');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // Handle single digit input
  const handleDigitChange = (index, value) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = digit;
    setOtpDigits(newDigits);
    setError('');

    // If entered a digit, auto-focus next box
    if (digit && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  // Handle backspace navigation
  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  // Handle paste in OTP inputs
  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      newDigits[i] = pasted[i];
    }
    setOtpDigits(newDigits);
    setError('');

    // Focus next empty or the last box
    const nextIdx = Math.min(pasted.length, 5);
    otpInputsRef.current[nextIdx]?.focus();
  };

  // Handle Confirm OTP verification
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');

    const enteredOtp = otpDigits.join('').replace(/\D/g, '').trim();
    const missingItems = [];
    if (!email.trim()) missingItems.push('อีเมลที่ลงทะเบียนไว้');
    if (otpSent && enteredOtp.length < 6) missingItems.push('รหัส OTP ให้ครบทั้ง 6 หลัก');

    if (missingItems.length > 0) {
      const msg = missingItems.length === 1 ? `กรุณากรอก${missingItems[0]}` : 'กรุณากรอกข้อมูลให้ครบถ้วน';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'กรุณากรอกข้อมูลให้ครบถ้วน', message: '', items: missingItems });
      return;
    }

    if (!otpSent) {
      const msg = 'กรุณากดปุ่ม "ส่งรหัส OTP" เพื่อรับรหัสยืนยันทางอีเมลก่อน';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'กรุณาส่งรหัส OTP ก่อน', message: msg, items: [] });
      return;
    }

    setIsVerifying(true);
    try {
      const res = await verifyPasswordResetOtp(email.trim(), enteredOtp);
      if (res && res.success) {
        setStep('reset-password');
      } else {
        setError(res?.message || 'รหัส OTP ไม่ถูกต้อง กรุณาตรวจสอบหรือขอรหัสใหม่');
      }
    } catch (err) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการตรวจสอบรหัส OTP');
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Set New Password
  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const missingItems = [];
    if (!newPassword) missingItems.push('รหัสผ่านใหม่');
    if (!confirmPassword) missingItems.push('ยืนยันรหัสผ่านใหม่');
    if (missingItems.length > 0) {
      const msg = missingItems.length === 1 ? `กรุณากรอก${missingItems[0]}` : 'กรุณากรอกรหัสผ่านใหม่และยืนยันรหัสผ่านให้ครบถ้วน';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'กรุณากรอกข้อมูลให้ครบถ้วน', message: '', items: missingItems });
      return;
    }

    if (newPassword.length < 8) {
      const msg = 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รหัสผ่านไม่ถูกต้อง', message: msg, items: [] });
      return;
    }

    if (newPassword !== confirmPassword) {
      const msg = 'รหัสผ่านใหม่และการยืนยันรหัสผ่านไม่ตรงกัน';
      setError(msg);
      setValidationAlert({ isOpen: true, title: 'รหัสผ่านไม่ตรงกัน', message: msg, items: [] });
      return;
    }

    setIsVerifying(true);
    try {
      const enteredOtp = otpDigits.join('').replace(/\D/g, '').trim();
      const success = await resetPassword(email.trim(), newPassword.trim(), enteredOtp);
      if (success) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
        });
        setStep('done');
      } else {
        setError('ไม่สามารถตั้งรหัสผ่านใหม่ได้ กรุณาตรวจสอบรหัส OTP หรือขอยื่นเรื่องใหม่');
      }
    } catch (err) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการบันทึกรหัสผ่านใหม่');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center p-3 sm:p-6 lg:p-8 relative overflow-hidden font-prompt">
      {/* Decorative background glow & shapes */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-200/40 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-96 h-96 bg-teal-200/30 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

      {/* Main Container Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
        {/* Left Side: Brand Visual & Security Guidelines (5 of 12 cols) */}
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
                กู้คืนรหัสผ่านด้วยระบบยืนยันตัวตน OTP
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/75 leading-relaxed">
                ระบบความปลอดภัยขั้นสูง ปกป้องข้อมูลส่วนบุคคลของเจ้าหน้าที่และข้าราชการด้วยรหัสยืนยันผ่านอีเมล
              </p>
            </div>
          </div>

          {/* Security Features Info Box */}
          <div className="relative z-10 my-8 space-y-3.5">
            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">รหัสยืนยัน OTP 6 หลัก</p>
                <p className="text-emerald-200/70 text-[11px]">ส่งตรงถึงกล่องจดหมายอีเมลของคุณทันที</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center flex-shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">รหัสผ่านใหม่ที่ปลอดภัย</p>
                <p className="text-emerald-200/70 text-[11px]">กำหนดความยาวอย่างน้อย 8 ตัวอักษร</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-white/10 backdrop-blur-sm p-3 rounded-2xl border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-lime-400/20 text-lime-300 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">เข้าสู่ระบบได้ทันที</p>
                <p className="text-emerald-200/70 text-[11px]">เมื่อตั้งรหัสผ่านใหม่เรียบร้อยแล้ว</p>
              </div>
            </div>
          </div>

          {/* Bottom Copyright */}
          <div className="relative z-10 pt-4 border-t border-emerald-800/40 text-[11px] text-emerald-300/60 flex items-center justify-between">
            <span>© พ.ศ. 2569 SmartLeave</span>
            <span>เวอร์ชัน 1.0.0</span>
          </div>
        </div>

        {/* Right Side: Forgot Password & OTP Form (7 of 12 cols) */}
        <div className="lg:col-span-7 p-5 sm:p-10 lg:p-12 flex flex-col justify-between">
          <div>
            {/* Mobile Brand Header */}
            <div className="flex lg:hidden items-center space-x-3 mb-4 pb-3 border-b border-slate-100">
              <div className="w-10 h-10 rounded-full p-1 bg-emerald-50 border border-emerald-200 shadow-xs flex items-center justify-center flex-shrink-0">
                <img
                  src="/logo.png"
                  alt="สำนักงานสหกรณ์จังหวัดขอนแก่น"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-base font-bold text-[#1E5638] font-prompt leading-tight">SmartLeave</h1>
                <p className="text-[11px] text-slate-500 font-medium">สำนักงานสหกรณ์จังหวัดขอนแก่น</p>
              </div>
            </div>

            {/* Top Navigation & Back Button */}
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-500 hover:text-emerald-700 transition-colors group"
              >
                <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                <span>กลับไปหน้าเข้าสู่ระบบ</span>
              </button>
              <span className="text-[11px] text-slate-400">
                {step === 'verify-otp' ? 'ขั้นตอนที่ 1 จาก 2' : step === 'reset-password' ? 'ขั้นตอนที่ 2 จาก 2' : 'เสร็จสมบูรณ์'}
              </span>
            </div>

            {/* Error Message Alert with Dino Mascot */}
            {error && (
              <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-2xl text-red-600 flex items-center space-x-3 text-xs animate-in fade-in duration-200">
                <DinoMascot pose="error" size={48} className="flex-shrink-0" />
                <div className="flex-1">
                  <span className="font-medium">{error}</span>
                  {(error.includes('GOOGLE_SCRIPT_URL') || error.includes('RESEND_API_KEY')) && (
                    <p className="mt-1.5 text-[11px] text-red-700/80 leading-relaxed bg-red-100/50 p-2 rounded-xl border border-red-200/50">
                      💡 <strong>วิธีตั้งค่า Google Apps Script Web App URL:</strong> นำ Web App URL (เช่น <code>https://script.google.com/macros/s/.../exec</code>) ไปเพิ่มใน <strong>Cloudflare Dashboard &gt; Workers &amp; Pages &gt; smartleave &gt; Settings &gt; Variables and Secrets</strong> เป็นตัวแปรชื่อ <code>GOOGLE_SCRIPT_URL</code> หรือส่ง URL ให้ระบบบันทึกเพื่อเปิดใช้งานการส่ง OTP ฟรีถึงทุกอีเมลได้ทันทีครับ
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 1: Enter Email + Send OTP + Enter OTP + Confirm Button */}
            {step === 'verify-otp' && (
              <div className="space-y-6">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-100">
                    🔐 กู้คืนรหัสผ่านความปลอดภัยสูง
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mt-2 font-prompt">
                    ลืมรหัสผ่าน (Forgot Password)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    กรอกอีเมลของคุณเพื่อรับรหัสยืนยัน OTP สำหรับใช้ตั้งรหัสผ่านใหม่
                  </p>
                </div>

                <form noValidate onSubmit={handleVerifyOtp} className="space-y-5">
                  {/* 1. Email Input + Send OTP Button */}
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      อีเมลของคุณ (Email Address) <span className="text-red-500">*</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          id="forgot-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setError('');
                          }}
                          placeholder="เช่น yourname@smartleave.com"
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                        />
                      </div>

                      {/* Send OTP Button */}
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        disabled={isSendingOtp || countdown > 0}
                        className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center space-x-1.5 transition-all shadow-xs flex-shrink-0 ${countdown > 0
                          ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-700/20 hover:shadow-md'
                          }`}
                      >
                        {isSendingOtp ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>กำลังส่ง...</span>
                          </>
                        ) : countdown > 0 ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />
                            <span>ส่งอีกครั้ง ({countdown}s)</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>{otpSent ? 'ส่ง OTP อีกครั้ง' : 'ส่งรหัส OTP'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Resend OTP Email Notification Banner */}
                  {otpSent && (
                    <div className="p-4 bg-emerald-50/90 border border-emerald-200/90 rounded-2xl space-y-1.5 animate-in fade-in duration-300">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-900">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>ส่งรหัส OTP ไปยังอีเมลสำเร็จแล้ว!</span>
                        </div>
                        <span className="text-[11px] text-emerald-700 font-medium bg-emerald-100/90 px-2.5 py-0.5 rounded-full">
                          มีอายุ 5 นาที
                        </span>
                      </div>
                      <p className="text-[11.5px] text-emerald-800/90 leading-relaxed">
                        ระบบได้จัดส่งรหัสยืนยัน 6 หลักไปยัง <strong className="text-emerald-950 font-semibold">{email}</strong> เรียบร้อยแล้ว โปรดตรวจสอบกล่องข้อความหรือโฟลเดอร์ Junk/Spam
                      </p>
                    </div>
                  )}

                  {/* 2. OTP Input Box (6 Digits) */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label htmlFor="forgot-otp-0" className="block text-xs font-semibold text-slate-700">
                        กรอกรหัสยืนยัน OTP (6 หลัก) <span className="text-red-500">*</span>
                      </label>
                      {otpSent && countdown === 0 && (
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                        >
                          ไม่ได้รับรหัส? ขอรหัสใหม่
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 sm:gap-2.5" onPaste={handlePaste}>
                      {otpDigits.map((digit, index) => (
                        <input
                          key={index}
                          id={`forgot-otp-${index}`}
                          name={`otp-${index}`}
                          aria-label={`รหัส OTP หลักที่ ${index + 1}`}
                          autoComplete={index === 0 ? 'one-time-code' : 'off'}
                          ref={(el) => (otpInputsRef.current[index] = el)}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleDigitChange(index, e.target.value)}
                          onKeyDown={(e) => handleKeyDown(index, e)}
                          className={`w-10 h-12 sm:w-12 sm:h-14 text-center text-xl sm:text-2xl font-bold font-mono rounded-2xl border transition-all outline-none ${digit
                            ? 'border-emerald-600 bg-emerald-50/50 text-emerald-900 ring-2 ring-emerald-500/20'
                            : 'border-slate-200 bg-slate-50 text-slate-800 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
                            }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      {otpSent
                        ? `กรอกรหัส 6 หลักที่ได้รับทางอีเมล ${email}`
                        : 'กรุณากดปุ่ม "ส่งรหัส OTP" เพื่อรับรหัสยืนยัน'}
                    </p>
                  </div>

                  {/* 3. Confirm Button */}
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="w-full mt-4 py-3 px-4 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-950/10 hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70 group"
                  >
                    {isVerifying ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>กดยืนยันรหัส OTP</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            {/* STEP 2: Set New Password */}
            {step === 'reset-password' && (
              <div className="space-y-6 animate-in fade-in duration-300">
                <div>
                  <span className="inline-flex items-center space-x-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>ยืนยันรหัส OTP สำเร็จแล้ว</span>
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mt-2 font-prompt">
                    ตั้งรหัสผ่านใหม่ (Set New Password)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    สำหรับบัญชี: <span className="font-semibold text-slate-800">{email}</span>
                  </p>
                </div>

                <form noValidate onSubmit={handleResetPasswordSubmit} className="space-y-4">
                  {/* New Password */}
                  <div>
                    <label htmlFor="forgot-new-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      รหัสผ่านใหม่ (New Password) <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        id="forgot-new-password"
                        name="newPassword"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          setError('');
                        }}
                        placeholder="ความยาวอย่างน้อย 8 ตัวอักษร"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm New Password */}
                  <div>
                    <label htmlFor="forgot-confirm-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ยืนยันรหัสผ่านใหม่อีกครั้ง (Confirm Password) <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        id="forgot-confirm-password"
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setError('');
                        }}
                        placeholder="พิมพ์รหัสผ่านใหม่อีกครั้ง"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="w-full mt-4 py-3 px-4 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-950/10 hover:shadow-lg transition-all flex items-center justify-center space-x-2 disabled:opacity-70 group"
                  >
                    {isVerifying ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>บันทึกและตั้งรหัสผ่านใหม่</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            {/* STEP 3: Done Screen */}
            {step === 'done' && (
              <div className="py-6 text-center space-y-4 animate-in fade-in zoom-in-95 duration-300 flex flex-col items-center">
                <DinoMascot
                  pose="success"
                  size={140}
                  bubbleText="ยินดีด้วยครับ! รีเซ็ตรหัสผ่านใหม่สำเร็จแล้ว"
                />
                <div>
                  <h3 className="text-2xl font-bold text-slate-800 font-prompt">
                    รีเซ็ตรหัสผ่านสำเร็จเรียบร้อย!
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 mt-2 max-w-sm mx-auto">
                    รหัสผ่านใหม่ของคุณได้รับการอัปเดตเรียบร้อยแล้ว สามารถเข้าสู่ระบบด้วยรหัสผ่านใหม่ได้ทันที
                  </p>
                </div>

                <div className="pt-4">
                  <button
                    type="button"
                    onClick={onSwitchToLogin}
                    className="w-full py-3 px-4 bg-[#2F855A] hover:bg-[#256F4A] text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-950/10 hover:shadow-lg transition-all flex items-center justify-center space-x-2"
                  >
                    <span>เข้าสู่ระบบด้วยรหัสผ่านใหม่</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Switch to Register link */}
          <div className="mt-6 pt-4 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-600">
              จำรหัสผ่านได้แล้ว?{' '}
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
      </div>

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
