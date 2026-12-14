import assert from "node:assert/strict";
import { test } from "node:test";

import { calculateNutritionAssessment } from "../src/calculations/nutrition/assessment.js";
import { AppError } from "../src/errors/app-error.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { toResultResponse, toStoredResult } from "../src/mappers/assessment-result.mapper.js";
import { evaluateEligibility } from "../src/policies/nutrition/eligibility.policy.js";
import { evaluateRecommendation } from "../src/policies/nutrition/recommendation.policy.js";
import {
  calendarDate,
  questionnaireFromSnapshot,
  resultStatus,
  toCalculationInput,
  toDraftChanges,
  utcMidnight,
} from "../src/mappers/nutrition-assessment.mapper.js";
import type { AssessmentSnapshot } from "../src/repository/nutrition-assessment.repository.js";
import { requireCompleteQuestionnaire } from "../src/validations/nutrition-assessment.validation.js";
import { recommendationFields, referenceAssessment } from "./assessment.fixture.js";

const snapshot: AssessmentSnapshot = {
  id: "e1788ac5-4b38-4264-a221-8c63c0210034",
  questionnaireVersion: "1.0.0", assessmentType: "DETAILED", status: "DRAFT", revision: 3,
  assessmentDate: utcMidnight("2026-05-15"), dateOfBirthAtAssessment: utcMidnight("1998-05-15"),
  ageAtAssessment: 28, biologicalSex: "MALE",
  weightKg: new Prisma.Decimal(65), heightCm: new Prisma.Decimal("165.10"),
  waistCm: null, hipCm: null, neckCm: null, measurementDate: null,
  bodyFatPercentage: null, muscleMassKg: null, recentWeightChangeKg: null,
  recentWeightChangeType: null, weightChangePeriodDays: null,
  activityLevel: "LIGHTLY_ACTIVE", resistanceTraining: false, averageDailySteps: 0,
  exerciseDaysPerWeek: null, exerciseMinutes: null, sittingHoursPerDay: null,
  averageSleepHours: null, waterIntakeLitres: null,
  primaryGoal: "WEIGHT_LOSS", secondaryGoals: [], targetWeightKg: new Prisma.Decimal(62),
  targetDate: utcMidnight("2027-03-15"),
  hasMedicalConditions: "NO", takesMedication: "NO", hasFoodAllergies: "NO",
  isPregnant: "NO", isBreastfeeding: "NO", eatingDisorderHistory: "NO", unexplainedWeightChange: "NO",
  dietaryPreference: null, mealsPerDay: null, snacksPerDay: null, lifestyleDetails: null,
  activityDetails: null, medicalDetails: { relevantHistory: "Fictional sensitive note" },
  dietaryDetails: null, goalDetails: null, finalizedAt: null,
  createdAt: new Date("2026-05-15T23:59:59Z"), updatedAt: new Date("2026-05-16T00:00:01Z"),
};

test("stored date-only and Decimal inputs use snapshots without copying JSON or inventing context", () => {
  const input = toCalculationInput(snapshot, questionnaireFromSnapshot(snapshot));
  assert.equal(input.revision, 3);
  assert.equal(input.ageAtAssessment, 28);
  assert.equal(input.assessmentDate, referenceAssessment.assessmentDate);
  assert.equal(input.dateOfBirthAtAssessment, referenceAssessment.dateOfBirthAtAssessment);
  assert.equal(input.heightCm, 165.1);
  assert.equal(input.targetDate, "2027-03-15");
  assert.equal(input.resistanceTraining, false);
  assert.equal(input.averageDailySteps, 0);
  assert.equal(input.hipCm, null);
  assert.equal(input.equationVariant, undefined);
  assert.equal(input.asianBmiScreeningApplicable, undefined);
  assert.ok(!JSON.stringify(input).includes("sensitive"));
  const result = calculateNutritionAssessment(input);
  assert.equal(result.eligibilityStatus, "REVIEW_REQUIRED");
  assert.equal(result.calculationMetadata.energySuitability, "UNASSESSED");
  assert.equal(result.asianBmiActionPoint, null);
  assert.equal(result.targetCalories, null);
  assert.equal(calendarDate(new Date("2026-05-15T23:30:00-03:00")), "2026-05-16");
});

