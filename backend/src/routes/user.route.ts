import { Router } from "express";

import { getUserByEmailController, getUserByIdController, getUsersController, registerUserController, softDeleteUserController, updateUserController } from "../controllers/user.controller.js";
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
  "/:id",
  authenticate,
  getUserByIdController
);

router.get(
  "/me",
  authenticate,
  getUserByIdController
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

export default router;