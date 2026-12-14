import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().max(255)
  .pipe(z.email({ error: "Invalid email address" }));

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 20;

export const passwordSchema = z.string()
  .min(MIN_PASSWORD_LENGTH, `Password must have at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `Password must not be more than ${MAX_PASSWORD_LENGTH} characters`);

// PostgreSQL text cannot contain NUL. Reject lone UTF-16 surrogates before
// transport can replace them with U+FFFD; valid pairs are single code points.
export const databaseText = (max: number, required?: string) =>
  z.string().trim().min(1, required).max(max)
    .refine((value) => !/[\0\uD800-\uDFFF]/u.test(value), "Invalid text");
