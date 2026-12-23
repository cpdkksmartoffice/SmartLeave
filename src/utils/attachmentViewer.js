/**
 * Utility helpers for viewing & downloading attached documents (PDF, Images, etc.)
 * Safely converts base64 data: URLs into Blob Object URLs so modern browsers
 * (Chrome, Edge, Firefox, Safari, Mobile) never block viewing or downloading.
 */

export function isImageAttachment(url = '', name = '') {
  const safeUrl = String(url || '').trim().toLowerCase();
  const safeName = String(name || '').trim().toLowerCase();
  return (
    /^data:image\/(png|jpeg|jpg|gif|webp|bmp);/i.test(safeUrl) ||
    /\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(safeName) ||
    /\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(safeUrl)
  );
}

export function isPdfAttachment(url = '', name = '') {
  const safeUrl = String(url || '').trim().toLowerCase();
  const safeName = String(name || '').trim().toLowerCase();
  return (
    safeUrl.startsWith('data:application/pdf') ||
    /\.pdf(\?.*)?$/i.test(safeName) ||
    /\.pdf(\?.*)?$/i.test(safeUrl)
  );
}

/**
 * Converts a data: URL to a Blob. Returns null if not a data: URL or conversion fails.
 */
export function dataUrlToBlob(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return null;
  }
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(5, commaIdx); // e.g. "application/pdf;base64"
    const body = dataUrl.slice(commaIdx + 1);
    const isBase64 = /;base64/i.test(header);
    const mimeType = header.split(';')[0] || 'application/octet-stream';

    if (isBase64) {
      const cleaned = body.replace(/\s/g, '');
      const binaryStr = atob(cleaned);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }

    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: mimeType });
  } catch (err) {
    console.error('[attachmentViewer] Failed to decode data URL:', err);
    return null;
  }
}

/**
 * Validates that an attachment URL uses a safe protocol/MIME scheme (blocks javascript:, vbscript:, data:text/html, data:image/svg+xml).
 */
export function isSafeAttachmentUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://') || lower.startsWith('blob:')) {
    return true;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  if (lower.startsWith('data:application/pdf;')) {
    return true;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Returns { objectUrl, shouldRevoke } suitable for <iframe src>, <img src>, or window.open.
 */
export function createViewableUrl(url) {
  if (!url || typeof url !== 'string') {
    return { objectUrl: '', shouldRevoke: false };
  }
  const trimmed = url.trim();
  if (!isSafeAttachmentUrl(trimmed)) {
    return { objectUrl: '', shouldRevoke: false };
  }
  if (trimmed.startsWith('data:')) {
    const blob = dataUrlToBlob(trimmed);
    if (blob) {
      return { objectUrl: URL.createObjectURL(blob), shouldRevoke: true };
    }
    return { objectUrl: '', shouldRevoke: false };
  }
  return { objectUrl: trimmed, shouldRevoke: false };
}

/**
 * Opens an attachment in a new browser tab using a Blob URL (avoids browser data: navigation block).
 */
export function openAttachmentInNewTab(url, name = 'เอกสารแนบ') {
  if (!url) return false;
  const { objectUrl, shouldRevoke } = createViewableUrl(url);
  if (!objectUrl) return false;

  const win = window.open(objectUrl, '_blank', 'noopener,noreferrer');
  if (shouldRevoke) {
    // Keep alive long enough for the new tab to load the PDF/image
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }, 60000);
  }
  return Boolean(win);
}

/**
 * Downloads an attachment cleanly using a Blob URL.
 */
export function downloadAttachment(url, name = 'เอกสารแนบ') {
  if (!url) return;
  const { objectUrl, shouldRevoke } = createViewableUrl(url);
  if (!objectUrl) return;

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name || 'เอกสารแนบ';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (shouldRevoke) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }, 10000);
  }
}
