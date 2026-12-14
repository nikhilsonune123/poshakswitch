import type { CalorieCalculationResult } from "../../types/nutrition.type.js";
import { finite, positive } from "./numeric.js";

/** Signed percentage points (e.g. -10 for a 10% reduction), energy in kcal/day. */
export const calculateTargetCalories = (
  tdee: number,
  adjustmentPercent: number
): CalorieCalculationResult => {
  positive(tdee, "TDEE");
  finite(adjustmentPercent, "adjustmentPercent");
  const targetCalories = positive(tdee * (1 + adjustmentPercent / 100), "targetCalories");

  return {
    tdee,
    targetCalories,
    calorieAdjustment: targetCalories - tdee,
    calorieAdjustmentPercent: adjustmentPercent,
  };
};
