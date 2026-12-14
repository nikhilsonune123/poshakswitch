import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { Prisma } from "../src/generated/prisma/client.js";
import { decimalNumber, resultDecimal } from "../src/utils/assessment-decimal.js";
import {
  assessmentActionSchema,
  assessmentHistorySchema,
  assessmentIdSchema,
  createAssessmentSchema,
  updateAssessmentSchema,
} from "../src/validations/nutrition-assessment.validation.js";

const patch = (data: object) => updateAssessmentSchema.safeParse({ expectedRevision: 1, ...data });

test("creation accepts only a supported type and server-owned properties are never editable", () => {
  assert.ok(createAssessmentSchema.safeParse({ assessmentType: "DETAILED" }).success);
  assert.ok(!createAssessmentSchema.safeParse({ assessmentType: "OTHER" }).success);
  for (const key of ["id", "userId", "healthProfileId", "status", "ageAtAssessment", "revision",
    "dateOfBirthAtAssessment", "biologicalSex", "assessmentDate", "questionnaireVersion", "finalizedAt",
    "calculationVersion", "policyVersion", "eligibilityStatus", "targetCalories", "proteinGrams", "result",
    "equationVariant", "asianBmiScreeningApplicable"]) {
    assert.ok(!createAssessmentSchema.safeParse({ assessmentType: "QUICK", [key]: null }).success, key);
    assert.ok(!patch({ weightKg: 55, [key]: null }).success, key);
    assert.ok(!assessmentActionSchema.safeParse({ expectedRevision: 1, [key]: null }).success, key);
  }
});

test("identifiers, expected revisions and history query values must be well formed", () => {
  assert.ok(assessmentIdSchema.safeParse(randomUUID()).success);
  assert.ok(!assessmentIdSchema.safeParse("not-a-uuid").success);
  for (const expectedRevision of [undefined, null, 0, -1, 1.1, "1", 2147483648, Infinity]) {
    assert.ok(!patch({ expectedRevision, weightKg: 65 }).success);
    assert.ok(!assessmentActionSchema.safeParse({ expectedRevision }).success);
  }
  assert.deepEqual(assessmentHistorySchema.parse({}), { page: 1, limit: 20 });
  for (const query of [{ limit: "101" }, { page: "0" }, { page: "1e2" }, { limit: ["2"] },
    { status: "OTHER" }, { assessmentType: "ANY" }, { userId: randomUUID() }]) {
    assert.ok(!assessmentHistorySchema.safeParse(query).success);
  }
});

test("draft PATCH preserves omitted fields, zero and false, and permits only nullable clears", () => {
  assert.ok(!patch({}).success);
  const data = { weightKg: null, resistanceTraining: false, medicalDetails: null, exerciseDaysPerWeek: 0 };
  assert.deepEqual(patch(data).data, { expectedRevision: 1, ...data });
  assert.ok(!patch({ secondaryGoals: null }).success);
  assert.ok(!patch({ secondaryGoals: ["FAT_LOSS", "FAT_LOSS"] }).success);
  assert.ok(patch({ secondaryGoals: [] }).success);
});

test("input bounds follow storage, not BMI eligibility or assumed clinical limits", () => {
  assert.ok(patch({ weightKg: 9999.99, waistCm: 0.07, targetDate: "2028-02-29",
    waterIntakeLitres: 999.99, sittingHoursPerDay: 24, bodyFatPercentage: 100 }).success);
  for (const fields of [
    { weightKg: NaN }, { weightKg: Infinity }, { weightKg: 65.001 }, { heightCm: 0 },
    { waistCm: 10000 }, { recentWeightChangeKg: -1 }, { muscleMassKg: -1 }, { waterIntakeLitres: 1000 },
    { weightKg: "64" }, { averageSleepHours: 24.01 }, { bodyFatPercentage: 100.01 }, { targetWeightKg: 0 },
    { measurementDate: "2026-04-31" }, { targetDate: "0000-01-01" }, { targetDate: "2026-01-01T00:00:00Z" },
    { weightChangePeriodDays: 0 }, { exerciseDaysPerWeek: 8 }, { exerciseMinutes: -1 },
    { primaryGoal: "DIET" }, { hasMedicalConditions: true }, { dietaryPreference: "INVALID" },
  ]) assert.ok(!patch(fields).success, JSON.stringify(fields));
});

test("questionnaire JSON sections validate their own keys, types and size limits", () => {
  assert.ok(patch({ activityDetails: { exerciseTypes: ["Walking"] },
    dietaryDetails: { cookingAvailable: false }, goalDetails: { motivation: "Routine" },
    medicalDetails: { foodIntolerances: [] }, lifestyleDetails: { stressLevel: "Low" } }).success);
  for (const fields of [
    { medicalDetails: { hasMedicalConditions: "YES" } }, { medicalDetails: [] },
    { medicalDetails: { medications: ["a\0b"] } }, { medicalDetails: { medications: ["\ud800"] } },
    { lifestyleDetails: { dailyRoutine: "x".repeat(501) } }, { goalDetails: {} },
    { activityDetails: { exerciseTypes: Array(13).fill("Walking") } },
    { dietaryDetails: { cookingAvailable: "true" } }, { goalDetails: { motivation: null } },
  ]) assert.ok(!patch(fields).success);
});

test("decimal conversion preserves signs/nulls, rounds ties and rejects storage overflow", () => {
  assert.equal(decimalNumber(new Prisma.Decimal("165.10")), 165.1);
  assert.equal(decimalNumber(null), null);
  assert.equal(resultDecimal(null, 10, 4), null);
  assert.equal(decimalNumber(resultDecimal(-1.23455, 10, 4, "signed")), -1.2346);
  assert.equal(decimalNumber(resultDecimal(23.84620154, 6, 3)), 23.846);
  assert.throws(() => resultDecimal(999.9995, 6, 3), RangeError);
  assert.throws(() => resultDecimal(0.00001, 10, 4), RangeError);
  assert.throws(() => resultDecimal(Infinity, 10, 4), RangeError);
  assert.throws(() => resultDecimal(100.001, 7, 4, "percentage"), RangeError);
});
