export const finite = (value: number, name: string): number => {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`);
  }
  return value;
};

export const positive = (value: number, name: string): number => {
  if (finite(value, name) <= 0) {
    throw new RangeError(`${name} must be positive`);
  }
  return value;
};

export const nonNegative = (value: number, name: string): number => {
  if (finite(value, name) < 0) {
    throw new RangeError(`${name} must be nonnegative`);
  }
  return value;
};

export const percentage = (value: number, name: string): number => {
  if (nonNegative(value, name) > 100) {
    throw new RangeError(`${name} must not exceed 100`);
  }
  return value;
};

// Allow a few binary64 rounding steps, scaled to the quantity being balanced.
export const roundoffTolerance = (total: number): number =>
  4 * Number.EPSILON * positive(total, "total");
