const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  const investorId = process.argv[2];

  if (!investorId) {
    console.error('Please provide investorId');
    process.exit(1);
  }

  const investor = await prisma.investorProfile.findUnique({
    where: { id: investorId },
  });

  const documents = await prisma.document.findMany({
    where: { investorId },
    orderBy: { createdAt: 'desc' },
  });

  const auditLogs = await prisma.auditLog.findMany({
    where: { entityId: investorId },
    orderBy: { createdAt: 'desc' },
  });

  const envelopes = await prisma.signatureEnvelope.findMany({
    where: { investorId },
    orderBy: { createdAt: 'desc' },
  });

  console.log('INVESTOR:');
  console.log(JSON.stringify(investor, null, 2));

  console.log('\nDOCUMENTS:');
  console.log(JSON.stringify(documents, (key, value) => typeof value === 'bigint' ? value.toString() : value, 2));

  console.log('\nAUDIT LOGS:');
  console.log(JSON.stringify(auditLogs, null, 2));

  console.log('\nENVELOPES:');
  console.log(JSON.stringify(envelopes, null, 2));

  await prisma.$disconnect();
}

main();
