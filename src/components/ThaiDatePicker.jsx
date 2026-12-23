import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { THAI_MONTHS_FULL, formatThaiDateBE } from '../utils/thaiDate';
import { getHolidaysMap } from '../data/holidays';
import { useLeave } from '../context/LeaveContext';

const WEEKDAYS_TH = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

function parseISO(isoStr) {
  if (typeof isoStr === 'string') {
    const m = isoStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
      return {
        year: parseInt(m[1], 10),
        month: parseInt(m[2], 10) - 1,
        day: parseInt(m[3], 10),
      };
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
  };
}

function toISO(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function ThaiDatePicker({
  value,
  onChange,
  min,
  max,
  disabled = false,
  disableHolidays = true,
  disableWeekends = false,
  yearRangePast = 2,
  yearRangeFuture = 10,
  className = '',
  placeholder = 'เลือกวันที่ (พ.ศ.)',
}) {
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0, width: 288 });
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const parsed = parseISO(value);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);

  const leaveCtx = useLeave();
  const contextHolidays = leaveCtx?.customHolidays;

  const holidaysMap = useMemo(() => {
    try {
      if (Array.isArray(contextHolidays)) {
        return getHolidaysMap(viewYear, contextHolidays);
      }
      const saved = localStorage.getItem('smartleave_custom_holidays');
      const customHolidays = saved ? JSON.parse(saved) : [];
      return getHolidaysMap(viewYear, customHolidays);
    } catch {
      return getHolidaysMap(viewYear, []);
    }
  }, [viewYear, contextHolidays]);

  useEffect(() => {
    if (value) {
      const p = parseISO(value);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [value]);

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popWidth = Math.min(window.innerWidth - 20, 288);
    const estHeight = disableHolidays ? 360 : 325;
    const margin = 10;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, rect.right - popWidth);
    }
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    let top = rect.bottom + 6;
    if (spaceBelow < estHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - estHeight - 6);
    } else if (top + estHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - estHeight - margin);
    }

    setPopoverPos({ top, left, width: popWidth });
  }, [disableHolidays]);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const handleClickOutside = (e) => {
      const inTrigger = containerRef.current && containerRef.current.contains(e.target);
      const inPopover = popoverRef.current && popoverRef.current.contains(e.target);
      if (!inTrigger && !inPopover) {
        setOpen(false);
      }
    };
    const handleReposition = () => updatePopoverPosition();
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const now = new Date();
  const todayISO = toISO(now.getFullYear(), now.getMonth(), now.getDate());

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(d);
  }

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isWeekendDay = (y, m, d) => {
    const dow = new Date(y, m, d).getDay();
    return dow === 0 || dow === 6;
  };

  const handleSelectDay = (day) => {
    const iso = toISO(viewYear, viewMonth, day);
    if (min && iso < min) return;
    if (max && iso > max) return;
    if (disableHolidays && holidaysMap[iso]) return;
    if (disableWeekends && isWeekendDay(viewYear, viewMonth, day)) return;
    if (onChange) onChange(iso);
    setOpen(false);
  };

  const handleSelectToday = () => {
    if (min && todayISO < min) return;
    if (max && todayISO > max) return;
    if (disableHolidays && holidaysMap[todayISO]) return;
    if (disableWeekends && isWeekendDay(now.getFullYear(), now.getMonth(), now.getDate())) return;
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    if (onChange) onChange(todayISO);
    setOpen(false);
  };

  const yearOptions = [];
  const minYear = Math.min(now.getFullYear() - yearRangePast, viewYear);
  const maxYear = Math.max(now.getFullYear() + yearRangeFuture, viewYear);
  for (let y = minYear; y <= maxYear; y++) {
    yearOptions.push(y);
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (!open) updatePopoverPosition();
          setOpen((o) => !o);
        }}
        className={`w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 outline-none flex items-center justify-between text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <span className={`truncate ${value ? 'text-slate-800 font-medium' : 'text-slate-400'}`}>
          {value ? formatThaiDateBE(value) : placeholder}
        </span>
        <Calendar className="w-4 h-4 text-emerald-600 flex-shrink-0 ml-2" />
      </button>

      {open && !disabled && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          style={{
            position: 'fixed',
            top: `${popoverPos.top}px`,
            left: `${popoverPos.left}px`,
            width: `${popoverPos.width}px`,
            zIndex: 9999,
          }}
          className="bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 sm:p-3.5 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Month / Year (พ.ศ.) Header */}
          <div className="flex items-center justify-between mb-3 gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              title="เดือนก่อนหน้า"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center space-x-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none cursor-pointer"
              >
                {THAI_MONTHS_FULL.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 outline-none cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    พ.ศ. {y + 543}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              title="เดือนถัดไป"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 mb-1.5 text-center">
            {WEEKDAYS_TH.map((wd, idx) => (
              <div
                key={wd}
                className={`text-[11px] font-bold py-1 ${
                  idx === 0 || idx === 6 ? 'text-rose-500' : 'text-slate-400'
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {cells.map((day, i) => {
              if (!day) return <div key={`empty-${i}`} />;
              const iso = toISO(viewYear, viewMonth, day);
              const isSelected = value === iso;
              const isToday = todayISO === iso;
              const holiday = disableHolidays ? holidaysMap[iso] : null;
              const isHoliday = Boolean(holiday);
              const isWeekend = disableWeekends && isWeekendDay(viewYear, viewMonth, day);
              const isDisabled = Boolean((min && iso < min) || (max && iso > max) || isHoliday || isWeekend);
              return (
                <button
                  type="button"
                  key={iso}
                  disabled={isDisabled}
                  onClick={() => handleSelectDay(day)}
                  title={
                    holiday
                      ? `วันหยุด: ${holiday.name} (ไม่สามารถเลือกได้)`
                      : isWeekend
                      ? 'วันเสาร์-อาทิตย์ (ประเภทลานี้นับเฉพาะวันทำการ)'
                      : undefined
                  }
                  className={`relative h-8 w-8 mx-auto rounded-lg text-xs font-medium flex items-center justify-center transition-all ${
                    isSelected
                      ? 'bg-[#2F855A] text-white font-bold shadow-xs'
                      : isHoliday
                        ? 'bg-purple-50 text-purple-700 border border-purple-200/90 font-semibold'
                        : isToday
                          ? 'bg-emerald-50 text-emerald-800 font-bold border border-emerald-300'
                          : 'text-slate-700 hover:bg-slate-100'
                  } ${isDisabled ? 'opacity-40 cursor-not-allowed hover:bg-transparent' : 'cursor-pointer'}`}
                >
                  {day}
                  {isHoliday && (
                    <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-purple-600" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="flex flex-col gap-2 mt-3 pt-2.5 border-t border-slate-100 text-[11px]">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handleSelectToday}
                disabled={Boolean(
                  (min && todayISO < min) ||
                    (max && todayISO > max) ||
                    (disableHolidays && holidaysMap[todayISO]) ||
                    (disableWeekends && isWeekendDay(now.getFullYear(), now.getMonth(), now.getDate()))
                )}
                className="text-emerald-700 hover:text-emerald-900 font-bold disabled:opacity-40"
              >
                วันนี้ ({formatThaiDateBE(todayISO)})
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-medium"
              >
                ปิด
              </button>
            </div>
            {disableHolidays && (
              <div className="flex items-center gap-1.5 text-[10px] text-purple-700 bg-purple-50 px-2 py-1 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-600 inline-block shrink-0" />
                <span className="truncate">จุดสีม่วง = วันหยุดราชการ (ไม่สามารถขอลาได้)</span>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
