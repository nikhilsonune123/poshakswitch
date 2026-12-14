import { calculateAge } from "../../calculations/nutrition/age.js";
import { calculateWaistHeightRatio, calculateWaistHipRatio } from "../../calculations/nutrition/anthropometry.js";
import { calculateBmi, classifyAdultBmi, getAsianBmiActionPoint } from "../../calculations/nutrition/bmi.js";
import type {
  EligibilityEvaluation,
  EligibilityResult,
  NutritionAssessmentInput,
  ScreeningField,
  ScreeningMetrics,
} from "../../types/nutrition-assessment.type.js";
import type { MetabolicEquationVariant } from "../../types/nutrition.type.js";
import { validateAssessmentInput } from "./assessment-input.js";
import { ADULT_SCOPE, ELIGIBILITY_POLICY_VERSION } from "./nutrition-policy.constants.js";
import { WARNING_STATUS, type NutritionWarning } from "./warning-codes.js";

type Findings = Pick<EligibilityResult,
  "calculationWarnings" | "missingFields" | "invalidFields" | "screeningGaps"
>;

/** Reuse the same precedence after a late energy or macronutrient review. */
export const resolveEligibility = (findings: Findings): EligibilityResult => {
  const calculationWarnings = [...new Set(findings.calculationWarnings)].sort();
  const reviewReasons = calculationWarnings.filter((code) => WARNING_STATUS[code] === "REVIEW_REQUIRED");
  const unsupported = calculationWarnings.some((code) => WARNING_STATUS[code] === "UNSUPPORTED");
  return {
    eligibilityStatus: unsupported ? "UNSUPPORTED"
      : reviewReasons.length ? "REVIEW_REQUIRED"
      : calculationWarnings.length ? "INSUFFICIENT_INFORMATION"
      : "ELIGIBLE",
    calculationWarnings,
    missingFields: [...new Set(findings.missingFields)].sort(),
    invalidFields: [...new Set(findings.invalidFields)].sort(),
    screeningGaps: findings.screeningGaps,
    reviewReasons,
    eligibilityPolicyVersion: ELIGIBILITY_POLICY_VERSION,
  };
};

const requiredFields = [
  ["assessmentDate", "ASSESSMENT_DATE_MISSING"],
  ["dateOfBirthAtAssessment", "DATE_OF_BIRTH_MISSING"],
  ["heightCm", "HEIGHT_MISSING"],
  ["weightKg", "WEIGHT_MISSING"],
  ["activityLevel", "ACTIVITY_LEVEL_MISSING"],
  ["primaryGoal", "PRIMARY_GOAL_MISSING"],
] as const;

const assessReadiness = (input: NutritionAssessmentInput, findings: Findings): number | null => {
  const { calculationWarnings, invalidFields, missingFields } = findings;
  for (const [field, warning] of requiredFields) {
    if (input[field] == null && !invalidFields.includes(field)) {
      missingFields.push(field);
      calculationWarnings.push(warning);
    }
  }
  const { assessmentDate, dateOfBirthAtAssessment: birth, targetDate } = input;
  if (assessmentDate && targetDate && targetDate <= assessmentDate) invalidFields.push("targetDate");
  if (assessmentDate && birth && birth > assessmentDate) invalidFields.push("dateOfBirthAtAssessment");

  for (const field of invalidFields) {
    switch (field) {
      case "assessmentDate": calculationWarnings.push("ASSESSMENT_DATE_INVALID"); break;
      case "dateOfBirthAtAssessment": calculationWarnings.push("DATE_OF_BIRTH_INVALID"); break;
      case "targetDate": calculationWarnings.push("TARGET_DATE_INVALID"); break;
      default: calculationWarnings.push("INVALID_CALCULATION_INPUT");
    }
  }

  if (!birth || !assessmentDate || birth > assessmentDate) return null;
  const age = calculateAge(birth, assessmentDate);
  if (input.ageAtAssessment != null && input.ageAtAssessment !== age) {
    invalidFields.push("ageAtAssessment");
    calculationWarnings.push("AGE_SNAPSHOT_MISMATCH");
  }
  if (age < ADULT_SCOPE.minAge || age > ADULT_SCOPE.maxAge) {
    calculationWarnings.push("UNSUPPORTED_AGE");
  }
  return age;
};

