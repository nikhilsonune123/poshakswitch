import { z } from "zod";

import { AppError } from "../errors/app-error.js";
import { AssessmentStatus, AssessmentType } from "../generated/prisma/enums.js";
import type { NutritionAssessmentInput } from "../types/nutrition-assessment.type.js";
import { questionnaireObject, questionnaireSchema, screeningFields } from "./assessment-questionnaire.validation.js";

export const assessmentIdSchema = z.uuid();

export const createAssessmentSchema = questionnaireObject({
  assessmentType: z.enum(AssessmentType),
});

export const assessmentActionSchema = questionnaireObject({
  expectedRevision: z.int32().positive(),
});

export const updateAssessmentSchema = questionnaireSchema.extend(assessmentActionSchema.shape)
  .refine(
    ({ expectedRevision: _, ...answers }) => Object.values(answers).some((v) => v !== undefined),
    "At least one questionnaire field is required"
  );

const pageNumber = (max: number) => z.string().regex(/^[1-9]\d{0,6}$/)
  .transform(Number).pipe(z.int().max(max));

export const assessmentHistorySchema = z.strictObject({
  page: pageNumber(1_000_000).default(1),
  limit: pageNumber(100).default(20),
  status: z.enum(AssessmentStatus).optional(),
  assessmentType: z.enum(AssessmentType).optional(),
});

// QUICK and DETAILED have the same minimum. A positive medical screen is an
// answer, not a missing field. Stage 5 checks applicability and goal readiness.
const requiredAnswers = [
  "assessmentDate", "dateOfBirthAtAssessment", "ageAtAssessment", "biologicalSex",
  "heightCm", "weightKg", "activityLevel", "primaryGoal",
  ...Object.keys(screeningFields) as (keyof typeof screeningFields)[],
] as const;

export const requireCompleteQuestionnaire = (input: NutritionAssessmentInput): void => {
  if (requiredAnswers.some((field) => input[field] == null || input[field] === "UNKNOWN")) {
    throw new AppError("Incomplete assessment questionnaire or demographic snapshot", 400);
  }
};
