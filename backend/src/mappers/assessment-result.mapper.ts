import { z } from "zod";

import type { Prisma } from "../generated/prisma/client.js";
import type { AssessmentDetail } from "../repository/nutrition-assessment.repository.js";
import type { NutritionAssessmentResult } from "../types/nutrition-assessment.type.js";
import { decimalNumber, resultDecimal } from "../utils/assessment-decimal.js";

export const toStoredResult = (result: NutritionAssessmentResult, calculatedAt: Date) => {
  if (result.eligibilityStatus !== "ELIGIBLE" && result.calculationMetadata.recommendation !== null) {
    throw new Error("Unexpected recommendation metadata for withheld result");
  }
  return {
    bmi: resultDecimal(result.bmi, 6, 3),
    bmiCategory: result.bmiCategory,
    asianBmiActionPoint: resultDecimal(result.asianBmiActionPoint, 4, 1),
    bmr: resultDecimal(result.bmr, 10, 4),
    bmrMethod: result.bmrMethod,
    activityMultiplier: resultDecimal(result.activityMultiplier, 4, 2),
    tdee: resultDecimal(result.tdee, 10, 4),
    targetCalories: resultDecimal(result.targetCalories, 10, 4),
    calorieAdjustment: resultDecimal(result.calorieAdjustment, 10, 4, "signed"),
    calorieAdjustmentPercent: resultDecimal(result.calorieAdjustmentPercent, 6, 2, "signed"),
    proteinReferenceWeightKg: resultDecimal(result.proteinReferenceWeightKg, 6, 2),
    proteinReferenceWeightType: result.proteinReferenceWeightType,
    proteinFactor: resultDecimal(result.proteinFactor, 5, 3),
    proteinGrams: resultDecimal(result.proteinGrams, 10, 4, "nonnegative"),
    fatGrams: resultDecimal(result.fatGrams, 10, 4, "nonnegative"),
    carbohydrateGrams: resultDecimal(result.carbohydrateGrams, 10, 4, "nonnegative"),
    proteinPercentage: resultDecimal(result.proteinPercentage, 7, 4, "percentage"),
    fatPercentage: resultDecimal(result.fatPercentage, 7, 4, "percentage"),
    carbohydratePercentage: resultDecimal(result.carbohydratePercentage, 7, 4, "percentage"),
    waistHipRatio: resultDecimal(result.waistHipRatio, 8, 4),
    waistHeightRatio: resultDecimal(result.waistHeightRatio, 8, 4),
    fiberGrams: null,
    waterRequirementLitres: null,
    eligibilityStatus: result.eligibilityStatus,
    calculationWarnings: result.calculationWarnings,
    calculationVersion: result.calculationVersion,
    policyVersion: result.policyVersion,
    assessmentRevision: result.assessmentRevision,
    calculationMetadata: result.calculationMetadata,
    calculatedAt,
  } satisfies Prisma.AssessmentResultCreateWithoutAssessmentInput;
};

// Expose method identifiers and actionable findings. Never forward the stored
// input snapshot, candidate parameters, or arbitrary future JSON properties.
const publicMetadata = z.object({
  calculationVersion: z.string(),
  eligibilityPolicyVersion: z.string(),
  recommendationPolicyVersion: z.string(),
  activityFactorPolicy: z.string(),
  equationVariant: z.enum(["MALE", "FEMALE"]).nullable(),
  asianBmiScreeningApplicable: z.boolean(),
  energySuitability: z.enum(["UNASSESSED", "WITHIN", "OUTSIDE"]).nullable(),
  formulas: z.object({
    age: z.string(), bmi: z.string(), bmiClassification: z.string(), asianBmiActionPoint: z.string(),
    waistHipRatio: z.string(), waistHeightRatio: z.string(), bmr: z.string(), tdee: z.string(),
    calories: z.string(), macronutrients: z.string(), distribution: z.string(),
  }),
  kcalPerGram: z.object({ protein: z.number(), fat: z.number(), carbohydrate: z.number() }),
  eligibility: z.object({
    missingFields: z.array(z.string()),
    invalidFields: z.array(z.string()),
    reviewReasons: z.array(z.string()),
    screeningGaps: z.record(z.string(), z.enum(["ABSENT", "NULL", "UNKNOWN", "INVALID_NOT_APPLICABLE"])),
  }),
});

export const toResultResponse = (result: NonNullable<AssessmentDetail["result"]>) => {
  const metadata = publicMetadata.safeParse(result.calculationMetadata);
  return {
    ...result,
    bmi: decimalNumber(result.bmi),
    asianBmiActionPoint: decimalNumber(result.asianBmiActionPoint),
    bmr: decimalNumber(result.bmr),
    activityMultiplier: decimalNumber(result.activityMultiplier),
    tdee: decimalNumber(result.tdee),
    targetCalories: decimalNumber(result.targetCalories),
    calorieAdjustment: decimalNumber(result.calorieAdjustment),
    calorieAdjustmentPercent: decimalNumber(result.calorieAdjustmentPercent),
    proteinReferenceWeightKg: decimalNumber(result.proteinReferenceWeightKg),
    proteinFactor: decimalNumber(result.proteinFactor),
    proteinGrams: decimalNumber(result.proteinGrams),
    fatGrams: decimalNumber(result.fatGrams),
    carbohydrateGrams: decimalNumber(result.carbohydrateGrams),
    proteinPercentage: decimalNumber(result.proteinPercentage),
    fatPercentage: decimalNumber(result.fatPercentage),
    carbohydratePercentage: decimalNumber(result.carbohydratePercentage),
    waistHipRatio: decimalNumber(result.waistHipRatio),
    waistHeightRatio: decimalNumber(result.waistHeightRatio),
    fiberGrams: decimalNumber(result.fiberGrams),
    waterRequirementLitres: decimalNumber(result.waterRequirementLitres),
    calculatedAt: result.calculatedAt.toISOString(),
    calculationMetadata: metadata.success ? metadata.data : null,
  };
};
