import {
  createUser,
  findRegisteredEmail,
  findUserByEmail,
  findUserById,
  findUsers,
  softDeleteUser,
  updateUser,
} from "../repository/user.repository.js";

import type {
  PatchUserReqDto,
  RegisterUserDto,
  UserResponseDto,
} from "../types/user.type.js";

import { hashPassword } from "../utils/password.js";
import { AppError } from "../errors/app-error.js";
import { Prisma } from "../generated/prisma/client.js";

export const registerUser = async (
  data: RegisterUserDto
): Promise<UserResponseDto> => {
  const email = data.email.trim().toLowerCase();

  // Check whether the email already exists
  const existingUser = await findRegisteredEmail(email);

  if (existingUser) {
    throw new AppError("Email already registered", 409);
  }

  // Hash the password
  const passwordHash = await hashPassword(data.password);

  // Create the user
  try {
    const user = await createUser({
      firstName: data.firstName,
      lastName: data.lastName,
      email,
      phoneNumber: data.phoneNumber,
      passwordHash,
    });

    return user;
  } catch (error) {
    // Handle concurrent registrations with the same email
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "Account conflicts with an existing record",
        409
      );
    }

    throw error;
  }
};

export const getUsers = async (): Promise<UserResponseDto[]> => {
  try {
    const users = await findUsers();
    return users ?? [];
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );

  }

}

export const getUserByEmail = async (email: string): Promise<UserResponseDto | null> => {
  try {
    const user = await findUserByEmail(email);
    return user;
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}

export const getUserById = async (id: string): Promise<UserResponseDto | null> => {
  try {
    const user = await findUserById(id);
    return user;
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );

  }
}

const accountWriteError = (error: unknown): AppError => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // The active account may have disappeared since authentication.
    if (error.code === "P2025") return new AppError("Unauthorized", 401);
    if (error.code === "P2034") return new AppError("Conflicting account update", 409);
  }
  return new AppError("Something went wrong", 500);
};

export const updateUserInfo = async (
  id: string,
  data: PatchUserReqDto
): Promise<UserResponseDto> => {
  try {
    return await updateUser(id, data);
  } catch (error) {
    throw accountWriteError(error);
  }
};

export const deleteMyAccount = async (id: string): Promise<UserResponseDto> => {
  try {
    return await softDeleteUser(id);
  } catch (error) {
    throw accountWriteError(error);
  }
};

export const getCurrentUser = async (
  id: string
): Promise<UserResponseDto> => {
  const user = await findUserById(id);

  if (!user || user.status !== "ACTIVE") {
    throw new AppError("Unauthorized", 401);
  }

  return user;
};
