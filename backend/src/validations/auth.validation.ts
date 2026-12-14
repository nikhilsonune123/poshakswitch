import { z } from "zod";
import { emailSchema, passwordSchema } from "./shared.validation.js";

export const loginSchema = z.strictObject({
  email: emailSchema,

  password: passwordSchema,
});
