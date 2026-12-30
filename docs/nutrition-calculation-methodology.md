# Know Your Body: calculation methodology

Stage 4 provides independent mathematical functions in [`backend/src/calculations/nutrition`](../backend/src/calculations/nutrition).
Callers supply every parameter. No function chooses a goal, equation variant, activity level,
calorie adjustment, reference weight or macro allocation. The functions do not assess clinical eligibility.
The assessment entry point orchestrates these helpers using the separate
[eligibility and recommendation policies](nutrition-recommendation-policy.md).

## Formula and function reference

The function names identify the calculations below. Inputs and outputs are numbers unless noted.
Energy is in kcal/day, mass in kg, lengths in cm, macronutrients in g/day and energy shares in
percentage points. See [the TypeScript types](../backend/src/types/nutrition.type.ts) for result fields.

| Function | Method and output |
|---|---|
| `calculateAge(dateOfBirth, assessmentDate)` | Completed years between Gregorian `YYYY-MM-DD` strings, years 0001–9999. Compares month and day after UTC date validation. February 29 birthdays advance on March 1 in non-leap years. No system clock or age policy. |
| `calculateBmi(weightKg, heightCm)` | `weightKg / (heightCm / 100)²`, in kg/m². |
| `classifyAdultBmi(bmi)` | Unrounded BMI: `<18.5` underweight, `[18.5,25)` normal weight, `[25,30)` overweight, `[30,35)` obesity class 1, `[35,40)` class 2, `≥40` class 3. |
| `getAsianBmiActionPoint(bmi)` | Highest of the two supported screening points reached (`23` or `27.5`), otherwise `null`. Independent of international classification. |
| `calculateWaistHipRatio(waistCm, hipCm)` / `calculateWaistHeightRatio(waistCm, heightCm)` | Waist divided by hip or height, respectively. Dimensionless, with no risk interpretation. |
| `calculateMifflinStJeor({ weightKg, heightCm, ageYears, equationVariant })` | Simplified Mifflin–St Jeor: `10 × kg + 6.25 × cm − 5 × completed years`, plus `5` for `MALE` or minus `161` for `FEMALE`. Estimates **resting energy expenditure (REE)**; `bmr` is the existing storage field name, not a measurement of basal metabolism. |
| `calculateTdee(restingEnergyExpenditure, activityMultiplier)` | REE × dimensionless multiplier. Activity is included once; do not add exercise energy again. |
| `calculateTargetCalories(tdee, adjustmentPercent)` | Target = `tdee × (1 + adjustmentPercent / 100)`. Returns TDEE, target, signed kcal difference `target − tdee` and the signed percentage points (e.g. `−10`). |
| `calculateProteinGrams(referenceWeightKg, proteinFactor)` | Reference weight × supplied factor in g/kg/day. |
| `calculateFatGrams(targetCalories, fatPercentage)` | `targetCalories × (fatPercentage / 100) / 9`. |
| `calculateCarbohydrateGrams(targetCalories, proteinGrams, fatGrams)` | `(targetCalories − 4 × proteinGrams − 9 × fatGrams) / 4`. |
| `calculateProteinCalories(grams)`, `calculateFatCalories(grams)`, `calculateCarbohydrateCalories(grams)` | Multiply by 4, 9 and 4 kcal/g, respectively. |
| `calculateMacroCalories({ proteinGrams, fatGrams, carbohydrateGrams })` | Per-nutrient energy and total energy from these three sources only. |
| `calculateEnergyPercentage(nutrientCalories, totalMacroCalories)` | `100 × nutrientCalories / totalMacroCalories`; requires a positive total. |
| `calculateMacronutrients({ targetCalories, proteinReferenceWeightKg, proteinFactor, fatPercentage })` | Combines the supplied inputs into gram quantities, energy contributions, total energy and actual percentage shares. Checks energy balance and a 100% total. |
| `compareAdultAmdr({ proteinPercentage, fatPercentage, carbohydratePercentage })` | Reports `BELOW`, `WITHIN` or `ABOVE` per nutrient. Inclusive adult DRI reference ranges: protein 10–35%, fat 20–35%, carbohydrate 45–65%. |

## Precision and errors

