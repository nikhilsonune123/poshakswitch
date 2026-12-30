# Know Your Body: nutrition eligibility and recommendations

**Current draft: calculation `1.0.2-draft`; overall and recommendation policy
`1.0.1-draft`; screening eligibility policy `1.0.0-draft`.** The policies are provisional
and have not received professional clinical validation. `ELIGIBLE` is a software decision,
not medical clearance or nutritional adequacy. Professionally approved energy suitability
bounds are not configured, so new personalized targets remain withheld.

The [Stage 4 methodology](nutrition-calculation-methodology.md) documents the equations,
units, numerical tolerances and sources for REE, BMI, activity and adult AMDRs. Stage 5 calls
those functions without changing their mathematics. The eligibility gates, activity mapping,
goal adjustments, reference weight, protein factors, fat allocation and decision to withhold
targets are provisional PoshakSwitch product decisions. They have not been clinically validated.

## Calculation boundary

The entry point is [`calculateNutritionAssessment`](../backend/src/calculations/nutrition/assessment.ts).
It takes a [typed projection](../backend/src/types/nutrition-assessment.type.ts) of one assessment
revision. It has no database, HTTP, environment or clock dependency and assigns no IDs or timestamps.
The same inputs and retained implementation produce the same result.

| Function | Result |
|---|---|
| `validateAssessmentInput(input: NutritionAssessmentInput)` | Validated assessment, invalid field names and storage overflow flag |
| `evaluateEligibility(input: NutritionAssessmentInput)` | `EligibilityEvaluation`: sanitized projection, completed age, suitable equation variant, screening metrics and preliminary `EligibilityResult` |
| `resolveEligibility(findings: Findings)` | `EligibilityResult` using all warning severities, including after a late failure |
| `selectActivityMultiplier(level: ActivityLevel \| null \| undefined)` | `number \| null` |
| `selectRecommendationParameters(evaluation: EligibilityEvaluation)` | `RecommendationParameters \| null` |
| `compareEnergyBounds(targetCalories: number, bounds: ReviewedEnergyBounds \| null)` | `UNASSESSED`, `OUTSIDE` or `WITHIN` |
| `evaluateRecommendation(evaluation: EligibilityEvaluation, tdee: number)` | Complete `RecommendationOutcome`, a warning with null fields and parameters, or `null` if ineligible |
| `calculateNutritionAssessment(input: NutritionAssessmentInput)` | `NutritionAssessmentResult` with **final** eligibility and all calculated result columns |

Use the master result for decisions. A preliminary `ELIGIBLE` can become `REVIEW_REQUIRED`
after energy estimation or allocation. The intermediate evaluation contains screening answers;
it is not a response DTO or a metadata payload.

### Inputs and readiness

- `revision` is a required positive 32-bit integer. The remaining fields can be absent or null
  in drafts. The [strict input schema](../backend/src/policies/nutrition/assessment-input.ts)
  rejects extra properties, including supplied eligibility, calculated targets and medical notes.
  An invalid projection or revision throws `RangeError`: there is no valid result revision to
  assign. For individual invalid answers the evaluator records the field, excludes its value
  and continues checking the others. An invalid measurement cannot erase a reported pregnancy.
- `assessmentDate` and `dateOfBirthAtAssessment` are real `YYYY-MM-DD` dates. The former is
  the sole reference date. A supplied `ageAtAssessment` must agree with `calculateAge`; it
  cannot replace the birth date. A supplied `questionnaireVersion` is an identifier of up to
  20 characters, beginning with a letter or digit and otherwise allowing letters, digits,
  `.`, `_`, `+` and `-`.
- `heightCm` and `weightKg` are required. Positive measurement inputs use the snapshot's
  `DECIMAL(6,2)` range (`0.01`–`9999.99`). Missing waist or hip does not block recommendations;
  the engine computes each available ratio independently. Optional neck, body composition,
  exercise and recent-change measurements are validated. No body composition method is used
  to derive a different reference weight.
- `activityLevel`, `primaryGoal`, suitable equation information and all seven screening
  answers are required. Exercise minutes, days and steps cannot replace the activity level.
  `equationVariant` and `asianBmiScreeningApplicable` are additional engine inputs.
  Neither is a column in `NutritionAssessment`; the current HTTP mapper supplies neither.

### Decisions and precedence

Every applicable finding is retained. The first matching row wins, in this order:

