import { AppError } from "../errors/app-error.js";
import { Prisma } from "../generated/prisma/client.js";
import { POLICY_VERSION } from "../policies/nutrition/nutrition-policy.constants.js";
import type {
  AssessmentDetail,
  AssessmentSnapshot,
  AssessmentSummary,
  DraftChanges,
} from "../repository/nutrition-assessment.repository.js";
import type { QuestionnaireAnswers, ResultStatus } from "../types/nutrition-assessment-api.type.js";
import type { NutritionAssessmentInput } from "../types/nutrition-assessment.type.js";
import { decimalNumber } from "../utils/assessment-decimal.js";
import { questionnaireSchema } from "../validations/assessment-questionnaire.validation.js";
import { toResultResponse } from "./assessment-result.mapper.js";

export const calendarDate = (date: Date): string => date.toISOString().slice(0, 10);
export const utcMidnight = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

export const toDraftChanges = (answers: QuestionnaireAnswers): DraftChanges => {
  const {
    measurementDate, targetDate, lifestyleDetails, activityDetails, medicalDetails,
    dietaryDetails, goalDetails, ...scalars
  } = questionnaireSchema.parse(answers);
  return {
    ...scalars,
    ...(measurementDate !== undefined && { measurementDate: measurementDate && utcMidnight(measurementDate) }),
    ...(targetDate !== undefined && { targetDate: targetDate && utcMidnight(targetDate) }),
    ...(lifestyleDetails !== undefined && { lifestyleDetails: lifestyleDetails ?? Prisma.DbNull }),
    ...(activityDetails !== undefined && { activityDetails: activityDetails ?? Prisma.DbNull }),
    ...(medicalDetails !== undefined && { medicalDetails: medicalDetails ?? Prisma.DbNull }),
    ...(dietaryDetails !== undefined && { dietaryDetails: dietaryDetails ?? Prisma.DbNull }),
    ...(goalDetails !== undefined && { goalDetails: goalDetails ?? Prisma.DbNull }),
  };
};

export const questionnaireFromSnapshot = (row: AssessmentSnapshot): QuestionnaireAnswers => {
  const parsed = questionnaireSchema.safeParse({
    heightCm: decimalNumber(row.heightCm),
    weightKg: decimalNumber(row.weightKg),
    waistCm: decimalNumber(row.waistCm),
    hipCm: decimalNumber(row.hipCm),
    neckCm: decimalNumber(row.neckCm),
    bodyFatPercentage: decimalNumber(row.bodyFatPercentage),
    muscleMassKg: decimalNumber(row.muscleMassKg),
    measurementDate: row.measurementDate && calendarDate(row.measurementDate),
    recentWeightChangeKg: decimalNumber(row.recentWeightChangeKg),
    recentWeightChangeType: row.recentWeightChangeType,
    weightChangePeriodDays: row.weightChangePeriodDays,
    activityLevel: row.activityLevel,
    averageDailySteps: row.averageDailySteps,
    exerciseDaysPerWeek: row.exerciseDaysPerWeek,
    exerciseMinutes: row.exerciseMinutes,
    resistanceTraining: row.resistanceTraining,
    sittingHoursPerDay: decimalNumber(row.sittingHoursPerDay),
    averageSleepHours: decimalNumber(row.averageSleepHours),
    waterIntakeLitres: decimalNumber(row.waterIntakeLitres),
    primaryGoal: row.primaryGoal,
    secondaryGoals: row.secondaryGoals,
    targetWeightKg: decimalNumber(row.targetWeightKg),
    targetDate: row.targetDate && calendarDate(row.targetDate),
    hasMedicalConditions: row.hasMedicalConditions,
    takesMedication: row.takesMedication,
    hasFoodAllergies: row.hasFoodAllergies,
    isPregnant: row.isPregnant,
    isBreastfeeding: row.isBreastfeeding,
    eatingDisorderHistory: row.eatingDisorderHistory,
    unexplainedWeightChange: row.unexplainedWeightChange,
    dietaryPreference: row.dietaryPreference,
    mealsPerDay: row.mealsPerDay,
    snacksPerDay: row.snacksPerDay,
    lifestyleDetails: row.lifestyleDetails,
    activityDetails: row.activityDetails,
    medicalDetails: row.medicalDetails,
    dietaryDetails: row.dietaryDetails,
    goalDetails: row.goalDetails,
  });
  if (!parsed.success) throw new AppError("Invalid stored questionnaire", 400);
  return parsed.data;
};

