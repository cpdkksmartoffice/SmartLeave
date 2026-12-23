# 🌿 SmartLeave — ระบบบริหารจัดการวันเวลาของการลา
### สำนักงานสหกรณ์จังหวัดขอนแก่น (Khon Kaen Provincial Cooperative Office)

**SmartLeave** คือระบบบริหารจัดการการลา สถิติวันลา แจ้งเตือนผ่าน LINE OA และออกเอกสารแบบฟอร์มใบลาราชการอิเล็กทรอนิกส์ (PDF) สำหรับบุคลากรภาครัฐ พัฒนาให้สอดคล้องกับระเบียบสำนักนายกรัฐมนตรีว่าด้วยการลาของข้าราชการ โครงสร้าง 14 กลุ่มงานของสำนักงานสหกรณ์จังหวัดขอนแก่น และรองรับการติดตั้งใช้งานเป็นเว็บแอปบนมือถือ (PWA)

พัฒนาบนสถาปัตยกรรม **Serverless Full-Stack** ด้วย **React 18 + Vite 6 + Tailwind CSS + Cloudflare Workers + Cloudflare D1 (SQLite)**

---

## 🌟 ฟีเจอร์หลักของระบบ (Key Features)

### 1. ระบบยืนยันตัวตน สมัครสมาชิก จัดการบุคลากร และ PDPA
- **สมัครสมาชิกและเข้าสู่ระบบ (`LoginView`, `RegisterView`, `ForgotPasswordView`):**
  - รองรับคำนำหน้าชื่อ `นาย`, `นาง`, `นางสาว` และ `อื่นๆ` (กรอกเอง) ป้องกันคำนำหน้าซ้ำซ้อนอัตโนมัติ
  - เข้าสู่ระบบด้วยชื่อผู้ใช้งานหรืออีเมล พร้อมรหัสผ่านขั้นต่ำ 8 ตัวอักษร และระบบกู้คืนรหัสผ่านผ่าน OTP 6 หลักทางอีเมล
  - แยกสิทธิ์ตามบทบาท (**RBAC**): ผู้ใช้งานทั่วไป (`User / Employee`) และผู้ดูแลระบบ/ผู้อนุมัติ (`Admin / Approver`)
- **จัดการบุคลากรและอายุงาน (`AdminEmployeesView`):**
  - ผู้ดูแลระบบสามารถบันทึก **วันที่เริ่มงาน (`hire_date`)** ของบุคลากรแต่ละคนเพื่อคำนวณอายุงานและสิทธิ์วันลาพักผ่อนสะสมอัตโนมัติ
  - หน้าต่างแก้ไขข้อมูลพนักงานแบบแท็บด้านซ้าย แยกหมวด **ข้อมูลส่วนตัวและสิทธิ์** และ **สิทธิ์และโควตาวันลา** ชัดเจน
- **คุ้มครองข้อมูลส่วนบุคคล (PDPA Consent):** บันทึกความยินยอมตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 พร้อมประวัติการตรวจสอบ (`pdpa_consents`, `pdpa_audit_logs`, `data_subject_requests`)

---

### 2. ระเบียบการลา 11 ประเภท การนับวันลา และปีงบประมาณราชการ

#### 📅 ปีงบประมาณและการส่งออกรายงาน
- **สิทธิ์วันลาประจำปีงบประมาณ:** คิดสิทธิ์เต็ม 1 ปีงบประมาณ (`1 ตุลาคม – 30 กันยายน`)
- **การส่งออกรายงาน Excel:** แบ่งสรุปเป็น 2 รอบการประเมินตามระเบียบราชการ
  - **รอบที่ 1:** 1 ตุลาคม – 31 มีนาคม
  - **รอบที่ 2:** 1 เมษายน – 30 กันยายน

#### 📋 ประเภทการลาที่รองรับ (ครบ 11 ประเภท) และหลักเกณฑ์การนับวันลา
- **กลุ่มนับเฉพาะวันทำการ** *(ไม่รวมวันเสาร์-อาทิตย์ และวันหยุดราชการ/วันหยุดที่ Admin กำหนด)*:
  1. ลาพักผ่อน *(รองรับลาครึ่งวันเช้า/บ่าย)*
  2. ลากิจส่วนตัว *(รองรับลาครึ่งวันเช้า/บ่าย)*
  3. ลาป่วย *(รองรับลาครึ่งวันเช้า/บ่าย, ลาตั้งแต่ 3 วันขึ้นไปบังคับแนบใบรับรองแพทย์)*
  4. ลาไปช่วยเหลือภริยาที่คลอดบุตร *(เฉพาะเพศชาย)*
