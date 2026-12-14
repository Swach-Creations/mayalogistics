import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from './db.mjs';
import tracking from './tracking-options.json' with { type: 'json' };

export const digest = token => createHash('sha256').update(token).digest('hex');

const delhiveryStatuses = new Map([
  ['manifested', 'Booked'],
  ['ready to ship', 'Booked'],
  ['ready for pickup', 'Booked'],
  ['picked up', 'Picked up'],
  ['in transit', 'In transit'],
  ['dispatched', 'Out for delivery'],
  ['out for delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['delayed', 'Delayed'],
  ['returned', 'Returned'],
  ['rto-returned', 'Returned'],
  ['returned rto', 'Returned'],
]);
const milestones = ['Booked', 'Picked up', 'In transit', 'Out for delivery', 'Delivered'];
const closed = ['Delivered', 'Returned'];

export function webhookAuthorized(secret, header) {
  return typeof secret === 'string' && secret.length >= 32 && typeof header === 'string' &&
    timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(digest(header)));
}

export function delhiveryScan(body) {
  const shipment = body?.Shipment;
  const scan = shipment?.Status;
  if (typeof shipment?.AWB !== 'string' || !/^\d{6,30}$/.test(shipment.AWB) ||
      typeof scan?.Status !== 'string' || typeof scan.StatusDateTime !== 'string') return null;
  const stamp = scan.StatusDateTime.trim().replace(' ', 'T');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?$/i.test(stamp)) return null;
  // Delhivery's documented scan timestamps omit the offset and are local to India.
  const time = new Date(/(?:Z|[+-]\d\d:?\d\d)$/i.test(stamp) ? stamp : stamp + '+05:30');
  if (!Number.isFinite(time.getTime()) || time.getTime() > Date.now() + 300000) return null;
  const status = delhiveryStatuses.get(scan.Status.trim().toLowerCase());
  const direction = typeof scan.StatusType === 'string' ? scan.StatusType.trim().toUpperCase() : '';
  if (!status || !['UD', 'DL', 'RT'].includes(direction) || (direction === 'RT' && status !== 'Returned')) return null;
  const reference = typeof shipment.ReferenceNo === 'string' && /^MAYA-[\dA-F]{16}$/i.test(shipment.ReferenceNo.trim())
    ? shipment.ReferenceNo.trim().toUpperCase()
    : null;
  const location = typeof scan.StatusLocation === 'string' ? scan.StatusLocation.trim().slice(0, 120) : '';
  return { number: shipment.AWB, reference, status, time: time.toISOString(), location: location || null };
}

export async function applyDelhiveryScan(scan) {
  const { number, reference, status, time, location } = scan;
  const event = JSON.stringify([{ title: status, location, happened_at: time, source: 'delhivery' }]);

  // Only auto-register waybills for a matching, staff-confirmed Maya booking.
  const { rows } = await db.query(`
    INSERT INTO shipments(tracking_number,courier,public_status,last_updated,events,carrier_scan_at,inquiry_id)
    SELECT $1,'Delhivery',$2,$3,$4::jsonb,$3,id
    FROM inquiries WHERE reference_code=$5 AND status='confirmed' AND kind IN ('pickup','quote')
    ON CONFLICT (tracking_number) DO NOTHING RETURNING tracking_number
  `, [number, status, time, event, reference]);
  if (rows.length) return 'created';

  const { rowCount } = await db.query(`
    UPDATE shipments SET public_status=$2,last_updated=GREATEST(last_updated,$3::timestamptz),
      events=events || $4::jsonb,carrier_scan_at=$3,revision=revision+1,
      inquiry_id=COALESCE(inquiry_id,(SELECT id FROM inquiries WHERE reference_code=$5 AND status='confirmed' AND kind IN ('pickup','quote')))
    WHERE tracking_number=$1 AND courier='Delhivery'
      AND (carrier_scan_at IS NULL OR carrier_scan_at < $3)
      AND NOT (public_status=ANY($7::text[]))
      AND (array_position($6::text[], $2) IS NULL
        OR COALESCE(array_position($6::text[], public_status),0) <= array_position($6::text[], $2))
  `, [number, status, time, event, reference, milestones, closed]);
  return rowCount ? 'updated' : 'ignored';
}

export async function issueDriverLink(number) {
  const token = randomBytes(32).toString('hex');
  const { rows: [shipment] } = await db.query(`
    UPDATE shipments SET driver_link_digest=$2,driver_link_expires_at=now()+interval '24 hours'
    WHERE tracking_number=$1 AND courier=$3 AND is_visible AND NOT (public_status=ANY($4::text[]))
    RETURNING driver_link_expires_at
  `, [number, digest(token), tracking.localCourier, closed]);
  return shipment && { token, expiresAt: shipment.driver_link_expires_at };
}

export async function revokeDriverLink(number) {
  await db.query('UPDATE shipments SET driver_link_digest=NULL,driver_link_expires_at=NULL WHERE tracking_number=$1', [number]);
}

const activeLink = "driver_link_digest=$1 AND driver_link_expires_at>now() AND courier=$2 AND is_visible";

export async function driverShipment(token, status) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const key = digest(token);
  const values = [key, tracking.localCourier];
  if (status) {
    const event = JSON.stringify([{ title: status, location: null, happened_at: new Date().toISOString(), source: 'driver' }]);
    const { rows: [changed] } = await db.query(`
      UPDATE shipments SET public_status=$3,events=events || $4::jsonb,last_updated=now(),revision=revision+1
      WHERE ${activeLink} AND public_status=ANY($5::text[])
      RETURNING tracking_number,public_status
    `, [...values, status, event, tracking.driverTransitions[status]]);
    if (changed) return changed;
  }
  const { rows: [shipment] } = await db.query(`SELECT tracking_number,public_status FROM shipments WHERE ${activeLink}`, values);
  return shipment ?? null;
}
