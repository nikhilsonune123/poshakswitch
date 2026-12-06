import { findUserForAuthentication } from "../repository/user.repository.js";

import { verifyPassword } from "../utils/password.js";

import {
  generateAccessToken,
  ACCESS_TOKEN_EXPIRES_IN,
} from "../utils/jwt.js";

import { AppError } from "../errors/app-error.js";

import type {
  LoginDto,
  LoginResponseDto,
} from "../types/auth.types.js";

export const loginUser = async (
  data: LoginDto
): Promise<LoginResponseDto> => {
  const email = data.email.trim().toLowerCase();

  // Find active user by email
  const user = await findUserForAuthentication(email);

  if (!user) {
    throw new AppError("Invalid email or password", 401);
  }

  // Verify password
  const isPasswordValid = await verifyPassword(
    data.password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    throw new AppError("Invalid email or password", 401);
  }

  // Generate JWT access token
  const accessToken = generateAccessToken(user.id);

  // Return authentication response
  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn: ACCESS_TOKEN_EXPIRES_IN,
    user: {
      userId: user.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
    },
  };
};