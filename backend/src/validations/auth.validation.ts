import { z } from "zod";
import { emailSchema, passwordSchema } from "./shared.validation.js";
import { opaqueTokenPattern } from "../utils/auth-tokens.js";

export const loginSchema = z.strictObject({
  email: emailSchema,

  password: passwordSchema,
});

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });
export const resetPasswordSchema = z.strictObject({
  token: z.string().regex(opaqueTokenPattern, "Invalid reset token format"),
  newPassword: passwordSchema,
});
export const changePasswordSchema = z.strictObject({
  currentPassword: passwordSchema,
  newPassword: passwordSchema,
});
