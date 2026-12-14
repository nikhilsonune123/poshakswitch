import { KCAL_PER_GRAM } from "../../constants/nutrition.constants.js";
import { calculateFatCalories } from "./fat.js";
import { finite, nonNegative, positive, roundoffTolerance } from "./numeric.js";
import { calculateProteinCalories } from "./protein.js";

export const calculateCarbohydrateGrams = (
  targetCalories: number,
  proteinGrams: number,
  fatGrams: number
): number => {
  positive(targetCalories, "targetCalories");
  const remaining = targetCalories
    - calculateProteinCalories(proteinGrams)
    - calculateFatCalories(fatGrams);

  if (remaining < -roundoffTolerance(targetCalories)) {
    throw new RangeError("Protein and fat exceed the available calories");
  }
  // Only a negative floating-point residual at the exact energy boundary is zero.
  return remaining < 0 ? 0 : remaining / KCAL_PER_GRAM.carbohydrate;
};

export const calculateCarbohydrateCalories = (carbohydrateGrams: number): number => {
  nonNegative(carbohydrateGrams, "carbohydrateGrams");
  return finite(carbohydrateGrams * KCAL_PER_GRAM.carbohydrate, "carbohydrateCalories");
};
