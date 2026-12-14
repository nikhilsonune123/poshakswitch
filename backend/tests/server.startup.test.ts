import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createAssessmentDatabase } from "./assessment-database.fixture.js";

// Use source here so the suite never tests an old dist/ build.
const launch = (port: number) => {
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15_000,
  });
  let stdout = "";
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += String(chunk); });
  const listening = new Promise<number>((resolve) => {
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
      const match = /API running on port (\d+)\r?\n/.exec(stdout);
      if (match) resolve(Number(match[1]));
    });
  });
  const closed = once(child, "close");
  return {
    first: Promise.race([listening, closed]),
    logs: () => ({ stdout, stderr }),
    stop: async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await closed;
    },
  };
};

test("startup with real PostgreSQL distinguishes readiness from a failed bind", {
  skip: process.env.RUN_ASSESSMENT_DB_TESTS !== "1",
}, async (context) => {
  await createAssessmentDatabase(context);
  const health = (port: number) =>
    fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(3000) });

  await context.test("an occupied port causes a sanitized nonzero exit and no readiness log", async () => {
    const sentinel = createServer((_req, res) => res.writeHead(418).end()).listen(0);
    await once(sentinel, "listening");
    try {
      const address = sentinel.address();
      assert.ok(address && typeof address !== "string");
      const api = launch(address.port);
      try {
        assert.deepEqual(await api.first, [1, null]);
        const { stdout, stderr } = api.logs();
        assert.match(stdout, /PostgreSQL connected successfully/);
        assert.match(stdout, /PostgreSQL disconnected successfully/);
        assert.doesNotMatch(stdout + stderr, /API running|postgresql:|JWT_SECRET|\bat .*server\.ts/);
        assert.match(stderr, /EADDRINUSE/);
        assert.equal((await health(address.port)).status, 418);
      } finally {
        await api.stop();
      }
    } finally {
      sentinel.close();
      sentinel.closeAllConnections();
    }
  });

  await context.test("a successful bind advertises the actual serving port", async () => {
    const api = launch(0);
    try {
      const port = await api.first;
      assert.ok(typeof port === "number" && port > 0);
      const response = await health(port);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).status, "success");
    } finally {
      await api.stop();
    }
  });
});
