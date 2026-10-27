import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { resolve } from 'path';

loadEnv({ path: resolve(__dirname, '..', '.env'), quiet: true });
loadEnv({ path: resolve(__dirname, '..', '..', '..', '.env'), quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is not set. Expected it in apps/api/.env, the repo root .env, or the process environment.',
  );
}

const prisma = new PrismaClient();

async function truncateAllTables() {
  // Deleting in reverse dependency order to prevent key constraint violations
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.signatureEnvelope.deleteMany(),
    prisma.userEncryptionKey.deleteMany(),
    prisma.messageRecipientEnvelope.deleteMany(),
    prisma.message.deleteMany(),
    prisma.messageThread.deleteMany(),
    prisma.documentAccessLog.deleteMany(),
    prisma.document.deleteMany(),
    prisma.statusHistory.deleteMany(),
    prisma.onboardingStep.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.investorProfile.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

async function main() {
  await truncateAllTables();

  const passwordHash = await argon2.hash('Aurusic@2026');

  // Create Admin
  const admin = await prisma.user.upsert({
    where: { email_role: { email: 'admin@aurusic.com', role: 'ADMIN' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'admin@aurusic.com',
      passwordHash,
      role: 'ADMIN',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  // Create Super Admin
  await prisma.user.upsert({
    where: { email_role: { email: 'superadmin@aurusic.com', role: 'SUPER_ADMIN' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'superadmin@aurusic.com',
      passwordHash,
      role: 'SUPER_ADMIN',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      fullName: 'Super Administrator',
    },
  });

  // Create Solicitor
  const solicitor = await prisma.user.upsert({
    where: { email_role: { email: 'solicitor@aurusic.com', role: 'SOLICITOR' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'solicitor@aurusic.com',
      passwordHash,
      role: 'SOLICITOR',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  // Create Fund Manager
  const fundManager = await prisma.user.upsert({
    where: { email_role: { email: 'fundmanager@aurusic.com', role: 'FUND_MANAGER' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'fundmanager@aurusic.com',
      passwordHash,
      role: 'FUND_MANAGER',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  // Create Marketing
  const marketing = await prisma.user.upsert({
    where: { email_role: { email: 'marketing@aurusic.com', role: 'MARKETING' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'marketing@aurusic.com',
      passwordHash,
      role: 'MARKETING',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  // Create Investor
  const investorUser = await prisma.user.upsert({
    where: { email_role: { email: 'sahibjitsinghramgharia@gmail.com', role: 'INVESTOR' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'sahibjitsinghramgharia@gmail.com',
      passwordHash,
      role: 'INVESTOR',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  const investor = await prisma.investorProfile.upsert({
    where: { userId: investorUser.id },
    update: {},
    create: {
      userId: investorUser.id,
      fullName: 'John Investor',
      phone: '+44 7700 900000',
      address: '1 High Street, London',
      status: 'ONBOARDING_INITIATED',
      assignedSolicitorId: solicitor.id,
      metadata: {
        investmentVehicle: 'INDIVIDUAL',
        totalInvestment: '50000',
        investorName: 'John Investor',
        investorAddress: '1 High Street, London',
        taxResidency: 'United Kingdom',
        companyName: '',
        companyTaxResidency: '',
        uboName: '',
        uboTaxResidency: '',
        taxResidence: 'United Kingdom',
        timezone: 'Europe/London',
        addressLine1: '1 High Street',
        addressLine2: 'Shoreditch',
        city: 'London',
        country: 'United Kingdom',
        postcode: 'E1 6AN',
        notes: 'Prefers secure messages after 5pm.',
        notifications: {
          documentUpdates: true,
          onboarding: true,
          marketing: false,
          messaging: true,
        },
        security: {
          lastPasswordChange: '2024-12-15T00:00:00.000Z',
          devices: [
            { id: 'd1', label: 'Chrome on MacBook', lastSeen: 'Today 09:21', ip: '82.12.44.10' },
            { id: 'd2', label: 'iPhone 15', lastSeen: 'Yesterday 19:02', ip: '82.12.44.10' },
          ],
        },
      },
    },
  });

  // Create Corporate Investor
  const corporateUser = await prisma.user.upsert({
    where: { email_role: { email: 'corporate@aurusic.com', role: 'INVESTOR' } },
    update: {
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
    create: {
      email: 'corporate@aurusic.com',
      passwordHash,
      role: 'INVESTOR',
      isActive: true,
      mfaEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    },
  });

  const corporateInvestor = await prisma.investorProfile.upsert({
    where: { userId: corporateUser.id },
    update: {},
    create: {
      userId: corporateUser.id,
      fullName: 'Acme Corp Ltd',
      phone: '+1 555 0199',
      address: null,
      status: 'ONBOARDING_INITIATED',
      assignedSolicitorId: solicitor.id,
      metadata: {
        investmentVehicle: 'CORPORATE',
        totalInvestment: '2500000',
        investorName: '',
        investorAddress: '',
        taxResidency: '',
        companyName: 'Acme Corp Ltd',
        companyTaxResidency: 'United States',
        uboName: 'Jane CEO',
        uboTaxResidency: 'United States',
        timezone: 'America/New_York',
        notifications: {
          documentUpdates: true,
          onboarding: true,
          marketing: true,
          messaging: true,
        },
        security: {
          lastPasswordChange: '2024-12-16T00:00:00.000Z',
          devices: [],
        },
      },
    },
  });

  const thread = await prisma.messageThread.create({
    data: {
      investorId: investor.id,
      createdByUserId: investorUser.id,
      subject: 'KYC Document Clarification',
    },
  });

  await prisma.message.create({
    data: {
      threadId: thread.id,
      senderUserId: solicitor.id,
      body: 'Hello John, please upload a utility bill issued within the last 3 months.',
    },
  });

  await prisma.message.create({
    data: {
      threadId: thread.id,
      senderUserId: investorUser.id,
      body: 'Thanks, I will upload it today.',
    },
  });

  console.log('Seed completed');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
