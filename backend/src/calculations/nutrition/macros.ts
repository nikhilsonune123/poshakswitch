import { ADULT_AMDR } from "../../constants/nutrition.constants.js";
import type {
  AmdrComparison,
  MacronutrientCalculationInput,
  MacronutrientCalculationResult,
  MacronutrientDistribution,
  MacronutrientEnergy,
  MacronutrientGrams,
  RangeComparison,
} from "../../types/nutrition.type.js";
import { calculateCarbohydrateCalories, calculateCarbohydrateGrams } from "./carbohydrates.js";
import { calculateFatCalories, calculateFatGrams } from "./fat.js";
import { finite, nonNegative, percentage, positive, roundoffTolerance } from "./numeric.js";
import { calculateProteinCalories, calculateProteinGrams } from "./protein.js";

export const calculateMacroCalories = (grams: MacronutrientGrams): MacronutrientEnergy => {
  const proteinCalories = calculateProteinCalories(grams.proteinGrams);
  const fatCalories = calculateFatCalories(grams.fatGrams);
  const carbohydrateCalories = calculateCarbohydrateCalories(grams.carbohydrateGrams);
  const totalMacroCalories = finite(
    proteinCalories + fatCalories + carbohydrateCalories,
    "totalMacroCalories"
  );
  return { proteinCalories, fatCalories, carbohydrateCalories, totalMacroCalories };
};

export const calculateEnergyPercentage = (
  nutrientCalories: number,
  totalMacroCalories: number
): number => {
  nonNegative(nutrientCalories, "nutrientCalories");
  positive(totalMacroCalories, "totalMacroCalories");
  if (nutrientCalories > totalMacroCalories) {
    throw new RangeError("Nutrient calories cannot exceed total macronutrient calories");
  }
  return (nutrientCalories / totalMacroCalories) * 100;
};

const validateDistribution = (distribution: MacronutrientDistribution): void => {
  const total = percentage(distribution.proteinPercentage, "proteinPercentage")
    + percentage(distribution.fatPercentage, "fatPercentage")
    + percentage(distribution.carbohydratePercentage, "carbohydratePercentage");
  if (Math.abs(total - 100) > roundoffTolerance(100)) {
    throw new RangeError("Macronutrient percentages must sum to 100");
  }
};

export const calculateMacronutrients = ({
  targetCalories,
  proteinReferenceWeightKg,
  proteinFactor,
  fatPercentage,
}: MacronutrientCalculationInput): MacronutrientCalculationResult => {
  const proteinGrams = calculateProteinGrams(proteinReferenceWeightKg, proteinFactor);
  const fatGrams = calculateFatGrams(targetCalories, fatPercentage);
  const carbohydrateGrams = calculateCarbohydrateGrams(targetCalories, proteinGrams, fatGrams);
  const grams = { proteinGrams, fatGrams, carbohydrateGrams };
  const energy = calculateMacroCalories(grams);
  const total = energy.totalMacroCalories;
  if (Math.abs(total - targetCalories) > roundoffTolerance(targetCalories)) {
    throw new RangeError("Macronutrient energy does not match the target");
  }

  const distribution = {
    proteinPercentage: calculateEnergyPercentage(energy.proteinCalories, total),
    fatPercentage: calculateEnergyPercentage(energy.fatCalories, total),
    carbohydratePercentage: calculateEnergyPercentage(energy.carbohydrateCalories, total),
  };
  validateDistribution(distribution);
  return { ...grams, ...energy, ...distribution };
};

const compareRange = (
  value: number,
  range: { readonly min: number; readonly max: number }
): RangeComparison => {
  // A calculated boundary share can differ from its exact value by a few ulps.
  if (range.min - value > roundoffTolerance(range.min)) return "BELOW";
  if (value - range.max > roundoffTolerance(range.max)) return "ABOVE";
  return "WITHIN";
};

/** Compares energy shares to inclusive reference intervals, without assessing eligibility. */
export const compareAdultAmdr = (distribution: MacronutrientDistribution): AmdrComparison => {
  validateDistribution(distribution);
  return {
    protein: compareRange(distribution.proteinPercentage, ADULT_AMDR.protein),
    fat: compareRange(distribution.fatPercentage, ADULT_AMDR.fat),
    carbohydrate: compareRange(distribution.carbohydratePercentage, ADULT_AMDR.carbohydrate),
  };
};
