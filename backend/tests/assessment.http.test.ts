import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import jwt from "jsonwebtoken";

import type { QuestionnaireAnswers } from "../src/types/nutrition-assessment-api.type.js";
import {
  assertWithheldResponse,
  createAssessmentHttp,
  ok,
  referenceAnswers,
  type History,
} from "./assessment-http.fixture.js";
import { recommendationFields } from "./assessment.fixture.js";

test("NutritionAssessment HTTP contracts on a disposable PostgreSQL database", {
  skip: process.env.RUN_ASSESSMENT_DB_TESTS !== "1",
}, async (context) => {
  const { account, ownerId, request, create, ready, read, resultFor, birth, prisma, pool } =
    await createAssessmentHttp(context);
  const actions = [
    ["GET", "", undefined],
    ["PATCH", "", { expectedRevision: 2, weightKg: 62 }],
    ["POST", "/calculate", { expectedRevision: 2 }],
    ["POST", "/finalize", { expectedRevision: 2 }],
  ] as const;

  await context.test("all seven routes authenticate before body parsing and reject invalid sessions", async () => {
    const id = randomUUID();
    for (const [method, path] of [
      ["POST", ""], ["GET", ""], ["GET", "/latest"],
      ...actions.map(([method, suffix]) => [method, `/${id}${suffix}`]),
    ]) {
      const response = await request(method, path, method === "GET" ? undefined : "{", null);
      assert.equal(response.status, 401);
    }
    const expired = jwt.sign({}, process.env.JWT_SECRET!, {
      algorithm: "HS256", subject: ownerId, issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE, expiresIn: -10,
    });
    const inactive = await account({ status: "INACTIVE" });
    const deleted = await account({ deleted: true });
    for (const token of ["invalid-token", expired, inactive.token, deleted.token]) {
      assert.equal((await request("GET", "", undefined, token)).status, 401);
    }
    const missing = await account({ profile: false });
    assert.equal((await request("POST", "", { assessmentType: "QUICK" }, missing.token)).status, 404);
  });

  await context.test("CLIENT and ADMIN cannot distinguish foreign assessments from missing ones", async () => {
    const draft = await ready();
    for (const role of ["CLIENT", "ADMIN"] as const) {
      const other = await account({ role });
      for (const [method, suffix, data] of actions) {
        const foreign = await request(method, `/${draft.id}${suffix}`, data, other.token);
        const missing = await request(method, `/${randomUUID()}${suffix}`, data, other.token);
        assert.equal(foreign.status, 404);
        assert.deepEqual(foreign, missing);
      }
      assert.equal(ok<History>(await request("GET", "", undefined, other.token)).pagination.total, 0);
      const own = await ready({}, "QUICK", other.token);
      const final = ok(await request("POST", `/${own.id}/finalize`, { expectedRevision: 2 }, other.token));
      assert.equal(final.status, "FINALIZED");
      assert.equal((await request("GET", `/${own.id}`)).status, 404);
    }
    assert.deepEqual(await read(draft.id), draft);
    assert.equal(await resultFor(draft.id), null);
    assert.equal((await request("GET", "/latest")).status, 404);
  });

  await context.test("malformed UUIDs, JSON, mass assignment, excessive bodies and invalid actions return 400", async () => {
    const draft = await create();
    for (const path of ["/bad-id", "/%EE", "/123"]) assert.equal((await request("GET", path)).status, 400);
    for (const body of ["{", { assessmentType: "QUICK", userId: randomUUID() }, { status: "FINALIZED" }]) {
      assert.equal((await request("POST", "", body)).status, 400);
    }
    for (const patch of [
      {}, { weightKg: 65.001 }, { userId: randomUUID() }, { healthProfileId: randomUUID() },
      { targetCalories: 1650 }, { ageAtAssessment: 18 }, { biologicalSex: "FEMALE" },
      { targetDate: "2025-02-29" }, { targetDate: draft.assessmentDate }, { revision: 2 },
      { medicalDetails: { relevantHistory: "x".repeat(34000) } },
      { medicalDetails: { reportedConditions: ["Example"] }, hasMedicalConditions: "NO" },
      { primaryGoal: "WEIGHT_LOSS", secondaryGoals: ["WEIGHT_LOSS"] },
    ]) {
      assert.equal((await request("PATCH", `/${draft.id}`, { expectedRevision: 1, ...patch })).status, 400);
    }
    for (const suffix of ["calculate", "finalize"]) {
      for (const body of [{}, { expectedRevision: -1 }, { expectedRevision: 1, eligibilityStatus: "ELIGIBLE" }]) {
        assert.equal((await request("POST", `/${draft.id}/${suffix}`, body)).status, 400);
      }
    }
    assert.deepEqual(await read(draft.id), draft);
  });

  await context.test("QUICK and DETAILED start empty at revision one with server-controlled snapshots", async () => {
    for (const kind of ["QUICK", "DETAILED"]) {
      const draft = await create(kind);
      assert.equal(draft.assessmentType, kind);
      assert.equal(draft.status, "DRAFT");
      assert.equal(draft.revision, 1);
      assert.equal(draft.finalizedAt, null);
      assert.equal(draft.ageAtAssessment, 28);
      assert.equal(draft.dateOfBirthAtAssessment, birth);
      assert.equal(draft.assessmentDate, new Date().toISOString().slice(0, 10));
      assert.equal(draft.biologicalSex, "MALE");
      assert.equal(draft.questionnaireVersion, "1.0.0");
      assert.equal(draft.weightKg, null);
      assert.equal(draft.hasMedicalConditions, null);
      assert.equal(draft.resultStatus, "NOT_CALCULATED");
      assert.equal(draft.result, null);
      assert.deepEqual(await read(draft.id), draft);
    }
  });

  await context.test("partial edits replace JSON sections, preserve omissions and clear SQL nulls", async () => {
    const { id } = await create("DETAILED");
    const first = ok(await request("PATCH", `/${id}`, {
      expectedRevision: 1, weightKg: 65.07, measurementDate: "2024-02-29", waistCm: 80,
      secondaryGoals: ["IMPROVE_SLEEP"], dietaryPreference: "VEGAN", mealsPerDay: 3,
      medicalDetails: { medications: ["Fictional"] }, activityDetails: { exerciseTypes: ["Swimming"] },
      dietaryDetails: { cookingAvailable: false }, goalDetails: { motivation: "Flexibility" },
      lifestyleDetails: { dailyRoutine: "Walking", sleepQuality: "Good" },
    }));
    assert.equal(first.revision, 2);
    assert.equal(first.measurementDate, "2024-02-29");
    assert.equal(first.weightKg, 65.07);
    assert.equal((await request("PATCH", `/${id}`, { expectedRevision: 1, weightKg: 60 })).status, 409);
    assert.equal((await request("PATCH", `/${id}`, { expectedRevision: 2, takesMedication: "NO" })).status, 400);
    const next = ok(await request("PATCH", `/${id}`, {
      expectedRevision: 2, measurementDate: null, medicalDetails: null, waistCm: null,
      lifestyleDetails: { sleepQuality: "Good" }, secondaryGoals: [],
    }));
    assert.equal(next.waistCm, null);
    assert.equal(next.weightKg, 65.07);
    assert.equal(next.measurementDate, null);
    assert.equal(next.medicalDetails, null);
    assert.deepEqual(next.lifestyleDetails, { sleepQuality: "Good" });
    assert.deepEqual(next.activityDetails, first.activityDetails);
    assert.deepEqual(next.secondaryGoals, []);
    const sql = await pool.query("SELECT medical_details IS NULL AS cleared FROM nutrition_assessments WHERE id=$1", [id]);
    assert.equal(sql.rows[0].cleared, true);
  });

  await context.test("incomplete drafts calculate partial metrics, never targets; finalization needs all answers", async () => {
    const draft = await create();
    const first = ok(await request("POST", `/${draft.id}/calculate`, { expectedRevision: 1 }));
    assert.equal(first.result?.eligibilityStatus, "INSUFFICIENT_INFORMATION");
    assert.ok(first.result?.calculationWarnings.includes("MEDICAL_SCREENING_INCOMPLETE"));
    assertWithheldResponse(first);
    assert.equal((await request("POST", `/${draft.id}/finalize`, { expectedRevision: 1 })).status, 400);
    for (const answers of [
      { hasMedicalConditions: null }, { takesMedication: "UNKNOWN", isPregnant: "YES" },
      { hasFoodAllergies: "NOT_APPLICABLE" }, { isBreastfeeding: null },
      { primaryGoal: "MUSCLE_GAIN", targetWeightKg: null, resistanceTraining: false },
      { primaryGoal: "BODY_RECOMPOSITION", resistanceTraining: null },
    ] as const) {
      const { id } = await ready(answers);
      const partial = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
      assertWithheldResponse(partial);
      assert.equal(partial.result?.bmi, 23.846);
      assert.equal((await request("POST", `/${id}/finalize`, { expectedRevision: 2 })).status, 400);
      assert.deepEqual(await read(id), partial);
    }
  });

  await context.test("reference case persists rounded screening measurements and withholding methodology", async () => {
    const { id } = await ready();
    assert.equal((await request("POST", `/${id}/calculate`, { expectedRevision: 1 })).status, 409);
    const calculated = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    assert.equal(calculated.revision, 2);
    assert.equal(calculated.resultStatus, "CURRENT");
    const r = calculated.result;
    assert.ok(r);
    assert.equal(r.assessmentRevision, 2);
    assert.equal(r.eligibilityStatus, "REVIEW_REQUIRED");
    assert.deepEqual(r.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
    assert.equal(r.bmiCategory, "NORMAL_WEIGHT");
    assert.equal(r.asianBmiActionPoint, null);
    assert.equal(r.bmi, 23.846);
    assertWithheldResponse(calculated);
    assert.equal(r.bmr, null);
    assert.equal(r.tdee, null);
    assert.equal(r.calculationVersion, "1.0.2-draft");
    assert.equal(r.policyVersion, "1.0.1-draft");
    assert.equal(r.calculationMetadata?.equationVariant, null);
    assert.equal(r.calculationMetadata?.formulas.bmr, "MIFFLIN_ST_JEOR");
    assert.equal(r.calculationMetadata?.activityFactorPolicy, "POSHAK_PAL_V1");
    assert.equal(r.calculationMetadata?.eligibilityPolicyVersion, "1.0.0-draft");
    assert.equal(r.calculationMetadata?.recommendationPolicyVersion, "1.0.1-draft");
    assert.equal(r.calculationMetadata?.energySuitability, "UNASSESSED");
    const stored = await resultFor(id);
    assert.equal(stored?.calculatedAt.toISOString(), r.calculatedAt);
    assert.match(JSON.stringify(stored?.calculationMetadata), /"bmr":"MIFFLIN_ST_JEOR"/);
    assert.deepEqual(await read(id), calculated);
  });

  await context.test("QUICK and DETAILED withhold unassessed targets for 500 cm and 620 kg end to end", async () => {
    for (const type of ["QUICK", "DETAILED"] as const) {
      const { token } = await account();
      const { id } = await ready({
        heightCm: 500, weightKg: 620, waistCm: 80, hipCm: 100,
        primaryGoal: "GENERAL_HEALTH", targetWeightKg: null,
      }, type, token);
      for (const action of ["calculate", "finalize"]) {
        const response = ok(await request("POST", `/${id}/${action}`, { expectedRevision: 2 }, token));
        assertWithheldResponse(response);
        assert.ok(response.result);
        assert.equal(response.result.eligibilityStatus, "REVIEW_REQUIRED");
        assert.deepEqual(response.result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
        assert.equal(response.result.calculationMetadata?.energySuitability, "UNASSESSED");
        assert.equal(response.result.tdee, null);
        assert.equal(response.result.bmi, 24.8);
        assert.equal(response.result.waistHipRatio, 0.8);
        const stored = await resultFor(id);
        assert.ok(stored);
        for (const field of recommendationFields) assert.equal(stored[field], null, field);
        assert.equal(stored.tdee, null);
        assert.match(JSON.stringify(stored.calculationMetadata), /"recommendation":null/);
        assert.doesNotMatch(JSON.stringify(stored.calculationMetadata), /14244\.5|"targetCalories"|"proteinFactor"/);
        assert.deepEqual(await read(id, token), response);
        if (action === "finalize") {
          assert.equal(response.status, "FINALIZED");
          assert.deepEqual(ok(await request("GET", "/latest", undefined, token)), response);
        }
      }
      const history = ok<History>(await request("GET", "", undefined, token));
      assert.equal(history.items[0].eligibilityStatus, "REVIEW_REQUIRED");
      assert.equal(history.items[0].bmi, 24.8);
    }
  });

  await context.test("a hidden age mismatch still prevents finalization under an unsupported status", async () => {
    const { id } = await ready({ isPregnant: "YES" });
    // Simulate an inconsistent historical snapshot only in the disposable database.
    await prisma.nutritionAssessment.update({ where: { id }, data: { ageAtAssessment: 27 } });
    const calculated = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    assert.equal(calculated.result?.eligibilityStatus, "UNSUPPORTED");
    assert.ok(calculated.result?.calculationWarnings.includes("AGE_SNAPSHOT_MISMATCH"));
    assert.equal((await request("POST", `/${id}/finalize`, { expectedRevision: 2 })).status, 400);
    assert.deepEqual(await read(id), calculated);
  });

  await context.test("the persistence predicate refuses to overwrite a newer result revision", async () => {
    const { id } = await ready();
    ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    const newer = await prisma.assessmentResult.update({
      where: { assessmentId: id }, data: { assessmentRevision: 3 },
    });
    for (const action of ["calculate", "finalize"]) {
      assert.equal((await request("POST", `/${id}/${action}`, { expectedRevision: 2 })).status, 409);
    }
    const edit = await request("PATCH", `/${id}`, { expectedRevision: 2, takesMedication: "YES" });
    assert.equal(edit.status, 409);
    assert.ok(!edit.body.data);
    assert.deepEqual(await resultFor(id), newer);
    const unchanged = await read(id);
    assert.equal(unchanged.status, "DRAFT");
    assert.equal(unchanged.revision, 2);
    assert.equal(unchanged.takesMedication, "NO");
    assert.equal(unchanged.resultStatus, "STALE");
    assert.equal(unchanged.result, null);
    const item = ok<History>(await request("GET", "?limit=100")).items.find((item) => item.id === id);
    assert.equal(item?.resultStatus, "STALE");
    assert.equal(item.eligibilityStatus, null);
    assert.equal(item.bmi, null);
  });

  await context.test("multiple edits can advance past an older result without publishing it", async () => {
    const { id } = await ready();
    ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    const original = await resultFor(id);
    assert.equal(original?.assessmentRevision, 2);
    for (const expectedRevision of [2, 3]) {
      const edit = ok(await request("PATCH", `/${id}`, { expectedRevision, weightKg: 64 + expectedRevision }));
      assert.equal(edit.revision, expectedRevision + 1);
      assert.equal(edit.resultStatus, "STALE");
      assert.equal(edit.result, null);
    }
    assert.deepEqual(await resultFor(id), original);
    const refreshed = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 4 }));
    assert.equal(refreshed.result?.assessmentRevision, 4);
    assert.equal(refreshed.weightKg, 67);
    assertWithheldResponse(refreshed);
  });

  await context.test("both questionnaires classify measurements on each side of every BMI cutoff", async () => {
    for (const type of ["QUICK", "DETAILED"]) {
      const { token } = await account();
      for (const [grams, below, reached] of [
        [47360, "UNDERWEIGHT", "NORMAL_WEIGHT"],
        [58880, "NORMAL_WEIGHT", "NORMAL_WEIGHT"], // 23: no Asian screening opt-in in the API
        [64000, "NORMAL_WEIGHT", "OVERWEIGHT"],
        [70400, "OVERWEIGHT", "OVERWEIGHT"], // 27.5
        [76800, "OVERWEIGHT", "OBESITY_CLASS_1"],
        [89600, "OBESITY_CLASS_1", "OBESITY_CLASS_2"],
        [102400, "OBESITY_CLASS_2", "OBESITY_CLASS_3"],
      ] as const) {
        for (const delta of [-10, 0, 10]) {
          const weightKg = (grams + delta) / 1000;
          const category = delta < 0 ? below : reached;
          const review = category === "UNDERWEIGHT" || category.startsWith("OBESITY");
          const status = "REVIEW_REQUIRED";
          const targetWeightKg = weightKg > 62 ? 62 : null;
          const { id } = await ready({ heightCm: 160, weightKg, targetWeightKg }, type, token);
          const calculate = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }, token));
          assert.equal(calculate.result?.bmiCategory, category, `${type} ${weightKg} kg`);
          assert.equal(calculate.result.eligibilityStatus, status);
          assert.equal(calculate.result.asianBmiActionPoint, null);
          const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }, token));
          assert.equal(final.result?.bmiCategory, category);
          assert.equal(final.result.eligibilityStatus, status);
          assert.equal(final.result.asianBmiActionPoint, null);
          const stored = await resultFor(id);
          assert.equal(stored?.bmiCategory, category);
          assert.equal(stored.eligibilityStatus, status);
          assert.equal(stored.asianBmiActionPoint, null);
          assertWithheldResponse(calculate);
          assertWithheldResponse(final);
          for (const field of recommendationFields) assert.equal(stored[field], null, field);
          if (review) {
            assert.ok(stored.calculationWarnings.includes(category === "UNDERWEIGHT"
              ? "UNDERWEIGHT_REVIEW_REQUIRED" : "OBESITY_REVIEW_REQUIRED"));
            assert.ok(stored.calculationWarnings.includes("REFERENCE_WEIGHT_REVIEW_REQUIRED"));
            assert.match(JSON.stringify(stored.calculationMetadata), /"recommendation":null/);
          } else {
            assert.deepEqual(final.result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
          }
          if (weightKg === 76.8) {
            assert.equal(stored.bmi?.toNumber(), 30);
            assert.equal(final.status, "FINALIZED");
            assert.deepEqual(final.result.calculationWarnings,
              ["OBESITY_REVIEW_REQUIRED", "REFERENCE_WEIGHT_REVIEW_REQUIRED"]);
            assert.deepEqual(calculate.result.calculationWarnings, final.result.calculationWarnings);
            assert.deepEqual(await read(id, token), final);
            assert.deepEqual(ok(await request("GET", "/latest", undefined, token)), final);
            const history = ok<History>(await request("GET", "", undefined, token));
            const summary = history.items.find((item) => item.id === id);
            assert.equal(summary?.eligibilityStatus, status);
            assert.equal(summary.bmi, 30);
            assert.equal(summary.resultStatus, "CURRENT");
          }
        }
      }
    }
  });

  await context.test("goal safety uses exact BMI; display rounding never triggers a review", async () => {
    for (const targetWeightKg of [47.35, 47.36, 47.37]) {
      const { id } = await ready({ heightCm: 160, targetWeightKg });
      const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }));
      assert.equal(final.result?.calculationWarnings.includes("UNSAFE_WEIGHT_GOAL"), targetWeightKg === 47.35);
      assert.deepEqual(final.result.calculationWarnings,
        [targetWeightKg === 47.35 ? "UNSAFE_WEIGHT_GOAL" : "ENERGY_SUITABILITY_UNASSESSED"]);
    }
    const { id } = await ready({ heightCm: 160.23, weightKg: 77.02 });
    const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }));
    assert.equal(final.result?.bmi, 30); // actual BMI 29.99962658…
    assert.equal(final.result.bmiCategory, "OVERWEIGHT");
    assert.deepEqual(final.result.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
  });

  await context.test("reads preserve a synthetic finalized pre-correction result verbatim", async () => {
    const { id: userId, token } = await account();
    const profile = await prisma.healthProfile.findUniqueOrThrow({ where: { userId } });
    const legacy = await prisma.nutritionAssessment.create({
      data: {
        healthProfileId: profile.id, status: "FINALIZED", finalizedAt: new Date("2026-01-02Z"),
        assessmentDate: new Date("2026-01-01Z"), dateOfBirthAtAssessment: new Date("1998-01-01Z"),
        ageAtAssessment: 28, biologicalSex: "MALE", revision: 2,
        ...referenceAnswers, heightCm: 160, weightKg: 76.8,
        result: { create: {
          assessmentRevision: 2, calculationVersion: "1.0.0-draft", policyVersion: "1.0.0-draft",
          eligibilityStatus: "ELIGIBLE", bmi: 30, bmiCategory: "OVERWEIGHT", targetCalories: 2278.035,
        } },
      },
      include: { result: true },
    });
    const detail = await read(legacy.id, token);
    assert.equal(detail.result?.calculationVersion, "1.0.0-draft");
    assert.equal(detail.result.bmiCategory, "OVERWEIGHT");
    assert.equal(detail.result.targetCalories, 2278.035);
    assert.deepEqual(ok(await request("GET", "/latest", undefined, token)), detail);
    assert.equal((await request("POST", `/${legacy.id}/calculate`, { expectedRevision: 2 }, token)).status, 409);
    assert.deepEqual(await prisma.nutritionAssessment.findUnique({
      where: { id: legacy.id }, include: { result: true },
    }), legacy);
  });

  await context.test("pre-gate draft targets are hidden even at the current revision and replaced on recalculation", async () => {
    const { id } = await ready();
    const calculated = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    await prisma.assessmentResult.update({
      where: { assessmentId: id },
      data: {
        eligibilityStatus: "ELIGIBLE", targetCalories: 2157.8906, policyVersion: "1.0.0-draft",
        calculationVersion: "1.0.1-draft", calculationWarnings: [],
      },
    });
    const before = await resultFor(id);
    assert.ok(before?.targetCalories);
    const preEdit = await read(id);
    assert.equal(preEdit.resultStatus, "STALE");
    assert.equal(preEdit.result, null);
    const preEditHistory = ok<History>(await request("GET", "?status=DRAFT&limit=100"));
    assert.equal(preEditHistory.items.find((item) => item.id === id)?.eligibilityStatus, null);
    const changed = ok(await request("PATCH", `/${id}`, { expectedRevision: 2, hasMedicalConditions: "YES" }));
    assert.equal(changed.resultStatus, "STALE");
    assert.equal(changed.result, null);
    assert.deepEqual(await read(id), changed);
    const history = ok<History>(await request("GET", "?status=DRAFT&limit=100"));
    const summary = history.items.find((item) => item.id === id);
    assert.equal(summary?.resultStatus, "STALE");
    assert.equal(summary?.bmi, null);
    assert.equal(summary?.eligibilityStatus, null);
    assert.equal((await request("POST", `/${id}/calculate`, { expectedRevision: 2 })).status, 409);
    assert.deepEqual(await resultFor(id), before);
    const updated = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 3 }));
    assertWithheldResponse(updated);
    assert.equal(updated.result?.eligibilityStatus, "REVIEW_REQUIRED");
    assert.notEqual(updated.result?.calculatedAt, calculated.result?.calculatedAt);
    const stored = await resultFor(id);
    assert.equal(stored?.id, before.id);
    assert.equal(stored?.assessmentRevision, 3);
    for (const field of recommendationFields) assert.equal(stored?.[field], null);
    assert.doesNotMatch(JSON.stringify(stored?.calculationMetadata), /"proteinFactor":|"targetCalories":/);
  });

  await context.test("complete review and unsupported cases finalize with all 14 fields null", async () => {
    for (const [answers, status] of [
      [{ takesMedication: "YES", medicalDetails: { medications: ["Private fixture"] } }, "REVIEW_REQUIRED"],
      [{ isPregnant: "YES" }, "UNSUPPORTED"],
      [{ isBreastfeeding: "YES" }, "UNSUPPORTED"],
      [{ weightKg: 100 }, "REVIEW_REQUIRED"],
    ] satisfies [QuestionnaireAnswers, string][]) {
      const { id } = await ready(answers, "DETAILED");
      const draft = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
      assertWithheldResponse(draft);
      const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }));
      assert.equal(final.status, "FINALIZED");
      assert.equal(final.result?.eligibilityStatus, status);
      assert.equal(final.result?.bmr, null);
      assertWithheldResponse(final);
      const stored = await resultFor(id);
      for (const field of recommendationFields) assert.equal(stored?.[field], null);
      assert.doesNotMatch(JSON.stringify(stored?.calculationMetadata), /Private fixture/);
    }
  });

  await context.test("finalize always recalculates; subsequent edits, recalculation and re-finalization conflict", async () => {
    const { id } = await ready({ isPregnant: "NOT_APPLICABLE", isBreastfeeding: "NOT_APPLICABLE" });
    const before = ok(await request("POST", `/${id}/calculate`, { expectedRevision: 2 }));
    assert.equal((await request("POST", `/${id}/finalize`, { expectedRevision: 1 })).status, 409);
    const final = ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }));
    assert.equal(final.status, "FINALIZED");
    assert.ok(final.finalizedAt);
    assert.equal(final.revision, 2);
    assert.deepEqual(final.result?.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
    assert.notEqual(before.result?.calculatedAt, final.result?.calculatedAt);
    const stored = await resultFor(id);
    for (const [method, suffix, body] of actions.slice(1)) {
      assert.equal((await request(method, `/${id}${suffix}`, body)).status, 409);
    }
    assert.deepEqual(await resultFor(id), stored);
    assert.deepEqual(await read(id), final);
    assert.equal(await prisma.assessmentResult.count({ where: { assessmentId: id } }), 1);
  });

  await context.test("history pagination and filtering omit private details; latest orders finalizations only", async () => {
    const other = await account();
    const first = await ready({ goalDetails: { motivation: "Private" } }, "DETAILED", other.token);
    const second = await ready({}, "QUICK", other.token);
    for (const id of [second.id, first.id]) {
      ok(await request("POST", `/${id}/finalize`, { expectedRevision: 2 }, other.token));
    }
    const draft = await create("QUICK", other.token);
    const latest = ok(await request("GET", "/latest", undefined, other.token));
    assert.equal(latest.id, first.id);
    assert.equal(latest.status, "FINALIZED");
    const list = async (query: string) => ok<History>(await request("GET", `?${query}`, undefined, other.token));
    const page = await list("page=1&limit=2");
    assert.deepEqual(page.pagination, { page: 1, limit: 2, total: 3, totalPages: 2 });
    const last = await list("page=2&limit=2");
    assert.equal(new Set([...page.items, ...last.items].map((item) => item.id)).size, 3);
    assert.doesNotMatch(JSON.stringify([page,last]), /Private|medicalDetails|isPregnant|takesMedication|dateOfBirth|goalDetails|targetCalories/);
    assert.deepEqual((await list("status=DRAFT")).items.map((i) => i.id), [draft.id]);
    const filtered = await list("status=FINALIZED&assessmentType=DETAILED");
    assert.equal(filtered.items.length, 1);
    assert.equal(filtered.items[0].id, first.id);
    assert.equal(filtered.items[0].eligibilityStatus, "REVIEW_REQUIRED");
    for (const query of ["page=0", "limit=101", "page=2&page=3", "status=ANY", "userId=1"]) {
      assert.equal((await request("GET", `?${query}`)).status, 400);
    }
  });

  await context.test("profile changes never refresh a draft or historical result; new drafts get the correction", async () => {
    const { token } = await account();
    const draft = await ready({}, "QUICK", token);
    const prior = await ready({}, "QUICK", token);
    const finalized = ok(await request("POST", `/${prior.id}/finalize`, { expectedRevision: 2 }, token));
    const change = { dateOfBirth: "1990-03-01", biologicalSex: "NOT_SPECIFIED" };
    assert.equal((await request("PATCH", "/health-profiles/me", change, token)).status, 200);
    assert.deepEqual(await read(prior.id, token), finalized);
    const calculated = ok(await request("POST", `/${draft.id}/calculate`, { expectedRevision: 2 }, token));
    assert.equal(calculated.dateOfBirthAtAssessment, birth);
    assert.deepEqual(calculated.result?.calculationWarnings, ["ENERGY_SUITABILITY_UNASSESSED"]);
    const fresh = await create("DETAILED", token);
    assert.equal(fresh.biologicalSex, "NOT_SPECIFIED");
    assert.equal(fresh.dateOfBirthAtAssessment, change.dateOfBirth);
    ok(await request("PATCH", `/${fresh.id}`, { ...referenceAnswers, expectedRevision: 1 }, token));
    const incomplete = ok(await request("POST", `/${fresh.id}/calculate`, { expectedRevision: 2 }, token));
    assertWithheldResponse(incomplete);
    assert.equal(incomplete.result?.bmr, null);
    assert.equal((await request("POST", `/${fresh.id}/finalize`, { expectedRevision: 2 }, token)).status, 400);
  });
});
