import {
  createUser,
  findUserByEmail,
  findUserById,
  findUsers,
  updateUser,
} from "../repository/user.repository.js";

import type {
  PatchUserReqDto,
  // PatchUserReqDto,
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
  const existingUser = await findUserByEmail(email);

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

export const updateUserInfo = async (body: PatchUserReqDto): Promise<UserResponseDto | null> => {
  try {
    const user = await updateUser(body.id, { phoneNumber: body.phoneNumber, firstName: body.firstName, lastName: body.lastName });
    if (user) {
      return user;
    }
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );

  }
}

export const getCurrentUser = async (
  id: string
): Promise<UserResponseDto> => {
  const user = await findUserById(id);

  if (!user || user.status !== "ACTIVE") {
    throw new AppError("Unauthorized", 401);
  }

  return user;
};