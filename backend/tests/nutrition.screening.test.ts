import assert from "node:assert/strict";
import { test } from "node:test";

import { calculateAge } from "../src/calculations/nutrition/age.js";
import {
  calculateWaistHeightRatio,
  calculateWaistHipRatio,
} from "../src/calculations/nutrition/anthropometry.js";
import {
  calculateBmi,
  classifyAdultBmi,
  getAsianBmiActionPoint,
} from "../src/calculations/nutrition/bmi.js";

test("age counts completed birthdays relative to the supplied assessment date", () => {
  assert.equal(calculateAge("1996-05-15", "2026-05-14"), 29);
  assert.equal(calculateAge("1996-05-15", "2026-05-15"), 30);
  assert.equal(calculateAge("1996-05-15", "2026-05-16"), 30);
  assert.equal(calculateAge("2026-05-15", "2026-05-15"), 0);
  assert.equal(calculateAge("1920-12-31", "2020-01-01"), 99);
});

test("February 29 advances on the leap birthday or March 1 in other years", () => {
  assert.equal(calculateAge("2000-02-29", "2024-02-28"), 23);
  assert.equal(calculateAge("2000-02-29", "2024-02-29"), 24);
  assert.equal(calculateAge("2000-02-29", "2025-02-28"), 24);
  assert.equal(calculateAge("2000-02-29", "2025-03-01"), 25);
});

test("calendar age is independent of the local time zone", (context) => {
  const original = process.env.TZ;
  context.after(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Kiritimati"]) {
    process.env.TZ = zone;
    assert.equal(calculateAge("2000-03-01", "2023-03-01"), 23);
    assert.equal(calculateAge("2000-02-29", "2023-02-28"), 22);
  }
});

test("age rejects reversed, impossible and non-date-only inputs on either side", () => {
  assert.throws(() => calculateAge("2026-05-16", "2026-05-15"), RangeError);
  for (const invalid of [
    "", "0000-01-01", "1900-02-29", "2025-02-29", "2024-04-31", "2024-13-01",
    "2024-01-00", "2024-2-01", "2024-02-01T00:00:00Z", "2024-02-01+03:00",
  ]) {
    assert.throws(() => calculateAge(invalid, "2030-01-01"), RangeError);
    assert.throws(() => calculateAge("0001-01-01", invalid), RangeError);
  }
});

test("BMI converts centimetres to metres and retains values just below a cutoff", () => {
  assert.ok(Math.abs(calculateBmi(72, 180) - 22.22222222222222) < 1e-12);
  const bmi = calculateBmi(99.9996, 200);
  assert.equal(bmi.toFixed(2), "25.00");
  assert.equal(classifyAdultBmi(bmi), "NORMAL_WEIGHT");
});

test("decimal measurements land exactly on international and Asian BMI boundaries", () => {
  // All exact two-decimal measurement pairs at the seven cutoffs from 120 to 210 cm.
  let pairs = 0;
  for (const cutoff of [18.5, 23, 25, 27.5, 30, 35, 40]) {
    for (let h = 12000; h <= 21000; h++) {
      const hundredthsKg = cutoff * h * h / 1_000_000;
      if (!Number.isInteger(hundredthsKg)) continue;
      const bmi = calculateBmi(hundredthsKg / 100, h / 100);
      assert.equal(bmi, cutoff, `${hundredthsKg / 100} kg at ${h / 100} cm`);
      assert.equal(classifyAdultBmi(bmi), classifyAdultBmi(cutoff));
      assert.equal(getAsianBmiActionPoint(bmi), getAsianBmiActionPoint(cutoff));
      assert.ok(calculateBmi((hundredthsKg - 1) / 100, h / 100) < cutoff);
      assert.ok(calculateBmi((hundredthsKg + 1) / 100, h / 100) > cutoff);
      pairs++;
    }
  }
  assert.equal(pairs, 105);
  assert.ok(calculateBmi(76.79999, 160) < 30);
  assert.ok(calculateBmi(76.8, 160.00001) < 30);
});

for (const [threshold, below, reached] of [
  [18.5, "UNDERWEIGHT", "NORMAL_WEIGHT"],
  [25, "NORMAL_WEIGHT", "OVERWEIGHT"],
  [30, "OVERWEIGHT", "OBESITY_CLASS_1"],
  [35, "OBESITY_CLASS_1", "OBESITY_CLASS_2"],
  [40, "OBESITY_CLASS_2", "OBESITY_CLASS_3"],
] as const) {
  test(`adult BMI immediately below, at and above ${threshold}`, () => {
    const delta = threshold * Number.EPSILON;
    assert.equal(classifyAdultBmi(threshold - delta), below);
    assert.equal(classifyAdultBmi(threshold), reached);
    assert.equal(classifyAdultBmi(threshold + delta), reached);
  });
}

test("Asian action points are independent of the international BMI categories", () => {
  for (const [threshold, below] of [[23, null], [27.5, 23]] as const) {
    const delta = threshold * Number.EPSILON;
    assert.equal(getAsianBmiActionPoint(threshold - delta), below);
    assert.equal(getAsianBmiActionPoint(threshold), threshold);
    assert.equal(getAsianBmiActionPoint(threshold + delta), threshold);
  }
  assert.equal(getAsianBmiActionPoint(40), 27.5);
  assert.equal(classifyAdultBmi(23), "NORMAL_WEIGHT");
  assert.equal(classifyAdultBmi(27.5), "OVERWEIGHT");
});

const invalidMeasurements = [0, -1, NaN, Infinity, -Infinity];

test("BMI rejects invalid measurements, invalid classification inputs and overflow", () => {
  for (const invalid of invalidMeasurements) {
    assert.throws(() => calculateBmi(invalid, 165), RangeError);
    assert.throws(() => calculateBmi(65, invalid), RangeError);
    assert.throws(() => classifyAdultBmi(invalid), RangeError);
    assert.throws(() => getAsianBmiActionPoint(invalid), RangeError);
  }
  assert.throws(() => calculateBmi(Number.MAX_VALUE, 10), RangeError);
  assert.throws(() => calculateBmi(65, Number.MIN_VALUE), RangeError);
});

test("anthropometry returns raw dimensionless ratios", () => {
  assert.equal(calculateWaistHipRatio(80, 100), 0.8);
  assert.ok(Math.abs(calculateWaistHeightRatio(82, 174) - 0.47126436781609193) < 1e-15);
});

test("both ratios reject invalid measurements, zero denominators and overflow", () => {
  for (const ratio of [calculateWaistHipRatio, calculateWaistHeightRatio]) {
    for (const invalid of invalidMeasurements) {
      assert.throws(() => ratio(invalid, 100), RangeError);
      assert.throws(() => ratio(80, invalid), RangeError);
    }
    assert.throws(() => ratio(Number.MAX_VALUE, 0.5), RangeError);
  }
});
