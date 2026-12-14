import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { TestContext } from "node:test";
import pg from "pg";

/** HTTP writes must commit on separate connections to exercise real row locks.
 * Only a newly created, uniquely named local database may receive fixtures. */
export const createAssessmentDatabase = async (context: TestContext) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  url.search = "";
  url.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const name = `poshak_assessment_test_${randomUUID().replaceAll("-", "")}`;
  let created = false;
  let disconnect: (() => Promise<void>) | undefined;
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  context.after(async () => {
    try {
      await disconnect?.();
      await pool.end();
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
  });
  const server = await admin.query("SELECT host(inet_server_addr()) AS ip");
  assert.ok(["127.0.0.1", "::1"].includes(server.rows[0].ip));
  await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
  created = true;
  assert.equal((await pool.query("SELECT current_database() AS name")).rows[0].name, name);
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  const dirs = (await readdir(migrations)).filter((dir) => /^\d+_/.test(dir)).sort();
  for (const dir of dirs) {
    await pool.query(await readFile(new URL(`${dir}/migration.sql`, migrations), "utf8"));
  }

  // Import the application only after switching this isolated test process.
  process.env.DATABASE_URL = url.href;
  process.env.JWT_SECRET = randomBytes(64).toString("hex");
  process.env.JWT_ISSUER = "assessment-test";
  process.env.JWT_AUDIENCE = "assessment-test";
  process.env.JWT_ACCESS_TOKEN_EXPIRES_IN = "900";
  const { prisma } = await import("../src/config/database.js");
  disconnect = () => prisma.$disconnect();
  const [database] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(database.name, name);
  return { prisma, pool };
};
