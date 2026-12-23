import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Save,
  Copy,
  Check,
  RefreshCw,
  Clock,
  Users,
  ShieldCheck,
  Sparkles,
  KeyRound,
  Link2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLeave } from '../../context/LeaveContext';
import ThaiDatePicker from '../ThaiDatePicker';
import { getTodayThaiISO, THAI_MONTHS_FULL } from '../../utils/thaiDate';

const SEND_TIME_OPTIONS = [
  '07:00', '07:30', '08:00', '08:30', '09:00',
  '09:30', '10:00', '10:30', '11:00', '11:30',
];

const THAI_DAYS_FULL = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];

const LOCAL_LEAVE_TYPE_ORDER = [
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

function stripThaiPrefixLocal(name) {
  const prefixes = [
    'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.', 'นางสาว', 'น.ส.', 'ร้อยเอก', 'ร้อยโท', 'ร้อยตรี',
    'พันเอก', 'พันโท', 'พันตรี', 'พล.ต.ต.', 'พ.ต.อ.', 'พ.ต.ท.', 'พ.ต.ต.',
    'ร.ต.อ.', 'ร.ต.ท.', 'ร.ต.ต.', 'จ.ส.อ.', 'ส.ต.อ.', 'นาง', 'นาย', 'ดร.', 'ศ.', 'รศ.', 'ผศ.',
  ];
  let s = String(name || '').trim();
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
  return s.replace(/\s+/g, ' ').trim() || 'ไม่ระบุชื่อ';
}

function classifyLeaveTypeLocal(req) {
  const tk = String(req?.typeKey || '').toLowerCase();
  const t = String(req?.type || '').replace(/พักร้อน/g, 'พักผ่อน');
  const reason = String(req?.reason || '');
  if (tk === 'vacation' || t.includes('พักผ่อน')) return LOCAL_LEAVE_TYPE_ORDER[0];
  if (tk === 'sick' || t.includes('ป่วย')) return LOCAL_LEAVE_TYPE_ORDER[1];
  if (tk === 'personal' || t.includes('กิจ')) return LOCAL_LEAVE_TYPE_ORDER[2];
  if (tk === 'paternity' || t.includes('ภริยา')) return LOCAL_LEAVE_TYPE_ORDER[4];
  if (tk === 'maternity' || t.includes('คลอด')) return LOCAL_LEAVE_TYPE_ORDER[3];
  if (tk === 'hajj' || (tk === 'ordination' && reason.includes('ฮัจย์')) || (t.includes('ฮัจย์') && !t.includes('อุปสมบท'))) {
    return LOCAL_LEAVE_TYPE_ORDER[6];
  }
  if (tk === 'ordination' || t.includes('อุปสมบท')) return LOCAL_LEAVE_TYPE_ORDER[5];
  if (tk === 'military' || t.includes('ตรวจเลือก') || t.includes('เตรียมพล')) return LOCAL_LEAVE_TYPE_ORDER[7];
  if (tk === 'study' || t.includes('ศึกษา')) return LOCAL_LEAVE_TYPE_ORDER[8];
  if (tk === 'international' || t.includes('ระหว่างประเทศ')) return LOCAL_LEAVE_TYPE_ORDER[9];
  if (tk === 'spouse' || t.includes('คู่สมรส')) return LOCAL_LEAVE_TYPE_ORDER[10];
  if (tk === 'rehab' || t.includes('ฟื้นฟู')) return LOCAL_LEAVE_TYPE_ORDER[11];
  return { key: tk || 'other', label: t || 'ลาอื่นๆ', icon: '📄' };
}

function buildLocalDailySummaryPreview(leaveRequests, targetIso, onlyApproved) {
  const m = String(targetIso || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let dateHeading = targetIso;
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const d = parseInt(m[3], 10);
    const dt = new Date(y, mo, d);
    dateHeading = `${THAI_DAYS_FULL[dt.getDay()]}ที่ ${d} ${THAI_MONTHS_FULL[mo]} ${y + 543}`;
  }

  const groupsMap = new Map();
  const uniquePeople = new Set();

  (leaveRequests || []).forEach((r) => {
    if (!r || !r.startDate) return;
    const s = String(r.startDate).slice(0, 10);
    const e = String(r.endDate || r.startDate).slice(0, 10);
    if (s > targetIso || e < targetIso) return;

    const st = String(r.status || '').trim();
    if (st === 'ไม่อนุมัติ' || st === 'ยกเลิกวันลา' || st === 'ยกเลิกการลา') return;
    if (onlyApproved && st !== 'อนุมัติ') return;

    if (r.cancelStatus === 'approved' && Array.isArray(r.cancelDates) && r.cancelDates.includes(targetIso)) {
      return;
    }

    const meta = classifyLeaveTypeLocal(r);
    const realName = stripThaiPrefixLocal(r.employeeName);
    const personKey = String(r.userId || r.employeeId || realName);

    if (!groupsMap.has(meta.key)) {
      groupsMap.set(meta.key, { ...meta, people: [], seen: new Set() });
    }
    const grp = groupsMap.get(meta.key);
    if (!grp.seen.has(personKey)) {
      grp.seen.add(personKey);
      grp.people.push({ name: realName, isHalfDay: Number(r.days) === 0.5 });
      uniquePeople.add(personKey);
    }
  });

  const orderIdx = new Map(LOCAL_LEAVE_TYPE_ORDER.map((t, i) => [t.key, i]));
  const groups = Array.from(groupsMap.values())
    .sort((a, b) => (orderIdx.get(a.key) ?? 99) - (orderIdx.get(b.key) ?? 99))
    .map(({ seen, ...rest }) => rest);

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
    lines.push(`รวมผู้ลาทั้งหมด ${uniquePeople.size} คน`);
    groups.forEach((grp) => {
      lines.push('');
      lines.push(`${grp.icon} ${grp.label} (${grp.people.length} คน)`);
      grp.people.forEach((p, idx) => {
        lines.push(`${idx + 1}. ${p.name}${p.isHalfDay ? ' (ครึ่งวัน)' : ''}`);
      });
    });
  }
  lines.push('────────────────');
  lines.push('ระบบจัดการวันลา SmartLeave');

  return {
    date: targetIso,
    dateHeading,
    totalPeople: uniquePeople.size,
    groups,
    message: lines.join('\n'),
  };
}

