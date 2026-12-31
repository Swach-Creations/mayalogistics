import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVED_PRODUCTION_ORIGINS,
  buildAllowedOrigins,
  checkWriteRequestSecurity,
  normalizeOrigin,
} from './request-security.mjs';

test('normalizeOrigin accepts exact HTTPS origins and rejects wildcards, paths, and unsafe schemes', () => {
  assert.equal(normalizeOrigin('https://mayalogistics.in', { production: true }), 'https://mayalogistics.in');
  assert.equal(normalizeOrigin('https://mayalogistics.pages.dev/', { production: true }), 'https://mayalogistics.pages.dev');
  assert.equal(normalizeOrigin('https://*.mayalogistics.in', { production: true }), null);
  assert.equal(normalizeOrigin('*', { production: true }), null);
  assert.equal(normalizeOrigin('http://mayalogistics.in', { production: true }), null);
  assert.equal(normalizeOrigin('https://mayalogistics.in/staff', { production: true }), null);
  assert.equal(normalizeOrigin('https://user:pass@mayalogistics.in', { production: true }), null);
  assert.equal(normalizeOrigin('http://localhost:4321', { production: false }), 'http://localhost:4321');
  assert.equal(normalizeOrigin('http://localhost:4321', { production: true }), null);
});

test('buildAllowedOrigins supports comma-separated origins and separates canonical origin', () => {
  const prod = buildAllowedOrigins({
    siteOriginEnv: 'https://mayalogistics.pages.dev',
    allowedOriginsEnv: '',
    production: true,
  });
  assert.equal(prod.canonicalOrigin, 'https://mayalogistics.pages.dev');
  for (const origin of APPROVED_PRODUCTION_ORIGINS) {
    assert.equal(prod.allowedOrigins.has(origin), true);
  }
  assert.equal(prod.allowedOrigins.has('https://evil.example'), false);
  assert.equal(prod.allowedOrigins.has('https://other.mayalogistics.in'), false);

  const custom = buildAllowedOrigins({
    siteOriginEnv: 'https://mayalogistics.in, https://mayalogistics.pages.dev',
    allowedOriginsEnv: 'https://www.mayalogistics.in',
    production: true,
  });
  assert.equal(custom.canonicalOrigin, 'https://mayalogistics.in');
  assert.equal(custom.allowedOrigins.has('https://mayalogistics.in'), true);
  assert.equal(custom.allowedOrigins.has('https://www.mayalogistics.in'), true);
  assert.equal(custom.allowedOrigins.has('https://mayalogistics.pages.dev'), true);
});

test('checkWriteRequestSecurity allows both approved production domains and rejects unauthorized origins', () => {
  const { allowedOrigins } = buildAllowedOrigins({
    siteOriginEnv: 'https://mayalogistics.pages.dev',
    production: true,
  });

  assert.equal(
    checkWriteRequestSecurity({
      method: 'POST',
      path: '/api/staff/login',
      originHeader: 'https://mayalogistics.in',
      contentType: 'application/json',
      allowedOrigins,
      production: true,
    }).ok,
    true,
  );
  assert.equal(
    checkWriteRequestSecurity({
      method: 'POST',
      path: '/api/staff/login',
      originHeader: 'https://mayalogistics.pages.dev',
      contentType: 'application/json',
      allowedOrigins,
      production: true,
    }).ok,
    true,
  );
  const blocked = checkWriteRequestSecurity({
    method: 'POST',
    path: '/api/staff/login',
    originHeader: 'https://attacker.example',
    contentType: 'application/json',
    allowedOrigins,
    production: true,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.code, 'ORIGIN_FORBIDDEN');
});

test('checkWriteRequestSecurity allows bodyless DELETE from approved origins and blocks untrusted or non-JSON writes', () => {
  const { allowedOrigins } = buildAllowedOrigins({
    siteOriginEnv: 'https://mayalogistics.pages.dev',
    production: true,
  });

  // Bodyless DELETE without Content-Type (exact browser fetch behavior)
  assert.equal(
    checkWriteRequestSecurity({
      method: 'DELETE',
      path: '/api/staff/offers/11111111-1111-4111-8111-111111111111',
      originHeader: 'https://mayalogistics.in',
      contentType: undefined,
      contentLength: '0',
      allowedOrigins,
      production: true,
    }).ok,
    true,
  );

  // Bodyless DELETE WITH application/json header
  assert.equal(
    checkWriteRequestSecurity({
      method: 'DELETE',
      path: '/api/staff/offers/11111111-1111-4111-8111-111111111111',
      originHeader: 'https://mayalogistics.pages.dev',
      contentType: 'application/json',
      contentLength: undefined,
      allowedOrigins,
      production: true,
    }).ok,
    true,
  );

  // DELETE from unauthorized origin MUST fail
  const badOriginDelete = checkWriteRequestSecurity({
    method: 'DELETE',
    path: '/api/staff/offers/11111111-1111-4111-8111-111111111111',
    originHeader: 'https://evil.example',
    contentType: undefined,
    allowedOrigins,
    production: true,
  });
  assert.equal(badOriginDelete.ok, false);
  assert.equal(badOriginDelete.status, 403);

  // DELETE with non-JSON body MUST fail
  const badTypeDelete = checkWriteRequestSecurity({
    method: 'DELETE',
    path: '/api/staff/offers/11111111-1111-4111-8111-111111111111',
    originHeader: 'https://mayalogistics.in',
    contentType: 'text/plain',
    contentLength: '12',
    allowedOrigins,
    production: true,
  });
  assert.equal(badTypeDelete.ok, false);
  assert.equal(badTypeDelete.status, 415);

  // POST without JSON Content-Type MUST fail (except /api/staff/media)
  const badPost = checkWriteRequestSecurity({
    method: 'POST',
    path: '/api/staff/offers',
    originHeader: 'https://mayalogistics.in',
    contentType: 'text/plain',
    allowedOrigins,
    production: true,
  });
  assert.equal(badPost.ok, false);
  assert.equal(badPost.status, 415);

  // Binary image upload on /api/staff/media MUST succeed
  assert.equal(
    checkWriteRequestSecurity({
      method: 'POST',
      path: '/api/staff/media',
      originHeader: 'https://mayalogistics.in',
      contentType: 'image/webp',
      allowedOrigins,
      production: true,
    }).ok,
    true,
  );
});
