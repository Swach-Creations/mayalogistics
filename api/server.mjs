import express from 'express';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID } from 'node:crypto';
import { db, migrate } from './db.mjs';
import { encode, verify } from './account.mjs';
import { startNotifications } from './mail.mjs';
import { applyDelhiveryScan, delhiveryScan, digest, driverShipment, issueDriverLink, revokeDriverLink, webhookAuthorized } from './tracking-automation.mjs';
import {
  MAX_VIDEO_BYTES_POSTGRES,
  MAX_VIDEO_BYTES_R2,
  UUID_RE,
  formatIstDate,
  getOfferScheduleState,
  getR2Config,
  getR2Object,
  isSafeMediaUrl,
  parseByteRange,
  putR2Object,
  validateMediaUpload,
  validateOfferPayload,
} from './offers-media.mjs';

import tracking from './tracking-options.json' with { type: 'json' };
import shippingRates from './shipping-rates.json' with { type: 'json' };
import { calculateShippingRates, getPublicShippingConfig } from './shipping-calculator.mjs';
import { calculateLiveShippingRates } from './shipping-rate-provider.mjs';
import { buildAllowedOrigins, checkWriteRequestSecurity } from './request-security.mjs';

const app = express();
const production = process.env.NODE_ENV === 'production';
const { canonicalOrigin, allowedOrigins } = buildAllowedOrigins({
  siteOriginEnv: process.env.SITE_ORIGIN || '',
  allowedOriginsEnv: process.env.ALLOWED_ORIGINS || '',
  production,
});
if (production && allowedOrigins.size === 0) throw Error('SITE_ORIGIN required');
app.disable('x-powered-by');
app.use(express.json({limit:'40kb'}), cookieParser());
app.use((req,res,next) => {
  const incomingId = req.get('X-Request-Id');
  const requestId = incomingId && /^[a-zA-Z0-9._-]{8,64}$/.test(incomingId) ? incomingId : randomUUID();
  req.requestId = requestId;
  res.set('X-Request-Id', requestId);
  res.set('Cache-Control','no-store');
  next();
});
// Scan Push uses a dedicated secret and never accepts staff cookies as credentials.
app.post('/api/carrier/delhivery',async(req,res)=>{
  const secret=process.env.DELHIVERY_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) return res.sendStatus(503);
  if (!req.is('application/json') || !webhookAuthorized(secret, req.get('X-Maya-Carrier-Token'))) return res.sendStatus(403);
  const scan=delhiveryScan(req.body);
  const result=scan ? await applyDelhiveryScan(scan) : 'ignored';
  res.json({result});
});
app.use((req,res,next) => {
  const check = checkWriteRequestSecurity({
    method: req.method,
    path: req.path,
    originHeader: req.headers.origin,
    contentType: req.headers['content-type'],
    contentLength: req.headers['content-length'],
    transferEncoding: req.headers['transfer-encoding'],
    allowedOrigins,
    production,
  });
  if (!check.ok) {
    console.warn('Blocked write request', JSON.stringify({
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      code: check.code,
      origin: req.headers.origin || null,
    }));
    return res.status(check.status).json({
      error: check.error,
      code: check.code,
      requestId: req.requestId,
    });
  }
  next();
});
const cookie = {httpOnly:true, secure:production, sameSite:'lax', path:'/api/staff'};
const dummy = await encode(randomBytes(24).toString('hex'));
function bad(message) { throw Object.assign(Error(message),{status:400}); }
function field(data,name,max=200,required=false) {
  const raw = data?.[name] ?? '';
  if (typeof raw !== 'string' || raw.length>max || (required && !raw.trim())) bad('Check the '+name+' field.');
  return raw.trim();
}
app.get('/api/health',async(req,res)=>{ await db.query('SELECT 1'); res.json({ok:true}); });
app.get('/api/shipping/config', (req, res) => {
  res.json(getPublicShippingConfig(shippingRates));
});
app.post('/api/shipping/calculate', rateLimit({ windowMs: 600000, limit: 120 }), async (req, res) => {
  const result = shippingRates.mode === 'live_api' && shippingRates.configured
    ? await calculateLiveShippingRates(req.body, shippingRates)
    : calculateShippingRates(req.body, shippingRates);
  if (result.status === 'validation_error') {
    return res.status(400).json({ error: result.errors[0], errors: result.errors, status: result.status, rates: [] });
  }
  res.json(result);
});
app.post('/api/requests',async(req,res)=>{
  const d=req.body, kind=field(d,'kind');
  if (!['contact','pickup','quote'].includes(kind)) bad('Choose a request type.');
  const name=field(d,'fullName',120,true),phone=field(d,'phone',30,true),email=field(d,'email',254);
  if (!/^[+\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))) bad('Enter a valid phone number.');
  if (email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) bad('Enter a valid email.');
  const pin=field(d,'pincode',10,kind==='pickup');
  if (kind==='pickup' && !/^[1-9]\d{5}$/.test(pin)) bad('Enter a six-digit Indian pickup PIN.');
  const reference='MAYA-'+randomBytes(8).toString('hex').toUpperCase();
  await db.query(`INSERT INTO inquiries(reference_code,kind,full_name,phone,email,shipment_type,origin,destination,
    contents,approximate_weight,dimensions,pickup_address,pickup_pincode,message)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [reference,kind,name,phone,email||null,kind==='quote'?field(d,'shipmentType'):null,kind==='quote'?field(d,'origin'):null,
     field(d,'destination',200,kind==='quote'),field(d,'contents',600),field(d,'weight'),field(d,'dimensions'),
     field(d,'pickupAddress',600,kind==='pickup'),pin,field(d,'message',600)]);
  res.status(201).json({reference});
});
function trackingEvents(events) {
  if (!Array.isArray(events)) return [];
  return events.filter(event => typeof event?.title === 'string').map(({title,location,happened_at}) => ({
    title,
    location: typeof location === 'string' ? location : null,
    happened_at: typeof happened_at === 'string' ? happened_at : null,
  }));
}
app.get('/api/tracking/:number',async(req,res)=>{
  const number=field(req.params,'number',100,true).toUpperCase();
  const {rows:[shipment]}=await db.query('SELECT tracking_number,courier,public_status,last_updated,events FROM shipments WHERE tracking_number=$1 AND is_visible',[number]);
  if (!shipment) return res.status(404).json({error:'No matching tracking update. Check the number or contact Maya on WhatsApp.'});
  shipment.events = trackingEvents(shipment.events);
  res.json(shipment);
});
app.post('/api/staff/login',rateLimit({windowMs:600000,limit:50}),async(req,res)=>{
  const email=field(req.body,'email',254,true).toLowerCase(),password=req.body.password;
  if (typeof password!=='string'||password.length>512) bad('Invalid credentials.');
  const {rows:[user]}=await db.query('SELECT password_hash FROM maya_staff WHERE email=$1',[email]);
  if (!await verify(password,user?.password_hash ?? dummy)||!user) {
    return res.status(401).json({
      error: 'Incorrect email or password.',
      code: 'INVALID_CREDENTIALS',
      requestId: req.requestId,
    });
  }
  const token=randomBytes(32).toString('hex');
  await db.query("INSERT INTO maya_sessions VALUES ($1,$2,now()+interval '8 hours')",[digest(token),email]);
  res.cookie('maya_session',token,{...cookie,maxAge:8*3600000}).json({ok:true});
});
app.use('/api/staff',async(req,res,next)=>{
  const {rows:[session]}=await db.query('SELECT email FROM maya_sessions WHERE digest=$1 AND expires_at>now()',[digest(req.cookies.maya_session || '')]);
  if (!session) {
    return res.status(401).json({
      error: 'Your staff session has expired. Please sign in again.',
      code: 'UNAUTHORIZED',
      requestId: req.requestId,
    });
  }
  req.staffEmail=session.email;
  next();
});
app.post('/api/staff/logout',async(req,res)=>{
  await db.query('DELETE FROM maya_sessions WHERE digest=$1',[digest(req.cookies.maya_session)]);
  res.clearCookie('maya_session',cookie).json({ok:true});
});
const staffShipmentFields = 'tracking_number,courier,public_status,revision,is_visible,events,driver_link_expires_at';

app.get('/api/staff/shipments/:number', async (req,res) => {
  const number = field(req.params,'number',100,true).toUpperCase();
  const {rows} = await db.query(
    `SELECT ${staffShipmentFields} FROM shipments WHERE tracking_number=$1`,
    [number]
  );
  const [shipment] = rows;
  res.json(shipment ? {...shipment, events: trackingEvents(shipment.events)} : null);
});

app.put('/api/staff/shipments/:number', async (req,res) => {
  const number = field(req.params,'number',100,true).toUpperCase();
  const courier = field(req.body,'courier',40,true);
  const status = field(req.body,'status',60,true);
  const location = field(req.body,'location',120);
  const revision = req.body.revision;
  if (!(courier === tracking.localCourier || Object.hasOwn(tracking.couriers,courier)) || !tracking.statuses.includes(status)) bad('Select a courier and status.');
  if (revision !== null && (!Number.isSafeInteger(revision) || revision < 0)) bad('Look up the shipment again.');
  const event = JSON.stringify([{title:status,location:location || null,happened_at:new Date().toISOString(),source:'staff'}]);
  const query = revision === null
    ? 'INSERT INTO shipments(tracking_number,courier,public_status,events) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING'
    : `UPDATE shipments SET courier=$2,public_status=$3,events=events || $4::jsonb,last_updated=now(),revision=revision+1
       WHERE tracking_number=$1 AND revision=$5 AND (courier IS NULL OR courier=$2)`;
  const values = [number,courier,status,event];
  if (revision !== null) values.push(revision);
  const {rows} = await db.query(query + ` RETURNING ${staffShipmentFields}`,values);
  if (!rows.length) return res.status(409).json({error:revision === null
    ? 'A shipment with this tracking number already exists. Use Find Shipment to open it.'
    : 'The shipment changed. Look it up again before saving.'});
  const [shipment] = rows;
  res.status(revision === null ? 201 : 200).json({...shipment, events: trackingEvents(shipment.events)});
});

app.post('/api/staff/shipments/:number/driver-link',async(req,res)=>{
  const number=field(req.params,'number',100,true).toUpperCase();
  const link=await issueDriverLink(number);
  if (!link) return res.status(409).json({error:'Find an active Maya Local Delivery shipment to create a driver link.'});
  res.status(201).json(link);
});
app.delete('/api/staff/shipments/:number/driver-link',async(req,res)=>{
  await revokeDriverLink(field(req.params,'number',100,true).toUpperCase());
  res.json({ok:true});
});
app.post('/api/driver/shipment',rateLimit({windowMs:60000,limit:180}),async(req,res)=>{
  const {token,status}=req.body ?? {};
  if (status !== undefined && !Object.hasOwn(tracking.driverTransitions,status)) bad('Choose a driver update.');
  const shipment=await driverShipment(token,status);
  if (!shipment) return res.status(404).json({error:'This driver link has expired or was revoked. Ask the Maya desk for a new link.'});
  if (status && shipment.public_status !== status) return res.status(409).json({error:'The shipment status has changed. Refresh before updating.'});
  res.json(shipment);
});

app.get('/api/staff/requests',async(req,res)=>{
  const {rows}=await db.query(`SELECT i.*,ARRAY(SELECT s.tracking_number FROM shipments s WHERE s.inquiry_id=i.id ORDER BY s.created_at) AS tracking_numbers,
    CASE WHEN n.sent_at IS NOT NULL THEN 'Sent' WHEN n.id IS NOT NULL THEN 'Pending' END AS email_confirmation
    FROM inquiries i LEFT JOIN maya_notifications n ON n.inquiry_id=i.id ORDER BY created_at DESC`);
  res.json(rows);
});
app.patch('/api/staff/requests/:id',async(req,res)=>{
  const status=field(req.body,'status');
  if (!['new','reviewing','confirmed','closed'].includes(status)) bad('Unknown status.');
  const {rows}=await db.query(`WITH changed AS (UPDATE inquiries SET status=$2,updated_at=now()
    WHERE id=$1 RETURNING id,email,kind), queued AS (INSERT INTO maya_notifications(inquiry_id)
    SELECT id FROM changed WHERE kind='pickup' AND $2='confirmed' AND nullif(email,'') IS NOT NULL
    ON CONFLICT DO NOTHING) SELECT id FROM changed`,[req.params.id,status]);
  res.status(rows.length?200:404).json({ok:Boolean(rows.length)});
});
app.get('/api/staff/content',async(req,res)=>res.json((await db.query('SELECT slug,content,is_published FROM site_content ORDER BY slug')).rows));
const sections=['services','faqs','careers','gallery','destinations','contact_details','home_intro'];
app.put('/api/staff/content/:slug',async(req,res)=>{
  const slug=req.params.slug;
  if(!sections.includes(slug) || typeof req.body?.is_published!=='boolean') bad('Invalid content section.');
  const data=req.body.content;
  if(!data || Array.isArray(data)||typeof data!=='object') bad('Invalid content.');
  const content={};
  const keys=slug==='contact_details'?['phone','email','address','whatsapp']:['title','body',...(slug==='gallery'?['photo']:[])];
  for(const key of keys) content[key]=field(data,key,key==='body'?8000:1000);
  if(content.photo && !isSafeMediaUrl(content.photo)) bad('Use an uploaded image or an HTTPS photo URL.');
  await db.query(`INSERT INTO site_content(slug,content,is_published) VALUES ($1,$2,$3) ON CONFLICT(slug)
    DO UPDATE SET content=excluded.content,is_published=excluded.is_published,updated_at=now()`,[slug,content,req.body.is_published]);
  res.json({ok:true});
});
const r2Config = getR2Config();
const rawMediaUpload = express.raw({
  type: ['image/*', 'video/*'],
  limit: r2Config ? MAX_VIDEO_BYTES_R2 : MAX_VIDEO_BYTES_POSTGRES,
});
app.post('/api/staff/media', rateLimit({ windowMs: 600000, limit: 60 }), rawMediaUpload, async (req, res) => {
  const rawNameHeader = req.get('X-File-Name') || '';
  let decodedName = '';
  try { decodedName = rawNameHeader ? decodeURIComponent(rawNameHeader) : ''; } catch { decodedName = rawNameHeader; }
  const validated = validateMediaUpload({
    buffer: req.body,
    contentType: req.get('Content-Type') || '',
    rawFilename: decodedName,
    r2Enabled: Boolean(r2Config),
  });
  if (!validated.ok) return res.status(400).json({ error: validated.error });
  const id = randomUUID();
  const objectKey = `maya/${validated.kind}s/${id}.${validated.ext}`;
  let storageBackend = 'postgres';
  let publicUrl = `/api/media/${id}`;
  if (r2Config) {
    await putR2Object(r2Config, objectKey, req.body, validated.mimeType);
    storageBackend = 'r2';
    if (r2Config.publicUrl) publicUrl = `${r2Config.publicUrl}/${objectKey}`;
  }
  await db.query(
    `INSERT INTO media_assets(id, storage_backend, object_key, filename, mime_type, kind, size_bytes, data, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id,
      storageBackend,
      storageBackend === 'r2' ? objectKey : null,
      validated.filename,
      validated.mimeType,
      validated.kind,
      validated.sizeBytes,
      storageBackend === 'postgres' ? req.body : null,
      req.staffEmail || null,
    ],
  );
  res.status(201).json({
    id,
    url: publicUrl,
    kind: validated.kind,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    filename: validated.filename,
    storage: storageBackend,
  });
});

