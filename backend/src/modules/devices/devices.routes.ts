import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireUser } from '../../lib/auth.js';

export async function deviceRoutes(app: any) {
  app.post('/devices/register', async (request: any, reply: any) => {
    const user = await requireUser(request, reply);

    if (!user) return;

    const bodySchema = z.object({
      name: z.string().min(1).max(200).optional(),
      platform: z.string().min(1).max(100).optional(),
      userAgent: z.string().min(1).max(1024).optional(),
    });

    const body = bodySchema.parse(request.body ?? {});

    const device = await prisma.device.create({
      data: {
        userId: user.id,
        name: body.name,
        platform: body.platform,
        userAgent: body.userAgent,
      },
    });

    return reply.code(201).send({
      device: {
        id: device.id,
        name: device.name,
        platform: device.platform,
        createdAt: device.createdAt,
      },
    });
  });
} 
