import express from 'express';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import { db, migrate } from './db.mjs';
import { encode, verify } from './account.mjs';
import { startNotifications } from './mail.mjs';
import { applyDelhiveryScan, delhiveryScan, digest, driverShipment, issueDriverLink, revokeDriverLink, webhookAuthorized } from './tracking-automation.mjs';

import tracking from './tracking-options.json' with { type: 'json' };
import shippingRates from './shipping-rates.json' with { type: 'json' };
import { calculateShippingRates, getPublicShippingConfig } from './shipping-calculator.mjs';
import { calculateLiveShippingRates } from './shipping-rate-provider.mjs';

const app = express();
const production = process.env.NODE_ENV === 'production';
const origin = process.env.SITE_ORIGIN || (production ? '' : 'http://localhost:4321');
if (!origin) throw Error('SITE_ORIGIN required');
app.disable('x-powered-by');
app.use(express.json({limit:'40kb'}), cookieParser());
app.use((req,res,next) => {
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
  if (!['GET','HEAD'].includes(req.method) && (req.headers.origin !== origin || !req.is('application/json')))
    return res.sendStatus(403);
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
  if (!await verify(password,user?.password_hash ?? dummy)||!user) return res.sendStatus(401);
  const token=randomBytes(32).toString('hex');
  await db.query("INSERT INTO maya_sessions VALUES ($1,$2,now()+interval '8 hours')",[digest(token),email]);
  res.cookie('maya_session',token,{...cookie,maxAge:8*3600000}).json({ok:true});
});
app.use('/api/staff',async(req,res,next)=>{
  const {rowCount}=await db.query('SELECT 1 FROM maya_sessions WHERE digest=$1 AND expires_at>now()',[digest(req.cookies.maya_session || '')]);
  if (!rowCount) return res.sendStatus(401);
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
  if(content.photo && !/^https:\/\//i.test(content.photo)) bad('Use an HTTPS photo URL.');
  await db.query(`INSERT INTO site_content(slug,content,is_published) VALUES ($1,$2,$3) ON CONFLICT(slug)
    DO UPDATE SET content=excluded.content,is_published=excluded.is_published,updated_at=now()`,[slug,content,req.body.is_published]);
  res.json({ok:true});
});
app.get('/api/content/:slug',async(req,res)=>{
  const {rows:[row]}=await db.query('SELECT content FROM site_content WHERE slug=$1 AND is_published',[req.params.slug]);
  res.json(row?.content??null);
});
app.use((err,req,res,next)=>{
  const status=err.status||500;
  if(status>=500) console.error('API error',err.code || err.name);
  res.status(status).json({error:status===400?err.message:'Service temporarily unavailable. Please contact Maya on WhatsApp.'});
});
await migrate();
startNotifications();
app.listen(process.env.PORT||3001);
