import cors from "cors";
import express from "express";
import { authConfig } from "./config/auth.js";
import { protectCookieWrite } from "./middlewares/auth-cookies.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import healthProfileRoutes from "./routes/health-profile.route.js";
import nutritionAssessmentRoutes from "./routes/nutrition-assessment.route.js";
import userRoute from "./routes/user.route.js";
import type { PasswordResetDelivery } from "./services/auth.service.js";

export const createApp = ({ deliverPasswordReset }: { deliverPasswordReset?: PasswordResetDelivery } = {}) => {
  const app = express();
  app.use("/api/v1", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(cors({
    origin: (origin, done) => done(null, origin === authConfig.frontendOrigin),
    credentials: true,
  }));

  app.use("/api/v1/auth", createAuthRouter(deliverPasswordReset));
  app.use("/api/v1", protectCookieWrite);
  app.use("/api/v1/health-profiles", healthProfileRoutes);
  app.use("/api/v1/assessments", nutritionAssessmentRoutes);
  app.use("/api/v1/users", userRoute);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "success", message: "PoshakSwitch API is running!", timestamp: new Date().toISOString() });
  });
  app.use(errorHandler);
  return app;
};

export default createApp();
