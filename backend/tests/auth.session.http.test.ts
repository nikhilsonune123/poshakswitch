import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import { createAssessmentDatabase } from "./assessment-database.fixture.js";
import { hashToken } from "../src/utils/auth-tokens.js";

const origin = "https://app.example.invalid";
const access = "__Host-poshak_access";
const refresh = "__Host-poshak_refresh";
const csrf = "__Host-poshak_csrf";
const password = "Fixture-only-123";
const replacement = "Fixture-only-456";
type Jar = Map<string, string>;
type Json = { success: boolean; message: string; data: Record<string, string> | null };

test("session authentication and password recovery on disposable PostgreSQL", {
  skip: process.env.RUN_ASSESSMENT_DB_TESTS !== "1",
}, async context => {
  process.env.FRONTEND_URL = origin;
  process.env.AUTH_ALLOW_INSECURE_HTTP = "false";
  process.env.AUTH_COOKIE_SAME_SITE = "lax";
  const { prisma } = await createAssessmentDatabase(context);
  const { createApp } = await import("../src/app.js");
  const messages: { to: string; resetUrl: string }[] = [];
  const server = createApp({ deliverPasswordReset: async message => { messages.push(message); } }).listen(0, "127.0.0.1");
  context.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/v1`;

  const request = async (method: string, path: string, options: {
    jar?: Jar; body?: object; origin?: string; csrf?: string; bearer?: string; preflight?: boolean;
  } = {}) => {
    const headers = new Headers();
    const { jar, body, bearer } = options;
    const from = options.origin ?? (jar ? origin : undefined);
    if (from) headers.set("Origin", from);
    if (jar?.size) headers.set("Cookie", [...jar].map(([key, value]) => `${key}=${value}`).join("; "));
    const csrfValue = options.csrf ?? (method !== "GET" ? jar?.get(csrf) : undefined);
    if (csrfValue) headers.set("X-CSRF-Token", csrfValue);
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
    if (body) headers.set("Content-Type", "application/json");
    if (options.preflight) {
      headers.set("Access-Control-Request-Method", "POST");
      headers.set("Access-Control-Request-Headers", "content-type,x-csrf-token");
    }
    const response = await fetch(base + path, {
      method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(7000),
    });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const cookies = response.headers.getSetCookie();
    for (const header of cookies) {
      const pair = header.split(";")[0];
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      if (value) jar?.set(name, value);
      else jar?.delete(name);
    }
    const text = await response.text();
    const json: Json | null = text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null;
    return { status: response.status, headers: response.headers, cookies, json };
  };

  const createAccount = async () => {
    const email = `${randomUUID()}@example.invalid`;
    assert.equal((await request("POST", "/users/register", { body: { email, password, firstName: "Fixture" } })).status, 201);
    return prisma.user.findUniqueOrThrow({ where: { email } });
  };
  const browser = async () => {
    const jar: Jar = new Map();
    const response = await request("GET", "/auth/csrf", { jar });
    assert.equal(response.status, 200);
    assert.equal(response.json?.data?.csrfToken, jar.get(csrf));
    return jar;
  };
  const login = async (email: string, jar: Jar, secret = password) =>
    request("POST", "/auth/login", { jar, body: { email, password: secret } });
  const device = async (email: string) => {
    const jar = await browser();
    assert.equal((await login(email, jar)).status, 200);
    return jar;
  };
  const who = (jar: Jar) => request("GET", "/users/me", { jar });
  const renew = (jar: Jar) => request("POST", "/auth/refresh", { jar });
  const resetLink = async (email: string) => {
    const latest = messages.length;
    const response = await request("POST", "/auth/forgot-password", { body: { email } });
    assert.equal(response.status, 200);
    const deadline = Date.now() + 5000;
    while (!messages.slice(latest).find(m => m.to === email) && Date.now() < deadline) await delay(15);
    const message = messages.slice(latest).find(m => m.to === email);
    assert(message, "Expected synthetic delivery");
    const url = new URL(message.resetUrl);
    assert.equal(url.origin, origin);
    assert.equal(url.pathname, "/reset-password");
    assert.equal(url.search, "");
    const token = new URLSearchParams(url.hash.slice(1)).get("token");
    assert(token);
    assert(!JSON.stringify(response.json).includes(token));
    return token;
  };
  const reset = (token: string, newPassword = replacement) =>
    request("POST", "/auth/reset-password", { body: { token, newPassword } });

  await context.test("login creates a hashed refresh record and session-backed secure cookies", async () => {
    const user = await createAccount();
    const jar = await browser();
    const rejected = await login(user.email, jar, "Wrong-password");
    assert.equal(rejected.status, 401);
    assert.equal(await prisma.authSession.count({ where: { userId: user.id } }), 0);
    const loggedIn = await login(user.email, jar);
    assert.equal(loggedIn.status, 200);
    assert.equal(loggedIn.cookies.length, 2);
    for (const cookie of loggedIn.cookies) {
      assert.match(cookie, /; Path=\//);
      assert.match(cookie, /; HttpOnly/);
      assert.match(cookie, /; Secure/);
      assert.match(cookie, /; SameSite=Lax/);
      assert.match(cookie, /; Expires=/);
      assert.doesNotMatch(cookie, /Domain=/i);
    }
    assert(!("accessToken" in (loggedIn.json?.data ?? {})));
    assert(!JSON.stringify(loggedIn.json).includes(jar.get(refresh)!));
    const payload = jwt.decode(jar.get(access)!) as jwt.JwtPayload;
    assert.equal(payload.sub, user.id);
    const session = await prisma.authSession.findUniqueOrThrow({
      where: { id: payload.sid }, include: { refreshTokens: true },
    });
    assert.equal(session.userId, user.id);
    assert.equal(session.refreshTokens[0].tokenHash, hashToken(jar.get(refresh)!));
    assert(session.idleExpiresAt < session.absoluteExpiresAt);
    assert.equal((await who(jar)).status, 201);
    assert.equal((await request("GET", "/users", { jar })).status, 403);
    assert.equal((await request("GET", "/users/me", { jar, bearer: jar.get(access) })).status, 400);
    const native = await request("POST", "/auth/login", { body: { email: user.email, password } });
    assert(native.json?.data?.accessToken);
    assert.equal((await request("GET", "/users/me", { bearer: native.json.data.accessToken })).status, 201);
  });

  await context.test("expired and legacy access tokens fail; refresh rotates and supports expired access", async () => {
    const user = await createAccount();
    const jar = await device(user.email);
    const { sid } = jwt.decode(jar.get(access)!) as jwt.JwtPayload;
    const sign = (claims: object, expiresIn: number) => jwt.sign(claims, process.env.JWT_SECRET!, {
      algorithm: "HS256", subject: user.id, issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE, expiresIn,
    });
    assert.equal((await request("GET", "/users/me", { bearer: sign({}, 300) })).status, 401);
    jar.set(access, sign({ sid }, -5));
    assert.equal((await who(jar)).status, 401);
    const old = jar.get(refresh)!;
    const before = await prisma.authSession.findUniqueOrThrow({ where: { id: sid } });
    const rotated = await renew(jar);
    assert.equal(rotated.status, 200);
    assert.notEqual(jar.get(refresh), old);
    assert(!JSON.stringify(rotated.json).includes(jar.get(refresh)!));
    const previous = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(old) } });
    assert(previous.consumedAt);
    const successor = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(jar.get(refresh)!) } });
    assert.equal(successor.previousTokenId, previous.id);
    const after = await prisma.authSession.findUniqueOrThrow({ where: { id: sid } });
    assert.equal(after.absoluteExpiresAt.toISOString(), before.absoluteExpiresAt.toISOString());
    assert.equal((await who(jar)).status, 201);
  });

  await context.test("reuse revokes only the affected family, including its latest access token", async () => {
    const user = await createAccount();
    const a = await device(user.email);
    const b = await device(user.email);
    const old = new Map(a);
    assert.equal((await renew(a)).status, 200);
    assert.equal((await renew(old)).status, 401);
    assert.equal((await who(a)).status, 401);
    assert.equal((await renew(a)).status, 401);
    assert.equal((await who(b)).status, 201);
    assert.equal((await renew(b)).status, 200);
  });

  await context.test("two simultaneous refreshes produce one successor and then revoke its family", async () => {
    const user = await createAccount();
    const jar = await device(user.email);
    const { sid } = jwt.decode(jar.get(access)!) as jwt.JwtPayload;
    const left = new Map(jar);
    const right = new Map(jar);
    const replies = await Promise.all([renew(left), renew(right)]);
    assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 401]);
    assert.equal(await prisma.refreshToken.count({ where: { sessionId: sid } }), 2);
    assert.equal(await prisma.refreshToken.count({ where: { sessionId: sid, revokedAt: null } }), 0);
    assert.equal((await who(replies[0].status === 200 ? left : right)).status, 401);
  });

  await context.test("idle and absolute expiration reject access and refresh", async () => {
    const user = await createAccount();
    for (const absolute of [false, true]) {
      const jar = await device(user.email);
      const { sid } = jwt.decode(jar.get(access)!) as jwt.JwtPayload;
      const past = new Date(Date.now() - 1000);
      await prisma.authSession.update({
        where: { id: sid },
        data: { createdAt: new Date(past.getTime() - 60_000), idleExpiresAt: past,
          ...(absolute && { absoluteExpiresAt: past }) },
      });
      assert.equal((await who(jar)).status, 401);
      assert.equal((await renew(jar)).status, 401);
    }
  });

  await context.test("current-device logout is idempotent and all-device logout revokes every session", async () => {
    const user = await createAccount();
    const a = await device(user.email);
    const b = await device(user.email);
    const previous = new Map(a);
    a.delete(access);
    const logout = await request("POST", "/auth/logout", { jar: a });
    assert.equal(logout.status, 200);
    assert.equal(logout.cookies.filter(header => /1970/.test(header)).length, 2);
    assert.equal((await request("POST", "/auth/logout", { jar: a })).status, 200);
    assert.equal((await who(previous)).status, 401);
    assert.equal((await renew(previous)).status, 401);
    assert.equal((await who(b)).status, 201);
    const c = await device(user.email);
    assert.equal((await request("POST", "/auth/logout-all", { jar: b })).status, 200);
    assert.equal((await who(c)).status, 401);
    assert.equal((await renew(c)).status, 401);
    assert.equal((await request("POST", "/auth/logout-all", { jar: b })).status, 401);
  });

  await context.test("recovery responses do not disclose accounts; expired and used links fail", async () => {
    const user = await createAccount();
    const unknown = await request("POST", "/auth/forgot-password", { body: { email: `${randomUUID()}@example.invalid` } });
    const sent = await request("POST", "/auth/forgot-password", { body: { email: user.email } });
    assert.equal(unknown.status, 200);
    assert.deepEqual(unknown.json, sent.json);
    const expired = await resetLink(user.email);
    const past = new Date(Date.now() - 1000);
    await prisma.passwordResetToken.update({
      where: { tokenHash: hashToken(expired) }, data: { expiresAt: past, createdAt: new Date(past.getTime() - 1000) },
    });
    assert.equal((await reset(expired)).status, 400);
    const current = await resetLink(user.email);
    const existingDevice = await device(user.email);
    assert.deepEqual((await Promise.all([reset(current), reset(current)])).map(reply => reply.status).sort(), [200, 400]);
    assert.equal((await reset(current)).status, 400);
    assert.equal((await who(existingDevice)).status, 401);
    const jar = await browser();
    assert.equal((await login(user.email, jar)).status, 401);
    assert.equal((await login(user.email, jar, replacement)).status, 200);
    assert.equal(messages.some(message => message.to !== user.email), false);
  });

  await context.test("password change verifies the old password, revokes sessions and invalidates reset links", async () => {
    const user = await createAccount();
    const a = await device(user.email);
    const b = await device(user.email);
    const token = await resetLink(user.email);
    const bad = await request("POST", "/auth/change-password", {
      jar: a, body: { currentPassword: "Wrong-password", newPassword: replacement },
    });
    assert.equal(bad.status, 400);
    assert.equal((await who(a)).status, 201);
    const [changed, rotated] = await Promise.all([
      request("POST", "/auth/change-password", { jar: a, body: { currentPassword: password, newPassword: replacement } }),
      renew(b),
    ]);
    assert.equal(changed.status, 200);
    assert([200, 401].includes(rotated.status));
    assert.equal(a.has(access), false);
    assert.equal((await who(b)).status, 401);
    assert.equal((await renew(b)).status, 401);
    assert.equal((await reset(token)).status, 400);
    assert.equal((await login(user.email, a, replacement)).status, 200);
  });

  await context.test("cookie writes and authentication endpoints require trusted origin and CSRF", async () => {
    const user = await createAccount();
    const a = await browser();
    for (const [from, token] of [[origin, ""], ["https://other.example.invalid", a.get(csrf)!]]) {
      const denied = await request("POST", "/auth/login", { jar: a, origin: from, csrf: token, body: { email: user.email, password } });
      assert.equal(denied.status, 403);
      if (from !== origin) assert.equal(denied.headers.get("access-control-allow-origin"), null);
    }
    assert.equal((await login(user.email, a)).status, 200);
    for (const [resource, method] of [
      ["/auth/refresh", "POST"], ["/auth/logout", "POST"], ["/auth/logout-all", "POST"],
      ["/auth/forgot-password", "POST"], ["/auth/reset-password", "POST"], ["/auth/change-password", "POST"],
      ["/users/me", "PATCH"], ["/health-profiles/me", "POST"], ["/assessments", "POST"],
    ]) {
      assert.equal((await request(method, resource, { jar: a, csrf: "", body: {} })).status, 403);
    }
    const preflight = await request("OPTIONS", "/auth/login", { origin, preflight: true });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
    assert.match(preflight.headers.get("access-control-allow-headers")!, /x-csrf-token/i);
    const denied = await request("OPTIONS", "/auth/login", { origin: "https://other.example.invalid", preflight: true });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  });

  await context.test("login attempts are rate limited per normalized identity", async () => {
    const email = `${randomUUID()}@example.invalid`;
    for (let i = 0; i < 10; i++) {
      const body = { email: i % 2 ? email : ` ${email.toUpperCase()} `, password };
      assert.equal((await request("POST", "/auth/login", { body })).status, 401);
    }
    const limited = await request("POST", "/auth/login", { body: { email, password } });
    assert.equal(limited.status, 429);
    assert(Number(limited.headers.get("retry-after")) > 0);
  });
});
