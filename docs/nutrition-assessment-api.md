# Know Your Body: NutritionAssessment API

The API supports owner-only assessment history, draft calculation and finalization. The
[mathematical methods](nutrition-calculation-methodology.md) and [draft recommendation
policy](nutrition-recommendation-policy.md) still apply. **FINALIZED means saved as a
historical assessment. ELIGIBLE means the software rules passed. Neither means clinical
approval.** Energy suitability criteria and the other provisional rules still require
professional review before public use. See the [backend API reference](backend-api.md) for
authentication, HealthProfile creation and shared HTTP rules.

## Requests

In Postman set `baseUrl` to `http://localhost:5000/api/v1`, `accessToken` to the signed-in
user's access token, and `assessmentId` to a returned `data.id`. Use the following headers,
with raw JSON for request bodies:

```http
Authorization: Bearer {{accessToken}}
Content-Type: application/json
```

All seven routes use the existing active-account authentication. `CLIENT` and `ADMIN`
have the same owner-only access. Ownership comes from the authenticated internal UUID via
`HealthProfile`. Requests never specify an owner. Responses, including errors, use
`Cache-Control: no-store`.

| Method and path relative to `{{baseUrl}}` | Request | Success and `data` |
|---|---|---|
| `POST /assessments` | `assessmentType` only | `201` new draft detail |
| `GET /assessments` | Optional `page`, `limit`, `status`, `assessmentType` | `200` summaries and pagination |
| `GET /assessments/latest` | None | `200` latest finalized detail |
| `GET /assessments/:id` | Assessment UUID | `200` detail |
| `PATCH /assessments/:id` | `expectedRevision` and one or more editable fields | `200` updated draft detail |
| `POST /assessments/:id/calculate` | `expectedRevision` only | `200` draft detail and fresh result |
| `POST /assessments/:id/finalize` | `expectedRevision` only | `200` finalized detail and fresh result |

### QUICK example

