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
      await target.query('INSERT INTO '+table+'('+selection+') VALUES ('+fields.map((_,i)=>'$'+(i+1)).join(',')+') ON CONFLICT (id) DO NOTHING',values);
    }
    console.log(table,rows.length,'source rows');
  }
  await target.query('COMMIT');
} catch(error) {await target.query('ROLLBACK');throw error;}
finally {target.release(); await source.end(); await db.end();}
