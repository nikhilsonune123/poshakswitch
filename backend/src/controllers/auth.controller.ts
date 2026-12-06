import type { RequestHandler } from "express";

import { loginUser } from "../services/auth.service.js";

import type {
  LoginDto,
  LoginResponseDto,
} from "../types/auth.types.js";

export const loginController: RequestHandler<
  {},
  unknown,
  LoginDto
> = async (req, res, next): Promise<void> => {
  try {
    const data: LoginResponseDto = await loginUser(req.body);

    res.setHeader("Cache-Control", "no-store");

    res.status(200).json({
      success: true,
      message: "Login successful",
      data,
    });
  } catch (error) {
    next(error);
  }
};