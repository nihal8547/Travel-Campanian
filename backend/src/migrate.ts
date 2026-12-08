// Applies db/migrations/*.sql in order, once each. Run on every deploy: `npm run migrate`.
import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from './db.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations');
await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name as string));
for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) {
  if (done.has(f)) continue;
  const text = await readFile(join(dir, f), 'utf8');
  await sql.begin(async (tx) => {
    await tx.unsafe(text);
    await tx`insert into schema_migrations (name) values (${f})`;
  });
  console.log(`applied ${f}`);
}
console.log('migrations up to date');
await sql.end();
