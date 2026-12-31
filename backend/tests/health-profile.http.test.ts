import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { z } from "zod";

import app from "../src/app.js";
import { prisma } from "../src/config/database.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { generateAccessToken } from "../src/utils/jwt.js";

const envelope = z.object({
  success: z.boolean(),
  message: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
});

const accountSnapshot = () => prisma.$queryRaw`
  SELECT
    (SELECT count(*) FROM public.users) AS user_count,
    (SELECT md5(coalesce(string_agg(md5(to_jsonb(u)::text), ',' ORDER BY id), ''))
      FROM public.users u) AS user_digest,
    (SELECT count(*) FROM public.health_profiles) AS profile_count,
    (SELECT count(*) FROM public.nutrition_assessments) AS assessment_count,
    last_value, is_called, log_cnt
  FROM public.users_user_id_seq
`;

const runWithFixtures = async (
  run: (tx: Prisma.TransactionClient) => Promise<void>
) => {
  const rollback = new Error("Roll back health profile test fixtures");
  const userDelegate = prisma.user;
  const profileDelegate = prisma.healthProfile;
  const sessionDelegate = prisma.authSession;
  const transaction = prisma.$transaction;

  await assert.rejects(prisma.$transaction(async (tx) => {
    // Route the app's repository calls into the fixture's transaction.
    assert.ok(Reflect.set(prisma, "user", tx.user));
    assert.ok(Reflect.set(prisma, "healthProfile", tx.healthProfile));
    assert.ok(Reflect.set(prisma, "authSession", tx.authSession));
    // The active-owner lock and the child write must see the same uncommitted
    // fixtures. Independent transactions are exercised by the concurrency suite.
    assert.ok(Reflect.set(prisma, "$transaction", (run: (client: Prisma.TransactionClient) => Promise<unknown>) => run(tx)));
    try {
      await run(tx);
      throw rollback;
    } finally {
      Reflect.set(prisma, "user", userDelegate);
      Reflect.set(prisma, "healthProfile", profileDelegate);
      Reflect.set(prisma, "authSession", sessionDelegate);
      Reflect.set(prisma, "$transaction", transaction);
    }
  }, { timeout: 30_000 }), (error: unknown) => error === rollback);
};

const createAccount = async (
  tx: Prisma.TransactionClient,
  userId: number,
  fields: Pick<Prisma.UserCreateInput, "role" | "status" | "deletedAt"> = {}
) => {
  const id = randomUUID();
  return tx.user.create({
    data: {
      id,
      // Do not consume IDs from the real sequence.
      userId,
      firstName: "Fixture",
      email: `${id}@example.invalid`,
      passwordHash: "fixture",
      ...fields,
    },
  });
};

const tokenFor = async (tx: Prisma.TransactionClient, userId: string) => {
  const expiry = new Date(Date.now() + 3_600_000);
  const session = await tx.authSession.create({
    data: { userId, absoluteExpiresAt: expiry, idleExpiresAt: expiry },
  });
  return generateAccessToken(userId, session.id);
};

