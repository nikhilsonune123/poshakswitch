import { z } from "zod";

export const loginSchema = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(255)
    .pipe(
      z.email({
        error: "Invalid email address",
      })
    ),

  password: z
    .string()
    .min(6, "Password must have at least 15 characters")
    .max(20, "Password must not be more than 15 characters"),
});