const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  const investorId = '9d41ab15-3cd5-40b9-9e09-a2bbd9acb19f';

  const lastSentAudit = await prisma.auditLog.findFirst({
    where: {
      entityId: investorId,
      action: 'SIGNATURE_REQUEST_SENT',
      metadata: { path: ['docType'], equals: 'SUBSCRIPTION' },
    },
    orderBy: { createdAt: 'desc' },
  });

  console.log('QUERY 1 (path/equals):', JSON.stringify(lastSentAudit, null, 2));

  const lastSentAudit2 = await prisma.auditLog.findFirst({
    where: {
      entityId: investorId,
      action: 'SIGNATURE_REQUEST_SENT',
      metadata: { contains: { docType: 'SUBSCRIPTION' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  console.log('\nQUERY 2 (contains):', JSON.stringify(lastSentAudit2, null, 2));

  await prisma.$disconnect();
}

main();
