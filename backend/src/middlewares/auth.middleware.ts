import type { RequestHandler } from "express";

import { verifyAccessToken } from "../utils/jwt.js";

import { findUserById } from "../repository/user.repository.js";

import { AppError } from "../errors/app-error.js";

export const authenticate: RequestHandler = async (
  req,
  res,
  next
): Promise<void> => {
  try {
    const authorization = req.headers.authorization;

    // Check Authorization header
    if (!authorization) {
      throw new AppError("Authentication required", 401);
    }

    // Extract Bearer token
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);

    if (!match) {
      throw new AppError("Invalid authorization format", 401);
    }

    const token = match[1];

    // Verify access token
    const payload = (() => {
      try {
        return verifyAccessToken(token);
      } catch {
        throw new AppError("Invalid or expired access token", 401);
      }
    })();

    // Retrieve current user
    const user = await findUserById(payload.sub);

    // Verify account status
    if (!user || user.status !== "ACTIVE") {
      throw new AppError("Unauthorized", 401);
    }

    // Attach authenticated identity
    req.user = {
      id: user.id,
      userId: user.userId,
      role: user.role,
    };
    console.log("attached user to req")
    next();
  } catch (error) {
    next(error);
  }
};