import pg from 'pg';
import { readFile } from 'node:fs/promises';
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
export async function migrate() {
  const sql = await readFile(new URL('./migrations/001_operations.sql', import.meta.url), 'utf8');
  const trackingSql = await readFile(new URL('./migrations/002_staff_tracking.sql', import.meta.url), 'utf8');
  const automationSql = await readFile(new URL('./migrations/003_tracking_automation.sql', import.meta.url), 'utf8');
  const offersMediaSql = await readFile(new URL('./migrations/004_media_and_offers.sql', import.meta.url), 'utf8');
  await db.query('BEGIN; SELECT pg_advisory_xact_lock(951203); ' + sql + trackingSql + automationSql + offersMediaSql + ' COMMIT;');
}
