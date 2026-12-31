import { createHash, randomBytes } from "node:crypto";

export const opaqueTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const createOpaqueToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
