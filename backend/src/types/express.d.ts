import type { UserResponseDto } from "./user.type.js";

declare global {
  namespace Express {
    interface Request {
      user?: Pick<
        UserResponseDto,
        "id" | "userId" | "role"
      > & { sessionId: string };
    }
  }
}

export {};
