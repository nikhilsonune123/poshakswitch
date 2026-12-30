# Backend API reference

Use `{{host}} = http://localhost:5000` and `{{api}} = {{host}}/api/v1` in Postman. Send
`Content-Type: application/json` for JSON bodies and `Authorization: Bearer {{accessToken}}`
for protected routes. Examples use fictional data and token placeholders.

## Endpoint index

Paths below are literal; `/me` is not an ID placeholder. A dash means there is no request
body, path parameter, or supported query option beyond what is shown.

| Method and path | Purpose | Access | Request | Success |
|---|---|---|---|---|
| `GET /api/health` | Check HTTP availability | Public | — | `200` health object |
| `POST /api/v1/auth/login` | Authenticate | Public | Login JSON | `200` session |
| `POST /api/v1/users/register` | Create account | Public | Registration JSON | `201` user |
| `GET /api/v1/users` | List directory users | ADMIN | — | `201` user array |
| `POST /api/v1/users` | Look up by email | Authenticated; CLIENT self only | Email JSON | `201` user or `null` |
| `GET /api/v1/users/me` | Read account | Authenticated, self | — | `201` user |
| `PATCH /api/v1/users/me` | Edit account | Authenticated, self | Account patch | `201` user |
| `DELETE /api/v1/users/me` | Close account | Authenticated, self | — | `201` deleted user |
| `GET /api/v1/users/:id` | Directory lookup by UUID | ADMIN | Internal user UUID | `201` user |
| `POST /api/v1/health-profiles/me` | Create HealthProfile | Authenticated, self | Profile create JSON | `201` profile |
| `GET /api/v1/health-profiles/me` | Read HealthProfile | Authenticated, self | — | `200` profile |
| `PATCH /api/v1/health-profiles/me` | Edit HealthProfile | Authenticated, self | Profile patch | `200` profile |
| `POST /api/v1/assessments` | Start a QUICK or DETAILED draft | CLIENT or ADMIN, owner only | `assessmentType` | `201` detail |
| `GET /api/v1/assessments` | List assessment history | CLIENT or ADMIN, owner only | `page`, `limit`, `status`, `assessmentType` (optional) | `200` history page |
| `GET /api/v1/assessments/latest` | Read latest finalized assessment | CLIENT or ADMIN, owner only | — | `200` detail |
| `GET /api/v1/assessments/:id` | Read assessment | CLIENT or ADMIN, owner only | Assessment UUID | `200` detail |
| `PATCH /api/v1/assessments/:id` | Edit draft | CLIENT or ADMIN, owner only | UUID, `expectedRevision` and answers | `200` detail |
| `POST /api/v1/assessments/:id/calculate` | Calculate and save draft result | CLIENT or ADMIN, owner only | UUID, `expectedRevision` | `200` detail |
| `POST /api/v1/assessments/:id/finalize` | Recalculate and finalize draft | CLIENT or ADMIN, owner only | UUID, `expectedRevision` | `200` detail |

The [assessment API reference](nutrition-assessment-api.md) defines questionnaire fields,
history pagination, response shapes, per-route errors, and copyable QUICK/DETAILED examples.

## Response conventions

Versioned success responses have `{ "success": true, "message": "...", "data": ... }`.
User-directory and self-service routes return `201` as shown above, even for reads and
updates. Use the status and structured data rather than matching a success message.
Versioned responses carry `Cache-Control: no-store`.

