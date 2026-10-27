ALTER TABLE "UserEncryptionKey"
ADD COLUMN "privateKeyWrapped" TEXT,
ADD COLUMN "keySource" TEXT NOT NULL DEFAULT 'CLIENT';
