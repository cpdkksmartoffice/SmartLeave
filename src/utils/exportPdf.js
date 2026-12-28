import html2pdf from 'html2pdf.js';
import { PDFDocument, PDFName, PDFNumber, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {
  getFiscalYearInfo,
  getCurrentFiscalYearBE,
  isDateInFiscalYear,
  isDateInFiscalRound,
} from './thaiDate';

const MONTHS_THAI_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const MONTHS_THAI_SHORT_LIST = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

const MONTHS_THAI_SHORT_MAP = {
  'ม.ค.': 0, 'ก.พ.': 1, 'มี.ค.': 2, 'เม.ย.': 3, 'พ.ค.': 4, 'มิ.ย.': 5,
  'ก.ค.': 6, 'ส.ค.': 7, 'ก.ย.': 8, 'ต.ค.': 9, 'พ.ย.': 10, 'ธ.ค.': 11,
};

let cachedFonts = null;
const cachedTemplateBytes = {};

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * ============================================================================
 * พิกัดข้อความบนแบบฟอร์ม PDF (หน่วย point, จุดกำเนิดล่างซ้าย)
 * ----------------------------------------------------------------------------
 * ค่าเริ่มต้นด้านล่างนี้ใช้กับแบบฟอร์มมาตรฐานในโฟลเดอร์ public/
 * หากต้องการขยับข้อความเอง ให้เปิดหน้า /pdf-calibrator.html แล้วลากปรับตำแหน่ง
 * ระบบจะบันทึกค่าที่ปรับไว้ใน localStorage และนำมาใช้ทันทีโดยไม่ต้องแก้โค้ด
 * ============================================================================
 */
export const PDF_LAYOUT_STORAGE_KEY = 'smartleave_pdf_layouts_v1';
export const PDF_PAGE_SIZE = { width: 595.32, height: 841.92 };
export const PDF_DEFAULT_FONT_SIZE = 16;

export const PDF_LAYOUT_DEFAULTS = {
  vacation: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    dateDay: { label: 'วันที่ (วัน)', x: 378.2, y: 767.5 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 450.3, y: 767.5 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 523.8, y: 767.5 },
    name: { label: 'ชื่อผู้ขอลา', x: 261.3, y: 686.5 },
    title: { label: 'ตำแหน่ง', x: 469.1, y: 686.5 },
    department: { label: 'สังกัด/กลุ่มฝ่าย', x: 246.7, y: 666.0 },
    accumulatedDays: { label: 'วันลาสะสม', x: 113.0, y: 645.5 },
    annualQuota: { label: 'สิทธิประจำปี', x: 314.3, y: 645.5 },
    totalQuota: { label: 'รวมวันลา', x: 429.3, y: 645.5 },
    startDay: { label: 'วันเริ่ม (วัน)', x: 130.7, y: 625.5 },
    startMonth: { label: 'วันเริ่ม (เดือน)', x: 209.1, y: 625.5 },
    startYear: { label: 'วันเริ่ม (พ.ศ.)', x: 285.1, y: 625.5 },
    endDay: { label: 'วันสิ้นสุด (วัน)', x: 355.5, y: 625.5 },
    endMonth: { label: 'วันสิ้นสุด (เดือน)', x: 448.7, y: 625.5 },
    endYear: { label: 'วันสิ้นสุด (พ.ศ.)', x: 538.3, y: 625.5 },
    thisDays: { label: 'จำนวนวันลาครั้งนี้', x: 127.0, y: 605.5 },
    contactL1: { label: 'ติดต่อได้ที่ (บรรทัด 1)', x: 372.0, y: 605.5, align: 'left' },
    contactL2: { label: 'ติดต่อได้ที่ (บรรทัด 2)', x: 76.0, y: 585.0, align: 'left' },
    signName: { label: 'ชื่อผู้ลงนาม', x: 389.9, y: 476.0 },
    signTitle: { label: 'ตำแหน่งผู้ลงนาม', x: 396.6, y: 455.5 },
    statPrev: { label: 'สถิติ: ลามาแล้ว', x: 96.2, y: 356.5 },
    statThis: { label: 'สถิติ: ลาครั้งนี้', x: 155.4, y: 356.5 },
    statTotal: { label: 'สถิติ: รวม', x: 214.6, y: 356.5 },
    substitute: { label: 'ผู้ปฏิบัติงานแทน', x: 133.7, y: 140.0 },
    handoverName: { label: 'ผู้มอบ (ชื่อ)', x: 152.0, y: 81.0 },
    handoverSubstitute: { label: 'ผู้ปฏิบัติแทน (ชื่อ)', x: 152.1, y: 22.0 },
  },
  sick: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    dateDay: { label: 'วันที่ (วัน)', x: 367.2, y: 742.0 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 442.0, y: 742.0 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 520.5, y: 742.0 },
    checkSubjectSick: { label: 'ติ๊ก เรื่อง: ป่วย', x: 191.3, y: 712.5, type: 'check' },
    checkSubjectPersonal: { label: 'ติ๊ก เรื่อง: กิจส่วนตัว', x: 253.0, y: 711.7, type: 'check' },
    checkSubjectMaternity: { label: 'ติ๊ก เรื่อง: คลอดบุตร', x: 326.8, y: 710.8, type: 'check' },
    name: { label: 'ชื่อผู้ขอลา', x: 273.3, y: 671.5 },
    title: { label: 'ตำแหน่ง', x: 466.2, y: 671.5 },
    department: { label: 'สังกัด', x: 116.0, y: 652.0, align: 'left' },
    checkBodySick: { label: 'ติ๊ก ขอลา: ป่วย', x: 141.6, y: 633.1, type: 'check' },
    checkBodyPersonal: { label: 'ติ๊ก ขอลา: กิจส่วนตัว', x: 141.6, y: 614.8, type: 'check' },
    checkBodyMaternity: { label: 'ติ๊ก ขอลา: คลอดบุตร', x: 141.6, y: 596.5, type: 'check' },
    reason: { label: 'เหตุผล (เนื่องจาก)', x: 272.0, y: 613.0, align: 'left' },
    startDate: { label: 'ตั้งแต่วันที่', x: 180.2, y: 574.0 },
    endDate: { label: 'ถึงวันที่', x: 317.8, y: 574.0 },
    thisDays: { label: 'จำนวนวัน', x: 425.4, y: 574.0 },
    thisWorkDays: { label: 'จำนวนวันทำการ', x: 479.7, y: 574.0 },
    checkPrevSick: { label: 'ติ๊ก ครั้งสุดท้าย: ป่วย', x: 155.4, y: 555.1, type: 'check' },
    checkPrevPersonal: { label: 'ติ๊ก ครั้งสุดท้าย: กิจส่วนตัว', x: 214.8, y: 554.8, type: 'check' },
    checkPrevMaternity: { label: 'ติ๊ก ครั้งสุดท้าย: คลอดบุตร', x: 289.4, y: 554.8, type: 'check' },
    prevStart: { label: 'ครั้งสุดท้าย ตั้งแต่', x: 487.4, y: 554.5 },
    prevEnd: { label: 'ครั้งสุดท้าย ถึง', x: 172.0, y: 535.0 },
    prevDays: { label: 'ครั้งสุดท้าย จำนวนวัน', x: 299.2, y: 535.0 },
    prevWorkDays: { label: 'ครั้งสุดท้าย วันทำการ', x: 364.4, y: 535.0 },
    contactL1: { label: 'ติดต่อได้ที่ (บรรทัด 1)', x: 222.0, y: 515.5, align: 'left' },
    contactL2: { label: 'ติดต่อได้ที่ (บรรทัด 2)', x: 88.0, y: 496.0, align: 'left' },
    phone: { label: 'หมายเลขโทรศัพท์', x: 164.0, y: 476.5, align: 'left' },
    signName: { label: 'ชื่อผู้ลงนาม', x: 415.4, y: 380.5 },
    signDay: { label: 'วันที่ลงนาม (วัน)', x: 333.9, y: 361.0 },
    signMonth: { label: 'วันที่ลงนาม (เดือน)', x: 400.2, y: 361.0 },
    signYear: { label: 'วันที่ลงนาม (พ.ศ.)', x: 469.1, y: 361.0 },
    fiscalYear: { label: 'ปีงบประมาณ', x: 225.8, y: 253.0 },
    statRowSick: { label: 'ตารางสถิติ: แถวป่วย', x: 146.5, y: 207.2 },
    statRowPersonal: { label: 'ตารางสถิติ: แถวกิจส่วนตัว', x: 146.5, y: 190.8 },
    statRowMaternity: { label: 'ตารางสถิติ: แถวคลอดบุตร', x: 146.5, y: 174.5 },
    statCol0: { label: 'ตารางสถิติ: ลามาแล้ว (ครั้ง)', x: 146.5, y: 207.2 },
    statCol1: { label: 'ตารางสถิติ: ลามาแล้ว (วัน)', x: 170.5, y: 207.2 },
    statCol2: { label: 'ตารางสถิติ: ลาครั้งนี้ (ครั้ง)', x: 194.6, y: 207.2 },
    statCol3: { label: 'ตารางสถิติ: ลาครั้งนี้ (วัน)', x: 218.6, y: 207.2 },
    statCol4: { label: 'ตารางสถิติ: รวม (ครั้ง)', x: 242.6, y: 207.2 },
    statCol5: { label: 'ตารางสถิติ: รวม (วัน)', x: 269.6, y: 207.2 },
  },
  cancel: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    dateDay: { label: 'วันที่ (วัน)', x: 369.1, y: 740.5 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 427.2, y: 740.5 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 483.1, y: 740.5 },
    name: { label: 'ชื่อผู้ขอยกเลิก', x: 362.1, y: 650.5 },
    title: { label: 'ตำแหน่ง', x: 193.8, y: 631.0 },
    department: { label: 'สังกัด', x: 409.9, y: 631.0 },
    leaveType: { label: 'ประเภทการลาที่ได้รับอนุญาต', x: 234.1, y: 611.5 },
    origStart: { label: 'วันที่เริ่มลาเดิม', x: 444.1, y: 611.5 },
    origEnd: { label: 'วันที่สิ้นสุดลาเดิม', x: 213.2, y: 592.0 },
    origDays: { label: 'จำนวนวันลาเดิม', x: 352.0, y: 592.0 },
    reasonL1: { label: 'เหตุผลยกเลิก (บรรทัด 1)', x: 256.0, y: 566.5, align: 'left' },
    reasonL2: { label: 'เหตุผลยกเลิก (บรรทัด 2)', x: 88.0, y: 547.0, align: 'left' },
    reasonL3: { label: 'เหตุผลยกเลิก (บรรทัด 3)', x: 88.0, y: 527.5, align: 'left' },
    cancelType: { label: 'ประเภทการลาที่ยกเลิก', x: 231.5, y: 508.0 },
    cancelStart: { label: 'วันที่เริ่มยกเลิก', x: 442.8, y: 508.0 },
    cancelEnd: { label: 'วันที่สิ้นสุดยกเลิก', x: 212.0, y: 488.5 },
    cancelDays: { label: 'จำนวนวันยกเลิก', x: 358.3, y: 488.5 },
    signName: { label: 'ชื่อผู้ลงนาม', x: 406.8, y: 423.5 },
    approverName: { label: 'ชื่อผู้อนุมัติ', x: 400.7, y: 130.0 },
    approverDept: { label: 'หน่วยงานผู้อนุมัติ', x: 404.6, y: 113.0 },
    approverDay: { label: 'วันที่อนุมัติ (วัน)', x: 331.8, y: 96.0 },
    approverMonth: { label: 'วันที่อนุมัติ (เดือน)', x: 395.7, y: 96.0 },
    approverYear: { label: 'วันที่อนุมัติ (พ.ศ.)', x: 458.4, y: 96.0 },
  },
  ordination: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    writtenAt: { label: 'เขียนที่', x: 460.7, y: 732.5 },
    dateDay: { label: 'วันที่ (วัน)', x: 337.0, y: 713.5 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 414.8, y: 713.5 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 512.3, y: 713.5 },
    name: { label: 'ชื่อผู้ขอลา', x: 268.8, y: 632.5 },
    title: { label: 'ตำแหน่ง', x: 471.0, y: 632.5 },
    department: { label: 'สังกัด', x: 118.0, y: 613.5, align: 'left' },
    birthDate: { label: 'เกิดวันที่', x: 205.8, y: 594.5 },
    govStartDate: { label: 'เข้ารับราชการเมื่อวันที่', x: 464.1, y: 594.5 },
    templeName: { label: 'อุปสมบท ณ วัด', x: 187.8, y: 556.5 },
    templeLoc: { label: 'วัดตั้งอยู่ ณ', x: 352.1, y: 556.5 },
    ordainDate: { label: 'กำหนดวันที่อุปสมบท', x: 500.1, y: 556.5 },
    stayTempleName: { label: 'จำพรรษาอยู่ ณ วัด', x: 282.0, y: 537.5 },
    stayTempleLoc: { label: 'วัดจำพรรษาตั้งอยู่ ณ', x: 475.8, y: 537.5 },
    thisDays: { label: 'มีกำหนด (วัน)', x: 246.2, y: 518.5 },
    startDate: { label: 'ตั้งแต่วันที่', x: 365.2, y: 518.5 },
    endDate: { label: 'ถึงวันที่', x: 494.9, y: 518.5 },
    signName: { label: 'ชื่อผู้ลงนาม', x: 402.5, y: 430.5 },
  },
  hajj: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    writtenAt: { label: 'เขียนที่', x: 460.7, y: 737.0 },
    dateDay: { label: 'วันที่ (วัน)', x: 337.0, y: 718.0 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 414.8, y: 718.0 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 512.3, y: 718.0 },
    name: { label: 'ชื่อผู้ขอลา', x: 268.8, y: 637.0 },
    title: { label: 'ตำแหน่ง', x: 471.0, y: 637.0 },
    department: { label: 'สังกัด', x: 118.0, y: 618.0, align: 'left' },
    govStartDate: { label: 'เข้ารับราชการเมื่อวันที่', x: 188.0, y: 599.5, align: 'left' },
    startDate: { label: 'ตั้งแต่วันที่', x: 480.3, y: 561.0 },
    endDate: { label: 'ถึงวันที่', x: 200.8, y: 542.0 },
    thisDays: { label: 'มีกำหนด (วัน)', x: 343.0, y: 542.0 },
    signName: { label: 'ชื่อผู้ลงนาม', x: 402.5, y: 454.0 },
  },
  paternity: {
    requestId: { label: 'เลขที่คำขอ (มุมซ้ายบน)', x: 42.0, y: 812.0, align: 'left' },
    writtenAt: { label: 'เขียนที่', x: 460.8, y: 770.0 },
    dateDay: { label: 'วันที่ (วัน)', x: 349.5, y: 746.0 },
    dateMonth: { label: 'วันที่ (เดือน)', x: 429.1, y: 746.0 },
    dateYear: { label: 'วันที่ (พ.ศ.)', x: 514.1, y: 746.0 },
    addressee: { label: 'เรียน', x: 122.0, y: 698.0, align: 'left' },
    name: { label: 'ชื่อผู้ขอลา', x: 285.7, y: 674.0 },
    title: { label: 'ตำแหน่ง', x: 471.7, y: 674.0 },
    level: { label: 'ระดับ', x: 176.2, y: 649.5 },
    department: { label: 'สังกัด', x: 266.0, y: 649.5, align: 'left' },
    wifeName: { label: 'ชื่อภริยา', x: 439.3, y: 625.5 },
    deliveryDay: { label: 'วันคลอดบุตร (วัน)', x: 190.8, y: 601.5 },
    deliveryMonth: { label: 'วันคลอดบุตร (เดือน)', x: 249.2, y: 601.5 },
    deliveryYear: { label: 'วันคลอดบุตร (พ.ศ.)', x: 307.9, y: 601.5 },
    startDay: { label: 'วันเริ่มลา (วัน)', x: 121.2, y: 577.5 },
    startMonth: { label: 'วันเริ่มลา (เดือน)', x: 179.6, y: 577.5 },
    startYear: { label: 'วันเริ่มลา (พ.ศ.)', x: 238.2, y: 577.5 },
    endDay: { label: 'วันสิ้นสุดลา (วัน)', x: 296.2, y: 577.5 },
    endMonth: { label: 'วันสิ้นสุดลา (เดือน)', x: 354.4, y: 577.5 },
    endYear: { label: 'วันสิ้นสุดลา (พ.ศ.)', x: 413.1, y: 577.5 },
    thisDays: { label: 'มีกำหนด (วันทำการ)', x: 481.8, y: 577.5 },
    contactL1: { label: 'ติดต่อได้ที่ (บรรทัด 1)', x: 234.0, y: 553.5, align: 'left' },
    contactL2: { label: 'ติดต่อได้ที่ (บรรทัด 2)', x: 94.0, y: 529.5, align: 'left' },
    phone: { label: 'หมายเลขโทรศัพท์', x: 412.0, y: 529.5, align: 'left' },
    signName: { label: 'ชื่อผู้ลงนาม', x: 429.6, y: 457.0 },
  },
};

