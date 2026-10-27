-- Add explicit report frequencies for investor report uploads.
ALTER TYPE "DocType" ADD VALUE IF NOT EXISTS 'MONTHLY';
ALTER TYPE "DocType" ADD VALUE IF NOT EXISTS 'QUARTERLY';
ALTER TYPE "DocType" ADD VALUE IF NOT EXISTS 'ANNUAL';
