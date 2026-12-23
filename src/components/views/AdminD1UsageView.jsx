import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Database,
  HardDrive,
  RefreshCw,
  Settings,
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Layers,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  X,
  Eye,
  EyeOff,
  Save,
  ShieldCheck,
  Cloud,
  Server,
  Clock,
  BarChart3,
  Table2,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLeave } from '../../context/LeaveContext';

function formatNumber(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

function formatCompactNumber(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || n === 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(n >= 10_000_000_000 ? 1 : 2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(n));
}

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function calcPercent(used, limit) {
  const u = Number(used || 0);
  const l = Number(limit || 0);
  if (!Number.isFinite(u) || !Number.isFinite(l) || l <= 0) return 0;
  return Math.max(0, (u / l) * 100);
}

function formatPercent(pct) {
  const n = Number(pct || 0);
  if (!Number.isFinite(n) || n <= 0) return '0%';
  if (n < 0.01) return '<0.01%';
  if (n < 1) return `${n.toFixed(2)}%`;
  if (n < 10) return `${n.toFixed(1)}%`;
  return `${Math.round(n)}%`;
}

function getQuotaStatus(pct) {
  if (pct >= 90) {
    return {
      key: 'critical',
      label: 'ใกล้เต็ม',
      barColor: 'bg-rose-500',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      textClass: 'text-rose-700',
      Icon: AlertCircle,
    };
  }
  if (pct >= 70) {
    return {
      key: 'warning',
      label: 'เฝ้าระวัง',
      barColor: 'bg-amber-500',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      textClass: 'text-amber-700',
      Icon: AlertTriangle,
    };
  }
  return {
    key: 'ok',
    label: 'ปกติ',
    barColor: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    textClass: 'text-emerald-700',
    Icon: CheckCircle2,
  };
}

function formatThaiTimestamp(iso) {
  if (!iso) return '-';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '-';
    return dt.toLocaleString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

const CHART_METRICS = [
  { key: 'rowsRead', label: 'แถวที่อ่าน', color: 'bg-emerald-500 hover:bg-emerald-600', dot: 'bg-emerald-500' },
  { key: 'rowsWritten', label: 'แถวที่เขียน', color: 'bg-amber-500 hover:bg-amber-600', dot: 'bg-amber-500' },
  { key: 'queries', label: 'จำนวนคิวรี', color: 'bg-sky-500 hover:bg-sky-600', dot: 'bg-sky-500' },
  { key: 'dbSizeBytes', label: 'ขนาด DB', color: 'bg-violet-500 hover:bg-violet-600', dot: 'bg-violet-500' },
];

export default function AdminD1UsageView() {
  const { showToast } = useLeave();

  const [period, setPeriod] = useState('daily'); // 'daily' | 'weekly' | 'monthly'
  const [dailyDays, setDailyDays] = useState(14); // 7 | 14 | 30
  const [sourcePreference, setSourcePreference] = useState('auto'); // 'auto' | 'local'
  const [chartMetric, setChartMetric] = useState('rowsRead');
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isEndpointMissing, setIsEndpointMissing] = useState(false);

  // Settings Modal state
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [cfgPlan, setCfgPlan] = useState('free');
  const [cfgAccountId, setCfgAccountId] = useState('');
  const [cfgDatabaseId, setCfgDatabaseId] = useState('');
  const [cfgApiToken, setCfgApiToken] = useState('');
  const [cfgClearToken, setCfgClearToken] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [cfgTestResult, setCfgTestResult] = useState(null);

  const fetchUsage = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');
    setIsEndpointMissing(false);
    try {
      const res = await api.getD1Usage({
        period,
        source: sourcePreference,
        days: dailyDays,
      });
      setData(res);
    } catch (err) {
      const status = err?.status;
      if (status === 404 || String(err?.message || '').includes('not found')) {
        setIsEndpointMissing(true);
        setErrorMsg('ยังไม่พบ API /api/admin/d1-usage บน Cloudflare Worker — กรุณาอัปโหลดไฟล์ worker/index.js และ deploy เวอร์ชันล่าสุด');
      } else {
        setErrorMsg(err?.message || 'ไม่สามารถดึงข้อมูลสถานะฐานข้อมูล D1 ได้');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, sourcePreference, dailyDays]);

  useEffect(() => {
    fetchUsage({ silent: Boolean(data) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, sourcePreference, dailyDays]);

  const openConfigModal = () => {
    setCfgPlan(data?.config?.plan || 'free');
    setCfgAccountId(data?.config?.accountId || '');
    setCfgDatabaseId(data?.config?.databaseId || '');
    setCfgApiToken('');
    setCfgClearToken(false);
    setShowToken(false);
    setCfgTestResult(null);
    setIsConfigOpen(true);
  };

  const handleSaveConfig = async (e, testConnection = false) => {
    if (e) e.preventDefault();
    setSavingCfg(true);
    setCfgTestResult(null);
    try {
      const payload = {
        plan: cfgPlan,
        accountId: cfgAccountId.trim(),
        databaseId: cfgDatabaseId.trim(),
        testConnection,
        ...(cfgClearToken ? { clearApiToken: true } : {}),
        ...(!cfgClearToken && cfgApiToken.trim() ? { apiToken: cfgApiToken.trim() } : {}),
      };
      const res = await api.saveD1UsageConfig(payload);
      if (res?.testResult) {
        setCfgTestResult(res.testResult);
      }
      if (showToast) {
        if (res?.testResult && !res.testResult.success) {
          showToast(`บันทึกแล้ว แต่ทดสอบเชื่อมต่อไม่ผ่าน: ${res.testResult.message}`, 'warning');
        } else {
          showToast('บันทึกการตั้งค่า Cloudflare D1 เรียบร้อยแล้ว', 'success');
        }
      }
      setCfgApiToken('');
      setCfgClearToken(false);
      await fetchUsage({ silent: true });
      if (!testConnection) {
        setIsConfigOpen(false);
      }
    } catch (err) {
      setCfgTestResult({ success: false, message: err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ' });
      if (showToast) showToast(err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const activePlan = data?.plan === 'paid' ? 'paid' : 'free';
  const limits = data?.limits || {
    label: activePlan === 'paid' ? 'Workers Paid Plan ($5/เดือน)' : 'Workers Free Plan',
    rowsReadPerDay: activePlan === 'free' ? 5_000_000 : null,
    rowsWrittenPerDay: activePlan === 'free' ? 100_000 : null,
    rowsReadPerMonth: activePlan === 'paid' ? 25_000_000_000 : null,
    rowsWrittenPerMonth: activePlan === 'paid' ? 50_000_000 : null,
    maxDbSizeBytes: activePlan === 'paid' ? 10 * 1024 * 1024 * 1024 : 500 * 1024 * 1024,
    accountStorageBytes: 5 * 1024 * 1024 * 1024,
    maxDatabases: activePlan === 'paid' ? 50_000 : 10,
    queriesPerInvocation: activePlan === 'paid' ? 1000 : 50,
    timeTravelDays: activePlan === 'paid' ? 30 : 7,
  };

  const isDailyQuotaPlan = activePlan === 'free';
  const readUsed = isDailyQuotaPlan ? (data?.today?.rowsRead || 0) : (data?.thisMonth?.rowsRead || 0);
  const readLimit = isDailyQuotaPlan ? (limits.rowsReadPerDay || 5_000_000) : (limits.rowsReadPerMonth || 25_000_000_000);
  const readPct = calcPercent(readUsed, readLimit);
  const readStatus = getQuotaStatus(readPct);

  const writeUsed = isDailyQuotaPlan ? (data?.today?.rowsWritten || 0) : (data?.thisMonth?.rowsWritten || 0);
  const writeLimit = isDailyQuotaPlan ? (limits.rowsWrittenPerDay || 100_000) : (limits.rowsWrittenPerMonth || 50_000_000);
  const writePct = calcPercent(writeUsed, writeLimit);
  const writeStatus = getQuotaStatus(writePct);

  const dbSizeBytes = data?.storage?.dbSizeBytes || 0;
  const maxDbSizeBytes = data?.storage?.maxDbSizeBytes || limits.maxDbSizeBytes;
  const storagePct = calcPercent(dbSizeBytes, maxDbSizeBytes);
  const storageStatus = getQuotaStatus(storagePct);
  const accountStoragePct = calcPercent(dbSizeBytes, data?.storage?.accountStorageBytes || limits.accountStorageBytes);

  const series = useMemo(() => (Array.isArray(data?.series) ? data.series : []), [data]);
  const tables = useMemo(() => (Array.isArray(data?.tables) ? data.tables : []), [data]);

  const getMetricValue = useCallback((item, key) => {
    if (!item) return 0;
    if (key === 'queries') return Number(item.readQueries || 0) + Number(item.writeQueries || 0);
    return Number(item[key] || 0);
  }, []);

  const formatMetricValue = useCallback((val, key) => {
    if (key === 'dbSizeBytes') return formatBytes(val);
    return formatNumber(val);
  }, []);

  const chartMax = useMemo(() => {
    let maxVal = 0;
    series.forEach((item) => {
      const v = getMetricValue(item, chartMetric);
      if (v > maxVal) maxVal = v;
    });
    return maxVal > 0 ? maxVal : 1;
  }, [series, chartMetric, getMetricValue]);

  const activeMetricMeta = CHART_METRICS.find((m) => m.key === chartMetric) || CHART_METRICS[0];
  const periodLabelThai = period === 'monthly' ? 'รายเดือน (12 เดือนล่าสุด)' : period === 'weekly' ? 'รายสัปดาห์ (12 สัปดาห์ล่าสุด)' : `รายวัน (${dailyDays} วันล่าสุด)`;
  const periodTableRows = useMemo(() => [...series].reverse(), [series]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-[#2F855A]">
              Cloudflare D1 Monitoring
            </span>
            {data && (
              <span
                className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  data.dataSource === 'cloudflare'
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {data.dataSource === 'cloudflare' ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    <span>Cloudflare Analytics API</span>
                  </>
                ) : (
                  <>
                    <Server className="w-3 h-3" />
                    <span>Built-in Worker Tracker</span>
                  </>
                )}
              </span>
            )}
            {data && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  activePlan === 'paid'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {limits.label}
              </span>
            )}
          </div>
          <h2 className="text-2xl font-bold text-slate-800 font-prompt mt-1.5 flex items-center space-x-2">
            <Database className="w-6 h-6 text-[#2F855A]" />
            <span>สถานะฐานข้อมูล D1</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            ตรวจสอบปริมาณการอ่าน–เขียน (Rows Read / Written), ขนาดพื้นที่จัดเก็บ และโควตาลิมิต Cloudflare D1 แบบรายวัน รายสัปดาห์ และรายเดือน
          </p>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {data?.isCloudflareConfigured && (
            <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 text-xs font-semibold shadow-2xs">
              <button
                type="button"
                onClick={() => setSourcePreference('auto')}
                className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  sourcePreference === 'auto' ? 'bg-[#2F855A] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Cloudflare API
              </button>
              <button
                type="button"
                onClick={() => setSourcePreference('local')}
                className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  sourcePreference === 'local' ? 'bg-[#2F855A] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                ตัวนับในระบบ
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchUsage({ silent: true })}
            disabled={refreshing || loading}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 text-xs font-semibold transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-600' : ''}`} />
            <span>รีเฟรช</span>
          </button>

          <button
            type="button"
            onClick={openConfigModal}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-[#2E6F4E] hover:bg-[#255C40] text-white text-xs font-semibold transition-colors cursor-pointer shadow-sm"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>ตั้งค่าแพ็กเกจ / API</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {errorMsg && (
        <div
          className={`rounded-2xl p-4 border flex items-start space-x-3 text-xs sm:text-sm ${
            isEndpointMissing
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {isEndpointMissing ? (
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="font-bold">{isEndpointMissing ? 'ต้องอัปเดต Backend Worker ก่อนใช้งาน' : 'เกิดข้อผิดพลาดในการโหลดข้อมูล'}</p>
            <p className="text-xs opacity-90">{errorMsg}</p>
          </div>
        </div>
      )}

      {data?.cloudflareError && (
        <div className="rounded-2xl p-3.5 bg-amber-50 border border-amber-200 text-amber-900 flex items-start space-x-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">เชื่อมต่อ Cloudflare Analytics API ไม่สำเร็จ:</span>{' '}
            <span>{data.cloudflareError} — ระบบกำลังแสดงข้อมูลจาก Built-in Worker Tracker แทนชั่วคราว</span>
          </div>
        </div>
      )}

      {data && data.dataSource === 'local' && !data.isCloudflareConfigured && (
        <div className="rounded-2xl p-3.5 bg-sky-50 border border-sky-200 text-sky-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-start space-x-2.5">
            <Info className="w-4 h-4 text-sky-600 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">กำลังใช้งานตัวนับในระบบ (Built-in Worker Tracker):</span>{' '}
              <span>
                เริ่มเก็บสถิติอัตโนมัติตั้งแต่วันนี้โดยไม่ต้องตั้งค่าเพิ่ม
                {data.trackingSince ? ` (มีข้อมูลตั้งแต่ ${data.trackingSince})` : ''} • หากต้องการดึงยอดรวมทางการย้อนหลังและรวมคิวรีที่รันนอก Worker (เช่นจากหน้าเว็บ Cloudflare Console) สามารถเชื่อมต่อ Cloudflare API เพิ่มได้
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={openConfigModal}
            className="text-sky-700 hover:text-sky-900 font-bold underline whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            ตั้งค่า Cloudflare API
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="bg-white rounded-3xl p-5 border border-slate-100 shadow-sm animate-pulse space-y-3">
              <div className="h-4 w-28 bg-slate-200 rounded-lg" />
              <div className="h-8 w-36 bg-slate-200 rounded-lg" />
              <div className="h-2 w-full bg-slate-100 rounded-full" />
              <div className="h-3 w-44 bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* 4 Quota KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: Rows Read */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    การอ่านข้อมูล (Rows Read){isDailyQuotaPlan ? ' • วันนี้' : ' • เดือนนี้'}
                  </p>
                  <p className="text-2xl font-bold text-slate-800 font-prompt mt-1">
                    {formatNumber(readUsed)}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
                  <ArrowDownToLine className="w-5 h-5" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-bold ${readStatus.textClass}`}>{formatPercent(readPct)} ของลิมิต</span>
                  <span className="text-slate-500">ลิมิต {formatCompactNumber(readLimit)}{isDailyQuotaPlan ? '/วัน' : '/เดือน'}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${readStatus.barColor}`}
                    style={{ width: `${Math.min(100, Math.max(readUsed > 0 ? 1.5 : 0, readPct))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>คงเหลือ {formatNumber(Math.max(0, readLimit - readUsed))}</span>
                  <span>{formatNumber(isDailyQuotaPlan ? data?.today?.readQueries : data?.thisMonth?.readQueries)} คิวรี</span>
                </div>
              </div>
            </div>

            {/* KPI 2: Rows Written */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    การเขียนข้อมูล (Rows Written){isDailyQuotaPlan ? ' • วันนี้' : ' • เดือนนี้'}
                  </p>
                  <p className="text-2xl font-bold text-slate-800 font-prompt mt-1">
                    {formatNumber(writeUsed)}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
                  <ArrowUpFromLine className="w-5 h-5" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-bold ${writeStatus.textClass}`}>{formatPercent(writePct)} ของลิมิต</span>
                  <span className="text-slate-500">ลิมิต {formatCompactNumber(writeLimit)}{isDailyQuotaPlan ? '/วัน' : '/เดือน'}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${writeStatus.barColor}`}
                    style={{ width: `${Math.min(100, Math.max(writeUsed > 0 ? 1.5 : 0, writePct))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>คงเหลือ {formatNumber(Math.max(0, writeLimit - writeUsed))}</span>
                  <span>{formatNumber(isDailyQuotaPlan ? data?.today?.writeQueries : data?.thisMonth?.writeQueries)} คิวรี</span>
                </div>
              </div>
            </div>

            {/* KPI 3: Database Storage */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">ขนาดฐานข้อมูล (Storage)</p>
                  <p className="text-2xl font-bold text-slate-800 font-prompt mt-1">
                    {formatBytes(dbSizeBytes)}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-violet-50 text-violet-600">
                  <HardDrive className="w-5 h-5" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-bold ${storageStatus.textClass}`}>{formatPercent(storagePct)} ของลิมิต DB</span>
                  <span className="text-slate-500">สูงสุด {formatBytes(maxDbSizeBytes)}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${storageStatus.barColor}`}
                    style={{ width: `${Math.min(100, Math.max(dbSizeBytes > 0 ? 1.5 : 0, storagePct))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>เหลือ {formatBytes(Math.max(0, maxDbSizeBytes - dbSizeBytes))}</span>
                  <span>{formatNumber(data?.storage?.totalTables)} ตาราง • {formatNumber(data?.storage?.totalRows)} แถว</span>
                </div>
              </div>
            </div>

            {/* KPI 4: Query Activity & Health */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">กิจกรรมคิวรี • วันนี้</p>
                  <p className="text-2xl font-bold text-slate-800 font-prompt mt-1">
                    {formatNumber((data?.today?.readQueries || 0) + (data?.today?.writeQueries || 0))}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-sky-50 text-sky-600">
                  <Activity className="w-5 h-5" />
                </div>
              </div>
              <div className="space-y-1.5 text-[11px] text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">เรียก API วันนี้</span>
                  <span className="font-bold text-slate-800">{formatNumber(data?.today?.apiRequests || 0)} ครั้ง</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">เวลา SQL เฉลี่ย</span>
                  <span className="font-bold text-slate-800">{Number(data?.today?.avgDurationMs || 0).toFixed(2)} ms</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">ลิมิตคิวรี/invocation</span>
                  <span className="font-bold text-emerald-700">{formatNumber(limits.queriesPerInvocation)} คิวรี</span>
                </div>
              </div>
            </div>
          </div>

          {/* Account Storage Mini Reference + Last Updated */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-white border border-slate-100 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center space-x-1.5">
                <Layers className="w-3.5 h-3.5 text-violet-500" />
                <span>
                  เทียบโควตาพื้นที่รวมทั้งบัญชี ({formatBytes(data?.storage?.accountStorageBytes || limits.accountStorageBytes)}):{' '}
                  <strong className="text-slate-700">{formatPercent(accountStoragePct)}</strong>
                </span>
              </span>
              <span className="inline-flex items-center space-x-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>Time Travel สำรองย้อนหลัง: <strong className="text-slate-700">{limits.timeTravelDays} วัน</strong></span>
              </span>
            </div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              <span>อัปเดตล่าสุด: {formatThaiTimestamp(data?.generatedAt)}</span>
            </div>
          </div>

          {/* Period Breakdown & Interactive Chart */}
          <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-100 space-y-5">
            {/* Controls Row */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 font-prompt flex items-center space-x-2">
                  <BarChart3 className="w-5 h-5 text-[#2F855A]" />
                  <span>สถิติการใช้งาน {periodLabelThai}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  สลับดูยอดการอ่าน เขียน จำนวนคิวรี และขนาดฐานข้อมูลย้อนหลังได้ตามช่วงเวลา
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Period Switcher */}
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                  {[
                    { key: 'daily', label: 'รายวัน' },
                    { key: 'weekly', label: 'รายสัปดาห์' },
                    { key: 'monthly', label: 'รายเดือน' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => { setPeriod(opt.key); setHoveredIdx(null); }}
                      className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                        period === opt.key
                          ? 'bg-white text-[#2F855A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Days Range for Daily */}
                {period === 'daily' && (
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-semibold">
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDailyDays(d)}
                        className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                          dailyDays === d
                            ? 'bg-emerald-50 text-emerald-800 font-bold'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {d} วัน
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Period Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 px-4 py-3">
                <p className="text-[11px] font-semibold text-emerald-800">รวมแถวที่อ่านในช่วงนี้</p>
                <p className="text-lg font-bold text-emerald-900 font-prompt mt-0.5">
                  {formatNumber(data?.periodSummary?.totalRowsRead || 0)}
                </p>
                <p className="text-[10px] text-emerald-700/80">
                  เฉลี่ย {formatCompactNumber(data?.periodSummary?.avgRowsRead || 0)}/{period === 'monthly' ? 'เดือน' : period === 'weekly' ? 'สัปดาห์' : 'วัน'}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50/70 border border-amber-100 px-4 py-3">
                <p className="text-[11px] font-semibold text-amber-800">รวมแถวที่เขียนในช่วงนี้</p>
                <p className="text-lg font-bold text-amber-900 font-prompt mt-0.5">
                  {formatNumber(data?.periodSummary?.totalRowsWritten || 0)}
                </p>
                <p className="text-[10px] text-amber-700/80">
                  เฉลี่ย {formatCompactNumber(data?.periodSummary?.avgRowsWritten || 0)}/{period === 'monthly' ? 'เดือน' : period === 'weekly' ? 'สัปดาห์' : 'วัน'}
                </p>
              </div>
              <div className="rounded-2xl bg-sky-50/70 border border-sky-100 px-4 py-3">
                <p className="text-[11px] font-semibold text-sky-800">อ่านสูงสุด (Peak Read)</p>
                <p className="text-lg font-bold text-sky-900 font-prompt mt-0.5">
                  {formatNumber(data?.periodSummary?.peakRowsRead || 0)}
                </p>
                <p className="text-[10px] text-sky-700/80 truncate">
                  {data?.periodSummary?.peakRowsReadLabel || '-'}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50/70 border border-rose-100 px-4 py-3">
                <p className="text-[11px] font-semibold text-rose-800">เขียนสูงสุด (Peak Write)</p>
                <p className="text-lg font-bold text-rose-900 font-prompt mt-0.5">
                  {formatNumber(data?.periodSummary?.peakRowsWritten || 0)}
                </p>
                <p className="text-[10px] text-rose-700/80 truncate">
                  {data?.periodSummary?.peakRowsWrittenLabel || '-'}
                </p>
              </div>
            </div>

            {/* Metric Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {CHART_METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setChartMetric(m.key)}
                    className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      chartMetric === m.key
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${chartMetric === m.key ? 'bg-white' : m.dot}`} />
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-400">
                ค่าสูงสุดบนกราฟ: <strong className="text-slate-600">{formatMetricValue(chartMax, chartMetric)}</strong>
              </span>
            </div>

            {/* Interactive Bar Chart */}
            <div className="relative rounded-2xl bg-slate-50/70 border border-slate-100 p-4 pt-12">
              {series.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs text-slate-400">
                  ยังไม่มีข้อมูลในช่วงเวลาที่เลือก
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div className={`flex items-end gap-1.5 sm:gap-2 h-48 ${series.length > 16 ? 'min-w-[680px]' : 'min-w-[340px]'}`}>
                    {series.map((item, idx) => {
                      const val = getMetricValue(item, chartMetric);
                      const heightPct = val > 0 ? Math.max(4, Math.round((val / chartMax) * 100)) : 0;
                      const isHovered = hoveredIdx === idx;
                      return (
                        <div
                          key={item.key}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          className="flex-1 flex flex-col items-center justify-end h-full relative group"
                        >
                          {/* Tooltip */}
                          {isHovered && (
                            <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[10px] whitespace-nowrap shadow-lg pointer-events-none">
                              <p className="font-bold">{item.label}</p>
                              <p className="text-emerald-300">
                                {activeMetricMeta.label}: {formatMetricValue(val, chartMetric)}
                              </p>
                            </div>
                          )}

                          {/* Bar */}
                          <div className="w-full flex-1 flex items-end justify-center px-0.5">
                            <div
                              className={`w-full max-w-[34px] rounded-t-lg transition-all duration-300 ${
                                val > 0
                                  ? `${activeMetricMeta.color} ${item.isCurrent ? 'ring-2 ring-offset-1 ring-emerald-700/40' : ''}`
                                  : 'bg-slate-200/70'
                              }`}
                              style={{ height: val > 0 ? `${heightPct}%` : '3px' }}
                            />
                          </div>

                          {/* X-Axis Label */}
                          <span
                            className={`text-[10px] mt-2 truncate max-w-full ${
                              item.isCurrent ? 'font-bold text-emerald-700' : 'text-slate-500'
                            }`}
                            title={item.label}
                          >
                            {item.shortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed Breakdown Table */}
            <div className="rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                    <tr className="divide-x divide-slate-200">
                      <th className="py-2.5 px-3 whitespace-nowrap">
                        {period === 'monthly' ? 'เดือน' : period === 'weekly' ? 'สัปดาห์ (จ.–อา.)' : 'วันที่'}
                      </th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">อ่าน (Rows Read)</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">เขียน (Rows Written)</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">คิวรีอ่าน / เขียน</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">ขนาด DB</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">สถานะโควตา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {periodTableRows.map((row) => {
                      const rPct = calcPercent(row.rowsRead, row.readLimit);
                      const wPct = calcPercent(row.rowsWritten, row.writeLimit);
                      const maxPct = Math.max(rPct, wPct);
                      const st = getQuotaStatus(maxPct);
                      const StIcon = st.Icon;
                      return (
                        <tr
                          key={row.key}
                          className={`divide-x divide-slate-100 hover:bg-slate-50/80 transition-colors ${
                            row.isCurrent ? 'bg-emerald-50/40' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-800">
                            <span>{row.label}</span>
                            {row.isCurrent && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">
                                ปัจจุบัน
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className="font-bold text-slate-900">{formatNumber(row.rowsRead)}</span>
                            <span className="text-[10px] text-slate-400 ml-1.5">({formatPercent(rPct)})</span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className="font-bold text-slate-900">{formatNumber(row.rowsWritten)}</span>
                            <span className="text-[10px] text-slate-400 ml-1.5">({formatPercent(wPct)})</span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-600">
                            {formatNumber(row.readQueries)} / {formatNumber(row.writeQueries)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-600">
                            {row.dbSizeBytes > 0 ? formatBytes(row.dbSizeBytes) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.badgeClass}`}>
                              <StIcon className="w-3 h-3" />
                              <span>{st.label}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Bottom 2-Column Section: Tables Breakdown & Plan Limits */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Per-table Row Breakdown */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-100 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-800 font-prompt flex items-center space-x-2">
                    <Table2 className="w-5 h-5 text-[#2F855A]" />
                    <span>ปริมาณข้อมูลแยกตามตาราง ({tables.length} ตาราง)</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    รวมทั้งหมด {formatNumber(data?.storage?.totalRows || 0)} แถว ในขนาดฐานข้อมูล {formatBytes(dbSizeBytes)}
                  </p>
                </div>
              </div>

              {tables.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">ไม่พบข้อมูลตาราง</div>
              ) : (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {tables.map((t) => (
                    <div key={t.name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800 truncate block">{t.label}</span>
                          <span className="text-[10px] font-mono text-slate-400">{t.name}</span>
                        </div>
                        <div className="text-right whitespace-nowrap flex-shrink-0">
                          <span className="font-bold text-slate-900">{formatNumber(t.rows)} แถว</span>
                          <span className="text-[10px] text-slate-400 ml-1.5">({t.sharePct}%)</span>
                        </div>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.max(t.rows > 0 ? 2 : 0, t.sharePct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Official Cloudflare D1 Limits Reference */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-100 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-800 font-prompt flex items-center space-x-2">
                  <ShieldCheck className="w-5 h-5 text-[#2F855A]" />
                  <span>ตารางลิมิต Cloudflare D1 อย่างเป็นทางการ</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  เปรียบเทียบโควตาแพ็กเกจ Free และ Workers Paid (ไฮไลต์แพ็กเกจที่ใช้งานอยู่)
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] font-semibold">
                    <tr className="divide-x divide-slate-200">
                      <th className="py-2.5 px-3">รายการโควตา</th>
                      <th className={`py-2.5 px-3 text-center ${activePlan === 'free' ? 'bg-emerald-100/70 text-emerald-900' : ''}`}>
                        Free {activePlan === 'free' && '✓'}
                      </th>
                      <th className={`py-2.5 px-3 text-center ${activePlan === 'paid' ? 'bg-violet-100/70 text-violet-900' : ''}`}>
                        Paid ($5/ด.) {activePlan === 'paid' && '✓'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {[
                      { label: 'การอ่านข้อมูล (Rows Read)', free: '5 ล้านแถว / วัน', paid: '25 พันล้านแถว / เดือน' },
                      { label: 'การเขียนข้อมูล (Rows Written)', free: '100,000 แถว / วัน', paid: '50 ล้านแถว / เดือน' },
                      { label: 'ขนาดสูงสุดต่อฐานข้อมูล', free: '500 MB', paid: '10 GB' },
                      { label: 'พื้นที่รวมเริ่มต้นทั้งบัญชี', free: '5 GB', paid: '5 GB (ส่วนเกิน $0.75/GB)' },
                      { label: 'จำนวนฐานข้อมูลสูงสุด', free: '10 ฐานข้อมูล', paid: '50,000 ฐานข้อมูล' },
                      { label: 'คิวรีต่อ 1 Worker Invocation', free: '50 คิวรี', paid: '1,000 คิวรี' },
                      { label: 'Time Travel (สำรองย้อนหลัง)', free: '7 วัน', paid: '30 วัน' },
                    ].map((row) => (
                      <tr key={row.label} className="divide-x divide-slate-100">
                        <td className="py-2.5 px-3 font-medium text-slate-800">{row.label}</td>
                        <td className={`py-2.5 px-3 text-center ${activePlan === 'free' ? 'bg-emerald-50/50 font-bold text-emerald-900' : 'text-slate-600'}`}>
                          {row.free}
                        </td>
                        <td className={`py-2.5 px-3 text-center ${activePlan === 'paid' ? 'bg-violet-50/50 font-bold text-violet-900' : 'text-slate-600'}`}>
                          {row.paid}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                <strong>หมายเหตุ:</strong> Cloudflare D1 นับ <code className="bg-slate-100 px-1 py-0.5 rounded">Rows Read</code> จากจำนวนแถวที่ <strong>สแกนจริง</strong> ไม่ใช่แค่แถวที่ส่งกลับ (การเพิ่ม Index จะช่วยลดยอดอ่านได้มาก) และนับ <code className="bg-slate-100 px-1 py-0.5 rounded">Rows Written</code> รวมการอัปเดต Index ด้วย
              </p>
            </div>
          </div>
        </>
      )}

      {/* Settings Modal */}
      {isConfigOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-3xl z-10">
              <div className="flex items-center space-x-2">
                <Settings className="w-5 h-5 text-[#2F855A]" />
                <h3 className="text-base font-bold text-slate-800 font-prompt">
                  ตั้งค่าแพ็กเกจ & Cloudflare Analytics API
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => handleSaveConfig(e, false)} className="p-6 space-y-5 text-xs sm:text-sm">
              {/* Plan Selection */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">แพ็กเกจ Cloudflare Workers ที่ใช้งานอยู่</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCfgPlan('free')}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      cfgPlan === 'free'
                        ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-bold text-slate-900">Workers Free Plan</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">5M อ่าน/วัน • 100K เขียน/วัน • 500 MB/DB</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCfgPlan('paid')}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      cfgPlan === 'paid'
                        ? 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-bold text-slate-900">Workers Paid ($5/เดือน)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">25B อ่าน/ด. • 50M เขียน/ด. • 10 GB/DB</p>
                  </button>
                </div>
              </div>

              {/* Optional CF API Credentials */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div>
                  <p className="font-bold text-slate-800 flex items-center space-x-1.5">
                    <Cloud className="w-4 h-4 text-sky-600" />
                    <span>เชื่อมต่อ Cloudflare GraphQL Analytics API (ไม่บังคับ)</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    หากไม่กรอก ระบบจะใช้ <strong>Built-in Worker Tracker</strong> ที่บันทึกสถิติอัตโนมัติใน D1 อยู่แล้ว หากกรอกจะดึงยอดทางการจาก Cloudflare Dashboard (ย้อนหลังสูงสุด 31 วัน)
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Cloudflare Account ID</label>
                    <input
                      type="text"
                      value={cfgAccountId}
                      onChange={(e) => setCfgAccountId(e.target.value)}
                      placeholder="เช่น 721e79876d7708fa141dc18f14006657"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      D1 Database ID <span className="text-slate-400 font-normal">(ไม่บังคับ — ถ้าเว้นว่างจะรวมทุก D1 ในบัญชี)</span>
                    </label>
                    <input
                      type="text"
                      value={cfgDatabaseId}
                      onChange={(e) => setCfgDatabaseId(e.target.value)}
                      placeholder="เช่น b00a2e5c-3d0a-48bd-aa62-da1a142f3b78"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        API Token <span className="text-slate-400 font-normal">(สิทธิ์ Account Analytics: Read)</span>
                      </label>
                      {data?.config?.hasApiToken && !cfgClearToken && (
                        <button
                          type="button"
                          onClick={() => setCfgClearToken(true)}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          ล้าง Token เดิม
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={cfgApiToken}
                        onChange={(e) => { setCfgApiToken(e.target.value); setCfgClearToken(false); }}
                        placeholder={
                          cfgClearToken
                            ? 'จะล้าง Token เดิมเมื่อกดบันทึก'
                            : data?.config?.hasApiToken
                              ? `บันทึกไว้แล้ว (${data.config.maskedApiToken}) — เว้นว่างเพื่อใช้ตัวเดิม`
                              : 'วาง Cloudflare API Token ที่นี่'
                        }
                        className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3-Step Guide */}
                <div className="rounded-xl bg-white border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
                  <p className="font-bold text-slate-700">วิธีสร้าง API Token แบบย่อ (3 ขั้นตอน):</p>
                  <p>1. เข้า Cloudflare Dashboard → My Profile → <strong>API Tokens</strong> → Create Token</p>
                  <p>2. เลือก Custom Token → Permissions: <strong>Account → Account Analytics → Read</strong></p>
                  <p>3. คัดลอก Token และ Account ID มาวางด้านบน แล้วกด <strong>บันทึก & ทดสอบเชื่อมต่อ</strong></p>
                </div>
              </div>

              {cfgTestResult && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center space-x-2 ${
                    cfgTestResult.success
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {cfgTestResult.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  )}
                  <span>{cfgTestResult.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsConfigOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  disabled={savingCfg || (!cfgAccountId.trim() || (!cfgApiToken.trim() && !data?.config?.hasApiToken))}
                  onClick={() => handleSaveConfig(null, true)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{savingCfg ? 'กำลังทดสอบ...' : 'บันทึก & ทดสอบเชื่อมต่อ'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-[#2E6F4E] hover:bg-[#255C40] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingCfg ? 'กำลังบันทึก...' : 'บันทึก'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