- **กลุ่มนับวันต่อเนื่อง** *(รวมวันเสาร์-อาทิตย์ และวันหยุด)*:
  5. ลาคลอดบุตร *(เฉพาะเพศหญิง)*
  6. ลาอุปสมบทหรือลาไปประกอบพิธีฮัจย์ *(เฉพาะเพศชาย)*
  7. ลาเข้ารับการตรวจเลือกหรือเข้ารับการเตรียมพล *(เฉพาะเพศชาย)*
  8. ลาไปศึกษา ฝึกอบรม หรือดูงาน
  9. ลาไปปฏิบัติงานในองค์กรระหว่างประเทศ
  10. ลาติดตามคู่สมรส
  11. ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ

#### ⏱️ เงื่อนไขการลาย้อนหลัง (Backdated Leave)
- **ลาป่วย / ลาคลอดบุตร / ลาไปฟื้นฟูสมรรถภาพด้านอาชีพ:** ลาย้อนหลังได้ไม่เกิน **30 วัน**
- **ลาไปช่วยเหลือภริยาที่คลอดบุตร:** ลาย้อนหลังได้ไม่เกิน **15 วัน**
- **ประเภทการลาอื่นๆ (เช่น ลาพักผ่อน, ลากิจ):** เลือกได้ตั้งแต่วันปัจจุบันเป็นต้นไป

#### 📊 โควตาวันลาพื้นฐานตามประเภทบุคลากร
| ประเภทบุคลากร | ลาป่วย | ลาคลอดบุตร | ลากิจส่วนตัว | ลาพักผ่อน |
| :--- | :---: | :---: | :---: | :--- |
| **ข้าราชการ** | 60 วัน | 90 วัน | 45 วัน | 10 วัน/ปี *(อายุงาน 1–9 ปี สะสมได้ไม่เกิน 20 วัน, อายุงาน 10 ปีขึ้นไป สะสมได้ไม่เกิน 30 วัน)* |
| **ลูกจ้างประจำ** | 60 วัน | 90 วัน | 45 วัน | 10 วัน/ปี |
| **พนักงานราชการ** | เท่าที่ป่วยจริง (ได้รับค่าตอบแทน 30 วัน) | 90 วัน | 10 วัน | 10 วัน/ปี |

---

### 3. ระบบยื่นคำขอลา ยกเลิกวันลา อนุมัติ และถังขยะ
- **รหัสคำขอมาตรฐาน `SL-0000`:** รันเลขที่คำขออัตโนมัติ แสดงในตารางและมุมซ้ายบนของเอกสาร PDF (ทั้งในตัวอย่าง Live Preview และไฟล์พิมพ์จริง)
- **หน้าขอยกเลิกการลา (`LeaveRequestModal`):**
  - **ยกเลิกทั้งหมด (ค่าเริ่มต้น):** แสดงการ์ดสรุปสั้น 1 แถว เช่น `ยกเลิกทั้งหมด 31 วัน (4 ธ.ค. 2569 – 3 ม.ค. 2570)` กรอกเหตุผลและกดส่งได้ทันที
  - **ยกเลิกบางส่วน (เลือกวันที่):** ขยาย **ปฏิทินเดือนแบบกดเลือกวันโดยตรง** สำหรับใบลาหลายวัน เมื่อคลิกเลือกวันที่ต้องการยกเลิกช่องนั้นจะเปลี่ยนเป็น **สีแดง** รองรับใบลาข้ามเดือน แยกวันหยุด/วันทำการ พร้อม Live Preview PDF อัปเดตอัตโนมัติ
  - เมื่อผู้ดูแลระบบอนุญาตในหน้า `AdminCancelApprovalsView` ระบบจะคำนวณวันลาคงเหลือและคืนโควตาให้อัตโนมัติ
- **หน้าจัดการคำขอลา (`ApproverView`):** สลับสถานะ `ยังไม่ยื่นเอกสาร` / `อยู่ระหว่างตรวจสอบ`, กด `อนุมัติ` หรือ `ไม่อนุมัติ` (บังคับเหตุผลเมื่อไม่อนุมัติ) พร้อม Optimistic UI
- **เปิดดูเอกสารแนบในแอป (`AttachmentPreviewModal`):** รองรับดูไฟล์รูปภาพ (PNG/JPG/WEBP) และ PDF ผ่าน Blob URL พร้อมปุ่มเปิดแท็บใหม่และดาวน์โหลด ไม่โดนเบราว์เซอร์บล็อก
- **ถังขยะผู้ดูแลระบบ (`AdminTrashView`):** จัดเก็บรายการที่ลบไว้ชั่วคราวพร้อมเอกสารแนบ สามารถกู้คืนหรือลบถาวรได้

