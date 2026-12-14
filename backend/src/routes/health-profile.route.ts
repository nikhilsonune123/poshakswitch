import { json, Router, type RequestHandler } from "express";

import {
  createHealthProfileController,
  getHealthProfileController,
  updateHealthProfileController,
} from "../controllers/health-profile.controller.js";
import { AppError } from "../errors/app-error.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { validateBody } from "../middlewares/validation.middleware.js";
import {
  createHealthProfileSchema,
  updateHealthProfileSchema,
} from "../validations/health-profile.validation.js";

const router = Router();
const parseJson = json();

const parseBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error?: unknown) => {
    if (
      error instanceof Error &&
      "status" in error &&
      typeof error.status === "number" &&
      error.status >= 400 &&
      error.status < 500
    ) {
      next(new AppError("Invalid request body", error.status));
      return;
    }
    next(error);
  });
};

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.post(
  "/me",
  authenticate,
  parseBody,
  validateBody(createHealthProfileSchema),
  createHealthProfileController
);
router.get("/me", authenticate, getHealthProfileController);
router.patch(
  "/me",
  authenticate,
  parseBody,
  validateBody(updateHealthProfileSchema),
  updateHealthProfileController
);

export default router;
