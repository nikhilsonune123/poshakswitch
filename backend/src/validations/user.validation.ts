import { z } from "zod";
import { databaseText, emailSchema, passwordSchema } from "./shared.validation.js";

export const userIdParamSchema = z.uuid();
export const userEmailLookupSchema = z.strictObject({ email: emailSchema });

const firstName = databaseText(100, "First name is required");
const lastName = databaseText(100);

export const registerUserSchema = z.strictObject({
  firstName,
  lastName: lastName.optional(),
  email: emailSchema,

  phoneNumber: z
    .string()
    .trim()
    .regex(
      /^\+[1-9]\d{7,14}$/,
      "Invalid phone number with country code"
    )
    .optional(),

  password: passwordSchema,
});

export const updateUserSchema = z
  .strictObject({
    firstName: firstName.optional(),
    lastName: lastName.nullish(),

    phoneNumber: z
      .string()
      .trim()
      .regex(
        /^\+[1-9]\d{7,14}$/,
        "Invalid phone number with country code"
      )
      .nullable()
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    {
      message: "At least one field must be provided",
    }
  );
