import { positive } from "./numeric.js";

/** kcal/day. The supplied multiplier already accounts for activity. */
export const calculateTdee = (
  restingEnergyExpenditure: number,
  activityMultiplier: number
): number => {
  positive(restingEnergyExpenditure, "restingEnergyExpenditure");
  positive(activityMultiplier, "activityMultiplier");
  return positive(restingEnergyExpenditure * activityMultiplier, "TDEE");
};