const offerSelectCols = `id, title, short_description, detailed_text, validity_text,
  media_type, media_url, media_alt, cta_text, cta_url,
  is_published, is_enabled,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date, 'YYYY-MM-DD') AS end_date,
  display_order, created_at, updated_at`;

app.get('/api/staff/offers', async (req, res) => {
  const today = formatIstDate();
  const { rows } = await db.query(
    `SELECT ${offerSelectCols} FROM offers ORDER BY display_order ASC, created_at DESC`,
  );
  res.json(rows.map((row) => ({ ...row, schedule_state: getOfferScheduleState(row, today) })));
});

app.post('/api/staff/offers', async (req, res) => {
  const parsed = validateOfferPayload(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  const o = parsed.value;
  const { rows: [row] } = await db.query(
    `INSERT INTO offers(
       title, short_description, detailed_text, validity_text,
       media_type, media_url, media_alt, cta_text, cta_url,
       is_published, is_enabled, start_date, end_date, display_order
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING ${offerSelectCols}`,
    [
      o.title, o.short_description, o.detailed_text, o.validity_text,
      o.media_type, o.media_url, o.media_alt, o.cta_text, o.cta_url,
      o.is_published, o.is_enabled, o.start_date, o.end_date, o.display_order,
    ],
  );
  res.status(201).json({ ...row, schedule_state: getOfferScheduleState(row, formatIstDate()) });
});

app.put('/api/staff/offers/:id', async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) bad('Invalid offer ID.');
  const parsed = validateOfferPayload(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  const o = parsed.value;
  const { rows: [row] } = await db.query(
    `UPDATE offers SET
       title=$2, short_description=$3, detailed_text=$4, validity_text=$5,
       media_type=$6, media_url=$7, media_alt=$8, cta_text=$9, cta_url=$10,
       is_published=$11, is_enabled=$12, start_date=$13, end_date=$14,
       display_order=$15, updated_at=now()
     WHERE id=$1
     RETURNING ${offerSelectCols}`,
    [
      id, o.title, o.short_description, o.detailed_text, o.validity_text,
      o.media_type, o.media_url, o.media_alt, o.cta_text, o.cta_url,
      o.is_published, o.is_enabled, o.start_date, o.end_date, o.display_order,
    ],
  );
  if (!row) return res.status(404).json({ error: 'Offer not found.' });
  res.json({ ...row, schedule_state: getOfferScheduleState(row, formatIstDate()) });
});

