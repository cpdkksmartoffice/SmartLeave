import React, { useEffect, useState } from 'react';
import { X, Paperclip, Download, ExternalLink, FileText } from 'lucide-react';
import {
  createViewableUrl,
  downloadAttachment,
  isImageAttachment,
  isPdfAttachment,
  openAttachmentInNewTab,
} from '../utils/attachmentViewer';

/**
 * Reusable in-app Attachment Preview Modal
 * Supports images (PNG/JPG/WEBP/GIF) and PDFs via Blob Object URLs
 * so modern browsers never block base64 data: URLs.
 */
export default function AttachmentPreviewModal({ isOpen, url, name, onClose }) {
  const [blobState, setBlobState] = useState({ objectUrl: '', shouldRevoke: false });

  useEffect(() => {
    if (!isOpen || !url) {
      setBlobState({ objectUrl: '', shouldRevoke: false });
      return undefined;
    }

    const created = createViewableUrl(url);
    setBlobState(created);

    return () => {
      if (created.shouldRevoke && created.objectUrl) {
        try {
          URL.revokeObjectURL(created.objectUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [isOpen, url]);

  if (!isOpen || !url) return null;

  const displayName = name || 'เอกสารแนบ';
  const isImage = isImageAttachment(url, displayName);
  const isPdf = isPdfAttachment(url, displayName);
  const previewSrc = blobState.objectUrl;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/75 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#2E6F4E] text-white flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <Paperclip className="w-4 h-4 text-emerald-300 flex-shrink-0" />
            <h4 className="font-bold text-sm sm:text-base truncate" title={displayName}>
              {displayName}
            </h4>
          </div>
          <div className="flex items-center space-x-1.5 sm:space-x-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => openAttachmentInNewTab(url, displayName)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
              title="เปิดในแท็บใหม่"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">เปิดแท็บใหม่</span>
            </button>
            <button
              type="button"
              onClick={() => downloadAttachment(url, displayName)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
              title="ดาวน์โหลดไฟล์"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ดาวน์โหลด</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-white/15 transition-colors"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="p-3 sm:p-4 bg-slate-100 flex-1 overflow-auto flex flex-col items-center justify-center min-h-[380px]">
          {!previewSrc ? (
            <div className="text-center bg-white p-8 rounded-2xl border border-rose-200 shadow-xs max-w-md space-y-2">
              <p className="text-sm font-bold text-rose-700">ไม่สามารถแสดงตัวอย่างเอกสารแนบนี้ได้</p>
              <p className="text-xs text-slate-500">รูปแบบไฟล์หรือ URL ไม่ปลอดภัยหรือไม่รองรับ</p>
            </div>
          ) : isImage ? (
            <img
              src={previewSrc}
              alt={displayName}
              className="max-w-full max-h-[72vh] rounded-xl shadow-md object-contain bg-white"
            />
          ) : isPdf ? (
            <div className="w-full flex flex-col items-center space-y-2">
              <iframe
                src={previewSrc}
                title={displayName}
                className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
              />
              <p className="text-[11px] text-slate-500 text-center">
                หากเบราว์เซอร์บนมือถือไม่แสดงตัวอย่าง PDF สามารถกดปุ่ม{' '}
                <button
                  type="button"
                  onClick={() => openAttachmentInNewTab(url, displayName)}
                  className="text-emerald-700 font-semibold underline"
                >
                  เปิดแท็บใหม่
                </button>{' '}
                หรือ{' '}
                <button
                  type="button"
                  onClick={() => downloadAttachment(url, displayName)}
                  className="text-emerald-700 font-semibold underline"
                >
                  ดาวน์โหลด
                </button>{' '}
                ได้ทันที
              </p>
            </div>
          ) : (
            <div className="text-center py-10 px-4 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <FileText className="w-7 h-7" />
              </div>
              <p className="text-sm font-semibold text-slate-700">{displayName}</p>
              <p className="text-xs text-slate-500">
                ไฟล์ประเภทนี้ไม่รองรับการแสดงตัวอย่างโดยตรง กรุณากดเปิดแท็บใหม่หรือดาวน์โหลด
              </p>
              <div className="flex items-center justify-center space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => openAttachmentInNewTab(url, displayName)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center space-x-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>เปิดแท็บใหม่</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadAttachment(url, displayName)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ดาวน์โหลด</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
