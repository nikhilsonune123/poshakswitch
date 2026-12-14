import type { DateOnlyInput } from "../../types/nutrition.type.js";

const calendarYear = (value: DateOnlyInput): number => {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError("Expected a YYYY-MM-DD date with a positive year");
  }

  // Reject rollover dates such as 2025-02-29, which Date normalizes to March 1.
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Invalid calendar date");
  }
  return date.getUTCFullYear();
};

/** Completed years. February 29 birthdays advance on March 1 in non-leap years. */
export const calculateAge = (
  dateOfBirth: DateOnlyInput,
  assessmentDate: DateOnlyInput
): number => {
  const birthYear = calendarYear(dateOfBirth);
  const assessmentYear = calendarYear(assessmentDate);
  if (dateOfBirth > assessmentDate) {
    throw new RangeError("Birth date cannot be after the assessment date");
  }

  const beforeBirthday = assessmentDate.slice(5) < dateOfBirth.slice(5);
  return assessmentYear - birthYear - (beforeBirthday ? 1 : 0);
};
