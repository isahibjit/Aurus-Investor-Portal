import { z } from 'zod';

// Roles
export const UserRole = z.enum(['INVESTOR', 'SOLICITOR', 'ADMIN', 'SUPER_ADMIN', 'FUND_MANAGER', 'MARKETING', 'BROKER']);
export type UserRole = z.infer<typeof UserRole>;

// Onboarding Statuses
export const InvestorStatus = z.enum([
  'ONBOARDING_INITIATED',
  'ENGAGEMENT_SIGNED',
  'AWAITING_PAYMENT_CONFIRMATION',
  'KYC_PENDING',
  'KYC_APPROVED',
  'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
  'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
  'SOLICITOR_FUNDS_RECEIVED',
  'SOLICITOR_FUNDS_TRANSFERRED',
  'ADMIN_FUNDS_CONFIRMED',
  'COMPLETED'
]);
export type InvestorStatus = z.infer<typeof InvestorStatus>;

// Document Folders
export const DocumentFolderKey = z.enum([
  'ENGAGEMENT_LETTER',
  'KYC_DOCUMENTS',
  'SUBSCRIPTION_DOCUMENTS',
  'SHARE_CERTIFICATE',
  'REPORTS',
  'BROKER_GLOBAL_DOCS'
]);
export type DocumentFolderKey = z.infer<typeof DocumentFolderKey>;

// MFA Methods
export const MfaMethod = z.enum(['EMAIL_OTP', 'TOTP']);
export type MfaMethod = z.infer<typeof MfaMethod>;

// Auth Schemas
export const LoginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: UserRole.optional(),
});

export const Verify2faSchema = z.object({
  code: z.string().length(6),
  token: z.string(), // Temporary token from login
});

export const Resend2faSchema = z.object({
  token: z.string(), // Temporary token from login
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string(),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.')
    .regex(/[A-Za-z]/, 'Password must include at least one letter.')
    .regex(/\d/, 'Password must include at least one number.'),
});

export const ResetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.')
    .regex(/[A-Za-z]/, 'Password must include at least one letter.')
    .regex(/\d/, 'Password must include at least one number.'),
});

// Document Types
export const DocType = z.enum([
  'GENERIC',
  'KYC_ID',
  'KYC_ADDRESS',
  'ENGAGEMENT',
  'SUBSCRIPTION',
  'SHARE_CERT',
  'REPORT',
  'MONTHLY',
  'QUARTERLY',
  'ANNUAL',
  'PAYMENT_PROOF',
  'BROKER_FINANCIALS',
  'BROKER_FORECAST',
  'BROKER_INSURER_LETTER',
  'BROKER_VALUER_LETTER',
  'BROKER_PORTFOLIO_DETAILS',
  'BROKER_ADDITIONAL',
]);
export type DocType = z.infer<typeof DocType>;

// Helper for Folder Mapping
export const FolderMapping: Record<DocumentFolderKey, string> = {
  ENGAGEMENT_LETTER: '01_Engagement_Letter',
  KYC_DOCUMENTS: '02_KYC_Documents',
  SUBSCRIPTION_DOCUMENTS: '03_Subscription_Documents',
  SHARE_CERTIFICATE: '04_Share_Certificate',
  REPORTS: '05_Reports',
  BROKER_GLOBAL_DOCS: '06_Broker_Global_Docs',
};
