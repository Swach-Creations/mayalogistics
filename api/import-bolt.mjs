// Copy existing business records into a fresh Railway database.
import pg from 'pg';
import {db,migrate} from './db.mjs';
if(!process.env.BOLT_DATABASE_URL || !process.env.DATABASE_URL) throw Error('Both database URLs are required.');
const source=new pg.Client({connectionString:process.env.BOLT_DATABASE_URL});
await source.connect();
await migrate();
const target=await db.connect();
try {
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await target.query('BEGIN');
  await target.query('LOCK TABLE inquiries, shipments, site_content IN EXCLUSIVE MODE');
  const {rows:[state]}=await target.query(`SELECT
    EXISTS(SELECT FROM inquiries) OR EXISTS(SELECT FROM shipments) OR
    EXISTS(SELECT FROM site_content WHERE NOT (
      (slug='home_intro' AND is_published AND content='{"title":"Move what matters, with Maya.","body":"Domestic and international courier services from Mangalore."}'::jsonb)
      OR (slug='contact_details' AND NOT is_published AND content='{"whatsapp":"+91 91873 07510","phone":"","email":"","address":""}'::jsonb)
    )) AS occupied`);
  if(state.occupied) throw Error('Import requires a fresh target database with only the initial content.');
  for(const [table,columns] of Object.entries({
    inquiries:'id reference_code kind full_name phone email shipment_type origin destination contents approximate_weight dimensions pickup_address pickup_pincode message status created_at updated_at',
    shipments:'id tracking_number public_status last_updated events is_visible created_at',
    site_content:'id slug content is_published updated_at'
  })){
    const fields=columns.split(' ');
    const selection=fields.join(',');
    const {rows}=await source.query('SELECT '+selection+' FROM public.'+table);
    for(const row of rows){
      const values=fields.map(key=>['content','events'].includes(key)?JSON.stringify(row[key]):row[key]);
      // Allow the two initial seed entries to follow their source versions on first import.
      if(table==='site_content') await target.query('DELETE FROM site_content WHERE slug=$1 AND id<>$2 AND slug IN (\'home_intro\',\'contact_details\')',[row.slug,row.id]);
      await target.query('INSERT INTO '+table+'('+selection+') VALUES ('+fields.map((_,i)=>'$'+(i+1)).join(',')+')',values);
    }
    console.log(table,rows.length,'source rows');
  }
  await target.query('COMMIT');
} catch(error) {await target.query('ROLLBACK');throw error;}
finally {target.release(); await source.end(); await db.end();}
