import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateEligibility } from "../src/policies/nutrition/eligibility.policy.js";
import type { NutritionAssessmentInput, ScreeningField } from "../src/types/nutrition-assessment.type.js";
import { referenceAssessment } from "./assessment.fixture.js";

const evaluate = (changes: Partial<NutritionAssessmentInput>) =>
  evaluateEligibility({ ...referenceAssessment, ...changes });

test("a complete assessment needs no waist, hip or body composition inputs", () => {
  const { eligibility, screening, ageAtAssessment } = evaluate({});
  assert.equal(eligibility.eligibilityStatus, "ELIGIBLE");
  assert.deepEqual(eligibility.calculationWarnings, []);
  assert.deepEqual(eligibility.missingFields, []);
  assert.equal(ageAtAssessment, 28);
  assert.equal(screening.waistHipRatio, null);
  assert.equal(screening.waistHeightRatio, null);
});

for (const [field, warning] of [
  ["assessmentDate", "ASSESSMENT_DATE_MISSING"],
  ["dateOfBirthAtAssessment", "DATE_OF_BIRTH_MISSING"],
  ["biologicalSex", "METABOLIC_EQUATION_UNAVAILABLE"],
  ["heightCm", "HEIGHT_MISSING"],
  ["weightKg", "WEIGHT_MISSING"],
  ["activityLevel", "ACTIVITY_LEVEL_MISSING"],
  ["primaryGoal", "PRIMARY_GOAL_MISSING"],
] as const) {
  test(`readiness requires ${field}`, () => {
    for (const missing of [undefined, null]) {
      const { eligibility } = evaluate({ [field]: missing });
      assert.equal(eligibility.eligibilityStatus, "INSUFFICIENT_INFORMATION");
      assert.deepEqual(eligibility.missingFields, [field]);
      assert.deepEqual(eligibility.calculationWarnings, [warning]);
    }
  });
}

const medicalCases = [
  ["hasMedicalConditions", "MEDICAL_REVIEW_REQUIRED", "REVIEW_REQUIRED"],
  ["takesMedication", "MEDICATION_REVIEW_REQUIRED", "REVIEW_REQUIRED"],
  ["hasFoodAllergies", "FOOD_ALLERGY_REVIEW_REQUIRED", "REVIEW_REQUIRED"],
  ["isPregnant", "PREGNANCY_UNSUPPORTED", "UNSUPPORTED"],
  ["isBreastfeeding", "BREASTFEEDING_UNSUPPORTED", "UNSUPPORTED"],
  ["eatingDisorderHistory", "EATING_DISORDER_REVIEW_REQUIRED", "REVIEW_REQUIRED"],
  ["unexplainedWeightChange", "UNEXPLAINED_WEIGHT_CHANGE", "REVIEW_REQUIRED"],
] as const;

for (const [field, warning, status] of medicalCases) {
  test(`${field}: YES cannot be overridden; omitted, null and UNKNOWN are distinct`, () => {
    const yes = evaluate({ [field]: "YES" }).eligibility;
    assert.equal(yes.eligibilityStatus, status);
    assert.deepEqual(yes.calculationWarnings, [warning]);

    for (const [answer, gap] of [[undefined, "ABSENT"], [null, "NULL"], ["UNKNOWN", "UNKNOWN"]] as const) {
      const input: Partial<Record<ScreeningField, typeof answer>> = { [field]: answer };
      const { eligibility } = evaluate(input);
      assert.equal(eligibility.eligibilityStatus, "INSUFFICIENT_INFORMATION");
      assert.deepEqual(eligibility.screeningGaps, { [field]: gap });
      assert.deepEqual(eligibility.missingFields, [field]);
      assert.deepEqual(eligibility.calculationWarnings, [
        answer === "UNKNOWN" ? "MEDICAL_SCREENING_UNKNOWN" : "MEDICAL_SCREENING_INCOMPLETE",
      ]);
    }
  });
}

test("NOT_APPLICABLE is an explicit answer for pregnancy and breastfeeding only, independent of sex", () => {
  for (const biologicalSex of ["MALE", "FEMALE"] as const) {
    const { eligibility } = evaluate({
      biologicalSex, equationVariant: biologicalSex, isPregnant: "NOT_APPLICABLE", isBreastfeeding: "NOT_APPLICABLE",
    });
    assert.equal(eligibility.eligibilityStatus, "ELIGIBLE");
  }
  for (const [field] of medicalCases) {
    if (field === "isPregnant" || field === "isBreastfeeding") continue;
    const { eligibility } = evaluate({ [field]: "NOT_APPLICABLE" });
    assert.equal(eligibility.eligibilityStatus, "INSUFFICIENT_INFORMATION");
    assert.deepEqual(eligibility.invalidFields, [field]);
    assert.deepEqual(eligibility.calculationWarnings, ["MEDICAL_SCREENING_NOT_APPLICABLE_INVALID"]);
  }
});

