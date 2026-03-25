import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

type PushChange =
  | {
      entity: 'year_sheet';
      op: 'upsert' | 'delete';
      year: number;
      baseVersion?: bigint;
      record?: {
        year: number;
        createdAt: string;
        updatedAt: string;
      };
    }
  | {
      entity: 'day_entry';
      op: 'upsert' | 'delete';
      sheetYear: number;
      date: string;
      baseVersion?: bigint;
      record?: {
        sheetYear: number;
        date: string;
        alloc: Prisma.InputJsonValue;
        updatedAt: string;
      };
    }
  | {
      entity: 'setting';
      op: 'upsert' | 'delete';
      key: string;
      baseVersion?: bigint;
      record?: {
        key: string;
        value: Prisma.InputJsonValue;
        updatedAt: string;
      };
    };

function makeEntityKey(change: PushChange): string {
  if (change.entity === 'year_sheet') return `year:${change.year}`;
  if (change.entity === 'day_entry') return `day:${change.sheetYear}:${change.date}`;
  return `setting:${change.key}`;
}

async function appendChangeLog(tx: any, args: {
  userId: string;
  entityType: string;
  entityKey: string;
  operation: 'upsert' | 'delete';
  version: bigint;
  deviceId: string;
}) {
  await tx.changeLog.create({
    data: {
      userId: args.userId,
      entityType: args.entityType,
      entityKey: args.entityKey,
      operation: args.operation,
      version: args.version,
      deviceId: args.deviceId,
    },
  });
}