First [create a HealthProfile](backend-api.md#healthprofile). Then send:

```http
POST {{baseUrl}}/assessments
```

```json
{ "assessmentType": "QUICK" }
```

The server creates an empty `DRAFT`, revision `1`, `questionnaireVersion: "1.0.0"`,
`finalizedAt: null`. It copies the profile birth date and biological sex and calculates
completed age on the current **UTC calendar date**. It never copies a previous questionnaire.
Optionally save the ID in a Postman post-response script:

```js
pm.environment.set("assessmentId", pm.response.json().data.id);
```

Supply answers with a separate request. These fictional answers are for an example only;
clients must collect actual safety answers, never default them.

```http
PATCH {{baseUrl}}/assessments/{{assessmentId}}
```

```json
{
  "expectedRevision": 1,
  "heightCm": 165.1,
  "weightKg": 65,
  "activityLevel": "LIGHTLY_ACTIVE",
  "primaryGoal": "WEIGHT_LOSS",
  "targetWeightKg": 62,
  "hasMedicalConditions": "NO",
  "takesMedication": "NO",
  "hasFoodAllergies": "NO",
  "isPregnant": "NO",
  "isBreastfeeding": "NO",
  "eatingDisorderHistory": "NO",
  "unexplainedWeightChange": "NO"
}
```

On success, the returned `revision` is now `2`. Use that revision for calculation:

```http
POST {{baseUrl}}/assessments/{{assessmentId}}/calculate
```

```json
{ "expectedRevision": 2 }
```

Calculation does not increment the revision. To finalize without further edits:

```http
POST {{baseUrl}}/assessments/{{assessmentId}}/finalize
```

```json
{ "expectedRevision": 2 }
```

Finalization always recalculates. It does not require a previous `/calculate` call.
Subsequent edits, calculation or repeated finalization return `409`.

### DETAILED example

Use `POST {{baseUrl}}/assessments` with `{"assessmentType":"DETAILED"}`. Save the **new**
assessment ID. Both types use the same answer format and minimum requirements. DETAILED
supports collecting additional data without making optional sections mandatory. After
submitting the example core answers above to this draft, a second PATCH could be:

```http
PATCH {{baseUrl}}/assessments/{{assessmentId}}
```

```json
{
  "expectedRevision": 2,
  "waistCm": 80,
  "hipCm": 100,
  "exerciseDaysPerWeek": 3,
  "exerciseMinutes": 45,
  "resistanceTraining": true,
  "secondaryGoals": ["IMPROVE_SLEEP"],
  "lifestyleDetails": { "sleepQuality": "Variable", "dailyRoutine": "Evening walks" },
  "activityDetails": { "exerciseTypes": ["Walking", "Strength training"], "commuteType": "Bus" },
  "medicalDetails": { "foodIntolerances": ["Fictional example"] },
  "dietaryDetails": { "mealTimings": ["08:00", "13:00"], "cookingAvailable": true },
  "goalDetails": { "motivation": "Establish a regular routine" }
}
```

The next action must use `{"expectedRevision":3}`. An example of clearing an entire
section and an optional measurement while leaving all other fields untouched:

```json
{ "expectedRevision": 3, "medicalDetails": null, "waistCm": null }
```

### Retrieval examples

```http
GET {{baseUrl}}/assessments/{{assessmentId}}
GET {{baseUrl}}/assessments?page=1&limit=20&status=FINALIZED&assessmentType=QUICK
GET {{baseUrl}}/assessments/latest
```

History defaults to page `1`, limit `20`; page is bounded at `1000000` and limit at `100`.
Use positive decimal integer query strings without leading zeros. Optional filters are
`DRAFT` or `FINALIZED` and `QUICK` or `DETAILED`. Items sort by `createdAt DESC, id DESC`.
`latest` considers only finalized records, ordered by `finalizedAt DESC, id DESC`. An
empty history returns an empty page; no finalized assessment returns `404` from `latest`.

## Questionnaire 1.0.0

Bodies are strict JSON objects, at most 32 KiB. Unsupported fields, including IDs,
profile snapshots, status, revision (other than `expectedRevision`), dates managed by the
server, calculated values, decisions and version overrides are rejected. Numbers are JSON
numbers, not strings. Input decimal columns accept at most two fractional places. Dates
are real `YYYY-MM-DD` calendar dates, years 0001–9999, without a time or timezone.

PATCH changes only supplied fields. Explicit `null` clears nullable fields, including
optional dates, answers and whole JSON sections. Use `[]`, not `null`, to clear
`secondaryGoals`. Omission preserves the previous value. A PATCH with just the revision is
invalid. The following are the editable scalar and list fields:

| Fields | Accepted values when supplied and non-null |
|---|---|
| `heightCm`, `weightKg`, `waistCm`, `hipCm`, `neckCm`, `targetWeightKg` | 0.01–9999.99 |
| `bodyFatPercentage` | 0–100 |
| `muscleMassKg`, `recentWeightChangeKg` | 0–9999.99; change is magnitude, not signed |
| `measurementDate`, `targetDate` | Calendar dates; target date must follow the snapshot assessment date |
| `recentWeightChangeType` | `STABLE`, `INTENTIONAL_LOSS`, `UNINTENTIONAL_LOSS`, `INTENTIONAL_GAIN`, `UNINTENTIONAL_GAIN`, `UNKNOWN` |
| `weightChangePeriodDays` | Positive 32-bit integer |
| `activityLevel` | `SEDENTARY`, `LIGHTLY_ACTIVE`, `MODERATELY_ACTIVE`, `VERY_ACTIVE`, `EXTRA_ACTIVE` |
| `averageDailySteps`, `exerciseMinutes`, `mealsPerDay`, `snacksPerDay` | Nonnegative 32-bit integers |
| `exerciseDaysPerWeek`, `resistanceTraining` | Integer 0–7; boolean respectively |
| `sittingHoursPerDay`, `averageSleepHours`, `waterIntakeLitres` | Hours 0–24; litres 0–999.99 |
| `primaryGoal`, `secondaryGoals` | One [supported goal](nutrition-recommendation-policy.md#recommendation-policy) and a distinct list of those goals excluding the primary goal |
| `dietaryPreference` | `VEGETARIAN`, `NON_VEGETARIAN`, `EGGETARIAN`, `VEGAN`, `PESCATARIAN`, `OTHER`, `NO_PREFERENCE` |
| `hasMedicalConditions`, `takesMedication`, `hasFoodAllergies`, `isPregnant`, `isBreastfeeding`, `eatingDisorderHistory`, `unexplainedWeightChange` | `YES`, `NO`, `UNKNOWN`, `NOT_APPLICABLE` |

The optional JSONB sections use **whole-section replacement**, not a deep merge. Each
non-null section is a strict nonempty object containing only the following optional keys.
Text is trimmed and nonempty; short text is up to 80 characters, notes up to 500. Lists
contain at most 12 short text items. Nested nulls, unknown keys and arbitrary objects are
rejected. Replacing a section drops its omitted keys; omitting the entire section retains it.
An explicit section `null` becomes SQL NULL.

| Section | Short text | Lists | Notes / booleans |
|---|---|---|---|
| `lifestyleDetails` | `sleepQuality`, `stressLevel`, `smokingStatus`, `alcoholFrequency`, `energyLevels` | `digestionIssues` | `dailyRoutine` (note) |
| `activityDetails` | `exerciseIntensity`, `commuteType` | `exerciseTypes` | `exerciseNotes` (note) |
| `medicalDetails` | — | `reportedConditions`, `medications`, `foodAllergies`, `foodIntolerances` | `relevantHistory` (note) |
| `dietaryDetails` | `eatingOutsideFrequency` | `mealTimings`, `preferredCuisines`, `foodPreferences`, `dietaryRestrictions` | `cookingAvailable`, `officeCafeteriaAvailable` (booleans) |
| `goalDetails` | — | `lifestyleConstraints`, `dietaryChallenges`, `userDefinedGoals` | `motivation` (note) |

A nonempty conditions, medications or allergy list conflicts with a corresponding `NO`,
including across partial edits. A note is not a screening answer. Text is not used to
choose equations, infer eligibility or assign medical scores.

## Completion, calculation and responses

For **both** types, finalization requires the birth date, consistent completed age and
biological sex snapshot, height, weight, activity level, primary goal and seven answered
screening questions. `YES` is a completed answer, even if it requires review or makes the
assessment unsupported. Null and `UNKNOWN` block completion. Explicit `NOT_APPLICABLE`
is only valid for genuinely inapplicable pregnancy or breastfeeding questions.

Finalization also checks every Stage 5 readiness finding, including those masked by a
higher-priority status. Examples include `NOT_SPECIFIED` sex, unresolved weight-change
intent, inconsistent age, and missing or inconsistent resistance-training confirmation
for muscle gain or recomposition. Complete `REVIEW_REQUIRED` and `UNSUPPORTED` assessments
can be finalized without recommendations. No optional JSON section is required.

Calculations use the **stored** birth date, age, sex and assessment date. A profile edit
does not refresh a draft or a final result. Create a new assessment for a correction.
There is no persisted equation override or Asian BMI screening opt-in. The mapper omits
both; Stage 5 uses its own rules for an unambiguous `MALE` or `FEMALE` snapshot, withholds
unavailable/unsupported estimates and does not infer applicability from country or text.

Successful responses have `{ "success": true, "message": "...", "data": ... }`. Detail
`data` contains `id`, `assessmentType`, `status`, `revision`, `assessmentDate`,
`questionnaireVersion`, `dateOfBirthAtAssessment`, `ageAtAssessment`, `biologicalSex`,
all editable fields above, `createdAt`, `updatedAt`, `finalizedAt`, `resultStatus` and
`result`. Timestamps are ISO UTC instants. Results are read back from PostgreSQL.

| `resultStatus` | Meaning | `result` |
|---|---|---|
| `NOT_CALCULATED` | No result row | `null` |
| `CURRENT` | Result matches the revision and qualifies for display | Stored result |
| `STALE` | Different revisions or an eligible draft result from an earlier policy | `null`; the old row is retained privately until recalculation |

Example **excerpt** of `data.result` for the fictional QUICK answers, age 28 with a
supported male equation:

```json
{
  "assessmentRevision": 2,
  "eligibilityStatus": "REVIEW_REQUIRED",
  "calculationWarnings": ["ENERGY_SUITABILITY_UNASSESSED"],
  "bmi": 23.846,
  "bmiCategory": "NORMAL_WEIGHT",
  "asianBmiActionPoint": null,
  "bmr": null,
  "bmrMethod": null,
  "activityMultiplier": null,
  "tdee": null,
  "targetCalories": null,
  "calorieAdjustment": null,
  "calorieAdjustmentPercent": null,
  "proteinReferenceWeightKg": null,
  "proteinReferenceWeightType": null,
  "proteinFactor": null,
  "proteinGrams": null,
  "fatGrams": null,
  "carbohydrateGrams": null,
  "proteinPercentage": null,
  "fatPercentage": null,
  "carbohydratePercentage": null,
  "waistHipRatio": null,
  "waistHeightRatio": null,
  "fiberGrams": null,
  "waterRequirementLitres": null,
  "calculationVersion": "1.0.2-draft",
  "policyVersion": "1.0.1-draft"
}
```

The result also includes `calculatedAt` and a filtered `calculationMetadata` with
formula identifiers, kcal/g, versions, equation, activity policy, Asian applicability,
energy suitability (`UNASSESSED` for current candidates), and `eligibility` findings:
`missingFields`, `invalidFields`, `reviewReasons`, `screeningGaps`. Raw input and
recommendation metadata blocks remain private. Unrecognized historical metadata is
returned as null. See the [full warning registry](../backend/src/policies/nutrition/warning-codes.ts).

`UNSUPPORTED` takes precedence over `REVIEW_REQUIRED`, then `INSUFFICIENT_INFORMATION`,
then `ELIGIBLE`. All are valid `200` calculation outcomes. For example, unanswered
screening yields `MEDICAL_SCREENING_INCOMPLETE`; medication use can yield
`MEDICATION_REVIEW_REQUIRED`. For any non-eligible result, the **14 recommendation fields**
(12 fields from `targetCalories` through `carbohydratePercentage`, plus reserved
`fiberGrams` and `waterRequirementLitres`) are null. Fibre and water are always null
for newly calculated results. Only
applicable screening metrics and permitted expenditure estimates are preserved.
No reviewed energy bounds are configured. Both questionnaire types therefore
withhold targets and expenditure estimates when energy suitability is `UNASSESSED`.
A complete assessment can still be finalized for review. Finalized records from
earlier policies are read as stored, without recalculation.

Decimal values are JSON **numbers**, without fixed trailing zeros. Formula and BMI
classification inputs are unrounded. Persistence rounds results once, half up (ties away
from zero), to each column's scale: BMI 3, Asian point 1, multiplier and adjustment
percent 2, protein reference weight 2, factor 3, energy, macro grams, energy shares
and ratios 4. Values outside the destination range are rejected. Independently rounded
macros can differ from stored energy by up to 0.001 kcal/day in consistency checks.

History `data` is `{ "items": [...], "pagination": { "page": 1, "limit": 20, "total": 1,
"totalPages": 1 } }`. Each item contains only `id`, `assessmentType`, `status`,
`assessmentDate`, `revision`, `weightKg`, `primaryGoal`, `finalizedAt`, `resultStatus`,
`bmi` and `eligibilityStatus`. The last two are null unless the result is current.

Example `GET /assessments?status=FINALIZED` response:

```json
{
  "success": true,
  "message": "Assessments fetched successfully",
  "data": {
    "items": [{
      "id": "41f14bbd-31f5-48d5-8f0f-26599e17cc57",
      "assessmentType": "QUICK",
      "status": "FINALIZED",
      "assessmentDate": "2026-12-30",
      "revision": 2,
      "weightKg": 65,
      "primaryGoal": "WEIGHT_LOSS",
      "finalizedAt": "2026-12-30T12:00:00.000Z",
      "resultStatus": "CURRENT",
      "bmi": 23.846,
      "eligibilityStatus": "REVIEW_REQUIRED"
    }],
    "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
  }
}
```

## Transactions and conflicts

Every assessment and profile write first locks the active, nondeleted owner's row
with `FOR SHARE` until commit. This serializes writes with account closure. Assessment
creation reads the profile and creates the snapshot in that same transaction.
PATCH, calculate and finalize require a positive 32-bit `expectedRevision`. Each then
acquires `SELECT ... FOR UPDATE OF a` on the owned assessment
before reading its answers. At `READ COMMITTED`, a waiting request then reads the committed
state of its predecessor. Every write checks the authenticated owner's profile, `DRAFT`
and the expected revision. PATCH atomically increments the revision. Calculation and
finalization preserve it. PATCH and result writes reject a newer result row with `409`
so an inconsistent future revision cannot become current through an edit;
the unique assessment relationship allows at most one result.

Finalization saves a fresh result and changes status and `finalizedAt` only if the
result matches the locked revision. A failure rolls back both. If an edit wins first,
a competing action on the old revision fails. If calculation wins first, a subsequent
edit makes the result stale. A finalized assessment rejects all further draft writes.
This is enforced by the application and its transactions, not a ban on privileged SQL.
Detail and history reads use a consistent snapshot across relation queries.

Errors have `{ "success": false, "message": "..." }`; body validation can also return
`errors: [{ "field": "...", "message": "..." }]`. All routes can return `401`
(missing, invalid, expired or revoked authentication), `403` (disallowed role)
or `500` (unexpected failure). Route-specific errors:

| Route (relative to `/api/v1`) | Errors |
|---|---|
| `POST /assessments` | `400` invalid body/type or future stored birth date; `404` missing HealthProfile |
| `GET /assessments` | `400` invalid history query; no matches is `200` with an empty page |
| `GET /assessments/latest` | `404` no finalized assessment |
| `GET /assessments/:id` | `400` invalid UUID; `404` unknown or foreign assessment |
| `PATCH /assessments/:id` | `400` invalid UUID, body or merged answers; `404` unknown or foreign assessment; `409` write conflict, unsupported questionnaire version or revision limit |
| `POST /assessments/:id/calculate` | `400` invalid UUID, body or inconsistent answers; `404` unknown or foreign assessment; `409` write conflict or unsupported questionnaire version |
| `POST /assessments/:id/finalize` | Same as calculate, plus `400` for incomplete or inconsistent finalization inputs |

Unknown and foreign IDs have identical `404` responses. Write conflicts include stale
revisions and attempts to edit, calculate or finalize an already finalized assessment.
On conflict, fetch the detail again and reconcile the user's edits before resubmitting.

```json
{ "success": false, "message": "Assessment is finalized or its revision has changed" }
```

## Running assessment tests

The validation and mapping checks can run without a database:

```powershell
node --import tsx --test backend/tests/assessment.validation.test.ts backend/tests/assessment.mapping.test.ts
```

For HTTP and concurrency tests, follow the [backend test isolation instructions](../backend/README.md#checks-and-tests)
before setting `RUN_ASSESSMENT_DB_TESTS=1`. Do not use `backend/.env` or the real
development PostgreSQL instance.

The [concurrency suite](../backend/tests/assessment.concurrency.test.ts) holds a row on a
third connection and observes two distinct blocked PostgreSQL sessions before releasing
the competing HTTP requests. It exercises both orders of edit/calculation,
edit/finalization and calculation/finalization, double edits and double finalization.
It also blocks and cancels a test result insert and a final status update in isolation
to verify rollback, preservation of the previous revision and safe error responses.
