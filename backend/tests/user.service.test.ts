import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { prisma } from "../src/config/database.js";
import { AppError } from "../src/errors/app-error.js";
import type { Prisma } from "../src/generated/prisma/client.js";
import { updateUserInfo } from "../src/services/user.service.js";
import type { UserResponseDto } from "../src/types/user.type.js";

const user: UserResponseDto = {
  id: "ad83d704-424e-475b-b13c-44bb406bf1a9",
  userId: 100001,
  firstName: "Fictional",
  lastName: null,
  email: "fixture@example.invalid",
  phoneNumber: null,
  role: "CLIENT",
  status: "ACTIVE",
  isEmailVerified: false,
  isPhoneVerified: false,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
};

const mockUpdate = (
  context: TestContext,
  implementation: (args: Prisma.UserUpdateArgs) => Promise<UserResponseDto>
) => {
  const delegate = prisma.user;
  const update = context.mock.fn(implementation);
  assert.ok(Reflect.set(prisma, "user", new Proxy(delegate, {
    get(target, key, receiver) {
      return key === "update" ? update : Reflect.get(target, key, receiver);
    },
  })));
  context.after(() => {
    Reflect.set(prisma, "user", delegate);
  });
  return update;
};

test("updateUserInfo returns the updated profile for the supplied account UUID", async (context) => {
  const update = mockUpdate(context, async () => user);

  assert.equal(await updateUserInfo(user.id, { firstName: user.firstName, lastName: null }), user);
  assert.deepEqual(update.mock.calls.map(({ arguments: [args] }) => args.where), [
    { id: user.id, deletedAt: null, status: "ACTIVE" },
  ]);
});

test("updateUserInfo preserves the application error when the update fails", async (context) => {
  mockUpdate(context, async () => {
    throw new Error("Fixture database error");
  });

  await assert.rejects(
    updateUserInfo(user.id, { firstName: user.firstName }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 500 &&
      error.message === "Something went wrong"
  );
});
