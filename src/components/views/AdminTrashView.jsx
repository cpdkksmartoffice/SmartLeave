import React, { useEffect, useMemo, useState } from 'react';
import {
  Trash2,
  RotateCcw,
  Search,
  RefreshCw,
  FileText,
  Users,
  Clock,
  AlertTriangle,
  Eye,
  Download,
  Paperclip,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useLeave } from '../../context/LeaveContext';
import EmptyState from '../EmptyState';
import AttachmentPreviewModal from '../AttachmentPreviewModal';
import { downloadAttachment } from '../../utils/attachmentViewer';

function formatThaiDateTimeBE(dateStr) {
  if (!dateStr) return '-';
  const raw = String(dateStr).trim();
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}+07:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  const months = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
  ];
  const day = d.getDate();
  const month = months[d.getMonth()];
  const yearBE = d.getFullYear() + 543;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${yearBE} (${hh}:${mm} น.)`;
}

export default function AdminTrashView() {
  const {
    trashItems,
    isLoadingTrash,
    fetchTrashItems,
    restoreTrashItem,
    permanentDeleteTrashItem,
    emptyTrash,
  } = useLeave();

  const [filterType, setFilterType] = useState('all'); // 'all' | 'leave_request' | 'employee'
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  // confirmModal: { action: 'restore' | 'delete' | 'empty', item?: object }
  const [previewDoc, setPreviewDoc] = useState(null);

  useEffect(() => {
    fetchTrashItems();
  }, []);

  const stats = useMemo(() => {
    const list = trashItems || [];
    return {
      total: list.length,
      leaves: list.filter((i) => i.entityType === 'leave_request').length,
      employees: list.filter((i) => i.entityType === 'employee').length,
      expiringSoon: list.filter((i) => Number(i.remainingDays ?? 365) <= 30).length,
    };
  }, [trashItems]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (trashItems || []).filter((item) => {
      if (filterType !== 'all' && item.entityType !== filterType) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.subtitle,
        item.deletedBy,
        item.display?.employeeName,
        item.display?.employeeCode,
        item.display?.department,
        item.display?.type,
        item.display?.reason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [trashItems, filterType, searchTerm]);

  const handleConfirmAction = async () => {
    if (!confirmModal) return;
    const { action, item } = confirmModal;
    setBusyId(action === 'empty' ? 'empty' : item?.id);
    try {
      if (action === 'restore' && item) {
        await restoreTrashItem(item.id);
      } else if (action === 'delete' && item) {
        await permanentDeleteTrashItem(item.id);
      } else if (action === 'empty') {
        await emptyTrash(filterType === 'all' ? '' : filterType);
      }
      setConfirmModal(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 font-prompt">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
              ผู้ดูแลระบบ • ถังขยะ (เก็บข้อมูล 1 ปี)
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mt-1 flex items-center space-x-2">
            <Trash2 className="w-6 h-6 text-rose-600" />
            <span>ถังขยะข้อมูลที่ถูกลบ</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            ข้อมูลคำขอลางานและพนักงานที่ถูกลบจะถูกเก็บไว้ในถังขยะเป็นเวลา 1 ปี (365 วัน) ก่อนระบบลบถาวรอัตโนมัติ
          </p>
        </div>

        <div className="flex items-center space-x-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => fetchTrashItems()}
            disabled={isLoadingTrash}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors shadow-2xs disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTrash ? 'animate-spin' : ''}`} />
            <span>รีเฟรช</span>
          </button>

          {filteredItems.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmModal({ action: 'empty' })}
              disabled={busyId === 'empty'}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition-colors shadow-xs disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ล้างถังขยะถาวร</span>
            </button>
          )}
        </div>
      </div>

      {/* Retention Policy Banner */}
      <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/80 flex items-start space-x-3 text-xs sm:text-sm text-amber-900">
        <Clock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold">นโยบายจัดเก็บข้อมูลในถังขยะ 1 ปี (365 วัน)</p>
          <p className="text-amber-800/90 text-xs">
            คุณสามารถกด <strong>กู้คืน</strong> เพื่อนำคำขอลางานหรือข้อมูลพนักงาน (พร้อมประวัติการลาและโควตาเดิม) กลับมาใช้งานได้ตลอดเวลาภายใน 365 วัน หากครบกำหนดระบบจะลบออกจากฐานข้อมูลถาวรโดยอัตโนมัติ
          </p>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs">
          <span className="text-xs text-slate-500 font-medium">รายการในถังขยะทั้งหมด</span>
          <div className="mt-1 flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-slate-800">{stats.total}</span>
            <span className="text-xs text-slate-400">รายการ</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs">
          <span className="text-xs text-slate-500 font-medium">คำขอลางานที่ลบ</span>
          <div className="mt-1 flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-emerald-700">{stats.leaves}</span>
            <span className="text-xs text-slate-400">รายการ</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs">
          <span className="text-xs text-slate-500 font-medium">ข้อมูลพนักงานที่ลบ</span>
          <div className="mt-1 flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-indigo-700">{stats.employees}</span>
            <span className="text-xs text-slate-400">รายการ</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs">
          <span className="text-xs text-slate-500 font-medium">ใกล้ครบ 1 ปี (&le; 30 วัน)</span>
          <div className="mt-1 flex items-baseline space-x-1.5">
            <span className="text-2xl font-bold text-rose-600">{stats.expiringSoon}</span>
            <span className="text-xs text-slate-400">รายการ</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-100 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
          {[
            { id: 'all', label: `ทั้งหมด (${stats.total})` },
            { id: 'leave_request', label: `คำขอลางาน (${stats.leaves})` },
            { id: 'employee', label: `พนักงาน (${stats.employees})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterType === tab.id
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหาชื่อ, ประเภทลา, ผู้ลบ..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none"
          />
        </div>
      </div>

      {/* Trash List */}
      {isLoadingTrash && (trashItems || []).length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-100 text-center text-sm text-slate-500">
          กำลังโหลดรายการในถังขยะ...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-100">
          <EmptyState
            title="ถังขยะว่างเปล่า"
            description="ยังไม่มีข้อมูลที่ถูกลบ หรือไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา"
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isLeave = item.entityType === 'leave_request';
            const remaining = Number(item.remainingDays ?? 365);
            const isExpiringSoon = remaining <= 30;
            const hasAttachment = Boolean(item.display?.attachmentUrl);
            const hasCancelAttachment = Boolean(item.display?.cancelAttachmentUrl);

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-100 shadow-2xs hover:border-slate-200 transition-all"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left info */}
                  <div className="flex items-start space-x-3.5 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        isLeave
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                          : 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                      }`}
                    >
                      {isLeave ? <FileText className="w-5 h-5" /> : <Users className="w-5 h-5" />}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isLeave
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {isLeave ? 'คำขอลางาน' : 'ข้อมูลพนักงาน'}
                        </span>

                        <span
                          className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isExpiringSoon
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          <span>เหลืออีก {remaining} วันก่อนลบถาวร</span>
                        </span>
                      </div>

                      <h3 className="font-bold text-slate-800 text-sm sm:text-base truncate">
                        {item.title}
                      </h3>

                      {item.subtitle && (
                        <p className="text-xs text-slate-600">{item.subtitle}</p>
                      )}

                      {item.display?.reason && (
                        <p className="text-xs text-slate-500 line-clamp-2">
                          เหตุผล: {item.display.reason}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 pt-1">
                        <span>ลบโดย: {item.deletedBy || 'ผู้ดูแลระบบ'}</span>
                        <span>ลบเมื่อ: {formatThaiDateTimeBE(item.deletedAt)}</span>
                        <span>ลบถาวรอัตโนมัติ: {formatThaiDateTimeBE(item.expiresAt)}</span>
                      </div>

                      {/* Attachments preserved in trash */}
                      {(hasAttachment || hasCancelAttachment) && (
                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          {hasAttachment && (
                            <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200/70 text-[11px] text-emerald-800">
                              <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="max-w-[160px] truncate font-medium">
                                {item.display.attachmentName || 'เอกสารแนบ'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    url: item.display.attachmentUrl,
                                    name: item.display.attachmentName || 'เอกสารแนบ',
                                  })
                                }
                                className="font-semibold text-emerald-700 hover:underline flex items-center space-x-0.5"
                              >
                                <Eye className="w-3 h-3" />
                                <span>เปิดดู</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadAttachment(
                                    item.display.attachmentUrl,
                                    item.display.attachmentName || 'เอกสารแนบ'
                                  )
                                }
                                className="font-semibold text-emerald-700 hover:underline flex items-center space-x-0.5"
                              >
                                <Download className="w-3 h-3" />
                                <span>โหลด</span>
                              </button>
                            </div>
                          )}

                          {hasCancelAttachment && (
                            <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-xl bg-rose-50 border border-rose-200/70 text-[11px] text-rose-800">
                              <Paperclip className="w-3.5 h-3.5 text-rose-600" />
                              <span className="max-w-[160px] truncate font-medium">
                                {item.display.cancelAttachmentName || 'เอกสารยกเลิกวันลา'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    url: item.display.cancelAttachmentUrl,
                                    name: item.display.cancelAttachmentName || 'เอกสารยกเลิกวันลา',
                                  })
                                }
                                className="font-semibold text-rose-700 hover:underline flex items-center space-x-0.5"
                              >
                                <Eye className="w-3 h-3" />
                                <span>เปิดดู</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center space-x-2 flex-shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    <button
                      type="button"
                      onClick={() => setConfirmModal({ action: 'restore', item })}
                      disabled={busyId === item.id}
                      className="flex-1 lg:flex-initial flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors shadow-2xs disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>กู้คืนข้อมูล</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmModal({ action: 'delete', item })}
                      disabled={busyId === item.id}
                      className="flex-1 lg:flex-initial flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs transition-colors disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบถาวร</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-6 py-4 flex items-center justify-between text-white ${
                confirmModal.action === 'restore' ? 'bg-[#2E6F4E]' : 'bg-rose-600'
              }`}
            >
              <div className="flex items-center space-x-2">
                {confirmModal.action === 'restore' ? (
                  <RotateCcw className="w-5 h-5 text-emerald-200" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-200" />
                )}
                <h4 className="font-bold text-base">
                  {confirmModal.action === 'restore'
                    ? 'ยืนยันการกู้คืนข้อมูล'
                    : confirmModal.action === 'empty'
                      ? 'ยืนยันการล้างถังขยะถาวร'
                      : 'ยืนยันการลบข้อมูลถาวร'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1 rounded-full hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-slate-700">
              {confirmModal.action === 'restore' ? (
                <p>
                  ต้องการกู้คืนรายการ <strong>{confirmModal.item?.title}</strong> กลับเข้าสู่ระบบใช่หรือไม่?
                </p>
              ) : confirmModal.action === 'empty' ? (
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 text-rose-700 font-bold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>การดำเนินการนี้ไม่สามารถย้อนกลับได้</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600">
                    ข้อมูลในถังขยะทั้งหมด ({filteredItems.length} รายการ) จะถูกลบออกจากฐานข้อมูลอย่างถาวรทันที
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 text-rose-700 font-bold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>การลบถาวรไม่สามารถกู้คืนได้</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600">
                    ต้องการลบรายการ <strong>{confirmModal.item?.title}</strong> ออกจากถังขยะอย่างถาวรทันทีใช่หรือไม่?
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAction}
                  disabled={Boolean(busyId)}
                  className={`px-4 py-2 rounded-xl text-white font-semibold text-xs shadow-xs disabled:opacity-60 ${
                    confirmModal.action === 'restore'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {busyId
                    ? 'กำลังดำเนินการ...'
                    : confirmModal.action === 'restore'
                      ? 'ยืนยันกู้คืน'
                      : 'ยืนยันลบถาวร'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attachment Preview Modal */}
      <AttachmentPreviewModal
        isOpen={Boolean(previewDoc)}
        url={previewDoc?.url}
        name={previewDoc?.name}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
