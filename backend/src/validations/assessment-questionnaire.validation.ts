import { z } from "zod";

import {
  ActivityLevel,
  DietaryPreference,
  MedicalScreeningAnswer,
  NutritionGoal,
  RecentWeightChangeType,
} from "../generated/prisma/enums.js";
import { databaseText as text } from "./shared.validation.js";

export const QUESTIONNAIRE_VERSION = "1.0.0";

// The shared validation middleware returns issue messages to the caller.
// Keep unrecognized (potentially sensitive) user-supplied keys out of them.
export const questionnaireObject = <T extends z.ZodRawShape>(fields: T) =>
  z.strictObject(fields, {
    error: (issue) => issue.code === "unrecognized_keys" ? "Unexpected field" : undefined,
  });

const labels = z.array(text(80)).max(12);
const note = text(500);
const section = <T extends z.ZodRawShape>(fields: T) =>
  questionnaireObject(fields).partial().refine(
    (data) => Object.keys(data).length > 0,
    "Provide section fields or null to clear the section"
  ).nullish();

// Sections are versioned with the assessment, and replaced as a whole on PATCH.
export const detailFields = {
  lifestyleDetails: section({
    sleepQuality: text(80),
    stressLevel: text(80),
    smokingStatus: text(80),
    alcoholFrequency: text(80),
    energyLevels: text(80),
    digestionIssues: labels,
    dailyRoutine: note,
  }),
  activityDetails: section({
    exerciseTypes: labels,
    exerciseIntensity: text(80),
    commuteType: text(80),
    exerciseNotes: note,
  }),
  medicalDetails: section({
    reportedConditions: labels,
    medications: labels,
    foodAllergies: labels,
    foodIntolerances: labels,
    relevantHistory: note,
  }),
  dietaryDetails: section({
    mealTimings: labels,
    preferredCuisines: labels,
    foodPreferences: labels,
    dietaryRestrictions: labels,
    cookingAvailable: z.boolean(),
    eatingOutsideFrequency: text(80),
    officeCafeteriaAvailable: z.boolean(),
  }),
  goalDetails: section({
    motivation: note,
    lifestyleConstraints: labels,
    dietaryChallenges: labels,
    userDefinedGoals: labels,
  }),
};

const date = z.iso.date().refine((value) => !value.startsWith("0000-"), "Invalid date").nullish();
const decimal = (min: number, max: number) => z.number().min(min).max(max)
  .refine((value) => Number(value.toFixed(2)) === value, "Use at most two decimal places")
  .nullish();
const measurement = decimal(0.01, 9999.99);
const count = z.int32().nonnegative().nullish();
const goal = z.enum(NutritionGoal);
const answer = z.enum(MedicalScreeningAnswer).nullish();

export const screeningFields = {
  hasMedicalConditions: answer,
  takesMedication: answer,
  hasFoodAllergies: answer,
  isPregnant: answer,
  isBreastfeeding: answer,
  eatingDisorderHistory: answer,
  unexplainedWeightChange: answer,
};

export const questionnaireSchema = questionnaireObject({
  heightCm: measurement,
  weightKg: measurement,
  waistCm: measurement,
  hipCm: measurement,
  neckCm: measurement,
  bodyFatPercentage: decimal(0, 100),
  muscleMassKg: decimal(0, 9999.99),
  measurementDate: date,
  recentWeightChangeKg: decimal(0, 9999.99),
  recentWeightChangeType: z.enum(RecentWeightChangeType).nullish(),
  weightChangePeriodDays: z.int32().positive().nullish(),
  activityLevel: z.enum(ActivityLevel).nullish(),
  averageDailySteps: count,
  exerciseDaysPerWeek: z.int32().min(0).max(7).nullish(),
  exerciseMinutes: count,
  resistanceTraining: z.boolean().nullish(),
  sittingHoursPerDay: decimal(0, 24),
  averageSleepHours: decimal(0, 24),
  waterIntakeLitres: decimal(0, 999.99),
  primaryGoal: goal.nullish(),
  secondaryGoals: z.array(goal).max(goal.options.length)
    .refine((goals) => new Set(goals).size === goals.length, "Duplicate secondary goals")
    .optional(),
  targetWeightKg: measurement,
  targetDate: date,
  ...screeningFields,
  dietaryPreference: z.enum(DietaryPreference).nullish(),
  mealsPerDay: count,
  snacksPerDay: count,
  ...detailFields,
});
