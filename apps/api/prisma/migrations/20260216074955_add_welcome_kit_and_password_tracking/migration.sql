-- AlterTable
ALTER TABLE "User" ADD COLUMN     "hasSeenWelcomeKit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastPasswordChange" TIMESTAMP(3);
