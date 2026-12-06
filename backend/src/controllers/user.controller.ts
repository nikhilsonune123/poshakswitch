import type { RequestHandler } from "express";

import { getCurrentUser, getUserByEmail, getUsers, registerUser, updateUserInfo } from "../services/user.service.js";

import type {
  PatchUserReqDto,
  // PatchUserReqDto,
  RegisterUserDto
} from "../types/user.type.js";
import { AppError } from "../errors/app-error.js";
import { softDeleteUser } from "../repository/user.repository.js";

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

    const id = req.params?.id
    const user = await getUsers();

    res.status(201).json({
      success: true,
      message: "User fetched successfully",
      data: user,
    });
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}

export const getUserByEmailController: RequestHandler<
  {},
  unknown,
  { email: string }
> = async (req, res, next): Promise<void> => {
  try {
    console.log(req.body);
    const user = await getUserByEmail(req.body.email);

    res.status(201).json({
      success: true,
      message: "User fetched successfully with email",
      data: user,
    });
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}

export const getCurrentUserController: RequestHandler<
  {},
  unknown
> = async (req, res, next): Promise<void> => {
  try {
    const user = await getCurrentUser(req.user?.id);

    res.status(201).json({
      success: true,
      message: "User fetched successfully!",
      data: user,
    });
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}

export const updateUserController: RequestHandler<
  {},
  unknown,
  PatchUserReqDto
> = async (req, res, next): Promise<void> => {
  try {
    req.body['id'] = req.user?.id;
    console.log(req.body);
    const user = await updateUserInfo(req.body);

    res.status(201).json({
      success: true,
      message: "User Updated Successfully!!",
      data: user,
    });
  } catch (error) {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}

export const softDeleteUserController: RequestHandler<
  {}
> = async (req, res, next): Promise<void> => {
  try {
    const id = req.user?.id;
    const user = await softDeleteUser(id);
    res.status(201).json({
      success: true,
      message: "User Updated Successfully!!",
      data: user,
    });
  } catch {
    throw new AppError(
      "Something went wrong",
      500
    );
  }
}