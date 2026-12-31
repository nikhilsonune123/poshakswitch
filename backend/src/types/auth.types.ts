import type { z } from "zod";
import type { loginSchema } from "../validations/auth.validation.js";
import type { UserResponseDto } from "./user.type.js";

export type LoginDto = z.infer<typeof loginSchema>;

export type AuthUserDto = Pick<
  UserResponseDto,
  | "userId"
  | "firstName"
  | "lastName"
  | "email"
  | "role"
>;

export type LoginResponseDto = {
  accessToken?: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: AuthUserDto;
};
