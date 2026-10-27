import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  const investor = await prisma.investorProfile.findFirst({
    orderBy: { statusUpdatedAt: 'desc' },
  });
  console.log(investor?.id);
  await prisma.$disconnect();
}

main();
