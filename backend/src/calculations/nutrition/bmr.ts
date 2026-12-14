import type {
  MetabolicEquationVariant,
  MifflinStJeorInput,
} from "../../types/nutrition.type.js";
import { positive } from "./numeric.js";

const WEIGHT_COEFFICIENT = 10;
const HEIGHT_COEFFICIENT = 6.25;
const AGE_COEFFICIENT = -5;
const INTERCEPTS = Object.freeze({
  MALE: 5,
  FEMALE: -161,
} satisfies Record<MetabolicEquationVariant, number>);

/** Estimates resting energy expenditure (REE) in kcal/day, stored as bmr. */
export const calculateMifflinStJeor = ({
  weightKg,
  heightCm,
  ageYears,
  equationVariant,
}: MifflinStJeorInput): number => {
  positive(weightKg, "weightKg");
  positive(heightCm, "heightCm");
  if (!Number.isSafeInteger(ageYears) || ageYears < 0) {
    throw new RangeError("ageYears must be a nonnegative whole number");
  }
  if (typeof equationVariant !== "string" || !Object.hasOwn(INTERCEPTS, equationVariant)) {
    throw new RangeError("Unsupported Mifflin–St Jeor equation variant");
  }

  const ree = WEIGHT_COEFFICIENT * weightKg + HEIGHT_COEFFICIENT * heightCm
    + AGE_COEFFICIENT * ageYears + INTERCEPTS[equationVariant];
  return positive(ree, "resting energy expenditure");
};
