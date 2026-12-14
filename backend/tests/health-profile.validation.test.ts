import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createHealthProfileSchema,
  updateHealthProfileSchema,
} from "../src/validations/health-profile.validation.js";

test("create accepts a date-only birthday and trims optional text", () => {
  assert.deepEqual(createHealthProfileSchema.parse({
    dateOfBirth: "1996-02-29",
    country: "  India  ",
    workSchedule: null,
  }), {
    dateOfBirth: "1996-02-29",
    country: "India",
    workSchedule: null,
  });
});

test("create rejects invalid dates, owner IDs, measurements and invalid profile fields", () => {
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(createHealthProfileSchema.safeParse({ dateOfBirth: today }).success, true);

  for (const dateOfBirth of ["0000-01-01", "1900-02-29", "1996-02-30", "9999-01-01", "1996-02-29T00:00:00Z"]) {
    assert.equal(createHealthProfileSchema.safeParse({ dateOfBirth }).success, false, dateOfBirth);
  }

  for (const fields of [
    { userId: 100001 },
    { id: "client-generated-id" },
    { weightKg: 65 },
    { biologicalSex: null },
    { workType: "UNRECOGNIZED" },
    { country: "a".repeat(101) },
    { city: " \t " },
    { occupation: "a".repeat(151) },
    { city: "city\0name" },
  ]) {
    assert.equal(createHealthProfileSchema.safeParse({ dateOfBirth: "1996-02-29", ...fields }).success, false);
  }
});

test("patch requires a field and accepts explicit null only for nullable fields", () => {
  assert.equal(updateHealthProfileSchema.safeParse({}).success, false);
  assert.equal(updateHealthProfileSchema.safeParse({ city: undefined }).success, false);
  assert.equal(updateHealthProfileSchema.safeParse({ dateOfBirth: null }).success, false);
  assert.equal(updateHealthProfileSchema.safeParse({ biologicalSex: null }).success, false);
  assert.deepEqual(updateHealthProfileSchema.parse({ city: null, workLocation: null }), {
    city: null,
    workLocation: null,
  });
});