test("HealthProfile HTTP contracts against isolated PostgreSQL fixtures", {
  skip: process.env.RUN_HEALTH_PROFILE_DB_TESTS !== "1",
}, async (context) => {
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) &&
    target.pathname === "/poshakswitch_dev" &&
    (target.searchParams.get("schema") ?? "public") === "public",
    "Integration tests require the local poshakswitch_dev database"
  );

  context.after(() => prisma.$disconnect());
  const before = await accountSnapshot();
  const server = app.listen(0, "127.0.0.1");
  context.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/v1/health-profiles`;

  const request = async (method: string, token?: string, body?: string, path = "/me") => {
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await fetch(base + path, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(5_000),
    });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    return response;
  };

  const expectResponse = async (response: Response, status: number) => {
    assert.equal(response.status, status);
    const payload = envelope.parse(await response.json());
    assert.equal(payload.success, status < 400);
    return payload.data;
  };

  await context.test("authentication, ownership, validation and profile lifecycle", async () => {
    await runWithFixtures(async (tx) => {
      const client = await createAccount(tx, -2_147_483_600);
      const admin = await createAccount(tx, -2_147_483_599, { role: "ADMIN" });
      const inactive = await createAccount(tx, -2_147_483_598, { status: "INACTIVE" });
      const deleted = await createAccount(tx, -2_147_483_597, {
        status: "DELETED",
        deletedAt: new Date(),
      });
      const clientToken = await tokenFor(tx, client.id);
      const adminToken = await tokenFor(tx, admin.id);

      for (const method of ["POST", "GET", "PATCH"]) {
        await expectResponse(await request(method), 401);
      }
      for (const token of ["invalid", await tokenFor(tx, inactive.id), await tokenFor(tx, deleted.id)]) {
        await expectResponse(await request("GET", token), 401);
      }
      await expectResponse(await request("GET", clientToken), 404);
      await expectResponse(await request("PATCH", clientToken, '{"city":"Fictional"}'), 404);
      await expectResponse(await request("POST", clientToken, '{"dateOfBirth":'), 400);
      await expectResponse(await request("POST", clientToken, '{"dateOfBirth":"2001-02-29"}'), 400);
      await expectResponse(await request("POST", clientToken, JSON.stringify({
        dateOfBirth: "1996-02-29", userId: admin.id,
      })), 400);

      const created = await expectResponse(await request("POST", clientToken, JSON.stringify({
        dateOfBirth: "1996-02-29", city: " Fictional City ", workLocation: "REMOTE",
      })), 201);
      assert.ok(created);
      const profileId = z.uuid().parse(created.id);
      assert.equal(created.dateOfBirth, "1996-02-29");
      assert.equal(created.city, "Fictional City");
      assert.equal(created.biologicalSex, "NOT_SPECIFIED");
      assert.equal(created.country, null);
      assert.deepEqual(Object.keys(created).sort(), [
        "biologicalSex", "city", "country", "createdAt", "dateOfBirth", "id",
        "occupation", "updatedAt", "workLocation", "workSchedule", "workType",
      ]);
      const stored = await tx.healthProfile.findUniqueOrThrow({ where: { id: profileId } });
      assert.equal(stored.userId, client.id);
      assert.deepEqual(await tx.user.findUniqueOrThrow({ where: { id: client.id } }), client);

      await expectResponse(await request("POST", clientToken, '{"dateOfBirth":"1997-01-01"}'), 409);
      assert.deepEqual(await expectResponse(await request("GET", clientToken), 200), created);
      await expectResponse(await request("GET", adminToken, undefined, `/me?userId=${client.id}`), 404);
      await expectResponse(await request("PATCH", adminToken, '{"city":"Changed"}', `/me?userId=${client.id}`), 404);
      assert.equal((await request("GET", adminToken, undefined, `/${profileId}`)).status, 404);
      assert.equal((await request("GET", adminToken, undefined, "/")).status, 404);

      const assessment = await tx.nutritionAssessment.create({
        data: {
          healthProfileId: profileId,
          status: "FINALIZED",
          assessmentDate: new Date("2026-01-01"),
          dateOfBirthAtAssessment: new Date("1996-02-29"),
          finalizedAt: new Date(),
        },
      });

      await expectResponse(await request("PATCH", clientToken, "{}"), 400);
      await expectResponse(await request("PATCH", clientToken, '{"biologicalSex":null}'), 400);
      await expectResponse(await request("PATCH", clientToken, JSON.stringify({ id: profileId })), 400);
      const updated = await expectResponse(await request("PATCH", clientToken, JSON.stringify({
        dateOfBirth: "1996-03-01", city: null, biologicalSex: "INTERSEX",
      }), `/me?userId=${admin.id}`), 200);
      assert.equal(updated?.id, profileId);
      assert.equal(updated?.dateOfBirth, "1996-03-01");
      assert.equal(updated?.city, null);
      assert.equal(updated?.biologicalSex, "INTERSEX");
      assert.equal(updated?.workLocation, "REMOTE");
      assert.deepEqual(await tx.nutritionAssessment.findUnique({ where: { id: assessment.id } }), assessment);

      const adminProfile = await expectResponse(await request("POST", adminToken, '{"dateOfBirth":"1995-01-01"}'), 201);
      assert.notEqual(adminProfile?.id, profileId);
      assert.deepEqual(await expectResponse(await request("GET", adminToken), 200), adminProfile);
      assert.equal((await expectResponse(await request("GET", clientToken), 200))?.id, profileId);
    });
  });

  await context.test("the PostgreSQL unique index rejects a second profile for the same owner", async () => {
    await runWithFixtures(async (tx) => {
      const user = await createAccount(tx, -2_147_483_596);
      const token = await tokenFor(tx, user.id);
      await expectResponse(await request("POST", token, '{"dateOfBirth":"1996-02-29"}'), 201);

      // Bypass Prisma's one-to-one connect check and exercise the database index itself.
      // Run this last because a constraint violation aborts the fixture transaction.
      await assert.rejects(tx.healthProfile.create({
        data: { userId: user.id, dateOfBirth: new Date("1996-02-29") },
      }), (error: unknown) =>
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
      );
    });
  });

  assert.deepEqual(await accountSnapshot(), before);
});