export default function LineOaSettingsView() {
  const { leaveRequests, showToast } = useLeave();
  const [previewDate, setPreviewDate] = useState(() => getTodayThaiISO());

  // Config state
  const [channelAccessToken, setChannelAccessToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [tokenPreview, setTokenPreview] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [sendTime, setSendTime] = useState('08:30');
  const [onlyApproved, setOnlyApproved] = useState(false);
  const [skipWeekendsAndHolidays, setSkipWeekendsAndHolidays] = useState(true);
  const [skipIfEmpty, setSkipIfEmpty] = useState(false);
  const [detectedGroups, setDetectedGroups] = useState([]);
  const [lastSentAt, setLastSentAt] = useState('');
  const [lastStatus, setLastStatus] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [serverPreview, setServerPreview] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const webhookUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/api/line/webhook';
    return `${window.location.origin}/api/line/webhook`;
  }, []);

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      const res = await api.getLineConfig();
      if (res?.success && res.config) {
        const c = res.config;
        setHasToken(Boolean(c.hasToken));
        setTokenPreview(c.tokenPreview || '');
        setGroupId(c.groupId || '');
        setEnabled(Boolean(c.enabled));
        setSendTime(c.sendTime || '08:30');
        setOnlyApproved(Boolean(c.onlyApproved));
        setSkipWeekendsAndHolidays(c.skipWeekendsAndHolidays !== false);
        setSkipIfEmpty(Boolean(c.skipIfEmpty));
        setDetectedGroups(Array.isArray(c.detectedGroups) ? c.detectedGroups : []);
        setLastSentAt(c.lastSentAt || '');
        setLastStatus(c.lastStatus || '');
      }
    } catch (err) {
      // fallback in offline local mode
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPreview = async (dateVal = previewDate, approvedFlag = onlyApproved) => {
    setIsLoadingPreview(true);
    try {
      const res = await api.getLineDailySummaryPreview(dateVal, approvedFlag);
      if (res?.success && res.message) {
        setServerPreview(res);
      } else {
        setServerPreview(null);
      }
    } catch {
      setServerPreview(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  useEffect(() => {
    fetchPreview(previewDate, onlyApproved);
  }, [previewDate, onlyApproved]);

  const localFallbackPreview = useMemo(
    () => buildLocalDailySummaryPreview(leaveRequests, previewDate, onlyApproved),
    [leaveRequests, previewDate, onlyApproved]
  );

  const activePreview = serverPreview || localFallbackPreview;

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        groupId: groupId.trim(),
        enabled,
        sendTime,
        onlyApproved,
        skipWeekendsAndHolidays,
        skipIfEmpty,
      };
      if (channelAccessToken.trim()) {
        payload.channelAccessToken = channelAccessToken.trim();
      }
      const res = await api.saveLineConfig(payload);
      if (res?.success) {
        setChannelAccessToken('');
        await fetchConfig();
        showToast?.('บันทึกการตั้งค่ากลุ่ม LINE OA เรียบร้อยแล้ว', 'success');
      } else {
        showToast?.(res?.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast?.('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อบันทึกได้: ' + err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendNow = async () => {
    if (!groupId.trim()) {
      showToast?.('กรุณาระบุ LINE Group ID ก่อนส่งข้อความ', 'warning');
      return;
    }
    setIsSending(true);
    try {
      // บันทึก token ใหม่ก่อนหากเพิ่งพิมพ์เข้ามา
      if (channelAccessToken.trim()) {
        await api.saveLineConfig({
          channelAccessToken: channelAccessToken.trim(),
          groupId: groupId.trim(),
          enabled,
          sendTime,
          onlyApproved,
          skipWeekendsAndHolidays,
          skipIfEmpty,
        });
        setChannelAccessToken('');
      }
      const res = await api.sendLineDailySummary({
        date: previewDate,
        groupId: groupId.trim(),
        onlyApproved,
      });
      if (res?.success) {
        showToast?.(res.message || 'ส่งสรุปผู้ลางานเข้ากลุ่ม LINE สำเร็จแล้ว', 'success');
        await fetchConfig();
      } else {
        showToast?.(res?.message || 'ส่งข้อความไม่สำเร็จ', 'error');
      }
    } catch (err) {
      showToast?.('ส่งเข้ากลุ่ม LINE ไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleSelectDetectedGroup = (gid) => {
    const existing = groupId
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(gid)) {
      setGroupId(existing.length > 0 ? `${existing.join(', ')}, ${gid}` : gid);
    }
    showToast?.('เพิ่ม Group ID ลงในช่องเรียบร้อยแล้ว (กดบันทึกเพื่อยืนยัน)', 'info');
  };

  const copyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      showToast?.('ไม่สามารถคัดลอกได้', 'warning');
    }
  };

  return (
    <div className="space-y-5 font-prompt pb-10">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#06C755]/10 border border-[#06C755]/30 flex items-center justify-center shrink-0">
            <MessageSquare className="w-6 h-6 text-[#06C755]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">
                แจ้งเตือนสรุปรายวันเข้ากลุ่ม LINE OA
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {enabled ? `เปิดส่งอัตโนมัติ ${sendTime} น.` : 'ปิดส่งอัตโนมัติ'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              ส่งรายชื่อผู้ลางานประจำวันเข้ากลุ่ม LINE OA โดยแสดง <strong>ชื่อจริง (ไม่ใส่คำนำหน้า)</strong> และ <strong>แยกตามประเภทการลา</strong> อัตโนมัติทุกวัน
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchConfig();
            fetchPreview(previewDate, onlyApproved);
          }}
          disabled={isLoading || isLoadingPreview}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading || isLoadingPreview ? 'animate-spin' : ''}`} />
          <span>รีเฟรชข้อมูล</span>
        </button>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Configuration Form */}
        <form
          onSubmit={handleSaveConfig}
          className="xl:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div className="flex items-center space-x-2">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <h2 className="font-bold text-slate-800 text-base">ตั้งค่าการเชื่อมต่อ LINE Messaging API</h2>
            </div>
            {lastSentAt && (
              <span className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                ส่งล่าสุด: {lastSentAt}
              </span>
            )}
          </div>

          {lastStatus && (
            <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">สถานะล่าสุด: </span>
                <span>{lastStatus}</span>
              </div>
            </div>
          )}

          {/* Auto-send Toggle + Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/70">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-slate-800">ส่งสรุปรายวันอัตโนมัติ</div>
                <div className="text-[11px] text-slate-500">รันอัตโนมัติผ่าน Cloudflare Cron</div>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
            </label>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                <span>เวลาส่งประจำวัน (เวลาไทย)</span>
              </label>
              <select
                value={sendTime}
                onChange={(e) => setSendTime(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              >
                {SEND_TIME_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t} น.
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Channel Access Token */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs sm:text-sm font-semibold text-slate-700">
                Channel Access Token (Long-lived)
              </label>
              {hasToken && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <ShieldCheck className="w-3 h-3" />
                  <span>ตั้งค่าแล้ว ({tokenPreview})</span>
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={channelAccessToken}
                onChange={(e) => setChannelAccessToken(e.target.value)}
                placeholder={
                  hasToken
                    ? 'เว้นว่างไว้หากต้องการใช้ Token เดิม หรือวาง Token ใหม่เพื่อเปลี่ยน'
                    : 'วาง Channel Access Token จาก LINE Developers Console...'
                }
                className="w-full pl-3.5 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Group ID */}
          <div>
            <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
              LINE Group ID ปลายทาง <span className="text-slate-400 font-normal">(รองรับหลายกลุ่ม คั่นด้วยเครื่องหมาย ,)</span>
            </label>
            <input
              type="text"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              placeholder="เช่น C1234567890abcdef1234567890abcdef"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
            />
          </div>

          {/* Auto-detected Groups from Webhook */}
          {detectedGroups.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                <span>กลุ่ม LINE ที่ตรวจพบอัตโนมัติ ({detectedGroups.length} กลุ่ม)</span>
              </div>
              <div className="space-y-1.5">
                {detectedGroups.map((g) => (
                  <div
                    key={g.groupId}
                    className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-emerald-100 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 truncate">{g.groupName || 'กลุ่ม LINE'}</div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">{g.groupId}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectDetectedGroup(g.groupId)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] shrink-0"
                    >
                      ใช้กลุ่มนี้
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Webhook URL Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Link2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Webhook URL (นำไปใส่ใน LINE Developers Console เพื่อดึง Group ID อัตโนมัติ)</span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText(webhookUrl, setCopiedWebhook)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold shrink-0"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWebhook ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
              </button>
            </div>
          </div>

          {/* Filter Options */}
          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyApproved}
                onChange={(e) => setOnlyApproved(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>แสดงเฉพาะคำขอลาที่ <strong>อนุมัติแล้ว</strong> เท่านั้น (ไม่รวมรายการรอตรวจสอบ)</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={skipWeekendsAndHolidays}
                onChange={(e) => setSkipWeekendsAndHolidays(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>เว้นการส่งอัตโนมัติในวันเสาร์-อาทิตย์ และวันหยุดที่ผู้ดูแลระบบกำหนด</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={skipIfEmpty}
                onChange={(e) => setSkipIfEmpty(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>ไม่ต้องส่งข้อความอัตโนมัติหากวันนั้นไม่มีผู้ลางาน</span>
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2F855A] hover:bg-[#256F4A] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
            </button>
          </div>
        </form>

        {/* Right: Live LINE Chat Preview & Manual Send */}
        <div className="xl:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-[#06C755]" />
              <h2 className="font-bold text-slate-800 text-base">ตัวอย่างข้อความสรุปรายวัน</h2>
            </div>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              ผู้ลา {activePreview.totalPeople} คน
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              เลือกวันที่ต้องการดูตัวอย่าง / ส่งสรุป
            </label>
            <ThaiDatePicker
              value={previewDate}
              disableHolidays={false}
              onChange={(val) => val && setPreviewDate(val)}
            />
          </div>

          {/* LINE Chat Bubble Preview */}
          <div className="rounded-2xl bg-[#7494C0]/25 border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-[#06C755] text-white flex items-center justify-center text-xs font-bold shadow-xs">
                SL
              </div>
              <span className="text-xs font-bold text-slate-700">SmartLeave LINE OA</span>
            </div>
            <div className="bg-white rounded-2xl rounded-tl-sm p-4 shadow-xs border border-slate-100">
              <pre className="whitespace-pre-wrap font-prompt text-xs sm:text-[13px] leading-relaxed text-slate-800">
                {activePreview.message}
              </pre>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => copyText(activePreview.message, setCopiedMessage)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              {copiedMessage ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copiedMessage ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}</span>
            </button>

            <button
              type="button"
              onClick={handleSendNow}
              disabled={isSending}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#06C755] hover:bg-[#05b04b] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isSending ? 'กำลังส่ง...' : 'ส่งเข้ากลุ่ม LINE ทันที'}</span>
            </button>
          </div>

          {!hasToken && !channelAccessToken.trim() && (
            <div className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>กรุณาใส่ Channel Access Token และ Group ID ด้านซ้ายก่อนกดส่งเข้ากลุ่ม LINE</span>
            </div>
          )}
        </div>
      </div>

      {/* Quick Setup Guide */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
        <h3 className="font-bold text-slate-800 text-sm sm:text-base mb-3">
          ขั้นตอนเชื่อมต่อ Group LINE OA (ทำครั้งเดียว)
        </h3>
        <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600">
          <li className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">1. สร้าง LINE OA</span>
            <p className="leading-relaxed">เปิด Messaging API ใน LINE Developers Console แล้วคัดลอก <strong>Channel Access Token</strong> มาวางด้านบน</p>
          </li>
          <li className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">2. ตั้ง Webhook &amp; เปิดเข้ากลุ่ม</span>
            <p className="leading-relaxed">นำ <strong>Webhook URL</strong> ด้านบนไปวาง เปิด <strong>Use webhook</strong> และเปิดอนุญาตให้บอทเข้าร่วมกลุ่ม (Allow bot to join group chats)</p>
          </li>
          <li className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">3. เชิญบอทเข้ากลุ่ม</span>
            <p className="leading-relaxed">เชิญ LINE OA เข้ากลุ่มสำนักงาน หรือพิมพ์ <strong>groupid</strong> ในกลุ่ม แล้วกดเลือกกลุ่มที่ระบบตรวจพบด้านบน</p>
          </li>
          <li className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">4. เปิดส่งอัตโนมัติ</span>
            <p className="leading-relaxed">เปิดส่งอัตโนมัติและกดบันทึก หรือพิมพ์ <strong>สรุปวันลา</strong> ในกลุ่ม LINE เพื่อให้บอทตอบสรุปประจำวันทันที</p>
          </li>
        </ol>
      </div>
    </div>
  );
}
