import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateBmi,
  classifyAdultBmi,
  getAsianBmiActionPoint,
} from "../src/calculations/nutrition/bmi.js";
import { calculateMifflinStJeor } from "../src/calculations/nutrition/bmr.js";
import { calculateTargetCalories } from "../src/calculations/nutrition/calories.js";
import {
  calculateCarbohydrateCalories,
  calculateCarbohydrateGrams,
} from "../src/calculations/nutrition/carbohydrates.js";
import { calculateFatCalories, calculateFatGrams } from "../src/calculations/nutrition/fat.js";
import {
  calculateEnergyPercentage,
  calculateMacroCalories,
  calculateMacronutrients,
  compareAdultAmdr,
} from "../src/calculations/nutrition/macros.js";
import { calculateProteinCalories, calculateProteinGrams } from "../src/calculations/nutrition/protein.js";
import { calculateTdee } from "../src/calculations/nutrition/tdee.js";

const closeTo = (actual: number, expected: number): void => {
  const tolerance = 1e-12 * Math.max(1, Math.abs(expected));
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
};

const invalidQuantities = [-1, NaN, Infinity, -Infinity];

test("protein uses the supplied reference weight and factor without rounding", () => {
  closeTo(calculateProteinGrams(62.5, 1.35), 84.375);
  for (const invalid of [0, ...invalidQuantities]) {
    assert.throws(() => calculateProteinGrams(invalid, 1.2), RangeError);
    assert.throws(() => calculateProteinGrams(65, invalid), RangeError);
  }
  assert.throws(() => calculateProteinGrams(Number.MAX_VALUE, 2), RangeError);
});

test("fat uses percentage points, including both endpoints", () => {
  assert.equal(calculateFatGrams(1800, 0), 0);
  assert.equal(calculateFatGrams(1800, 30), 60);
  assert.equal(calculateFatGrams(1800, 100), 200);
  for (const invalid of [100.01, ...invalidQuantities]) {
    assert.throws(() => calculateFatGrams(1800, invalid), RangeError);
  }
  for (const invalid of [0, ...invalidQuantities]) {
    assert.throws(() => calculateFatGrams(invalid, 30), RangeError);
  }
});

test("carbohydrate receives all remaining energy, including exactly zero", () => {
  assert.equal(calculateCarbohydrateGrams(2000, 100, 60), 265);
  assert.equal(calculateCarbohydrateGrams(1300, 100, 100), 0);
  assert.equal(calculateCarbohydrateGrams(2000, 0, 0), 500);
});

test("only representation error is tolerated at the carbohydrate boundary", () => {
  // 0.16 + 0.54 = 0.70 exactly in decimal; binary64 subtraction leaves a negative residual.
  assert.equal(calculateCarbohydrateGrams(0.7, 0.04, 0.06), 0);
  assert.ok(calculateCarbohydrateGrams(0.700000000001, 0.04, 0.06) > 0);
  assert.throws(() => calculateCarbohydrateGrams(0.699999999999, 0.04, 0.06), RangeError);
  assert.throws(() => calculateCarbohydrateGrams(1200, 100, 100), RangeError);
  assert.throws(() => calculateCarbohydrateGrams(1e-20, 1e-20, 0), RangeError);
});

test("carbohydrate rejects nonpositive targets and invalid gram quantities", () => {
  assert.throws(() => calculateCarbohydrateGrams(0, 0, 0), RangeError);
  for (const invalid of invalidQuantities) {
    assert.throws(() => calculateCarbohydrateGrams(invalid, 0, 0), RangeError);
    assert.throws(() => calculateCarbohydrateGrams(2000, invalid, 0), RangeError);
    assert.throws(() => calculateCarbohydrateGrams(2000, 0, invalid), RangeError);
  }
});

test("energy conversions use 4/9/4 kcal per gram and reject invalid inputs or overflow", () => {
  assert.equal(calculateProteinCalories(12.5), 50);
  assert.equal(calculateFatCalories(12.5), 112.5);
  assert.equal(calculateCarbohydrateCalories(12.5), 50);
  for (const convert of [calculateProteinCalories, calculateFatCalories, calculateCarbohydrateCalories]) {
    assert.equal(convert(0), 0);
    for (const invalid of [...invalidQuantities, Number.MAX_VALUE]) {
      assert.throws(() => convert(invalid), RangeError);
    }
  }
});

test("macro energy totals include all contributions and reject overflow in the sum", () => {
  assert.deepEqual(calculateMacroCalories({ proteinGrams: 75, fatGrams: 60, carbohydrateGrams: 290 }), {
    proteinCalories: 300,
    fatCalories: 540,
    carbohydrateCalories: 1160,
    totalMacroCalories: 2000,
  });
  assert.throws(() => calculateMacroCalories({
    proteinGrams: 3e307, fatGrams: 0, carbohydrateGrams: 3e307,
  }), RangeError);
});