---

### 4. ปฏิทินการลา ไทม์ไลน์ และจัดการวันหยุด
- **ปฏิทินการลา (`CalendarView`):**
  - สลับมุมมองได้ 2 แบบ: **ปฏิทินเดือน** (แสดงจุดสีแยกประเภทการลา + ชื่อจริง พร้อมแถบ Legend ด้านบน และไฮไลต์วันเสาร์-อาทิตย์/วันหยุดราชการ) และ **ไทม์ไลน์ (วันที่ 1–31)** แยกตามรายชื่อพนักงาน/แผนก
  - มีตัวกรองตามฝ่าย/แผนก, ประเภทการลา และช่องค้นหาชื่อพนักงาน
  - **Admin สามารถกดลาให้พนักงานแทนได้โดยตรงจากปฏิทิน** พร้อมระบบค้นหาและเลือกชื่อพนักงาน
- **จัดการวันหยุด (`AdminHolidaysView`):** แท็บสำหรับ Admin เพิ่มวันหยุดเองและลบวันหยุดราชการออก โดยมีผลต่อการคำนวณวันลาและปฏิทินทันที
- **ปฏิทินเลือกวันที่ พ.ศ. (`ThaiDatePicker`):** รองรับเลือกปีล่วงหน้าได้ **10 ปี** และแสดงผลผ่าน React Portal เพื่อไม่ให้ถูกตัดขอบภายใน Modal

---

### 5. ระบบเอกสารแบบฟอร์มราชการ PDF มาตรฐาน TH Sarabun New
- เติมข้อมูลลงแบบฟอร์ม PDF ราชการจริง **ครบ 6 แบบฟอร์ม** ด้วย **`pdf-lib` + `@pdf-lib/fontkit`**:
  1. ใบลาพักผ่อน (`vacation-leave-template.pdf`)
  2. ใบลาป่วย / ลากิจส่วนตัว / ลาคลอดบุตร (`sick-personal-maternity-template.pdf`)
  3. ใบขอยกเลิกวันลา (`cancel-leave-template.pdf`) *(เว้นช่องติ๊กอนุญาต/ไม่อนุญาตไว้สำหรับติ๊กด้วยมือ)*
  4. ใบลาอุปสมบท (`ordination-leave-template.pdf`) *(เว้นช่องเคย/ไม่เคยไว้สำหรับติ๊กด้วยมือ)*
  5. ใบลาไปประกอบพิธีฮัจย์ (`hajj-leave-template.pdf`) *(เว้นช่องเคย/ไม่เคยไว้สำหรับติ๊กด้วยมือ)*
  6. ใบลาไปช่วยเหลือภริยาที่คลอดบุตร (`paternity-leave-template.pdf`)
- ใช้ฟอนต์มาตรฐานราชการ **TH Sarabun New ขนาดเริ่มต้น 16 pt** พร้อมระบบแก้ Zero-Width Glyph สำหรับสระและวรรณยุกต์ภาษาไทย
- แสดง **Live PDF Preview** ด้านข้างแบบเรียลไทม์ขณะกรอกคำขอลาและคำขอยกเลิกวันลา
- เครื่องมือ **ตั้งค่าตำแหน่งและขนาดตัวอักษร PDF (`PdfLayoutEditorView`)** ให้ Admin ปรับพิกัด (X, Y) และขนาดฟอนต์แต่ละช่องได้เอง

---

