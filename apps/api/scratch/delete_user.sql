DO $$ 
DECLARE 
    target_email TEXT := 'priyanka05690@gmail.com';
    uid TEXT;
    ipid TEXT;
BEGIN
    SELECT id INTO uid FROM "User" WHERE email = target_email;
    
    IF uid IS NOT NULL THEN
        SELECT id INTO ipid FROM "InvestorProfile" WHERE "userId" = uid;
        
        IF ipid IS NOT NULL THEN
            DELETE FROM "Payment" WHERE "investorId" = ipid;
            DELETE FROM "StatusHistory" WHERE "investorId" = ipid;
            DELETE FROM "OnboardingStep" WHERE "investorId" = ipid;
            DELETE FROM "DocumentAccessLog" WHERE "documentId" IN (SELECT id FROM "Document" WHERE "investorId" = ipid);
            DELETE FROM "Document" WHERE "investorId" = ipid;
            DELETE FROM "MessageRecipientEnvelope" WHERE "messageId" IN (SELECT id FROM "Message" WHERE "threadId" IN (SELECT id FROM "MessageThread" WHERE "investorId" = ipid));
            DELETE FROM "Message" WHERE "threadId" IN (SELECT id FROM "MessageThread" WHERE "investorId" = ipid);
            DELETE FROM "MessageThread" WHERE "investorId" = ipid;
            DELETE FROM "SignatureEnvelope" WHERE "investorId" = ipid;
            DELETE FROM "InvestorProfile" WHERE "id" = ipid;
        END IF;

        DELETE FROM "DocumentAccessLog" WHERE "userId" = uid;
        DELETE FROM "Document" WHERE "uploadedByUserId" = uid;
        DELETE FROM "MessageRecipientEnvelope" WHERE "recipientUserId" = uid;
        DELETE FROM "Message" WHERE "senderUserId" = uid;
        DELETE FROM "MessageThread" WHERE "createdByUserId" = uid;
        DELETE FROM "Notification" WHERE "userId" = uid;
        DELETE FROM "AuditLog" WHERE "actorUserId" = uid;
        DELETE FROM "SignatureEnvelope" WHERE "userId" = uid;
        DELETE FROM "UserEncryptionKey" WHERE "userId" = uid;
        DELETE FROM "User" WHERE "id" = uid;
        
        RAISE NOTICE 'Deleted user and data for %', target_email;
    ELSE
        RAISE NOTICE 'User % not found', target_email;
    END IF;
END $$;
