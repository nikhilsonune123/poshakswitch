import { z } from "zod";

import {
  BiologicalSex,
  WorkLocation,
  WorkSchedule,
  WorkType,
} from "../generated/prisma/enums.js";
import { databaseText } from "./shared.validation.js";

const dateOfBirth = z.iso.date().refine(
  (value) => !value.startsWith("0000-") && value <= new Date().toISOString().slice(0, 10),
  "Date of birth must be a valid date on or before today (UTC)"
);

export const createHealthProfileSchema = z.strictObject({
  dateOfBirth,
  biologicalSex: z.enum(BiologicalSex).optional(),
  country: databaseText(100).nullish(),
  city: databaseText(100).nullish(),
  occupation: databaseText(150).nullish(),
  workType: z.enum(WorkType).nullish(),
  workSchedule: z.enum(WorkSchedule).nullish(),
  workLocation: z.enum(WorkLocation).nullish(),
});

export const updateHealthProfileSchema = createHealthProfileSchema.partial().refine(
  (data) => Object.values(data).some((value) => value !== undefined),
  "At least one field must be provided"
);
