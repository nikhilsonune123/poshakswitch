import "dotenv/config";
import { z } from "zod";

const seconds = (fallback: number, max: number) => z.coerce.number().int().min(1).max(max).default(fallback);

const settings = z.object({
  JWT_SECRET: z.string().regex(/^[a-fA-F0-9]{128}$/),
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),
  JWT_ACCESS_TOKEN_EXPIRES_IN: seconds(900, 900),
  AUTH_REFRESH_IDLE_SECONDS: seconds(604800, 2592000),
  AUTH_SESSION_MAX_SECONDS: seconds(2592000, 7776000),
  AUTH_PASSWORD_RESET_SECONDS: seconds(900, 3600),
  AUTH_ALLOW_INSECURE_HTTP: z.enum(["true", "false"]).default("false"),
  AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  FRONTEND_URL: z.url().default("http://localhost:5173"),
}).safeParse(process.env);

if (!settings.success) {
  throw new Error(`Invalid authentication configuration: ${settings.error.issues.map(issue => issue.path.join(".")).join(", ")}`);
}
const config = settings.data;
const frontend = new URL(config.FRONTEND_URL);
const production = process.env.NODE_ENV === "production";
const insecure = config.AUTH_ALLOW_INSECURE_HTTP === "true";
const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(frontend.hostname);
if (!["http:", "https:"].includes(frontend.protocol) || frontend.href !== `${frontend.origin}/` ||
    (production && (!process.env.FRONTEND_URL || frontend.protocol !== "https:" || insecure)) ||
    (insecure && (!loopback || config.AUTH_COOKIE_SAME_SITE === "none")) ||
    config.AUTH_REFRESH_IDLE_SECONDS > config.AUTH_SESSION_MAX_SECONDS) {
  throw new Error("Invalid authentication origin, cookie or session configuration");
}

export const authConfig = {
  ...config,
  frontendOrigin: frontend.origin,
  secureCookies: !insecure,
};
