import { timingSafeEqual } from "node:crypto";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { authConfig } from "../config/auth.js";
import { AppError } from "../errors/app-error.js";
import { createOpaqueToken, opaqueTokenPattern } from "../utils/auth-tokens.js";

const prefix = authConfig.secureCookies ? "__Host-" : "";
export const authCookies = {
  access: `${prefix}poshak_access`,
  refresh: `${prefix}poshak_refresh`,
  csrf: `${prefix}poshak_csrf`,
};

const attributes: CookieOptions = {
  path: "/",
  httpOnly: true,
  secure: authConfig.secureCookies,
  sameSite: authConfig.AUTH_COOKIE_SAME_SITE,
};

const cookieEntries = (req: Request, name: string) => (req.headers.cookie ?? "")
  .split(";").map(part => part.trim()).filter(part => part.startsWith(`${name}=`));

export const readCookie = (req: Request, name: string) => {
  const entries = cookieEntries(req, name);
  return entries.length === 1 ? entries[0].slice(name.length + 1) : undefined;
};
const hasSessionCookies = (req: Request) => [authCookies.access, authCookies.refresh]
  .some(name => cookieEntries(req, name).length > 0);

export const readAccessCredential = (req: Request) => {
  const authorization = req.get("authorization");
  if (authorization !== undefined) {
    if (hasSessionCookies(req)) throw new AppError("Send either bearer credentials or authentication cookies", 400);
    const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearer) throw new AppError("Invalid authorization format", 401);
    return bearer[1];
  }
  return readCookie(req, authCookies.access);
};

export const setSessionCookies = (res: Response, tokens: {
  accessToken: string; refreshToken: string; expiresIn: number; refreshExpiresAt: Date;
}) => {
  res.cookie(authCookies.access, tokens.accessToken, { ...attributes, maxAge: tokens.expiresIn * 1000 });
  res.cookie(authCookies.refresh, tokens.refreshToken, { ...attributes, expires: tokens.refreshExpiresAt });
};

export const clearSessionCookies = (res: Response) => {
  res.clearCookie(authCookies.access, attributes);
  res.clearCookie(authCookies.refresh, attributes);
};

export const requireCsrf: RequestHandler = (req, _res, next) => {
  const origin = req.get("origin");
  // CLI/Bearer callers without browser signals or cookies cannot trigger an
  // ambient cookie action. A cookie, browser Origin or Fetch Metadata opts in.
  if (origin === undefined && !req.get("sec-fetch-site") && !hasSessionCookies(req) &&
      !cookieEntries(req, authCookies.csrf).length) return next();
  const cookie = readCookie(req, authCookies.csrf);
  const header = req.get("x-csrf-token");
  if (origin !== authConfig.frontendOrigin || !cookie || !header ||
      !opaqueTokenPattern.test(cookie) || !opaqueTokenPattern.test(header) ||
      !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) {
    return next(new AppError("Invalid request origin or CSRF token", 403));
  }
  next();
};

export const protectCookieWrite: RequestHandler = (req, res, next) => {
  if (!hasSessionCookies(req) || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  requireCsrf(req, res, next);
};

export const csrfToken: RequestHandler = (req, res) => {
  const origin = req.get("origin");
  if ((origin !== undefined && origin !== authConfig.frontendOrigin) ||
      (origin === undefined && req.get("sec-fetch-site") === "cross-site")) {
    throw new AppError("Invalid request origin or CSRF token", 403);
  }
  const existing = readCookie(req, authCookies.csrf);
  const token = existing && opaqueTokenPattern.test(existing) ? existing : createOpaqueToken();
  res.cookie(authCookies.csrf, token, { ...attributes, maxAge: authConfig.AUTH_SESSION_MAX_SECONDS * 1000 });
  res.json({ success: true, message: "CSRF token issued", data: { csrfToken: token } });
};
