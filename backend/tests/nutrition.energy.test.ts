import assert from "node:assert/strict";
import { test } from "node:test";

import { calculateMifflinStJeor } from "../src/calculations/nutrition/bmr.js";
import { calculateTargetCalories } from "../src/calculations/nutrition/calories.js";
import { calculateTdee } from "../src/calculations/nutrition/tdee.js";
import { ACTIVITY_MULTIPLIERS } from "../src/constants/activity.constants.js";

const input = Object.freeze({
  weightKg: 70,
  heightCm: 180,
  ageYears: 35,
  equationVariant: "MALE",
});

const invalidPositive = [0, -1, NaN, Infinity, -Infinity];

test("Mifflin–St Jeor evaluates only the supplied equation variant", () => {
  assert.equal(calculateMifflinStJeor(input), 1655);
  assert.equal(calculateMifflinStJeor({ ...input, equationVariant: "FEMALE" }), 1489);
});

test("Mifflin–St Jeor never falls back for missing or unsupported variants", () => {
  // Exercise untyped runtime inputs outside the equation variant union.
  for (const equationVariant of [undefined, "NOT_SPECIFIED", "INTERSEX", "male", "toString"]) {
    assert.throws(
      () => Reflect.apply(calculateMifflinStJeor, undefined, [{ ...input, equationVariant }]),
      RangeError
    );
  }
});

test("REE requires positive measurements and a nonnegative whole age", () => {
  for (const invalid of invalidPositive) {
    assert.throws(() => calculateMifflinStJeor({ ...input, weightKg: invalid }), RangeError);
    assert.throws(() => calculateMifflinStJeor({ ...input, heightCm: invalid }), RangeError);
  }
  for (const ageYears of [-1, 28.5, NaN, Infinity, -Infinity]) {
    assert.throws(() => calculateMifflinStJeor({ ...input, ageYears }), RangeError);
  }
});

test("REE rejects zero, negative and non-finite results", () => {
  assert.throws(() => calculateMifflinStJeor({ ...input, ageYears: 366 }), RangeError);
  assert.throws(() => calculateMifflinStJeor({ ...input, ageYears: 367 }), RangeError);
  assert.throws(() => calculateMifflinStJeor({ ...input, heightCm: Number.MAX_VALUE }), RangeError);
});

test("TDEE applies each provisional multiplier once and also accepts other explicit factors", () => {
  for (const [level, expected] of [
    ["SEDENTARY", 2100],
    ["LIGHTLY_ACTIVE", 2325],
    ["MODERATELY_ACTIVE", 2625],
    ["VERY_ACTIVE", 3000],
    ["EXTRA_ACTIVE", 3450],
  ] as const) {
    assert.ok(Math.abs(calculateTdee(1500, ACTIVITY_MULTIPLIERS[level]) - expected) < 1e-10);
  }
  assert.equal(calculateTdee(1500, 1.25), 1875);
});

test("TDEE rejects invalid energy, invalid multipliers, overflow and underflow to zero", () => {
  for (const invalid of invalidPositive) {
    assert.throws(() => calculateTdee(invalid, 1.4), RangeError);
    assert.throws(() => calculateTdee(1500, invalid), RangeError);
  }
  assert.throws(() => calculateTdee(Number.MAX_VALUE, 2), RangeError);
  assert.throws(() => calculateTdee(Number.MIN_VALUE, 0.25), RangeError);
});

test("calorie targets preserve percentage points and signed kcal adjustments", () => {
  for (const [points, expected] of [[0, 2000], [-10, 1800], [10, 2200], [0.5, 2010], [125, 4500]]) {
    const result = calculateTargetCalories(2000, points);
    assert.equal(result.tdee, 2000);
    assert.equal(result.calorieAdjustmentPercent, points);
    assert.ok(Math.abs(result.targetCalories - expected) < 1e-10);
    assert.equal(result.calorieAdjustment, result.targetCalories - result.tdee);
    assert.ok(Math.abs(result.calorieAdjustment - (expected - 2000)) < 1e-10);
  }
});

test("calorie targets reject invalid TDEE, invalid adjustments and nonpositive results", () => {
  for (const invalid of invalidPositive) {
    assert.throws(() => calculateTargetCalories(invalid, 0), RangeError);
  }
  for (const invalid of [-100, -101, NaN, Infinity, -Infinity]) {
    assert.throws(() => calculateTargetCalories(2000, invalid), RangeError);
  }
  assert.throws(() => calculateTargetCalories(Number.MAX_VALUE, 10), RangeError);
});
