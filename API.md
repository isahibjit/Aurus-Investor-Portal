# API Documentation

## Base URL: `/api/v1`

### Auth
- `POST /auth/login`: Submit email/password. Returns `mfaRequired: true` if successful.
- `POST /auth/2fa/verify`: Submit 6-digit code and temp token. Returns access/refresh tokens.

### Investors
- `GET /investors`: List investors (Admin/Solicitor/Fund Manager).
- `GET /investors/:id`: Get detailed investor profile.
- `PATCH /investors/:id/status`: Update onboarding status (Admin/Solicitor).

### Documents
- `GET /documents?folderKey=...`: List documents in a folder.
- `POST /documents/upload`: Upload file (multipart/form-data).
- `GET /documents/:id/download-url`: Get signed S3 URL.

### Messaging
- `GET /investors/me/threads`: List active threads for caller.
- `POST /threads/:id/messages`: Send message in thread.
