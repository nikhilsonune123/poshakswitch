import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { CreateHealthProfileDto } from "../types/health-profile.type.js";
import { withActiveOwner } from "./user.repository.js";

const healthProfileSelect = {
  id: true,
  dateOfBirth: true,
  biologicalSex: true,
  country: true,
  city: true,
  occupation: true,
  workType: true,
  workSchedule: true,
  workLocation: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.HealthProfileSelect;

export type SelectedHealthProfile = Prisma.HealthProfileGetPayload<{
  select: typeof healthProfileSelect;
}>;

type HealthProfileData = Omit<CreateHealthProfileDto, "dateOfBirth"> & {
  dateOfBirth: Date;
};

const activeOwner = {
  status: "ACTIVE",
  deletedAt: null,
} satisfies Prisma.UserWhereInput;

export const createHealthProfile = (userId: string, data: HealthProfileData) =>
  withActiveOwner(userId, (tx) => tx.healthProfile.create({
    data: {
      ...data,
      user: { connect: { id: userId, ...activeOwner } },
    },
    select: healthProfileSelect,
  }));

export const findHealthProfileByUserId = (userId: string, tx: Prisma.TransactionClient = prisma) =>
  tx.healthProfile.findUnique({
    where: { userId, user: activeOwner },
    select: healthProfileSelect,
  });

export const updateHealthProfileByUserId = (
  userId: string,
  data: Partial<HealthProfileData>
) =>
  withActiveOwner(userId, (tx) => tx.healthProfile.update({
    where: { userId, user: activeOwner },
    data,
    select: healthProfileSelect,
  }));
