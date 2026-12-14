import { Router } from "express";

import { getCurrentUserController, getUserByEmailController, getUserByIdController, getUsersController, registerUserController, softDeleteUserController, updateUserController } from "../controllers/user.controller.js";
import { validateBody } from "../middlewares/validation.middleware.js";
import { registerUserSchema, updateUserSchema } from "../validations/user.validation.js";
import { authorize } from "../middlewares/authorization.middleware.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.post(
  "/register",
  validateBody(registerUserSchema),
  registerUserController
);

router.get(
  "/",
  authenticate,
  authorize("ADMIN"),
  getUsersController
);

router.get(
  "/me",
  authenticate,
  getCurrentUserController
);

router.post(
  "/",
  authenticate,
  getUserByEmailController
);

router.patch(
  "/me",
  validateBody(updateUserSchema),
  authenticate,
  updateUserController
);

router.delete(
  "/me",
  authenticate,
  softDeleteUserController
)

router.get(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  getUserByIdController
);

export default router;
