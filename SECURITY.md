# Security Design & Controls

## Threat Model
- **Unauthorized Data Access**: Mitigated by RBAC at API level and JWT-based session management.
- **Account Takeover**: Mitigated by mandatory 2FA and Argon2 password hashing.
- **CSRF**: Mitigated by using Bearer tokens for API calls and CORS strict origin policy.
- **XSS**: Mitigated by React's automatic output encoding and Helmet headers on the API.
- **Database/S3 Compromise of Messaging Data**: Mitigated by end-to-end encryption (E2EE) for message payloads and attachments.

## Controls
- **Authentication**: JWT with 15m expiry, refresh tokens with 7d expiry and rotation.
- **2FA**: Mandatory for all roles. Enrollment forced on first login.
- **Storage**: Signed URLs for S3 access with 5-minute TTL.
- **Audit Logging**: All significant actions (login, upload, status change) are logged in the `AuditLog` table.
- **Rate Limiting**: Implementation recommended at the proxy level (Nginx), but basic throttling is implemented in NestJS.

## Secure Messaging (E2EE)
- **Key Provisioning**: Messaging keys are auto-provisioned for all active users by the API (`SERVER_ESCROW`) so encryption works immediately, even before first UI login. Browser-generated keys are published as `CLIENT`.
- **Private Key Bootstrap/Recovery**: Escrowed keys and client-published keys are stored with an encrypted private-key backup so authenticated users can recover messaging on new devices.
- **Message Encryption**: Message content is encrypted client-side with a random AES-GCM key. The AES key is encrypted per recipient using each recipient public key.
- **Server Storage Model**: The API stores ciphertext, nonce, and recipient key envelopes. Plaintext message bodies are not required for encrypted messages.
- **Attachment Encryption**: Attachments are encrypted in the browser before upload. Message payload includes encrypted attachment metadata and decryption material for recipients.
- **Notification Privacy**: Push/in-app message notifications use generic text (`New secure message`) and do not include decrypted content.

## Security Guarantees and Limits
- **Managed Trust Model**: The server can bootstrap/recover user keys, so this is a managed E2EE model and not strict WhatsApp-style device-only custody.
- **Not Guaranteed**: If a browser session or device is compromised (e.g., active XSS, malware), local private keys and decrypted content can be exposed.
- **Operational Note**: Admin/fund manager roles can still access thread metadata and delivery states through RBAC, but cannot decrypt message contents unless included as encrypted recipients.
