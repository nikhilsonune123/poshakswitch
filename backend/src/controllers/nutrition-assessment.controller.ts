import type { Request, RequestHandler } from "express";

import { AppError } from "../errors/app-error.js";
import {
  calculateMyAssessment,
  createMyAssessment,
  finalizeMyAssessment,
  getLatestMyAssessment,
  getMyAssessment,
  listMyAssessments,
  updateMyAssessment,
} from "../services/nutrition-assessment.service.js";
import type { AssessmentActionDto, CreateAssessmentDto, UpdateAssessmentDto } from "../types/nutrition-assessment-api.type.js";
import { assessmentHistorySchema } from "../validations/nutrition-assessment.validation.js";

const owner = (req: Request): string => {
  if (!req.user) throw new AppError("Authentication required", 401);
  return req.user.id;
};

export const createAssessmentController: RequestHandler<
  Record<string, never>, unknown, CreateAssessmentDto
> = async (req, res) => {
  const data = await createMyAssessment(owner(req), req.body);
  res.status(201).json({ success: true, message: "Assessment created successfully", data });
};

export const listAssessmentsController: RequestHandler = async (req, res) => {
  const query = assessmentHistorySchema.safeParse(req.query);
  if (!query.success) throw new AppError("Invalid assessment history query", 400);
  const data = await listMyAssessments(owner(req), query.data);
  res.status(200).json({ success: true, message: "Assessments fetched successfully", data });
};

export const latestAssessmentController: RequestHandler = async (req, res) => {
  const data = await getLatestMyAssessment(owner(req));
  res.status(200).json({ success: true, message: "Latest finalized assessment fetched successfully", data });
};

export const getAssessmentController: RequestHandler<{ id: string }> = async (req, res) => {
  const data = await getMyAssessment(owner(req), req.params.id);
  res.status(200).json({ success: true, message: "Assessment fetched successfully", data });
};

export const updateAssessmentController: RequestHandler<
  { id: string }, unknown, UpdateAssessmentDto
> = async (req, res) => {
  const data = await updateMyAssessment(owner(req), req.params.id, req.body);
  res.status(200).json({ success: true, message: "Assessment updated successfully", data });
};

export const calculateAssessmentController: RequestHandler<
  { id: string }, unknown, AssessmentActionDto
> = async (req, res) => {
  const data = await calculateMyAssessment(owner(req), req.params.id, req.body.expectedRevision);
  res.status(200).json({ success: true, message: "Assessment calculated successfully", data });
};

export const finalizeAssessmentController: RequestHandler<
  { id: string }, unknown, AssessmentActionDto
> = async (req, res) => {
  const data = await finalizeMyAssessment(owner(req), req.params.id, req.body.expectedRevision);
  res.status(200).json({ success: true, message: "Assessment finalized successfully", data });
};