| Status | Trigger | Automated targets |
|---|---|---|
| `UNSUPPORTED` | Outside 19–78 completed years inclusive, pregnancy, breastfeeding or unsupported equation population | Withheld |
| `REVIEW_REQUIRED` | Medical, weight, equation conflict, reference weight, goal, numerical or allocation review | Withheld |
| `INSUFFICIENT_INFORMATION` | Missing, unknown, invalid or contradictory required information without a higher-priority trigger | Withheld |
| `ELIGIBLE` | Complete inputs, no exclusions or reviews and a successful allocation within reviewed bounds | Permitted by the policy only when those conditions hold; no new targets are released with the current null bounds |

For example, pregnancy plus medication use plus a missing allergy answer yields `UNSUPPORTED`
with three warnings. Medication remains a review reason and `hasFoodAllergies` a missing field.
`calculationWarnings`, `reviewReasons`, `missingFields` and `invalidFields` are deduplicated
and sorted by code or field name. No warning contains a user-supplied value.

#### Medical answers

| Required field | `YES` | `NOT_APPLICABLE` allowed? |
|---|---|---|
| `hasMedicalConditions` | `MEDICAL_REVIEW_REQUIRED` | No |
| `takesMedication` | `MEDICATION_REVIEW_REQUIRED` | No |
| `hasFoodAllergies` | `FOOD_ALLERGY_REVIEW_REQUIRED` | No |
| `isPregnant` | `PREGNANCY_UNSUPPORTED` | Explicitly inapplicable only |
| `isBreastfeeding` | `BREASTFEEDING_UNSUPPORTED` | Explicitly inapplicable only |
| `eatingDisorderHistory` | `EATING_DISORDER_REVIEW_REQUIRED` | No |
| `unexplainedWeightChange` | `UNEXPLAINED_WEIGHT_CHANGE` | No |

`NO` clears only that question. The questionnaire must establish genuine inapplicability;
the engine never assigns it based on sex. `screeningGaps` distinguishes `ABSENT`, `NULL`,
`UNKNOWN` and `INVALID_NOT_APPLICABLE`. All four block automatic recommendations. A free-text
note cannot clear a review. No clinical condition or medication is classified by name.

`recentWeightChangeType` of `UNINTENTIONAL_LOSS` or `UNINTENTIONAL_GAIN` requires review even
if `unexplainedWeightChange` is `NO`. `UNKNOWN`, or a positive change magnitude without a
direction or with `STABLE`, requires clarification. The optional magnitude is nonnegative;
the type carries direction. Neither magnitude nor duration sets a calorie adjustment.

#### Age, equation and screening

- Ages **19–78** define the automated scope, not a physiological boundary. Below 19 or
  without reliable dates, raw measurements can be calculated but adult BMI categories,
  action points and adult BMI review rules are suppressed. Above 78, adult screening may
  remain available. There are no pediatric, pregnancy or breastfeeding energy calculations.
- With an unambiguous `MALE` or `FEMALE` snapshot and no separate variant supplied, the
  draft uses the matching Mifflin–St Jeor variant. A supplied variant must agree. Explicit
  `null` means suitability is unavailable; disagreement requires review. Missing sex or
  `NOT_SPECIFIED` is insufficient; `INTERSEX` is unsupported by this automated mapping.
  A supplied variant does not override these gates. The schema cannot establish individual
  equation suitability or record a professionally chosen alternative. Uncertainty must be
  conveyed as such, never inferred from name, presentation, location, work or diet.
- Unrounded adult BMI **below 18.5** or **at least 30** triggers review, including reference
  weight selection. These are screening triggers, not diagnoses. International classification
  uses `classifyAdultBmi`. Only explicit `asianBmiScreeningApplicable: true` enables the
  separate 23/27.5 action points. Neither nationality nor an action point changes eligibility.

#### Goal consistency

Target weight and date are optional. A supplied date must be real and strictly later than the
assessment date. No date produces a timetable or changes the adjustment. A target below adult
BMI 18.5 requires review. `WEIGHT_LOSS` requires a lower target if supplied; `WEIGHT_GAIN`
requires a higher one. A higher `FAT_LOSS` target, lower `MUSCLE_GAIN` target or changed
`WEIGHT_MAINTENANCE` target requires review. The goal is never rewritten.

`MUSCLE_GAIN` and `BODY_RECOMPOSITION` require `resistanceTraining: true`. A reported zero
for exercise days or minutes contradicts that confirmation. This is a questionnaire gate,
not evidence that a training program is adequate. Secondary goals cannot replace a missing
primary goal, modify the adjustment or stack protein factors.

