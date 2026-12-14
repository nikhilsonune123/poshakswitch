import { json, Router, type ErrorRequestHandler, type RequestHandler } from "express";

import {
  calculateAssessmentController,
  createAssessmentController,
  finalizeAssessmentController,
  getAssessmentController,
  latestAssessmentController,
  listAssessmentsController,
  updateAssessmentController,
} from "../controllers/nutrition-assessment.controller.js";
import { AppError } from "../errors/app-error.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { authorize } from "../middlewares/authorization.middleware.js";
import { validateBody } from "../middlewares/validation.middleware.js";
import {
  assessmentActionSchema,
  assessmentIdSchema,
  createAssessmentSchema,
  updateAssessmentSchema,
} from "../validations/nutrition-assessment.validation.js";

const router = Router();
const parseJson = json({ limit: "32kb" });
const parseBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error?: unknown) => {
    if (error instanceof Error && "status" in error && typeof error.status === "number" &&
        error.status >= 400 && error.status < 500) {
      next(new AppError("Invalid request body", 400));
      return;
    }
    next(error);
  });
};

router.use(authenticate, authorize("CLIENT", "ADMIN"));

router.param("id", (_req, _res, next, value: string) => {
  next(assessmentIdSchema.safeParse(value).success ? undefined : new AppError("Invalid assessment ID", 400));
});

router.post("/", parseBody, validateBody(createAssessmentSchema), createAssessmentController);
router.get("/", listAssessmentsController);
router.get("/latest", latestAssessmentController);
router.get("/:id", getAssessmentController);
router.patch("/:id", parseBody, validateBody(updateAssessmentSchema), updateAssessmentController);
router.post("/:id/calculate", parseBody, validateBody(assessmentActionSchema), calculateAssessmentController);
router.post("/:id/finalize", parseBody, validateBody(assessmentActionSchema), finalizeAssessmentController);

// Express decodes path parameters before router.param runs.
const invalidPath: ErrorRequestHandler = (error: unknown, _req, _res, next) => {
  next(error instanceof URIError ? new AppError("Invalid assessment ID", 400) : error);
};
router.use(invalidPath);

export default router;
