import { positive } from "./numeric.js";

export const calculateWaistHipRatio = (waistCm: number, hipCm: number): number => {
  positive(waistCm, "waistCm");
  positive(hipCm, "hipCm");
  return positive(waistCm / hipCm, "waistHipRatio");
};

export const calculateWaistHeightRatio = (waistCm: number, heightCm: number): number => {
  positive(waistCm, "waistCm");
  positive(heightCm, "heightCm");
  return positive(waistCm / heightCm, "waistHeightRatio");
};