### 6. ตารางสรุปการลา รายงานสถิติ LINE OA และเว็บแอปมือถือ (PWA)
- **ตารางสรุปการลา (`LeaveSummaryView`, `LeaveSummaryTable`) และรายงานสถิติ (`ReportsView`):** ค้นหา กรองตามประเภทการลา/แผนก/ปีงบประมาณ และส่งออกไฟล์ **Excel** (`exportLeaveSummaryExcel.js`) สำหรับส่งกรม
- **เชื่อมต่อ LINE Official Account (`LineOaSettingsView`):** จัดการการตั้งค่า LINE OA, ผูกบัญชีพนักงานกับ LINE User ID และส่งแจ้งเตือนอัตโนมัติผ่าน Cloudflare Workers Cron Triggers
- **รองรับการติดตั้งเป็นเว็บแอปบนมือถือ (PWA):** มี `manifest.webmanifest` และชุดไอคอนแอปครบทุกขนาด (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`) สำหรับเพิ่มลงหน้าจอโฮมทั้ง iOS และ Android
- **การออกแบบ UX/UI:** แถบเมนูซ้ายปิด-เปิดได้พร้อมปุ่มปิดบน Sidebar, ไอคอนตั้งค่าระบบมุมขวาบนของ Header และแถบนำทางล่างสำหรับมือถือ (`MobileBottomNav`)

---

## 💻 เทคโนโลยีที่ใช้พัฒนา (Tech Stack)

### Frontend
- **Core Framework:** [React 18.3](https://react.dev/) + [Vite 6.1](https://vitejs.dev/)
- **Styling:** [Tailwind CSS 3.4](https://tailwindcss.com/) + PostCSS + Autoprefixer
- **Icons & Visuals:** [Lucide React](https://lucide.dev/), [Canvas Confetti](https://www.npmjs.com/package/canvas-confetti)
- **PDF & Thai Fonts:** [pdf-lib](https://pdf-lib.js.org/), [@pdf-lib/fontkit](https://www.npmjs.com/package/@pdf-lib/fontkit), [html2pdf.js](https://www.npmjs.com/package/html2pdf.js), **TH Sarabun New (TTF)**

### Backend, Database & Automation
- **Serverless API & Assets:** [Cloudflare Workers](https://workers.cloudflare.com/) (`worker/index.js`) + Static Assets (`dist/`)
- **Database:** [Cloudflare D1](https://developers.cloudflare.com/d1/) (Serverless SQLite)
- **Scheduled Jobs:** Cloudflare Workers Cron Triggers (`0,30 0-4 * * *`)
- **Messaging Integration:** LINE Messaging API (LINE OA)

---

## 📂 โครงสร้างโปรเจกต์ (Project Structure)

```text
SmartLeave/
├── database/                                  # สคริปต์สร้างและตั้งต้นฐานข้อมูล SQL / D1
│   ├── cloudflare_d1_schema.sql
│   ├── schema.sql
│   └── seed.sql
├── public/                                    # ไฟล์ Static Assets, PWA Icons, แบบฟอร์ม PDF และฟอนต์
│   ├── fonts/
│   │   ├── THSarabunNew.ttf                   # ฟอนต์ไทยสารบรรณตัวปกติ (สำหรับ PDF)
│   │   └── THSarabunNew-Bold.ttf              # ฟอนต์ไทยสารบรรณตัวหนา
│   ├── mascot/                                # รูปภาพมาสคอตประกอบ UI
│   ├── manifest.webmanifest                   # ไฟล์คอนฟิก PWA สำหรับติดตั้งบนมือถือ
│   ├── icon-192.png / icon-512.png / icon-maskable-512.png / apple-touch-icon.png
│   ├── logo.png                               # ตราสัญลักษณ์สำนักงานสหกรณ์จังหวัดขอนแก่น
│   ├── vacation-leave-template.pdf            # แบบฟอร์มใบลาพักผ่อน
│   ├── sick-personal-maternity-template.pdf   # แบบฟอร์มใบลาป่วย ลากิจ ลาคลอดบุตร
│   ├── cancel-leave-template.pdf              # แบบฟอร์มใบขอยกเลิกวันลา
│   ├── ordination-leave-template.pdf          # แบบฟอร์มใบลาอุปสมบท
│   ├── hajj-leave-template.pdf                # แบบฟอร์มใบลาไปประกอบพิธีฮัจย์
│   └── paternity-leave-template.pdf           # แบบฟอร์มใบลาไปช่วยเหลือภริยาที่คลอดบุตร
├── src/
│   ├── components/
│   │   ├── views/                             # หน้าจอหลักแต่ละเมนู
│   │   │   ├── AdminCancelApprovalsView.jsx   # พิจารณาคำขอยกเลิกวันลา
│   │   │   ├── AdminDashboardView.jsx         # แดชบอร์ดผู้ดูแลระบบ
│   │   │   ├── AdminEmployeesView.jsx         # จัดการข้อมูลพนักงาน วันเริ่มงาน และโควตาวันลา
│   │   │   ├── AdminHolidaysView.jsx          # จัดการวันหยุดราชการและวันหยุดเพิ่มเติม
│   │   │   ├── AdminTrashView.jsx             # ถังขยะและกู้คืนข้อมูลคำขอลา
│   │   │   ├── ApproverView.jsx               # จัดการและอนุมัติคำขอลา
│   │   │   ├── CalendarView.jsx               # ปฏิทินการลา & มุมมองไทม์ไลน์ (1–31)
│   │   │   ├── DashboardView.jsx              # หน้าหลักผู้ใช้งานทั่วไป
│   │   │   ├── LeaveHistoryView.jsx           # ประวัติและสถานะการลาของตนเอง
│   │   │   ├── LeaveSummaryView.jsx           # หน้าตารางสรุปการลาทั้งหมด
│   │   │   ├── LineOaSettingsView.jsx         # ตั้งค่าและเชื่อมต่อ LINE Official Account
│   │   │   ├── PdfLayoutEditorView.jsx        # ตั้งค่าพิกัดและขนาดฟอนต์แบบฟอร์ม PDF
│   │   │   ├── ReportsView.jsx                # รายงานสถิติการลาประจำปีงบประมาณ
│   │   │   └── SettingsView.jsx               # ข้อมูลส่วนตัวและเปลี่ยนรหัสผ่าน
│   │   ├── AnnouncementsModal.jsx             # โมดอลประกาศและวันหยุดราชการ
│   │   ├── AnnouncementsWidget.jsx            # วิดเจ็ตประกาศ
│   │   ├── AttachmentPreviewModal.jsx         # โมดอลเปิดดูเอกสารแนบ (รูปภาพ / PDF)
│   │   ├── CalendarWidget.jsx                 # วิดเจ็ตปฏิทินย่อ
│   │   ├── DinoMascot.jsx                     # คอมโพเนนต์มาสคอต
│   │   ├── EmptyState.jsx                     # คอมโพเนนต์สถานะไม่มีข้อมูล
│   │   ├── ForgotPasswordView.jsx             # หน้ากู้คืนรหัสผ่านด้วย OTP 6 หลัก
│   │   ├── Header.jsx                         # แถบด้านบน แจ้งเตือน โปรไฟล์ และไอคอนตั้งค่าระบบ
│   │   ├── HeroBanner.jsx                     # แบนเนอร์ส่วนหัว
│   │   ├── LeaveDetailModal.jsx               # โมดอลรายละเอียดคำขอลา แก้ไขใบลา และดูไฟล์แนบ
│   │   ├── LeaveRequestModal.jsx              # โมดอลยื่นขอลาและขอยกเลิกวันลาพร้อม Live PDF Preview
│   │   ├── LeaveSummaryTable.jsx              # ตารางสรุปการลาพร้อมตัวกรองและส่งออก Excel
│   │   ├── LoginView.jsx                      # หน้าเข้าสู่ระบบ
│   │   ├── MobileBottomNav.jsx                # แถบนำทางล่างสำหรับมือถือ
│   │   ├── PdpaConsentView.jsx                # หน้ายินยอมนโยบาย PDPA
│   │   ├── PrivacyPolicyModal.jsx             # โมดอลนโยบายความเป็นส่วนตัว
│   │   ├── QuickActionBanner.jsx              # แถบทางลัด
│   │   ├── RecentLeavesWidget.jsx             # วิดเจ็ตรายการลาล่าสุด
│   │   ├── RegisterView.jsx                   # หน้าสมัครสมาชิกใหม่
│   │   ├── Sidebar.jsx                        # แถบเมนูด้านซ้ายแบบปิด-เปิดได้
│   │   ├── StatCards.jsx                      # การ์ดสรุปโควตาวันลา
│   │   ├── StatusConfirmModal.jsx             # โมดอลยืนยันอนุมัติ/ไม่อนุมัติ
│   │   ├── ThaiDatePicker.jsx                 # ปฏิทินเลือกวันที่ พ.ศ. (รองรับ 10 ปีล่วงหน้า + Portal)
│   │   └── ValidationAlertModal.jsx           # โมดอลแจ้งเตือนตรวจสอบข้อมูลฟอร์ม
│   ├── context/
│   │   └── LeaveContext.jsx                   # ศูนย์กลาง State และซิงก์ข้อมูลกับ Cloudflare D1
│   ├── data/
│   │   ├── holidays.js                        # ข้อมูลวันหยุดราชการประจำปี
│   │   └── mockData.js                        # โครงสร้างข้อมูลและค่าตั้งต้น
│   ├── services/
│   │   └── api.js                             # REST API Client เชื่อมต่อ Cloudflare Workers
│   ├── utils/
│   │   ├── attachmentViewer.js                # ตัวช่วยแปลง Blob URL สำหรับเปิดดู/ดาวน์โหลดไฟล์แนบ
│   │   ├── exportLeaveSummaryExcel.js         # ระบบส่งออกตารางสรุปการลาเป็น Excel (แบ่ง 2 รอบ)
│   │   ├── exportPdf.js                       # ระบบสร้างใบลา PDF ทางการ 6 แบบฟอร์ม (TH Sarabun New)
│   │   └── thaiDate.js                        # คำนวณปีงบประมาณ นับวันลา อายุงาน และวันที่ พ.ศ.
│   ├── App.jsx                                # Routing และ Responsive Layout หลัก
│   ├── index.css                              # สไตล์หลัก Tailwind และ @font-face TH Sarabun New
│   └── main.jsx                               # Entry Point ของแอปพลิเคชัน
├── worker/
│   └── index.js                               # Backend API (Cloudflare Workers + D1 + LINE OA + Cron)
├── wrangler.toml                              # ค่าคอนฟิก Cloudflare Workers, Assets, D1 และ Cron
├── vite.config.js                             # ค่าคอนฟิก Vite
├── tailwind.config.js                         # ค่าคอนฟิก Tailwind CSS
└── package.json                               # Dependencies และ Scripts
```

---

## 🗄️ โครงสร้างฐานข้อมูลหลัก (Cloudflare D1 SQLite)

อ้างอิงจาก `database/cloudflare_d1_schema.sql`:
- **บุคลากรและสิทธิ์:** `departments`, `roles`, `users`, `user_sessions`
- **การลาและโควตา:** `leave_types`, `employee_leave_quotas`, `leave_requests`, `leave_attachments`, `leave_approval_history`
- **PDPA และความปลอดภัย:** `pdpa_policies`, `pdpa_consents`, `pdpa_audit_logs`, `data_subject_requests`
- **การสื่อสารและจัดการระบบ:** `announcements`, `notifications`, `trash_bin` *(รวมถึงตารางวันหยุดและการตั้งค่า LINE OA ที่จัดการผ่าน `worker/index.js`)*

---

## 🚀 วิธีการติดตั้งและใช้งาน (Getting Started)

### ข้อกำหนดเบื้องต้น (Prerequisites)
- [Node.js](https://nodejs.org/) เวอร์ชัน 18 ขึ้นไป (แนะนำ LTS)
- npm (ติดตั้งมาพร้อม Node.js)

### 1. ติดตั้ง Dependencies
```bash
npm install
```

### 2. รันโหมดพัฒนา Frontend (Development)
```bash
npm run dev
```
เปิดใช้งานผ่านเบราว์เซอร์ที่ `http://localhost:5173`

### 3. รันโหมดพัฒนา Backend API (Cloudflare Workers)
```bash
npx wrangler dev
```

### 4. สร้างไฟล์ Production Build และ Deploy
```bash
npm run build
npx wrangler deploy
```
ผลลัพธ์การ build จะอยู่ที่โฟลเดอร์ `dist/` ซึ่งถูกผูกไว้ใน `wrangler.toml` (`[assets] directory = "./dist"`) พร้อม Deploy ขึ้น Cloudflare Workers

---

## 🏛️ โครงสร้างสังกัดกลุ่ม / ฝ่ายในระบบ (14 กลุ่มงาน)
1. ฝ่ายบริหารทั่วไป
2. กลุ่มจัดตั้งและส่งเสริมสหกรณ์
3. กลุ่มส่งเสริมและพัฒนาการบริหารการจัดการสหกรณ์
4. กลุ่มส่งเสริมและพัฒนาธุรกิจสหกรณ์
5. กลุ่มตรวจการสหกรณ์
6. กลุ่มส่งเสริมสหกรณ์ 1 – 8 (8 กลุ่ม)
7. นิคมสหกรณ์ดงมูล

---

## 📄 ลิขสิทธิ์ (License)
สงวนลิขสิทธิ์โดย **สำนักงานสหกรณ์จังหวัดขอนแก่น** (Khon Kaen Provincial Cooperative Office) พ.ศ. 2569 (2026)
