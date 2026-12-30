# Database reference

[Prisma schema](../backend/prisma/schema.prisma) defines model names, field mappings,
types and relationships. [SQL migration history](../backend/prisma/migrations) is the
source for the applied schema, including CHECK constraints and custom sequence behavior.
[Backend setup](../backend/README.md) explains configuration, generation and local migration
commands.

## Model and identity map

```mermaid
erDiagram
    USER ||--o| HEALTH_PROFILE : owns
    HEALTH_PROFILE ||--o{ NUTRITION_ASSESSMENT : has
    NUTRITION_ASSESSMENT ||--o| ASSESSMENT_RESULT : stores
    USER {
        uuid id PK
        int user_id UK
        string email UK
    }
    HEALTH_PROFILE {
        uuid id PK
        uuid user_id FK, UK
        date date_of_birth
    }
    NUTRITION_ASSESSMENT {
        uuid id PK
        uuid health_profile_id FK
        int revision
        date assessment_date
    }
    ASSESSMENT_RESULT {
        uuid id PK
        uuid assessment_id FK, UK
        int assessment_revision
    }
```

| Prisma model / SQL table | Responsibility | Relationship |
|---|---|---|
| `User` / `users` | Account, password hash, role, status, verification flags and deletion timestamp | UUID `id` is the primary key. Email and sequential `user_id` are each unique. |
| `HealthProfile` / `health_profiles` | Current demographics and optional location/work details | Unique UUID `user_id` references `users.id`; at most one profile per account. |
| `NutritionAssessment` / `nutrition_assessments` | Questionnaire type, demographics snapshot, measurements, answers, optional JSONB sections and lifecycle | Required UUID `health_profile_id` references `health_profiles.id`; a profile can have many assessments. |
| `AssessmentResult` / `assessment_results` | Calculated metrics, eligibility, warnings, source revision, versions and metadata | Unique UUID `assessment_id` references `nutrition_assessments.id`; at most one result per assessment. |

All four primary keys are UUIDs. The three foreign keys use `ON DELETE RESTRICT`
and `ON UPDATE CASCADE`. `User.userId` maps to `users.user_id` (integer), whereas
`HealthProfile.userId` maps to `health_profiles.user_id` (UUID). JWT `sub`, ownership
checks and the ADMIN ID lookup use `User.id`; `User.userId` is the public account number.
Account closure sets `status = DELETED` and `deleted_at`; it does not delete rows or
release the unique email. Only active accounts without a deletion timestamp can authenticate.

## Lifecycle and stored results

New assessments are `DRAFT`, revision 1. They snapshot the profile's birth date and
biological sex and compute completed age as of the UTC assessment date. Profile edits
affect future assessments only. Draft edits increment the revision; calculation saves or
replaces the single result for that revision. Finalization recomputes and saves the result
and sets the status and timestamp in one transaction. Finalized rows cannot be edited or
recalculated through the API. Historical reads return the stored result and versions.

An older result may remain stored while the draft is edited, but the API hides it when
it does not match the revision or is an eligible draft result from an earlier policy.
Ownership, finalization, and cross-table revision rules are enforced by application
queries and transactions. Database constraints do not make privileged SQL writes immutable.
See [assessment transaction and conflict behavior](nutrition-assessment-api.md#transactions-and-conflicts).

## Indexes and checks

| Index group | Count | Columns |
|---|---:|---|
| Primary key indexes | 4 | `id` on each application table |
| Other unique indexes | 4 | `users(user_id)`, `users(email)`, `health_profiles(user_id)`, `assessment_results(assessment_id)` |
| Assessment lookup indexes | 2 | `(health_profile_id, assessment_date)`, `(health_profile_id, status, created_at)` |

The Know Your Body migration adds **44 CHECKs**:

- **22 on assessments:** positive measurements, bounded percentages, hours and exercise
  days, nonnegative counts, change magnitude and age, positive revision, birth date on or
  before assessment date, and `finalized_at` consistent with status.
- **22 on results:** numeric bounds, finite stored numeric values (including explicit NaN
  guards where needed), positive result revision, and all [14 recommendation fields](nutrition-recommendation-policy.md#warnings-withholding-and-errors)
  null when eligibility is not `ELIGIBLE`. Calorie adjustments may be signed. Optional
  values remain nullable. The CHECKs do not decide clinical suitability or enforce result
  freshness against the parent row.

The [migration SQL](../backend/prisma/migrations/20261212181050_create_know_your_body/migration.sql)
contains the complete named constraint definitions.

## Applied migrations

| Migration | Purpose |
|---|---|
| `20261125095705_create_users` | Creates users, role/status types, unique email and sequential account number |
| `20261202140110_add_admin_role` | Adds `ADMIN` to the user role enum |
| `20261202151445_configure_user_id_sequence` | Sets the sequence start to 100001 and advances the next value if needed without rewinding existing progress |
| `20261212181050_create_know_your_body` | Adds profiles, assessments, results, related types, foreign keys, indexes and CHECKs |

**Stage 7C baseline (`fd5be0c`):** PostgreSQL 19.0; four completed migrations with matching
checksums, 44 validated CHECKs, three foreign keys and ten valid application indexes.
Prisma reported no drift on a fresh replay; the inspected application catalog matched
development. Read-only before/after comparisons matched for development records,
migration history and user-ID sequence state. See the [verification instructions](../backend/README.md#checks-and-tests)
for disposable test isolation.
