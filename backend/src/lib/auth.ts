import { prisma } from './prisma.js';
import { sha256 } from './session.js';

const cookieName = 'overtime_session';

export function setSessionCookie(reply: any, token: string, cookieDomain?: string) {
  reply.setCookie(cookieName, token, {
    domain: cookieDomain || undefined,
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearSessionCookie(reply: any, cookieDomain?: string) {
  reply.clearCookie(cookieName, {
    domain: cookieDomain || undefined,
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'none',
  });
}

export async function getUserFromRequest(request: any) {
  const token = request.cookies[cookieName];
  if (!token) return null;

  const tokenHash = sha256(token);

  const session = await prisma.session.findUnique({
    where: { sessionTokenHash: tokenHash },
    include: { user: true },
  });

  if (!session) return null;
  if (session.expiresAt < new Date()) return null;

  await prisma.session.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() },
  });

  return session.user;
}

export async function requireUser(request: any, reply: any) {
  const user = await getUserFromRequest(request);

  if (!user) {
    reply.code(401).send({ error: 'Unauthorized' });
    return null;
  }

  return user;
}
