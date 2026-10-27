# Database Schema

## Core Entities

### User
- `id`: UUID (Primary Key)
- `email`: Unique string
- `role`: Enum (INVESTOR, SOLICITOR, ADMIN, FUND_MANAGER)
- `passwordHash`: Argon2 hash

### InvestorProfile
- `userId`: FK -> User
- `status`: String (Status Enum)
- `assignedSolicitorId`: FK -> User (Role SOLICITOR)

### Document
- `folderKey`: Enum (ENGAGEMENT, KYC, etc.)
- `storageKey`: S3 path
- `investorId`: FK -> InvestorProfile

### MessageThread
- `investorId`: FK -> InvestorProfile
- `subject`: String

### AuditLog
- `actorUserId`: FK -> User
- `action`: String (LOGIN, STATUS_CHANGE, etc.)
