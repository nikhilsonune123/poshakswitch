import { Router } from "express";

import { loginController } from "../controllers/auth.controller.js";

import { validateBody } from "../middlewares/validation.middleware.js";

import { loginSchema } from "../validations/auth.validation.js";

const router = Router();

router.post(
  "/login",
  validateBody(loginSchema),
  loginController
);

export default router;
