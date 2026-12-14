import type { NutritionGoal } from "../../generated/prisma/enums.js";
import { ADULT_BMI_THRESHOLDS } from "../../constants/nutrition.constants.js";

export const CALCULATION_VERSION = "1.0.2-draft";
export const POLICY_VERSION = "1.0.1-draft";
export const ELIGIBILITY_POLICY_VERSION = "1.0.0-draft";
export const RECOMMENDATION_POLICY_VERSION = POLICY_VERSION;
export const ACTIVITY_FACTOR_POLICY = "POSHAK_PAL_V1";

export const FORMULA_IDENTIFIERS = Object.freeze({
  age: "calculateAge",
  bmi: "calculateBmi",
  bmiClassification: "WHO_ADULT_INTERNATIONAL",
  asianBmiActionPoint: "getAsianBmiActionPoint",
  waistHipRatio: "calculateWaistHipRatio",
  waistHeightRatio: "calculateWaistHeightRatio",
  bmr: "MIFFLIN_ST_JEOR",
  tdee: "calculateTdee",
  calories: "calculateTargetCalories",
  macronutrients: "calculateMacronutrients",
  distribution: "compareAdultAmdr",
});

// Provisional product scope and review triggers, not clinical contraindications.
export const ADULT_SCOPE = Object.freeze({
  minAge: 19,
  maxAge: 78,
  minBmi: ADULT_BMI_THRESHOLDS.normalWeight,
  obesityBmi: ADULT_BMI_THRESHOLDS.obesityClass1,
});

const parameters = (calorieAdjustmentPercent: number, proteinFactor: number) =>
  Object.freeze({ calorieAdjustmentPercent, proteinFactor });

export const GOAL_PARAMETERS = Object.freeze({
  WEIGHT_LOSS: parameters(-10, 1.2),
  FAT_LOSS: parameters(-10, 1.4),
  WEIGHT_GAIN: parameters(10, 1.2),
  MUSCLE_GAIN: parameters(5, 1.6),
  BODY_RECOMPOSITION: parameters(0, 1.6),
  WEIGHT_MAINTENANCE: parameters(0, 1),
  GENERAL_HEALTH: parameters(0, 1),
  IMPROVE_ENERGY: parameters(0, 1),
  IMPROVE_STAMINA: parameters(0, 1),
  IMPROVE_SLEEP: parameters(0, 1),
  IMPROVE_DIGESTION: parameters(0, 1),
  HEALTHY_AGEING: parameters(0, 1),
  IMPROVE_EATING_HABITS: parameters(0, 1),
} satisfies Record<NutritionGoal, ReturnType<typeof parameters>>);

export const FAT_ALLOCATION_PERCENTAGE = 30;

// No professionally approved energy bounds exist for this draft. This is a
// policy integration point. Missing bounds block recommendations.
export type ReviewedEnergyBounds = Readonly<{ minKcalPerDay: number; maxKcalPerDay: number }>;
export const REVIEWED_ENERGY_BOUNDS: ReviewedEnergyBounds | null = null;
