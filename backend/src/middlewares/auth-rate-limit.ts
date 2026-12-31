import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";
import { hashToken } from "../utils/auth-tokens.js";

const windowMs = 15 * 60 * 1000;

// Bounded, per-process fixed windows. Keep limiting state out of the database
// transaction and never retain raw email addresses as keys.
export const createAuthRateLimiter = () => {
  const buckets = new Map<string, { count: number; expires: number }>();
  let sweepAt = 0;
  const take = (key: string, limit: number, now = Date.now()) => {
    if (now >= sweepAt) {
      for (const [id, bucket] of buckets) if (bucket.expires <= now) buckets.delete(id);
      sweepAt = now + 60_000;
    }
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= now) {
      if (!bucket && buckets.size >= 20_000) return Math.ceil(windowMs / 1000);
      bucket = { count: 0, expires: now + windowMs };
      buckets.set(key, bucket);
    }
    if (bucket.count >= limit) return Math.ceil((bucket.expires - now) / 1000);
    bucket.count++;
    return 0;
  };
  const byIp = (action: string, limit: number): RequestHandler => (req, res, next) => {
    const retry = take(`${action}:ip:${req.ip ?? "unknown"}`, limit);
    if (!retry) return next();
    res.setHeader("Retry-After", retry);
    next(new AppError("Too many authentication requests", 429));
  };
  const byIdentity = (action: string, value: string, limit: number) => take(`${action}:identity:${hashToken(value)}`, limit);
  return { byIp, byIdentity };
};
