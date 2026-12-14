import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNutritionAssessment } from "../src/calculations/nutrition/assessment.js";
import { calculateTdee } from "../src/calculations/nutrition/tdee.js";
import type { ActivityLevel, NutritionGoal } from "../src/generated/prisma/enums.js";
import { evaluateEligibility } from "../src/policies/nutrition/eligibility.policy.js";
import { GOAL_PARAMETERS } from "../src/policies/nutrition/nutrition-policy.constants.js";
import {
  compareEnergyBounds,
  evaluateRecommendation,
  selectActivityMultiplier,
  selectRecommendationParameters,
} from "../src/policies/nutrition/recommendation.policy.js";
import type { NutritionAssessmentInput } from "../src/types/nutrition-assessment.type.js";
import { assertWithheld, referenceAssessment } from "./assessment.fixture.js";

const assess = (changes: Partial<NutritionAssessmentInput>) =>
  calculateNutritionAssessment({ ...referenceAssessment, ...changes });

// Exercise the policy branches with synthetic bounds; production has none.
const fixtureBounds = { minKcalPerDay: 1, maxKcalPerDay: 10_000 };
const assessCandidate = (changes: Partial<NutritionAssessmentInput>) => {
  const evaluation = evaluateEligibility({ ...referenceAssessment, ...changes });
  const outcome = evaluateRecommendation(evaluation, 2397.65625, fixtureBounds);
  assert.ok(outcome?.fields);
  assert.equal(outcome.energySuitability, "WITHIN");
  return outcome.fields;
};

const goals = {
  WEIGHT_LOSS: [-10, 1.2],
  FAT_LOSS: [-10, 1.4],
  WEIGHT_GAIN: [10, 1.2],
  MUSCLE_GAIN: [5, 1.6],
  BODY_RECOMPOSITION: [0, 1.6],
  WEIGHT_MAINTENANCE: [0, 1],
  GENERAL_HEALTH: [0, 1],
  IMPROVE_ENERGY: [0, 1],
  IMPROVE_STAMINA: [0, 1],
  IMPROVE_SLEEP: [0, 1],
  IMPROVE_DIGESTION: [0, 1],
  HEALTHY_AGEING: [0, 1],
  IMPROVE_EATING_HABITS: [0, 1],
} satisfies Record<NutritionGoal, [number, number]>;

for (const primaryGoal of Object.keys(goals) as NutritionGoal[]) {
  test(`${primaryGoal} selects just its own adjustment and current-weight protein factor`, () => {
    const result = assessCandidate({ primaryGoal, targetWeightKg: null, resistanceTraining: true });
    const [points, factor] = goals[primaryGoal];
    assert.equal(result.calorieAdjustmentPercent, points);
    assert.equal(result.calorieAdjustment, result.targetCalories - 2397.65625);
    assert.equal(Math.sign(result.calorieAdjustment), Math.sign(points));
    assert.equal(result.proteinReferenceWeightType, "CURRENT_WEIGHT");
    assert.equal(result.proteinReferenceWeightKg, 65);
    assert.equal(result.proteinFactor, factor);
    assert.equal(result.proteinGrams, 65 * factor);
    assert.ok(Math.abs(result.fatPercentage - 30) < 1e-10);
    assert.ok(Object.isFrozen(GOAL_PARAMETERS[primaryGoal]));
  });
}

test("activity selection covers each level exactly once without adding exercise energy", () => {
  const levels = {
    SEDENTARY: 1.4, LIGHTLY_ACTIVE: 1.55, MODERATELY_ACTIVE: 1.75, VERY_ACTIVE: 2, EXTRA_ACTIVE: 2.3,
  } satisfies Record<ActivityLevel, number>;
  for (const activityLevel of Object.keys(levels) as ActivityLevel[]) {
    const multiplier = selectActivityMultiplier(activityLevel);
    assert.equal(multiplier, levels[activityLevel]);
    assert.equal(calculateTdee(1546.875, multiplier), 1546.875 * levels[activityLevel]);
    const tdee = calculateTdee(1546.875, multiplier);
    const active = { ...referenceAssessment, activityLevel };
    const exercise = { exerciseDaysPerWeek: 5, exerciseMinutes: 240, averageDailySteps: 12000 };
    assert.deepEqual(evaluateRecommendation(evaluateEligibility({ ...active, ...exercise }), tdee, fixtureBounds),
      evaluateRecommendation(evaluateEligibility(active), tdee, fixtureBounds));
  }
  assert.equal(selectActivityMultiplier(null), null);
  assert.equal(selectActivityMultiplier(undefined), null);
  const missing = assess({ activityLevel: null });
  assertWithheld(missing);
  assert.equal(missing.bmr, 1546.875);
  assert.equal(missing.activityMultiplier, null);
  assert.equal(missing.tdee, null);
});

