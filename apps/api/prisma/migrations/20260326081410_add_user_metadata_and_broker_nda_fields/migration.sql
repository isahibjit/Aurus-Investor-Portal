-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocType" ADD VALUE 'BROKER_FINANCIALS';
ALTER TYPE "DocType" ADD VALUE 'BROKER_FORECAST';
ALTER TYPE "DocType" ADD VALUE 'BROKER_INSURER_LETTER';
ALTER TYPE "DocType" ADD VALUE 'BROKER_VALUER_LETTER';
ALTER TYPE "DocType" ADD VALUE 'BROKER_PORTFOLIO_DETAILS';

-- AlterEnum
ALTER TYPE "DocumentFolderKey" ADD VALUE 'BROKER_GLOBAL_DOCS';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'FUNDS_TRANSFER_ACTION_REQUIRED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'SUPER_ADMIN';
ALTER TYPE "Role" ADD VALUE 'BROKER';

-- DropForeignKey
ALTER TABLE "Document" DROP CONSTRAINT "Document_investorId_fkey";

-- AlterTable
ALTER TABLE "Document" ALTER COLUMN "investorId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "brokerNdaSigned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "brokerNdaSignedAt" TIMESTAMP(3),
ADD COLUMN     "metadata" JSONB;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "InvestorProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