## Recommendation policy

`POSHAK_PAL_V1` selects [one multiplier](../backend/src/constants/activity.constants.ts):
`SEDENTARY` 1.40, `LIGHTLY_ACTIVE` 1.55, `MODERATELY_ACTIVE` 1.75, `VERY_ACTIVE` 2.00,
`EXTRA_ACTIVE` 2.30. Applying it to estimated REE (stored in `bmr`) is an approximation.
There is no activity fallback or second exercise calorie allowance.

| Primary goal | Adjustment (percentage points) | Protein (g/kg/day) |
|---|---:|---:|
| `WEIGHT_LOSS` | −10 | 1.2 |
| `FAT_LOSS` | −10 | 1.4 |
| `WEIGHT_GAIN` | +10 | 1.2 |
| `MUSCLE_GAIN` | +5 | 1.6 |
| `BODY_RECOMPOSITION` | 0 | 1.6 |
| `WEIGHT_MAINTENANCE`, `GENERAL_HEALTH`, `IMPROVE_ENERGY`, `IMPROVE_STAMINA`, `IMPROVE_SLEEP`, `IMPROVE_DIGESTION`, `HEALTHY_AGEING`, `IMPROVE_EATING_HABITS` | 0 | 1.0 |

[`GOAL_PARAMETERS`](../backend/src/policies/nutrition/nutrition-policy.constants.ts) is a frozen,
exhaustive map. `calculateTargetCalories` applies the signed adjustment. The sole reference
type is `CURRENT_WEIGHT`; target, ideal, adjusted, lean and custom weights are not selected.
`calculateMacronutrients` receives the reference weight, factor, target and **30% fat**.
Stage 4 allocates the remaining energy to carbohydrate and checks energy balance and percentage
totals. A negative balance beyond its existing roundoff tolerance requires review; no nutrient
is reduced to force a result.

`compareAdultAmdr` checks actual energy shares against inclusive adult reference ranges:
protein 10–35%, fat 20–35%, carbohydrate 45–65%. Any outside share requires review under
this draft. This does not establish that an outside distribution is unsafe or an inside
distribution is adequate. No micronutrient, fibre or hydration recommendation is made.

`REVIEWED_ENERGY_BOUNDS` is currently `null`. The `compareEnergyBounds` integration point
reports `UNASSESSED` on a calculated target, distinct from `WITHIN` and `OUTSIDE`. Metadata
uses `null` if no target was evaluated. Otherwise eligible QUICK and DETAILED assessments
return `REVIEW_REQUIRED` with `ENERGY_SUITABILITY_UNASSESSED`. All 14 recommendation
fields and the applicable REE and TDEE estimates are withheld. BMI and supported waist
ratios can still be returned.
A future reviewed policy can supply appropriate criteria; outside bounds trigger review
without clamping. Positive arithmetic alone cannot
establish safety. Suitability thresholds, input plausibility, equation applicability, training
confirmation, screening, activity factors and goal parameters need professional review before
public use. These factors are not claimed to be optimal for individuals.

## Warnings, withholding and errors

The [typed warning registry](../backend/src/policies/nutrition/warning-codes.ts) defines one
severity per code. In addition to the seven `YES` codes above:

| Severity | Codes |
|---|---|
| Unsupported | `UNSUPPORTED_AGE`, `METABOLIC_EQUATION_UNSUPPORTED` |
| Insufficient: dates | `ASSESSMENT_DATE_MISSING`, `ASSESSMENT_DATE_INVALID`, `DATE_OF_BIRTH_MISSING`, `DATE_OF_BIRTH_INVALID`, `AGE_SNAPSHOT_MISMATCH`, `TARGET_DATE_INVALID` |
| Insufficient: other inputs | `HEIGHT_MISSING`, `WEIGHT_MISSING`, `ACTIVITY_LEVEL_MISSING`, `PRIMARY_GOAL_MISSING`, `METABOLIC_EQUATION_UNAVAILABLE`, `RESISTANCE_TRAINING_CONFIRMATION_REQUIRED`, `INVALID_CALCULATION_INPUT` |
| Insufficient: screening | `MEDICAL_SCREENING_INCOMPLETE`, `MEDICAL_SCREENING_UNKNOWN`, `MEDICAL_SCREENING_NOT_APPLICABLE_INVALID`, `WEIGHT_CHANGE_INTENT_UNKNOWN` |
| Review: population and goals | `METABOLIC_EQUATION_CONFLICT`, `UNINTENTIONAL_WEIGHT_CHANGE`, `UNDERWEIGHT_REVIEW_REQUIRED`, `OBESITY_REVIEW_REQUIRED`, `REFERENCE_WEIGHT_REVIEW_REQUIRED`, `UNSAFE_WEIGHT_GOAL`, `INCONSISTENT_WEIGHT_GOAL` |
| Review: calculation | `ENERGY_SUITABILITY_UNASSESSED`, `ENERGY_TARGET_REVIEW_REQUIRED`, `MACRONUTRIENT_DISTRIBUTION_REVIEW_REQUIRED`, `NEGATIVE_CARBOHYDRATE_BALANCE`, `NUMERICAL_OVERFLOW`, `CALCULATION_RESULT_INVALID` |