test("secondary goals, target weight and target dates never stack or scale parameters", () => {
  const original = assessCandidate({});
  const changed = assessCandidate({
    secondaryGoals: ["FAT_LOSS", "MUSCLE_GAIN"], targetWeightKg: 60, targetDate: "2026-05-16",
  });
  assert.equal(changed.targetCalories, original.targetCalories);
  assert.equal(changed.proteinGrams, original.proteinGrams);
  assert.equal(changed.proteinReferenceWeightKg, 65);
  assertWithheld(assess({ primaryGoal: null, secondaryGoals: ["WEIGHT_LOSS"] }));
});

test("no parameters are selected for a blocked or incomplete evaluation", () => {
  for (const change of [{ primaryGoal: null }, { takesMedication: "YES" }, { isPregnant: "YES" }] as const) {
    const evaluation = evaluateEligibility({ ...referenceAssessment, ...change });
    assert.equal(selectRecommendationParameters(evaluation), null);
    assert.equal(evaluateRecommendation(evaluation, 2300), null);
  }
});

test("muscle gain and recomposition require explicit, consistent training confirmation", () => {
  for (const primaryGoal of ["MUSCLE_GAIN", "BODY_RECOMPOSITION"] as const) {
    for (const training of [
      {}, { resistanceTraining: null }, { resistanceTraining: false },
      { resistanceTraining: true, exerciseDaysPerWeek: 0 }, { resistanceTraining: true, exerciseMinutes: 0 },
    ]) {
      const result = assess({ primaryGoal, ...training, targetWeightKg: null });
      assert.equal(result.eligibilityStatus, "INSUFFICIENT_INFORMATION");
      assert.deepEqual(result.calculationWarnings, ["RESISTANCE_TRAINING_CONFIRMATION_REQUIRED"]);
      assertWithheld(result);
    }
  }
});

test("inconsistent and underweight target weights require review without changing goals", () => {
  for (const [primaryGoal, targetWeightKg] of [
    ["WEIGHT_LOSS", 66], ["FAT_LOSS", 66], ["WEIGHT_GAIN", 64],
    ["MUSCLE_GAIN", 64], ["WEIGHT_MAINTENANCE", 70],
  ] as const) {
    const result = assess({ primaryGoal, targetWeightKg, resistanceTraining: true });
    assert.deepEqual(result.calculationWarnings, ["INCONSISTENT_WEIGHT_GOAL"]);
    assertWithheld(result);
  }
  const unsafe = assess({ primaryGoal: "WEIGHT_GAIN", targetWeightKg: 40 });
  assert.equal(unsafe.eligibilityStatus, "REVIEW_REQUIRED");
  assert.deepEqual(unsafe.calculationWarnings, ["INCONSISTENT_WEIGHT_GOAL", "UNSAFE_WEIGHT_GOAL"]);
  assertWithheld(unsafe);
});

test("target dates must be real date-only values after the supplied assessment date", () => {
  for (const targetDate of ["2026-05-14", "2026-05-15", "2027-02-29", "2027-01-01T00:00:00Z"]) {
    const result = assess({ targetDate });
    assert.deepEqual(result.calculationWarnings, ["TARGET_DATE_INVALID"]);
    assertWithheld(result);
  }
});

test("the energy suitability hook distinguishes pending review from a bounds comparison", () => {
  assert.equal(compareEnergyBounds(1800, null), "UNASSESSED");
  const fixture = { minKcalPerDay: 100, maxKcalPerDay: 200 };
  assert.equal(compareEnergyBounds(100, fixture), "WITHIN");
  assert.equal(compareEnergyBounds(200, fixture), "WITHIN");
  assert.equal(compareEnergyBounds(201, fixture), "OUTSIDE");
  assert.equal(compareEnergyBounds(99, fixture), "OUTSIDE");
  assert.throws(() => compareEnergyBounds(NaN, fixture), RangeError);
  assert.throws(() => compareEnergyBounds(1800, { minKcalPerDay: 200, maxKcalPerDay: 100 }), RangeError);
});

test("unsuitable allocations never return a partial candidate", () => {
  const evaluation = evaluateEligibility(referenceAssessment);
  assert.deepEqual(evaluateRecommendation(evaluation, 2397.65625), {
    warning: "ENERGY_SUITABILITY_UNASSESSED", energySuitability: "UNASSESSED", fields: null, parameters: null,
  });
  assert.deepEqual(evaluateRecommendation(evaluation, 2397.65625, { minKcalPerDay: 1, maxKcalPerDay: 100 }), {
    warning: "ENERGY_TARGET_REVIEW_REQUIRED", energySuitability: "OUTSIDE", fields: null, parameters: null,
  });
  assert.deepEqual(evaluateRecommendation(evaluation, 200, fixtureBounds), {
    warning: "NEGATIVE_CARBOHYDRATE_BALANCE", energySuitability: "WITHIN", fields: null, parameters: null,
  });
  assert.deepEqual(evaluateRecommendation(evaluation, 5000, fixtureBounds), {
    warning: "MACRONUTRIENT_DISTRIBUTION_REVIEW_REQUIRED", energySuitability: "WITHIN", fields: null, parameters: null,
  });
});
