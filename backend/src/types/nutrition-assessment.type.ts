import type { z } from "zod";
import type {
  AssessmentEligibility,
  BmiCategory,
  MedicalScreeningAnswer,
  NutritionGoal,
} from "../generated/prisma/enums.js";
import type { assessmentInputSchema } from "../policies/nutrition/assessment-input.js";
import type { FORMULA_IDENTIFIERS } from "../policies/nutrition/nutrition-policy.constants.js";
import type { NutritionWarning } from "../policies/nutrition/warning-codes.js";
import type { MacronutrientDistribution, MacronutrientGrams, MetabolicEquationVariant } from "./nutrition.type.js";

export type NutritionAssessmentInput = Readonly<z.infer<typeof assessmentInputSchema>>;
export type AssessmentField = keyof NutritionAssessmentInput;
export type ScreeningField = {
  [K in AssessmentField]-?: NonNullable<NutritionAssessmentInput[K]> extends MedicalScreeningAnswer ? K : never;
}[AssessmentField];

export type EligibilityResult = {
  eligibilityStatus: AssessmentEligibility;
  calculationWarnings: NutritionWarning[];
  missingFields: AssessmentField[];
  invalidFields: AssessmentField[];
  screeningGaps: Partial<Record<ScreeningField, "ABSENT" | "NULL" | "UNKNOWN" | "INVALID_NOT_APPLICABLE">>;
  reviewReasons: NutritionWarning[];
  eligibilityPolicyVersion: string;
};

export type ScreeningMetrics = {
  bmi: number | null;
  bmiCategory: BmiCategory | null;
  asianBmiActionPoint: number | null;
  waistHipRatio: number | null;
  waistHeightRatio: number | null;
};

export type EligibilityEvaluation = {
  assessment: NutritionAssessmentInput;
  ageAtAssessment: number | null;
  equationVariant: MetabolicEquationVariant | null;
  eligibility: EligibilityResult;
  screening: ScreeningMetrics;
};

export type RecommendationParameters = {
  primaryGoal: NutritionGoal;
  calorieAdjustmentPercent: number;
  proteinReferenceWeightKg: number;
  proteinReferenceWeightType: "CURRENT_WEIGHT";
  proteinFactor: number;
  fatAllocationPercentage: number;
};

export type RecommendationFields = MacronutrientGrams & MacronutrientDistribution &
  Omit<RecommendationParameters, "primaryGoal" | "fatAllocationPercentage"> & {
    targetCalories: number;
    calorieAdjustment: number;
  };

export type WithheldRecommendations = { [K in keyof RecommendationFields]: null };

export type EnergySuitability = "UNASSESSED" | "OUTSIDE" | "WITHIN";

export type CalculationMetadata = {
  calculationVersion: string;
  eligibilityPolicyVersion: string;
  recommendationPolicyVersion: string;
  activityFactorPolicy: string;
  formulas: typeof FORMULA_IDENTIFIERS;
  equationVariant: MetabolicEquationVariant | null;
  asianBmiScreeningApplicable: boolean;
  activityMultiplier: number | null;
  kcalPerGram: { protein: number; fat: number; carbohydrate: number };
  inputs: {
    assessmentDate: string | null;
    questionnaireVersion: string | null;
    ageAtAssessment: number | null;
    heightCm: number | null;
    weightKg: number | null;
    waistCm: number | null;
    hipCm: number | null;
    activityLevel: NonNullable<NutritionAssessmentInput["activityLevel"]> | null;
  };
  eligibility: EligibilityResult;
  energySuitability: EnergySuitability | null;
  recommendation: RecommendationParameters | null;
};

/** Stage 6 supplies identity and timestamps and converts numbers at the persistence boundary. */
export type NutritionAssessmentResult = ScreeningMetrics & {
  bmr: number | null;
  bmrMethod: "MIFFLIN_ST_JEOR" | null;
  activityMultiplier: number | null;
  tdee: number | null;
  fiberGrams: null;
  waterRequirementLitres: null;
  calculationWarnings: NutritionWarning[];
  assessmentRevision: number;
  calculationVersion: string;
  policyVersion: string;
  calculationMetadata: CalculationMetadata;
} & (
  | ({ eligibilityStatus: "ELIGIBLE" } & RecommendationFields)
  | ({ eligibilityStatus: Exclude<AssessmentEligibility, "ELIGIBLE"> } & WithheldRecommendations)
);
