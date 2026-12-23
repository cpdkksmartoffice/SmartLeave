import {
  getCurrentFiscalYearBE,
  isDateInFiscalYear,
  isDateInFiscalRound,
} from './thaiDate';

/**
 * Pure-JS OOXML (.xlsx) Generator matching official template:
 * "สรุปวันลา 2569(ส่งกรม).xlsx" (สำนักงานสหกรณ์จังหวัดขอนแก่น)
 *
 * Generates 4 formatted A4-Landscape worksheets with TH SarabunIT๙ typography,
 * exact 18-column layout (A..R), merged group headers for Round 1 & Round 2,
 * cell borders, and official signature footers.
 */

// ---------------------------------------------------------------------------
// 1. Minimal Standard ZIP (STORE / method 0) writer for .xlsx packaging
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBytes(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // method = STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // method = STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

// ---------------------------------------------------------------------------
// 2. XML Helpers & Styling matching สรุปวันลา 2569(ส่งกรม).xlsx
// ---------------------------------------------------------------------------
function xmlEscape(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx1) {
  let n = idx1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Style indices (cellXfs):
 * 0: Default (TH SarabunIT๙ 16)
 * 1: Title bold centered (TH SarabunIT๙ 17 bold)
 * 2: Table header bold centered wrapped with thin border & light gray/green tint
 * 3: Data cell centered with thin border (TH SarabunIT๙ 15)
 * 4: Data cell left-aligned with thin border (TH SarabunIT๙ 15)
 * 5: Data cell number centered with thin border (TH SarabunIT๙ 15)
 * 6: Data cell left-aligned wrapped with thin border (TH SarabunIT๙ 14) - for อื่นๆ
 * 7: Footer centered no border (TH SarabunIT๙ 15)
 * 8: Data cell first name (left border, no right border so B+C look seamless)
 * 9: Data cell last name (no left border, right border)
 */
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="15"/><name val="TH SarabunIT๙"/></font>
    <font><b/><sz val="17"/><name val="TH SarabunIT๙"/></font>
    <font><b/><sz val="15"/><name val="TH SarabunIT๙"/></font>
    <font><sz val="14"/><name val="TH SarabunIT๙"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color auto="1"/></left>
      <right style="thin"><color auto="1"/></right>
      <top style="thin"><color auto="1"/></top>
      <bottom style="thin"><color auto="1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color auto="1"/></left>
      <right/>
      <top style="thin"><color auto="1"/></top>
      <bottom style="thin"><color auto="1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/>
      <right style="thin"><color auto="1"/></right>
      <top style="thin"><color auto="1"/></top>
      <bottom style="thin"><color auto="1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
  </cellXfs>
</styleSheet>`;

const COL_WIDTHS = [
  4.8,  // A: ที่
  16.5, // B: ชื่อ
  15.5, // C: นามสกุล
  23.5, // D: ตำแหน่ง
  7.2,  // E: รอบ1 ลาป่วย
  6.5,  // F: รอบ1 ลากิจ
  11.0, // G: รอบ1 ลาพักผ่อน
  10.2, // H: รอบ1 ลาอุปสมบท
  10.5, // I: รอบ1 ลาคลอดบุตร
  5.5,  // J: รอบ1 สาย
  15.5, // K: รอบ1 อื่นๆ (โปรดระบุ)
  7.2,  // L: รอบ2 ลาป่วย
  6.5,  // M: รอบ2 ลากิจ
  11.0, // N: รอบ2 ลาพักผ่อน
  10.2, // O: รอบ2 ลาอุปสมบท
  10.5, // P: รอบ2 ลาคลอดบุตร
  5.5,  // Q: รอบ2 สาย
  15.5, // R: รอบ2 อื่นๆ (โปรดระบุ)
];

function cellStr(colIdx1, rowNum, value, styleId) {
  const ref = `${colLetter(colIdx1)}${rowNum}`;
  if (value === null || value === undefined || value === '') {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t>${xmlEscape(value)}</t></is></c>`;
}

function cellNumOrBlank(colIdx1, rowNum, numVal, styleId) {
  const ref = `${colLetter(colIdx1)}${rowNum}`;
  const n = Number(numVal);
  if (!Number.isFinite(n) || n <= 0) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  const clean = Number.isInteger(n) ? n : Number(n.toFixed(1));
  return `<c r="${ref}" s="${styleId}"><v>${clean}</v></c>`;
}

// ---------------------------------------------------------------------------
// 3. Employee Name Splitting & Leave Aggregation Logic
// ---------------------------------------------------------------------------
function splitThaiNameForColumns(emp) {
  const prefix = String(emp.prefix || '').trim();
  const fn = String(emp.firstName || '').trim();
  const ln = String(emp.lastName || '').trim();
  if (fn || ln) {
    const colB = prefix && !fn.startsWith(prefix) ? `${prefix}${fn}` : fn;
    return { colB: colB.trim(), colC: ln };
  }
  const full = String(emp.name || emp.employeeName || '').trim();
  if (!full) return { colB: '', colC: '' };
  const parts = full.split(/\s+/);
  if (parts.length === 1) return { colB: parts[0], colC: '' };
  const last = parts.pop();
  return { colB: parts.join(' '), colC: last };
}

function cleanNumId(val) {
  if (val === null || val === undefined || val === '') return '';
  const m = String(val).match(/\d+/);
  return m ? m[0] : '';
}

function normName(val) {
  return String(val || '').replace(/\s+/g, '').trim().toLowerCase();
}

function doesRequestMatchEmployee(req, emp) {
  if (!req || !emp) return false;
  const rUid = cleanNumId(req.userId ?? req.user_id);
  const eUid = cleanNumId(emp.raw_id ?? emp.userId ?? emp.id);
  if (rUid && eUid && rUid === eUid) return true;
  if (
    req.employeeId &&
    emp.employeeId &&
    String(req.employeeId).toLowerCase() === String(emp.employeeId).toLowerCase()
  ) {
    return true;
  }
  const rEmail = String(req.employeeEmail || req.email || '').trim().toLowerCase();
  const eEmail = String(emp.email || '').trim().toLowerCase();
  if (rEmail && eEmail && rEmail === eEmail) return true;
  const rName = normName(req.employeeName);
  const eName = normName(emp.name);
  if (rName && eName && rName === eName) return true;
  return false;
}

function classifyLeaveColumn(req) {
  const tk = String(req.typeKey || '').toLowerCase();
  const t = String(req.type || '');
  if (tk === 'sick' || t.includes('ป่วย')) return { col: 'sick' };
  if (tk === 'personal' || t.includes('กิจ')) return { col: 'personal' };
  if (tk === 'vacation' || t.includes('พักผ่อน') || t.includes('พักร้อน')) return { col: 'vacation' };
  if (tk === 'ordination' || tk === 'hajj' || t.includes('อุปสมบท') || t.includes('ฮัจย์')) {
    return { col: 'ordination' };
  }
  if (tk === 'maternity' || (t.includes('คลอด') && !t.includes('ภริยา'))) return { col: 'maternity' };
  if (tk === 'paternity' || t.includes('ภริยา')) return { col: 'other', label: 'ช่วยเหลือภริยาฯ' };
  if (tk === 'military' || t.includes('ตรวจเลือก') || t.includes('เตรียมพล')) return { col: 'other', label: 'ตรวจเลือกฯ' };
  if (tk === 'study' || t.includes('ศึกษา')) return { col: 'other', label: 'ลาศึกษาฯ' };
  if (tk === 'international' || t.includes('ระหว่างประเทศ')) return { col: 'other', label: 'ปฏิบัติงานฯ' };
  if (tk === 'spouse' || t.includes('คู่สมรส')) return { col: 'other', label: 'ติดตามคู่สมรส' };
  if (tk === 'rehab' || t.includes('ฟื้นฟู')) return { col: 'other', label: 'ฟื้นฟูสมรรถภาพ' };
  return { col: 'other', label: t || 'อื่นๆ' };
}

function createEmptyRoundStats() {
  return {
    sick: 0,
    personal: 0,
    vacation: 0,
    ordination: 0,
    maternity: 0,
    late: 0,
    otherMap: {},
  };
}

function formatOtherText(otherMap) {
  const parts = Object.entries(otherMap)
    .filter(([, days]) => days > 0)
    .map(([label, days]) => `${label} ${Number.isInteger(days) ? days : Number(days.toFixed(1))} วัน`);
  return parts.join(', ');
}

function computeEmployeeRows(empList, allRequests, fiscalYearBE) {
  const approvedInFy = (allRequests || []).filter((r) => {
    if (!r) return false;
    const st = String(r.status || '').trim().toLowerCase();
    if (st !== 'อนุมัติ' && st !== 'approved') return false;
    if (Number(r.days || 0) <= 0) return false;
    return isDateInFiscalYear(r.startDate || r.dateRange || r.appliedDate, fiscalYearBE);
  });

  return empList.map((emp, idx) => {
    const r1 = createEmptyRoundStats();
    const r2 = createEmptyRoundStats();

    approvedInFy.forEach((req) => {
      if (!doesRequestMatchEmployee(req, emp)) return;
      const days = Number(req.days) || 0;
      const dateRef = req.startDate || req.dateRange || req.appliedDate;
      const target = isDateInFiscalRound(dateRef, fiscalYearBE, 1) ? r1 : r2;
      const cls = classifyLeaveColumn(req);
      if (cls.col === 'other') {
        target.otherMap[cls.label] = (target.otherMap[cls.label] || 0) + days;
      } else {
        target[cls.col] += days;
      }
    });

    const { colB, colC } = splitThaiNameForColumns(emp);
    return {
      index: idx + 1,
      colB,
      colC,
      title: emp.title || emp.position || '',
      r1,
      r2,
    };
  });
}

// ---------------------------------------------------------------------------
// 4. Build Individual Worksheet XML matching สรุปวันลา 2569(ส่งกรม).xlsx
// ---------------------------------------------------------------------------
function buildWorksheetXml({
  titleLine,
  subtitleLine = 'สังกัด  สำนักงานสหกรณ์จังหวัดขอนแก่น',
  rowsData,
  fiscalYearBE,
  showLeftChecker = false,
}) {
  const merges = [
    'A1:R1',
    'A2:R2',
    'A4:A5',
    'B4:C5',
    'D4:D5',
    'E4:K4',
    'L4:R4',
  ];

  const colsXml = COL_WIDTHS.map(
    (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
  ).join('');

  const xmlRows = [];

  // Row 1: Title
  xmlRows.push(
    `<row r="1" ht="24" customHeight="1">${cellStr(1, 1, titleLine, 1)}</row>`
  );
  // Row 2: Subtitle
  xmlRows.push(
    `<row r="2" ht="22" customHeight="1">${cellStr(1, 2, subtitleLine, 1)}</row>`
  );
  // Row 3: Spacer
  xmlRows.push(`<row r="3" ht="10.5" customHeight="1"/>`);

  // Row 4: Group Headers
  const r4Cells = [
    cellStr(1, 4, 'ที่', 2),
    cellStr(2, 4, 'ชื่อ - สกุล', 2),
    cellStr(3, 4, '', 2),
    cellStr(4, 4, 'ตำแหน่ง', 2),
    cellStr(5, 4, `รอบที่ 1 (1 ตุลาคม ${fiscalYearBE - 1} - 31 มีนาคม ${fiscalYearBE})`, 2),
    cellStr(6, 4, '', 2),
    cellStr(7, 4, '', 2),
    cellStr(8, 4, '', 2),
    cellStr(9, 4, '', 2),
    cellStr(10, 4, '', 2),
    cellStr(11, 4, '', 2),
    cellStr(12, 4, `รอบที่ 2 (1 เมษายน ${fiscalYearBE} - 30 กันยายน ${fiscalYearBE})`, 2),
    cellStr(13, 4, '', 2),
    cellStr(14, 4, '', 2),
    cellStr(15, 4, '', 2),
    cellStr(16, 4, '', 2),
    cellStr(17, 4, '', 2),
    cellStr(18, 4, '', 2),
  ];
  xmlRows.push(`<row r="4" ht="24" customHeight="1">${r4Cells.join('')}</row>`);

  // Row 5: Sub Headers
  const subHeaders = [
    '', '', '', '',
    'ลาป่วย', 'ลากิจ', 'ลาพักผ่อน', 'ลาอุปสมบท', 'ลาคลอดบุตร', 'สาย', 'อื่นๆ (โปรดระบุ)',
    'ลาป่วย', 'ลากิจ', 'ลาพักผ่อน', 'ลาอุปสมบท', 'ลาคลอดบุตร', 'สาย', 'อื่นๆ (โปรดระบุ)',
  ];
  const r5Cells = subHeaders.map((h, i) => cellStr(i + 1, 5, h, 2));
  xmlRows.push(`<row r="5" ht="24" customHeight="1">${r5Cells.join('')}</row>`);

  // Row 6+: Employee Data Rows (ensure at least 1 blank row if empty)
  const effectiveRows =
    rowsData.length > 0
      ? rowsData
      : [
          {
            index: 1,
            colB: '',
            colC: '',
            title: '',
            r1: createEmptyRoundStats(),
            r2: createEmptyRoundStats(),
          },
        ];

  effectiveRows.forEach((item, idx) => {
    const rNum = 6 + idx;
    const cells = [
      cellNumOrBlank(1, rNum, item.index, 3),
      cellStr(2, rNum, item.colB, 8),
      cellStr(3, rNum, item.colC, 9),
      cellStr(4, rNum, item.title, 4),
      cellNumOrBlank(5, rNum, item.r1.sick, 5),
      cellNumOrBlank(6, rNum, item.r1.personal, 5),
      cellNumOrBlank(7, rNum, item.r1.vacation, 5),
      cellNumOrBlank(8, rNum, item.r1.ordination, 5),
      cellNumOrBlank(9, rNum, item.r1.maternity, 5),
      cellNumOrBlank(10, rNum, item.r1.late, 5),
      cellStr(11, rNum, formatOtherText(item.r1.otherMap), 6),
      cellNumOrBlank(12, rNum, item.r2.sick, 5),
      cellNumOrBlank(13, rNum, item.r2.personal, 5),
      cellNumOrBlank(14, rNum, item.r2.vacation, 5),
      cellNumOrBlank(15, rNum, item.r2.ordination, 5),
      cellNumOrBlank(16, rNum, item.r2.maternity, 5),
      cellNumOrBlank(17, rNum, item.r2.late, 5),
      cellStr(18, rNum, formatOtherText(item.r2.otherMap), 6),
    ];
    xmlRows.push(`<row r="${rNum}" ht="22" customHeight="1">${cells.join('')}</row>`);
  });

  // Footer Signature Block (3 rows below last data row)
  const footerStart = 6 + effectiveRows.length + 2;
  const f1 = footerStart;
  const f2 = footerStart + 1;
  const f3 = footerStart + 2;
  const f4 = footerStart + 3;

  merges.push(`K${f1}:O${f1}`, `K${f3}:O${f3}`, `K${f4}:O${f4}`);
  if (showLeftChecker) {
    merges.push(`B${f1}:C${f1}`, `B${f2}:C${f2}`, `B${f3}:C${f3}`, `B${f4}:C${f4}`);
  }

  xmlRows.push(
    `<row r="${f1}" ht="21" customHeight="1">${
      showLeftChecker ? cellStr(2, f1, 'ได้ตรวจสอบความถูกต้องแล้ว', 7) : ''
    }${cellStr(11, f1, 'รับรองว่าถูกต้อง', 7)}</row>`
  );
  xmlRows.push(
    `<row r="${f2}" ht="21" customHeight="1">${
      showLeftChecker ? cellStr(2, f2, 'ลงชื่อ............................เจ้าหน้าที่', 7) : ''
    }</row>`
  );
  xmlRows.push(
    `<row r="${f3}" ht="21" customHeight="1">${
      showLeftChecker ? cellStr(2, f3, '(นางมลิพร  แดงน้อย)', 7) : ''
    }${cellStr(11, f3, '(นางสุคนธ์ทิพย์  โพธิ์หล้า)', 7)}</row>`
  );
  xmlRows.push(
    `<row r="${f4}" ht="21" customHeight="1">${
      showLeftChecker ? cellStr(2, f4, 'เจ้าพนักงานการเงินและบัญชี', 7) : ''
    }${cellStr(11, f4, 'หัวหน้าฝ่ายบริหารทั่วไป', 7)}</row>`
  );

  const mergesXml = `<mergeCells count="${merges.length}">${merges
    .map((m) => `<mergeCell ref="${m}"/>`)
    .join('')}</mergeCells>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="21"/>
  <cols>${colsXml}</cols>
  <sheetData>${xmlRows.join('')}</sheetData>
  ${mergesXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  <pageSetup paperSize="9" scale="80" orientation="landscape"/>
</worksheet>`;
}

// ---------------------------------------------------------------------------
// 5. Public Export API
// ---------------------------------------------------------------------------
export function buildLeaveSummaryExcelBytes({
  employees = [],
  leaveRequests = [],
  fiscalYearBE = getCurrentFiscalYearBE(),
  departmentFilter = 'all',
} = {}) {
  // Filter active employees (optionally by departmentFilter; exclude pure ADM-001 if no leaves)
  const baseEmployees = (employees || []).filter((e) => {
    if (!e) return false;
    if (departmentFilter && departmentFilter !== 'all' && e.department !== departmentFilter) {
      return false;
    }
    if (String(e.employeeId || '').toUpperCase() === 'ADM-001') {
      const hasAnyLeave = (leaveRequests || []).some((r) => doesRequestMatchEmployee(r, e));
      return hasAnyLeave;
    }
    return true;
  });

  // Also include any employee found in leaveRequests who might not be in employees list
  const mergedEmployees = [...baseEmployees];
  (leaveRequests || []).forEach((r) => {
    if (!r || !r.employeeName) return;
    if (departmentFilter && departmentFilter !== 'all' && r.department !== departmentFilter) {
      return;
    }
    const exists = mergedEmployees.some((e) => doesRequestMatchEmployee(r, e));
    if (!exists) {
      mergedEmployees.push({
        id: r.employeeId || `req-emp-${r.id}`,
        raw_id: r.userId,
        employeeId: r.employeeId,
        name: r.employeeName,
        email: r.employeeEmail || r.email || '',
        title: r.title || '',
        department: r.department || '',
        employmentType: r.employmentType || 'ข้าราชการ',
      });
    }
  });

  const civilServants = mergedEmployees.filter(
    (e) => !e.employmentType || e.employmentType === 'ข้าราชการ'
  );
  const permanentEmployees = mergedEmployees.filter(
    (e) => e.employmentType === 'ลูกจ้างประจำ'
  );
  const govEmployees = mergedEmployees.filter(
    (e) => e.employmentType === 'พนักงานราชการ'
  );

  const sheets = [
    {
      name: 'สรุปวันลาประจำปีข้าราชการ',
      xml: buildWorksheetXml({
        titleLine: `บัญชีสรุปวันลาของข้าราชการ ประจำปีงบประมาณ  ${fiscalYearBE}`,
        rowsData: computeEmployeeRows(civilServants, leaveRequests, fiscalYearBE),
        fiscalYearBE,
        showLeftChecker: false,
      }),
    },
    {
      name: 'สรุปวันลาประจำปีลูกจ้างประจำ',
      xml: buildWorksheetXml({
        titleLine: `บัญชีสรุปวันลาของลูกจ้างประจำ ประจำปีงบประมาณ  ${fiscalYearBE}`,
        rowsData: computeEmployeeRows(permanentEmployees, leaveRequests, fiscalYearBE),
        fiscalYearBE,
        showLeftChecker: false,
      }),
    },
    {
      name: 'สรุปวันลาประจำปีพนักงานราชการ',
      xml: buildWorksheetXml({
        titleLine: `บัญชีสรุปวันลาของพนักงานราชการ ประจำปีงบประมาณ  ${fiscalYearBE}`,
        rowsData: computeEmployeeRows(govEmployees, leaveRequests, fiscalYearBE),
        fiscalYearBE,
        showLeftChecker: false,
      }),
    },
    {
      name: 'สรุปวันลาประจำปี สกจ.ขก',
      xml: buildWorksheetXml({
        titleLine: `บัญชีสรุปวันลาของสำนักงานสหกรณ์จังหวัดขอนแก่น ประจำปีงบประมาณ  ${fiscalYearBE}`,
        rowsData: computeEmployeeRows(mergedEmployees, leaveRequests, fiscalYearBE),
        fiscalYearBE,
        showLeftChecker: true,
      }),
    },
  ];

  return packageWorkbookZip(sheets);
}

function packageWorkbookZip(sheets) {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('\n    ')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: STYLES_XML },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, content: s.xml })),
  ];

  return buildZipBytes(zipEntries);
}

