
import cors from "cors";
import express from "express";

import userRoute from "./routes/user.route.js"
import authRoutes from "./routes/auth.routes.js";
import healthProfileRoutes from "./routes/health-profile.route.js";
import nutritionAssessmentRoutes from "./routes/nutrition-assessment.route.js";

import { errorHandler } from "./middlewares/error.middleware.js";
import { parseJsonBody } from "./middlewares/validation.middleware.js";

const app = express();

// Cover sensitive responses even when parsing, authentication or routing fails.
app.use("/api/v1", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.use(
  cors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:5173",
  })
);

// These routers authenticate protected writes before parsing request bodies.
app.use("/api/v1/health-profiles", healthProfileRoutes);
app.use("/api/v1/assessments", nutritionAssessmentRoutes);
app.use("/api/v1/users", userRoute);
app.use(parseJsonBody);

app.get("/api/health", (_req, res) => {
  res.json({
    status: "success",
    message: "PoshakSwitch API is running!",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/v1/auth", authRoutes);
app.use(errorHandler);

export default app;
