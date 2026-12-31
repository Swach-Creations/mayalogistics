import { createHash, createHmac, randomUUID } from 'node:crypto';

export const IMAGE_MIME_TYPES = Object.freeze({
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'image/avif': { ext: 'avif', kind: 'image' },
});

export const VIDEO_MIME_TYPES = Object.freeze({
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
});

export const ALLOWED_MEDIA_TYPES = Object.freeze({
  ...IMAGE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
});

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_BYTES_POSTGRES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_BYTES_R2 = 50 * 1024 * 1024; // 50 MB

export const MEDIA_PATH_RE = /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const AVIF_BRANDS = new Set(['avif', 'avis', 'mif1', 'msf1']);
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  ', 'dash', 'msnv']);

/**
 * Return R2/S3 storage configuration if all required credentials are present.
 */
export function getR2Config(env = process.env) {
  const endpoint = (env.R2_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (env.R2_BUCKET || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();
  const publicUrl = (env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const region = (env.R2_REGION || 'auto').trim() || 'auto';
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  if (!/^https:\/\//i.test(endpoint)) return null;
  if (publicUrl && !/^https:\/\//i.test(publicUrl)) return null;
  return { endpoint, bucket, accessKeyId, secretAccessKey, publicUrl, region };
}

/**
 * Sniff image/video file signature (magic bytes) to prevent spoofed uploads.
 */
export function detectMediaMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  // WebM / EBML: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return 'video/webm';
  }
  // ISO BMFF: ....ftyp<brand>
  if (buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    if (AVIF_BRANDS.has(brand)) return 'image/avif';
    if (MP4_BRANDS.has(brand)) return 'video/mp4';
  }
  return null;
}

export function sanitizeFilename(rawName, fallbackExt = 'bin') {
  const base = typeof rawName === 'string' ? rawName.split(/[\\/]/).pop() || '' : '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  if (!cleaned) return `upload-${randomUUID().slice(0, 8)}.${fallbackExt}`;
  return cleaned;
}

export function validateMediaUpload({ buffer, contentType, rawFilename, r2Enabled = false }) {
  const claimed = typeof contentType === 'string' ? contentType.split(';')[0].trim().toLowerCase() : '';
  if (!Object.hasOwn(ALLOWED_MEDIA_TYPES, claimed)) {
    return {
      ok: false,
      error: 'Unsupported file type. Upload JPG, PNG, WebP, AVIF images or MP4, WebM videos.',
    };
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'The uploaded file is empty.' };
  }
  const meta = ALLOWED_MEDIA_TYPES[claimed];
  const maxBytes = meta.kind === 'image'
    ? MAX_IMAGE_BYTES
    : (r2Enabled ? MAX_VIDEO_BYTES_R2 : MAX_VIDEO_BYTES_POSTGRES);
  if (buffer.length > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, error: `File is too large. Maximum size for ${meta.kind}s is ${mb} MB.` };
  }
  const detected = detectMediaMime(buffer);
  if (!detected || detected !== claimed) {
    return {
      ok: false,
      error: 'File content does not match the declared media type. Choose a valid image or video file.',
    };
  }
  return {
    ok: true,
    mimeType: claimed,
    kind: meta.kind,
    ext: meta.ext,
    sizeBytes: buffer.length,
    filename: sanitizeFilename(rawFilename, meta.ext),
  };
}

export function isSafeMediaUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (MEDIA_PATH_RE.test(trimmed)) return true;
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

export function isSafeCtaUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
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

export function isValidIsoDate(value) {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function cleanStr(raw, max) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw !== 'string' || raw.length > max) return null;
  return raw.trim();
}

