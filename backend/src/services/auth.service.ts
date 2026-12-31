import { authConfig } from "../config/auth.js";
import { prisma } from "../config/database.js";
import type { AuthSession, Prisma } from "../generated/prisma/client.js";
import { AppError } from "../errors/app-error.js";
import { activeUser, invalidatePasswordResets, liveSession, revokeSessions, withAuthUser } from "../repository/auth.repository.js";
import { findUserForAuthentication } from "../repository/user.repository.js";
import type { AuthUserDto, LoginDto } from "../types/auth.types.js";
import { createOpaqueToken, hashToken, opaqueTokenPattern } from "../utils/auth-tokens.js";
import { generateAccessToken } from "../utils/jwt.js";
import { hashPassword, verifyPassword } from "../utils/password.js";

export type PasswordResetDelivery = (message: Readonly<{ to: string; resetUrl: string }>) => Promise<void>;

const unauthorized = () => new AppError("Unauthorized", 401);
const invalidReset = () => new AppError("Invalid or expired password reset token", 400);
const after = (now: Date, seconds: number) => new Date(now.getTime() + seconds * 1000);
const refreshExpiry = (now: Date, absolute: Date) =>
  new Date(Math.min(after(now, authConfig.AUTH_REFRESH_IDLE_SECONDS).getTime(), absolute.getTime()));

const issueCredentials = (session: AuthSession, refreshToken: string, now: Date) => {
  const expiresIn = Math.min(authConfig.JWT_ACCESS_TOKEN_EXPIRES_IN,
    Math.ceil((session.idleExpiresAt.getTime() - now.getTime()) / 1000));
  return {
    accessToken: generateAccessToken(session.userId, session.id, expiresIn),
    tokenType: "Bearer" as const,
    expiresIn,
    refreshToken,
    refreshExpiresAt: session.idleExpiresAt,
  };
};

let dummyPasswordHash: Promise<string> | undefined;
export const loginUser = async ({ email, password }: LoginDto) => {
  const user = await findUserForAuthentication(email);
  // Spend Argon2 work for unknown and inactive accounts too.
  dummyPasswordHash ??= hashPassword(createOpaqueToken());
  const fallback = await dummyPasswordHash;
  const verified = await verifyPassword(password, user?.passwordHash ?? fallback);
  const invalidCredentials = () => new AppError("Invalid email or password", 401);
  if (!user || !verified) throw invalidCredentials();

  const credentials = await withAuthUser(user.id, async tx => {
    const current = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true, userId: true, firstName: true, lastName: true, email: true, role: true },
    });
    if (current.passwordHash !== user.passwordHash) return null;
    const now = new Date();
    const absoluteExpiresAt = after(now, authConfig.AUTH_SESSION_MAX_SECONDS);
    const idleExpiresAt = refreshExpiry(now, absoluteExpiresAt);
    const refreshToken = createOpaqueToken();
    const session = await tx.authSession.create({
      data: {
        userId: user.id, createdAt: now, absoluteExpiresAt, idleExpiresAt,
        refreshTokens: { create: { tokenHash: hashToken(refreshToken), createdAt: now, expiresAt: idleExpiresAt } },
      },
    });
    const { passwordHash, ...summary }: AuthUserDto & { passwordHash: string } = current;
    return { ...issueCredentials(session, refreshToken, now), user: summary };
  });
  if (!credentials) throw invalidCredentials();
  return credentials;
};

const findRefreshOwner = (raw: string | undefined) =>
  raw && opaqueTokenPattern.test(raw) ? prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    select: { id: true, sessionId: true, session: { select: { userId: true } } },
  }) : null;

export const refreshSession = async (raw: string | undefined) => {
  const owner = await findRefreshOwner(raw);
  if (!owner) throw unauthorized();
  const userId = owner.session.userId;
  const result = await withAuthUser(userId, async tx => {
    const now = new Date();
    const token = await tx.refreshToken.findUnique({ where: { id: owner.id }, include: { session: true } });
    if (!token || token.revokedAt || token.session.revokedAt) return null;
    const { session } = token;
    if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) return null;
    if (token.consumedAt) {
      // Return rather than throw here so the reuse revocation commits.
      await revokeSessions(tx, userId, now, session.id);
      return null;
    }
    if (token.expiresAt <= now) return null;

    const refreshToken = createOpaqueToken();
    const expiresAt = refreshExpiry(now, session.absoluteExpiresAt);
    await tx.refreshToken.update({ where: { id: token.id }, data: { consumedAt: now } });
    await tx.refreshToken.create({
      data: {
        sessionId: session.id, previousTokenId: token.id, tokenHash: hashToken(refreshToken),
        createdAt: now, expiresAt,
      },
    });
    const rotated = await tx.authSession.update({
      where: { id: session.id }, data: { idleExpiresAt: expiresAt },
    });
    return issueCredentials(rotated, refreshToken, now);
  });
  if (!result) throw unauthorized();
  return result;
};

