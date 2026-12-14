/** A Gregorian calendar date in YYYY-MM-DD form, without a time or zone. */
export type DateOnlyInput = string;

export type MetabolicEquationVariant = "MALE" | "FEMALE";

export type MifflinStJeorInput = {
  readonly weightKg: number;
  readonly heightCm: number;
  readonly ageYears: number;
  readonly equationVariant: MetabolicEquationVariant;
};

export type CalorieCalculationResult = {
  readonly tdee: number;
  readonly targetCalories: number;
  readonly calorieAdjustment: number;
  readonly calorieAdjustmentPercent: number;
};

export type MacronutrientCalculationInput = {
  readonly targetCalories: number;
  readonly proteinReferenceWeightKg: number;
  readonly proteinFactor: number;
  readonly fatPercentage: number;
};

export type MacronutrientGrams = {
  readonly proteinGrams: number;
  readonly fatGrams: number;
  readonly carbohydrateGrams: number;
};

export type MacronutrientEnergy = {
  readonly proteinCalories: number;
  readonly fatCalories: number;
  readonly carbohydrateCalories: number;
  readonly totalMacroCalories: number;
};

export type MacronutrientDistribution = {
  readonly proteinPercentage: number;
  readonly fatPercentage: number;
  readonly carbohydratePercentage: number;
};

export type MacronutrientCalculationResult =
  MacronutrientGrams & MacronutrientEnergy & MacronutrientDistribution;

export type RangeComparison = "BELOW" | "WITHIN" | "ABOVE";

export type AmdrComparison = {
  readonly protein: RangeComparison;
  readonly fat: RangeComparison;
  readonly carbohydrate: RangeComparison;
};
