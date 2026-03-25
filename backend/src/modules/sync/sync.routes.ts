import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireUser } from '../../lib/auth.js';
import { applyChange } from './sync.service.js';

const yearSheetChangeSchema = z.object({
  entity: z.literal('year_sheet'),
  op: z.enum(['upsert', 'delete']),
  year: z.number().int(),
  baseVersion: z.coerce.bigint().optional(),
  record: z.object({
    year: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }).optional(),
});

const dayEntryChangeSchema = z.object({
  entity: z.literal('day_entry'),
  op: z.enum(['upsert', 'delete']),
  sheetYear: z.number().int(),
  date: z.string(),
  baseVersion: z.coerce.bigint().optional(),
  record: z.object({
    sheetYear: z.number().int(),
    date: z.string(),
    alloc: z.record(z.number()),
    updatedAt: z.string(),
  }).optional(),
});

const settingChangeSchema = z.object({
  entity: z.literal('setting'),
  op: z.enum(['upsert', 'delete']),
  key: z.string(),
  baseVersion: z.coerce.bigint().optional(),
  record: z.object({
    key: z.string(),
    value: z.any(),
    updatedAt: z.string(),
  }).optional(),
});

const pushBodySchema = z.object({
  deviceId: z.string().min(1),
  changes: z.array(
    z.union([
      yearSheetChangeSchema,
      dayEntryChangeSchema,
      settingChangeSchema,
    ])
  ),
});

export async function syncRoutes(app: any) {
  app.post('/sync/push', async (request: any, reply: any) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const { deviceId, changes } = pushBodySchema.parse(request.body);

    const applied: any[] = [];
    const conflicts: any[] = [];

    for (const change of changes) {
      const result = await applyChange(user.id, deviceId, change as any);

      if (result.type === 'applied') {
        applied.push(result.payload);
      } else {
        conflicts.push(result.payload);
      }
    }

    return reply.send({ applied, conflicts });
  });

  app.get('/sync/pull', async (request: any, reply: any) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const querySchema = z.object({
      cursor: z.coerce.bigint().optional(),
      limit: z.coerce.number().int().min(1).max(500).default(200),
    });

    const { cursor = BigInt(0), limit } = querySchema.parse(request.query);

    const rows = await prisma.changeLog.findMany({
      where: {
        userId: user.id,
        seq: { gt: cursor },
      },
      orderBy: { seq: 'asc' },
      take: limit,
    });

    const changes = [];

    for (const row of rows) {
      let record: any = null;

      if (row.operation === 'upsert') {
        if (row.entityType === 'year_sheet') {
          const entity = await prisma.yearSheet.findFirst({
            where: {
              userId: user.id,
              year: Number(row.entityKey.replace('year:', '')),
            },
          });

          if (entity) {
            record = {
              year: entity.year,
              createdAt: entity.createdAt.toISOString(),
              updatedAt: entity.updatedAt.toISOString(),
              deletedAt: entity.deletedAt?.toISOString() ?? null,
              version: entity.version.toString(),
            };
          }
        }

        if (row.entityType === 'day_entry') {
          const [sheetYear, date] = row.entityKey.replace('day:', '').split(':');

          const entity = await prisma.dayEntry.findFirst({
            where: {
              userId: user.id,
              sheetYear: Number(sheetYear),
              date,
            },
          });

          if (entity) {
            record = {
              sheetYear: entity.sheetYear,
              date: entity.date,
              alloc: entity.allocJson,
              createdAt: entity.createdAt.toISOString(),
              updatedAt: entity.updatedAt.toISOString(),
              deletedAt: entity.deletedAt?.toISOString() ?? null,
              version: entity.version.toString(),
            };
          }
        }

        if (row.entityType === 'setting') {
          const key = row.entityKey.replace('setting:', '');

          const entity = await prisma.setting.findFirst({
            where: {
              userId: user.id,
              key,
            },
          });

          if (entity) {
            record = {
              key: entity.key,
              value: entity.valueJson,
              createdAt: entity.createdAt.toISOString(),
              updatedAt: entity.updatedAt.toISOString(),
              deletedAt: entity.deletedAt?.toISOString() ?? null,
              version: entity.version.toString(),
            };
          }
        }
      }

      changes.push({
        seq: row.seq.toString(),
        entity: row.entityType,
        operation: row.operation,
        entityKey: row.entityKey,
        version: row.version.toString(),
        changedAt: row.changedAt.toISOString(),
        record,
      });
    }

    const nextCursor =
      rows.length > 0 ? rows[rows.length - 1].seq.toString() : cursor.toString();

    return reply.send({
      cursor: nextCursor,
      changes,
      hasMore: rows.length === limit,
    });
  });
} 
