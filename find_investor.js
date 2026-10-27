const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  const investor = await prisma.investorProfile.findFirst({
    orderBy: { statusUpdatedAt: 'desc' },
  });
  console.log(investor ? investor.id : 'NOT_FOUND');
  await prisma.$disconnect();
}

main();
