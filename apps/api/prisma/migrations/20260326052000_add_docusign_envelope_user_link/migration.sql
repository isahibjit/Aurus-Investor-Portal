-- Align DocusignEnvelope with the current Prisma model:
-- broker NDA envelopes are keyed by userId and do not require an investorId.
ALTER TABLE "DocusignEnvelope" DROP CONSTRAINT "DocusignEnvelope_investorId_fkey";

ALTER TABLE "DocusignEnvelope"
ADD COLUMN "userId" TEXT,
ALTER COLUMN "investorId" DROP NOT NULL;

ALTER TABLE "DocusignEnvelope"
ADD CONSTRAINT "DocusignEnvelope_investorId_fkey"
FOREIGN KEY ("investorId") REFERENCES "InvestorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DocusignEnvelope"
ADD CONSTRAINT "DocusignEnvelope_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
