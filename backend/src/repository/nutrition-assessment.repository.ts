import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import type {
  AssessmentHistoryQuery,
  QuestionnaireAnswers,
} from "../types/nutrition-assessment-api.type.js";
import { withActiveOwner } from "./user.repository.js";

const owner = (userId: string) => ({
  userId,
  user: { status: "ACTIVE", deletedAt: null },
} satisfies Prisma.HealthProfileWhereInput);

const summarySelect = {
  id: true,
  assessmentType: true,
  status: true,
  assessmentDate: true,
  revision: true,
  weightKg: true,
  primaryGoal: true,
  finalizedAt: true,
} satisfies Prisma.NutritionAssessmentSelect;

const snapshotSelect = {
  ...summarySelect,
  questionnaireVersion: true,
  dateOfBirthAtAssessment: true,
  ageAtAssessment: true,
  biologicalSex: true,
  heightCm: true,
  waistCm: true,
  hipCm: true,
  neckCm: true,
  bodyFatPercentage: true,
  muscleMassKg: true,
  measurementDate: true,
  recentWeightChangeKg: true,
  recentWeightChangeType: true,
  weightChangePeriodDays: true,
  activityLevel: true,
  averageDailySteps: true,
  exerciseDaysPerWeek: true,
  exerciseMinutes: true,
  resistanceTraining: true,
  sittingHoursPerDay: true,
  averageSleepHours: true,
  waterIntakeLitres: true,
  secondaryGoals: true,
  targetWeightKg: true,
  targetDate: true,
  hasMedicalConditions: true,
  takesMedication: true,
  hasFoodAllergies: true,
  isPregnant: true,
  isBreastfeeding: true,
  eatingDisorderHistory: true,
  unexplainedWeightChange: true,
  dietaryPreference: true,
  mealsPerDay: true,
  snacksPerDay: true,
  lifestyleDetails: true,
  activityDetails: true,
  medicalDetails: true,
  dietaryDetails: true,
  goalDetails: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.NutritionAssessmentSelect;

const resultSummary = { bmi: true, eligibilityStatus: true, assessmentRevision: true, policyVersion: true };
const historySelect = { ...summarySelect, result: { select: resultSummary } };
const detailSelect = {
  ...snapshotSelect,
  result: {
    select: {
      ...resultSummary,
      bmiCategory: true,
      asianBmiActionPoint: true,
      bmr: true,
      bmrMethod: true,
      activityMultiplier: true,
      tdee: true,
      targetCalories: true,
      calorieAdjustment: true,
      calorieAdjustmentPercent: true,
      proteinReferenceWeightKg: true,
      proteinReferenceWeightType: true,
      proteinFactor: true,
      proteinGrams: true,
      fatGrams: true,
      carbohydrateGrams: true,
      proteinPercentage: true,
      fatPercentage: true,
      carbohydratePercentage: true,
      waistHipRatio: true,
      waistHeightRatio: true,
      fiberGrams: true,
      waterRequirementLitres: true,
      calculationWarnings: true,
      calculationVersion: true,
      calculationMetadata: true,
      calculatedAt: true,
    },
  },
} satisfies Prisma.NutritionAssessmentSelect;

export type AssessmentSnapshot = Prisma.NutritionAssessmentGetPayload<{ select: typeof snapshotSelect }>;
export type AssessmentDetail = Prisma.NutritionAssessmentGetPayload<{ select: typeof detailSelect }>;
export type AssessmentSummary = Prisma.NutritionAssessmentGetPayload<{ select: typeof historySelect }>;
export type DraftKey = { userId: string; id: string; expectedRevision: number };
export type DraftChanges = Pick<Prisma.NutritionAssessmentUpdateManyMutationInput, keyof QuestionnaireAnswers>;

type NewAssessment = Pick<AssessmentSnapshot,
  "assessmentType" | "assessmentDate" | "dateOfBirthAtAssessment" | "ageAtAssessment" |
  "biologicalSex" | "questionnaireVersion"
>;

export const createOwnedAssessment = (
  tx: Prisma.TransactionClient, userId: string, profileId: string, snapshot: NewAssessment
) =>
  tx.nutritionAssessment.create({
    data: {
      ...snapshot,
      healthProfile: { connect: { id: profileId, ...owner(userId) } },
      status: "DRAFT",
      revision: 1,
      finalizedAt: null,
    },
    select: detailSelect,
  });

export const findOwnedAssessment = (tx: Prisma.TransactionClient, userId: string, id: string) =>
  tx.nutritionAssessment.findUnique({
    where: { id, healthProfile: owner(userId) },
    select: detailSelect,
  });

// Relation reads can use more than one SELECT. Read both sides at one snapshot.
const consistentRead = <T>(read: (tx: Prisma.TransactionClient) => Promise<T>) =>
  prisma.$transaction(read, { isolationLevel: "RepeatableRead" });

export const getOwnedAssessment = (userId: string, id: string) =>
  consistentRead((tx) => findOwnedAssessment(tx, userId, id));

export const findLatestFinalized = (userId: string) =>
  consistentRead((tx) => tx.nutritionAssessment.findFirst({
    where: { healthProfile: owner(userId), status: "FINALIZED" },
    orderBy: [{ finalizedAt: "desc" }, { id: "desc" }],
    select: detailSelect,
  }));

export const listOwnedAssessments = (userId: string, query: AssessmentHistoryQuery) =>
  consistentRead(async (tx) => {
    const { page, limit, status, assessmentType } = query;
    const where = { healthProfile: owner(userId), status, assessmentType };
    const items = await tx.nutritionAssessment.findMany({
      where,
      select: historySelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    });
    const total = await tx.nutritionAssessment.count({ where });
    return { items, total };
  });

const ownedDraftWhere = ({ id, userId, expectedRevision }: DraftKey) => ({
  id,
  healthProfile: owner(userId),
  status: "DRAFT",
  revision: expectedRevision,
} satisfies Prisma.NutritionAssessmentWhereUniqueInput);

// An edit must not advance the parent into a future result's revision and
// accidentally publish that result as CURRENT without recalculating it.
export const writableDraftWhere = (key: DraftKey) => ({
  ...ownedDraftWhere(key),
  OR: [{ result: null }, { result: { is: { assessmentRevision: { lte: key.expectedRevision } } } }],
} satisfies Prisma.NutritionAssessmentWhereUniqueInput);

/** PATCH, calculate and finalize all serialize on this same parent row. */
export const withOwnedAssessmentLock = <T>(
  { userId, id }: DraftKey,
  operation: (tx: Prisma.TransactionClient, snapshot: AssessmentSnapshot) => Promise<T>
) => withActiveOwner(userId, async (tx) => {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT a.id FROM nutrition_assessments a
    JOIN health_profiles p ON p.id = a.health_profile_id
    JOIN users u ON u.id = p.user_id
    WHERE a.id = ${id}::uuid AND p.user_id = ${userId}::uuid
      AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
    FOR UPDATE OF a
  `;
  if (!rows.length) return null;
  const snapshot = await tx.nutritionAssessment.findUnique({
    where: { id, healthProfile: owner(userId) },
    select: snapshotSelect,
  });
  return snapshot && operation(tx, snapshot);
});

export const updateOwnedDraft = (tx: Prisma.TransactionClient, key: DraftKey, changes: DraftChanges) =>
  tx.nutritionAssessment.updateMany({
    where: writableDraftWhere(key),
    data: { ...changes, revision: { increment: 1 } },
  });

export const finalizeOwnedDraft = (tx: Prisma.TransactionClient, key: DraftKey, finalizedAt: Date) =>
  tx.nutritionAssessment.updateMany({
    where: { ...ownedDraftWhere(key), result: { is: { assessmentRevision: key.expectedRevision } } },
    data: { status: "FINALIZED", finalizedAt },
  });
