import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function cleanup() {
  console.log('--- STARTING CLEANUP ---');

  // 1. Migrate fullName from InvestorProfile to User
  console.log('1. Migrating full names...');
  const profiles = await prisma.investorProfile.findMany({
    include: { user: true }
  });

  for (const profile of profiles) {
    if (!profile.user.fullName && profile.fullName) {
      await prisma.user.update({
        where: { id: profile.userId },
        data: { fullName: profile.fullName }
      });
      console.log(`   Updated fullName for ${profile.user.email}`);
    }
  }

  // 2. Remove InvestorProfile for non-investor roles
  console.log('2. Removing redundant profiles for staff...');
  const staffWithProfiles = await prisma.investorProfile.findMany({
    where: {
      user: {
        role: { not: 'INVESTOR' }
      }
    },
    include: { user: true }
  });

  for (const profile of staffWithProfiles) {
    // Delete related records first to avoid foreign key violations
    await prisma.onboardingStep.deleteMany({ where: { investorId: profile.id } });
    await prisma.statusHistory.deleteMany({ where: { investorId: profile.id } });
    // Note: We might want to keep documents/threads if we were more advanced, 
    // but for staff created via createStaff, they shouldn't have any yet.
    
    await prisma.investorProfile.delete({ where: { id: profile.id } });
    console.log(`   Deleted profile for ${profile.user.role}: ${profile.user.email}`);
  }

  console.log('--- CLEANUP COMPLETED ---');
}

cleanup()
  .catch(err => {
    console.error('Cleanup failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
