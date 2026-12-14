import {
  ADULT_BMI_THRESHOLDS,
  ASIAN_BMI_ACTION_POINTS,
} from "../../constants/nutrition.constants.js";
import type { BmiCategory } from "../../generated/prisma/enums.js";
import { positive } from "./numeric.js";

const CENTIMETRES_PER_METRE = 100;

/** BMI in kg/m² is a screening measurement, not a diagnosis. */
export const calculateBmi = (weightKg: number, heightCm: number): number => {
  positive(weightKg, "weightKg");
  positive(heightCm, "heightCm");

  // For DECIMAL(6,2) inputs, kg / m² = (hundredths of kg × 10⁶) / (hundredths of cm)².
  // Both integers are exact before division, so exact integer and half-integer
  // cutoffs stay exact. Never quantize higher-precision callers or the BMI.
  const weight = Math.round(weightKg * 100);
  const height = Math.round(heightCm * 100);
  const numerator = weight * 1_000_000;
  const denominator = height * height;
  if (weight / 100 === weightKg && height / 100 === heightCm &&
      Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) {
    return numerator / denominator;
  }

  const heightMetres = heightCm / CENTIMETRES_PER_METRE;
  const area = positive(heightMetres ** 2, "squared height");
  return positive(weightKg / area, "BMI");
};

/** The caller determines adult applicability and supplies the unrounded BMI. */
export const classifyAdultBmi = (bmi: number): BmiCategory => {
  positive(bmi, "BMI");
  if (bmi < ADULT_BMI_THRESHOLDS.normalWeight) return "UNDERWEIGHT";
  if (bmi < ADULT_BMI_THRESHOLDS.overweight) return "NORMAL_WEIGHT";
  if (bmi < ADULT_BMI_THRESHOLDS.obesityClass1) return "OVERWEIGHT";
  if (bmi < ADULT_BMI_THRESHOLDS.obesityClass2) return "OBESITY_CLASS_1";
  if (bmi < ADULT_BMI_THRESHOLDS.obesityClass3) return "OBESITY_CLASS_2";
  return "OBESITY_CLASS_3";
};

type AsianBmiActionPoint = (typeof ASIAN_BMI_ACTION_POINTS)[number];

export const getAsianBmiActionPoint = (bmi: number): AsianBmiActionPoint | null => {
  positive(bmi, "BMI");
  const [lower, higher] = ASIAN_BMI_ACTION_POINTS;
  if (bmi >= higher) return higher;
  if (bmi >= lower) return lower;
  return null;
};
