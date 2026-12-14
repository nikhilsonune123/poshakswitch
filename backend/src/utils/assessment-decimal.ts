import { Prisma } from "../generated/prisma/client.js";

// All assessment/result DECIMAL columns have at most ten significant digits.
export const decimalNumber = (value: Prisma.Decimal | null): number | null => {
  if (value === null) return null;
  const number = value.toNumber();
  if (!Number.isFinite(number) || !value.equals(number)) {
    throw new RangeError("Invalid stored assessment measurement");
  }
  return number;
};

/** Round once, when converting the engine's result to the destination NUMERIC(p,s). */
export const resultDecimal = (
  value: number | null,
  precision: number,
  scale: number,
  domain: "positive" | "nonnegative" | "signed" | "percentage" = "positive"
): Prisma.Decimal | null => {
  if (value === null) return null;
  if (!Number.isFinite(value) || (domain !== "signed" && value < 0) ||
      (domain === "percentage" && value > 100)) {
    throw new RangeError("Invalid assessment result");
  }
  const rounded = new Prisma.Decimal(value).toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
  if (rounded.abs().gte(10 ** (precision - scale)) || (domain === "positive" && rounded.isZero())) {
    throw new RangeError("Assessment result outside storage range");
  }
  return rounded;
};
