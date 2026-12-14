import type { Request, RequestHandler } from "express";

import { AppError } from "../errors/app-error.js";
import {
  createMyHealthProfile,
  getMyHealthProfile,
  updateMyHealthProfile,
} from "../services/health-profile.service.js";
import type {
  CreateHealthProfileDto,
  UpdateHealthProfileDto,
} from "../types/health-profile.type.js";

const requireOwnerId = (user: Request["user"]): string => {
  if (!user) {
    throw new AppError("Authentication required", 401);
  }
  return user.id;
};

export const createHealthProfileController: RequestHandler<
  Record<string, never>,
  unknown,
  CreateHealthProfileDto
> = async (req, res) => {
  const profile = await createMyHealthProfile(requireOwnerId(req.user), req.body);
  res.status(201).json({
    success: true,
    message: "Health profile created successfully",
    data: profile,
  });
};

export const getHealthProfileController: RequestHandler = async (req, res) => {
  const profile = await getMyHealthProfile(requireOwnerId(req.user));
  res.status(200).json({
    success: true,
    message: "Health profile fetched successfully",
    data: profile,
  });
};

export const updateHealthProfileController: RequestHandler<
  Record<string, never>,
  unknown,
  UpdateHealthProfileDto
> = async (req, res) => {
  const profile = await updateMyHealthProfile(requireOwnerId(req.user), req.body);
  res.status(200).json({
    success: true,
    message: "Health profile updated successfully",
    data: profile,
  });
};
