import type { z } from "zod";
import type { User } from "../generated/prisma/client.js";
import type { registerUserSchema, updateUserSchema } from "../validations/user.validation.js";

// Registration request DTO
export type RegisterUserDto = z.infer<typeof registerUserSchema>;

export type PatchUserReqDto = z.infer<typeof updateUserSchema>;

// User response DTO
export type UserResponseDto = Pick<
  User,
  | "id"
  | "userId"
  | "firstName"
  | "lastName"
  | "email"
  | "phoneNumber"
  | "role"
  | "status"
  | "isEmailVerified"
  | "isPhoneVerified"
  | "createdAt"
  | "updatedAt"
>;