Errors on implemented routes use `{ "success": false, "message": "..." }`. Schema
validation adds `errors`, whose `field` is a dot-delimited path or an empty string for
an object-level issue. Example for a five-character login password:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [{ "field": "password", "message": "Password must have at least 6 characters" }]
}
```

For recognized routes, `500` represents unexpected server failures. JSON parser errors can
be `400` (malformed input), `413` (over the default 100 KiB limit) or `415` (unsupported
charset or encoding). Assessment writes use their own 32 KiB parser and return `400` for
parser client errors. Unmatched paths and methods can use Express's default response;
clients should tolerate non-JSON errors.

## Health

`GET /api/health` takes no inputs and returns an unwrapped object:

```json
{
  "status": "success",
  "message": "PoshakSwitch API is running!",
  "timestamp": "2026-12-30T12:00:00.000Z"
}
```

Startup checks PostgreSQL before listening; the health handler does not query the
database on each request.

## Authentication and registration

`POST /api/v1/users/register` accepts a strict JSON object. `firstName`, `email`, and
`password` are required. `lastName` and `phoneNumber` are optional; omit rather than
send `null`. First and last names are trimmed, nonempty and limited to 100 characters.
Phone numbers are trimmed and must match `^\+[1-9]\d{7,14}$`. Email is trimmed,
lowercased, limited to 255 characters and validated as an email address.
Passwords are strings of length 6–20 and are not trimmed.

```json
{
  "firstName": "Nila",
  "lastName": "Sen",
  "email": "nila.sen@example.invalid",
  "password": "Example-only-123"
}
```

The new account starts `ACTIVE` with role `CLIENT`; the caller cannot set its role or
verification flags. Registration returns the user object below, without a token.
Invalid bodies return `400`; duplicate emails, including emails reserved by a soft-deleted
account or a concurrent registration, return `409`.

`POST /api/v1/auth/login` accepts exactly `email` and `password` under the same normalization
and length rules:

```json
{ "email": "nila.sen@example.invalid", "password": "Example-only-123" }
```

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "<access-token>",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "userId": 100001,
      "firstName": "Nila",
      "lastName": "Sen",
      "email": "nila.sen@example.invalid",
      "role": "CLIENT"
    }
  }
}
```

Invalid bodies return `400`. Wrong credentials, unknown email, inactive accounts and
soft-deleted accounts return `401` without distinguishing those causes. `expiresIn` is
in seconds and depends on backend configuration. The token subject is the internal
UUID; the numeric `userId` in the login payload is a display/account number. There is
no refresh-token or logout endpoint. Ordinary logout clears client session state; it
does not revoke a token server-side. Account closure is a separate operation.

## User management

Example `GET /api/v1/users/me` response (also the `data` shape for registration, directory
entries, account updates and closure):

```json
{
  "success": true,
  "message": "User fetched successfully",
  "data": {
    "id": "ad83d704-424e-475b-b13c-44bb406bf1a9",
    "userId": 100001,
    "firstName": "Nila",
    "lastName": "Sen",
    "email": "nila.sen@example.invalid",
    "phoneNumber": null,
    "role": "CLIENT",
    "status": "ACTIVE",
    "isEmailVerified": false,
    "isPhoneVerified": false,
    "createdAt": "2026-12-30T12:00:00.000Z",
    "updatedAt": "2026-12-30T12:00:00.000Z"
  }
}
```

`lastName` and `phoneNumber` may be null. Password hashes and `deletedAt` are omitted.

- **GET `/api/v1/users`:** ADMIN only. The current endpoint returns up to the first
  20 non-deleted users ordered by ascending numeric `userId`. It does not expose pagination
  parameters, counts or metadata. `data` can be `[]`. Non-ADMIN receives `403`.
- **GET `/api/v1/users/:id`:** ADMIN only. `id` is the internal UUID, never the sequential
  account number. Malformed IDs return `400`; unknown or soft-deleted users return `404`;
  non-ADMIN receives `403` for a normally formed path.
- **POST `/api/v1/users`:** Send exactly `{"email":"nila.sen@example.invalid"}`.
  An ADMIN may look up any non-deleted account; unknown and soft-deleted emails both
  return `201` with `data: null`. A CLIENT may look up only their own normalized email;
  a different email returns `403`. Invalid body returns `400`.
- **GET `/api/v1/users/me`:** Requires a currently active account; returns the authenticated
  user. Missing, invalid or revoked authentication returns `401`.
