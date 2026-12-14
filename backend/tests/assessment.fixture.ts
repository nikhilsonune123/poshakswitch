import assert from "node:assert/strict";
import type { NutritionAssessmentInput, NutritionAssessmentResult } from "../src/types/nutrition-assessment.type.js";

export const referenceAssessment = Object.freeze({
  revision: 3,
  questionnaireVersion: "1.0.0",
  assessmentDate: "2026-05-15",
  dateOfBirthAtAssessment: "1998-05-15",
  biologicalSex: "MALE",
  equationVariant: "MALE",
  asianBmiScreeningApplicable: true,
  heightCm: 165.1,
  weightKg: 65,
  activityLevel: "LIGHTLY_ACTIVE",
  primaryGoal: "WEIGHT_LOSS",
  targetWeightKg: 62,
  hasMedicalConditions: "NO",
  takesMedication: "NO",
  hasFoodAllergies: "NO",
  isPregnant: "NO",
  isBreastfeeding: "NO",
  eatingDisorderHistory: "NO",
  unexplainedWeightChange: "NO",
} satisfies NutritionAssessmentInput);

export const recommendationFields = [
  "targetCalories", "calorieAdjustment", "calorieAdjustmentPercent",
  "proteinReferenceWeightKg", "proteinReferenceWeightType", "proteinFactor",
  "proteinGrams", "fatGrams", "carbohydrateGrams",
  "proteinPercentage", "fatPercentage", "carbohydratePercentage",
  "fiberGrams", "waterRequirementLitres",
] as const satisfies readonly (keyof NutritionAssessmentResult)[];

export const assertWithheld = (result: NutritionAssessmentResult): void => {
  assert.notEqual(result.eligibilityStatus, "ELIGIBLE");
  for (const field of recommendationFields) assert.equal(result[field], null, field);
  assert.equal(result.calculationMetadata.recommendation, null);
  const metadata = JSON.stringify(result.calculationMetadata);
  for (const key of [...recommendationFields, "fatAllocationPercentage", "primaryGoal", "totalMacroCalories"]) {
    assert.ok(!metadata.includes(`"${key}":`), `Withheld metadata contains ${key}`);
  }
};
