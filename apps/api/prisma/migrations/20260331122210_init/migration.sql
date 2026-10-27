-- AlterEnum
ALTER TYPE "DocType" ADD VALUE 'BROKER_ADDITIONAL';

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "metadata" JSONB;