const screeningRules = {
  hasMedicalConditions: "MEDICAL_REVIEW_REQUIRED",
  takesMedication: "MEDICATION_REVIEW_REQUIRED",
  hasFoodAllergies: "FOOD_ALLERGY_REVIEW_REQUIRED",
  isPregnant: "PREGNANCY_UNSUPPORTED",
  isBreastfeeding: "BREASTFEEDING_UNSUPPORTED",
  eatingDisorderHistory: "EATING_DISORDER_REVIEW_REQUIRED",
  unexplainedWeightChange: "UNEXPLAINED_WEIGHT_CHANGE",
} as const satisfies Record<ScreeningField, NutritionWarning>;

const assessMedicalScreening = (input: NutritionAssessmentInput, findings: Findings): void => {
  const { calculationWarnings, invalidFields, missingFields, screeningGaps } = findings;
  for (const field of Object.keys(screeningRules) as ScreeningField[]) {
    if (invalidFields.includes(field)) continue;
    const answer = input[field];
    if (answer === "YES") {
      calculationWarnings.push(screeningRules[field]);
    } else if (answer == null || answer === "UNKNOWN") {
      screeningGaps[field] = answer === undefined ? "ABSENT" : answer === null ? "NULL" : "UNKNOWN";
      missingFields.push(field);
      calculationWarnings.push(answer === "UNKNOWN" ? "MEDICAL_SCREENING_UNKNOWN" : "MEDICAL_SCREENING_INCOMPLETE");
    } else if (answer === "NOT_APPLICABLE" && field !== "isPregnant" && field !== "isBreastfeeding") {
      screeningGaps[field] = "INVALID_NOT_APPLICABLE";
      invalidFields.push(field);
      calculationWarnings.push("MEDICAL_SCREENING_NOT_APPLICABLE_INVALID");
    }
  }

  const change = input.recentWeightChangeType;
  if (change === "UNINTENTIONAL_LOSS" || change === "UNINTENTIONAL_GAIN") {
    calculationWarnings.push("UNINTENTIONAL_WEIGHT_CHANGE");
  } else if (change === "UNKNOWN" || ((input.recentWeightChangeKg ?? 0) > 0 && (!change || change === "STABLE"))) {
    calculationWarnings.push("WEIGHT_CHANGE_INTENT_UNKNOWN");
    if (change === "STABLE") invalidFields.push("recentWeightChangeType");
    else if (!invalidFields.includes("recentWeightChangeType")) missingFields.push("recentWeightChangeType");
  }
};

const assessEquation = (
  input: NutritionAssessmentInput,
  findings: Findings
): MetabolicEquationVariant | null => {
  const { biologicalSex, equationVariant } = input;
  if (biologicalSex === "INTERSEX") {
    findings.calculationWarnings.push("METABOLIC_EQUATION_UNSUPPORTED");
    return null;
  }
  if (!biologicalSex || biologicalSex === "NOT_SPECIFIED") {
    if (!findings.invalidFields.includes("biologicalSex")) findings.missingFields.push("biologicalSex");
    findings.calculationWarnings.push("METABOLIC_EQUATION_UNAVAILABLE");
    return null;
  }
  // Omitted means use the supported snapshot mapping; an explicit null means unavailable.
  if (equationVariant === null || findings.invalidFields.includes("equationVariant")) {
    if (equationVariant === null) findings.missingFields.push("equationVariant");
    findings.calculationWarnings.push("METABOLIC_EQUATION_UNAVAILABLE");
    return null;
  }
  if (equationVariant !== undefined && equationVariant !== biologicalSex) {
    findings.calculationWarnings.push("METABOLIC_EQUATION_CONFLICT");
    return null;
  }
  return biologicalSex;
};

