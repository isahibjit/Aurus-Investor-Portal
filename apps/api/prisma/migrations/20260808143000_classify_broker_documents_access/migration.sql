UPDATE "Document"
SET "accessLevel" = 'NDA_PROTECTED'
WHERE "folderKey" = 'BROKER_GLOBAL_DOCS'
  AND "accessLevel" = 'INVESTOR_VISIBLE';
