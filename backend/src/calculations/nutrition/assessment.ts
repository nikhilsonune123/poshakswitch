import { KCAL_PER_GRAM } from "../../constants/nutrition.constants.js";
import { evaluateEligibility, resolveEligibility } from "../../policies/nutrition/eligibility.policy.js";
import {
  ACTIVITY_FACTOR_POLICY,
  CALCULATION_VERSION,
  ELIGIBILITY_POLICY_VERSION,
  FORMULA_IDENTIFIERS,
  POLICY_VERSION,
  RECOMMENDATION_POLICY_VERSION,
} from "../../policies/nutrition/nutrition-policy.constants.js";
import { evaluateRecommendation, selectActivityMultiplier } from "../../policies/nutrition/recommendation.policy.js";
import type { NutritionWarning } from "../../policies/nutrition/warning-codes.js";
import type {
  CalculationMetadata,
  EligibilityEvaluation,
  NutritionAssessmentInput,
  NutritionAssessmentResult,
  WithheldRecommendations,
} from "../../types/nutrition-assessment.type.js";
import { calculateMifflinStJeor } from "./bmr.js";
import { calculateTdee } from "./tdee.js";

const WITHHELD: WithheldRecommendations = Object.freeze({
  targetCalories: null,
  calorieAdjustment: null,
  calorieAdjustmentPercent: null,
  proteinReferenceWeightKg: null,
  proteinReferenceWeightType: null,
  proteinFactor: null,
  proteinGrams: null,
  fatGrams: null,
  carbohydrateGrams: null,
  proteinPercentage: null,
  fatPercentage: null,
  carbohydratePercentage: null,
});

type EnergyEstimate = {
  bmr: number | null;
  activityMultiplier: number | null;
  tdee: number | null;
  warning: NutritionWarning | null;
};

const NO_ENERGY = Object.freeze({ bmr: null, activityMultiplier: null, tdee: null, warning: null });

const estimateEnergy = (evaluation: EligibilityEvaluation): EnergyEstimate => {
  const { assessment, ageAtAssessment, equationVariant, eligibility } = evaluation;
  const { weightKg, heightCm, activityLevel } = assessment;
  // Only these gaps leave the supporting REE estimate unaffected. New safety
  // warnings withhold energy by default, including incomplete medical screening.
  const canEstimate = eligibility.calculationWarnings.every((code) =>
    code === "ACTIVITY_LEVEL_MISSING" || code === "PRIMARY_GOAL_MISSING" ||
    code === "RESISTANCE_TRAINING_CONFIRMATION_REQUIRED"
  );
  if (!canEstimate || !equationVariant || ageAtAssessment === null || !weightKg || !heightCm) {
    return NO_ENERGY;
  }

  let bmr: number;
  try {
    bmr = calculateMifflinStJeor({ weightKg, heightCm, ageYears: ageAtAssessment, equationVariant });
  } catch (error) {
    if (error instanceof RangeError && error.message === "resting energy expenditure must be positive") {
      return { ...NO_ENERGY, warning: "ENERGY_TARGET_REVIEW_REQUIRED" };
    }
    throw error;
  }
  // A smaller estimate would round to zero at the result's four-decimal scale.
  if (bmr < 0.00005) return { ...NO_ENERGY, warning: "CALCULATION_RESULT_INVALID" };
  const activityMultiplier = selectActivityMultiplier(activityLevel);
  const tdee = activityMultiplier === null ? null : calculateTdee(bmr, activityMultiplier);
  return { bmr, activityMultiplier, tdee, warning: null };
};

export const calculateNutritionAssessment = (
  input: NutritionAssessmentInput
): NutritionAssessmentResult => {
  const evaluation = evaluateEligibility(input);
  const { assessment, ageAtAssessment, screening } = evaluation;
  const energy = estimateEnergy(evaluation);
  const candidate = energy.tdee === null ? null : evaluateRecommendation(evaluation, energy.tdee);
  const warning = energy.warning ?? candidate?.warning;
  const eligibility = warning
    ? resolveEligibility({
        ...evaluation.eligibility,
        calculationWarnings: [...evaluation.eligibility.calculationWarnings, warning],
      })
    : evaluation.eligibility;

  // For a zero-adjustment goal the candidate target equals TDEE.
  const { bmr, activityMultiplier, tdee } =
    warning === "NEGATIVE_CARBOHYDRATE_BALANCE" || warning === "ENERGY_TARGET_REVIEW_REQUIRED" ||
    warning === "ENERGY_SUITABILITY_UNASSESSED" ? NO_ENERGY : energy;
  const calculationMetadata: CalculationMetadata = {
    calculationVersion: CALCULATION_VERSION,
    eligibilityPolicyVersion: ELIGIBILITY_POLICY_VERSION,
    recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION,
    activityFactorPolicy: ACTIVITY_FACTOR_POLICY,
    formulas: FORMULA_IDENTIFIERS,
    equationVariant: bmr === null ? null : evaluation.equationVariant,
    asianBmiScreeningApplicable: assessment.asianBmiScreeningApplicable === true,
    activityMultiplier,
    kcalPerGram: KCAL_PER_GRAM,
    inputs: {
      assessmentDate: assessment.assessmentDate ?? null,
      questionnaireVersion: assessment.questionnaireVersion ?? null,
      ageAtAssessment,
      heightCm: assessment.heightCm ?? null,
      weightKg: assessment.weightKg ?? null,
      waistCm: assessment.waistCm ?? null,
      hipCm: assessment.hipCm ?? null,
      activityLevel: assessment.activityLevel ?? null,
    },
    eligibility,
    energySuitability: candidate?.energySuitability ?? null,
    recommendation: eligibility.eligibilityStatus === "ELIGIBLE" ? candidate?.parameters ?? null : null,
  };
  const result = {
    ...screening,
    bmr,
    bmrMethod: bmr === null ? null : FORMULA_IDENTIFIERS.bmr,
    activityMultiplier,
    tdee,
    fiberGrams: null,
    waterRequirementLitres: null,
    assessmentRevision: assessment.revision,
    calculationVersion: CALCULATION_VERSION,
    policyVersion: POLICY_VERSION,
    calculationWarnings: eligibility.calculationWarnings,
    calculationMetadata,
  };

  if (eligibility.eligibilityStatus !== "ELIGIBLE") {
    return { ...result, eligibilityStatus: eligibility.eligibilityStatus, ...WITHHELD };
  }
  if (!candidate?.fields) throw new Error("Eligible assessment lacks a complete calculation");
  return { ...result, eligibilityStatus: "ELIGIBLE", ...candidate.fields };
};
