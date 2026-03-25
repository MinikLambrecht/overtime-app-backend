import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { createSessionToken, sha256 } from '../../lib/session.js';
import { env } from '../../config/env.js';
import {
  clearSessionCookie,
  getUserFromRequest,
  setSessionCookie,
} from '../../lib/auth.js';

export async function authRoutes(app: any) {
  app.post('/auth/bootstrap', async (request: any, reply: any) => {
    const bodySchema = z.object({
      email: z.string().email().max(320),
      password: z.string().min(8).max(200),
    });

    const { email, password } = bodySchema.parse(request.body);

    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      return reply.code(409).send({ error: 'Bootstrap already completed' });
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        role: 'owner',
      },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    return reply.code(201).send({ user });
  });

  app.post('/auth/register', async (request: any, reply: any) => {
    const bodySchema = z.object({
      email: z.string().email().max(320),
      password: z.string().min(8).max(200),
    });

    const { email, password } = bodySchema.parse(request.body);
    const normalizedEmail = email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      return reply.code(409).send({ error: 'User already exists' });
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        role: 'user',
      },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    return reply.code(201).send({ user });
  });

  app.post('/auth/login', async (request: any, reply: any) => {
    const bodySchema = z.object({
      email: z.string().email().max(320),
      password: z.string().min(8).max(200),
    });

    const { email, password } = bodySchema.parse(request.body);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!user) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    const ok = await verifyPassword(user.passwordHash, password);
    if (!ok) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    const rawToken = createSessionToken();
    const tokenHash = sha256(rawToken);

    await prisma.session.create({
      data: {
        userId: user.id,
        sessionTokenHash: tokenHash,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
        userAgent: request.headers['user-agent']?.toString(),
        ipAddress: request.ip,
      },
    });

    setSessionCookie(reply, rawToken, env.COOKIE_DOMAIN);

    return reply.send({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    });
  });

  app.post('/auth/logout', async (request: any, reply: any) => {
    const token = request.cookies.overtime_session;

    if (token) {
      await prisma.session.deleteMany({
        where: {
          sessionTokenHash: sha256(token),
        },
      });
    }

    clearSessionCookie(reply, env.COOKIE_DOMAIN);

    return reply.send({ ok: true });
  });

  app.get('/auth/me', async (request: any, reply: any) => {
    const user = await getUserFromRequest(request);

    if (!user) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    };
  });
}
