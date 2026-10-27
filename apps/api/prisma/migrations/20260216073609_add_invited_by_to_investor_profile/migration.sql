-- AlterTable
ALTER TABLE "InvestorProfile" ADD COLUMN     "invitedByUserId" TEXT,
ALTER COLUMN "status" SET DEFAULT 'ONBOARDING_INITIATED';

-- AddForeignKey
ALTER TABLE "InvestorProfile" ADD CONSTRAINT "InvestorProfile_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
