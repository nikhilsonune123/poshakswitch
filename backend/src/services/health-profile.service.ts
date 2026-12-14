import { AppError } from "../errors/app-error.js";
import { Prisma } from "../generated/prisma/client.js";
import {
  createHealthProfile,
  findHealthProfileByUserId,
  updateHealthProfileByUserId,
  type SelectedHealthProfile,
} from "../repository/health-profile.repository.js";
import type {
  CreateHealthProfileDto,
  HealthProfileResponseDto,
  UpdateHealthProfileDto,
} from "../types/health-profile.type.js";

const toResponse = (profile: SelectedHealthProfile): HealthProfileResponseDto => ({
  ...profile,
  dateOfBirth: profile.dateOfBirth.toISOString().slice(0, 10),
  createdAt: profile.createdAt.toISOString(),
  updatedAt: profile.updatedAt.toISOString(),
});

export const createMyHealthProfile = async (userId: string, data: CreateHealthProfileDto) => {
  try {
    const profile = await createHealthProfile(userId, {
      ...data,
      dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`),
    });
    if (!profile) throw new AppError("Unauthorized", 401);
    return toResponse(profile);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // The required one-to-one relation cannot replace an existing profile.
      // The unique index also rejects competing inserts.
      if (error.code === "P2014" || error.code === "P2002") {
        throw new AppError("Health profile already exists", 409);
      }
      if (error.code === "P2025") {
        throw new AppError("Unauthorized", 401);
      }
    }
    throw error;
  }
};

export const getMyHealthProfile = async (userId: string) => {
  const profile = await findHealthProfileByUserId(userId);
  if (!profile) {
    throw new AppError("Health profile not found", 404);
  }
  return toResponse(profile);
};

export const updateMyHealthProfile = async (userId: string, data: UpdateHealthProfileDto) => {
  const { dateOfBirth, ...details } = data;
  const changes = dateOfBirth === undefined
    ? details
    : { ...details, dateOfBirth: new Date(`${dateOfBirth}T00:00:00.000Z`) };

  try {
    const profile = await updateHealthProfileByUserId(userId, changes);
    if (!profile) throw new AppError("Unauthorized", 401);
    return toResponse(profile);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError("Health profile not found", 404);
    }
    throw error;
  }
};