type SessionIdentity = { sub: string; sid: string };

export const logoutSession = async (identity: SessionIdentity | undefined, refreshToken?: string) => {
  const refresh = identity ? null : await findRefreshOwner(refreshToken);
  const target = identity ?? (refresh ? { sub: refresh.session.userId, sid: refresh.sessionId } : null);
  if (target) {
    await withAuthUser(target.sub, tx => revokeSessions(tx, target.sub, new Date(), target.sid));
  }
};

const requireLiveSession = async (tx: Prisma.TransactionClient, identity: SessionIdentity, now: Date) => {
  const session = await tx.authSession.findFirst({
    where: { id: identity.sid, userId: identity.sub, ...liveSession(now) },
    select: { id: true },
  });
  if (!session) throw unauthorized();
};

export const logoutAllSessions = async (identity: SessionIdentity) => {
  const result = await withAuthUser(identity.sub, async tx => {
    const now = new Date();
    await requireLiveSession(tx, identity, now);
    await revokeSessions(tx, identity.sub, now);
    return true;
  });
  if (!result) throw unauthorized();
};

export const requestPasswordReset = async (email: string, deliver: PasswordResetDelivery) => {
  const user = await prisma.user.findUnique({
    where: { email, ...activeUser }, select: { id: true, passwordHash: true },
  });
  if (!user) return;
  const raw = createOpaqueToken();
  const destination = await withAuthUser(user.id, async tx => {
    const now = new Date();
    const current = await tx.user.findUniqueOrThrow({
      where: { id: user.id }, select: { email: true, passwordHash: true },
    });
    if (current.passwordHash !== user.passwordHash) return null;
    await tx.passwordResetToken.create({
      data: {
        userId: user.id, tokenHash: hashToken(raw), createdAt: now,
        expiresAt: after(now, authConfig.AUTH_PASSWORD_RESET_SECONDS),
      },
    });
    return current.email;
  });
  if (!destination) return;
  const url = new URL("/reset-password", authConfig.frontendOrigin);
  url.hash = new URLSearchParams({ token: raw }).toString();
  await deliver({ to: destination, resetUrl: url.href });
};

const replacePassword = async (tx: Prisma.TransactionClient, userId: string, passwordHash: string, now: Date) => {
  await tx.user.update({ where: { id: userId }, data: { passwordHash } });
  await invalidatePasswordResets(tx, userId, now);
  await revokeSessions(tx, userId, now);
};

export const resetPassword = async (token: string, password: string) => {
  const candidate = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, expiresAt: true, revokedAt: true, consumedAt: true },
  });
  if (!candidate || candidate.revokedAt || candidate.consumedAt || candidate.expiresAt <= new Date()) throw invalidReset();
  const passwordHash = await hashPassword(password);
  const result = await withAuthUser(candidate.userId, async tx => {
    const now = new Date();
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: candidate.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) return null;
    await replacePassword(tx, candidate.userId, passwordHash, now);
    return true;
  });
  if (!result) throw invalidReset();
};

export const changePassword = async (identity: SessionIdentity, currentPassword: string, newPassword: string) => {
  const user = await prisma.user.findUnique({
    where: { id: identity.sub }, select: { passwordHash: true },
  });
  if (!user || !await verifyPassword(currentPassword, user.passwordHash)) {
    throw new AppError("Current password is incorrect", 400);
  }
  const passwordHash = await hashPassword(newPassword);
  const result = await withAuthUser(identity.sub, async tx => {
    const now = new Date();
    await requireLiveSession(tx, identity, now);
    const current = await tx.user.findUniqueOrThrow({ where: { id: identity.sub }, select: { passwordHash: true } });
    if (current.passwordHash !== user.passwordHash) return null;
    await replacePassword(tx, identity.sub, passwordHash, now);
    return true;
  });
  if (!result) throw unauthorized();
};
