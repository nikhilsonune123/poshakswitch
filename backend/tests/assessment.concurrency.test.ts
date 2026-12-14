import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { PoolClient } from "pg";

import { createAssessmentHttp, ok, type Reply } from "./assessment-http.fixture.js";

test("assessment write races on independent HTTP and PostgreSQL connections", {
  skip: process.env.RUN_ASSESSMENT_DB_TESTS !== "1",
}, async (context) => {
  const { prisma, pool, base, account, birth, request, ready, read, resultFor } = await createAssessmentHttp(context);
  const update = (id: string, weightKg = 67) => request("PATCH", `/${id}`, { expectedRevision: 2, weightKg });
  const calculate = (id: string) => request("POST", `/${id}/calculate`, { expectedRevision: 2 });
  const finalize = (id: string) => request("POST", `/${id}/finalize`, { expectedRevision: 2 });

  // A third connection holds the target row. Wait for observable database
  // contention, not a timer or an assumption about fetch scheduling.
  const waitForBlocked = async (count: number) => {
    const deadline = Date.now() + 3500;
    do {
      const blocked = await pool.query<{ pid: number; query: string }>(`
        SELECT pid, query FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND cardinality(pg_blocking_pids(pid)) > 0
      `);
      if (blocked.rows.length === count) return blocked.rows;
      await delay(10);
    } while (Date.now() < deadline);
    throw new Error(`Expected ${count} blocked database operations`);
  };

  const race = async (id: string, first: () => Promise<Reply>, second: () => Promise<Reply>) => {
    const gate = await pool.connect();
    const replies: Promise<Reply>[] = [];
    try {
      await gate.query("BEGIN");
      await gate.query("SELECT id FROM nutrition_assessments WHERE id = $1 FOR UPDATE", [id]);
      replies.push(first());
      await waitForBlocked(1);
      replies.push(second());
      const waiting = await waitForBlocked(2);
      assert.notEqual(waiting[0].pid, waiting[1].pid);
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    return Promise.all(replies);
  };

  const assertFinal = async (id: string, reply: Reply) => {
    const final = ok(reply);
    assert.equal(final.status, "FINALIZED");
    assert.equal(final.resultStatus, "CURRENT");
    assert.equal(final.result?.assessmentRevision, 2);
    assert.equal(final.revision, 2);
    assert.equal(final.weightKg, 65);
    assert.ok(final.finalizedAt);
    assert.equal(await prisma.assessmentResult.count({ where: { assessmentId: id } }), 1);
    assert.deepEqual(await read(id), final);
  };

  await context.test("two competing PATCH requests accept exactly one revision", async () => {
    const { id } = await ready();
    const [winner, loser] = await race(id, () => update(id), () => update(id, 68));
    assert.equal(ok(winner).revision, 3);
    assert.equal(loser.status, 409);
    assert.equal((await read(id)).weightKg, 67);
  });

  await context.test("calculation first: the following edit hides its result as stale", async () => {
    const { id } = await ready();
    const [calculated, updated] = await race(id, () => calculate(id), () => update(id));
    assert.equal(ok(calculated).result?.assessmentRevision, 2);
    assert.equal(ok(updated).revision, 3);
    const row = await read(id);
    assert.equal(row.resultStatus, "STALE");
    assert.equal(row.result, null);
    assert.equal((await resultFor(id))?.assessmentRevision, 2);
  });

  await context.test("edit first: a waiting old calculation cannot persist a result", async () => {
    const { id } = await ready();
    const [updated, calculated] = await race(id, () => update(id), () => calculate(id));
    assert.equal(ok(updated).revision, 3);
    assert.equal(calculated.status, 409);
    assert.equal(await resultFor(id), null);
    assert.equal((await read(id)).resultStatus, "NOT_CALCULATED");
  });

  await context.test("finalization first: a waiting calculation cannot overwrite the final result", async () => {
    const { id } = await ready();
    const [final, calculation] = await race(id, () => finalize(id), () => calculate(id));
    assert.equal(calculation.status, 409);
    await assertFinal(id, final);
  });

  await context.test("calculation first: finalization safely recomputes and retains one result", async () => {
    const { id } = await ready();
    const [draft, final] = await race(id, () => calculate(id), () => finalize(id));
    assert.equal(ok(draft).status, "DRAFT");
    await assertFinal(id, final);
  });

  await context.test("finalization first: an edit cannot mutate the finalized answers", async () => {
    const { id } = await ready();
    const [final, updated] = await race(id, () => finalize(id), () => update(id));
    assert.equal(updated.status, 409);
    await assertFinal(id, final);
  });

  await context.test("edit first: finalization with the previous expectedRevision conflicts", async () => {
    const { id } = await ready();
    const [updated, final] = await race(id, () => update(id), () => finalize(id));
    assert.equal(ok(updated).revision, 3);
    assert.equal(final.status, 409);
    assert.equal((await read(id)).status, "DRAFT");
    assert.equal(await resultFor(id), null);
  });

  await context.test("two finalizations commit one transition and one result; later races change nothing", async () => {
    const { id } = await ready();
    const [final, repeated] = await race(id, () => finalize(id), () => finalize(id));
    assert.equal(repeated.status, 409);
    await assertFinal(id, final);
    const stored = await resultFor(id);
    const attempts = await race(id, () => update(id), () => calculate(id));
    assert.deepEqual(attempts.map((r) => r.status), [409, 409]);
    assert.deepEqual(await resultFor(id), stored);
    assert.deepEqual(await read(id), ok(final));
  });

  const writeAccount = async (token: string, method: "PATCH" | "DELETE") => {
    const response = await fetch(`${base}/users/me`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: method === "PATCH" ? JSON.stringify({ firstName: "Changed" }) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.doesNotMatch(text, /Prisma|SQLSTATE|passwordHash|private-test-hash/);
    if (response.status === 500) {
      assert.deepEqual(JSON.parse(text), { success: false, message: "Something went wrong" });
    }
    return response.status;
  };

  await context.test("account updates waiting on deactivation or deletion fail without changing personal data", async () => {
    for (const status of ["INACTIVE", "DELETED"]) {
      const user = await account();
      const gate = await pool.connect();
      let pending: Promise<number>;
      try {
        await gate.query("BEGIN");
        await gate.query("UPDATE users SET status = $2, deleted_at = $3 WHERE id = $1",
          [user.id, status, status === "DELETED" ? new Date() : null]);
        pending = writeAccount(user.token, "PATCH");
        await waitForBlocked(1);
        await gate.query("COMMIT");
      } finally {
        await gate.query("ROLLBACK");
        gate.release();
      }
      assert.equal(await pending, 401);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(stored.status, status);
      assert.equal(stored.firstName, "Isolated");
    }
  });

  await context.test("competing self-deletes produce one transition and one unauthorized response", async () => {
    const user = await account();
    const gate = await pool.connect();
    const deletes: Promise<number>[] = [];
    try {
      await gate.query("BEGIN");
      await gate.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [user.id]);
      for (const n of [1, 2]) {
        deletes.push(writeAccount(user.token, "DELETE"));
        await waitForBlocked(n);
      }
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    assert.deepEqual((await Promise.all(deletes)).sort(), [201, 401]);
    assert.equal(await writeAccount(user.token, "DELETE"), 401);
    assert.ok((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt);
  });

  const insert = (token: string, profile: boolean) => profile
    ? request("POST", "/health-profiles/me", { dateOfBirth: birth }, token)
    : request("POST", "", { assessmentType: "QUICK" }, token);

  await context.test("account closure waits for a started profile or assessment insert on that owner only", async () => {
    for (const profile of [true, false]) {
      const user = await account({ profile: !profile });
      const other = await account();
      const gate = await pool.connect();
      let creation: Promise<Reply>;
      let closure: Promise<number>;
      try {
        await gate.query("BEGIN");
        await gate.query(profile ? "LOCK TABLE health_profiles IN SHARE MODE"
          : "LOCK TABLE nutrition_assessments IN SHARE MODE");
        creation = insert(user.token, profile);
        const [blocked] = await waitForBlocked(1);
        assert.match(blocked.query, /^INSERT INTO/i);
        closure = writeAccount(user.token, "DELETE");
        await waitForBlocked(2);
        assert.equal(await writeAccount(other.token, "PATCH"), 201);
      } finally {
        await gate.query("ROLLBACK");
        gate.release();
      }
      assert.equal((await creation).status, 201);
      assert.equal(await closure, 201);
      assert.equal((await insert(user.token, profile)).status, 401);
    }
  });

  await context.test("closure winning the owner lock prevents profile and assessment creation", async () => {
    for (const [profile, status] of [
      [true, "INACTIVE"], [false, "INACTIVE"], [true, "DELETED"], [false, "DELETED"],
    ] as const) {
      const user = await account({ profile: !profile });
      const gate = await pool.connect();
      let creation: Promise<Reply>;
      try {
        await gate.query("BEGIN");
        await gate.query("UPDATE users SET status=$2, deleted_at=$3 WHERE id=$1",
          [user.id, status, status === "DELETED" ? new Date() : null]);
        creation = insert(user.token, profile);
        await waitForBlocked(1);
        await gate.query("COMMIT");
      } finally {
        await gate.query("ROLLBACK");
        gate.release();
      }
      assert.equal((await creation).status, 401);
      assert.equal(await prisma.healthProfile.count({ where: { userId: user.id } }), profile ? 0 : 1);
      assert.equal(await prisma.nutritionAssessment.count({ where: { healthProfile: { userId: user.id } } }), 0);
    }
  });

  await context.test("queued health edits and calculations cannot commit after account closure", async () => {
    const user = await account();
    const { id } = await ready({}, "DETAILED", user.token);
    const snapshot = () => prisma.nutritionAssessment.findUniqueOrThrow({
      where: { id }, include: { result: true, healthProfile: true },
    });
    const before = await snapshot();
    const gate = await pool.connect();
    let writes: Promise<Reply>[];
    try {
      await gate.query("BEGIN");
      await gate.query("UPDATE users SET status='DELETED', deleted_at=now() WHERE id=$1", [user.id]);
      writes = [
        request("PATCH", "/health-profiles/me", { city: "Changed" }, user.token),
        request("PATCH", `/${id}`, { expectedRevision: 2, weightKg: 61 }, user.token),
        request("POST", `/${id}/calculate`, { expectedRevision: 2 }, user.token),
        request("POST", `/${id}/finalize`, { expectedRevision: 2 }, user.token),
      ];
      await waitForBlocked(writes.length);
      await gate.query("COMMIT");
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    const replies = await Promise.all(writes);
    assert.deepEqual(replies.map((r) => r.status), [401, 404, 404, 404]);
    for (const r of replies) assert.equal(r.body.data, undefined);
    assert.deepEqual(await snapshot(), before);
  });

  await context.test("two profile inserts still reach the unique constraint with shared owner locks", async () => {
    const user = await account({ profile: false });
    const gate = await pool.connect();
    const replies: Promise<Reply>[] = [];
    try {
      await gate.query("BEGIN");
      await gate.query("LOCK TABLE health_profiles IN SHARE MODE");
      for (const n of [1, 2]) {
        replies.push(insert(user.token, true));
        await waitForBlocked(n);
      }
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    assert.deepEqual((await Promise.all(replies)).map((r) => r.status).sort(), [201, 409]);
    assert.equal(await prisma.healthProfile.count({ where: { userId: user.id } }), 1);
  });

  // Induce real PostgreSQL errors without disabling constraints or changing
  // tables. Cancel only the blocked test write in this disposable database.
  const cancelBlocked = async (gate: PoolClient, pid: number) => {
    const cancelled = await gate.query(`
      SELECT pg_cancel_backend(pid) AS ok FROM pg_stat_activity
      WHERE pid = $1 AND datname = current_database() AND usename = current_user
        AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
    `, [pid]);
    assert.equal(cancelled.rows[0]?.ok, true);
  };

  await context.test("unexpected account write failures remain sanitized 500s without mutation", async () => {
    const user = await account();
    const gate = await pool.connect();
    try {
      await gate.query("BEGIN");
      await gate.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [user.id]);
      for (const method of ["PATCH", "DELETE"] as const) {
        const reply = writeAccount(user.token, method);
        const [blocked] = await waitForBlocked(1);
        assert.match(blocked.query, /^UPDATE .*"users"/i);
        await cancelBlocked(gate, blocked.pid);
        assert.equal(await reply, 500);
      }
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(stored.firstName, "Isolated");
    assert.equal(stored.status, "ACTIVE");
    assert.equal(stored.deletedAt, null);
  });

  const failWrite = async (id: string, table: "assessment_results" | "nutrition_assessments", revision: number) => {
    const gate = await pool.connect();
    try {
      await gate.query("BEGIN");
      await gate.query(`LOCK TABLE ${table} IN SHARE MODE`);
      const response = request("POST", `/${id}/finalize`, { expectedRevision: revision });
      const [waiting] = await waitForBlocked(1);
      assert.match(waiting.query, /^(INSERT INTO|UPDATE)/i);
      assert.ok(waiting.query.includes(table));
      if (table === "nutrition_assessments") assert.match(waiting.query, /SET .*"finalized_at"/);
      await cancelBlocked(gate, waiting.pid);
      const failure = await response;
      assert.equal(failure.status, 500);
      assert.deepEqual(failure.body, { success: false, message: "Internal server error" });
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
    }
  };

  await context.test("a failed result INSERT leaves a draft and no result, with sanitized errors", async (t) => {
    const messages: unknown[][] = [];
    t.mock.method(console, "error", (...args: unknown[]) => { messages.push(args); });
    const draft = await ready({ medicalDetails: { relevantHistory: "Sensitive test history" } }, "DETAILED");
    await failWrite(draft.id, "assessment_results", draft.revision);
    assert.deepEqual(await read(draft.id), draft);
    assert.equal(await resultFor(draft.id), null);
    assert.doesNotMatch(JSON.stringify(messages), /Sensitive test history|medicalDetails|INSERT INTO|SQLSTATE/);
  });

  await context.test("a failed final status write rolls back result replacement and preserves the stale revision", async () => {
    const { id } = await ready();
    ok(await calculate(id));
    const old = await resultFor(id);
    const edited = ok(await update(id));
    assert.equal(edited.resultStatus, "STALE");
    await failWrite(id, "nutrition_assessments", edited.revision);
    assert.deepEqual(await read(id), edited);
    assert.deepEqual(await resultFor(id), old);
    const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: edited.revision }));
    assert.equal(final.result?.assessmentRevision, 3);
    assert.equal(final.weightKg, 67);
    assert.equal(final.result?.proteinReferenceWeightKg, null);
  });
});
