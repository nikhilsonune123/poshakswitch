import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { z } from "zod";
import { createAssessmentHttp } from "./assessment-http.fixture.js";

const envelope = z.object({
  success: z.boolean(),
  message: z.string(),
  data: z.unknown().optional(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});

test("account privacy, lookup and invalid input on disposable PostgreSQL", {
  skip: process.env.RUN_ASSESSMENT_DB_TESTS !== "1",
}, async (context) => {
  const { account, base, prisma } = await createAssessmentHttp(context);
  const admin = await account({ role: "ADMIN" });
  const owner = await account();
  const marker = "private-test-marker";
  const credentials = { email: `${randomUUID()}@example.invalid`, password: "Fictional-1234" };
  const send = async (
    method: string, path: string, token: string | null, body?: object | string,
    headers: Record<string, string> = {}
  ) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(8_000),
    });
    const text = await response.text();
    assert.doesNotMatch(text, /passwordHash|private-test-hash|PrismaClient|SQLSTATE|"stack":/);
    assert.ok(!text.includes(credentials.password));
    assert.ok(!text.includes(marker));
    const payload = envelope.parse(JSON.parse(text));
    assert.equal(payload.success, response.ok);
    return { status: response.status, cache: response.headers.get("cache-control"), ...payload };
  };

  await context.test("deleted addresses remain reserved but disappear from all directory methods", async () => {
    const target = await account();
    const lookup = () => send("POST", "/users", admin.token, { email: target.email });
    assert.deepEqual((await lookup()).data, (await send("GET", `/users/${target.id}`, admin.token)).data);
    assert.equal((await send("DELETE", "/users/me", target.token)).status, 201);
    const deleted = await lookup();
    assert.equal(deleted.status, 201);
    assert.equal(deleted.data, null);
    assert.deepEqual(deleted, await send("POST", "/users", admin.token, {
      email: `${randomUUID()}@example.invalid`,
    }));
    assert.equal((await send("GET", `/users/${target.id}`, admin.token)).status, 404);
    const list = z.array(z.object({ id: z.string() })).parse((await send("GET", "/users", admin.token)).data);
    assert.ok(!list.some((user) => user.id === target.id));
    const duplicate = await send("POST", "/users/register", null, {
      ...credentials, firstName: "Test", email: target.email,
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.message, "Email already registered");
    assert.equal((await send("GET", "/users/me", target.token)).status, 401);
    assert.equal((await send("POST", "/auth/login", null, { ...credentials, email: target.email })).status, 401);
  });

  await context.test("email lookup validates before querying and keeps CLIENT self-only", async () => {
    for (const body of [{}, { email: null }, { email: [] }, { email: {} }, { email: "invalid" },
      { email: `${"a".repeat(256)}@example.invalid` }, { email: owner.email, id: owner.id }]) {
      assert.equal((await send("POST", "/users", admin.token, body)).status, 400);
    }
    const normalized = { email: ` ${owner.email.toUpperCase()} ` };
    for (const actor of [admin, owner]) {
      const reply = await send("POST", "/users", actor.token, normalized);
      assert.equal(reply.status, 201);
      assert.equal(z.object({ id: z.string() }).parse(reply.data).id, owner.id);
    }
    assert.equal((await send("POST", "/users", owner.token, { email: admin.email })).status, 403);
    assert.equal((await send("GET", `/users/${admin.id}`, owner.token)).status, 403);
    assert.equal((await send("GET", "/users", owner.token)).status, 403);
    assert.equal((await send("POST", "/users", null, {})).status, 401);
  });

  await context.test("sensitive successes and errors use no-store, including before authentication", async () => {
    const registration = { ...credentials, firstName: "Test" };
    const responses = [
      await send("POST", "/users/register", null, registration),
      await send("POST", "/auth/login", null, credentials),
      await send("POST", "/auth/login", null, { ...credentials, password: "wrong-password" }),
      await send("POST", "/users/register", null, registration),
      await send("GET", "/users/me", null),
      await send("GET", "/users/me", owner.token),
      await send("PATCH", "/users/me", owner.token, { firstName: "Updated" }),
      await send("GET", "/users", owner.token),
      await send("GET", "/users", admin.token),
      await send("GET", `/users/${owner.id}`, admin.token),
      await send("GET", `/users/${randomUUID()}`, admin.token),
      await send("POST", "/users", admin.token, { email: owner.email }),
      await send("DELETE", "/users/me", (await account()).token),
      await send("POST", "/auth/login", null, {}),
    ];
    assert.deepEqual(responses.map((r) => r.status), [201, 200, 401, 409, 401, 201, 201, 403, 201, 201, 404, 201, 201, 400]);
    for (const r of responses) assert.equal(r.cache, "no-store", r.message);
  });

  await context.test("malformed, oversized, unsupported and invalid URI requests are sanitized 4xx", async () => {
    const broken = `{"${marker}":`;
    const errors = [
      await send("POST", "/auth/login", null, broken),
      await send("POST", "/users/register", null, broken),
      await send("PATCH", "/users/me", owner.token, broken),
      await send("GET", "/users/%EE", admin.token),
      await send("POST", "/auth/login", null, { email: marker.repeat(6000) }),
      await send("POST", "/users/register", null, {}, { "Content-Type": "application/json; charset=ascii" }),
      await send("POST", "/auth/login", null, {}, { "Content-Encoding": "unsupported" }),
      await send("POST", "/auth/login", null, broken, { "Content-Encoding": "gzip" }),
    ];
    assert.deepEqual(errors.map((r) => r.status), [400, 400, 400, 400, 413, 415, 415, 400]);
    for (const r of errors) {
      assert.equal(r.cache, "no-store");
    }
  });

  await context.test("invalid database text cannot reach storage; valid Unicode and null clears work", async () => {
    const before = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    for (const text of ["a\0b", "a\ud800", "\udfffz"]) {
      const reg = await send("POST", "/users/register", null, {
        firstName: text, ...credentials, email: `${randomUUID()}@example.invalid`,
      });
      assert.equal(reg.status, 400);
      assert.equal((await send("PATCH", "/users/me", owner.token, { lastName: text })).status, 400);
      assert.equal((await send("PATCH", "/health-profiles/me", owner.token, { city: text })).status, 400);
    }
    assert.deepEqual(await prisma.user.findUniqueOrThrow({ where: { id: owner.id } }), before);
    const valid = "नमस्ते 🌿";
    for (const [path, key, status] of [["/users/me", "lastName", 201], ["/health-profiles/me", "city", 200]] as const) {
      for (const value of [valid, null]) {
        const r = await send("PATCH", path, owner.token, { [key]: value });
        assert.equal(r.status, status);
        assert.equal(z.record(z.string(), z.unknown()).parse(r.data)[key], value);
      }
    }
  });

  await context.test("unexpected field names are not echoed to clients", async () => {
    for (const path of ["/users/me", "/health-profiles/me"]) {
      const response = await send("PATCH", path, owner.token, { [marker]: true });
      assert.equal(response.status, 400);
      assert.equal(response.errors?.[0].message, "Unexpected field");
    }
  });

  await context.test("registration and login explain and enforce the same 6–20 character bounds", async () => {
    for (const length of [5, 6, 20, 21]) {
      const login = { email: `${randomUUID()}@example.invalid`, password: "p".repeat(length) };
      const registration = await send("POST", "/users/register", null, { firstName: "Test", ...login });
      const session = await send("POST", "/auth/login", null, login);
      if (length === 6 || length === 20) {
        assert.equal(registration.status, 201);
        assert.equal(session.status, 200);
        const { accessToken } = z.object({ accessToken: z.string().min(1) }).parse(session.data);
        assert.equal((await send("GET", "/users/me", accessToken)).status, 201);
        assert.equal((await send("DELETE", "/users/me", accessToken)).status, 201);
        assert.equal((await send("POST", "/auth/login", null, login)).status, 401);
      } else {
        const message = length === 5 ? "Password must have at least 6 characters"
          : "Password must not be more than 20 characters";
        for (const response of [registration, session]) {
          assert.equal(response.status, 400);
          assert.deepEqual(response.errors, [{ field: "password", message }]);
        }
      }
    }
  });

  await context.test("own-account PATCH authenticates before parsing and validating the edit", async () => {
    const valid = { firstName: "Authorized" };
    const revoked = await account();
    assert.equal((await send("DELETE", "/users/me", revoked.token)).status, 201);
    for (const token of [null, "invalid", revoked.token]) {
      for (const body of [{}, valid, "{", { firstName: "x".repeat(110_000) }]) {
        const response = await send("PATCH", "/users/me", token, body);
        assert.equal(response.status, 401);
        assert.equal(response.errors, undefined);
        assert.equal(response.cache, "no-store");
      }
    }
    assert.equal((await send("PATCH", "/users/me", owner.token, {})).status, 400);
    const edited = await send("PATCH", "/users/me", owner.token, valid);
    assert.equal(edited.status, 201);
    assert.equal(z.object({ firstName: z.string() }).parse(edited.data).firstName, valid.firstName);
  });
});