/** Only the persisted projection accepted by Stage 5. No live profile, detail text,
 * equation override or Asian screening opt-in is available in this questionnaire. */
export const toCalculationInput = (
  row: AssessmentSnapshot,
  answers: QuestionnaireAnswers
): NutritionAssessmentInput => ({
  revision: row.revision,
  questionnaireVersion: row.questionnaireVersion,
  assessmentDate: calendarDate(row.assessmentDate),
  dateOfBirthAtAssessment: row.dateOfBirthAtAssessment && calendarDate(row.dateOfBirthAtAssessment),
  ageAtAssessment: row.ageAtAssessment,
  biologicalSex: row.biologicalSex,
  heightCm: answers.heightCm,
  weightKg: answers.weightKg,
  waistCm: answers.waistCm,
  hipCm: answers.hipCm,
  neckCm: answers.neckCm,
  bodyFatPercentage: answers.bodyFatPercentage,
  muscleMassKg: answers.muscleMassKg,
  recentWeightChangeKg: answers.recentWeightChangeKg,
  recentWeightChangeType: answers.recentWeightChangeType,
  weightChangePeriodDays: answers.weightChangePeriodDays,
  activityLevel: answers.activityLevel,
  averageDailySteps: answers.averageDailySteps,
  exerciseDaysPerWeek: answers.exerciseDaysPerWeek,
  exerciseMinutes: answers.exerciseMinutes,
  resistanceTraining: answers.resistanceTraining,
  primaryGoal: answers.primaryGoal,
  secondaryGoals: answers.secondaryGoals,
  targetWeightKg: answers.targetWeightKg,
  targetDate: answers.targetDate,
  hasMedicalConditions: answers.hasMedicalConditions,
  takesMedication: answers.takesMedication,
  hasFoodAllergies: answers.hasFoodAllergies,
  isPregnant: answers.isPregnant,
  isBreastfeeding: answers.isBreastfeeding,
  eatingDisorderHistory: answers.eatingDisorderHistory,
  unexplainedWeightChange: answers.unexplainedWeightChange,
});

export const resultStatus = ({ revision, status, result }: Pick<AssessmentSummary, "revision" | "status" | "result">): ResultStatus => {
  if (!result) return "NOT_CALCULATED";
  if (result.assessmentRevision !== revision) return "STALE";
  if (status === "DRAFT" && result.eligibilityStatus === "ELIGIBLE" && result.policyVersion !== POLICY_VERSION) {
    return "STALE";
  }
  return "CURRENT";
};

export const toAssessmentResponse = (row: AssessmentDetail) => {
  const status = resultStatus(row);
  return {
    id: row.id,
    assessmentType: row.assessmentType,
    status: row.status,
    revision: row.revision,
    assessmentDate: calendarDate(row.assessmentDate),
    questionnaireVersion: row.questionnaireVersion,
    dateOfBirthAtAssessment: row.dateOfBirthAtAssessment && calendarDate(row.dateOfBirthAtAssessment),
    ageAtAssessment: row.ageAtAssessment,
    biologicalSex: row.biologicalSex,
    ...questionnaireFromSnapshot(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finalizedAt: row.finalizedAt?.toISOString() ?? null,
    resultStatus: status,
    result: status === "CURRENT" && row.result ? toResultResponse(row.result) : null,
  };
};

export const toAssessmentSummary = ({ result, ...row }: AssessmentSummary) => {
  const status = resultStatus({ ...row, result });
  const current = status === "CURRENT" ? result : null;
  return {
    ...row,
    assessmentDate: calendarDate(row.assessmentDate),
    finalizedAt: row.finalizedAt?.toISOString() ?? null,
    weightKg: decimalNumber(row.weightKg),
    resultStatus: status,
    bmi: decimalNumber(current?.bmi ?? null),
    eligibilityStatus: current?.eligibilityStatus ?? null,
  };
};
