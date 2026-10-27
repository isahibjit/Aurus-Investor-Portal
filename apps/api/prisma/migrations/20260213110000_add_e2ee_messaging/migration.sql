-- CreateEnum
CREATE TYPE "MessageContentKind" AS ENUM ('TEXT', 'ATTACHMENT');

-- AlterTable
ALTER TABLE "Message"
ADD COLUMN "encryptionVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "contentKind" "MessageContentKind" NOT NULL DEFAULT 'TEXT',
ADD COLUMN "ciphertext" TEXT,
ADD COLUMN "nonce" TEXT,
ADD COLUMN "cipherAlgorithm" TEXT;

-- CreateTable
CREATE TABLE "UserEncryptionKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserEncryptionKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageRecipientEnvelope" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "keyAlgorithm" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageRecipientEnvelope_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserEncryptionKey_userId_key" ON "UserEncryptionKey"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageRecipientEnvelope_messageId_recipientUserId_key" ON "MessageRecipientEnvelope"("messageId", "recipientUserId");

-- CreateIndex
CREATE INDEX "MessageRecipientEnvelope_recipientUserId_createdAt_idx" ON "MessageRecipientEnvelope"("recipientUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "UserEncryptionKey" ADD CONSTRAINT "UserEncryptionKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageRecipientEnvelope" ADD CONSTRAINT "MessageRecipientEnvelope_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageRecipientEnvelope" ADD CONSTRAINT "MessageRecipientEnvelope_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