- Calculations use JavaScript binary64 numbers without display or database rounding. Decimal conversion and presentation belong at the application boundary.
- From calculation version `1.0.1-draft`, two-decimal measurements use the same BMI equation as a ratio of exact integers: `(hundredths of kg × 1,000,000) / (hundredths of cm)²`. For the stored input range both products are safe integers, so an exact cutoff such as 76.80 kg at 160 cm gives 30, not a value just below 30. This applies to current and goal BMI. Higher-precision inputs are not truncated. Earlier stored results are read as recorded.
- `RangeError` signals invalid dates, unsupported variants, non-finite quantities or results, invalid signs, invalid energy shares, or inconsistent allocations. Only a signed adjustment can be negative. Its target must stay positive; there is no clinical calorie floor.
- Rounding tolerance is `4 × Number.EPSILON × scale`. For calorie balance the scale is the target; for percentage totals it is 100; for an AMDR edge it is the edge itself. Only a negative carbohydrate energy residual within that tolerance is treated as zero. Larger deficits throw. BMI comparisons use **no tolerance**.
- Example fixture: `65 kg`, `165.1 cm`, `28 years`, `MALE`, multiplier `1.55`, adjustment `−10`, reference `65 kg`, factor `1.2`, fat `30%`. BMI is `23.846201538556922`; REE `1546.875`, TDEE `2397.65625`, target `2157.890625`, difference `−239.765625` kcal/day. Protein `78`, fat `71.9296875` and carbohydrate `299.630859375` g/day reproduce the target exactly.

The arithmetic example is an internal fixture, not an API recommendation. The assessment
mapper rounds once on persistence using decimal half-up (ties away from zero); the
[API reference](nutrition-assessment-api.md#completion-calculation-and-responses) specifies
the scales. BMI and goal decisions use the unrounded values. Heights and circumferences
are supplied in centimetres; BMI converts height to metres, and waist ratios divide two
lengths in the same unit. The API returns numeric values without fixed trailing zeros.

## QUICK and DETAILED assessment inputs

Both questionnaire types use the same implementation and minimum finalization inputs:
the stored UTC assessment date, birth date, completed age and biological sex snapshot,
height in cm, weight in kg, activity level, primary goal, and the seven screening answers.
Readiness and eligibility checks also apply, including any goal-specific requirements.
Drafts can be incomplete and still return available independent screening metrics.

Optional measurements such as waist and hip enable applicable ratios; optional goal,
activity, recent weight-change and other fields support the current readiness rules
where defined. DETAILED can collect optional questionnaire sections; no separate
formula or extra required section is selected by its type. Free-text notes do not select
equations or determine eligibility. The [questionnaire contract](nutrition-assessment-api.md#questionnaire-100)
lists all fields. Asian BMI action points are an explicit engine opt-in; the current HTTP
API does not offer that opt-in or infer it from location.

Screening measures can survive withholding. Expenditure estimates are separate from
candidate calorie/macro outputs and are also withheld in the unassessed energy scenario.
The current API does not release new personalized calorie or macro targets.

## Evidence and limitations

- [WHO, *Obesity: preventing and managing the global epidemic*, TRS 894 (2000)](https://iris.who.int/handle/10665/42330) and the [WHO Expert Consultation (2004)](https://doi.org/10.1016/S0140-6736(03)15268-3). BMI is a screening measure, not a diagnosis. The two additional action points are a subset of those discussed in 2004. The caller determines whether adult screening and these points apply; the engine does not infer ethnicity or classify children.
- [Mifflin et al. (1990)](https://doi.org/10.1093/ajcn/51.2.241) reported the simplified REE equations in healthy subjects aged 19–78. A valid arithmetic result does not establish applicability to an individual.
- [FAO/WHO/UNU, *Human energy requirements* (2004), chapter 5](https://www.fao.org/4/y5686e/y5686e07.htm) describes physical activity level relative to BMR. Applying a multiplier to estimated REE here is an approximation. The [PoshakSwitch defaults](../backend/src/constants/activity.constants.ts) `1.40`, `1.55`, `1.75`, `2.00`, `2.30` are provisional product values, not an official WHO five-category scale.
- Health Canada DRI tables: [energy conversions](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables.html) and [adult AMDRs, age 19+](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/reference-values-macronutrients.html). A distribution inside those ranges does not establish nutritional adequacy.

Clinical validity, local applicability of the reference ranges and the provisional activity mapping require professional review before public use.

Run the calculation tests from the repository root without PostgreSQL or application credentials:

```sh
node --import tsx --test backend/tests/nutrition.*.test.ts
```
