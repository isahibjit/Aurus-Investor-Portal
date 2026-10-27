
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const investors = await prisma.investorProfile.findMany({
    take: 10,
    select: {
      id: true,
      fullName: true,
      invitedByUserId: true,
      invitedBy: {
        select: {
          email: true,
          role: true
        }
      }
    }
  });
  console.log(JSON.stringify(investors, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
