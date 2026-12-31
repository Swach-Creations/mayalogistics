import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMAGE_BYTES,
  detectMediaMime,
  formatIstDate,
  getOfferScheduleState,
  isSafeCtaUrl,
  isSafeMediaUrl,
  parseByteRange,
  sanitizeFilename,
  validateMediaUpload,
  validateOfferPayload,
} from './offers-media.mjs';

const jpegBytes = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x00]);
const pngBytes = () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const webpBytes = () => Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
const avifBytes = () => Buffer.from('\x00\x00\x00\x1cftypavif\x00\x00\x00\x00', 'latin1');
const mp4Bytes = () => Buffer.from('\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00', 'latin1');
const webmBytes = () => Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]);

test('detectMediaMime recognizes supported image and video magic bytes', () => {
  assert.equal(detectMediaMime(jpegBytes()), 'image/jpeg');
  assert.equal(detectMediaMime(pngBytes()), 'image/png');
  assert.equal(detectMediaMime(webpBytes()), 'image/webp');
  assert.equal(detectMediaMime(avifBytes()), 'image/avif');
  assert.equal(detectMediaMime(mp4Bytes()), 'video/mp4');
  assert.equal(detectMediaMime(webmBytes()), 'video/webm');
  assert.equal(detectMediaMime(Buffer.from('<svg onload=alert(1)>')), null);
  assert.equal(detectMediaMime(Buffer.from('#!/bin/sh\necho hi')), null);
});

test('validateMediaUpload accepts valid image/video and rejects spoofed/SVG/oversized files', () => {
  const okImg = validateMediaUpload({ buffer: pngBytes(), contentType: 'image/png', rawFilename: '../team photo.png' });
  assert.equal(okImg.ok, true);
  assert.equal(okImg.kind, 'image');
  assert.equal(okImg.filename, 'team-photo.png');

  const okVid = validateMediaUpload({ buffer: mp4Bytes(), contentType: 'video/mp4', rawFilename: 'promo.mp4' });
  assert.equal(okVid.ok, true);
  assert.equal(okVid.kind, 'video');

  const spoofed = validateMediaUpload({ buffer: Buffer.from('MZ\x90\x00executable-bytes'), contentType: 'image/png', rawFilename: 'bad.png' });
  assert.equal(spoofed.ok, false);

  const svg = validateMediaUpload({ buffer: Buffer.from('<svg></svg>'), contentType: 'image/svg+xml', rawFilename: 'x.svg' });
  assert.equal(svg.ok, false);

  const huge = Buffer.alloc(MAX_IMAGE_BYTES + 1);
  jpegBytes().copy(huge);
  const tooBig = validateMediaUpload({ buffer: huge, contentType: 'image/jpeg', rawFilename: 'huge.jpg' });
  assert.equal(tooBig.ok, false);
});

test('sanitizeFilename strips traversal and special characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('Summer Offer! (1).webp'), 'Summer-Offer-1-.webp');
  assert.match(sanitizeFilename('', 'jpg'), /^upload-.*\.jpg$/);
});

test('isSafeMediaUrl and isSafeCtaUrl reject dangerous schemes', () => {
  assert.equal(isSafeMediaUrl('/api/media/12345678-1234-1234-1234-1234567890ab'), true);
  assert.equal(isSafeMediaUrl('https://cdn.mayalogistics.in/photo.webp'), true);
  assert.equal(isSafeMediaUrl('http://example.com/photo.jpg'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,abc'), false);
  assert.equal(isSafeMediaUrl('//evil.com/x.png'), false);

  assert.equal(isSafeCtaUrl('/request-quote#shipping-calculator'), true);
  assert.equal(isSafeCtaUrl('https://wa.me/919187307510'), true);
  assert.equal(isSafeCtaUrl('mailto:mayalogisticsin@gmail.com'), true);
  assert.equal(isSafeCtaUrl('tel:+919187307510'), true);
  assert.equal(isSafeCtaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCtaUrl('//evil.com'), false);
});

test('validateOfferPayload validates text-only, media, CTA pairing, and schedule dates', () => {
  const textOnly = validateOfferPayload({
    title: 'Festive Discount',
    short_description: '10% off international parcels',
    media_type: 'none',
    media_url: 'https://example.com/should-clear.jpg',
    cta_text: 'Get a Quote',
    cta_url: '/request-quote',
    is_published: true,
    is_enabled: true,
    start_date: '2026-12-01',
    end_date: '2027-01-15',
    display_order: 1,
  });
  assert.equal(textOnly.ok, true);
  assert.equal(textOnly.value.media_url, '');

  const missingCtaUrl = validateOfferPayload({ title: 'Offer', cta_text: 'Book Now', cta_url: '' });
  assert.equal(missingCtaUrl.ok, false);

  const badDates = validateOfferPayload({ title: 'Offer', start_date: '2027-02-01', end_date: '2027-01-01' });
  assert.equal(badDates.ok, false);

  const badCalendar = validateOfferPayload({ title: 'Offer', start_date: '2026-02-30' });
  assert.equal(badCalendar.ok, false);

  const badMedia = validateOfferPayload({ title: 'Offer', media_type: 'image', media_url: 'javascript:alert(1)' });
  assert.equal(badMedia.ok, false);

  const okVideo = validateOfferPayload({
    title: 'Promo Video',
    media_type: 'video',
    media_url: '/api/media/12345678-1234-1234-1234-1234567890ab',
    is_published: false,
    is_enabled: false,
  });
  assert.equal(okVideo.ok, true);
  assert.equal(okVideo.value.is_published, false);
  assert.equal(okVideo.value.is_enabled, false);
});

test('getOfferScheduleState and formatIstDate evaluate schedule windows accurately', () => {
  assert.equal(getOfferScheduleState({ start_date: '2027-01-01', end_date: null }, '2026-12-31'), 'scheduled');
  assert.equal(getOfferScheduleState({ start_date: null, end_date: '2026-12-30' }, '2026-12-31'), 'expired');
  assert.equal(getOfferScheduleState({ start_date: '2026-12-31', end_date: '2026-12-31' }, '2026-12-31'), 'active');
  assert.equal(getOfferScheduleState({ start_date: null, end_date: null }, '2026-12-31'), 'active');
  assert.match(formatIstDate(new Date('2026-12-31T20:00:00Z')), /^2027-01-01$/);
});

test('parseByteRange handles standard, open-ended, suffix, and invalid ranges', () => {
  assert.deepEqual(parseByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseByteRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseByteRange('bytes=1000-1200', 1000), { invalid: true });
  assert.deepEqual(parseByteRange('items=0-1', 1000), { invalid: true });
  assert.equal(parseByteRange(undefined, 1000), null);
});
