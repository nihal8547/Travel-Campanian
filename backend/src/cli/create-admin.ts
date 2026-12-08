// Create or promote an admin: npm run create-admin -- you@example.com 'a-long-password'
// (Inside Docker: docker compose exec api npm run create-admin -- you@example.com 'password')
import { sql } from '../db.ts';
import { hashPassword, passwordProblem } from '../auth/crypto.ts';

const [email, password] = process.argv.slice(2);
if (!email || !password) { console.error('Usage: npm run create-admin -- <email> <password>'); process.exit(1); }
const problem = passwordProblem(password);
if (problem || password.length < 12) { console.error(problem ?? 'Admin password must be at least 12 characters'); process.exit(1); }
const hash = await hashPassword(password);
const [u] = await sql`insert into users (email, password_hash, is_anonymous, role) values (${email.toLowerCase()}, ${hash}, false, 'admin')
  on conflict (email) do update set password_hash = excluded.password_hash, role = 'admin', is_anonymous = false returning id`;
console.log(`Admin ready: ${email} (${u.id})`);
await sql.end();
