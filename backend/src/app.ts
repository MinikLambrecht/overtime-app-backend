import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { deviceRoutes } from './modules/devices/devices.routes.js';
import { syncRoutes } from './modules/sync/sync.routes.js';

export async function buildApp() {
  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: [
      'http://localhost:5173',
      'https://overtimeapp.pyrocorestudios.com',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: env.SESSION_SECRET,
  });

  app.get('/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      service: 'overtime-api',
      database: 'ok',
    };
  });

  await app.register(authRoutes);
  await app.register(deviceRoutes);
  await app.register(syncRoutes);

  return app;
}
