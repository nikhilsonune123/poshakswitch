export const KCAL_PER_GRAM = Object.freeze({
  protein: 4,
  carbohydrate: 4,
  fat: 9,
});

export const ADULT_BMI_THRESHOLDS = Object.freeze({
  normalWeight: 18.5,
  overweight: 25,
  obesityClass1: 30,
  obesityClass2: 35,
  obesityClass3: 40,
});

export const ASIAN_BMI_ACTION_POINTS = Object.freeze([23, 27.5] as const);

// Inclusive adult reference intervals in percentage points of energy.
export const ADULT_AMDR = Object.freeze({
  protein: Object.freeze({ min: 10, max: 35 }),
  fat: Object.freeze({ min: 20, max: 35 }),
  carbohydrate: Object.freeze({ min: 45, max: 65 }),
});
