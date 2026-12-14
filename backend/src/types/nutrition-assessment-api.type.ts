import type { z } from "zod";

import type { toAssessmentResponse, toAssessmentSummary } from "../mappers/nutrition-assessment.mapper.js";
import type { questionnaireSchema } from "../validations/assessment-questionnaire.validation.js";
import type {
  assessmentActionSchema,
  assessmentHistorySchema,
  createAssessmentSchema,
  updateAssessmentSchema,
} from "../validations/nutrition-assessment.validation.js";

export type QuestionnaireAnswers = z.infer<typeof questionnaireSchema>;
export type CreateAssessmentDto = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentDto = z.infer<typeof updateAssessmentSchema>;
export type AssessmentActionDto = z.infer<typeof assessmentActionSchema>;
export type AssessmentHistoryQuery = z.infer<typeof assessmentHistorySchema>;
export type ResultStatus = "NOT_CALCULATED" | "CURRENT" | "STALE";
export type AssessmentResponseDto = ReturnType<typeof toAssessmentResponse>;
export type AssessmentHistoryDto = {
  items: ReturnType<typeof toAssessmentSummary>[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};
