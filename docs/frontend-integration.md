# React integration guide

The current React app displays API health only. This guide describes how to integrate the
next UI with the existing backend. Use the [endpoint index](backend-api.md) and
[assessment API](nutrition-assessment-api.md) for exact request and response contracts.

## Authentication and dashboard

1. Register via `POST /api/v1/users/register`; then sign in via `POST /api/v1/auth/login`.
   Login returns `accessToken`, `tokenType`, `expiresIn` (seconds) and a summary of the user.
2. Send `Authorization: Bearer <accessToken>` on protected requests. Keep tokens out of
   URLs and logs. The current backend issues an access token in JSON; it does not set an
   authentication cookie or provide a refresh endpoint. Clear local session state on logout
   or on a protected `401`; prompt the user to sign in again. Logout is distinct from
   self-deletion. Inactive and soft-deleted accounts cannot authenticate or continue using
   an earlier token. Accept the server's current role and ownership decision on every request.
3. Load account details with `GET /api/v1/users/me` (success is `201`). Its `id` is the
   internal UUID; the numeric `userId` is the public account number. Do not send either as
   an ownership override. Backend ADMIN directory access does not confer access to another
   user's health records.
4. Load the profile (`GET /api/v1/health-profiles/me`), latest finalized assessment
   (`GET /api/v1/assessments/latest`), and history (`GET /api/v1/assessments`). The profile
   `404` means offer profile setup; latest `404` means no finalized result is available.
   Empty history is `200` with an empty `items` array, not `404`. Track each request's
   loading, empty, success and failure states separately so one widget does not hide the
   others. Clear account-scoped state when switching users.

The [frontend README](../frontend/README.md#development) describes `VITE_API_URL` and
the backend CORS origin. With a base ending in `/api`, append `/health` or `/v1/...`.

## HealthProfile

Create with `POST /api/v1/health-profiles/me` and a real date-only `dateOfBirth`.
`biologicalSex` is optional (`NOT_SPECIFIED` by default); other fields are optional as
described in the [HealthProfile reference](backend-api.md#healthprofile). Keep date-only
inputs as `YYYY-MM-DD` strings to avoid shifting them through local time zones.
If creation returns `409`, load the existing profile. Update with `PATCH` and only
the fields being edited; `null` clears a nullable field. Display schema validation at
the corresponding field (or at form level for an empty path). Updating the profile never
changes demographics stored in an existing draft or finalized assessment.

## QUICK and DETAILED workflow

Both types use the same endpoints, editable fields and finalization minimum. QUICK
can present a shorter form; DETAILED can collect optional sections. Require actual
screening answers; do not default medical questions to `NO`.

```mermaid
sequenceDiagram
    actor User
    participant UI as React client
    participant API as PoshakSwitch API
    User->>UI: Choose QUICK or DETAILED
    UI->>API: POST /assessments (assessmentType)
    API-->>UI: 201 DRAFT, id, revision 1
    UI->>API: PATCH /assessments/:id (expectedRevision, changed answers)
    API-->>UI: 200 updated draft and next revision
    opt Preview before finalization
        UI->>API: POST /assessments/:id/calculate (expectedRevision)
        API-->>UI: 200 draft, same revision, current result
    end
    UI->>API: POST /assessments/:id/finalize (expectedRevision)
    API-->>UI: 200 FINALIZED and fresh result
    UI->>API: GET /assessments or GET /assessments/latest
    API-->>UI: History or latest finalized detail
```

Paths in the diagram are relative to `/api/v1`. An owned HealthProfile is required
before creating the draft. Use the assessment UUID from `data.id`; `GET /assessments/:id`
resumes an existing draft or shows a finalized assessment. On PATCH, send the last
server-confirmed `revision` as `expectedRevision`, and replace the local revision with
the value in the response. An omitted field stays as-is; a nullable field can be cleared
with `null`. JSON sections replace the entire section when supplied.

Calculate and finalize use `expectedRevision` only and do not increment it. Finalize
always recalculates and does not require a preview. On `409`, refetch detail, show the
server state, and reconcile unsaved changes before retrying; never blindly retry a write.
If the assessment is already finalized, switch to read-only presentation. To correct
the demographics used for a result, create a new assessment from the updated profile.

## Displaying results

- Treat `resultStatus` independently of assessment status and eligibility. Show
  `NOT_CALCULATED` as awaiting calculation; `STALE` means clear the old result from
  display and offer recalculation on an editable draft. Only `CURRENT` supplies a detail
  result. History is a summary; fetch detail for full results. Latest is finalized-only.
- Render available BMI and waist ratios as screening metrics. A null metric is unavailable
  or withheld; it is not zero. REE is named `bmr` in the API. REE and `tdee` can also be null.
- Map stable `calculationWarnings` codes to user-facing language. `REVIEW_REQUIRED`
  (including `ENERGY_SUITABILITY_UNASSESSED`) is a review outcome, not an approved plan.
  `INSUFFICIENT_INFORMATION` can prompt completion or correction and `UNSUPPORTED`
  indicates the automated workflow does not cover the case. `ELIGIBLE` does not imply
  clinical approval, and `FINALIZED` only indicates the assessment was saved.
- No approved energy bounds exist. Do not calculate, infer, substitute or expose
  personalized calorie or macronutrient targets for withheld results, including from
  an available estimate, formulas or metadata. Show withholding explicitly and never
  render null recommendation fields as zero. The [safety policy](nutrition-recommendation-policy.md)
  lists all 14 fields and explains when energy estimates are suppressed.
- For finalized historical results, preserve the stored values and their
  `calculationVersion` and `policyVersion`. Label older versions as historical, not
  current recommendations. Do not recalculate them in the browser. Metadata may be null.

## Errors and UI decisions

| HTTP status | Backend meaning in these workflows | UI response |
|---|---|---|
| `400` | Invalid body, params or history filters; incomplete finalization | Use `errors[]` if present; otherwise show the safe `message`. Keep edits and highlight actionable fields. |
| `401` | Missing, invalid or expired token, or account no longer active; login can also reject credentials | For protected routes, clear session and prompt sign-in. On login show a generic credentials error. |
| `403` | Role or scope is not authorized | Hide or disable the unavailable action. Do not retry with the same identity. |
| `404` | Missing profile or latest result; unknown and foreign assessment IDs are intentionally indistinguishable | Show the relevant empty state or a neutral “Assessment not found.” |
| `409` | Duplicate registration/profile, stale revision, finalized assessment or incompatible questionnaire version | Re-read the resource where appropriate; resolve the conflict before retrying. |
| `413` / `415` | Standard parser rejected size or media encoding; assessment parser reports its client errors as `400` | Prompt correction and keep local edits. |
| `500` or network failure | Unexpected server error or unavailable connection | Show a generic retryable error; reload before retrying a write whose outcome is unknown. |

Handle both successful `200` and `201` responses and tolerate error bodies without JSON
or field-level details. Avoid logging tokens, health answers or returned private data.