/**
 * รวมค่าพิกัดเริ่มต้นกับค่าที่ผู้ใช้ปรับไว้ใน localStorage (หรือ customOverrides ที่ส่งเข้ามา)
 */
export function getPdfLayouts(customOverrides = null) {
  let saved = {};
  if (customOverrides && typeof customOverrides === 'object') {
    saved = customOverrides;
  } else {
    try {
      saved = JSON.parse(localStorage.getItem(PDF_LAYOUT_STORAGE_KEY) || '{}') || {};
    } catch (e) {
      saved = {};
    }
  }

  const result = {};
  Object.keys(PDF_LAYOUT_DEFAULTS).forEach((form) => {
    result[form] = {};
    Object.entries(PDF_LAYOUT_DEFAULTS[form]).forEach(([key, def]) => {
      const override = saved?.[form]?.[key] || {};
      const x = Number(override.x);
      const y = Number(override.y);
      const size = Number(override.size);
      const defaultSize = def.size ?? PDF_DEFAULT_FONT_SIZE;
      result[form][key] = {
        ...def,
        x: Number.isFinite(x) ? x : def.x,
        y: Number.isFinite(y) ? y : def.y,
        ...(def.type !== 'check'
          ? { size: Number.isFinite(size) && size >= 6 && size <= 40 ? size : defaultSize }
          : {}),
      };
    });
  });
  return result;
}

export function savePdfLayoutsToLocal(layouts) {
  try {
    if (!layouts) {
      localStorage.removeItem(PDF_LAYOUT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PDF_LAYOUT_STORAGE_KEY, JSON.stringify(layouts));
  } catch (e) {
    // ignore storage errors
  }
}

/**
 * แปลงรหัสคำขอเป็นรูปแบบเลขที่คำขอ SL-0000 (เช่น SL-0001, SL-0015)
 */
export function formatPdfRequestId(reqOrId) {
  const raw = reqOrId && typeof reqOrId === 'object' ? reqOrId.id : reqOrId;
  if (raw === undefined || raw === null) return '';
  const str = String(raw).trim();
  if (!str) return '';
  if (str.toUpperCase() === 'PREVIEW') return 'SL-0000';
  const slMatch = str.match(/^SL-(\d+)$/i);
  if (slMatch) return `SL-${slMatch[1].padStart(4, '0')}`;
  const reqMatch = str.match(/^req-(\d+)$/i);
  if (reqMatch) return `SL-${reqMatch[1].padStart(4, '0')}`;
  if (/^\d+$/.test(str)) return `SL-${str.padStart(4, '0')}`;
  if (str.startsWith('SL-') || str.startsWith('sl-')) return str.toUpperCase();
  return `SL-${str}`;
}

/**
 * Robust Thai Date Parser Helper
 */
function parseDateParts(dateVal, fallbackDate = new Date()) {
  if (!dateVal) {
    const d = fallbackDate;
    return {
      day: d.getDate(),
      month: MONTHS_THAI_FULL[d.getMonth()],
      shortMonth: MONTHS_THAI_SHORT_LIST[d.getMonth()],
      year: d.getFullYear() + 543,
    };
  }

  // ISO Date string: '2026-11-20'
  if (typeof dateVal === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(dateVal.trim())) {
    const parts = dateVal.trim().split('-');
    if (parts.length >= 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const validM = m >= 0 && m < 12 ? m : fallbackDate.getMonth();
      return {
        day: isNaN(day) ? fallbackDate.getDate() : day,
        month: MONTHS_THAI_FULL[validM],
        shortMonth: MONTHS_THAI_SHORT_LIST[validM],
        year: (isNaN(y) ? fallbackDate.getFullYear() : y) + 543,
      };
    }
  }

  // Thai Date String: '20 พ.ย. 2569' or '20 พฤศจิกายน 2569'
  if (typeof dateVal === 'string') {
    const match = dateVal.match(/(\d+)\s+([^\s]+)\s+(\d+)/);
    if (match) {
      const d = parseInt(match[1], 10);
      const mStr = match[2];
      const y = parseInt(match[3], 10);
      const mIdx =
        MONTHS_THAI_SHORT_MAP[mStr] !== undefined
          ? MONTHS_THAI_SHORT_MAP[mStr]
          : MONTHS_THAI_FULL.indexOf(mStr);
      return {
        day: d,
        month: mIdx >= 0 ? MONTHS_THAI_FULL[mIdx] : mStr,
        shortMonth: mIdx >= 0 ? MONTHS_THAI_SHORT_LIST[mIdx] : mStr,
        year: y,
      };
    }
  }

  const d = new Date(dateVal);
  if (!isNaN(d.getTime())) {
    return {
      day: d.getDate(),
      month: MONTHS_THAI_FULL[d.getMonth()],
      shortMonth: MONTHS_THAI_SHORT_LIST[d.getMonth()],
      year: d.getFullYear() + 543,
    };
  }

  return {
    day: fallbackDate.getDate(),
    month: MONTHS_THAI_FULL[fallbackDate.getMonth()],
    shortMonth: MONTHS_THAI_SHORT_LIST[fallbackDate.getMonth()],
    year: fallbackDate.getFullYear() + 543,
  };
}

export function getLeaveCategory(req) {
  if (!req) return 'other';
  if (
    req.typeKey === 'vacation' ||
    (req.type && (req.type.includes('พักผ่อน') || req.type.includes('พักร้อน')))
  ) {
    return 'vacation';
  }
  if (req.typeKey === 'paternity' || (req.type && req.type.includes('ภริยา'))) {
    return 'paternity';
  }
  if (
    req.ordinationSubType === 'hajj' ||
    req.typeKey === 'hajj' ||
    (req.type && req.type.includes('ฮัจย์') && !req.type.includes('อุปสมบท')) ||
    ((req.typeKey === 'ordination' || (req.type && req.type.includes('อุปสมบท'))) &&
      typeof req.reason === 'string' &&
      req.reason.includes('ฮัจย์'))
  ) {
    return 'hajj';
  }
  if (
    req.ordinationSubType === 'ordination' ||
    req.typeKey === 'ordination' ||
    (req.type && req.type.includes('อุปสมบท'))
  ) {
    return 'ordination';
  }
  if (req.typeKey === 'sick' || (req.type && req.type.includes('ป่วย'))) {
    return 'sick';
  }
  if (req.typeKey === 'personal' || (req.type && req.type.includes('กิจ'))) {
    return 'personal';
  }
  if (req.typeKey === 'maternity' || (req.type && req.type.includes('คลอด'))) {
    return 'maternity';
  }
  return 'other';
}

function isVacationLeaveRequest(req) {
  return getLeaveCategory(req) === 'vacation';
}

export function isSickPersonalMaternityRequest(req) {
  const cat = getLeaveCategory(req);
  return cat === 'sick' || cat === 'personal' || cat === 'maternity';
}

function formatLeaveDays(val) {
  const n = Number(val) || 0;
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(1)));
}

function parseComparableTimestamp(req) {
  if (!req) return 0;
  const src = req.startDate || req.appliedDate;
  if (!src) return 0;

  if (typeof src === 'string' && /^\d{4}-\d{1,2}-\d{1,2}/.test(src.trim())) {
    const parts = src.trim().split('-');
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m, d).getTime();
    }
  }

  if (typeof src === 'string') {
    const match = src.match(/(\d+)\s+([^\s]+)\s+(\d+)/);
    if (match) {
      const d = parseInt(match[1], 10);
      const mStr = match[2];
      let y = parseInt(match[3], 10);
      if (y > 2400) y -= 543;
      const mIdx =
        MONTHS_THAI_SHORT_MAP[mStr] !== undefined
          ? MONTHS_THAI_SHORT_MAP[mStr]
          : MONTHS_THAI_FULL.indexOf(mStr);
      if (!isNaN(y) && mIdx >= 0 && !isNaN(d)) {
        return new Date(y, mIdx, d).getTime();
      }
    }
  }

  const parsed = new Date(src);
  return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

/**
 * Fix zero-width Thai combining marks (e.g. GSUB-substituted tone marks/vowels)
 * so PDF viewers don't apply default width 1000 and create phantom spaces.
 */
async function fixZeroWidthGlyphs(pdfDoc, pdfFont) {
  await pdfFont.embed();
  const fkFont = pdfFont.embedder?.font;
  const fObj = pdfFont.ref ? pdfDoc.context.lookup(pdfFont.ref) : null;
  if (!fkFont || !fObj) return;
  const descArr = fObj.get(PDFName.of('DescendantFonts'));
  if (!descArr || typeof descArr.get !== 'function') return;
  const desc = pdfDoc.context.lookup(descArr.get(0));
  const wArr = desc?.get(PDFName.of('W'));
  if (!wArr) return;
  for (let id = 0; id < fkFont.numGlyphs; id++) {
    if (fkFont.getGlyph(id).advanceWidth === 0) {
      wArr.push(PDFNumber.of(id));
      wArr.push(pdfDoc.context.obj([0]));
    }
  }
}

// Live in-memory context snapshot synced from LeaveContext (Cloudflare D1 live state)
let livePdfContext = {
  leaveRequests: [],
  employees: [],
  currentUser: null,
  quotas: null,
};

export function syncPdfContextData({ leaveRequests, employees, currentUser, quotas } = {}) {
  if (Array.isArray(leaveRequests)) livePdfContext.leaveRequests = leaveRequests;
  if (Array.isArray(employees)) livePdfContext.employees = employees;
  if (currentUser !== undefined) livePdfContext.currentUser = currentUser;
  if (quotas !== undefined) livePdfContext.quotas = quotas;
}

function cleanNumericId(val) {
  if (val === null || val === undefined || val === '') return '';
  const m = String(val).match(/\d+/);
  return m ? m[0] : '';
}

function isApprovedLeaveStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  return s === 'อนุมัติ' || s === 'approved';
}

