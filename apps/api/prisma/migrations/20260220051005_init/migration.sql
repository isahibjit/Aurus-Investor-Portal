/*
  Warnings:

  - The values [KYC_REQUESTED,KYC_SUBMITTED,KYC_APPROVED_BY_SOLICITOR] on the enum `CaseStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "CaseStatus_new" AS ENUM ('ONBOARDING_INITIATED', 'ENGAGEMENT_SIGNED', 'AWAITING_PAYMENT_CONFIRMATION', 'KYC_PENDING', 'KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED');
ALTER TYPE "CaseStatus" RENAME TO "CaseStatus_old";
ALTER TYPE "CaseStatus_new" RENAME TO "CaseStatus";
DROP TYPE "public"."CaseStatus_old";
COMMIT;

-- CreateTable
CREATE TABLE "WelcomeKitTemplate" (
    "id" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "title" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    "iconName" TEXT NOT NULL DEFAULT 'Briefcase',
    "tasks" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WelcomeKitTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WelcomeKitTemplate_role_key" ON "WelcomeKitTemplate"("role");