- **PATCH `/api/v1/users/me`:** Send at least one of `firstName`, `lastName`,
  `phoneNumber`, e.g. `{"firstName":"Nila","phoneNumber":null}`. Names and phone numbers
  follow registration validation. `null` clears `lastName` or `phoneNumber`; omission
  preserves the current value. Email, role and verification state are not editable.
  Invalid body returns `400`, loss of active status returns `401`, and a conflicting
  database update can return `409`.
- **DELETE `/api/v1/users/me`:** Send no body. Returns the user with `status: "DELETED"`.
  The account and related records remain stored, but login and protected access are denied
  afterward and the email stays reserved. Lost active status returns `401`; a conflicting
  database update can return `409`. Malformed JSON sent unnecessarily can still be rejected
  by the parser after authentication.

Every protected endpoint can return `401` on authentication failure. The ADMIN directory
filters by deletion timestamp; an inactive, non-deleted account may appear there but
cannot authenticate. There is no HTTP role-promotion endpoint. The repository's
[administrative script](../backend/scripts/promote-admin.ts) is a separate database-writing
operation, not a client workflow.

## HealthProfile

All three `/api/v1/health-profiles/me` endpoints act exclusively on the authenticated
account's profile, including for ADMIN. The caller cannot submit a user or profile ID as
an ownership override. There is at most one profile per account.

| Field | Create | PATCH and validation |
|---|---|---|
| `dateOfBirth` | Required | Optional on PATCH, never null; real `YYYY-MM-DD`, year 0001 or later and no later than today UTC |
| `biologicalSex` | Optional; default `NOT_SPECIFIED` | `MALE`, `FEMALE`, `INTERSEX`, `NOT_SPECIFIED`; never null |
| `country`, `city` | Optional | Trimmed nonempty strings up to 100 characters, or `null` |
| `occupation` | Optional | Trimmed nonempty string up to 150 characters, or `null` |
| `workType` | Optional | `DESK_JOB`, `STANDING_JOB`, `PHYSICAL_LABOR`, `MIXED`, `STUDENT`, `HOMEMAKER`, `RETIRED`, `OTHER`, or `null` |
| `workSchedule` | Optional | `REGULAR_DAYTIME`, `NIGHT_SHIFT`, `ROTATIONAL_SHIFT`, `FLEXIBLE`, `IRREGULAR`, `NOT_APPLICABLE`, or `null` |
| `workLocation` | Optional | `OFFICE`, `REMOTE`, `HYBRID`, `FIELD`, `NOT_APPLICABLE`, `OTHER`, or `null` |

POST and PATCH reject unknown fields, NUL and malformed UTF-16 in database text fields.
POST requires the birth date and returns `409` if a profile already exists. PATCH
requires at least one field, preserves omissions and clears nullable fields on explicit
`null`. Invalid bodies return `400`. GET and PATCH return `404` when no owned profile
exists. Profile edits do not alter previous assessment demographic snapshots.

Example POST body, followed by the `201` response:

```json
{ "dateOfBirth": "1998-05-15", "biologicalSex": "FEMALE", "city": "Dhaka" }
```

```json
{
  "success": true,
  "message": "Health profile created successfully",
  "data": {
    "id": "8a318e57-92f0-4c01-818c-7acb1ac407c4",
    "dateOfBirth": "1998-05-15",
    "biologicalSex": "FEMALE",
    "country": null,
    "city": "Dhaka",
    "occupation": null,
    "workType": null,
    "workSchedule": null,
    "workLocation": null,
    "createdAt": "2026-12-30T12:00:00.000Z",
    "updatedAt": "2026-12-30T12:00:00.000Z"
  }
}
```

GET and PATCH return the same `data` shape with status `200`. A PATCH such as
`{"city":null,"workLocation":"REMOTE"}` clears the city and sets the work location.
