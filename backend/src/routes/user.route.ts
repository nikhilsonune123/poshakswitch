import { Router } from "express";

import { getCurrentUserController, getUserByEmailController, getUserByIdController, getUsersController, registerUserController, softDeleteUserController, updateUserController } from "../controllers/user.controller.js";
import { parseJsonBody, validateBody } from "../middlewares/validation.middleware.js";
import { registerUserSchema, updateUserSchema, userEmailLookupSchema } from "../validations/user.validation.js";
import { authorize } from "../middlewares/authorization.middleware.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.post(
  "/register",
  parseJsonBody,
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
  parseJsonBody,
  validateBody(userEmailLookupSchema),
  getUserByEmailController
);

router.patch(
  "/me",
  authenticate,
  parseJsonBody,
  validateBody(updateUserSchema),
  updateUserController
);

router.delete(
  "/me",
  authenticate,
  parseJsonBody,
  softDeleteUserController
)

router.get(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  getUserByIdController
);

export default router;
