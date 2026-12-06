import "dotenv/config";
import jwt from "jsonwebtoken";
import { z } from "zod";

// JWT environment configuration
const jwtConfigSchema = z.object({
  JWT_SECRET: z.string().regex(
    /^[a-fA-F0-9]{128}$/,
    "JWT_SECRET must be a 128-character hexadecimal string"
  ),

  JWT_ACCESS_TOKEN_EXPIRES_IN: z.coerce
    .number()
    .int()
    .positive()
    .max(900),

  JWT_ISSUER: z.string().min(1),

  JWT_AUDIENCE: z.string().min(1),
});

const config = jwtConfigSchema.parse(process.env);

// Access token payload validation
const accessTokenPayloadSchema = z.object({
  sub: z.uuid(),
  iat: z.number().int(),
  exp: z.number().int(),
});

export type AccessTokenPayload = z.infer<
  typeof accessTokenPayloadSchema
>;

export const ACCESS_TOKEN_EXPIRES_IN =
  config.JWT_ACCESS_TOKEN_EXPIRES_IN;

// Generate access token
export const generateAccessToken = (
  userId: string
): string => {
  return jwt.sign(
    {},
    config.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: userId,
      expiresIn: ACCESS_TOKEN_EXPIRES_IN,
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
    }
  );
};

// Verify access token
export const verifyAccessToken = (
  token: string
): AccessTokenPayload => {
  const decoded = jwt.verify(
    token,
    config.JWT_SECRET,
    {
      algorithms: ["HS256"],
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
      maxAge: ACCESS_TOKEN_EXPIRES_IN,
    }
  );

  return accessTokenPayloadSchema.parse(decoded);
};