test("draft writes omit untouched fields and map explicit clears to the proper SQL nulls", () => {
  assert.deepEqual(toDraftChanges({ weightKg: null, goalDetails: null, measurementDate: "2024-02-29" }), {
    weightKg: null, goalDetails: Prisma.DbNull, measurementDate: new Date("2024-02-29T00:00:00Z"),
  });
  assert.deepEqual(toDraftChanges({ targetDate: null }), { targetDate: null });
});

test("result boundaries round independently, preserve signed values and use the raw BMI category", () => {
  const tdee = 2397.65625;
  const evaluation = evaluateEligibility(referenceAssessment);
  const candidate = evaluateRecommendation(evaluation, tdee, { minKcalPerDay: 1, maxKcalPerDay: 10_000 });
  assert.ok(candidate?.fields);
  const raw = {
    ...calculateNutritionAssessment(referenceAssessment), ...candidate.fields,
    tdee, eligibilityStatus: "ELIGIBLE" as const,
  };
  const stored = toStoredResult(raw, snapshot.createdAt);
  const view = toResultResponse(stored);
  assert.equal(view.calculatedAt, snapshot.createdAt.toISOString());
  assert.equal(view.assessmentRevision, 3);
  assert.equal(view.bmi, 23.846);
  assert.equal(view.tdee, 2397.6563);
  assert.equal(view.targetCalories, 2157.8906);
  assert.equal(view.calorieAdjustment, -239.7656);
  assert.equal(view.fatGrams, 71.9297);
  assert.equal(view.carbohydrateGrams, 299.6309);
  assert.equal(raw.targetCalories, 2157.890625);
  // BMI is just below 25, but rounds to 25 at storage scale.
  const boundary = calculateNutritionAssessment({ ...referenceAssessment, heightCm: 179.99, weightKg: 80.99 });
  assert.ok(boundary.bmi !== null && boundary.bmi < 25);
  assert.equal(toStoredResult(boundary, snapshot.createdAt).bmi?.toNumber(), 25);
  assert.equal(boundary.bmiCategory, "NORMAL_WEIGHT");
});

test("withheld results retain nulls and never forward private metadata blocks", () => {
  for (const change of [{ isPregnant: "YES" }, { takesMedication: "YES" }, { primaryGoal: null },
    { activityLevel: "EXTRA_ACTIVE" }] as const) {
    const raw = calculateNutritionAssessment({ ...referenceAssessment, ...change });
    const stored = toStoredResult(raw, snapshot.createdAt);
    const view = toResultResponse(stored);
    for (const field of recommendationFields) {
      assert.equal(stored[field], null, field);
      assert.equal(view[field], null, field);
    }
    assert.equal(stored.calculationMetadata.recommendation, null);
    assert.ok(view.calculationMetadata);
    assert.ok(!("inputs" in view.calculationMetadata));
    assert.ok(!("recommendation" in view.calculationMetadata));
  }
});

test("result freshness depends on the exact revision, including unexpected future revisions", () => {
  const result = { bmi: null, eligibilityStatus: "UNSUPPORTED", assessmentRevision: 2, policyVersion: "1.0.0-draft" } as const;
  assert.equal(resultStatus({ status: "DRAFT", revision: 1, result: null }), "NOT_CALCULATED");
  assert.equal(resultStatus({ status: "DRAFT", revision: 1, result }), "STALE");
  assert.equal(resultStatus({ status: "DRAFT", revision: 2, result }), "CURRENT");
  assert.equal(resultStatus({ status: "DRAFT", revision: 3, result }), "STALE");
});

test("minimum completion rejects unanswered fields but positive medical answers are complete", () => {
  const complete = { ...referenceAssessment, ageAtAssessment: 28, takesMedication: "YES" } as const;
  assert.doesNotThrow(() => requireCompleteQuestionnaire(complete));
  for (const changes of [{ isPregnant: "UNKNOWN" }, { hasMedicalConditions: null },
    { ageAtAssessment: null }, { primaryGoal: null }, { heightCm: null }, { activityLevel: null }] as const) {
    assert.throws(() => requireCompleteQuestionnaire({ ...complete, ...changes }),
      (error: unknown) => error instanceof AppError && error.statusCode === 400);
  }
});