function normalizePersonName(name) {
  return String(name || '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

function parseTimestampAny(val) {
  if (!val) return 0;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.getTime();
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (isoMatch) {
      let y = parseInt(isoMatch[1], 10);
      if (y > 2400) y -= 543;
      const m = parseInt(isoMatch[2], 10) - 1;
      const d = parseInt(isoMatch[3], 10);
      const hh = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
      const mm = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
      const ss = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
      return new Date(y, m, d, hh, mm, ss).getTime();
    }
    const thaiMatch = trimmed.match(/(\d{1,2})\s+([^\s]+)\s+(\d{4})/);
    if (thaiMatch) {
      const d = parseInt(thaiMatch[1], 10);
      const mStr = thaiMatch[2];
      let y = parseInt(thaiMatch[3], 10);
      if (y > 2400) y -= 543;
      const mIdx =
        MONTHS_THAI_SHORT_MAP[mStr] !== undefined
          ? MONTHS_THAI_SHORT_MAP[mStr]
          : MONTHS_THAI_FULL.indexOf(mStr);
      if (!Number.isNaN(y) && mIdx >= 0 && !Number.isNaN(d)) {
        const timeMatch = trimmed.match(/(\d{1,2}):(\d{2})/);
        const hh = timeMatch ? parseInt(timeMatch[1], 10) : 0;
        const mm = timeMatch ? parseInt(timeMatch[2], 10) : 0;
        return new Date(y, mIdx, d, hh, mm).getTime();
      }
    }
  }
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function getRequestFiscalYearBE(req) {
  const ts =
    parseTimestampAny(req?.startDate) ||
    parseTimestampAny(req?.dateRange) ||
    parseTimestampAny(req?.appliedDate) ||
    Date.now();
  return getFiscalYearInfo(new Date(ts)).fiscalYearBE;
}

function isSameEmployeeEntity(emp, req) {
  if (!emp || !req) return false;
  const reqUid = cleanNumericId(req.userId ?? req.user_id);
  const empUid = cleanNumericId(emp.raw_id ?? emp.userId ?? emp.id);
  if (reqUid && empUid && reqUid === empUid) return true;
  if (
    req.employeeId &&
    ((emp.employeeId && String(emp.employeeId).toLowerCase() === String(req.employeeId).toLowerCase()) ||
      (emp.id && String(emp.id).toLowerCase() === String(req.employeeId).toLowerCase()))
  ) {
    return true;
  }
  const reqEmail = String(req.employeeEmail || req.email || '').trim().toLowerCase();
  const empEmail = String(emp.email || '').trim().toLowerCase();
  if (reqEmail && empEmail && reqEmail === empEmail) return true;
  const reqName = normalizePersonName(req.employeeName);
  const empName = normalizePersonName(emp.name);
  if (reqName && empName && reqName === empName) return true;
  return false;
}

function isSameEmployeeRequest(r, req, empFromList, employeeName) {
  if (!r || !req) return false;
  const rUid = cleanNumericId(r.userId ?? r.user_id);
  const reqUid = cleanNumericId(req.userId ?? req.user_id ?? empFromList?.raw_id);
  if (rUid && reqUid && rUid === reqUid) return true;
  if (
    r.employeeId &&
    ((req.employeeId && String(r.employeeId).toLowerCase() === String(req.employeeId).toLowerCase()) ||
      (empFromList?.employeeId && String(r.employeeId).toLowerCase() === String(empFromList.employeeId).toLowerCase()) ||
      (empFromList?.id && String(r.employeeId).toLowerCase() === String(empFromList.id).toLowerCase()))
  ) {
    return true;
  }
  const rEmail = String(r.employeeEmail || r.email || '').trim().toLowerCase();
  const reqEmail = String(req.employeeEmail || req.email || empFromList?.email || '').trim().toLowerCase();
  if (rEmail && reqEmail && rEmail === reqEmail) return true;
  const rName = normalizePersonName(r.employeeName);
  const targetName = normalizePersonName(req.employeeName || employeeName || empFromList?.name);
  if (rName && targetName && rName === targetName) return true;
  return false;
}

function isRequestPriorTo(r, req) {
  // หากคำขอปัจจุบันยังไม่ได้รับอนุมัติ (เช่น PREVIEW / ยังไม่ยื่นเอกสาร / อยู่ระหว่างตรวจสอบ)
  // คำขออื่นที่ได้รับอนุมัติแล้วในปีงบประมาณเดียวกันทั้งหมดถือว่า "ลามาแล้ว"
  if (!isApprovedLeaveStatus(req?.status) || String(req?.id) === 'PREVIEW') {
    return true;
  }
  const rTime = parseComparableTimestamp(r);
  const reqTime = parseComparableTimestamp(req);
  if (rTime && reqTime) {
    if (rTime < reqTime) return true;
    if (rTime > reqTime) return false;
  }
  // Same startDate (or missing date): break tie using createdAt/appliedDate or numeric ID
  const rCreated = parseTimestampAny(r.createdAt || r.appliedDate);
  const reqCreated = parseTimestampAny(req.createdAt || req.appliedDate);
  if (rCreated && reqCreated && rCreated !== reqCreated) {
    return rCreated < reqCreated;
  }
  const rIdNum = Number(cleanNumericId(r.raw_id ?? r.id) || 0);
  const reqIdNum = Number(cleanNumericId(req.raw_id ?? req.id) || 0);
  if (rIdNum && reqIdNum && rIdNum !== reqIdNum) {
    return rIdNum < reqIdNum;
  }
  return false;
}

function getAllLiveRequests(req) {
  if (Array.isArray(req?.allRequests) && req.allRequests.length > 0) {
    return req.allRequests;
  }
  if (Array.isArray(livePdfContext.leaveRequests) && livePdfContext.leaveRequests.length > 0) {
    return livePdfContext.leaveRequests;
  }
  try {
    const rawReqs = localStorage.getItem('smartleave_requests');
    if (rawReqs) {
      const parsed = JSON.parse(rawReqs);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

/**
 * Resolve shared base employee profile from SmartLeave live state / localStorage / req
 */
function resolveEmployeeBaseProfile(req) {
  let savedUser = livePdfContext.currentUser || null;
  let savedEmployees = Array.isArray(livePdfContext.employees) && livePdfContext.employees.length > 0
    ? livePdfContext.employees
    : [];
  let savedQuotas = livePdfContext.quotas || null;

  if (!savedUser) {
    try {
      const rawUser = localStorage.getItem('smartleave_user');
      if (rawUser) savedUser = JSON.parse(rawUser);
    } catch (e) {}
  }

  if (savedEmployees.length === 0) {
    try {
      const rawEmployees =
        localStorage.getItem('smartleave_employees') || localStorage.getItem('leaveflow_employees');
      if (rawEmployees) savedEmployees = JSON.parse(rawEmployees) || [];
    } catch (e) {}
  }

  if (!savedQuotas) {
    try {
      const rawQuotas =
        localStorage.getItem('smartleave_quotas') || localStorage.getItem('leaveflow_quotas');
      if (rawQuotas) savedQuotas = JSON.parse(rawQuotas);
    } catch (e) {}
  }

  const empFromList = Array.isArray(savedEmployees)
    ? savedEmployees.find((e) => isSameEmployeeEntity(e, req))
    : null;

  const isCurrentUser = Boolean(savedUser && isSameEmployeeEntity(savedUser, req));

  // Merge user profile: active savedUser takes priority if matching, then employee directory, then req itself
  const employeeName =
    req.employeeName || (isCurrentUser ? savedUser.name : null) || empFromList?.name || 'พนักงาน';

  const title =
    req.title || (isCurrentUser ? savedUser.title : null) || empFromList?.title || 'พนักงาน';

  const profileDept = (isCurrentUser ? savedUser.department : null) || empFromList?.department || '';
  const reqDept = req.department || '';
  const department =
    profileDept && profileDept.length >= reqDept.length
      ? profileDept
      : reqDept || profileDept || 'สำนักงานสหกรณ์จังหวัดขอนแก่น';

  const phone = req.phone || (isCurrentUser ? savedUser.phone : null) || empFromList?.phone || '';
  const email = req.email || (isCurrentUser ? savedUser.email : null) || empFromList?.email || '';
  const approverName = req.approver || '';

  return {
    savedUser,
    savedEmployees,
    savedQuotas,
    empFromList,
    isCurrentUser,
    employeeName,
    title,
    department,
    phone,
    email,
    approverName,
  };
}

/**
 * Resolve full existing employee profile, leave balance, and statistics from live D1 state
 */
function resolveVacationEmployeeData(req) {
  const {
    savedUser,
    savedQuotas,
    empFromList,
    isCurrentUser,
    employeeName,
    title,
    department,
    phone,
    email,
    approverName,
  } = resolveEmployeeBaseProfile(req);

  const empType =
    req.employmentType ||
    (isCurrentUser ? savedUser?.employmentType : null) ||
    empFromList?.employmentType ||
    'ข้าราชการ';
  const empYearsOfService = Math.max(
    0,
    Number(
      req.yearsOfService ??
        (isCurrentUser ? savedUser?.yearsOfService ?? savedUser?.years_of_service : null) ??
        empFromList?.yearsOfService ??
        empFromList?.years_of_service ??
        0
    ) || 0
  );
  const ruleVacMaxTotal =
    empType === 'พนักงานราชการ'
      ? empYearsOfService >= 1
        ? 15
        : 10
      : empYearsOfService >= 10
      ? 30
      : empYearsOfService >= 1
      ? 20
      : 10;

  const empVacLimit =
    empFromList?.vacationLimit !== undefined && empFromList?.vacationLimit !== null
      ? Number(empFromList.vacationLimit)
      : isCurrentUser && savedQuotas?.vacation?.limit !== undefined
      ? Number(savedQuotas.vacation.limit)
      : ruleVacMaxTotal;

  const explicitAccumulated =
    req.accumulatedVacation ??
    (isCurrentUser ? savedUser?.accumulatedVacation : null) ??
    empFromList?.accumulatedVacation;

  let annualQuota = 10;
  let accumulatedDays = 0;
  if (empVacLimit > 10) {
    annualQuota = 10;
    accumulatedDays = empVacLimit - 10;
  } else {
    annualQuota = Math.max(0, empVacLimit);
    accumulatedDays = 0;
  }
  const totalQuota = accumulatedDays + annualQuota;
  const thisLeaveDays = Number(req.days) || 1;

  // คำนวณ "ลามาแล้ว" จากประวัติคำขอลาพักผ่อนที่ได้รับอนุมัติจริงในปีงบประมาณเดียวกัน (ก่อนคำขอนี้)
  const allRequests = getAllLiveRequests(req);
  const reqFiscalYearBE = getRequestFiscalYearBE(req);
  const currentFiscalYearBE = getFiscalYearInfo(new Date()).fiscalYearBE;

  const sameEmpApprovedVacationsInFY = allRequests.filter((r) => {
    if (!r || !isApprovedLeaveStatus(r.status)) return false;
    if (getLeaveCategory(r) !== 'vacation') return false;
    if (!isSameEmployeeRequest(r, req, empFromList, employeeName)) return false;
    if (Number(r.days || 0) <= 0) return false;
    const rFy = getRequestFiscalYearBE(r);
    return rFy === reqFiscalYearBE;
  });

  const priorApprovedVacations = sameEmpApprovedVacationsInFY.filter(
    (r) => String(r.id) !== String(req.id) && isRequestPriorTo(r, req)
  );

  const priorDaysFromRequests = priorApprovedVacations.reduce(
    (sum, r) => sum + (Number(r.days) || 0),
    0
  );
  const allApprovedVacDaysInRequests = sameEmpApprovedVacationsInFY.reduce(
    (sum, r) => sum + (Number(r.days) || 0),
    0
  );

  let previouslyUsed = 0;
  if (req.previouslyUsed !== undefined && req.previouslyUsed !== null) {
    previouslyUsed = Number(req.previouslyUsed) || 0;
  } else {
    // ตรวจสอบยอดใช้ไปจากโควตาพนักงาน (เฉพาะปีงบประมาณปัจจุบัน) เพื่อรองรับกรณีแอดมินตั้งค่ายอดใช้ไปเริ่มต้นแบบ manual
    const empUsedTotal =
      reqFiscalYearBE === currentFiscalYearBE
        ? empFromList?.vacationUsed !== undefined && empFromList?.vacationUsed !== null
          ? Number(empFromList.vacationUsed) || 0
          : isCurrentUser && savedQuotas?.vacation?.used !== undefined
          ? Number(savedQuotas.vacation.used) || 0
          : 0
        : 0;

    if (sameEmpApprovedVacationsInFY.length === 0 && empUsedTotal > 0) {
      previouslyUsed = isApprovedLeaveStatus(req.status)
        ? Math.max(0, Number((empUsedTotal - thisLeaveDays).toFixed(2)))
        : Number(empUsedTotal.toFixed(2));
    } else {
      const manualBaselineExtra = Math.max(0, empUsedTotal - allApprovedVacDaysInRequests);
      previouslyUsed = Number((priorDaysFromRequests + manualBaselineExtra).toFixed(2));
    }
  }

  const totalUsedWithThis = Number((previouslyUsed + thisLeaveDays).toFixed(2));

  const substitute =
    req.substitute && req.substitute !== '-' && req.substitute !== 'ไม่มี'
      ? String(req.substitute).trim()
      : '';

  const cleanContact = req.contactAddress
    ? String(req.contactAddress).replace(/[\r\n]+/g, ' ').trim()
    : '';
  const cleanReason = req.reason ? String(req.reason).replace(/[\r\n]+/g, ' ').trim() : '';
  let contactLine = '';
  if (cleanContact) {
    contactLine = cleanContact;
  } else if (cleanReason && phone) {
    contactLine = `${cleanReason} (โทร. ${phone})`;
  } else if (cleanReason && email) {
    contactLine = `${cleanReason} (ติดต่อ: ${email})`;
  } else if (cleanReason) {
    contactLine = cleanReason;
  } else if (phone) {
    contactLine = `ติดต่อได้ที่เบอร์โทรศัพท์ ${phone}`;
  } else if (email) {
    contactLine = `ติดต่อได้ที่อีเมล ${email}`;
  } else {
    contactLine = 'ติดต่อได้ทางระบบ SmartLeave';
  }

  return {
    employeeName,
    title,
    department,
    phone,
    email,
    accumulatedDays,
    annualQuota,
    totalQuota,
    previouslyUsed,
    thisLeaveDays,
    totalUsedWithThis,
    substitute,
    approverName,
    contactLine,
  };
}

/**
 * Resolve existing employee profile, leave reason, previous leave of same type, and statistics
 * for "แบบใบลาป่วย ลาคลอดบุตร ลากิจส่วนตัว"
 */
function resolveSickPersonalMaternityData(req) {
  const category = getLeaveCategory(req);
  const {
    empFromList,
    isCurrentUser,
    savedQuotas,
    employeeName,
    title,
    department,
    phone,
    email,
    approverName,
  } = resolveEmployeeBaseProfile(req);

  const thisLeaveDays = Number(req.days) || 1;
  const reasonText = req.reason ? String(req.reason).replace(/[\r\n]+/g, ' ').trim() : '-';

  let contactLine = '';
  if (req.contactAddress && String(req.contactAddress).trim()) {
    contactLine = String(req.contactAddress).replace(/[\r\n]+/g, ' ').trim();
  } else if (email) {
    contactLine = `ติดต่อได้ทางระบบ SmartLeave หรืออีเมล ${email}`;
  } else {
    contactLine = `ติดต่อได้ทางระบบ SmartLeave (${department})`;
  }

  const phoneText = phone || '-';

  // ดึงคำขอลาทั้งหมดจากฐานข้อมูลสด (livePdfContext) เพื่อคำนวณสถิติ "ลามาแล้ว" ให้ตรง 100%
  const allRequests = getAllLiveRequests(req);
  const reqFiscalYearBE = getRequestFiscalYearBE(req);

  const sameEmpApprovedInFY = allRequests.filter((r) => {
    if (!r || !isApprovedLeaveStatus(r.status)) return false;
    if (!isSameEmployeeRequest(r, req, empFromList, employeeName)) return false;
    if (Number(r.days || 0) <= 0) return false;
    const rFy = getRequestFiscalYearBE(r);
    return rFy === reqFiscalYearBE;
  });

  const priorApproved = sameEmpApprovedInFY
    .filter((r) => String(r.id) !== String(req.id) && isRequestPriorTo(r, req))
    .sort((a, b) => parseComparableTimestamp(b) - parseComparableTimestamp(a));

  // Previous leave of the SAME category (for "ข้าพเจ้าได้ลา ... ครั้งสุดท้ายตั้งแต่วันที่ ...")
  let prevLeave = null;
  if (req.lastLeave && (req.lastLeave.startDate || req.lastLeave.days !== undefined)) {
    prevLeave = req.lastLeave;
  } else {
    const sameCatPrior = priorApproved.filter((r) => getLeaveCategory(r) === category);
    if (sameCatPrior.length > 0) {
      prevLeave = sameCatPrior[0];
    }
  }

  // Build statistics rows for ป่วย / กิจส่วนตัว / คลอดบุตร
  const buildRowStats = (cat) => {
    const catPrior = priorApproved.filter((r) => getLeaveCategory(r) === cat);
    const catAllApproved = sameEmpApprovedInFY.filter((r) => getLeaveCategory(r) === cat);
    const prevCount = catPrior.length;
    const priorDaysFromReqs = catPrior.reduce((sum, r) => sum + (Number(r.days) || 0), 0);
    const allDaysFromReqs = catAllApproved.reduce((sum, r) => sum + (Number(r.days) || 0), 0);

    const empCatUsed =
      cat === 'sick'
        ? Number(empFromList?.sickUsed ?? (isCurrentUser ? savedQuotas?.sick?.used : 0) ?? 0)
        : cat === 'personal'
        ? Number(empFromList?.personalUsed ?? (isCurrentUser ? savedQuotas?.personal?.used : 0) ?? 0)
        : Number(empFromList?.maternityUsed ?? (isCurrentUser ? savedQuotas?.maternity?.used : 0) ?? 0);

    const manualExtra = Math.max(0, empCatUsed - allDaysFromReqs);
    const prevDays = Number((priorDaysFromReqs + manualExtra).toFixed(2));
    const isActive = cat === category;

    if (isActive) {
      return {
        isActive: true,
        prevCount: String(prevCount),
        prevDays: formatLeaveDays(prevDays),
        thisCount: '1',
        thisDays: formatLeaveDays(thisLeaveDays),
        totalCount: String(prevCount + 1),
        totalDays: formatLeaveDays(prevDays + thisLeaveDays),
      };
    }

    return {
      isActive: false,
      prevCount: String(prevCount),
      prevDays: formatLeaveDays(prevDays),
      thisCount: '-',
      thisDays: '-',
      totalCount: String(prevCount),
      totalDays: formatLeaveDays(prevDays),
    };
  };

  return {
    category,
    employeeName,
    title,
    department,
    phoneText,
    email,
    approverName,
    thisLeaveDays,
    reasonText,
    contactLine,
    prevLeave,
    stats: {
      sick: buildRowStats('sick'),
      personal: buildRowStats('personal'),
      maternity: buildRowStats('maternity'),
    },
  };
}

/**
 * Safely strip characters unsupported by Sarabun font (e.g. emojis / variation selectors)
 * to prevent encoding crashes or .notdef square boxes.
 */
function sanitizeTextForFont(font, text) {
  const normalized = String(text || '').replace(/[\r\n\t]+/g, ' ').trim();
  const fkFont = font?.embedder?.font;
  let safe = '';
  for (const ch of normalized) {
    const cp = ch.codePointAt(0);
    if (!cp || cp === 0xfe0e || cp === 0xfe0f || cp === 0x200d) continue;
    try {
      if (fkFont && typeof fkFont.glyphForCodePoint === 'function') {
        const glyph = fkFont.glyphForCodePoint(cp);
        if (!glyph || glyph.id === 0) continue;
      }
      font.widthOfTextAtSize(ch, 10);
      safe += ch;
    } catch (e) {
      // Skip unsupported glyph (e.g. emoji)
    }
  }
  return safe.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Segment Thai/mixed text cleanly into word tokens for line wrapping
 */
function segmentTokens(text) {
  if (!text) return [];
  let raw = [];
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
      raw = Array.from(segmenter.segment(text), (s) => s.segment);
    } catch (e) {
      raw = text.split(/(\s+)/);
    }
  } else {
    raw = text.split(/(\s+)/);
  }

  // Glue opening bracket '(' / '"' to the following word so it never orphans at line-end
  const glued = [];
  for (let i = 0; i < raw.length; i++) {
    const tok = raw[i];
    if ((tok === '(' || tok === '“' || tok === '"') && i + 1 < raw.length) {
      glued.push(tok + raw[i + 1]);
      i++;
    } else {
      glued.push(tok);
    }
  }
  return glued;
}

/**
 * Wrap text into at most `maxWidths.length` lines using measured font width
 */
function wrapTextForLines(font, rawText, size, maxWidths) {
  const safe = sanitizeTextForFont(font, rawText);
  if (!safe) return maxWidths.map(() => '');

  const tokens = segmentTokens(safe);
  const lines = [];
  let current = '';
  let lineIdx = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const maxW = maxWidths[lineIdx];
    const candidate = current ? current + token : token.trimStart();

    if (lineIdx < maxWidths.length - 1) {
      if (font.widthOfTextAtSize(candidate, size) <= maxW || !current) {
        current = candidate;
      } else {
        lines.push(current.trimEnd());
        lineIdx++;
        current = token.trimStart();
      }
    } else {
      // Last allowed line: append remaining tokens
      current += current ? token : token.trimStart();
    }
  }

  if (current) {
    lines.push(current.trim());
  }

  while (lines.length < maxWidths.length) {
    lines.push('');
  }
  return lines;
}

async function fetchFirstOk(urls) {
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.arrayBuffer();
      }
      lastErr = new Error(`HTTP ${res.status} for ${url}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Failed to load PDF template asset');
}

async function loadFontBytes() {
  if (cachedFonts) {
    return cachedFonts;
  }

  const [fontRegBuf, fontBoldBuf] = await Promise.all([
    fetchFirstOk(['/fonts/THSarabunNew.ttf', '/fonts/Sarabun-Regular.ttf']),
    fetchFirstOk(['/fonts/THSarabunNew-Bold.ttf', '/fonts/Sarabun-Bold.ttf']),
  ]);

  cachedFonts = {
    fontRegBytes: new Uint8Array(fontRegBuf),
    fontBoldBytes: new Uint8Array(fontBoldBuf),
  };
  return cachedFonts;
}

async function loadTemplateBytes(key, urls) {
  if (cachedTemplateBytes[key]) {
    return cachedTemplateBytes[key];
  }
  const templateBuf = await fetchFirstOk(urls);
  cachedTemplateBytes[key] = new Uint8Array(templateBuf);
  return cachedTemplateBytes[key];
}

async function loadVacationAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('vacation', ['/vacation-leave-template.pdf', encodeURI('/ใบลาพักผ่อน.pdf')]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

async function loadSickPersonalMaternityAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('sickPersonalMaternity', [
      '/sick-personal-maternity-template.pdf',
      encodeURI('/ใบลาป่วย กิจ คลอดบุตร.pdf'),
    ]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

async function loadCancelLeaveAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('cancelLeave', [
      '/cancel-leave-template.pdf',
      encodeURI('/ใบยกเลิกวันลา.pdf'),
    ]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

async function loadOrdinationAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('ordination', [
      '/ordination-leave-template.pdf',
      encodeURI('/แบบใบลาอุปสมบท.pdf'),
    ]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

async function loadHajjAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('hajj', [
      '/hajj-leave-template.pdf',
      encodeURI('/แบบใบลาไปประกอบพิธีฮัจย์.pdf'),
    ]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

async function loadPaternityAssets() {
  const [{ fontRegBytes, fontBoldBytes }, templateBytes] = await Promise.all([
    loadFontBytes(),
    loadTemplateBytes('paternity', [
      '/paternity-leave-template.pdf',
      encodeURI('/แบบใบลาไปช่วยเหลือภริยาที่คลอดบุตร.pdf'),
    ]),
  ]);
  return { templateBytes, fontRegBytes, fontBoldBytes };
}

/**
 * Fill the official "ใบลาพักผ่อน.pdf" template directly using pdf-lib & Sarabun Thai font
 */
export async function generateVacationPdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadVacationAssets();

  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  // Embed template page into fresh document to isolate its resource tree
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });

  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, {
      x: Math.round((centerX - w / 2) * 10) / 10,
      y,
      size,
      font: f,
      color: inkColor,
    });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font: f, color: inkColor });
  };

  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);

  const data = resolveVacationEmployeeData(req);
  const L = getPdfLayouts(options.layoutOverrides).vacation;

  // 0. Top-left Request ID (เลขที่คำขอ)
  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  // 1. Top-right date (เขียนที่ สำนักงานสหกรณ์จังหวัดขอนแก่น วันที่ ... เดือน ... พ.ศ. ...)
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 34);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 82);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 48);

  // 2. Main Body Paragraph Line 1 (ข้าพเจ้า ... ตำแหน่ง ...)
  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 176);
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 170);

  // 3. Line 2 (สังกัด กลุ่ม/ฝ่าย ...)
  drawFittedCentered(data.department, L.department.x, L.department.y, L.department.size, 218);

  // 4. Line 3 (มีวันลาพักผ่อนสะสม ... ประจำปีนี้อีก ... รวมเป็น ...)
  drawFittedCentered(String(data.accumulatedDays), L.accumulatedDays.x, L.accumulatedDays.y, L.accumulatedDays.size, 36);
  drawFittedCentered(String(data.annualQuota), L.annualQuota.x, L.annualQuota.y, L.annualQuota.size, 42);
  drawFittedCentered(String(data.totalQuota), L.totalQuota.x, L.totalQuota.y, L.totalQuota.size, 42);

  // 5. Line 4 (ตั้งแต่วันที่ ... เดือน ... พ.ศ. ... ถึงวันที่ ... เดือน ... พ.ศ. ...)
  drawFittedCentered(String(startParts.day), L.startDay.x, L.startDay.y, L.startDay.size, 30);
  drawFittedCentered(String(startParts.month), L.startMonth.x, L.startMonth.y, L.startMonth.size, 82);
  drawFittedCentered(String(startParts.year), L.startYear.x, L.startYear.y, L.startYear.size, 42);

  drawFittedCentered(String(endParts.day), L.endDay.x, L.endDay.y, L.endDay.size, 30);
  drawFittedCentered(String(endParts.month), L.endMonth.x, L.endMonth.y, L.endMonth.size, 86);
  drawFittedCentered(String(endParts.year), L.endYear.x, L.endYear.y, L.endYear.size, 42);

  // 6. Line 5 & 6 (มีกำหนด ... วัน ในระหว่างการลาในครั้งนี้จะติดต่อกับข้าพเจ้าได้ที่ ...)
  drawFittedCentered(String(data.thisLeaveDays), L.thisDays.x, L.thisDays.y, L.thisDays.size, 38);
  const [contactL1, contactL2] = wrapTextForLines(font, data.contactLine, L.contactL1.size, [168, 468]);
  if (contactL1) drawFittedLeft(contactL1, L.contactL1.x, L.contactL1.y, L.contactL1.size, 168);
  if (contactL2) drawFittedLeft(contactL2, L.contactL2.x, L.contactL2.y, L.contactL2.size, 468);

  // 7. Applicant Signoff (ขอแสดงความนับถือ) - leave (ลงชื่อ) dotted line blank for hand-signing; only print full name inside ( ... )
  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 130);
  drawFittedCentered(data.title, L.signTitle.x, L.signTitle.y, L.signTitle.size, 128);

  // 8. Leave Statistics Table (สถิติการลาในปีงบประมาณนี้)
  drawFittedCentered(formatLeaveDays(data.previouslyUsed), L.statPrev.x, L.statPrev.y, L.statPrev.size, 50);
  drawFittedCentered(formatLeaveDays(data.thisLeaveDays), L.statThis.x, L.statThis.y, L.statThis.size, 50);
  drawFittedCentered(formatLeaveDays(data.totalUsedWithThis), L.statTotal.x, L.statTotal.y, L.statTotal.size, 50);

  // 9. Handover / Substitute (ในระหว่างที่ข้าพเจ้าลาพักผ่อนมอบหมายให้ ...) - leave upper (ลงชื่อ) dotted lines blank for hand-signing
  if (data.substitute) {
    drawFittedCentered(data.substitute, L.substitute.x, L.substitute.y, L.substitute.size, 124);
  }
  drawFittedCentered(data.employeeName, L.handoverName.x, L.handoverName.y, L.handoverName.size, 126);
  if (data.substitute) {
    drawFittedCentered(data.substitute, L.handoverSubstitute.x, L.handoverSubstitute.y, L.handoverSubstitute.size, 126);
  }

  // 10. Supervisor Opinion & Official Command are intentionally left blank on exported PDF forms
  // so supervisors/commanders can write opinions, check อนุญาต/ไม่อนุญาต, and sign manually.
  // System approval status (req.status) remains unchanged inside the SmartLeave web application.

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);

  return await pdfDoc.save();
}

/**
 * Fill the official "ใบลาป่วย กิจ คลอดบุตร.pdf" template directly using pdf-lib & Sarabun Thai font
 */
export async function generateSickPersonalMaternityPdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadSickPersonalMaternityAssets();

  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  // Embed template page into fresh document to isolate its resource tree
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });

  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, {
      x: Math.round((centerX - w / 2) * 10) / 10,
      y,
      size,
      font: f,
      color: inkColor,
    });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font: f, color: inkColor });
  };

  const drawCircleCheck = (cx, cy, color = inkColor) => {
    page.drawLine({
      start: { x: cx - 3.2, y: cy + 0.2 },
      end: { x: cx - 0.6, y: cy - 2.6 },
      thickness: 1.65,
      color,
    });
    page.drawLine({
      start: { x: cx - 0.6, y: cy - 2.6 },
      end: { x: cx + 4.2, y: cy + 3.6 },
      thickness: 1.65,
      color,
    });
  };

  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);

  const startShort = `${startParts.day} ${startParts.shortMonth} ${startParts.year}`;
  const endShort = `${endParts.day} ${endParts.shortMonth} ${endParts.year}`;

  const data = resolveSickPersonalMaternityData(req);
  const thisDaysText = formatLeaveDays(data.thisLeaveDays);
  const L = getPdfLayouts(options.layoutOverrides).sick;

  // 0. Top-left Request ID (เลขที่คำขอ)
  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  // 1. Top-right date (เขียนที่ สำนักงานสหกรณ์จังหวัดขอนแก่น วันที่ ... เดือน ... พ.ศ. ...)
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 20);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 72);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 38);

  // 2. Subject checkmark (เรื่อง ขออนุญาตลา ○ ป่วย ○ กิจส่วนตัว ○ คลอดบุตร)
  if (data.category === 'sick') drawCircleCheck(L.checkSubjectSick.x, L.checkSubjectSick.y);
  else if (data.category === 'personal') drawCircleCheck(L.checkSubjectPersonal.x, L.checkSubjectPersonal.y);
  else if (data.category === 'maternity') drawCircleCheck(L.checkSubjectMaternity.x, L.checkSubjectMaternity.y);

  // 3. Applicant Identity (ข้าพเจ้า ... ตำแหน่ง ... / สังกัด ...)
  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 165);
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 136);
  drawFittedLeft(data.department, L.department.x, L.department.y, L.department.size, 412);

  // 4. Body Leave Type Stacked Circles (ขอลา ○ ป่วย / ○ กิจส่วนตัว / ○ คลอดบุตร) & Reason (เนื่องจาก ...)
  if (data.category === 'sick') drawCircleCheck(L.checkBodySick.x, L.checkBodySick.y);
  else if (data.category === 'personal') drawCircleCheck(L.checkBodyPersonal.x, L.checkBodyPersonal.y);
  else if (data.category === 'maternity') drawCircleCheck(L.checkBodyMaternity.x, L.checkBodyMaternity.y);

  drawFittedLeft(data.reasonText, L.reason.x, L.reason.y, L.reason.size, 258);

  // 5. Leave Dates & Duration (ตั้งแต่วันที่ ... ถึงวันที่ ... มีกำหนด ... วัน ( ... วันทำการ))
  drawFittedCentered(startShort, L.startDate.x, L.startDate.y, L.startDate.size, 100);
  drawFittedCentered(endShort, L.endDate.x, L.endDate.y, L.endDate.size, 86);
  drawFittedCentered(thisDaysText, L.thisDays.x, L.thisDays.y, L.thisDays.size, 32);
  drawFittedCentered(thisDaysText, L.thisWorkDays.x, L.thisWorkDays.y, L.thisWorkDays.size, 22);

  // 6. Last Leave of Same Category (ข้าพเจ้าได้ลา ○ ป่วย ○ กิจส่วนตัว ○ คลอดบุตร ครั้งสุดท้าย...)
  if (data.prevLeave) {
    if (data.category === 'sick') drawCircleCheck(L.checkPrevSick.x, L.checkPrevSick.y);
    else if (data.category === 'personal') drawCircleCheck(L.checkPrevPersonal.x, L.checkPrevPersonal.y);
    else if (data.category === 'maternity') drawCircleCheck(L.checkPrevMaternity.x, L.checkPrevMaternity.y);

    const prevStartParts = parseDateParts(data.prevLeave.startDate || data.prevLeave.appliedDate, now);
    const prevEndParts = parseDateParts(data.prevLeave.endDate || data.prevLeave.startDate, now);
    const prevStartShort = `${prevStartParts.day} ${prevStartParts.shortMonth} ${prevStartParts.year}`;
    const prevEndShort = `${prevEndParts.day} ${prevEndParts.shortMonth} ${prevEndParts.year}`;
    const prevDaysText = formatLeaveDays(data.prevLeave.days || 1);

    drawFittedCentered(prevStartShort, L.prevStart.x, L.prevStart.y, L.prevStart.size, 92);
    drawFittedCentered(prevEndShort, L.prevEnd.x, L.prevEnd.y, L.prevEnd.size, 114);
    drawFittedCentered(prevDaysText, L.prevDays.x, L.prevDays.y, L.prevDays.size, 46);
    drawFittedCentered(prevDaysText, L.prevWorkDays.x, L.prevWorkDays.y, L.prevWorkDays.size, 26);
  }

  // 7. Contact Info & Phone Number
  const [contactL1, contactL2] = wrapTextForLines(font, data.contactLine, L.contactL1.size, [296, 444]);
  if (contactL1) drawFittedLeft(contactL1, L.contactL1.x, L.contactL1.y, L.contactL1.size, 296);
  if (contactL2) drawFittedLeft(contactL2, L.contactL2.x, L.contactL2.y, L.contactL2.size, 444);
  drawFittedLeft(data.phoneText, L.phone.x, L.phone.y, L.phone.size, 365);

  // 8. Applicant Signoff (ขอแสดงความนับถือ) - leave (ลงชื่อ) dotted line blank for hand-signing; only print full name inside ( ... )
  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 150);
  drawFittedCentered(String(appliedParts.day), L.signDay.x, L.signDay.y, L.signDay.size, 22);
  drawFittedCentered(String(appliedParts.month), L.signMonth.x, L.signMonth.y, L.signMonth.size, 60);
  drawFittedCentered(String(appliedParts.year), L.signYear.x, L.signYear.y, L.signYear.size, 32);

  // 9. Leave Statistics Table (สถิติการลา ปีงบประมาณ ...)
  const fInfo = getFiscalYearInfo(req.startDate || req.appliedDate || appliedParts);
  const fiscalYearText = String(req.fiscalYear || fInfo.fiscalYearBE);
  drawFittedCentered(fiscalYearText, L.fiscalYear.x, L.fiscalYear.y, L.fiscalYear.size, 90);

  const statRows = [
    { key: 'sick', y: L.statRowSick.y },
    { key: 'personal', y: L.statRowPersonal.y },
    { key: 'maternity', y: L.statRowMaternity.y },
  ];
  const statCols = [
    L.statCol0,
    L.statCol1,
    L.statCol2,
    L.statCol3,
    L.statCol4,
    L.statCol5,
  ];

  statRows.forEach(({ key, y }) => {
    const row = data.stats[key];
    if (!row) return;
    drawFittedCentered(row.prevCount, statCols[0].x, y, statCols[0].size, 22);
    drawFittedCentered(row.prevDays, statCols[1].x, y, statCols[1].size, 22);
    drawFittedCentered(row.thisCount, statCols[2].x, y, statCols[2].size, 22);
    drawFittedCentered(row.thisDays, statCols[3].x, y, statCols[3].size, 22);
    drawFittedCentered(row.totalCount, statCols[4].x, y, statCols[4].size, 22);
    drawFittedCentered(row.totalDays, statCols[5].x, y, statCols[5].size, 22);
  });

  // 10. Supervisor Opinion & Official Command are intentionally left blank on exported PDF forms
  // so supervisors/commanders can write opinions, check อนุญาต/ไม่อนุญาต, and sign manually.
  // System approval status (req.status) remains unchanged inside the SmartLeave web application.

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);

  return await pdfDoc.save();
}

/**
 * 1. Official Thai Government Form for Vacation Leave (HTML fallback for print preview if needed)
 * Incorporates the official Emblem logo of Khonkaen Provincial Cooperative Office!
 */
export function generateGovernmentVacationLeaveHTML(req) {
  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);

  const data = resolveVacationEmployeeData(req);

  const requestIdText = formatPdfRequestId(req);
  const escId = escapeHtml(requestIdText);
  const escName = escapeHtml(data.employeeName);
  const escTitle = escapeHtml(data.title);
  const escDept = escapeHtml(data.department);
  const escContact = escapeHtml(data.contactLine);
  const escSub = escapeHtml(data.substitute || '');
  const escRef = escapeHtml(formatPdfRequestId(req) || req.id);

  return `
    <div style="font-family: 'TH Sarabun New', 'THSarabunNew', 'Sarabun', sans-serif; color: #000000; padding: 30px 48px 24px 48px; background: #ffffff; width: 794px; min-height: 1120px; box-sizing: border-box; line-height: 1.62; font-size: 16pt; position: relative;">
      ${requestIdText ? `<div style="position: absolute; top: 18px; left: 32px; font-size: 14pt; font-weight: 600; color: #0f172a;">เลขที่คำขอ: ${escId}</div>` : ''}
      <!-- Official Emblem of Khonkaen Provincial Cooperative Office -->
      <div style="text-align: center; margin-bottom: 6px;">
        <img
          src="/logo.png"
          alt="ตราสำนักงานสหกรณ์จังหวัดขอนแก่น"
          style="width: 65px; height: 65px; object-fit: contain; margin: 0 auto; display: block;"
        />
      </div>

      <!-- Title -->
      <div style="text-align: center; font-weight: bold; font-size: 16.5pt; margin-bottom: 12px; letter-spacing: 0.5px;">
        แบบใบลาพักผ่อน
      </div>

      <!-- Top Right Location & Date -->
      <div style="text-align: right; margin-bottom: 12px; line-height: 1.8; font-size: 13pt;">
        <div>
          เขียนที่ <span style="display: inline-block; min-width: 250px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">สำนักงานสหกรณ์จังหวัดขอนแก่น</span>
        </div>
        <div style="margin-top: 2px;">
          วันที่ <span style="display: inline-block; min-width: 38px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">${appliedParts.day}</span>
          เดือน <span style="display: inline-block; min-width: 105px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">${appliedParts.month}</span>
          พ.ศ. <span style="display: inline-block; min-width: 60px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">${appliedParts.year}</span>
        </div>
      </div>

      <!-- Subject & Addressee -->
      <div style="margin-bottom: 10px; line-height: 1.7; font-size: 13pt;">
        <div>เรื่อง&nbsp;&nbsp;&nbsp;&nbsp;ขอลาพักผ่อน</div>
        <div>เรียน&nbsp;&nbsp;&nbsp;&nbsp;สหกรณ์จังหวัดขอนแก่น</div>
      </div>

      <!-- Body Paragraph (Government Indented Format) -->
      <div style="text-indent: 48px; text-align: justify; line-height: 1.95; margin-bottom: 16px; font-size: 13pt;">
        ข้าพเจ้า <span style="display: inline-block; min-width: 230px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${escName}</span>
        ตำแหน่ง <span style="display: inline-block; min-width: 200px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">${escTitle}</span>
        สังกัด กลุ่ม/ฝ่าย <span style="display: inline-block; min-width: 230px; text-align: center; border-bottom: 1px dotted #000; font-weight: 500;">${escDept}</span>
        สำนักงานสหกรณ์จังหวัดขอนแก่น มีวันลาพักผ่อนสะสม <span style="display: inline-block; min-width: 40px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${data.accumulatedDays}</span> วันทำการ
        มีสิทธิลาพักผ่อนประจำปีนี้อีก <span style="display: inline-block; min-width: 40px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${data.annualQuota}</span> วันทำการ
        รวมเป็น <span style="display: inline-block; min-width: 40px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${data.totalQuota}</span> วันทำการ
        ขอลาพักผ่อนตั้งแต่วันที่ <span style="display: inline-block; min-width: 38px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${startParts.day}</span>
        เดือน <span style="display: inline-block; min-width: 100px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${startParts.month}</span>
        พ.ศ. <span style="display: inline-block; min-width: 58px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${startParts.year}</span>
        ถึงวันที่ <span style="display: inline-block; min-width: 38px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${endParts.day}</span>
        เดือน <span style="display: inline-block; min-width: 100px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${endParts.month}</span>
        พ.ศ. <span style="display: inline-block; min-width: 58px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${endParts.year}</span>
        มีกำหนด <span style="display: inline-block; min-width: 38px; text-align: center; border-bottom: 1px dotted #000; font-weight: bold;">${data.thisLeaveDays}</span> วัน
        ในระหว่างการลาในครั้งนี้จะติดต่อกับข้าพเจ้าได้ที่ <span style="display: inline-block; min-width: 310px; border-bottom: 1px dotted #000; font-weight: 500;">${escContact}</span>
      </div>

      <!-- Applicant Signoff (Right-aligned Block) -->
      <div style="margin-left: 54%; text-align: center; line-height: 1.7; margin-bottom: 16px; font-size: 13pt;">
        <div>ขอแสดงความนับถือ</div>
        <div style="margin-top: 12px;">
          (ลงชื่อ) <span style="display: inline-block; min-width: 170px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
        </div>
        <div style="margin-top: 2px;">
          ( <span style="display: inline-block; min-width: 170px; text-align: center; font-weight: bold;">${escName}</span> )
        </div>
        <div style="margin-top: 2px;">
          ตำแหน่ง <span style="display: inline-block; min-width: 155px; text-align: center; border-bottom: 1px dotted #000;">${escTitle}</span>
        </div>
      </div>

      <!-- Bottom 2-Column Section Matching Attached PDF Exactly -->
      <div style="display: flex; justify-content: space-between; gap: 20px; font-size: 11.5pt; line-height: 1.6; border-top: 1px solid #e2e8f0; padding-top: 10px;">
        <!-- Left Column (49%) -->
        <div style="width: 49%;">
          <!-- Leave Statistics Table -->
          <div style="margin-bottom: 12px;">
            <div style="border: 1px solid #000; border-bottom: none; text-align: center; font-weight: bold; padding: 3px; font-size: 11pt;">
              สถิติการลาในปีงบประมาณนี้
            </div>
            <table style="width: 100%; border-collapse: collapse; text-align: center; font-size: 10.5pt;">
              <thead>
                <tr>
                  <th style="border: 1px solid #000; padding: 4px; width: 33.3%;">ลามาแล้ว<br>(วันทำการ)</th>
                  <th style="border: 1px solid #000; padding: 4px; width: 33.3%;">ลาครั้งนี้<br>(วันทำการ)</th>
                  <th style="border: 1px solid #000; padding: 4px; width: 33.3%;">รวมเป็น<br>(วันทำการ)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="border: 1px solid #000; padding: 5px; font-weight: bold; font-size: 12pt;">${data.previouslyUsed}</td>
                  <td style="border: 1px solid #000; padding: 5px; font-weight: bold; font-size: 12pt;">${data.thisLeaveDays}</td>
                  <td style="border: 1px solid #000; padding: 5px; font-weight: bold; font-size: 12pt;">${data.totalUsedWithThis}</td>
                </tr>
              </tbody>
            </table>

            <!-- Checker Signature Block -->
            <div style="margin-top: 8px; line-height: 1.65; font-size: 11pt;">
              <div>ลงชื่อ <span style="display: inline-block; min-width: 150px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> ผู้ตรวจสอบ</div>
              <div style="margin-top: 2px;">( <span style="display: inline-block; min-width: 150px; text-align: center;">&nbsp;</span> )</div>
              <div style="margin-top: 2px;">ตำแหน่ง <span style="display: inline-block; min-width: 150px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span></div>
              <div style="margin-top: 2px;">วันที่ <span style="display: inline-block; min-width: 32px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> เดือน <span style="display: inline-block; min-width: 75px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> พ.ศ. <span style="display: inline-block; min-width: 45px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span></div>
            </div>
          </div>

          <!-- Substitute Handover Block -->
          <div style="margin-top: 14px; line-height: 1.65; font-size: 11pt;">
            <div>ในระหว่างที่ข้าพเจ้าลาพักผ่อนมอบหมายให้</div>
            <div style="margin-top: 2px;">
              <span style="display: inline-block; min-width: 200px; border-bottom: 1px dotted #000; font-weight: bold; text-align: center;">${escSub || '-'}</span> ปฏิบัติหน้าที่แทน
            </div>
            <div style="margin-top: 6px;">
              (ลงชื่อ) <span style="display: inline-block; min-width: 155px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> ผู้มอบ
            </div>
            <div style="margin-top: 2px;">
              ( <span style="display: inline-block; min-width: 155px; text-align: center;">${escName}</span> )
            </div>
            <div style="margin-top: 6px;">
              (ลงชื่อ) <span style="display: inline-block; min-width: 155px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> ผู้ปฏิบัติหน้าที่แทน
            </div>
            <div style="margin-top: 2px;">
              ( <span style="display: inline-block; min-width: 155px; text-align: center;">${escSub || '&nbsp;'}</span> )
            </div>
          </div>
        </div>

        <!-- Right Column (49%) -->
        <div style="width: 49%; line-height: 1.65; font-size: 11pt;">
          <!-- Supervisor Opinion (intentionally left blank for manual completion) -->
          <div>
            <div style="font-weight: bold;">ความเห็นของผู้บังคับบัญชา</div>
            <div style="border-bottom: 1px dotted #000; min-height: 20px; padding-top: 2px; font-weight: 500;">&nbsp;</div>
            <div style="border-bottom: 1px dotted #000; min-height: 20px;">&nbsp;</div>
            <div style="margin-top: 6px;">
              ลงชื่อ <span style="display: inline-block; min-width: 155px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
            <div style="margin-top: 2px;">
              ( <span style="display: inline-block; min-width: 155px; text-align: center;">&nbsp;</span> )
            </div>
            <div style="margin-top: 2px;">
              ตำแหน่ง <span style="display: inline-block; min-width: 150px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
            <div style="margin-top: 2px;">
              วันที่ <span style="display: inline-block; min-width: 32px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> เดือน <span style="display: inline-block; min-width: 75px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> พ.ศ. <span style="display: inline-block; min-width: 45px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
          </div>

          <!-- Official Command / Order (intentionally left blank for manual completion) -->
          <div style="margin-top: 14px;">
            <div style="font-weight: bold;">คำสั่ง</div>
            <div style="margin-top: 3px; display: flex; gap: 20px; font-size: 11.5pt;">
              <span><span style="font-size: 13pt;">○</span> อนุญาต</span>
              <span><span style="font-size: 13pt;">○</span> ไม่อนุญาต</span>
            </div>
            <div style="border-bottom: 1px dotted #000; min-height: 20px; padding-top: 2px; font-size: 10.5pt;">&nbsp;</div>
            <div style="border-bottom: 1px dotted #000; min-height: 20px;">&nbsp;</div>
            <div style="margin-top: 6px;">
              ลงชื่อ <span style="display: inline-block; min-width: 155px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
            <div style="margin-top: 2px;">
              ( <span style="display: inline-block; min-width: 155px; text-align: center;">&nbsp;</span> )
            </div>
            <div style="margin-top: 2px;">
              ตำแหน่ง <span style="display: inline-block; min-width: 150px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
            <div style="margin-top: 2px;">
              วันที่ <span style="display: inline-block; min-width: 32px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> เดือน <span style="display: inline-block; min-width: 75px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span> พ.ศ. <span style="display: inline-block; min-width: 45px; border-bottom: 1px dotted #000; text-align: center;">&nbsp;</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Watermark Footer -->
      <div style="margin-top: 16px; padding-top: 6px; border-top: 1px dashed #cbd5e1; font-size: 9pt; color: #94a3b8; display: flex; justify-content: space-between;">
        <span>แบบใบลาพักผ่อน • สำนักงานสหกรณ์จังหวัดขอนแก่น (ระบบ SmartLeave)</span>
        <span>เลขที่อ้างอิง: ${escRef} • วันที่พิมพ์ ${appliedParts.day} ${appliedParts.month} ${appliedParts.year}</span>
      </div>
    </div>
  `;
}

/**
 * 2. Standard Thai Electronic Leave Slip for other leave types (Sick, Personal, Maternity)
 * With official emblem logo of Khonkaen Provincial Cooperative Office!
 */
export function generateStandardElectronicLeaveSlipHTML(req) {
  const now = new Date();
  const printParts = parseDateParts(null, now);
  const printTime = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  const empData = resolveVacationEmployeeData(req);

  const appliedParts = parseDateParts(req.appliedDate, now);
  const appliedFormatted = `${appliedParts.day} ${appliedParts.shortMonth} ${appliedParts.year}`;
  const approvedFormatted = req.approvedDate
    ? (() => {
        const p = parseDateParts(req.approvedDate, now);
        return `${p.day} ${p.shortMonth} ${p.year}`;
      })()
    : req.status === 'อนุมัติ'
    ? appliedFormatted
    : 'รอพิจารณา';

  const statusColors = {
    'ยังไม่ยื่นเอกสาร': { bg: '#ffedd5', text: '#c2410c', border: '#fdba74' },
    'อยู่ระหว่างตรวจสอบ': { bg: '#fef9c3', text: '#a16207', border: '#fde047' },
    'อนุมัติ': { bg: '#dcfce7', text: '#15803d', border: '#86efac' },
    'ไม่อนุมัติ': { bg: '#fee2e2', text: '#b91c1c', border: '#fca5a5' },
  };
  const sc = statusColors[req.status] || statusColors['ยังไม่ยื่นเอกสาร'];
  const requestIdText = formatPdfRequestId(req);
  const escId = escapeHtml(requestIdText);
  const escRef = escapeHtml(formatPdfRequestId(req) || req.id);
  const escStatus = escapeHtml(req.status);
  const escName = escapeHtml(empData.employeeName || '-');
  const escTitle = escapeHtml(empData.title || 'พนักงาน');
  const escDept = escapeHtml(empData.department || 'สำนักงานสหกรณ์จังหวัดขอนแก่น');
  const escType = escapeHtml(req.type);
  const escDays = escapeHtml(req.days);
  const escDateRange = escapeHtml(req.dateRange);
  const escSub = escapeHtml(req.substitute || '');
  const escApprover = escapeHtml(req.approver || '');
  const escReason = escapeHtml(req.reason || 'ไม่ได้ระบุเหตุผล');
  const escNote = escapeHtml(req.note || '');
  const escReqEmpName = escapeHtml(req.employeeName || 'ผู้ยื่นคำขอ');

  return `
    <div style="font-family: 'TH Sarabun New', 'THSarabunNew', 'Sarabun', sans-serif; color: #1e293b; padding: 28px 32px; background: #ffffff; width: 100%; box-sizing: border-box; line-height: 1.4;">
      ${requestIdText ? `<div style="font-size: 14pt; font-weight: 700; color: #0f172a; margin-bottom: 6px; text-align: left;">เลขที่คำขอ: ${escId}</div>` : ''}
      <!-- Header Banner with Official Emblem -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #15803d; padding-bottom: 16px; margin-bottom: 22px;">
        <div style="display: flex; align-items: center; gap: 14px;">
          <img
            src="/logo.png"
            alt="สำนักงานสหกรณ์จังหวัดขอนแก่น"
            style="width: 52px; height: 52px; object-fit: contain; border-radius: 50%;"
          />
          <div>
            <div style="font-size: 20px; font-weight: 800; color: #113C22; margin: 0; line-height: 1.2;">SmartLeave</div>
            <div style="font-size: 11px; color: #15803d; font-weight: 600; letter-spacing: 0.3px;">สำนักงานสหกรณ์จังหวัดขอนแก่น (Khonkaen Provincial Cooperative Office)</div>
            <div style="font-size: 12.5px; font-weight: bold; color: #334155; margin-top: 3px;">แบบฟอร์มคำขออนุมัติการลา (Electronic Leave Slip)</div>
          </div>
        </div>
        <div style="text-align: right; font-size: 11px; color: #64748b; line-height: 1.6;">
          <div>เลขที่เอกสาร: <strong style="color: #0f172a; font-size: 13px;">${escRef}</strong></div>
          <div>วันที่พิมพ์: <strong>${printParts.day} ${printParts.month} ${printParts.year}</strong></div>
          <div>เวลาที่พิมพ์: <strong>${printTime} น.</strong></div>
        </div>
      </div>

      <!-- Status Bar -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 12px; color: #64748b;">
          สถานะคำขอ:
          <span style="display: inline-block; padding: 3px 12px; border-radius: 20px; font-size: 12px; font-weight: bold; background: ${sc.bg}; color: ${sc.text}; border: 1px solid ${sc.border}; margin-left: 6px;">
            ● ${escStatus}
          </span>
        </div>
        <div style="font-size: 12px; color: #64748b;">
          วันที่ยื่นคำขอ: <strong style="color: #1e293b;">${appliedFormatted}</strong>
        </div>
      </div>

      <!-- Section 1: Employee Information -->
      <div style="margin-bottom: 20px;">
        <div style="font-size: 13px; font-weight: 700; color: #14532d; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 12px; letter-spacing: 0.3px;">
          ๑. ข้อมูลผู้ยื่นคำขอลา (Applicant Information)
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <tr>
            <td style="width: 20%; padding: 6px 0; color: #64748b;">ชื่อ - นามสกุล:</td>
            <td style="width: 30%; padding: 6px 0; font-weight: bold; color: #0f172a;">${escName}</td>
            <td style="width: 20%; padding: 6px 0; color: #64748b;">ตำแหน่ง:</td>
            <td style="width: 30%; padding: 6px 0; font-weight: 600; color: #0f172a;">${escTitle}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;">สังกัดกลุ่ม/ฝ่าย:</td>
            <td colspan="3" style="padding: 6px 0; font-weight: 600; color: #0f172a;">${escDept}</td>
          </tr>
        </table>
      </div>

      <!-- Section 2: Leave Request Details -->
      <div style="margin-bottom: 20px;">
        <div style="font-size: 13px; font-weight: 700; color: #14532d; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 12px; letter-spacing: 0.3px;">
          ๒. รายละเอียดการขอลา (Leave Details)
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <tr>
            <td style="width: 18%; padding: 6px 0; color: #64748b;">ประเภทการลา:</td>
            <td style="width: 32%; padding: 6px 0; font-weight: bold; color: #15803d; font-size: 13px;">${escType}</td>
            <td style="width: 18%; padding: 6px 0; color: #64748b;">จำนวนวันลา:</td>
            <td style="width: 32%; padding: 6px 0; font-weight: bold; color: #0f172a;">${escDays} วัน</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;">ช่วงวันที่ลา:</td>
            <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${escDateRange}</td>
            <td style="padding: 6px 0; color: #64748b;">ผู้ปฏิบัติงานแทน:</td>
            <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${escSub || 'ไม่มี'}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;">ผู้อนุมัติ:</td>
            <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${escApprover || '-'}</td>
            <td style="padding: 6px 0; color: #64748b;">วันที่อนุมัติ:</td>
            <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${approvedFormatted}</td>
          </tr>
        </table>

        <!-- Reason -->
        <div style="margin-top: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px;">
          <div style="font-size: 11px; color: #64748b; margin-bottom: 4px; font-weight: 600;">เหตุผลความจำเป็นในการลา:</div>
          <div style="font-size: 12px; color: #1e293b; line-height: 1.5;">${escReason}</div>
        </div>

        ${req.note ? `
        <div style="margin-top: 8px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 8px 14px;">
          <div style="font-size: 11px; color: #065f46; margin-bottom: 2px; font-weight: 600;">ความเห็นของผู้อนุมัติ / หมายเหตุ:</div>
          <div style="font-size: 12px; color: #047857;">${escNote}</div>
        </div>
        ` : ''}
      </div>

      <!-- Section 3: Signatures -->
      <div style="margin-top: 36px; padding-top: 14px; border-top: 1.5px solid #e2e8f0;">
        <table style="width: 100%; border-collapse: collapse; text-align: center; font-size: 11px;">
          <tr>
            <td style="width: 33.33%; padding: 0 10px; vertical-align: top;">
              <div style="height: 38px; border-bottom: 1px dotted #94a3b8; margin-bottom: 8px;"></div>
              <div style="font-weight: 600; color: #0f172a;">( ${escReqEmpName} )</div>
              <div style="color: #64748b; margin-top: 2px;">ผู้ยื่นคำขอลา</div>
              <div style="color: #94a3b8; font-size: 10px; margin-top: 2px;">วันที่ ${appliedFormatted}</div>
            </td>
            <td style="width: 33.33%; padding: 0 10px; vertical-align: top;">
              <div style="height: 38px; border-bottom: 1px dotted #94a3b8; margin-bottom: 8px;"></div>
              <div style="font-weight: 600; color: #0f172a;">( ${escSub || '...........................................'} )</div>
              <div style="color: #64748b; margin-top: 2px;">ผู้ปฏิบัติงานแทน</div>
              <div style="color: #94a3b8; font-size: 10px; margin-top: 2px;">วันที่ ...../...../..........</div>
            </td>
            <td style="width: 33.33%; padding: 0 10px; vertical-align: top;">
              <div style="height: 38px; border-bottom: 1px dotted #94a3b8; margin-bottom: 8px; display: flex; align-items: flex-end; justify-content: center;">
                ${req.status === 'อนุมัติ' ? '<span style="color: #15803d; font-weight: bold; font-size: 11px;">✓ อนุมัติผ่านระบบอิเล็กทรอนิกส์</span>' : ''}
              </div>
              <div style="font-weight: 600; color: #0f172a;">( ${escApprover || '...........................................'} )</div>
              <div style="color: #64748b; margin-top: 2px;">ผู้อนุมัติ / ผู้บังคับบัญชา</div>
              <div style="color: #94a3b8; font-size: 10px; margin-top: 2px;">วันที่ ${req.approvedDate || req.status === 'อนุมัติ' ? approvedFormatted : '...../...../..........'}</div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Watermark Footer -->
      <div style="margin-top: 36px; padding-top: 12px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #94a3b8;">
        <div>🔒 สำนักงานสหกรณ์จังหวัดขอนแก่น • ระบบบริหารจัดการวันเวลาของการลา SmartLeave</div>
        <div>รหัสอ้างอิง: ${escapeHtml(formatPdfRequestId(req) || `SL-${req.id}`)}-${now.getTime().toString(36).toUpperCase()}</div>
      </div>
    </div>
  `;
}

/**
 * Universal Slip Generator:
 * Routes to Official "แบบใบลาพักผ่อน" when the leave type is vacation/พักผ่อน,
 * and routes to Standard Electronic Slip for other leaves.
 */
export function generateLeaveSlipHTML(req) {
  if (isVacationLeaveRequest(req)) {
    return generateGovernmentVacationLeaveHTML(req);
  }
  return generateStandardElectronicLeaveSlipHTML(req);
}

function getSlipFilenamePrefix(category) {
  switch (category) {
    case 'vacation':
      return 'แบบใบลาพักผ่อน';
    case 'sick':
      return 'แบบใบลาป่วย';
    case 'personal':
      return 'แบบใบลากิจส่วนตัว';
    case 'maternity':
      return 'แบบใบลาคลอดบุตร';
    case 'ordination':
      return 'แบบใบลาอุปสมบท';
    case 'hajj':
      return 'แบบใบลาไปประกอบพิธีฮัจย์';
    case 'paternity':
      return 'แบบใบลาไปช่วยเหลือภริยาที่คลอดบุตร';
    default:
      return 'ใบขออนุมัติการลา';
  }
}

/**
 * Fill the official "แบบใบลาอุปสมบท.pdf" template
 */
export async function generateOrdinationPdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadOrdinationAssets();
  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });
  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x: Math.round((centerX - w / 2) * 10) / 10, y, size, font, color: inkColor });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font, color: inkColor });
  };

  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);
  const data = resolveEmployeeBaseProfile(req);
  const L = getPdfLayouts(options.layoutOverrides).ordination;

  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  const deptFull = data.department.includes('สำนักงานสหกรณ์จังหวัดขอนแก่น')
    ? data.department
    : `${data.department} สำนักงานสหกรณ์จังหวัดขอนแก่น`;

  drawFittedCentered('สำนักงานสหกรณ์จังหวัดขอนแก่น', L.writtenAt.x, L.writtenAt.y, L.writtenAt.size, 168);
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 24);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 84);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 68);

  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 176);
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 150);
  drawFittedLeft(deptFull, L.department.x, L.department.y, L.department.size, 424);

  if (req.birthDate) drawFittedCentered(req.birthDate, L.birthDate.x, L.birthDate.y, L.birthDate.size, 158);
  if (req.govStartDate) drawFittedCentered(req.govStartDate, L.govStartDate.x, L.govStartDate.y, L.govStartDate.size, 160);

  // ไม่ติ๊ก "เคย" หรือ "ยังไม่เคย" อุปสมบทอัตโนมัติ เพื่อให้พิมพ์แล้วติ๊กด้วยมือเอง

  if (req.templeName) drawFittedCentered(req.templeName, L.templeName.x, L.templeName.y, L.templeName.size, 144);
  if (req.templeLoc) drawFittedCentered(req.templeLoc, L.templeLoc.x, L.templeLoc.y, L.templeLoc.size, 98);
  if (req.ordainDate) drawFittedCentered(req.ordainDate, L.ordainDate.x, L.ordainDate.y, L.ordainDate.size, 92);
  if (req.stayTempleName) drawFittedCentered(req.stayTempleName, L.stayTempleName.x, L.stayTempleName.y, L.stayTempleName.size, 162);
  if (req.stayTempleLoc) drawFittedCentered(req.stayTempleLoc, L.stayTempleLoc.x, L.stayTempleLoc.y, L.stayTempleLoc.size, 140);

  const startStr = `${startParts.day} ${startParts.shortMonth} ${startParts.year}`;
  const endStr = `${endParts.day} ${endParts.shortMonth} ${endParts.year}`;
  drawFittedCentered(formatLeaveDays(req.days || 1), L.thisDays.x, L.thisDays.y, L.thisDays.size, 26);
  drawFittedCentered(startStr, L.startDate.x, L.startDate.y, L.startDate.size, 90);
  drawFittedCentered(endStr, L.endDate.x, L.endDate.y, L.endDate.size, 102);
  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 160);

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);
  return await pdfDoc.save();
}

/**
 * Fill the official "แบบใบลาไปประกอบพิธีฮัจย์.pdf" template
 */
export async function generateHajjPdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadHajjAssets();
  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });
  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x: Math.round((centerX - w / 2) * 10) / 10, y, size, font, color: inkColor });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font, color: inkColor });
  };

  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);
  const data = resolveEmployeeBaseProfile(req);
  const L = getPdfLayouts(options.layoutOverrides).hajj;

  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  const deptFull = data.department.includes('สำนักงานสหกรณ์จังหวัดขอนแก่น')
    ? data.department
    : `${data.department} สำนักงานสหกรณ์จังหวัดขอนแก่น`;

  drawFittedCentered('สำนักงานสหกรณ์จังหวัดขอนแก่น', L.writtenAt.x, L.writtenAt.y, L.writtenAt.size, 168);
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 24);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 84);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 68);

  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 176);
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 150);
  drawFittedLeft(deptFull, L.department.x, L.department.y, L.department.size, 424);

  if (req.govStartDate) drawFittedLeft(req.govStartDate, L.govStartDate.x, L.govStartDate.y, L.govStartDate.size, 354);

  // ไม่ติ๊ก "เคย" หรือ "ยังไม่เคย" ไปประกอบพิธีฮัจย์อัตโนมัติ เพื่อให้พิมพ์แล้วติ๊กด้วยมือเอง

  const startStr = `${startParts.day} ${startParts.month} ${startParts.year}`;
  const endStr = `${endParts.day} ${endParts.month} ${endParts.year}`;
  drawFittedCentered(startStr, L.startDate.x, L.startDate.y, L.startDate.size, 132);
  drawFittedCentered(endStr, L.endDate.x, L.endDate.y, L.endDate.size, 158);
  drawFittedCentered(formatLeaveDays(req.days || 1), L.thisDays.x, L.thisDays.y, L.thisDays.size, 36);
  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 160);

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);
  return await pdfDoc.save();
}

/**
 * Fill the official "แบบใบลาไปช่วยเหลือภริยาที่คลอดบุตร.pdf" template
 */
export async function generatePaternityPdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadPaternityAssets();
  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });
  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x: Math.round((centerX - w / 2) * 10) / 10, y, size, font, color: inkColor });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const str = sanitizeTextForFont(font, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = font.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = font.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font, color: inkColor });
  };

  const now = new Date();
  const appliedParts = parseDateParts(req.appliedDate, now);
  const startParts = parseDateParts(req.startDate, now);
  const endParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);
  const data = resolveEmployeeBaseProfile(req);
  const L = getPdfLayouts(options.layoutOverrides).paternity;

  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  const deptFull = data.department.includes('สำนักงานสหกรณ์จังหวัดขอนแก่น')
    ? data.department
    : `${data.department} สำนักงานสหกรณ์จังหวัดขอนแก่น`;

  drawFittedCentered('สำนักงานสหกรณ์จังหวัดขอนแก่น', L.writtenAt.x, L.writtenAt.y, L.writtenAt.size, 150);
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 26);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 84);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 44);

  drawFittedLeft('สหกรณ์จังหวัดขอนแก่น', L.addressee.x, L.addressee.y, L.addressee.size, 152);
  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 166);
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 126);
  if (req.level) drawFittedCentered(req.level, L.level.x, L.level.y, L.level.size, 120);
  drawFittedLeft(deptFull, L.department.x, L.department.y, L.department.size, 268);

  if (req.wifeName) drawFittedCentered(req.wifeName, L.wifeName.x, L.wifeName.y, L.wifeName.size, 192);
  if (req.deliveryDate) {
    const delParts = parseDateParts(req.deliveryDate, now);
    drawFittedCentered(String(delParts.day), L.deliveryDay.x, L.deliveryDay.y, L.deliveryDay.size, 24);
    drawFittedCentered(String(delParts.month), L.deliveryMonth.x, L.deliveryMonth.y, L.deliveryMonth.size, 46);
    drawFittedCentered(String(delParts.year), L.deliveryYear.x, L.deliveryYear.y, L.deliveryYear.size, 28);
  }

  drawFittedCentered(String(startParts.day), L.startDay.x, L.startDay.y, L.startDay.size, 24);
  drawFittedCentered(String(startParts.month), L.startMonth.x, L.startMonth.y, L.startMonth.size, 46);
  drawFittedCentered(String(startParts.year), L.startYear.x, L.startYear.y, L.startYear.size, 28);
  drawFittedCentered(String(endParts.day), L.endDay.x, L.endDay.y, L.endDay.size, 24);
  drawFittedCentered(String(endParts.month), L.endMonth.x, L.endMonth.y, L.endMonth.size, 46);
  drawFittedCentered(String(endParts.year), L.endYear.x, L.endYear.y, L.endYear.size, 28);
  drawFittedCentered(formatLeaveDays(req.days || 1), L.thisDays.x, L.thisDays.y, L.thisDays.size, 28);

  const contactText =
    (req.contactAddress && String(req.contactAddress).trim()) ||
    (req.reason && String(req.reason).trim()) ||
    `ติดต่อได้ทางระบบ SmartLeave (${data.department})`;
  const [c1, c2] = wrapTextForLines(font, contactText, L.contactL1.size, [300, 234]);
  if (c1) drawFittedLeft(c1, L.contactL1.x, L.contactL1.y, L.contactL1.size, 300);
  if (c2) drawFittedLeft(c2, L.contactL2.x, L.contactL2.y, L.contactL2.size, 234);
  if (data.phone) drawFittedLeft(data.phone, L.phone.x, L.phone.y, L.phone.size, 124);

  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 158);

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);
  return await pdfDoc.save();
}

export async function generateOfficialLeavePdfBytes(req, options = {}) {
  const category = getLeaveCategory(req);
  if (category === 'vacation') return generateVacationPdfBytes(req, options);
  if (category === 'sick' || category === 'personal' || category === 'maternity') {
    return generateSickPersonalMaternityPdfBytes(req, options);
  }
  if (category === 'ordination') return generateOrdinationPdfBytes(req, options);
  if (category === 'hajj') return generateHajjPdfBytes(req, options);
  if (category === 'paternity') return generatePaternityPdfBytes(req, options);
  return null;
}

/**
 * Direct Download of Leave Slip as PDF file.
 * Loads official government PDF templates ("ใบลาพักผ่อน.pdf" or "ใบลาป่วย กิจ คลอดบุตร.pdf")
 * and fills existing employee details directly into the form blanks.
 */
/**
 * Fill the official "ใบยกเลิกวันลา.pdf" template directly using pdf-lib & Sarabun Thai font
 */
export async function generateCancelLeavePdfBytes(req, options = {}) {
  const { templateBytes, fontRegBytes, fontBoldBytes } = await loadCancelLeaveAssets();

  const templateDoc = await PDFDocument.load(templateBytes);
  const { width, height } = templateDoc.getPages()[0].getSize();

  // Embed template page into fresh document to isolate its resource tree
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const [embeddedPage] = await pdfDoc.embedPdf(templateBytes, [0]);
  const page = pdfDoc.addPage([width, height]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width, height });

  const font = await pdfDoc.embedFont(fontRegBytes, { subset: false });
  const fontBold = await pdfDoc.embedFont(fontBoldBytes, { subset: false });

  const inkColor = rgb(0.04, 0.08, 0.2);

  const drawFittedCentered = (text, centerX, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, {
      x: Math.round((centerX - w / 2) * 10) / 10,
      y,
      size,
      font: f,
      color: inkColor,
    });
  };

  const drawFittedLeft = (text, x, y, baseSize = PDF_DEFAULT_FONT_SIZE, maxWidth = 300) => {
    const f = font;
    const str = sanitizeTextForFont(f, text);
    if (!str) return;
    let size = Number(baseSize) || PDF_DEFAULT_FONT_SIZE;
    let w = f.widthOfTextAtSize(str, size);
    while (w > maxWidth && size > 6.5) {
      size -= 0.4;
      w = f.widthOfTextAtSize(str, size);
    }
    page.drawText(str, { x, y, size, font: f, color: inkColor });
  };

  const now = new Date();
  const reqTime = req.cancelRequestedAt || req.cancelDate || req.appliedDate || now;
  const appliedParts = parseDateParts(reqTime, now);

  const origStartParts = parseDateParts(req.startDate, now);
  const origEndParts = parseDateParts(req.endDate, req.startDate ? new Date(req.startDate) : now);

  const isExplicitlyEmptyCancel =
    Boolean(req.isCancelDatesEmpty) ||
    (Array.isArray(req.cancelDates) && req.cancelDates.length === 0 && Number(req.cancelDays) === 0);

  const cancelStartDate = isExplicitlyEmptyCancel
    ? ''
    : req.cancelStartDate || (Array.isArray(req.cancelDates) && req.cancelDates[0]) || req.startDate;
  const cancelEndDate = isExplicitlyEmptyCancel
    ? ''
    : req.cancelEndDate ||
      (Array.isArray(req.cancelDates) && req.cancelDates[req.cancelDates.length - 1]) ||
      req.endDate ||
      cancelStartDate;
  const cancelStartParts = cancelStartDate ? parseDateParts(cancelStartDate, now) : null;
  const cancelEndParts = cancelEndDate
    ? parseDateParts(cancelEndDate, cancelStartDate ? new Date(cancelStartDate) : now)
    : null;

  const cancelDays = isExplicitlyEmptyCancel ? 0 : Number(req.cancelDays) || Number(req.days) || 1;
  const origDays = Number(req.days) || cancelDays || 1;

  const data = resolveEmployeeBaseProfile(req);
  const L = getPdfLayouts(options.layoutOverrides).cancel;

  // 0. Top-left Request ID (เลขที่คำขอ)
  const requestIdText = formatPdfRequestId(req);
  if (requestIdText && L.requestId) {
    drawFittedLeft(`เลขที่คำขอ: ${requestIdText}`, L.requestId.x, L.requestId.y, L.requestId.size, 220);
  }

  // 1. Top-right date (เขียนที่ สำนักงานสหกรณ์จังหวัดขอนแก่น วันที่ ... เดือน ... พ.ศ. ...)
  drawFittedCentered(String(appliedParts.day), L.dateDay.x, L.dateDay.y, L.dateDay.size, 21);
  drawFittedCentered(String(appliedParts.month), L.dateMonth.x, L.dateMonth.y, L.dateMonth.size, 45);
  drawFittedCentered(String(appliedParts.year), L.dateYear.x, L.dateYear.y, L.dateYear.size, 24);

  // 2. Main Body Paragraph Line 1 (ข้าพเจ้า ... )
  drawFittedCentered(data.employeeName, L.name.x, L.name.y, L.name.size, 280);

  // 3. Line 2 (ตำแหน่ง ... สังกัด ...)
  drawFittedCentered(data.title, L.title.x, L.title.y, L.title.size, 146);
  drawFittedCentered(data.department, L.department.x, L.department.y, L.department.size, 234);

  // 4. Line 3 (ได้รับอนุญาตให้ลา ... ตั้งแต่วันที่ ...)
  const cleanLeaveType = (req.type || 'พักผ่อน').replace(/^ลา/, '').trim();
  drawFittedCentered(cleanLeaveType, L.leaveType.x, L.leaveType.y, L.leaveType.size, 144);
  const origStartStr = `${origStartParts.day} ${origStartParts.month} ${origStartParts.year}`;
  drawFittedCentered(origStartStr, L.origStart.x, L.origStart.y, L.origStart.size, 174);

  // 5. Line 4 (ถึงวันที่ ... รวม ... วัน นั้น)
  const origEndStr = `${origEndParts.day} ${origEndParts.month} ${origEndParts.year}`;
  drawFittedCentered(origEndStr, L.origEnd.x, L.origEnd.y, L.origEnd.size, 188);
  drawFittedCentered(formatLeaveDays(origDays), L.origDays.x, L.origDays.y, L.origDays.size, 36);

  // 6. Reason for cancellation (เนื่องจาก (ระบุเหตุผล) ...)
  const cleanReason = (req.cancelReason || req.reason || 'มีความจำเป็นเร่งด่วนในการปฏิบัติภารกิจราชการ')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const [r1, r2, r3] = wrapTextForLines(font, cleanReason, L.reasonL1.size, [272, 446, 446]);
  if (r1) drawFittedLeft(r1, L.reasonL1.x, L.reasonL1.y, L.reasonL1.size, 272);
  if (r2) drawFittedLeft(r2, L.reasonL2.x, L.reasonL2.y, L.reasonL2.size, 446);
  if (r3) drawFittedLeft(r3, L.reasonL3.x, L.reasonL3.y, L.reasonL3.size, 446);

  // 7. Cancellation details (จึงขอยกเลิกวันลา ... ตั้งแต่วันที่ ... ถึงวันที่ ... จำนวน ... วัน)
  drawFittedCentered(cleanLeaveType, L.cancelType.x, L.cancelType.y, L.cancelType.size, 144);
  if (!isExplicitlyEmptyCancel && cancelStartParts && cancelEndParts) {
    const cancelStartStr = `${cancelStartParts.day} ${cancelStartParts.month} ${cancelStartParts.year}`;
    drawFittedCentered(cancelStartStr, L.cancelStart.x, L.cancelStart.y, L.cancelStart.size, 176);

    const cancelEndStr = `${cancelEndParts.day} ${cancelEndParts.month} ${cancelEndParts.year}`;
    drawFittedCentered(cancelEndStr, L.cancelEnd.x, L.cancelEnd.y, L.cancelEnd.size, 186);
    drawFittedCentered(formatLeaveDays(cancelDays), L.cancelDays.x, L.cancelDays.y, L.cancelDays.size, 36);
  }

  // 8. Applicant Signature (ลงชื่อ ... (ชื่อเต็ม))
  drawFittedCentered(data.employeeName, L.signName.x, L.signName.y, L.signName.size, 136);

  // 9. Supervisor Opinion & Command (ไม่ติ๊ก อนุญาต/ไม่อนุญาต อัตโนมัติ เพื่อให้พิมพ์แล้วติ๊กด้วยมือเอง)
  const isCancelDecided =
    req.cancelStatus === 'approved' ||
    req.cancelStatus === 'อนุมัติ' ||
    req.cancelStatus === 'rejected' ||
    req.status === 'ยกเลิกวันลา';

  if (isCancelDecided) {
    const approverName = req.cancelApprover || req.approver || 'นายทะเบียน สหกรณ์เจริญ';
    drawFittedCentered(approverName, L.approverName.x, L.approverName.y, L.approverName.size, 126);
    drawFittedCentered('สหกรณ์จังหวัดขอนแก่น', L.approverDept.x, L.approverDept.y, L.approverDept.size, 130);
    const decParts = parseDateParts(req.cancelDecidedAt || now, now);
    drawFittedCentered(String(decParts.day), L.approverDay.x, L.approverDay.y, L.approverDay.size, 19);
    drawFittedCentered(String(decParts.month), L.approverMonth.x, L.approverMonth.y, L.approverMonth.size, 52);
    drawFittedCentered(String(decParts.year), L.approverYear.x, L.approverYear.y, L.approverYear.size, 24);
  }

  await fixZeroWidthGlyphs(pdfDoc, font);
  await fixZeroWidthGlyphs(pdfDoc, fontBold);
  return await pdfDoc.save();
}

/**
 * Download filled official "ใบยกเลิกวันลา.pdf" directly to user device
 */
export async function downloadCancelLeaveSlipPdf(req) {
  const empName = (req.employeeName || 'พนักงาน').replace(/\s+/g, '_');
  const reqCode = formatPdfRequestId(req) || req.id || Date.now();
  const filename = `ใบขอยกเลิกวันลา_${reqCode}_${empName}.pdf`;

  try {
    const pdfBytes = await generateCancelLeavePdfBytes(req);
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  } catch (err) {
    console.error('Error generating cancel leave PDF:', err);
    throw err;
  }
}

/**
 * Open Print/Preview Window for Cancel Leave PDF
 */
export async function printCancelLeaveSlip(req) {
  const reqCode = formatPdfRequestId(req) || req.id || Date.now();
  const title = `ใบขอยกเลิกวันลา_${reqCode}`;
  const printWindow = window.open('', '_blank');

  if (printWindow) {
    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="th">
        <head><meta charset="UTF-8"><title>${title}</title></head>
        <body style="font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; color: #334155;">
          <div>กำลังจัดเตรียมใบขอยกเลิกวันลา PDF...</div>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  try {
    const pdfBytes = await generateCancelLeavePdfBytes(req);
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    if (printWindow && !printWindow.closed) {
      printWindow.location.replace(url);
    } else {
      window.open(url, '_blank');
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    console.error('Error opening cancel leave PDF for print:', err);
    if (printWindow && !printWindow.closed) {
      printWindow.close();
    }
    throw err;
  }
}

export async function downloadLeaveSlipPdf(req, options = {}) {
  if (options.cancelSlip || req.isCancelPdf || req._exportType === 'cancel') {
    return await downloadCancelLeaveSlipPdf(req);
  }
  const category = getLeaveCategory(req);
  const cleanName = (req.employeeName || 'ผู้ขอลา').replace(/\s+/g, '_');
  const filenamePrefix = getSlipFilenamePrefix(category);
  const reqCode = formatPdfRequestId(req) || req.id;
  const filename = `${filenamePrefix}_${reqCode}_${cleanName}.pdf`;

  const useOfficialTemplate =
    category === 'vacation' ||
    category === 'sick' ||
    category === 'personal' ||
    category === 'maternity' ||
    category === 'ordination' ||
    category === 'hajj' ||
    category === 'paternity';

  if (useOfficialTemplate) {
    try {
      const pdfBytes = await generateOfficialLeavePdfBytes(req);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return true;
    } catch (err) {
      console.error('Error generating filled PDF from official template:', err);
      throw err;
    }
  }

  const html = generateLeaveSlipHTML(req);

  const opt = {
    margin: [8, 8, 8, 8],
    filename,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  try {
    await html2pdf().set(opt).from(html).save();
    return true;
  } catch (err) {
    console.error('Error generating PDF with html2pdf, falling back to print window:', err);
    printLeaveSlip(req);
    return false;
  }
}

/**
 * Open Print Window for browser print-to-PDF (uses filled official PDF templates)
 */
export async function printLeaveSlip(req, options = {}) {
  if (options.cancelSlip || req.isCancelPdf || req._exportType === 'cancel') {
    return await printCancelLeaveSlip(req);
  }
  const category = getLeaveCategory(req);
  const filenamePrefix = getSlipFilenamePrefix(category);
  const title = `${filenamePrefix}_${req.id}`;

  const useOfficialTemplate =
    category === 'vacation' ||
    category === 'sick' ||
    category === 'personal' ||
    category === 'maternity' ||
    category === 'ordination' ||
    category === 'hajj' ||
    category === 'paternity';

  const printWindow = window.open('', '_blank');

  if (useOfficialTemplate) {
    if (printWindow) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="th">
          <head><meta charset="UTF-8"><title>${title}</title></head>
          <body style="font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; color: #334155;">
            <div>กำลังจัดเตรียม${filenamePrefix} PDF...</div>
          </body>
        </html>
      `);
      printWindow.document.close();
    }

    try {
      const pdfBytes = await generateOfficialLeavePdfBytes(req);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      if (printWindow && !printWindow.closed) {
        printWindow.location.replace(url);
      } else {
        window.open(url, '_blank');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      console.error('Error opening official PDF for print:', err);
      if (printWindow && !printWindow.closed) {
        printWindow.close();
      }
      throw err;
    }
    return;
  }

  if (!printWindow) {
    window.print();
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="th">
      <head>
        <meta charset="UTF-8">
        <title>${title}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&family=Sarabun:wght@300;400;500;600;700&display=swap" rel="stylesheet">
        <style>
          @font-face {
            font-family: 'TH Sarabun New';
            src: url('${window.location.origin}/fonts/THSarabunNew.ttf') format('truetype');
            font-weight: 400;
            font-style: normal;
          }
          @font-face {
            font-family: 'TH Sarabun New';
            src: url('${window.location.origin}/fonts/THSarabunNew-Bold.ttf') format('truetype');
            font-weight: 700;
            font-style: normal;
          }
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body {
            margin: 0;
            padding: 0;
            background: #ffffff;
            font-family: 'TH Sarabun New', 'THSarabunNew', 'Sarabun', sans-serif;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        </style>
      </head>
      <body>
        ${generateLeaveSlipHTML(req)}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          }
        </script>
      </body>
    </html>
  `);
  printWindow.document.close();
}

/**
 * Export leave requests summary report as PDF (แบ่งแสดงผลเป็น 2 รอบตามปีงบประมาณราชการ)
 */
export async function downloadLeaveSummaryPdf(
  requests,
  title = 'รายงานสรุปตรวจสอบสถานะการลา',
  options = {}
) {
  const now = new Date();
  const monthsThai = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];
  const printDate = `${now.getDate()} ${monthsThai[now.getMonth()]} ${now.getFullYear() + 543}`;
  const fiscalYearBE = Number(options?.fiscalYearBE) || getCurrentFiscalYearBE();

  const round1List = (requests || []).filter((r) =>
    isDateInFiscalRound(r.startDate || r.appliedDate || r.dateRange, fiscalYearBE, 1)
  );
  const round2List = (requests || []).filter((r) =>
    isDateInFiscalRound(r.startDate || r.appliedDate || r.dateRange, fiscalYearBE, 2)
  );
  const otherList = (requests || []).filter(
    (r) => !isDateInFiscalYear(r.startDate || r.appliedDate || r.dateRange, fiscalYearBE)
  );

  const renderRows = (list) => {
    if (!list || list.length === 0) {
      return `
        <tr>
          <td colspan="6" style="padding: 14px 10px; text-align: center; font-size: 11px; color: #94a3b8; background: #f8fafc;">
            ไม่มีรายการลาในรอบนี้
          </td>
        </tr>
      `;
    }
    return list
      .map(
        (r, i) => `
    <tr style="border-bottom: 1px solid #f1f5f9; ${i % 2 === 0 ? 'background: #ffffff;' : 'background: #f8fafc;'}">
      <td style="padding: 7px 10px; font-weight: 600; font-size: 11px;">${escapeHtml(formatPdfRequestId(r) || r.id)}</td>
      <td style="padding: 7px 10px; font-size: 11px;">${escapeHtml(r.employeeName || '-')}</td>
      <td style="padding: 7px 10px; font-size: 11px; color: #15803d; font-weight: 600;">${escapeHtml(r.type)}</td>
      <td style="padding: 7px 10px; font-size: 11px;">${escapeHtml(r.dateRange)}</td>
      <td style="padding: 7px 10px; text-align: center; font-size: 11px; font-weight: bold;">${escapeHtml(r.days)}</td>
      <td style="padding: 7px 10px; text-align: center; font-size: 11px;">
        <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-weight: bold; font-size: 10px; ${
          r.status === 'อนุมัติ'
            ? 'background: #dcfce7; color: #15803d;'
            : r.status === 'อยู่ระหว่างตรวจสอบ'
            ? 'background: #e0f2fe; color: #0369a1;'
            : r.status === 'ไม่อนุมัติ'
            ? 'background: #fee2e2; color: #b91c1c;'
            : 'background: #ffedd5; color: #c2410c;'
        }">
          ${escapeHtml(r.status)}
        </span>
      </td>
    </tr>
  `
      )
      .join('');
  };

  const renderRoundSection = (sectionTitle, subtitle, list, accentColor = '#155A32') => {
    const totalDays = list.reduce((sum, r) => sum + (Number(r.days) || 0), 0);
    return `
      <div style="margin-bottom: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; padding: 6px 10px; background: #f0fdf4; border-left: 4px solid ${accentColor}; border-radius: 4px;">
          <div>
            <strong style="font-size: 13px; color: #113C22;">${sectionTitle}</strong>
            <span style="font-size: 11px; color: #475569; margin-left: 6px;">${subtitle}</span>
          </div>
          <div style="font-size: 11px; color: #15803d; font-weight: 700;">
            ${list.length} รายการ • รวม ${Number(totalDays.toFixed(2))} วัน
          </div>
        </div>
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 11px;">
          <thead>
            <tr style="background: ${accentColor}; color: #ffffff;">
              <th style="padding: 7px 10px; border-radius: 6px 0 0 0;">รหัสคำขอ</th>
              <th style="padding: 7px 10px;">ชื่อผู้ขอ</th>
              <th style="padding: 7px 10px;">ประเภทการลา</th>
              <th style="padding: 7px 10px;">ช่วงวันที่ลา</th>
              <th style="padding: 7px 10px; text-align: center;">จำนวนวัน</th>
              <th style="padding: 7px 10px; text-align: center; border-radius: 0 6px 0 0;">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            ${renderRows(list)}
          </tbody>
        </table>
      </div>
    `;
  };

  const totalInYear = round1List.length + round2List.length;

  const html = `
    <div style="font-family: 'TH Sarabun New', 'THSarabunNew', 'Sarabun', sans-serif; color: #1e293b; padding: 28px 32px; background: #ffffff;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #15803d; padding-bottom: 12px; margin-bottom: 16px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <img src="/logo.png" style="width: 44px; height: 44px; object-fit: contain;" />
          <div>
            <h1 style="font-size: 18px; font-weight: 800; color: #113C22; margin: 0;">SmartLeave - ${escapeHtml(title)}</h1>
            <p style="font-size: 11px; color: #475569; margin: 2px 0 0 0;">
              สำนักงานสหกรณ์จังหวัดขอนแก่น • ประจำปีงบประมาณ ${fiscalYearBE} (แบ่งรายงานเป็น 2 รอบ) • ในปีงบประมาณ ${totalInYear} รายการ
            </p>
          </div>
        </div>
        <div style="text-align: right; font-size: 11px; color: #64748b;">
          วันที่ออกรายงาน: <strong>${printDate}</strong>
        </div>
      </div>

      ${renderRoundSection(
        'รอบที่ 1',
        `(1 ตุลาคม ${fiscalYearBE - 1} – 31 มีนาคม ${fiscalYearBE})`,
        round1List,
        '#155A32'
      )}

      ${renderRoundSection(
        'รอบที่ 2',
        `(1 เมษายน ${fiscalYearBE} – 30 กันยายน ${fiscalYearBE})`,
        round2List,
        '#0F766E'
      )}

      ${
        otherList.length > 0
          ? renderRoundSection(
              'รายการนอกปีงบประมาณที่เลือก',
              `(ไม่อยู่ในช่วงปีงบประมาณ ${fiscalYearBE})`,
              otherList,
              '#475569'
            )
          : ''
      }

      <div style="margin-top: 20px; padding-top: 10px; border-top: 1px dashed #cbd5e1; font-size: 10px; color: #94a3b8; display: flex; justify-content: space-between;">
        <span>ออกรายงานโดยระบบ SmartLeave • สำนักงานสหกรณ์จังหวัดขอนแก่น (สิทธิ์ตลอดปีงบประมาณ / ส่งออกแบ่ง 2 รอบ)</span>
        <span>ปีงบประมาณ ${fiscalYearBE}</span>
      </div>
    </div>
  `;

  const opt = {
    margin: [8, 8, 8, 8],
    filename: `รายงานการลา_ปีงบ${fiscalYearBE}_แบ่ง2รอบ_${Date.now()}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  try {
    await html2pdf().set(opt).from(html).save();
    return true;
  } catch (e) {
    console.error('Error downloading summary PDF:', e);
    return false;
  }
}

/**
 * Generate a sample filled PDF with mock data for Admin live layout preview
 */
export async function generateSamplePdfBytes(formKey, layoutOverrides = null) {
  const sampleBase = {
    id: 'SL-0001',
    employeeName: 'นายสมชาย ใจดี',
    title: 'นักวิชาการสหกรณ์ชำนาญการ',
    department: 'กลุ่มส่งเสริมสหกรณ์ 1',
    phone: '081-234-5678',
    email: 'somchai@cpd.go.th',
    appliedDate: '2026-04-01',
    startDate: '2026-04-10',
    endDate: '2026-04-12',
    days: 3,
    accumulatedVacation: 5,
    previouslyUsed: 2,
    substitute: 'นางสาวสมหญิง รักงาน',
    contactAddress: '123 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000',
  };

  if (formKey === 'sick') {
    return generateSickPersonalMaternityPdfBytes(
      {
        ...sampleBase,
        type: 'ลาป่วย',
        reason: 'มีไข้สูง ปวดศีรษะ แพทย์แนะนำให้พักผ่อน',
        allRequests: [
          {
            id: 'PREV-001',
            employeeName: sampleBase.employeeName,
            type: 'ลาป่วย',
            status: 'อนุมัติ',
            startDate: '2026-02-02',
            endDate: '2026-02-03',
            days: 2,
          },
        ],
      },
      { layoutOverrides }
    );
  }

  if (formKey === 'cancel') {
    return generateCancelLeavePdfBytes(
      {
        ...sampleBase,
        type: 'ลาพักผ่อน',
        cancelRequestedAt: '2026-04-03',
        cancelStartDate: '2026-04-11',
        cancelEndDate: '2026-04-12',
        cancelDays: 2,
        cancelReason: 'มีภารกิจเร่งด่วนในการประชุมตรวจติดตามสหกรณ์ในพื้นที่จังหวัดขอนแก่น',
        cancelStatus: 'approved',
        cancelApprover: 'นายวิทยา ผู้อำนวยการ',
      },
      { layoutOverrides }
    );
  }

  if (formKey === 'ordination') {
    return generateOrdinationPdfBytes(
      {
        ...sampleBase,
        typeKey: 'ordination',
        ordinationSubType: 'ordination',
        type: 'ลาอุปสมบท',
        days: 15,
        startDate: '2026-04-10',
        endDate: '2026-04-24',
      },
      { layoutOverrides }
    );
  }

  if (formKey === 'hajj') {
    return generateHajjPdfBytes(
      {
        ...sampleBase,
        typeKey: 'ordination',
        ordinationSubType: 'hajj',
        type: 'ลาไปประกอบพิธีฮัจย์',
        days: 30,
        startDate: '2026-05-01',
        endDate: '2026-05-30',
      },
      { layoutOverrides }
    );
  }

  if (formKey === 'paternity') {
    return generatePaternityPdfBytes(
      {
        ...sampleBase,
        typeKey: 'paternity',
        type: 'ลาไปช่วยเหลือภริยาที่คลอดบุตร',
        days: 15,
        startDate: '2026-04-10',
        endDate: '2026-04-30',
      },
      { layoutOverrides }
    );
  }

  return generateVacationPdfBytes(
    {
      ...sampleBase,
      type: 'ลาพักผ่อน',
      reason: 'พักผ่อนประจำปี กลับภูมิลำเนา',
    },
    { layoutOverrides }
  );
}
