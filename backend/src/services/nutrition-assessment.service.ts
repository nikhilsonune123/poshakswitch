import { calculateAge } from "../calculations/nutrition/age.js";
import { calculateNutritionAssessment } from "../calculations/nutrition/assessment.js";
import { AppError } from "../errors/app-error.js";
import { Prisma } from "../generated/prisma/client.js";
import { toStoredResult } from "../mappers/assessment-result.mapper.js";
import {
  calendarDate,
  questionnaireFromSnapshot,
  toAssessmentResponse,
  toAssessmentSummary,
  toCalculationInput,
  toDraftChanges,
  utcMidnight,
} from "../mappers/nutrition-assessment.mapper.js";
import { WARNING_STATUS } from "../policies/nutrition/warning-codes.js";
import { saveOwnedDraftResult } from "../repository/assessment-result.repository.js";
import { findHealthProfileByUserId } from "../repository/health-profile.repository.js";
import { withActiveOwner } from "../repository/user.repository.js";
import {
  createOwnedAssessment,
  finalizeOwnedDraft,
  findLatestFinalized,
  findOwnedAssessment,
  getOwnedAssessment,
  listOwnedAssessments,
  updateOwnedDraft,
  withOwnedAssessmentLock,
  type AssessmentDetail,
  type AssessmentSnapshot,
  type DraftKey,
} from "../repository/nutrition-assessment.repository.js";
import type {
  AssessmentHistoryDto,
  AssessmentHistoryQuery,
  AssessmentResponseDto,
  CreateAssessmentDto,
  QuestionnaireAnswers,
  UpdateAssessmentDto,
} from "../types/nutrition-assessment-api.type.js";
import { QUESTIONNAIRE_VERSION } from "../validations/assessment-questionnaire.validation.js";
import { requireCompleteQuestionnaire } from "../validations/nutrition-assessment.validation.js";

const notFound = () => new AppError("Assessment not found", 404);
const conflict = () => new AppError("Assessment is finalized or its revision has changed", 409);

const requireAssessment = (row: AssessmentDetail | null): AssessmentResponseDto => {
  if (!row) throw notFound();
  return toAssessmentResponse(row);
};

export const createMyAssessment = async (userId: string, { assessmentType }: CreateAssessmentDto) => {
  const assessment = await withActiveOwner(userId, async (tx) => {
    const profile = await findHealthProfileByUserId(userId, tx);
    if (!profile) throw new AppError("Health profile not found", 404);
    const today = calendarDate(new Date());
    const birth = calendarDate(profile.dateOfBirth);
    if (birth > today) throw new AppError("Invalid date of birth", 400);
    return createOwnedAssessment(tx, userId, profile.id, {
      assessmentType,
      assessmentDate: utcMidnight(today),
      questionnaireVersion: QUESTIONNAIRE_VERSION,
      dateOfBirthAtAssessment: profile.dateOfBirth,
      ageAtAssessment: calculateAge(birth, today),
      biologicalSex: profile.biologicalSex,
    });
  });
  if (!assessment) throw new AppError("Unauthorized", 401);
  return toAssessmentResponse(assessment);
};

export const getMyAssessment = async (userId: string, id: string) =>
  requireAssessment(await getOwnedAssessment(userId, id));

export const getLatestMyAssessment = async (userId: string) =>
  requireAssessment(await findLatestFinalized(userId));

export const listMyAssessments = async (userId: string, query: AssessmentHistoryQuery): Promise<AssessmentHistoryDto> => {
  const { page, limit } = query;
  const { items, total } = await listOwnedAssessments(userId, query);
  return {
    items: items.map(toAssessmentSummary),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const changeDraft = async (
  key: DraftKey,
  operation: (tx: Prisma.TransactionClient, row: AssessmentSnapshot) => Promise<void>
) => {
  try {
    const response = await withOwnedAssessmentLock(key, async (tx, row) => {
      if (row.status !== "DRAFT" || row.revision !== key.expectedRevision) throw conflict();
      if (row.questionnaireVersion !== QUESTIONNAIRE_VERSION) {
        throw new AppError("Unsupported questionnaire version", 409);
      }
      await operation(tx, row);
      return requireAssessment(await findOwnedAssessment(tx, key.userId, key.id));
    });
    if (!response) throw notFound();
    return response;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2025" || error.code === "P2034")) throw conflict();
    throw error;
  }
};

// Check consistency across the merged snapshot, never interpret medical text.
const checkAnswers = (answers: QuestionnaireAnswers, assessmentDate: Date): void => {
  if (answers.targetDate && answers.targetDate <= calendarDate(assessmentDate)) {
    throw new AppError("Target date must follow the assessment date", 400);
  }
  if (answers.primaryGoal && answers.secondaryGoals?.includes(answers.primaryGoal)) {
    throw new AppError("Primary goal cannot also be a secondary goal", 400);
  }
  const details = answers.medicalDetails;
  if ((details?.reportedConditions?.length && answers.hasMedicalConditions === "NO") ||
      (details?.medications?.length && answers.takesMedication === "NO") ||
      (details?.foodAllergies?.length && answers.hasFoodAllergies === "NO")) {
    throw new AppError("Inconsistent screening answers and questionnaire details", 400);
  }
};

export const updateMyAssessment = (
  userId: string,
  id: string,
  { expectedRevision, ...answers }: UpdateAssessmentDto
) => {
  const key = { userId, id, expectedRevision };
  return changeDraft(key, async (tx, row) => {
    if (row.revision === 2147483647) throw new AppError("Assessment revision limit reached", 409);
    checkAnswers({ ...questionnaireFromSnapshot(row), ...answers }, row.assessmentDate);
    const updated = await updateOwnedDraft(tx, key, toDraftChanges(answers));
    if (updated.count !== 1) throw conflict();
  });
};

const calculateDraft = (key: DraftKey, finalize: boolean) => changeDraft(key, async (tx, row) => {
  const answers = questionnaireFromSnapshot(row);
  checkAnswers(answers, row.assessmentDate);
  const input = toCalculationInput(row, answers);
  if (finalize) requireCompleteQuestionnaire(input);

  const result = calculateNutritionAssessment(input);
  // A higher-priority review/unsupported status can mask a separate readiness
  // gap, including invalid applicability, age mismatch or missing training.
  if (finalize && result.calculationWarnings.some((code) => WARNING_STATUS[code] === "INSUFFICIENT_INFORMATION")) {
    throw new AppError("Incomplete or inconsistent assessment information", 400);
  }
  await saveOwnedDraftResult(tx, key, toStoredResult(result, new Date()));
  if (finalize) {
    const updated = await finalizeOwnedDraft(tx, key, new Date());
    if (updated.count !== 1) throw conflict();
  }
});

export const calculateMyAssessment = (userId: string, id: string, expectedRevision: number) =>
  calculateDraft({ userId, id, expectedRevision }, false);

export const finalizeMyAssessment = (userId: string, id: string, expectedRevision: number) =>
  calculateDraft({ userId, id, expectedRevision }, true);
