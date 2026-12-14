import type { ActivityLevel } from "../generated/prisma/enums.js";

// Provisional PoshakSwitch defaults, not an official WHO five-category scale.
export const ACTIVITY_MULTIPLIERS = Object.freeze({
  SEDENTARY: 1.40,
  LIGHTLY_ACTIVE: 1.55,
  MODERATELY_ACTIVE: 1.75,
  VERY_ACTIVE: 2.00,
  EXTRA_ACTIVE: 2.30,
} satisfies Record<ActivityLevel, number>);
