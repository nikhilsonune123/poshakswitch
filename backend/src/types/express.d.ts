import type { UserResponseDto } from "./user.types.js";

declare global {
  namespace Express {
    interface Request {
      user?: Pick<
        UserResponseDto,
        "id" | "userId" | "role"
      >;
    }
  }
}

export {};