/**
 * ส่งออกบัญชีสรุปวันลารายบุคคล (.xlsx) โดยใช้ฟอร์มเดียวกับแบบฟอร์มส่งกรม
 * (18 คอลัมน์ A-R, แบ่งรอบที่ 1 และรอบที่ 2, ฟอนต์ TH SarabunIT๙, แนวนอน A4)
 */
export function buildIndividualLeaveSummaryExcelBytes({
  employee,
  leaveRequests = [],
  fiscalYearBE = getCurrentFiscalYearBE(),
} = {}) {
  if (!employee) {
    throw new Error('ไม่พบข้อมูลบุคลากรสำหรับการส่งออกรายบุคคล');
  }

  const empTypeLabel = employee.employmentType || 'ข้าราชการ';
  const rawDept = String(employee.department || '').trim();
  const subtitleLine = rawDept
    ? rawDept.includes('สำนักงานสหกรณ์จังหวัดขอนแก่น')
      ? `สังกัด  ${rawDept}`
      : `สังกัด  ${rawDept}  สำนักงานสหกรณ์จังหวัดขอนแก่น`
    : 'สังกัด  สำนักงานสหกรณ์จังหวัดขอนแก่น';

  const rowsData = computeEmployeeRows([employee], leaveRequests, fiscalYearBE);

  const sheets = [
    {
      name: 'สรุปวันลารายบุคคล',
      xml: buildWorksheetXml({
        titleLine: `บัญชีสรุปวันลาของ${empTypeLabel} (รายบุคคล) ประจำปีงบประมาณ  ${fiscalYearBE}`,
        subtitleLine,
        rowsData,
        fiscalYearBE,
        showLeftChecker: true,
      }),
    },
  ];

  return packageWorkbookZip(sheets);
}

export function downloadIndividualLeaveSummaryExcel({
  employee,
  leaveRequests = [],
  fiscalYearBE = getCurrentFiscalYearBE(),
} = {}) {
  const bytes = buildIndividualLeaveSummaryExcelBytes({
    employee,
    leaveRequests,
    fiscalYearBE,
  });

  const safeName = String(employee?.name || employee?.employeeName || 'บุคลากร')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_');

  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `สรุปวันลารายบุคคล_${safeName}_${fiscalYearBE}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export function downloadLeaveSummaryExcel({
  employees = [],
  leaveRequests = [],
  fiscalYearBE = getCurrentFiscalYearBE(),
  departmentFilter = 'all',
} = {}) {
  const bytes = buildLeaveSummaryExcelBytes({
    employees,
    leaveRequests,
    fiscalYearBE,
    departmentFilter,
  });

  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `สรุปวันลา_${fiscalYearBE}(ส่งกรม).xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
