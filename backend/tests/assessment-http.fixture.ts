import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { TestContext } from "node:test";
import { z } from "zod";

import type { UserRole, UserStatus } from "../src/generated/prisma/enums.js";
import type {
  AssessmentResponseDto as Detail,
  QuestionnaireAnswers,
} from "../src/types/nutrition-assessment-api.type.js";
import { createAssessmentDatabase } from "./assessment-database.fixture.js";
import { recommendationFields, referenceAssessment } from "./assessment.fixture.js";

export type { AssessmentHistoryDto as History } from "../src/types/nutrition-assessment-api.type.js";

const envelope = z.object({
  success: z.boolean(), message: z.string(), data: z.record(z.string(), z.unknown()).optional(),
});
export type Reply = { status: number; body: z.infer<typeof envelope> };

export const ok = <T = Detail>(reply: Reply, status = 200): T => {
  assert.equal(reply.status, status, reply.body.message);
  assert.ok(reply.body.data);
  return reply.body.data as T;
};

export const assertWithheldResponse = (row: Detail) => {
  assert.equal(row.resultStatus, "CURRENT");
  assert.ok(row.result);
  assert.notEqual(row.result.eligibilityStatus, "ELIGIBLE");
  for (const key of recommendationFields) assert.equal(row.result[key], null, key);
  assert.ok(row.result.calculationMetadata);
  const metadata = JSON.stringify(row.result.calculationMetadata);
  for (const key of [...recommendationFields, "recommendation", "inputs", "totalMacroCalories"]) {
    assert.ok(!metadata.includes(`"${key}":`), key);
  }
};

const {
  revision, questionnaireVersion, assessmentDate, dateOfBirthAtAssessment, biologicalSex,
  equationVariant, asianBmiScreeningApplicable, ...answers
} = referenceAssessment;
export const referenceAnswers = answers;

export const createAssessmentHttp = async (context: TestContext) => {
  const { prisma, pool } = await createAssessmentDatabase(context);
  const { default: app } = await import("../src/app.js");
  const { generateAccessToken } = await import("../src/utils/jwt.js");
  const server = app.listen(0, "127.0.0.1");
  context.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const birth = `${new Date().getUTCFullYear() - 28}-01-01`;

  const account = async (options: {
    profile?: boolean; role?: UserRole; status?: UserStatus; deleted?: boolean;
  } = {}) => {
    const user = await prisma.user.create({
      data: {
        firstName: "Isolated",
        email: `${randomUUID()}@example.invalid`,
        passwordHash: "private-test-hash",
        role: options.role,
        status: options.status,
        deletedAt: options.deleted ? new Date() : null,
        healthProfile: options.profile === false ? undefined : {
          create: { dateOfBirth: new Date(`${birth}T00:00:00Z`), biologicalSex, country: "India" },
        },
      },
      select: { id: true, email: true },
    });
    const expiry = new Date(Date.now() + 3_600_000);
    const session = await prisma.authSession.create({
      data: { userId: user.id, absoluteExpiresAt: expiry, idleExpiresAt: expiry },
    });
    return { ...user, token: generateAccessToken(user.id, session.id) };
  };
  const { token, id: ownerId } = await account();

  const request = async (
    method: string, path: string, body?: object | string, bearer: string | null = token
  ): Promise<Reply> => {
    const headers = new Headers();
    if (bearer !== null) headers.set("Authorization", `Bearer ${bearer}`);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch(base + (path === "/health-profiles/me" ? path : `/assessments${path}`), {
      method, headers, body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    const text = await response.text();
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.doesNotMatch(text, /passwordHash|private-test-hash|@example\.invalid|healthProfileId|"userId"|PrismaClient|SQLSTATE|"stack":/);
    const payload = envelope.parse(JSON.parse(text));
    assert.equal(payload.success, response.ok);
    return { status: response.status, body: payload };
  };

  const create = async (assessmentType = "QUICK", bearer = token) =>
    ok(await request("POST", "", { assessmentType }, bearer), 201);
  const ready = async (changes: QuestionnaireAnswers = {}, assessmentType = "QUICK", bearer = token) => {
    const draft = await create(assessmentType, bearer);
    return ok(await request("PATCH", `/${draft.id}`, {
      expectedRevision: draft.revision, ...referenceAnswers, ...changes,
    }, bearer));
  };
  const read = async (id: string, bearer = token) => ok(await request("GET", `/${id}`, undefined, bearer));
  const resultFor = (assessmentId: string) => prisma.assessmentResult.findUnique({ where: { assessmentId } });
  return { prisma, pool, base, birth, ownerId, token, account, request, create, ready, read, resultFor };
};
