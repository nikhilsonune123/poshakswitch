import { z } from "zod";
import { ACTIVITY_MULTIPLIERS } from "../../constants/activity.constants.js";
import type {
  ActivityLevel,
  BiologicalSex,
  MedicalScreeningAnswer,
  NutritionGoal,
  RecentWeightChangeType,
} from "../../generated/prisma/enums.js";
import type { MetabolicEquationVariant } from "../../types/nutrition.type.js";
import { GOAL_PARAMETERS } from "./nutrition-policy.constants.js";

const date = z.iso.date().refine((value) => !value.startsWith("0000-")).nullish();
// Positive measurements are DECIMAL(6,2) in the assessment snapshot.
const measurement = z.number().min(0.01).max(9999.99).nullish();
const answer = z.enum([
  "YES", "NO", "UNKNOWN", "NOT_APPLICABLE",
] satisfies MedicalScreeningAnswer[]).nullish();
const goal = z.custom<NutritionGoal>(
  (value) => typeof value === "string" && Object.hasOwn(GOAL_PARAMETERS, value)
);

/** Narrow calculation projection, not an HTTP schema or a full database row. */
export const assessmentInputSchema = z.strictObject({
  revision: z.int32().positive(),
  questionnaireVersion: z.string().max(20).regex(/^[A-Za-z0-9][A-Za-z0-9._+-]*$/).nullish(),
  assessmentDate: date,
  dateOfBirthAtAssessment: date,
  ageAtAssessment: z.int32().nonnegative().nullish(),
  biologicalSex: z.enum([
    "MALE", "FEMALE", "INTERSEX", "NOT_SPECIFIED",
  ] satisfies BiologicalSex[]).nullish(),
  equationVariant: z.enum(["MALE", "FEMALE"] satisfies MetabolicEquationVariant[]).nullish(),
  asianBmiScreeningApplicable: z.boolean().nullish(),
  heightCm: measurement,
  weightKg: measurement,
  waistCm: measurement,
  hipCm: measurement,
  neckCm: measurement,
  bodyFatPercentage: z.number().min(0).max(100).nullish(),
  muscleMassKg: z.number().min(0).max(9999.99).nullish(),
  activityLevel: z.custom<ActivityLevel>(
    (value) => typeof value === "string" && Object.hasOwn(ACTIVITY_MULTIPLIERS, value)
  ).nullish(),
  resistanceTraining: z.boolean().nullish(),
  exerciseDaysPerWeek: z.int32().min(0).max(7).nullish(),
  exerciseMinutes: z.int32().nonnegative().nullish(),
  averageDailySteps: z.int32().nonnegative().nullish(),
  primaryGoal: goal.nullish(),
  secondaryGoals: z.array(goal).readonly().nullish(),
  targetWeightKg: measurement,
  targetDate: date,
  hasMedicalConditions: answer,
  takesMedication: answer,
  hasFoodAllergies: answer,
  isPregnant: answer,
  isBreastfeeding: answer,
  eatingDisorderHistory: answer,
  unexplainedWeightChange: answer,
  recentWeightChangeKg: z.number().min(0).max(9999.99).nullish(),
  recentWeightChangeType: z.enum([
    "STABLE", "INTENTIONAL_LOSS", "UNINTENTIONAL_LOSS", "INTENTIONAL_GAIN",
    "UNINTENTIONAL_GAIN", "UNKNOWN",
  ] satisfies RecentWeightChangeType[]).nullish(),
  weightChangePeriodDays: z.int32().positive().nullish(),
});

type Input = z.infer<typeof assessmentInputSchema>;
type ValidatedAssessment = {
  assessment: Readonly<Input>;
  invalidFields: Set<keyof Input>;
  overflow: boolean;
};

const isField = (key: PropertyKey): key is keyof Input =>
  Object.hasOwn(assessmentInputSchema.shape, key);

// Keep valid answers available to the safety rules even when another input is invalid.
export const validateAssessmentInput = (input: Readonly<Input>): ValidatedAssessment => {
  const result = assessmentInputSchema.safeParse(input);
  const invalidFields = new Set<keyof Input>();
  let overflow = false;
  if (result.success) return { assessment: result.data, invalidFields, overflow };

  const valid = { ...input };
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (!isField(field) || field === "revision") {
      // There is no persistable result without a positive revision. Never accept
      // extra fields such as eligibilityStatus, calorie targets or medical notes.
      throw new RangeError("Expected an assessment projection with a positive revision");
    }
    if (issue.code === "too_big" && issue.maximum === 9999.99) overflow = true;
    invalidFields.add(field);
    delete valid[field];
  }
  return { assessment: assessmentInputSchema.parse(valid), invalidFields, overflow };
};
