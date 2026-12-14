import type { RequestHandler } from "express";

import { getCurrentUser, getUserByEmail, getUserById, getUsers, registerUser, updateUserInfo } from "../services/user.service.js";

import type {
  PatchUserReqDto,
  RegisterUserDto
} from "../types/user.type.js";
import { AppError } from "../errors/app-error.js";
import { softDeleteUser } from "../repository/user.repository.js";
import { userIdParamSchema } from "../validations/user.validation.js";

export const registerUserController: RequestHandler<
  {},
  unknown,
  RegisterUserDto
> = async (req, res, next): Promise<void> => {
  try {
    const user = await registerUser(req.body);

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const getUsersController: RequestHandler<
  {},
  unknown
> = async (req, res, next): Promise<void> => {
  try {
    const user = await getUsers();

    res.status(201).json({
      success: true,
      message: "Users fetched successfully",
      data: user,
    });
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
};

export const getUserByIdController: RequestHandler<
  { id: string },
  unknown
> = async (req, res, next): Promise<void> => {
  try {

    const id = userIdParamSchema.safeParse(req.params.id);
    if (!id.success) {
      throw new AppError("Invalid user ID", 400);
    }

    const user = await getUserById(id.data);
    if (!user) {
      throw new AppError("User not found", 404);
    }

    res.status(201).json({
      success: true,
      message: "User fetched successfully",
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export const getUserByEmailController: RequestHandler<
  {},
  unknown,
  { email: string }
> = async (req, res, next): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }

    const user = req.user.role === "ADMIN"
      ? await getUserByEmail(req.body?.email)
      : await getCurrentUser(req.user.id);

    if (req.user.role !== "ADMIN" && user?.email !== req.body?.email) {
      throw new AppError("Access denied", 403);
    }

    res.status(201).json({
      success: true,
      message: "User fetched successfully with email",
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export const getCurrentUserController: RequestHandler<
  {},
  unknown
> = async (req, res, next): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }
    const user = await getCurrentUser(req.user.id);

    res.status(201).json({
      success: true,
      message: "User fetched successfully",
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export const updateUserController: RequestHandler<
  {},
  unknown,
  PatchUserReqDto
> = async (req, res, next): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }
    const user = await updateUserInfo(req.user.id, req.body);

    res.status(201).json({
      success: true,
      message: "User Updated Successfully!!",
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export const softDeleteUserController: RequestHandler<
  {}
> = async (req, res, next): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }
    const user = await softDeleteUser(req.user.id);
    res.status(201).json({
      success: true,
      message: "User Updated Successfully!!",
      data: user,
    });
  } catch (error) {
    next(error instanceof AppError ? error : new AppError("Something went wrong", 500));
  }
}
