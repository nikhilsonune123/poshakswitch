import type { RequestHandler } from "express";

import type { UserRole } from "../generated/prisma/enums.js";

import { AppError } from "../errors/app-error.js";

export const authorize = (
  ...allowedRoles: UserRole[]
): RequestHandler => {
  return (req, res, next): void => {
    // Check whether user is authenticated
    if (!req.user) {
      next(new AppError("Authentication required", 401));
      return;
    }

    // Check whether user's role is permitted
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError("Access denied", 403));
      return;
    }

    next();
  };
};