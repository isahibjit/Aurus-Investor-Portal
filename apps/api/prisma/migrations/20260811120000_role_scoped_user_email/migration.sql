DROP INDEX IF EXISTS "User_email_key";

UPDATE "User" SET "email" = lower("email");

CREATE UNIQUE INDEX "User_email_role_key" ON "User"("email", "role");
