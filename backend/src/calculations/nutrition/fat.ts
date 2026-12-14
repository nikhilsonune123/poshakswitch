import { KCAL_PER_GRAM } from "../../constants/nutrition.constants.js";
import { finite, nonNegative, percentage, positive } from "./numeric.js";

export const calculateFatGrams = (targetCalories: number, fatPercentage: number): number => {
  positive(targetCalories, "targetCalories");
  percentage(fatPercentage, "fatPercentage");
  const fatCalories = targetCalories * (fatPercentage / 100);
  return nonNegative(fatCalories / KCAL_PER_GRAM.fat, "fatGrams");
};

export const calculateFatCalories = (fatGrams: number): number => {
  nonNegative(fatGrams, "fatGrams");
  return finite(fatGrams * KCAL_PER_GRAM.fat, "fatCalories");
};
