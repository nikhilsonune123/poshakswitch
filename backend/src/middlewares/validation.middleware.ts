import { json, type RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../errors/app-error.js";

const parseJson = json();

// Only translate client errors from the parser itself. Its messages can
// contain request fragments; malformed compressed bodies may lack a type.
export const parseJsonBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error?: unknown) => {
    if (error instanceof Error && "status" in error &&
        (error.status === 400 || error.status === 413 || error.status === 415)) {
      next(new AppError("Invalid request body", error.status));
      return;
    }
    next(error);
  });
};

export const validateBody = (
  schema: ZodType
): RequestHandler => {
  return (req, res, next): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.code === "unrecognized_keys" ? "Unexpected field" : issue.message,
        })),
      });

      return;
    }

    req.body = result.data;
    console.log("Validated schema")
    next();
  };
};
