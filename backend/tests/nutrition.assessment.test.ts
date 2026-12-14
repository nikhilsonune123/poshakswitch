import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calculateNutritionAssessment } from "../src/calculations/nutrition/assessment.js";
import type { AssessmentResult, NutritionAssessment, Prisma } from "../src/generated/prisma/client.js";
import { evaluateEligibility } from "../src/policies/nutrition/eligibility.policy.js";
import { evaluateRecommendation } from "../src/policies/nutrition/recommendation.policy.js";
import type { NutritionAssessmentInput, NutritionAssessmentResult } from "../src/types/nutrition-assessment.type.js";
import { assertWithheld, recommendationFields, referenceAssessment } from "./assessment.fixture.js";

const assess = (changes: Partial<NutritionAssessmentInput>) =>
  calculateNutritionAssessment({ ...referenceAssessment, ...changes });

const closeTo = (actual: number | null, expected: number): void => {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);
};

test("an otherwise eligible reference assessment withholds targets without reviewed energy bounds", () => {
  const result = assess({});
  assert.equal(result.eligibilityStatus, "REVIEW_REQUIRED");
  assert.deepEqual(result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
  closeTo(result.bmi, 23.846201538556922);
  assert.equal(result.bmiCategory, "NORMAL_WEIGHT");
  assert.equal(result.asianBmiActionPoint, 23);
  assert.equal(result.bmrMethod, null);
  assert.equal(result.bmr, null);
  assert.equal(result.tdee, null);
  assertWithheld(result);
});

test("withheld metadata records the method and findings without exposing candidate parameters", () => {
  const result = assess({});
  const meta = result.calculationMetadata;
  assert.equal(result.calculationVersion, "1.0.2-draft");
  assert.equal(result.policyVersion, "1.0.1-draft");
  assert.equal(result.assessmentRevision, 3);
  assert.equal(meta.calculationVersion, result.calculationVersion);
  assert.equal(meta.eligibilityPolicyVersion, "1.0.0-draft");
  assert.equal(meta.eligibility.eligibilityPolicyVersion, meta.eligibilityPolicyVersion);
  assert.equal(meta.recommendationPolicyVersion, "1.0.1-draft");
  assert.equal(meta.activityFactorPolicy, "POSHAK_PAL_V1");
  assert.equal(meta.activityMultiplier, null);
  assert.equal(meta.energySuitability, "UNASSESSED");
  assert.equal(meta.eligibility.eligibilityStatus, result.eligibilityStatus);
  assert.equal(meta.equationVariant, null);
  assert.equal(meta.asianBmiScreeningApplicable, true);
  assert.equal(meta.formulas.bmr, "MIFFLIN_ST_JEOR");
  assert.equal(meta.formulas.bmiClassification, "WHO_ADULT_INTERNATIONAL");
  assert.equal(meta.formulas.macronutrients, "calculateMacronutrients");
  assert.deepEqual(meta.kcalPerGram, { protein: 4, fat: 9, carbohydrate: 4 });
  assert.deepEqual(meta.inputs, {
    assessmentDate: "2026-05-15", questionnaireVersion: "1.0.0", ageAtAssessment: 28,
    heightCm: 165.1, weightKg: 65, waistCm: null, hipCm: null, activityLevel: "LIGHTLY_ACTIVE",
  });
  assert.equal(meta.recommendation, null);
  assert.deepEqual(meta.eligibility.reviewReasons, ["ENERGY_SUITABILITY_UNASSESSED"]);
  assert.deepEqual(JSON.parse(JSON.stringify(meta)), meta);
});

test("partial drafts report missing inputs and preserve independent screening measurements", () => {
  const result = calculateNutritionAssessment({ revision: 1, waistCm: 80, hipCm: 100 });
  assert.equal(result.eligibilityStatus, "INSUFFICIENT_INFORMATION");
  assert.equal(result.waistHipRatio, 0.8);
  assert.equal(result.waistHeightRatio, null);
  assert.equal(result.bmi, null);
  assert.equal(result.bmr, null);
  assert.equal(result.tdee, null);
  assert.equal(result.calculationMetadata.energySuitability, null);
  assert.equal(result.calculationMetadata.eligibility.missingFields.length, 14);
  assertWithheld(result);
});

test("screening action points are opt-in and do not affect the standard category or eligibility", () => {
  for (const asianBmiScreeningApplicable of [false, undefined, null]) {
    const result = assess({ asianBmiScreeningApplicable, waistCm: 80 });
    assert.deepEqual(result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
    assert.equal(result.asianBmiActionPoint, null);
    assert.equal(result.bmiCategory, "NORMAL_WEIGHT");
    assert.equal(result.waistHipRatio, null);
    closeTo(result.waistHeightRatio, 80 / 165.1);
  }
});

test("opted-in Asian action points use decimal measurements without changing eligibility", () => {
  for (const [weightKg, point, category] of [
    [58.87, null, "NORMAL_WEIGHT"], [58.88, 23, "NORMAL_WEIGHT"], [58.89, 23, "NORMAL_WEIGHT"],
    [70.39, 23, "OVERWEIGHT"], [70.40, 27.5, "OVERWEIGHT"], [70.41, 27.5, "OVERWEIGHT"],
  ] as const) {
    const result = assess({ heightCm: 160, weightKg, targetWeightKg: null });
    assert.equal(result.asianBmiActionPoint, point);
    assert.equal(result.bmiCategory, category);
    assert.deepEqual(result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
  }
});

test("only matching, supported equation information permits energy estimates", () => {
  const female = assess({ biologicalSex: "FEMALE", equationVariant: undefined, activityLevel: null });
  closeTo(female.bmr, 1380.875);
  assert.equal(female.calculationMetadata.equationVariant, "FEMALE");
  for (const [changes, status, warning] of [
    [{ equationVariant: null }, "INSUFFICIENT_INFORMATION", "METABOLIC_EQUATION_UNAVAILABLE"],
    [{ biologicalSex: null }, "INSUFFICIENT_INFORMATION", "METABOLIC_EQUATION_UNAVAILABLE"],
    [{ biologicalSex: "NOT_SPECIFIED" }, "INSUFFICIENT_INFORMATION", "METABOLIC_EQUATION_UNAVAILABLE"],
    [{ biologicalSex: "INTERSEX" }, "UNSUPPORTED", "METABOLIC_EQUATION_UNSUPPORTED"],
    [{ equationVariant: "FEMALE" }, "REVIEW_REQUIRED", "METABOLIC_EQUATION_CONFLICT"],
  ] as const) {
    const result = assess(changes);
    assert.equal(result.eligibilityStatus, status);
    assert.ok(result.calculationWarnings.includes(warning));
    assert.equal(result.bmr, null);
    assert.equal(result.bmrMethod, null);
    assert.equal(result.tdee, null);
    assert.equal(result.calculationMetadata.equationVariant, null);
    assertWithheld(result);
  }
});

test("age and medical exclusions suppress energy but keep mathematically supported screening", () => {
  for (const changes of [
    { dateOfBirthAtAssessment: "2012-01-01" }, { dateOfBirthAtAssessment: "1930-01-01" },
    { isPregnant: "YES" }, { isBreastfeeding: "YES" }, { takesMedication: "YES" },
    { hasFoodAllergies: "YES" }, { hasMedicalConditions: "YES" }, { eatingDisorderHistory: "YES" },
    { unexplainedWeightChange: "YES" }, { recentWeightChangeType: "UNINTENTIONAL_GAIN" },
    { isPregnant: null }, { takesMedication: "UNKNOWN" }, { hasMedicalConditions: "NOT_APPLICABLE" },
  ] as const) {
    const result = assess({ ...changes, waistCm: 80, hipCm: 100 });
    assertWithheld(result);
    assert.equal(result.waistHipRatio, 0.8);
    assert.equal(result.bmr, null);
    assert.equal(result.tdee, null);
    assert.equal(result.activityMultiplier, null);
  }
  const reviewed = assess({ hasMedicalConditions: "YES" });
  assert.equal(reviewed.eligibilityStatus, "REVIEW_REQUIRED");
  assert.equal(reviewed.bmiCategory, "NORMAL_WEIGHT");
});

test("invalid numeric and enum inputs do not become defaults or appear in metadata", () => {
  for (const changes of [
    { heightCm: NaN }, { weightKg: Infinity }, { waistCm: -1 }, { hipCm: 0 },
    { bodyFatPercentage: 101 }, { muscleMassKg: -1 }, { exerciseDaysPerWeek: 8 },
    { weightChangePeriodDays: 0 }, { recentWeightChangeKg: -1 }, { targetWeightKg: 0 },
  ]) {
    const result = assess(changes);
    assertWithheld(result);
    assert.ok(result.calculationWarnings.includes("INVALID_CALCULATION_INPUT"));
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  }
  for (const field of ["biologicalSex", "equationVariant", "hasMedicalConditions", "primaryGoal", "activityLevel"]) {
    const result = assess({ [field]: "invalid-private-value" });
    assertWithheld(result);
    assert.ok(!JSON.stringify(result).includes("invalid-private-value"));
  }
});

test("invalid revisions and out-of-contract fields cannot enter the engine", () => {
  for (const revision of [0, -1, 1.5, Infinity, 2147483648]) {
    assert.throws(() => assess({ revision }), RangeError);
  }
  for (const extra of [
    { eligibilityStatus: "ELIGIBLE" }, { targetCalories: 2100 }, { proteinFactor: 2 },
    { calculationWarnings: [] }, { medicalDetails: { medicationName: "private" } },
  ]) {
    assert.throws(() => calculateNutritionAssessment({ ...referenceAssessment, ...extra }), RangeError);
  }
});

test("extreme numbers cannot overflow or round a positive persisted measurement to zero", () => {
  for (const changes of [{ heightCm: Number.MAX_VALUE }, { heightCm: 1 }, { waistCm: 200, hipCm: 0.01 }]) {
    const result = assess(changes);
    assert.ok(result.calculationWarnings.includes("NUMERICAL_OVERFLOW"));
    assertWithheld(result);
  }
  assert.equal(assess({ heightCm: 1 }).bmi, null);
  assert.equal(assess({ waistCm: 200, hipCm: 0.01 }).waistHipRatio, null);
  const tiny = assess({ waistCm: 0.01, hipCm: 300 });
  assert.equal(tiny.waistHipRatio, null);
  assert.ok(tiny.calculationWarnings.includes("CALCULATION_RESULT_INVALID"));
  assertWithheld(tiny);
});

test("nonpositive REE still requires review before the energy suitability gate", () => {
  const result = assess({
    biologicalSex: "FEMALE", equationVariant: "FEMALE", dateOfBirthAtAssessment: "1948-05-15",
    primaryGoal: "GENERAL_HEALTH", targetWeightKg: null, heightCm: 70, weightKg: 10,
    activityLevel: "SEDENTARY",
  });
  assert.equal(result.eligibilityStatus, "REVIEW_REQUIRED");
  assert.deepEqual(result.calculationWarnings, ["ENERGY_TARGET_REVIEW_REQUIRED"]);
  assert.equal(result.tdee, null);
  assertWithheld(result);
});

test("500 cm and 620 kg retain screening metrics without releasing a zero-adjustment candidate", () => {
  const result = assess({
    heightCm: 500, weightKg: 620, waistCm: 80, hipCm: 100,
    primaryGoal: "GENERAL_HEALTH", targetWeightKg: null, activityLevel: "LIGHTLY_ACTIVE",
  });
  assert.equal(result.eligibilityStatus, "REVIEW_REQUIRED");
  assert.deepEqual(result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
  assert.equal(result.bmi, 24.8);
  assert.equal(result.bmiCategory, "NORMAL_WEIGHT");
  assert.equal(result.waistHipRatio, 0.8);
  assert.equal(result.waistHeightRatio, 0.16);
  assert.equal(result.tdee, null);
  assert.equal(result.calculationMetadata.energySuitability, "UNASSESSED");
  assert.doesNotMatch(JSON.stringify(result.calculationMetadata), /14244\.5|"targetCalories"|"proteinFactor"/);
  assertWithheld(result);
});

test("unexpected programming failures and unrelated RangeErrors propagate", () => {
  for (const failure of [new Error("fixture failure"), new RangeError("unrelated failure")]) {
    const input = { ...referenceAssessment, get heightCm(): number { throw failure; } };
    assert.throws(() => calculateNutritionAssessment(input), (error: unknown) => error === failure);
  }
  assert.throws(() => evaluateRecommendation(evaluateEligibility(referenceAssessment), NaN), RangeError);
});

test("frozen inputs, stable key order and repeated calculations yield the same result", () => {
  const input = Object.freeze({
    ...referenceAssessment, secondaryGoals: Object.freeze(["GENERAL_HEALTH"] as const),
    isPregnant: "YES", hasFoodAllergies: "YES", eatingDisorderHistory: null, takesMedication: null,
  } as const);
  const before = structuredClone(input);
  const first = calculateNutritionAssessment(input);
  assert.equal(first.eligibilityStatus, "UNSUPPORTED");
  assert.deepEqual(first.calculationWarnings, [
    "FOOD_ALLERGY_REVIEW_REQUIRED", "MEDICAL_SCREENING_INCOMPLETE", "PREGNANCY_UNSUPPORTED",
  ]);
  assert.deepEqual(calculateNutritionAssessment(input), first);
  const { takesMedication, ...otherFields } = input;
  assert.deepEqual(calculateNutritionAssessment({ takesMedication, ...otherFields }), first);
  assert.deepEqual(input, before);
  assertWithheld(first);
});

test("result shape matches Prisma and the applied SQL withholding checklist", () => {
  type SnapshotKeys = Exclude<keyof NutritionAssessmentInput, "equationVariant" | "asianBmiScreeningApplicable">;
  const matchesSnapshot: SnapshotKeys extends keyof NutritionAssessment ? true : false = true;
  assert.equal(matchesSnapshot, true);
  type Columns = Omit<AssessmentResult, "id" | "assessmentId" | "createdAt" | "updatedAt" | "calculatedAt">;
  const sameKeys: [keyof Columns, keyof NutritionAssessmentResult] extends
    [keyof NutritionAssessmentResult, keyof Columns] ? true : false = true;
  assert.equal(sameKeys, true);
  const sql = readFileSync(new URL(
    "../prisma/migrations/20261212181050_create_know_your_body/migration.sql", import.meta.url
  ), "utf8");
  const constraint = sql.split('ADD CONSTRAINT "assessment_results_eligibility_recommendations_check"')[1].split(";")[0];
  assert.match(constraint, /"eligibility_status" = 'ELIGIBLE'\s+OR/);
  const fields = [...constraint.matchAll(/"(\w+)" IS NULL/g)].map(([, column]) =>
    column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())
  );
  assert.equal(fields.length, 14);
  assert.deepEqual(fields, recommendationFields);
  for (const result of [assess({}), assess({ isPregnant: "YES" }), assess({ heightCm: null }), assess({ takesMedication: "YES" })]) {
    const row: Prisma.AssessmentResultUncheckedCreateInput = {
      assessmentId: "69380780-1f7f-49c5-9db7-59f60b00c822", ...result,
    };
    assert.equal(row.assessmentRevision, 3);
    assertWithheld(result);
  }
});
