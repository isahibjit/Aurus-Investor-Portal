import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = 'admin@aurus.com';
  console.log(`Disabling MFA for ${email}...`);
  
  await prisma.user.update({
    where: { email },
    data: { mfaEnabled: false },
  });
  
  console.log('MFA disabled successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
