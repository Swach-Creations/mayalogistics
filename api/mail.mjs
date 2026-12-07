import nodemailer from 'nodemailer';
import { db } from './db.mjs';
export function startNotifications() {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) return;
  const mail = nodemailer.createTransport(process.env.SMTP_URL, {connectionTimeout:10000,socketTimeout:20000});
  let busy = false;
  async function deliver() {
    if (busy) return;
    busy = true;
    try {
      const {rows:[job]} = await db.query(`UPDATE maya_notifications SET attempts=attempts+1,
        retry_at=now()+interval '10 minutes' WHERE id=(SELECT id FROM maya_notifications
        WHERE sent_at IS NULL AND retry_at <= now() ORDER BY retry_at LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id,inquiry_id`);
      if (!job) return;
      const {rows:[request]} = await db.query('SELECT email,reference_code FROM inquiries WHERE id=$1',[job.inquiry_id]);
      await mail.sendMail({from:process.env.MAIL_FROM,to:request.email,subject:'Maya Logistics pickup confirmed',
        text:'Our team confirmed your pickup request '+request.reference_code+'. Contact Maya on +91 91873 07510 for assistance.'});
      await db.query('UPDATE maya_notifications SET sent_at=now() WHERE id=$1',[job.id]);
    } catch { console.error('Pickup notification pending retry'); }
    finally { busy=false; }
  }
  setInterval(deliver, 15000).unref();
}
