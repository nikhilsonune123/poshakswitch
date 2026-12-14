import type { z } from "zod";

import type {
  createHealthProfileSchema,
  updateHealthProfileSchema,
} from "../validations/health-profile.validation.js";

export type CreateHealthProfileDto = z.infer<typeof createHealthProfileSchema>;
export type UpdateHealthProfileDto = z.infer<typeof updateHealthProfileSchema>;

export type HealthProfileResponseDto = Required<Omit<CreateHealthProfileDto, "dateOfBirth">> & {
  id: string;
  dateOfBirth: string;
  createdAt: string;
  updatedAt: string;
};
