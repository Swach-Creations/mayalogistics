export const APPROVED_PRODUCTION_ORIGINS = Object.freeze([
  'https://mayalogistics.in',
  'https://www.mayalogistics.in',
  'https://mayalogistics.pages.dev',
]);

/**
 * Normalize an origin string (rejects wildcards, credentials, paths, and unsafe schemes).
 */
export function normalizeOrigin(raw, { production = false } = {}) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('*')) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      !production &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Build canonical site origin and exact allowlist Set from env vars.
 * Keeps canonicalOrigin distinct from allowedOrigins.
 */
export function buildAllowedOrigins({
  siteOriginEnv = '',
  allowedOriginsEnv = '',
  production = false,
} = {}) {
  const configuredPrimary = [];
  for (const part of String(siteOriginEnv || '').split(',')) {
    const normalized = normalizeOrigin(part, { production });
    if (normalized) configuredPrimary.push(normalized);
  }
  const allowed = new Set(configuredPrimary);
  for (const part of String(allowedOriginsEnv || '').split(',')) {
    const normalized = normalizeOrigin(part, { production });
    if (normalized) allowed.add(normalized);
  }
  if (production) {
    for (const origin of APPROVED_PRODUCTION_ORIGINS) {
      allowed.add(origin);
    }
  } else if (allowed.size === 0) {
    allowed.add('http://localhost:4321');
  }

  const canonicalOrigin =
    configuredPrimary[0] ||
    (production ? APPROVED_PRODUCTION_ORIGINS[0] : 'http://localhost:4321');

  return { canonicalOrigin, allowedOrigins: allowed };
}

function getBaseMime(contentType) {
  if (typeof contentType !== 'string') return '';
  return contentType.split(';')[0].trim().toLowerCase();
}

export function isJsonContentType(contentType) {
  const mime = getBaseMime(contentType);
  return mime === 'application/json' || mime.endsWith('+json');
}

export function isMediaContentType(contentType) {
  const mime = getBaseMime(contentType);
  return mime.startsWith('image/') || mime.startsWith('video/');
}

/**
 * Validate origin allowlist and Content-Type for mutating requests.
 * Allows legitimate bodyless DELETE requests while keeping strict Origin checks
 * and JSON checks on POST/PUT/PATCH endpoints (except binary media uploads).
 */
export function checkWriteRequestSecurity({
  method,
  path,
  originHeader,
  contentType,
  contentLength,
  transferEncoding,
  allowedOrigins,
  production = false,
}) {
  const upperMethod = String(method || '').toUpperCase();
  if (upperMethod === 'GET' || upperMethod === 'HEAD') {
    return { ok: true };
  }

  const normalizedOrigin = normalizeOrigin(originHeader, { production });
  if (!normalizedOrigin || !allowedOrigins?.has(normalizedOrigin)) {
    return {
      ok: false,
      status: 403,
      code: 'ORIGIN_FORBIDDEN',
      error: 'This request origin is not authorized for the Maya Logistics API.',
    };
  }

  const isMediaUpload = upperMethod === 'POST' && path === '/api/staff/media';
  if (isMediaUpload) {
    if (!isMediaContentType(contentType)) {
      return {
        ok: false,
        status: 415,
        code: 'UNSUPPORTED_CONTENT_TYPE',
        error: 'Upload a valid image or video file.',
      };
    }
    return { ok: true };
  }

  if (upperMethod === 'DELETE') {
    const parsedLength = contentLength === undefined || contentLength === '' ? 0 : Number(contentLength);
    const hasBody = (Number.isFinite(parsedLength) && parsedLength > 0) || Boolean(transferEncoding);
    if (!hasBody && !contentType) {
      return { ok: true };
    }
    if (!isJsonContentType(contentType)) {
      return {
        ok: false,
        status: 415,
        code: 'UNSUPPORTED_CONTENT_TYPE',
        error: 'DELETE requests with a body must use application/json.',
      };
    }
    return { ok: true };
  }

  if (!isJsonContentType(contentType)) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_CONTENT_TYPE',
      error: 'Request body must use application/json.',
    };
  }

  return { ok: true };
}
