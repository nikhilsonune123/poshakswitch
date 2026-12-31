import jwt from "jsonwebtoken";
import { z } from "zod";
import { authConfig } from "../config/auth.js";

const accessTokenPayload = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  iat: z.number().int(),
  exp: z.number().int(),
});

export const generateAccessToken = (
  userId: string, sessionId: string, expiresIn = authConfig.JWT_ACCESS_TOKEN_EXPIRES_IN
): string => jwt.sign({ sid: sessionId }, authConfig.JWT_SECRET, {
  algorithm: "HS256",
  subject: userId,
  expiresIn,
  issuer: authConfig.JWT_ISSUER,
  audience: authConfig.JWT_AUDIENCE,
});

export const verifyAccessToken = (token: string) => accessTokenPayload.parse(
  jwt.verify(token, authConfig.JWT_SECRET, {
    algorithms: ["HS256"],
    issuer: authConfig.JWT_ISSUER,
    audience: authConfig.JWT_AUDIENCE,
    maxAge: authConfig.JWT_ACCESS_TOKEN_EXPIRES_IN,
  })
);
