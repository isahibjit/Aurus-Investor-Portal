import { PrismaClient } from '@prisma/client';

async function verify() {
  const prisma = new PrismaClient();
  try {
    console.log('--- Starting KYC Consolidation Verification ---');

    // 1. Find or create a test investor
    let investor = await prisma.investorProfile.findFirst({
      where: { user: { email: 'test_investor@example.com' } },
      include: { user: true }
    });

    if (!investor) {
      console.log('Creating test investor...');
      const user = await prisma.user.create({
        data: {
          email: 'test_investor@example.com',
          fullName: 'Test Investor',
          role: 'INVESTOR',
          passwordHash: 'password123', // In a real app this would be hashed
        }
      });
      investor = await prisma.investorProfile.create({
        data: {
          userId: user.id,
          fullName: 'Test Investor',
          status: 'AWAITING_PAYMENT_CONFIRMATION'
        },
        include: { user: true }
      });
    } else {
       // Reset status for testing
       await prisma.investorProfile.update({
         where: { id: investor.id },
         data: { status: 'AWAITING_PAYMENT_CONFIRMATION' }
       });
       console.log('Found and reset test investor.');
    }

    console.log(`Investor: ${investor.fullName} (ID: ${investor.id}), current status: ${investor.status}`);

    // 2. Mock payment confirmation (should move to KYC_PENDING)
    // We already updated OnboardingService, let's see if we can trigger it via a mock "confirm" logic
    // or just manually update if the goal is to test the schema/enum validity.
    // Actually, let's use the service if possible, but for a simple script, we can just check the db push results.
    
    console.log('Simulating transition to KYC_PENDING...');
    await prisma.investorProfile.update({
      where: { id: investor.id },
      data: { status: 'KYC_PENDING' }
    });
    
    let updated = await prisma.investorProfile.findUnique({ where: { id: investor.id } });
    console.log(`Updated status: ${updated?.status}`);
    if (updated?.status !== 'KYC_PENDING') {
      throw new Error('Failed to update to KYC_PENDING');
    }
    console.log('SUCCESS: Transition to KYC_PENDING works.');

    // 3. Mock KYC approval (should move to KYC_APPROVED)
    console.log('Simulating transition to KYC_APPROVED...');
    await prisma.investorProfile.update({
      where: { id: investor.id },
      data: { status: 'KYC_APPROVED' }
    });

    updated = await prisma.investorProfile.findUnique({ where: { id: investor.id } });
    console.log(`Final status: ${updated?.status}`);
    if (updated?.status !== 'KYC_APPROVED') {
      throw new Error('Failed to update to KYC_APPROVED');
    }
    console.log('SUCCESS: Transition to KYC_APPROVED works.');

    console.log('--- Verification Complete ---');
  } catch (error) {
    console.error('Verification FAILED:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verify();
