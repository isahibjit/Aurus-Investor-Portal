import { PrismaClient } from '@prisma/client';
import axios from 'axios';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3000/api/v1';
const ADMIN_EMAIL = 'admin@aurus.com';
const ADMIN_PASSWORD = 'Password123!';

async function verifyFix() {
  console.log('--- VERIFYING FIX ---');

  let adminToken = '';
  // 1. Admin Login
  const loginRes = await axios.post(`${API_URL}/auth/login`, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD
  });
  
  if (loginRes.data.mfaRequired) {
    const adminUser = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
    const verifyRes = await axios.post(`${API_URL}/auth/2fa/verify`, {
      token: loginRes.data.tempToken,
      code: adminUser?.otpCode
    });
    adminToken = verifyRes.data.accessToken;
  } else {
    adminToken = loginRes.data.accessToken;
  }

  // 2. Clear old test marketing staff if any
  await prisma.user.deleteMany({
    where: { email: 'verify-fix-marketing@aurus.com' }
  });

  // 3. Create Marketing Staff
  console.log('2. Creating Marketing Staff...');
  await axios.post(`${API_URL}/users/staff`, {
    email: 'verify-fix-marketing@aurus.com',
    fullName: 'Marketing Fix Verifier',
    role: 'MARKETING'
  }, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });

  // 4. Verify no InvestorProfile in DB
  const user = await prisma.user.findUnique({
    where: { email: 'verify-fix-marketing@aurus.com' },
    include: { investorProfile: true }
  });

  if (user?.investorProfile) {
    console.error('FAIL: Marketing staff still has an InvestorProfile!');
    process.exit(1);
  } else {
    console.log('PASS: Marketing staff has no InvestorProfile in database.');
  }

  // 5. Verify not in Investor Directory API
  console.log('3. Checking Investor Directory API...');
  const investorsRes = await axios.get(`${API_URL}/investors`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });

  const foundInInvestors = investorsRes.data.some((inv: any) => inv.user?.email === 'verify-fix-marketing@aurus.com');
  if (foundInInvestors) {
    console.error('FAIL: Marketing staff found in investor directory API!');
    process.exit(1);
  } else {
    console.log('PASS: Marketing staff NOT found in investor directory API.');
  }

  // 6. Verify in Staff Directory API
  console.log('4. Checking Staff Directory API...');
  const usersRes = await axios.get(`${API_URL}/users`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });

  const staff = usersRes.data.find((u: any) => u.email === 'verify-fix-marketing@aurus.com');
  if (!staff) {
    console.error('FAIL: Marketing staff not found in staff directory!');
    process.exit(1);
  } else if (staff.fullName !== 'Marketing Fix Verifier') {
    console.error(`FAIL: Staff full name mismatch. Expected "Marketing Fix Verifier", got "${staff.fullName}"`);
    process.exit(1);
  } else {
    console.log('PASS: Marketing staff found in staff directory with correct name.');
  }

  console.log('--- VERIFICATION SUCCESSFUL ---');
}

verifyFix()
  .catch(err => {
    console.error('Verification failed:', err.response?.data || err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
