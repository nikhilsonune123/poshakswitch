
import cors from "cors";
import express from "express";

import userRoute from "./routes/user.route.js"
import authRoutes from "./routes/auth.routes.js";
import healthProfileRoutes from "./routes/health-profile.route.js";

import { errorHandler } from "./middlewares/error.middleware.js";
import { authenticate } from "./middlewares/auth.middleware.js";

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:5173",
  })
);

// Health profile routes authenticate and set no-store before parsing request bodies.
app.use("/api/v1/health-profiles", healthProfileRoutes);
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({
    status: "success",
    message: "PoshakSwitch API is running!",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/v1/users", userRoute);
app.use("/api/v1/auth", authRoutes);
app.use(errorHandler);

export default app;
