import { db, migrate } from './db.mjs';
import { encode } from './account.mjs';
const email = process.env.STAFF_EMAIL?.trim().toLowerCase();
const password = process.env.STAFF_PASSWORD;
if (!email || !password || password.length < 12) throw Error('Set STAFF_EMAIL and STAFF_PASSWORD (12 or more characters).');
await migrate();
await db.query('INSERT INTO maya_staff(email,password_hash) VALUES ($1,$2)', [email,await encode(password)]);
await db.end();
