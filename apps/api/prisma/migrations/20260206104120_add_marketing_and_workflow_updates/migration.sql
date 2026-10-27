/*
  Warnings:

  - The `kycProvider` column on the `InvestorProfile` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "KycProvider" AS ENUM ('LEGL', 'MANUAL');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('ONBOARDING_INITIATED', 'ENGAGEMENT_SIGNED', 'AWAITING_PAYMENT_CONFIRMATION', 'KYC_REQUESTED', 'KYC_SUBMITTED', 'KYC_APPROVED_BY_SOLICITOR', 'KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED');

-- AlterTable
ALTER TABLE "InvestorProfile" ADD COLUMN     "adminFundsConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "adminFundsConfirmedByUserId" TEXT,
ADD COLUMN     "kycCompletedAt" TIMESTAMP(3),
DROP COLUMN "kycProvider",
ADD COLUMN     "kycProvider" "KycProvider" DEFAULT 'LEGL';
