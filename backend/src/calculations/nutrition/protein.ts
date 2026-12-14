import { KCAL_PER_GRAM } from "../../constants/nutrition.constants.js";
import { finite, nonNegative, positive } from "./numeric.js";

/** Caller supplies the reference weight (kg) and factor (g/kg/day). */
export const calculateProteinGrams = (
  referenceWeightKg: number,
  proteinFactor: number
): number => {
  positive(referenceWeightKg, "referenceWeightKg");
  positive(proteinFactor, "proteinFactor");
  return positive(referenceWeightKg * proteinFactor, "proteinGrams");
};

export const calculateProteinCalories = (proteinGrams: number): number => {
  nonNegative(proteinGrams, "proteinGrams");
  return finite(proteinGrams * KCAL_PER_GRAM.protein, "proteinCalories");
};