test("energy percentages require a positive total and a valid share of that total", () => {
  assert.equal(calculateEnergyPercentage(0, 2000), 0);
  assert.equal(calculateEnergyPercentage(2000, 2000), 100);
  closeTo(calculateEnergyPercentage(1, 3), 33.33333333333333);
  assert.throws(() => calculateEnergyPercentage(0, 0), RangeError);
  assert.throws(() => calculateEnergyPercentage(2001, 2000), RangeError);
  for (const invalid of invalidQuantities) {
    assert.throws(() => calculateEnergyPercentage(invalid, 2000), RangeError);
    assert.throws(() => calculateEnergyPercentage(1, invalid), RangeError);
  }
});

test("macro composition respects explicit inputs and rejects incompatible allocations", () => {
  const input = Object.freeze({
    targetCalories: 2000, proteinReferenceWeightKg: 60, proteinFactor: 1.25, fatPercentage: 27,
  });
  const result = calculateMacronutrients(input);
  closeTo(result.proteinPercentage, 15);
  closeTo(result.fatPercentage, 27);
  closeTo(result.carbohydratePercentage, 58);
  closeTo(result.totalMacroCalories, 2000);
  assert.throws(() => calculateMacronutrients({ ...input, fatPercentage: 100 }), RangeError);
  assert.throws(() => calculateMacronutrients({ ...input, proteinFactor: 0 }), RangeError);
});

test("adult AMDR comparison includes all six endpoints", () => {
  for (const [proteinPercentage, fatPercentage, carbohydratePercentage] of [
    [10, 25, 65], [35, 20, 45], [20, 35, 45],
  ]) {
    assert.deepEqual(compareAdultAmdr({ proteinPercentage, fatPercentage, carbohydratePercentage }), {
      protein: "WITHIN", fat: "WITHIN", carbohydrate: "WITHIN",
    });
  }
});

test("a computed boundary share is not flagged because of floating-point noise", () => {
  const result = calculateMacronutrients({
    targetCalories: 2411.99, proteinReferenceWeightKg: 211.049125, proteinFactor: 1, fatPercentage: 20,
  });
  closeTo(result.carbohydratePercentage, 45);
  assert.equal(compareAdultAmdr(result).carbohydrate, "WITHIN");
});

test("adult AMDR comparison identifies direction without altering the shares", () => {
  for (const [proteinPercentage, fatPercentage, carbohydratePercentage, protein, fat, carbohydrate] of [
    [9.999, 24, 66.001, "BELOW", "WITHIN", "ABOVE"],
    [35.001, 19.999, 45, "ABOVE", "BELOW", "WITHIN"],
    [20, 35.001, 44.999, "WITHIN", "ABOVE", "BELOW"],
  ] as const) {
    const shares = Object.freeze({ proteinPercentage, fatPercentage, carbohydratePercentage });
    assert.deepEqual(compareAdultAmdr(shares), { protein, fat, carbohydrate });
  }
});

test("AMDR rejects invalid percentages and unbalanced distributions", () => {
  for (const [proteinPercentage, fatPercentage, carbohydratePercentage] of [
    [10, 20, 45], [35, 35, 65], [-1, 36, 65], [30, NaN, 70], [0, 0, Infinity],
  ]) {
    assert.throws(() => compareAdultAmdr({
      proteinPercentage, fatPercentage, carbohydratePercentage,
    }), RangeError);
  }
});

test("reference calculation preserves precision from measurements through calorie balance", () => {
  const bmi = calculateBmi(65, 165.1);
  closeTo(bmi, 23.846201538556922);
  assert.equal(classifyAdultBmi(bmi), "NORMAL_WEIGHT");
  assert.equal(getAsianBmiActionPoint(bmi), 23);

  const ree = calculateMifflinStJeor({
    weightKg: 65, heightCm: 165.1, ageYears: 28, equationVariant: "MALE",
  });
  const tdee = calculateTdee(ree, 1.55);
  const calories = calculateTargetCalories(tdee, -10);
  closeTo(ree, 1546.875);
  closeTo(tdee, 2397.65625);
  closeTo(calories.targetCalories, 2157.890625);
  closeTo(calories.calorieAdjustment, -239.765625);

  const macros = calculateMacronutrients({
    targetCalories: calories.targetCalories,
    proteinReferenceWeightKg: 65,
    proteinFactor: 1.2,
    fatPercentage: 30,
  });
  closeTo(macros.proteinGrams, 78);
  closeTo(macros.fatGrams, 71.9296875);
  closeTo(macros.carbohydrateGrams, 299.630859375);
  closeTo(macros.proteinPercentage, 14.45856413598349);
  closeTo(macros.fatPercentage, 30);
  closeTo(macros.carbohydratePercentage, 55.541435864016506);
  closeTo(macros.proteinPercentage + macros.fatPercentage + macros.carbohydratePercentage, 100);
  closeTo(macros.totalMacroCalories, calories.targetCalories);
  closeTo(4 * macros.proteinGrams + 9 * macros.fatGrams + 4 * macros.carbohydrateGrams, calories.targetCalories);
});
