import type { Request, RequestHandler, Response } from "express";
import { AppError } from "../errors/app-error.js";
import {
  authCookies, clearSessionCookies, readAccessCredential, readCookie, setSessionCookies,
} from "../middlewares/auth-cookies.js";
import {
  changePassword, loginUser, logoutAllSessions, logoutSession, refreshSession,
  requestPasswordReset, resetPassword, type PasswordResetDelivery,
} from "../services/auth.service.js";
import { verifyAccessToken } from "../utils/jwt.js";
import type { LoginResponseDto } from "../types/auth.types.js";

const identity = (req: Request) => {
  if (!req.user) throw new AppError("Authentication required", 401);
  return { sub: req.user.id, sid: req.user.sessionId };
};

const ok = (res: Response, message: string, data: unknown = null) =>
  res.json({ success: true, message, data });

export const loginController: RequestHandler = async (req, res) => {
  const credentials = await loginUser(req.body);
  setSessionCookies(res, credentials);
  const { tokenType, expiresIn, user, accessToken } = credentials;
  // Existing non-browser clients can still acquire a bearer token at login.
  // Origin-checked browser requests get only the user and lifetime in JSON.
  const data: LoginResponseDto = {
    tokenType, expiresIn, user, ...(req.get("origin") === undefined && { accessToken }),
  };
  ok(res, "Login successful", data);
};

export const refreshController: RequestHandler = async (req, res) => {
  if (req.get("authorization") !== undefined) throw new AppError("Refresh requires cookie credentials", 400);
  try {
    const credentials = await refreshSession(readCookie(req, authCookies.refresh));
    setSessionCookies(res, credentials);
    ok(res, "Session refreshed", { tokenType: credentials.tokenType, expiresIn: credentials.expiresIn });
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 401) clearSessionCookies(res);
    throw error;
  }
};

export const logoutController: RequestHandler = async (req, res) => {
  const token = readAccessCredential(req);
  const session = (() => {
    try {
      return token ? verifyAccessToken(token) : undefined;
    } catch {
      return undefined;
    }
  })();
  await logoutSession(session, readCookie(req, authCookies.refresh));
  clearSessionCookies(res);
  ok(res, "Session signed out");
};

export const logoutAllController: RequestHandler = async (req, res) => {
  await logoutAllSessions(identity(req));
  clearSessionCookies(res);
  ok(res, "All sessions signed out");
};

export const forgotPasswordController = (
  mayDeliver: (email: string) => boolean, deliver?: PasswordResetDelivery
): RequestHandler => (req, res) => {
  const { email } = req.body;
  if (mayDeliver(email) && deliver) {
    // Do not expose account existence, DB timing, or provider latency/status
    // through the HTTP response. Providers must not log the message content.
    void requestPasswordReset(email, deliver).catch(() => console.error("Password recovery delivery failed"));
  }
  ok(res, "If the account is eligible, a password reset link will be sent");
};

export const resetPasswordController: RequestHandler = async (req, res) => {
  await resetPassword(req.body.token, req.body.newPassword);
  // A reset is authorized by the reset token, not by the browser's session.
  // Leave cookies untouched so a different signed-in account isn't logged out locally.
  ok(res, "Password reset successful");
};

export const changePasswordController: RequestHandler = async (req, res) => {
  await changePassword(identity(req), req.body.currentPassword, req.body.newPassword);
  clearSessionCookies(res);
  ok(res, "Password changed; sign in again");
};