test("unintentional changes trigger review; unknown intent cannot establish clearance", () => {
  for (const recentWeightChangeType of ["UNINTENTIONAL_GAIN", "UNINTENTIONAL_LOSS"] as const) {
    const { eligibility } = evaluate({ recentWeightChangeType });
    assert.deepEqual(eligibility.reviewReasons, ["UNINTENTIONAL_WEIGHT_CHANGE"]);
  }
  for (const recentWeightChangeType of ["UNKNOWN", "STABLE", null] as const) {
    const { eligibility } = evaluate({ recentWeightChangeKg: 2, recentWeightChangeType });
    assert.deepEqual(eligibility.calculationWarnings, ["WEIGHT_CHANGE_INTENT_UNKNOWN"]);
    assert.deepEqual(eligibility.invalidFields, recentWeightChangeType === "STABLE" ? ["recentWeightChangeType"] : []);
    assert.deepEqual(eligibility.missingFields, recentWeightChangeType === "STABLE" ? [] : ["recentWeightChangeType"]);
  }
  assert.equal(evaluate({ recentWeightChangeType: "INTENTIONAL_LOSS" }).eligibility.eligibilityStatus, "ELIGIBLE");
});

test("age limits use completed birthdays; adult categories are suppressed below scope", () => {
  for (const [dateOfBirthAtAssessment, age, status] of [
    ["2007-05-16", 18, "UNSUPPORTED"],
    ["2007-05-15", 19, "ELIGIBLE"],
    ["1947-05-16", 78, "ELIGIBLE"],
    ["1947-05-15", 79, "UNSUPPORTED"],
  ] as const) {
    const result = evaluate({ dateOfBirthAtAssessment });
    assert.equal(result.eligibility.eligibilityStatus, status);
    assert.equal(result.ageAtAssessment, age);
    if (status === "UNSUPPORTED") assert.ok(result.eligibility.calculationWarnings.includes("UNSUPPORTED_AGE"));
  }
  for (const dateOfBirthAtAssessment of ["2015-05-15", null]) {
    const { screening } = evaluate({ dateOfBirthAtAssessment });
    assert.equal(screening.bmiCategory, null);
    assert.equal(screening.asianBmiActionPoint, null);
  }
});

test("invalid dates and stale ages are distinguished from missing dates", () => {
  for (const [field, value, code] of [
    ["assessmentDate", "2026-02-29", "ASSESSMENT_DATE_INVALID"],
    ["dateOfBirthAtAssessment", "2026-05-16", "DATE_OF_BIRTH_INVALID"],
    ["dateOfBirthAtAssessment", "0000-01-01", "DATE_OF_BIRTH_INVALID"],
    ["ageAtAssessment", 27, "AGE_SNAPSHOT_MISMATCH"],
  ] as const) {
    const { eligibility } = evaluate({ [field]: value });
    assert.deepEqual(eligibility.invalidFields, [field]);
    assert.deepEqual(eligibility.calculationWarnings, [code]);
    assert.deepEqual(eligibility.missingFields, []);
  }
});

test("BMI review uses unrounded international thresholds and flags reference-weight review", () => {
  for (const [weightKg, warning] of [
    [73.99, "UNDERWEIGHT_REVIEW_REQUIRED"], [74, null],
    [119.99, null], [120, "OBESITY_REVIEW_REQUIRED"],
  ] as const) {
    const { eligibility } = evaluate({ heightCm: 200, weightKg, targetWeightKg: null });
    if (warning) {
      assert.equal(eligibility.eligibilityStatus, "REVIEW_REQUIRED");
      assert.ok(eligibility.reviewReasons.includes(warning));
      assert.ok(eligibility.reviewReasons.includes("REFERENCE_WEIGHT_REVIEW_REQUIRED"));
    } else {
      assert.equal(eligibility.eligibilityStatus, "ELIGIBLE");
    }
  }
  const { eligibility, screening } = evaluate({ heightCm: 200, weightKg: 110, targetWeightKg: null });
  assert.equal(screening.asianBmiActionPoint, 27.5);
  assert.equal(eligibility.eligibilityStatus, "ELIGIBLE");
});

test("all reasons survive precedence, including a positive answer next to invalid input", () => {
  const mixed = {
    takesMedication: "YES", hasMedicalConditions: "YES", hasFoodAllergies: "UNKNOWN",
    isBreastfeeding: null, eatingDisorderHistory: null, heightCm: NaN, primaryGoal: null,
  } as const;
  const review = evaluate(mixed).eligibility;
  assert.equal(review.eligibilityStatus, "REVIEW_REQUIRED");
  assert.deepEqual(review.reviewReasons, ["MEDICAL_REVIEW_REQUIRED", "MEDICATION_REVIEW_REQUIRED"]);
  const { eligibility } = evaluate({ ...mixed, isPregnant: "YES" });
  assert.equal(eligibility.eligibilityStatus, "UNSUPPORTED");
  assert.deepEqual(eligibility.reviewReasons, review.reviewReasons);
  assert.deepEqual(eligibility.calculationWarnings, [
    "INVALID_CALCULATION_INPUT", "MEDICAL_REVIEW_REQUIRED", "MEDICAL_SCREENING_INCOMPLETE",
    "MEDICAL_SCREENING_UNKNOWN", "MEDICATION_REVIEW_REQUIRED", "PREGNANCY_UNSUPPORTED", "PRIMARY_GOAL_MISSING",
  ]);
  assert.deepEqual(eligibility.missingFields, [
    "eatingDisorderHistory", "hasFoodAllergies", "isBreastfeeding", "primaryGoal",
  ]);
});