export function validateOfferPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid offer payload.' };
  }
  const title = cleanStr(body.title, 160);
  if (!title) return { ok: false, error: 'Enter an offer title (up to 160 characters).' };

  const shortDescription = cleanStr(body.short_description, 400);
  if (shortDescription === null) return { ok: false, error: 'Short description must be under 400 characters.' };

  const detailedText = cleanStr(body.detailed_text, 2500);
  if (detailedText === null) return { ok: false, error: 'Detailed offer text must be under 2,500 characters.' };

  const validityText = cleanStr(body.validity_text, 160);
  if (validityText === null) return { ok: false, error: 'Validity text must be under 160 characters.' };

  const mediaType = cleanStr(body.media_type ?? 'none', 16);
  if (!['none', 'image', 'video'].includes(mediaType)) {
    return { ok: false, error: 'Choose a valid media type (none, image, or video).' };
  }

  let mediaUrl = cleanStr(body.media_url, 1000);
  if (mediaUrl === null) return { ok: false, error: 'Media URL is too long.' };
  let mediaAlt = cleanStr(body.media_alt, 240);
  if (mediaAlt === null) return { ok: false, error: 'Media alt text must be under 240 characters.' };

  if (mediaType === 'none') {
    mediaUrl = '';
    mediaAlt = '';
  } else {
    if (!mediaUrl) return { ok: false, error: `Upload or provide a ${mediaType} URL, or switch media type to Text only.` };
    if (!isSafeMediaUrl(mediaUrl)) {
      return { ok: false, error: 'Use an uploaded media file or a valid HTTPS media URL.' };
    }
  }

  const ctaText = cleanStr(body.cta_text, 60);
  if (ctaText === null) return { ok: false, error: 'CTA button text must be under 60 characters.' };
  const ctaUrl = cleanStr(body.cta_url, 500);
  if (ctaUrl === null) return { ok: false, error: 'CTA destination URL must be under 500 characters.' };

  if ((ctaText && !ctaUrl) || (!ctaText && ctaUrl)) {
    return { ok: false, error: 'Provide both CTA button text and destination URL, or leave both blank.' };
  }
  if (ctaUrl && !isSafeCtaUrl(ctaUrl)) {
    return { ok: false, error: 'Use an HTTPS URL, internal path starting with /, mailto:, or tel: link for the CTA destination.' };
  }

  const startDateRaw = body.start_date === '' || body.start_date == null ? null : String(body.start_date).trim();
  const endDateRaw = body.end_date === '' || body.end_date == null ? null : String(body.end_date).trim();
  if (!isValidIsoDate(startDateRaw)) return { ok: false, error: 'Enter a valid start date (YYYY-MM-DD).' };
  if (!isValidIsoDate(endDateRaw)) return { ok: false, error: 'Enter a valid end date (YYYY-MM-DD).' };
  if (startDateRaw && endDateRaw && endDateRaw < startDateRaw) {
    return { ok: false, error: 'End date cannot be earlier than start date.' };
  }

  const isPublished = body.is_published === true;
  const isEnabled = body.is_enabled === undefined ? true : Boolean(body.is_enabled);
  const rawOrder = body.display_order ?? 0;
  const displayOrder = Number(rawOrder);
  if (!Number.isInteger(displayOrder) || displayOrder < -9999 || displayOrder > 9999) {
    return { ok: false, error: 'Display priority must be a whole number between -9999 and 9999.' };
  }

  return {
    ok: true,
    value: {
      title,
      short_description: shortDescription,
      detailed_text: detailedText,
      validity_text: validityText,
      media_type: mediaType,
      media_url: mediaUrl,
      media_alt: mediaAlt,
      cta_text: ctaText,
      cta_url: ctaUrl,
      is_published: isPublished,
      is_enabled: isEnabled,
      start_date: startDateRaw,
      end_date: endDateRaw,
      display_order: displayOrder,
    },
  };
}

export function getOfferScheduleState(offer, todayIso) {
  if (offer.start_date && offer.start_date > todayIso) return 'scheduled';
  if (offer.end_date && offer.end_date < todayIso) return 'expired';
  return 'active';
}

export function formatIstDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return { invalid: true };
  let start;
  let end;
  if (match[1] === '' && match[2] === '') return { invalid: true };
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? totalSize - 1 : Number(match[2]);
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= totalSize || end < start) {
    return { invalid: true };
  }
  end = Math.min(end, totalSize - 1);
  return { start, end };
}

function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex');
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function encodeS3Path(key) {
  return key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

/**
 * Minimal AWS Signature V4 request signer for Cloudflare R2 / S3-compatible object storage.
 */
function signS3Request({ config, method, objectKey, contentType, body }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const endpointUrl = new URL(config.endpoint);
  const canonicalUri = `/${encodeURIComponent(config.bucket)}/${encodeS3Path(objectKey)}`;
  const payloadHash = body ? sha256Hex(body) : sha256Hex('');
  const headers = {
    host: endpointUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;
  const sortedNames = Object.keys(headers).sort();
  const canonicalHeaders = sortedNames.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedNames.join(';');
  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, config.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const requestHeaders = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: authorization,
  };
  if (contentType) requestHeaders['Content-Type'] = contentType;
  return {
    url: `${config.endpoint}${canonicalUri}`,
    headers: requestHeaders,
  };
}

export async function putR2Object(config, objectKey, buffer, contentType) {
  const signed = signS3Request({ config, method: 'PUT', objectKey, contentType, body: buffer });
  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: buffer,
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    throw Object.assign(new Error(`Object storage upload failed (${res.status}).`), { status: 502 });
  }
}

export async function getR2Object(config, objectKey, rangeHeader) {
  const signed = signS3Request({ config, method: 'GET', objectKey });
  if (rangeHeader) signed.headers.Range = rangeHeader;
  const res = await fetch(signed.url, {
    method: 'GET',
    headers: signed.headers,
    signal: AbortSignal.timeout(30000),
  });
  return res;
}