For every non-eligible result, including a late allocation failure, all 14 fields in the
[PostgreSQL check](../backend/prisma/migrations/20261212181050_create_know_your_body/migration.sql)
are explicitly null:

```text
targetCalories, calorieAdjustment, calorieAdjustmentPercent,
proteinReferenceWeightKg, proteinReferenceWeightType, proteinFactor,
proteinGrams, fatGrams, carbohydrateGrams,
proteinPercentage, fatPercentage, carbohydratePercentage,
fiberGrams, waterRequirementLitres
```

`fiberGrams` and `waterRequirementLitres` are always null. Signed calorie adjustments are
permitted. Screening metrics may survive withholding. Unsupported demographics, medical
reviews and incomplete medical screening suppress REE and TDEE. An otherwise suitable case
missing activity can retain REE only; a missing goal or training confirmation can retain
both estimates. An AMDR-only failure may retain expenditure estimates. Unassessed energy
suitability, an energy rejection, or negative carbohydrate balance suppresses REE and TDEE.
This also prevents disclosing the candidate target as TDEE for zero-adjustment goals.

Bounded inputs and result precision checks prevent storing overflowing or zero-rounded
positive measurements. Classification uses the unrounded value. The engine translates
only the known Stage 4 `RangeError` cases for nonpositive REE and negative carbohydrate
balance. Unrecognized errors, including other `RangeError`s, propagate to the application.

## Versioning, reproducibility and verification

- `calculationVersion` is `1.0.2-draft`, `policyVersion` and `recommendationPolicyVersion`
  are `1.0.1-draft`, and `eligibilityPolicyVersion` remains `1.0.0-draft`.
  `assessmentRevision` identifies the
  source snapshot. `calculationMetadata` contains formula identifiers, the equation variant
  used, Asian screening applicability, activity policy and multiplier, kcal/g factors,
  the assessment date, questionnaire version, completed age, relevant measurements, activity
  level, eligibility findings and energy suitability.
- `calculationMetadata.recommendation` contains the primary goal, signed percentage,
  reference weight and type, protein factor and fat allocation **only for eligible results**.
  It is null otherwise. Candidate energy, macro totals, raw medical answers, free text, names
  and birth date are not copied into metadata. The API exposes an allowlisted metadata
  subset and never forwards either the stored `recommendation` or `inputs` block.
  Findings can still be sensitive.
- Replay requires the original assessment revision, relevant context and the implementation,
  not just a version string. Retain versioned formulas, rules, constants and regression
  fixtures with each release. Change identifiers when behavior changes. Never replay old
  results using new rules under the same identifier.
- Finalized records keep their stored outputs and versions and are never automatically
  recalculated. Older eligible draft results are hidden even if the assessment revision
  matches, until recalculation under the current policy. Revision mismatches also hide
  draft results.

The [fictional reference fixture](../backend/tests/assessment.fixture.ts) produces BMI
`23.846201538556922` (`NORMAL_WEIGHT`, opt-in point `23`), REE `1546.875`, TDEE `2397.65625`,
target `2157.890625` and adjustment `−239.765625` kcal/day. Protein, fat and carbohydrate are
`78`, `71.9296875` and `299.630859375` g/day respectively. These are candidate values from
the pure calculation tests. The API withholds them under the current policy.

Run the pure Stage 5 tests from the repository root without a database or application credentials:

```sh
node --import tsx --test backend/tests/nutrition.eligibility.test.ts backend/tests/nutrition.recommendation.test.ts backend/tests/nutrition.assessment.test.ts
```
