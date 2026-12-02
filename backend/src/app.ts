import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { sql } from 'drizzle-orm';
import { db } from './db/index.js';
import { env } from './env.js';
import { errorHandler, notFound } from './lib/errors.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { bookingsRouter } from './routes/bookings.js';
import { catalogRouter } from './routes/catalog.js';
import { communityRouter } from './routes/community.js';
import { UPLOAD_DIR, uploadsRouter } from './routes/uploads.js';

/**
 * CORS_ORIGIN is a comma-separated list of allowed website addresses. An entry may contain `*`
 * for one part of the host name, e.g. `https://travel-vista-website-*.vercel.app`, so every
 * Vercel preview deployment of the project is allowed (their addresses change on every deploy).
 */
export function corsOrigins(value: string): (string | RegExp)[] {
  return value
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((entry) => {
      if (!entry.includes('*')) return entry;
      const escaped = entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
      return new RegExp(`^${escaped}$`, 'i');
    });
}

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: corsOrigins(env.CORS_ORIGIN) }));
  app.use(express.json({ limit: '100kb' }));

  // Admin-uploaded photos. Random file names, so they can be cached; allowed to be shown on the frontend's origin.
  app.use(
    '/uploads',
    express.static(UPLOAD_DIR, {
      maxAge: '7d',
      setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
    }),
  );

  app.get('/api/health', async (_req, res) => {
    await db.execute(sql`select 1`);
    res.json({ status: 'ok', database: 'connected' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api', communityRouter);
  app.use('/api/admin', uploadsRouter);
  app.use('/api/admin', adminRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
