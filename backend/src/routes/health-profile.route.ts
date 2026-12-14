import { Router } from "express";

import {
  createHealthProfileController,
  getHealthProfileController,
  updateHealthProfileController,
} from "../controllers/health-profile.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { parseJsonBody, validateBody } from "../middlewares/validation.middleware.js";
import {
  createHealthProfileSchema,
  updateHealthProfileSchema,
} from "../validations/health-profile.validation.js";

const router = Router();

router.post(
  "/me",
  authenticate,
  parseJsonBody,
  validateBody(createHealthProfileSchema),
  createHealthProfileController
);
router.get("/me", authenticate, getHealthProfileController);
router.patch(
  "/me",
  authenticate,
  parseJsonBody,
  validateBody(updateHealthProfileSchema),
  updateHealthProfileController
);

export default router;