export async function applyChange(userId: string, deviceId: string, change: PushChange) {
  if (change.entity === 'year_sheet') {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.yearSheet.findUnique({
        where: {
          userId_year: {
            userId,
            year: change.year,
          },
        },
      });

      if (change.op === 'delete') {
        if (!existing) {
          return {
            type: 'applied',
            payload: {
              entity: 'year_sheet',
              year: change.year,
              deleted: true,
            },
          };
        }

        if (change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
          return {
            type: 'conflict',
            payload: {
              entity: 'year_sheet',
              year: change.year,
              reason: 'version_mismatch',
              serverRecord: existing,
            },
          };
        }

        const updated = await tx.yearSheet.update({
          where: { id: existing.id },
          data: {
            deletedAt: new Date(),
            updatedAt: new Date(),
            version: existing.version + BigInt(1),
            lastModifiedByDeviceId: deviceId,
          },
        });

        await appendChangeLog(tx, {
          userId,
          entityType: 'year_sheet',
          entityKey: makeEntityKey(change),
          operation: 'delete',
          version: updated.version,
          deviceId,
        });

        return {
          type: 'applied',
          payload: {
            entity: 'year_sheet',
            year: updated.year,
            version: updated.version.toString(),
          },
        };
      }

      if (existing && change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
        return {
          type: 'conflict',
          payload: {
            entity: 'year_sheet',
            year: change.year,
            reason: 'version_mismatch',
            serverRecord: existing,
          },
        };
      }

      const now = new Date();
      const record = change.record!;
      const nextVersion = existing ? existing.version + BigInt(1) : BigInt(1);

      const saved = existing
        ? await tx.yearSheet.update({
            where: { id: existing.id },
            data: {
              updatedAt: now,
              deletedAt: null,
              version: nextVersion,
              lastModifiedByDeviceId: deviceId,
            },
          })
        : await tx.yearSheet.create({
            data: {
              userId,
              year: record.year,
              createdAt: new Date(record.createdAt),
              updatedAt: now,
              deletedAt: null,
              version: nextVersion,
              lastModifiedByDeviceId: deviceId,
            },
          });

      await appendChangeLog(tx, {
        userId,
        entityType: 'year_sheet',
        entityKey: makeEntityKey(change),
        operation: 'upsert',
        version: saved.version,
        deviceId,
      });

      return {
        type: 'applied',
        payload: {
          entity: 'year_sheet',
          year: saved.year,
          version: saved.version.toString(),
        },
      };
    });
  }

  if (change.entity === 'day_entry') {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.dayEntry.findUnique({
        where: {
          userId_sheetYear_date: {
            userId,
            sheetYear: change.sheetYear,
            date: change.date,
          },
        },
      });

      if (change.op === 'delete') {
        if (!existing) {
          return {
            type: 'applied',
            payload: {
              entity: 'day_entry',
              sheetYear: change.sheetYear,
              date: change.date,
              deleted: true,
            },
          };
        }

        if (change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
          return {
            type: 'conflict',
            payload: {
              entity: 'day_entry',
              sheetYear: change.sheetYear,
              date: change.date,
              reason: 'version_mismatch',
              serverRecord: existing,
            },
          };
        }

        const updated = await tx.dayEntry.update({
          where: { id: existing.id },
          data: {
            deletedAt: new Date(),
            updatedAt: new Date(),
            version: existing.version + BigInt(1),
            lastModifiedByDeviceId: deviceId,
          },
        });

        await appendChangeLog(tx, {
          userId,
          entityType: 'day_entry',
          entityKey: makeEntityKey(change),
          operation: 'delete',
          version: updated.version,
          deviceId,
        });

        return {
          type: 'applied',
          payload: {
            entity: 'day_entry',
            sheetYear: updated.sheetYear,
            date: updated.date,
            version: updated.version.toString(),
          },
        };
      }

      if (existing && change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
        return {
          type: 'conflict',
          payload: {
            entity: 'day_entry',
            sheetYear: change.sheetYear,
            date: change.date,
            reason: 'version_mismatch',
            serverRecord: existing,
          },
        };
      }

      const now = new Date();
      const record = change.record!;
      const nextVersion = existing ? existing.version + BigInt(1) : BigInt(1);

      const saved = existing
        ? await tx.dayEntry.update({
            where: { id: existing.id },
            data: {
              allocJson: record.alloc,
              updatedAt: now,
              deletedAt: null,
              version: nextVersion,
              lastModifiedByDeviceId: deviceId,
            },
          })
        : await tx.dayEntry.create({
            data: {
              userId,
              sheetYear: record.sheetYear,
              date: record.date,
              allocJson: record.alloc,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              version: nextVersion,
              lastModifiedByDeviceId: deviceId,
            },
          });

      await appendChangeLog(tx, {
        userId,
        entityType: 'day_entry',
        entityKey: makeEntityKey(change),
        operation: 'upsert',
        version: saved.version,
        deviceId,
      });

      return {
        type: 'applied',
        payload: {
          entity: 'day_entry',
          sheetYear: saved.sheetYear,
          date: saved.date,
          version: saved.version.toString(),
        },
      };
    });
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.setting.findUnique({
      where: {
        userId_key: {
          userId,
          key: change.key,
        },
      },
    });

    if (change.op === 'delete') {
      if (!existing) {
        return {
          type: 'applied',
          payload: {
            entity: 'setting',
            key: change.key,
            deleted: true,
          },
        };
      }

      if (change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
        return {
          type: 'conflict',
          payload: {
            entity: 'setting',
            key: change.key,
            reason: 'version_mismatch',
            serverRecord: existing,
          },
        };
      }

      const updated = await tx.setting.update({
        where: { id: existing.id },
        data: {
          deletedAt: new Date(),
          updatedAt: new Date(),
          version: existing.version + BigInt(1),
          lastModifiedByDeviceId: deviceId,
        },
      });

      await appendChangeLog(tx, {
        userId,
        entityType: 'setting',
        entityKey: makeEntityKey(change),
        operation: 'delete',
        version: updated.version,
        deviceId,
      });

      return {
        type: 'applied',
        payload: {
          entity: 'setting',
          key: updated.key,
          version: updated.version.toString(),
        },
      };
    }

    if (existing && change.baseVersion && BigInt(change.baseVersion) !== existing.version) {
      return {
        type: 'conflict',
        payload: {
          entity: 'setting',
          key: change.key,
          reason: 'version_mismatch',
          serverRecord: existing,
        },
      };
    }

    const now = new Date();
    const record = change.record!;
    const nextVersion = existing ? existing.version + BigInt(1) : BigInt(1);

    const saved = existing
      ? await tx.setting.update({
          where: { id: existing.id },
          data: {
            valueJson: record.value,
            updatedAt: now,
            deletedAt: null,
            version: nextVersion,
            lastModifiedByDeviceId: deviceId,
          },
        })
      : await tx.setting.create({
          data: {
            userId,
            key: record.key,
            valueJson: record.value,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            version: nextVersion,
            lastModifiedByDeviceId: deviceId,
          },
        });

    await appendChangeLog(tx, {
      userId,
      entityType: 'setting',
      entityKey: makeEntityKey(change),
      operation: 'upsert',
      version: saved.version,
      deviceId,
    });

    return {
      type: 'applied',
      payload: {
        entity: 'setting',
        key: saved.key,
        version: saved.version.toString(),
      },
    };
  });
} 
