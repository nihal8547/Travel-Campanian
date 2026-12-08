// Wayla API server (self-hosted). Run behind Caddy (HTTPS) on the VPS; see backend/README.md.
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fstatic from '@fastify/static';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONFIG, env } from './env.ts';
import { sql } from './db.ts';
import { sendError } from './http.ts';
import { authRoutes } from './auth/routes.ts';
import { meRoutes } from './routes/me.ts';
import { waylaRoutes } from './routes/wayla.ts';
import { planRoutes } from './routes/plans.ts';
import { exploreRoutes } from './routes/explore.ts';
import { adminRoutes } from './routes/admin.ts';

export async function buildApp() {
  if (env('JWT_SECRET').length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.body'] },
    trustProxy: process.env.TRUST_PROXY !== 'false', // behind Caddy
    bodyLimit: 256 * 1024,
  });
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  await app.register(cors, { origin: origins.length ? origins : false, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
  const mediaRoot = resolve(CONFIG.mediaDir());
  mkdirSync(mediaRoot, { recursive: true });
  await app.register(fstatic, { root: mediaRoot, prefix: '/media/', decorateReply: false, maxAge: '7d', immutable: true });
  app.setErrorHandler((e, req, reply) => sendError(e, req, reply));

  app.get('/health', { logLevel: 'warn' }, async () => { await sql`select 1`; return { ok: true, version: process.env.APP_VERSION ?? '1.1.0' }; });
  await app.register(authRoutes);
  await app.register(meRoutes);
  await app.register(waylaRoutes);
  await app.register(planRoutes);
  await app.register(exploreRoutes);
  await app.register(adminRoutes);
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildApp();
  const port = Number(process.env.PORT ?? 8080);
  await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
  const stop = async () => { await app.close(); await sql.end({ timeout: 5 }); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
