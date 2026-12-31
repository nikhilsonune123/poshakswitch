import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";
import { findSessionIdentity } from "../repository/auth.repository.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { readAccessCredential } from "./auth-cookies.js";

export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = readAccessCredential(req);
  if (!token) throw new AppError("Authentication required", 401);
  const payload = (() => {
    try {
      return verifyAccessToken(token);
    } catch {
      throw new AppError("Invalid or expired access token", 401);
    }
  })();
  const session = await findSessionIdentity(payload.sub, payload.sid);
  if (!session) throw new AppError("Unauthorized", 401);
  req.user = { ...session.user, sessionId: payload.sid };
  next();
};
