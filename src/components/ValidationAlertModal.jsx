import React, { useEffect, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ValidationAlertModal({
  isOpen,
  onClose,
  title = 'กรุณากรอกข้อมูลให้ครบถ้วน',
  message = '',
  items = [],
  confirmLabel = 'ตกลง / กลับไปกรอกข้อมูล',
}) {
  const okButtonRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      okButtonRef.current?.focus();
    }, 30);
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (onClose) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanItems = Array.isArray(items) ? items.filter(Boolean) : [];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150 font-prompt"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-amber-100 overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-4 h-4 text-white" />
            </div>
            <div>
              <h4 className="font-bold text-sm sm:text-base leading-tight">
                {title}
              </h4>
              <p className="text-[11px] text-amber-50/90">
                พบช่องข้อมูลที่จำเป็นยังไม่ได้กรอกหรือยังไม่ถูกต้อง
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่างแจ้งเตือน"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs sm:text-sm">
          {message && (
            <p className="text-slate-700 leading-relaxed text-center font-medium">
              {message}
            </p>
          )}

          {cleanItems.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
              <p className="text-xs font-bold text-amber-900">
                รายการที่ยังไม่ได้กรอก ({cleanItems.length} รายการ):
              </p>
              <ul className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {cleanItems.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-start space-x-2 text-xs text-slate-700"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 flex-shrink-0" />
                    <span className="font-medium leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-1 flex justify-center">
            <button
              ref={okButtonRef}
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs sm:text-sm shadow-sm hover:shadow transition-all cursor-pointer"
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
