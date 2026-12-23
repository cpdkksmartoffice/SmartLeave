/**
 * ข้อมูลวันหยุดประจำปีและวันหยุดพิเศษที่ผู้ดูแลระบบ (Admin) เป็นผู้กำหนดเอง 100%
 * ลบวันหยุดราชการแบบตายตัวออกทั้งหมด เพื่อให้ Admin เพิ่ม/แก้ไข/ลบวันหยุดได้เองอย่างอิสระ
 */

const THAI_MONTHS_FULL = [
  '',
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const THAI_MONTHS_SHORT = [
  '',
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const HOLIDAY_TYPE_META = {
  official: {
    label: 'วันหยุดราชการ',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  substitute: {
    label: 'วันหยุดชดเชย',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  special: {
    label: 'วันหยุดพิเศษ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

function formatHolidayEntry(ch) {
  if (!ch || !ch.dateStr || typeof ch.dateStr !== 'string') return null;
  const parts = ch.dateStr.trim().split('-');
  if (parts.length < 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || m < 1 || m > 12 || d < 1 || d > 31) {
    return null;
  }
  const yearBE = y + 543;
  const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const typeKey = ch.type === 'substitute' ? 'substitute' : ch.type === 'official' ? 'official' : 'special';
  const badge = HOLIDAY_TYPE_META[typeKey]?.label || 'วันหยุดพิเศษ';

  return {
    id: ch.id || `custom-hol-${dateStr}`,
    dateStr,
    year: y,
    yearBE,
    month: m,
    day: d,
    name: ch.name || 'วันหยุด',
    description: ch.description || '',
    fullDate: `${d} ${THAI_MONTHS_FULL[m]} ${yearBE}`,
    shortDate: `${d} ${THAI_MONTHS_SHORT[m]} ${yearBE}`,
    badge,
    isCustom: true,
    type: typeKey,
    createdBy: ch.createdBy || 'ผู้ดูแลระบบ',
    createdAt: ch.createdAt || '',
  };
}

/**
 * ดึงรายการวันหยุดสำหรับปี ค.ศ. ที่ระบุ (เฉพาะวันหยุดที่ Admin เพิ่มไว้เท่านั้น)
 */
export function getCalendarHolidays(year, customHolidays = []) {
  const baseYear = Number(year) || new Date().getFullYear();
  const mapByDate = {};

  if (Array.isArray(customHolidays)) {
    customHolidays.forEach((ch) => {
      const formatted = formatHolidayEntry(ch);
      if (formatted && formatted.year === baseYear) {
        mapByDate[formatted.dateStr] = formatted;
      }
    });
  }

  const uniqueList = Object.values(mapByDate);
  uniqueList.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  return uniqueList;
}

/**
 * ดึงรายการวันหยุดทั้งหมดทุกปีที่ Admin กำหนด (เรียงตามวันที่)
 */
export function getAllCustomHolidaysFormatted(customHolidays = []) {
  const mapByDate = {};
  if (Array.isArray(customHolidays)) {
    customHolidays.forEach((ch) => {
      const formatted = formatHolidayEntry(ch);
      if (formatted) {
        mapByDate[formatted.dateStr] = formatted;
      }
    });
  }
  const list = Object.values(mapByDate);
  list.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  return list;
}

/**
 * ดึงวันหยุดในรูปแบบ Map { 'YYYY-MM-DD': holidayObj } เพื่อใช้งานในปฏิทินและตัวเลือกวันที่
 */
export function getHolidaysMap(year, customHolidays = []) {
  const list = getCalendarHolidays(year, customHolidays);
  const map = {};
  list.forEach((h) => {
    map[h.dateStr] = h;
  });
  return map;
}

/**
 * สร้างรายการประกาศจากฝ่ายบุคคล โดยดึงวันหยุดที่ Admin กำหนดไว้ในระบบ
 */
export function generateHolidayAnnouncements(referenceDate = new Date(), customHolidays = []) {
  const ref = referenceDate instanceof Date && !isNaN(referenceDate) ? referenceDate : new Date();
  const currentYear = ref.getFullYear();
  const todayStr = `${currentYear}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;

  const allHolidays = getAllCustomHolidaysFormatted(customHolidays);
  const upcomingHolidays = allHolidays.filter((h) => h.dateStr >= todayStr);
  const closestDateStr = upcomingHolidays.length > 0 ? upcomingHolidays[0].dateStr : null;

  const holidayAnnouncements = upcomingHolidays.slice(0, 8).map((h) => ({
    id: `ann-hol-${h.dateStr}`,
    title: `แจ้งวันหยุด: ${h.name}`,
    content: h.description
      ? `วันหยุดวันที่ ${h.fullDate} (${h.name}) — ${h.description}`
      : `หยุดทำการวันที่ ${h.fullDate} เนื่องใน${h.name}`,
    date: h.shortDate,
    badge: h.badge,
    pinned: h.dateStr === closestDateStr,
    holidayDate: h.dateStr,
    isHoliday: true,
  }));

  const standardAnnouncements = [
    {
      id: 'ann-policy-med',
      title: 'การส่งเอกสารใบรับรองแพทย์สำหรับการลาป่วยเกิน 2 วัน',
      content: 'เจ้าหน้าที่ที่ลาป่วยติดต่อกันเกิน 2 วันทำการ กรุณาแนบใบรับรองแพทย์จากสถานพยาบาลที่ได้รับการรับรองผ่านระบบ SmartLeave ภายใน 3 วันทำการหลังกลับมาปฏิบัติงาน',
      date: '25 ต.ค. 2569',
      badge: 'ระเบียบสหกรณ์',
      pinned: false,
      isHoliday: false,
    },
    {
      id: 'ann-policy-carry',
      title: 'การโอนย้ายวันลาพักผ่อนที่เหลือเข้าสู่รอบปีงบประมาณใหม่',
      content: 'ฝ่ายบริหารทั่วไปขอแจ้งเงื่อนไขการสะสมวันลาพักผ่อนคงเหลือ โดยเจ้าหน้าที่สามารถยกยอดสะสมวันลาพักผ่อนได้ตามระเบียบราชการและอายุงาน กรุณาวางแผนการลาล่วงหน้า',
      date: '15 ต.ค. 2569',
      badge: 'แจ้งเตือน',
      pinned: false,
      isHoliday: false,
    },
  ];

  const combined = [...holidayAnnouncements, ...standardAnnouncements];
  combined.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return 0;
  });

  return combined;
}
