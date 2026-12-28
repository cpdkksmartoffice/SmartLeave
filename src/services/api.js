/**
 * API SERVICE CLIENT: SmartLeave & PDPA Integration Layer
 * ชั้นการเชื่อมต่อ API สำหรับส่งและรับข้อมูลระหว่าง Frontend และ Backend Database
 * รองรับการเชื่อมต่อกับ REST API จริง (เช่น Express, Fastify, NestJS หรือ Laravel)
 */

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

class ApiService {
  /**
   * Helper สำหรับยิง HTTP Request
   */
  async request(endpoint, options = {}) {
    const token = localStorage.getItem('smartleave_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    };

    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const err = new Error(
          errorData.message || errorData.error || `HTTP error! status: ${response.status}`
        );
        err.status = response.status;
        throw err;
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType && !contentType.includes('application/json')) {
        throw new Error('Unexpected non-JSON response from API');
      }

      return await response.json();
    } catch (error) {
      // เมื่อยังไม่ได้เปิด Backend ให้ Fallback ทำงานแบบ Local State ได้อย่างราบรื่น
      console.warn(`[API] ${endpoint} request failed, using local persistence fallback:`, error.message);
      throw error;
    }
  }

  // ==========================================
  // 1. ระบบยืนยันตัวตน (Authentication & User)
  // ==========================================
  async login(identifier, password) {
    return this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        englishName: identifier,
        email: identifier,
        username: identifier,
        identifier,
        password,
      }),
    });
  }

  async register(userData) {
    return this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  async getProfile() {
    return this.request('/auth/me');
  }

  async getEmployees() {
    return this.request('/employees');
  }

  async updateProfile(profileData) {
    return this.request('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(profileData),
    });
  }

  async sendPasswordResetOtp(email) {
    return this.request('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async verifyPasswordResetOtp(email, otp) {
    return this.request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    });
  }

  async resetPasswordWithOtp(email, otp, newPassword) {
    return this.request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword }),
    });
  }

  async resetPassword(email, newPassword) {
    return this.request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, newPassword }),
    });
  }

  async changePassword(currentPassword, newPassword, email, userId) {
    return this.request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, email, userId }),
    });
  }

  async adminResetPassword(userIdOrEmail, newPassword) {
    const isEmail = typeof userIdOrEmail === 'string' && userIdOrEmail.includes('@');
    return this.request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: isEmail ? userIdOrEmail : undefined,
        userId: !isEmail ? userIdOrEmail : undefined,
        newPassword,
      }),
    });
  }

  // ==========================================
  // 2. ข้อมูลการลาและโควตา (Leaves & Quotas)
  // ==========================================
  async getLeaveRequests(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/leaves${query ? `?${query}` : ''}`);
  }

  async createLeaveRequest(leaveData) {
    return this.request('/leaves', {
      method: 'POST',
      body: JSON.stringify(leaveData),
    });
  }

  async updateLeaveRequest(requestId, leaveData) {
    return this.request(`/leaves/${requestId}`, {
      method: 'PUT',
      body: JSON.stringify(leaveData),
    });
  }

  async deleteLeaveRequest(requestId, deletedBy = '') {
    return this.request(`/leaves/${requestId}`, {
      method: 'DELETE',
      headers: deletedBy ? { 'X-Deleted-By': encodeURIComponent(deletedBy) } : {},
    });
  }

  async getLeaveDetail(requestId) {
    return this.request(`/leaves/${requestId}`);
  }

  async approveLeave(requestId, remark) {
    return this.request(`/leaves/${requestId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }

  async rejectLeave(requestId, remark) {
    return this.request(`/leaves/${requestId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }

  async updateLeaveStatus(requestId, status, remark) {
    return this.request(`/leaves/${requestId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, remark }),
    });
  }

  async requestCancelLeave(requestId, cancelData) {
    return this.request(`/leaves/${requestId}/cancel-request`, {
      method: 'POST',
      body: JSON.stringify(cancelData),
    });
  }

  async approveCancelLeave(requestId, remark) {
    return this.request(`/leaves/${requestId}/cancel-approve`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }

  async rejectCancelLeave(requestId, remark) {
    return this.request(`/leaves/${requestId}/cancel-reject`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }

  async getUserQuotas(userId, year) {
    const params = new URLSearchParams({ userId });
    if (year) params.set('year', year);
    return this.request(`/quotas?${params.toString()}`);
  }

  async updateEmployeeQuota(userId, quotaData) {
    return this.request(`/employees/${userId}/quotas`, {
      method: 'PUT',
      body: JSON.stringify(quotaData),
    });
  }

  async createEmployee(employeeData) {
    return this.request('/employees', {
      method: 'POST',
      body: JSON.stringify(employeeData),
    });
  }

  async updateEmployee(employeeId, employeeData) {
    return this.request(`/employees/${employeeId}`, {
      method: 'PUT',
      body: JSON.stringify(employeeData),
    });
  }

  async deleteEmployee(employeeId, deletedBy = '') {
    return this.request(`/employees/${employeeId}`, {
      method: 'DELETE',
      headers: deletedBy ? { 'X-Deleted-By': encodeURIComponent(deletedBy) } : {},
    });
  }

  // ==========================================
  // 2.5 ระบบถังขยะ (Trash Bin - เก็บไว้ 1 ปีก่อนลบถาวร)
  // ==========================================
  async getTrashItems(entityType = '') {
    const query = entityType ? `?entityType=${encodeURIComponent(entityType)}` : '';
    return this.request(`/trash${query}`);
  }

  async restoreTrashItem(trashId) {
    return this.request(`/trash/${trashId}/restore`, {
      method: 'POST',
    });
  }

  async permanentDeleteTrashItem(trashId) {
    return this.request(`/trash/${trashId}`, {
      method: 'DELETE',
    });
  }

  async emptyTrash(entityType = '') {
    return this.request('/trash/empty', {
      method: 'POST',
      body: JSON.stringify(entityType ? { entityType } : {}),
    });
  }

  // ==========================================
  // 3. กฎหมาย PDPA และความยินยอม (Consent)
  // ==========================================
  async getLatestPrivacyPolicy() {
    return this.request('/pdpa/policy/latest');
  }

  async submitConsent(consentData) {
    return this.request('/pdpa/consent', {
      method: 'POST',
      body: JSON.stringify(consentData),
    });
  }

  async revokeConsent(consentType) {
    return this.request('/pdpa/consent/revoke', {
      method: 'POST',
      body: JSON.stringify({ consentType }),
    });
  }

  async getConsentAuditLogs() {
    return this.request('/pdpa/audit-logs');
  }

  // ==========================================
  // 4. การแจ้งเตือนและประกาศ (Notifications)
  // ==========================================
  async getAnnouncements() {
    return this.request('/announcements');
  }

  async getNotifications(userParam) {
    let query = '';
    if (userParam) {
      if (typeof userParam === 'object') {
        const id = userParam.id || userParam.raw_id;
        const code = userParam.employeeId;
        const email = userParam.email;
        const role = userParam.role;
        const params = new URLSearchParams();
        if (id) params.set('userId', id);
        if (code) params.set('employeeId', code);
        if (email) params.set('email', email);
        if (role) params.set('role', role);
        query = `?${params.toString()}`;
      } else {
        query = `?userId=${encodeURIComponent(userParam)}`;
      }
    }
    return this.request(`/notifications${query}`);
  }

  async markNotificationAsRead(id) {
    return this.request(`/notifications/${id}/read`, {
      method: 'PUT',
    });
  }

  async markAllNotificationsRead(userParam) {
    return this.request('/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({
        userId: userParam?.id || userParam?.raw_id || userParam,
        role: userParam?.role,
      }),
    });
  }

  // ==========================================
  // 5. การตั้งค่าพิกัดแบบฟอร์ม PDF (PDF Layout Calibration)
  // ==========================================
  async getPdfLayouts() {
    return this.request('/settings/pdf-layouts');
  }

  async savePdfLayouts(layouts) {
    return this.request('/settings/pdf-layouts', {
      method: 'POST',
      body: JSON.stringify(layouts === null ? { reset: true, layouts: null } : { layouts }),
    });
  }

  // ==========================================
  // 6. การจัดการวันหยุด (Admin Holidays Management)
  // ==========================================
  async getHolidays() {
    return this.request('/settings/holidays');
  }

  async saveHolidays(holidays) {
    return this.request('/settings/holidays', {
      method: 'POST',
      body: JSON.stringify({ holidays: Array.isArray(holidays) ? holidays : [] }),
    });
  }

  // ==========================================
  // 7. การแจ้งเตือนสรุปรายวันเข้ากลุ่ม LINE OA
  // ==========================================
  async getLineConfig() {
    return this.request('/settings/line-config');
  }

  async saveLineConfig(config) {
    return this.request('/settings/line-config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  async getLineDailySummaryPreview(date, onlyApproved = null) {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (onlyApproved !== null) params.set('onlyApproved', onlyApproved ? '1' : '0');
    const qs = params.toString();
    return this.request(`/line/daily-summary-preview${qs ? `?${qs}` : ''}`);
  }

  async sendLineDailySummary({ date = null, groupId = null, onlyApproved = null } = {}) {
    return this.request('/line/send-daily-summary', {
      method: 'POST',
      body: JSON.stringify({
        ...(date ? { date } : {}),
        ...(groupId !== null ? { groupId } : {}),
        ...(onlyApproved !== null ? { onlyApproved } : {}),
      }),
    });
  }

  // ==========================================
  // 8. สถานะและการใช้งานฐานข้อมูล Cloudflare D1 (Admin Only)
  // ==========================================
  async getD1Usage({ period = 'daily', source = 'auto', days = 30 } = {}) {
    const params = new URLSearchParams();
    if (period) params.set('period', period);
    if (source) params.set('source', source);
    if (days) params.set('days', String(days));
    const qs = params.toString();
    return this.request(`/admin/d1-usage${qs ? `?${qs}` : ''}`);
  }

  async saveD1UsageConfig(config) {
    return this.request('/admin/d1-usage/config', {
      method: 'POST',
      body: JSON.stringify(config || {}),
    });
  }

  // ==========================================
  // 9. คำขอแก้ไขวัน/เดือน/ปีที่เริ่มงาน (ต้องให้ Admin ยืนยัน)
  // ==========================================
  async requestHireDateChange(requestedHireDate, oldHireDate = '') {
    return this.request('/hire-date-requests', {
      method: 'POST',
      body: JSON.stringify({
        requestedHireDate,
        ...(oldHireDate ? { oldHireDate } : {}),
      }),
    });
  }

  async getHireDateRequests() {
    return this.request('/hire-date-requests');
  }

  async getHireDateRequestById(requestId) {
    return this.request(`/hire-date-requests/${encodeURIComponent(requestId)}`);
  }

  async approveHireDateRequest(requestId, remark = '') {
    return this.request(`/hire-date-requests/${encodeURIComponent(requestId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }

  async rejectHireDateRequest(requestId, remark = '') {
    return this.request(`/hire-date-requests/${encodeURIComponent(requestId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ remark }),
    });
  }
}

export const api = new ApiService();
export default api;

