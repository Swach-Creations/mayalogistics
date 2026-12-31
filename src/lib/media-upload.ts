export type UploadedMedia = {
  id: string;
  url: string;
  kind: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  filename: string;
  storage: 'postgres' | 'r2';
};

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif';
export const VIDEO_ACCEPT = 'video/mp4,video/webm';
export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
export const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) return true;
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  return false;
}

export function isSafeCtaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^(mailto|tel):/i.test(trimmed)) return true;
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function uploadStaffMedia(
  file: File,
  expectedKind: 'image' | 'video',
  onProgress?: (percent: number) => void,
): Promise<UploadedMedia> {
  const allowed = expectedKind === 'image' ? ALLOWED_IMAGE_MIMES : ALLOWED_VIDEO_MIMES;
  const maxBytes = expectedKind === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  const mime = (file.type || '').toLowerCase();

  if (!allowed.has(mime)) {
    return Promise.reject(
      new Error(
        expectedKind === 'image'
          ? 'Choose a JPG, PNG, WebP, or AVIF image file.'
          : 'Choose an MP4 or WebM video file.',
      ),
    );
  }
  if (file.size <= 0) {
    return Promise.reject(new Error('The selected file is empty.'));
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return Promise.reject(new Error(`File is too large. Maximum ${expectedKind} size is ${mb} MB.`));
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/staff/media', true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status === 401) {
        window.location.assign('/staff/login');
        reject(new Error('Please sign in again.'));
        return;
      }
      let data: (UploadedMedia & { error?: string }) | null = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.url) {
        onProgress?.(100);
        resolve(data);
        return;
      }
      reject(new Error(data?.error || 'Upload failed. Please try again.'));
    });

    xhr.addEventListener('error', () => {
      reject(new Error('Network error while uploading. Please try again.'));
    });

    xhr.addEventListener('abort', () => {
      reject(new Error('Upload was cancelled.'));
    });

    xhr.send(file);
  });
}
