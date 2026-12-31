import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";

export const activeUser = { status: "ACTIVE", deletedAt: null } as const;
export const liveSession = (now: Date) => ({
  revokedAt: null,
  idleExpiresAt: { gt: now },
  absoluteExpiresAt: { gt: now },
});

export const findSessionIdentity = (userId: string, id: string) => prisma.authSession.findFirst({
  where: { id, userId, ...liveSession(new Date()), user: activeUser },
  select: { user: { select: { id: true, userId: true, role: true } } },
});

// Every session/family mutation follows the same lock order: user first,
// session/token rows second. Account closure already takes the user write lock.
export const withAuthUser = <T>(userId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>) =>
  prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${userId}::uuid
        AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE
    `;
    return rows.length ? operation(tx) : null;
  }, { isolationLevel: "ReadCommitted" });

export const revokeSessions = async (
  tx: Prisma.TransactionClient, userId: string, now: Date, id?: string
) => {
  const sessions = { userId, id };
  await tx.authSession.updateMany({ where: { ...sessions, revokedAt: null }, data: { revokedAt: now } });
  await tx.refreshToken.updateMany({
    where: { session: sessions, revokedAt: null },
    data: { revokedAt: now },
  });
};

export const invalidatePasswordResets = (tx: Prisma.TransactionClient, userId: string, now: Date) =>
  tx.passwordResetToken.updateMany({
    where: { userId, consumedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });
