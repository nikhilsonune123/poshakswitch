import { z } from "zod";

import {
  BiologicalSex,
  WorkLocation,
  WorkSchedule,
  WorkType,
} from "../generated/prisma/enums.js";

const dateOfBirth = z.iso.date().refine(
  (value) => !value.startsWith("0000-") && value <= new Date().toISOString().slice(0, 10),
  "Date of birth must be a valid date on or before today (UTC)"
);

const optionalText = (max: number) =>
  z.string().trim().min(1).max(max)
    .refine((value) => !value.includes("\0"), "Text must not contain null characters")
    .nullish();

export const createHealthProfileSchema = z.strictObject({
  dateOfBirth,
  biologicalSex: z.enum(BiologicalSex).optional(),
  country: optionalText(100),
  city: optionalText(100),
  occupation: optionalText(150),
  workType: z.enum(WorkType).nullish(),
  workSchedule: z.enum(WorkSchedule).nullish(),
  workLocation: z.enum(WorkLocation).nullish(),
});

export const updateHealthProfileSchema = createHealthProfileSchema.partial().refine(
  (data) => Object.values(data).some((value) => value !== undefined),
  "At least one field must be provided"
);