app.patch('/api/staff/offers/:id/toggle', async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) bad('Invalid offer ID.');
  if (typeof req.body?.is_enabled !== 'boolean') bad('Provide is_enabled as a boolean.');
  const { rows: [row] } = await db.query(
    `UPDATE offers SET is_enabled=$2, updated_at=now() WHERE id=$1 RETURNING ${offerSelectCols}`,
    [id, req.body.is_enabled],
  );
  if (!row) return res.status(404).json({ error: 'Offer not found.' });
  res.json({ ...row, schedule_state: getOfferScheduleState(row, formatIstDate()) });
});

app.post('/api/staff/offers/reorder', async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length > 200 || !ids.every((v) => typeof v === 'string' && UUID_RE.test(v))) {
    bad('Provide a valid ordered list of offer IDs.');
  }
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < ids.length; i++) {
      await client.query('UPDATE offers SET display_order=$2, updated_at=now() WHERE id=$1', [ids[i], i]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  res.json({ ok: true });
});

app.delete('/api/staff/offers/:id', async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) bad('Invalid offer ID.');
  const { rowCount } = await db.query('DELETE FROM offers WHERE id=$1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'Offer not found.', code: 'NOT_FOUND', requestId: req.requestId });
  res.json({ ok: true });
});

app.get('/api/content/:slug',async(req,res)=>{
  const {rows:[row]}=await db.query('SELECT content FROM site_content WHERE slug=$1 AND is_published',[req.params.slug]);
  res.json(row?.content??null);
});
app.get('/api/offers', rateLimit({ windowMs: 60000, limit: 120 }), async (req, res) => {
  const today = formatIstDate();
  const { rows } = await db.query(
    `SELECT id, title, short_description, detailed_text, validity_text,
            media_type, media_url, media_alt, cta_text, cta_url,
            to_char(start_date, 'YYYY-MM-DD') AS start_date,
            to_char(end_date, 'YYYY-MM-DD') AS end_date,
            display_order
     FROM offers
     WHERE is_published = true
       AND is_enabled = true
       AND (start_date IS NULL OR start_date <= $1::date)
       AND (end_date IS NULL OR end_date >= $1::date)
     ORDER BY display_order ASC, created_at DESC`,
    [today],
  );
  res.json(rows);
});
app.get('/api/media/:id', rateLimit({ windowMs: 60000, limit: 300 }), async (req, res) => {
  const id = req.params.id;
  if (!UUID_RE.test(id)) return res.sendStatus(404);
  const { rows: [meta] } = await db.query(
    'SELECT storage_backend, object_key, mime_type, size_bytes, filename FROM media_assets WHERE id=$1',
    [id],
  );
  if (!meta) return res.sendStatus(404);
  const safeHeaders = {
    'Content-Type': meta.mime_type,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Accept-Ranges': 'bytes',
  };
  if (meta.storage_backend === 'r2' && r2Config && meta.object_key) {
    const upstream = await getR2Object(r2Config, meta.object_key, req.get('Range'));
    if (!upstream.ok && upstream.status !== 206) return res.sendStatus(upstream.status === 416 ? 416 : 404);
    Object.entries(safeHeaders).forEach(([k, v]) => res.set(k, v));
    for (const h of ['Content-Length', 'Content-Range']) {
      const val = upstream.headers.get(h);
      if (val) res.set(h, val);
    }
    return res.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()));
  }
  const { rows: [blob] } = await db.query('SELECT data FROM media_assets WHERE id=$1', [id]);
  if (!blob?.data) return res.sendStatus(404);
  const total = blob.data.length;
  const range = parseByteRange(req.get('Range'), total);
  Object.entries(safeHeaders).forEach(([k, v]) => res.set(k, v));
  if (range?.invalid) {
    res.set('Content-Range', `bytes */${total}`);
    return res.sendStatus(416);
  }
  if (range) {
    const chunk = blob.data.subarray(range.start, range.end + 1);
    res.set('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
    res.set('Content-Length', String(chunk.length));
    return res.status(206).send(chunk);
  }
  res.set('Content-Length', String(total));
  return res.send(blob.data);
});
app.use((err,req,res,next)=>{
  if (err?.type === 'entity.too.large') {
    const mb = Math.round((r2Config ? MAX_VIDEO_BYTES_R2 : MAX_VIDEO_BYTES_POSTGRES) / (1024 * 1024));
    return res.status(413).json({
      error: `Uploaded file is too large (maximum ${mb} MB).`,
      code: 'PAYLOAD_TOO_LARGE',
      requestId: req.requestId,
    });
  }
  const status=err.status||500;
  if(status>=500) {
    console.error('API error', JSON.stringify({
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      code: err.code || err.name,
    }));
  }
  res.status(status).json({
    error: status === 400 ? err.message : 'Service temporarily unavailable. Please try again or contact Maya on WhatsApp.',
    code: status === 400 ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR',
    requestId: req.requestId,
  });
});
await migrate();
startNotifications();
app.listen(process.env.PORT||3001);
