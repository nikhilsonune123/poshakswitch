-- CreateEnum
CREATE TYPE "BiologicalSex" AS ENUM ('MALE', 'FEMALE', 'INTERSEX', 'NOT_SPECIFIED');

-- CreateEnum
CREATE TYPE "WorkType" AS ENUM ('DESK_JOB', 'STANDING_JOB', 'PHYSICAL_LABOR', 'MIXED', 'STUDENT', 'HOMEMAKER', 'RETIRED', 'OTHER');

-- CreateEnum
CREATE TYPE "WorkSchedule" AS ENUM ('REGULAR_DAYTIME', 'NIGHT_SHIFT', 'ROTATIONAL_SHIFT', 'FLEXIBLE', 'IRREGULAR', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "WorkLocation" AS ENUM ('OFFICE', 'REMOTE', 'HYBRID', 'FIELD', 'NOT_APPLICABLE', 'OTHER');

-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('QUICK', 'DETAILED');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateEnum
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY', 'LIGHTLY_ACTIVE', 'MODERATELY_ACTIVE', 'VERY_ACTIVE', 'EXTRA_ACTIVE');

-- CreateEnum
CREATE TYPE "NutritionGoal" AS ENUM ('WEIGHT_LOSS', 'WEIGHT_GAIN', 'FAT_LOSS', 'MUSCLE_GAIN', 'WEIGHT_MAINTENANCE', 'BODY_RECOMPOSITION', 'IMPROVE_ENERGY', 'IMPROVE_STAMINA', 'IMPROVE_SLEEP', 'IMPROVE_DIGESTION', 'HEALTHY_AGEING', 'IMPROVE_EATING_HABITS', 'GENERAL_HEALTH');

-- CreateEnum
CREATE TYPE "MedicalScreeningAnswer" AS ENUM ('YES', 'NO', 'UNKNOWN', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "DietaryPreference" AS ENUM ('VEGETARIAN', 'NON_VEGETARIAN', 'EGGETARIAN', 'VEGAN', 'PESCATARIAN', 'OTHER', 'NO_PREFERENCE');

-- CreateEnum
CREATE TYPE "RecentWeightChangeType" AS ENUM ('STABLE', 'INTENTIONAL_LOSS', 'UNINTENTIONAL_LOSS', 'INTENTIONAL_GAIN', 'UNINTENTIONAL_GAIN', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AssessmentEligibility" AS ENUM ('ELIGIBLE', 'REVIEW_REQUIRED', 'INSUFFICIENT_INFORMATION', 'UNSUPPORTED');

-- CreateEnum
CREATE TYPE "BmiCategory" AS ENUM ('UNDERWEIGHT', 'NORMAL_WEIGHT', 'OVERWEIGHT', 'OBESITY_CLASS_1', 'OBESITY_CLASS_2', 'OBESITY_CLASS_3');

-- CreateEnum
CREATE TYPE "BmrMethod" AS ENUM ('MIFFLIN_ST_JEOR', 'HARRIS_BENEDICT', 'REVISED_HARRIS_BENEDICT', 'KATCH_MCARDLE', 'CUNNINGHAM');

-- CreateEnum
CREATE TYPE "ProteinReferenceWeightType" AS ENUM ('CURRENT_WEIGHT', 'TARGET_WEIGHT', 'IDEAL_WEIGHT', 'ADJUSTED_WEIGHT', 'LEAN_BODY_MASS', 'CUSTOM_WEIGHT');

-- CreateTable
CREATE TABLE "health_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "biological_sex" "BiologicalSex" NOT NULL DEFAULT 'NOT_SPECIFIED',
    "country" VARCHAR(100),
    "city" VARCHAR(100),
    "occupation" VARCHAR(150),
    "work_type" "WorkType",
    "work_schedule" "WorkSchedule",
    "work_location" "WorkLocation",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "health_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nutrition_assessments" (
    "id" UUID NOT NULL,
    "health_profile_id" UUID NOT NULL,
    "assessment_type" "AssessmentType" NOT NULL DEFAULT 'QUICK',
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "assessment_date" DATE NOT NULL,
    "measurement_date" DATE,
    "questionnaire_version" VARCHAR(20) NOT NULL DEFAULT '1.0.0',
    "date_of_birth_at_assessment" DATE,
    "age_at_assessment" INTEGER,
    "biological_sex" "BiologicalSex",
    "height_cm" DECIMAL(6,2),
    "weight_kg" DECIMAL(6,2),
    "waist_cm" DECIMAL(6,2),
    "hip_cm" DECIMAL(6,2),
    "neck_cm" DECIMAL(6,2),
    "body_fat_percentage" DECIMAL(5,2),
    "muscle_mass_kg" DECIMAL(6,2),
    "recent_weight_change_kg" DECIMAL(6,2),
    "recent_weight_change_type" "RecentWeightChangeType",
    "weight_change_period_days" INTEGER,
    "activity_level" "ActivityLevel",
    "average_daily_steps" INTEGER,
    "exercise_days_per_week" INTEGER,
    "exercise_minutes" INTEGER,
    "resistance_training" BOOLEAN,
    "sitting_hours_per_day" DECIMAL(4,2),
    "average_sleep_hours" DECIMAL(4,2),
    "water_intake_litres" DECIMAL(5,2),
    "primary_goal" "NutritionGoal",
    "secondary_goals" "NutritionGoal"[] DEFAULT ARRAY[]::"NutritionGoal"[],
    "target_weight_kg" DECIMAL(6,2),
    "target_date" DATE,
    "has_medical_conditions" "MedicalScreeningAnswer",
    "takes_medication" "MedicalScreeningAnswer",
    "has_food_allergies" "MedicalScreeningAnswer",
    "is_pregnant" "MedicalScreeningAnswer",
    "is_breastfeeding" "MedicalScreeningAnswer",
    "eating_disorder_history" "MedicalScreeningAnswer",
    "unexplained_weight_change" "MedicalScreeningAnswer",
    "dietary_preference" "DietaryPreference",
    "meals_per_day" INTEGER,
    "snacks_per_day" INTEGER,
    "lifestyle_details" JSONB,
    "activity_details" JSONB,
    "medical_details" JSONB,
    "dietary_details" JSONB,
    "goal_details" JSONB,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "finalized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nutrition_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_results" (
    "id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "bmi" DECIMAL(6,3),
    "bmi_category" "BmiCategory",
    "asian_bmi_action_point" DECIMAL(4,1),
    "bmr" DECIMAL(10,4),
    "bmr_method" "BmrMethod",
    "activity_multiplier" DECIMAL(4,2),
    "tdee" DECIMAL(10,4),
    "target_calories" DECIMAL(10,4),
    "calorie_adjustment" DECIMAL(10,4),
    "calorie_adjustment_percent" DECIMAL(6,2),
    "protein_reference_weight_kg" DECIMAL(6,2),
    "protein_reference_weight_type" "ProteinReferenceWeightType",
    "protein_factor" DECIMAL(5,3),
    "protein_grams" DECIMAL(10,4),
    "fat_grams" DECIMAL(10,4),
    "carbohydrate_grams" DECIMAL(10,4),
    "protein_percentage" DECIMAL(7,4),
    "fat_percentage" DECIMAL(7,4),
    "carbohydrate_percentage" DECIMAL(7,4),
    "waist_hip_ratio" DECIMAL(8,4),
    "waist_height_ratio" DECIMAL(8,4),
    "fiber_grams" DECIMAL(8,3),
    "water_requirement_litres" DECIMAL(8,3),
    "eligibility_status" "AssessmentEligibility" NOT NULL,
    "calculation_warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "calculation_version" VARCHAR(30) NOT NULL,
    "policy_version" VARCHAR(30) NOT NULL,
    "assessment_revision" INTEGER NOT NULL,
    "calculation_metadata" JSONB,
    "calculated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "health_profiles_user_id_key" ON "health_profiles"("user_id");

-- CreateIndex
CREATE INDEX "nutrition_assessments_health_profile_id_assessment_date_idx" ON "nutrition_assessments"("health_profile_id", "assessment_date");

-- CreateIndex
CREATE INDEX "nutrition_assessments_health_profile_id_status_created_at_idx" ON "nutrition_assessments"("health_profile_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_results_assessment_id_key" ON "assessment_results"("assessment_id");

-- AddForeignKey
ALTER TABLE "health_profiles" ADD CONSTRAINT "health_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nutrition_assessments" ADD CONSTRAINT "nutrition_assessments_health_profile_id_fkey" FOREIGN KEY ("health_profile_id") REFERENCES "health_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "nutrition_assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK accepts NULL for optional fields. Fixed-precision DECIMAL rejects
-- infinities, but PostgreSQL sorts NaN above finite numbers: lower-bound
-- checks must explicitly reject it. BETWEEN checks already reject NaN.
ALTER TABLE "nutrition_assessments"
    ADD CONSTRAINT "nutrition_assessments_height_cm_check"
        CHECK ("height_cm" > 0 AND "height_cm" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_weight_kg_check"
        CHECK ("weight_kg" > 0 AND "weight_kg" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_target_weight_kg_check"
        CHECK ("target_weight_kg" > 0 AND "target_weight_kg" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_waist_cm_check"
        CHECK ("waist_cm" > 0 AND "waist_cm" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_hip_cm_check"
        CHECK ("hip_cm" > 0 AND "hip_cm" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_neck_cm_check"
        CHECK ("neck_cm" > 0 AND "neck_cm" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_body_fat_percentage_check"
        CHECK ("body_fat_percentage" BETWEEN 0 AND 100),
    ADD CONSTRAINT "nutrition_assessments_muscle_mass_kg_check"
        CHECK ("muscle_mass_kg" >= 0 AND "muscle_mass_kg" <> 'NaN'::numeric),
    -- The separate recent_weight_change_type stores direction.
    ADD CONSTRAINT "nutrition_assessments_recent_weight_change_kg_check"
        CHECK ("recent_weight_change_kg" >= 0 AND "recent_weight_change_kg" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_weight_change_period_days_check"
        CHECK ("weight_change_period_days" > 0),
    ADD CONSTRAINT "nutrition_assessments_average_daily_steps_check"
        CHECK ("average_daily_steps" >= 0),
    ADD CONSTRAINT "nutrition_assessments_exercise_days_per_week_check"
        CHECK ("exercise_days_per_week" BETWEEN 0 AND 7),
    ADD CONSTRAINT "nutrition_assessments_exercise_minutes_check"
        CHECK ("exercise_minutes" >= 0),
    ADD CONSTRAINT "nutrition_assessments_sitting_hours_per_day_check"
        CHECK ("sitting_hours_per_day" BETWEEN 0 AND 24),
    ADD CONSTRAINT "nutrition_assessments_average_sleep_hours_check"
        CHECK ("average_sleep_hours" BETWEEN 0 AND 24),
    ADD CONSTRAINT "nutrition_assessments_water_intake_litres_check"
        CHECK ("water_intake_litres" >= 0 AND "water_intake_litres" <> 'NaN'::numeric),
    ADD CONSTRAINT "nutrition_assessments_meals_per_day_check"
        CHECK ("meals_per_day" >= 0),
    ADD CONSTRAINT "nutrition_assessments_snacks_per_day_check"
        CHECK ("snacks_per_day" >= 0),
    ADD CONSTRAINT "nutrition_assessments_age_at_assessment_check"
        CHECK ("age_at_assessment" >= 0),
    ADD CONSTRAINT "nutrition_assessments_birth_date_check"
        CHECK ("date_of_birth_at_assessment" <= "assessment_date"),
    ADD CONSTRAINT "nutrition_assessments_revision_check"
        CHECK ("revision" > 0),
    ADD CONSTRAINT "nutrition_assessments_finalized_at_check"
        CHECK (
            ("status" = 'DRAFT' AND "finalized_at" IS NULL)
            OR ("status" = 'FINALIZED' AND "finalized_at" IS NOT NULL)
        );

ALTER TABLE "assessment_results"
    ADD CONSTRAINT "assessment_results_bmi_check"
        CHECK ("bmi" > 0 AND "bmi" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_asian_bmi_action_point_check"
        CHECK ("asian_bmi_action_point" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_bmr_check"
        CHECK ("bmr" > 0 AND "bmr" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_tdee_check"
        CHECK ("tdee" > 0 AND "tdee" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_activity_multiplier_check"
        CHECK ("activity_multiplier" > 0 AND "activity_multiplier" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_target_calories_check"
        CHECK ("target_calories" > 0 AND "target_calories" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_calorie_adjustment_check"
        CHECK ("calorie_adjustment" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_calorie_adjustment_percent_check"
        CHECK ("calorie_adjustment_percent" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_protein_reference_weight_kg_check"
        CHECK ("protein_reference_weight_kg" > 0 AND "protein_reference_weight_kg" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_protein_factor_check"
        CHECK ("protein_factor" > 0 AND "protein_factor" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_protein_grams_check"
        CHECK ("protein_grams" >= 0 AND "protein_grams" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_fat_grams_check"
        CHECK ("fat_grams" >= 0 AND "fat_grams" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_carbohydrate_grams_check"
        CHECK ("carbohydrate_grams" >= 0 AND "carbohydrate_grams" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_protein_percentage_check"
        CHECK ("protein_percentage" BETWEEN 0 AND 100),
    ADD CONSTRAINT "assessment_results_fat_percentage_check"
        CHECK ("fat_percentage" BETWEEN 0 AND 100),
    ADD CONSTRAINT "assessment_results_carbohydrate_percentage_check"
        CHECK ("carbohydrate_percentage" BETWEEN 0 AND 100),
    ADD CONSTRAINT "assessment_results_waist_hip_ratio_check"
        CHECK ("waist_hip_ratio" > 0 AND "waist_hip_ratio" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_waist_height_ratio_check"
        CHECK ("waist_height_ratio" > 0 AND "waist_height_ratio" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_fiber_grams_check"
        CHECK ("fiber_grams" >= 0 AND "fiber_grams" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_water_requirement_litres_check"
        CHECK ("water_requirement_litres" >= 0 AND "water_requirement_litres" <> 'NaN'::numeric),
    ADD CONSTRAINT "assessment_results_assessment_revision_check"
        CHECK ("assessment_revision" > 0),
    ADD CONSTRAINT "assessment_results_eligibility_recommendations_check"
        CHECK (
            "eligibility_status" = 'ELIGIBLE'
            OR (
                "target_calories" IS NULL
                AND "calorie_adjustment" IS NULL
                AND "calorie_adjustment_percent" IS NULL
                AND "protein_reference_weight_kg" IS NULL
                AND "protein_reference_weight_type" IS NULL
                AND "protein_factor" IS NULL
                AND "protein_grams" IS NULL
                AND "fat_grams" IS NULL
                AND "carbohydrate_grams" IS NULL
                AND "protein_percentage" IS NULL
                AND "fat_percentage" IS NULL
                AND "carbohydrate_percentage" IS NULL
                AND "fiber_grams" IS NULL
                AND "water_requirement_litres" IS NULL
            )
        );
