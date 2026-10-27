-- Rename DocuSign-specific persistence to a generic eSignature model while preserving data.
ALTER TYPE "NotificationType" RENAME VALUE 'DOCUSIGN_READY' TO 'SIGNATURE_READY';

ALTER TABLE "DocusignEnvelope" RENAME TO "SignatureEnvelope";
ALTER TABLE "SignatureEnvelope" RENAME CONSTRAINT "DocusignEnvelope_pkey" TO "SignatureEnvelope_pkey";
ALTER INDEX "DocusignEnvelope_envelopeId_key" RENAME TO "SignatureEnvelope_providerRequestId_key";
ALTER TABLE "SignatureEnvelope" RENAME COLUMN "envelopeId" TO "providerRequestId";

ALTER TABLE "SignatureEnvelope"
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'ZOHO_SIGN',
  ADD COLUMN "recipientActions" JSONB;

ALTER TABLE "SignatureEnvelope" RENAME CONSTRAINT "DocusignEnvelope_investorId_fkey" TO "SignatureEnvelope_investorId_fkey";
ALTER TABLE "SignatureEnvelope" RENAME CONSTRAINT "DocusignEnvelope_userId_fkey" TO "SignatureEnvelope_userId_fkey";
