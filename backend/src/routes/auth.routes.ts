import { Router } from "express";
import { AppError } from "../errors/app-error.js";
import {
  changePasswordController, forgotPasswordController, loginController, logoutAllController,
  logoutController, refreshController, resetPasswordController,
} from "../controllers/auth.controller.js";
import { csrfToken, requireCsrf } from "../middlewares/auth-cookies.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { createAuthRateLimiter } from "../middlewares/auth-rate-limit.js";
import { parseJsonBody, validateBody } from "../middlewares/validation.middleware.js";
import type { PasswordResetDelivery } from "../services/auth.service.js";
import { changePasswordSchema, forgotPasswordSchema, loginSchema, resetPasswordSchema } from "../validations/auth.validation.js";

export const createAuthRouter = (deliverPasswordReset?: PasswordResetDelivery) => {
  const router = Router();
  const limits = createAuthRateLimiter();

  router.get("/csrf", csrfToken);
  router.post("/login", requireCsrf, limits.byIp("login", 40), parseJsonBody, validateBody(loginSchema),
    (req, res, next) => {
      const retry = limits.byIdentity("login", req.body.email, 10);
      if (!retry) return next();
      res.setHeader("Retry-After", retry);
      next(new AppError("Too many authentication requests", 429));
    }, loginController);
  router.post("/refresh", requireCsrf, limits.byIp("refresh", 90), refreshController);
  router.post("/logout", requireCsrf, logoutController);
  router.post("/logout-all", requireCsrf, authenticate, logoutAllController);
  router.post("/forgot-password", requireCsrf, limits.byIp("forgot", 10), parseJsonBody, validateBody(forgotPasswordSchema),
    forgotPasswordController(email => !limits.byIdentity("forgot", email, 3), deliverPasswordReset));
  router.post("/reset-password", requireCsrf, limits.byIp("reset", 15), parseJsonBody, validateBody(resetPasswordSchema),
    resetPasswordController);
  router.post("/change-password", requireCsrf, limits.byIp("change", 20), authenticate,
    parseJsonBody, validateBody(changePasswordSchema), changePasswordController);
  return router;
};