const screenMeasurements = (
  input: NutritionAssessmentInput,
  adult: boolean,
  findings: Findings
): ScreeningMetrics => {
  const { weightKg, heightCm, waistCm, hipCm } = input;
  const bmi = weightKg && heightCm ? calculateBmi(weightKg, heightCm) : null;
  if (adult && bmi !== null && (bmi < ADULT_SCOPE.minBmi || bmi >= ADULT_SCOPE.obesityBmi)) {
    findings.calculationWarnings.push(
      bmi < ADULT_SCOPE.minBmi ? "UNDERWEIGHT_REVIEW_REQUIRED" : "OBESITY_REVIEW_REQUIRED",
      "REFERENCE_WEIGHT_REVIEW_REQUIRED"
    );
  }

  // A positive raw measurement may round to zero or overflow the result DECIMAL.
  // Check representability without rounding the value used for classification.
  const storable = (value: number, upperLimit: number, halfUnit: number): number | null => {
    if (value >= upperLimit - halfUnit) findings.calculationWarnings.push("NUMERICAL_OVERFLOW");
    else if (value < halfUnit) findings.calculationWarnings.push("CALCULATION_RESULT_INVALID");
    else return value;
    return null;
  };
  const storedBmi = bmi === null ? null : storable(bmi, 1000, 0.0005);
  const classify = adult && storedBmi !== null;
  return {
    bmi: storedBmi,
    bmiCategory: classify ? classifyAdultBmi(storedBmi) : null,
    asianBmiActionPoint: classify && input.asianBmiScreeningApplicable
      ? getAsianBmiActionPoint(storedBmi) : null,
    waistHipRatio: waistCm && hipCm ? storable(calculateWaistHipRatio(waistCm, hipCm), 10000, 0.00005) : null,
    waistHeightRatio: waistCm && heightCm ? storable(calculateWaistHeightRatio(waistCm, heightCm), 10000, 0.00005) : null,
  };
};

const assessGoal = (input: NutritionAssessmentInput, adult: boolean, findings: Findings): void => {
  const { primaryGoal, targetWeightKg, weightKg, heightCm } = input;
  if (primaryGoal === "MUSCLE_GAIN" || primaryGoal === "BODY_RECOMPOSITION") {
    if (input.resistanceTraining !== true || input.exerciseDaysPerWeek === 0 || input.exerciseMinutes === 0) {
      findings.calculationWarnings.push("RESISTANCE_TRAINING_CONFIRMATION_REQUIRED");
      if (input.resistanceTraining == null && !findings.invalidFields.includes("resistanceTraining")) {
        findings.missingFields.push("resistanceTraining");
      }
    }
  }
  if (targetWeightKg == null) return;
  if (adult && heightCm && calculateBmi(targetWeightKg, heightCm) < ADULT_SCOPE.minBmi) {
    findings.calculationWarnings.push("UNSAFE_WEIGHT_GOAL");
  }
  if (weightKg == null) return;
  if (
    (primaryGoal === "WEIGHT_LOSS" && targetWeightKg >= weightKg) ||
    (primaryGoal === "FAT_LOSS" && targetWeightKg > weightKg) ||
    (primaryGoal === "WEIGHT_GAIN" && targetWeightKg <= weightKg) ||
    (primaryGoal === "MUSCLE_GAIN" && targetWeightKg < weightKg) ||
    (primaryGoal === "WEIGHT_MAINTENANCE" && targetWeightKg !== weightKg)
  ) {
    findings.calculationWarnings.push("INCONSISTENT_WEIGHT_GOAL");
  }
};

export const evaluateEligibility = (input: NutritionAssessmentInput): EligibilityEvaluation => {
  const { assessment, invalidFields, overflow } = validateAssessmentInput(input);
  const findings: Findings = {
    calculationWarnings: overflow ? ["NUMERICAL_OVERFLOW"] : [],
    missingFields: [],
    invalidFields: [...invalidFields],
    screeningGaps: {},
  };
  const ageAtAssessment = assessReadiness(assessment, findings);
  const adult = ageAtAssessment !== null && ageAtAssessment >= ADULT_SCOPE.minAge;
  assessMedicalScreening(assessment, findings);
  const equationVariant = assessEquation(assessment, findings);
  const screening = screenMeasurements(assessment, adult, findings);
  assessGoal(assessment, adult, findings);

  return { assessment, ageAtAssessment, equationVariant, screening, eligibility: resolveEligibility(findings) };
};
