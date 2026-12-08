import postgres from 'postgres';
import { env } from './env.ts';

/**
 * One shared pool. Timestamps come back as ISO strings and dates as 'YYYY-MM-DD',
 * which is what the planner and the app expect. undefined is written as NULL.
 */
export const sql = postgres(env('DATABASE_URL', 'postgres://wayla:wayla@localhost:5432/wayla'), {
  max: Number(process.env.DB_POOL ?? 10),
  idle_timeout: 30,
  transform: { undefined: null },
  types: {
    tsz: { to: 1184, from: [1184, 1114], serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x), parse: (x: string) => new Date(x.includes('+') || x.endsWith('Z') ? x : `${x}Z`).toISOString() },
    day: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
  },
  onnotice: () => {},
});

export type Sql = typeof sql;
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
