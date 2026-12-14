import { calculateTargetCalories } from "../../calculations/nutrition/calories.js";
import { calculateMacronutrients, compareAdultAmdr } from "../../calculations/nutrition/macros.js";
import { positive } from "../../calculations/nutrition/numeric.js";
import { ACTIVITY_MULTIPLIERS } from "../../constants/activity.constants.js";
import type { ActivityLevel } from "../../generated/prisma/enums.js";
import type { MacronutrientCalculationResult } from "../../types/nutrition.type.js";
import type {
  EligibilityEvaluation,
  EnergySuitability,
  RecommendationFields,
  RecommendationParameters,
} from "../../types/nutrition-assessment.type.js";
import {
  FAT_ALLOCATION_PERCENTAGE,
  GOAL_PARAMETERS,
  REVIEWED_ENERGY_BOUNDS,
  type ReviewedEnergyBounds,
} from "./nutrition-policy.constants.js";
import type { NutritionWarning } from "./warning-codes.js";

export const selectActivityMultiplier = (level: ActivityLevel | null | undefined): number | null =>
  level && Object.hasOwn(ACTIVITY_MULTIPLIERS, level) ? ACTIVITY_MULTIPLIERS[level] : null;

export const selectRecommendationParameters = (
  evaluation: EligibilityEvaluation
): RecommendationParameters | null => {
  if (evaluation.eligibility.eligibilityStatus !== "ELIGIBLE") return null;
  const { primaryGoal, weightKg } = evaluation.assessment;
  if (!primaryGoal || !weightKg) throw new Error("Eligible assessment lacks recommendation inputs");

  return {
    primaryGoal,
    ...GOAL_PARAMETERS[primaryGoal],
    proteinReferenceWeightKg: weightKg,
    proteinReferenceWeightType: "CURRENT_WEIGHT",
    fatAllocationPercentage: FAT_ALLOCATION_PERCENTAGE,
  };
};

export const compareEnergyBounds = (
  targetCalories: number,
  bounds: ReviewedEnergyBounds | null
): EnergySuitability => {
  positive(targetCalories, "targetCalories");
  if (bounds === null) return "UNASSESSED";
  positive(bounds.minKcalPerDay, "minKcalPerDay");
  positive(bounds.maxKcalPerDay, "maxKcalPerDay");
  if (bounds.minKcalPerDay > bounds.maxKcalPerDay) throw new RangeError("Invalid energy bounds");
  return targetCalories < bounds.minKcalPerDay || targetCalories > bounds.maxKcalPerDay
    ? "OUTSIDE" : "WITHIN";
};

export type RecommendationOutcome =
  | { energySuitability: EnergySuitability; warning: NutritionWarning; parameters: null; fields: null }
  | { energySuitability: "WITHIN"; warning: null; parameters: RecommendationParameters; fields: RecommendationFields };

/** Only release a candidate once every calculation and suitability check succeeds. */
export const evaluateRecommendation = (
  evaluation: EligibilityEvaluation,
  tdee: number,
  bounds: ReviewedEnergyBounds | null = REVIEWED_ENERGY_BOUNDS
): RecommendationOutcome | null => {
  const parameters = selectRecommendationParameters(evaluation);
  if (!parameters) return null;
  const {
    calorieAdjustmentPercent, proteinReferenceWeightKg, proteinReferenceWeightType,
    proteinFactor, fatAllocationPercentage,
  } = parameters;
  const { targetCalories, calorieAdjustment } = calculateTargetCalories(tdee, calorieAdjustmentPercent);
  const energySuitability = compareEnergyBounds(targetCalories, bounds);
  const withhold = (warning: NutritionWarning): RecommendationOutcome => ({
    warning, energySuitability, parameters: null, fields: null,
  });
  if (energySuitability === "UNASSESSED") return withhold("ENERGY_SUITABILITY_UNASSESSED");
  if (energySuitability === "OUTSIDE") return withhold("ENERGY_TARGET_REVIEW_REQUIRED");

  let macros: MacronutrientCalculationResult;
  try {
    macros = calculateMacronutrients({
      targetCalories, proteinReferenceWeightKg, proteinFactor, fatPercentage: fatAllocationPercentage,
    });
  } catch (error) {
    // Stage 4 exposes RangeError without a code. Only translate its known balance error.
    if (error instanceof RangeError && error.message === "Protein and fat exceed the available calories") {
      return withhold("NEGATIVE_CARBOHYDRATE_BALANCE");
    }
    throw error;
  }
  const comparison = compareAdultAmdr(macros);
  if (Object.values(comparison).some((position) => position !== "WITHIN")) {
    return withhold("MACRONUTRIENT_DISTRIBUTION_REVIEW_REQUIRED");
  }

  return {
    warning: null,
    energySuitability,
    parameters,
    fields: {
      targetCalories,
      calorieAdjustment,
      calorieAdjustmentPercent,
      proteinReferenceWeightKg,
      proteinReferenceWeightType,
      proteinFactor,
      proteinGrams: macros.proteinGrams,
      fatGrams: macros.fatGrams,
      carbohydrateGrams: macros.carbohydrateGrams,
      proteinPercentage: macros.proteinPercentage,
      fatPercentage: macros.fatPercentage,
      carbohydratePercentage: macros.carbohydratePercentage,
    },
  };
};
