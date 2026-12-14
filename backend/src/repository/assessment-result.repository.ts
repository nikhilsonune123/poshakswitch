import type { Prisma } from "../generated/prisma/client.js";
import { writableDraftWhere, type DraftKey } from "./nutrition-assessment.repository.js";

/** Called only inside withOwnedAssessmentLock. Recheck the parent and result
 * revision on the nested write; never upsert by an unscoped assessment ID. */
export const saveOwnedDraftResult = (
  tx: Prisma.TransactionClient,
  key: DraftKey,
  data: Prisma.AssessmentResultCreateWithoutAssessmentInput
) => {
  if (data.assessmentRevision !== key.expectedRevision) {
    throw new Error("Mismatched assessment result revision");
  }
  return tx.nutritionAssessment.update({
    where: writableDraftWhere(key),
    data: { result: { upsert: { create: data, update: data } } },
    select: { id: true },
  });
};
