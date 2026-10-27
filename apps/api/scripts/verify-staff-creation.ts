import { PrismaClient } from '@prisma/client';

const API_URL = 'http://localhost:3000/api/v1';
const ADMIN_EMAIL = 'admin@aurus.com';
const ADMIN_PASSWORD = 'Password123!';

const prisma = new PrismaClient();

async function verifyStaffCreation() {
  try {
    console.log('1. Authenticating as Admin (Step 1)...');
    const loginRes = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      }),
    });

    if (!loginRes.ok) {
      throw new Error(`Login failed: ${loginRes.status} ${loginRes.statusText}`);
    }
    
    const loginData = await loginRes.json();
    
    let token = loginData.accessToken;

    if (loginData.mfaRequired) {
      console.log('   MFA Required. Fetching OTP from DB...');
      const tempToken = loginData.tempToken;
      
      // Wait a moment for DB update
      await new Promise(resolve => setTimeout(resolve, 1000));

      const adminUser = await prisma.user.findUnique({
        where: { email: ADMIN_EMAIL }
      });

      if (!adminUser || !adminUser.otpCode) {
        throw new Error('Could not retrieve OTP code from database');
      }

      console.log(`   OTP Found: ${adminUser.otpCode}`);
      console.log('   Verifying 2FA...');

      const verifyRes = await fetch(`${API_URL}/auth/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tempToken,
          code: adminUser.otpCode,
        }),
      });

      if (!verifyRes.ok) {
        const err = await verifyRes.text();
        throw new Error(`2FA Verification failed: ${verifyRes.status} ${err}`);
      }

      const verifyData = await verifyRes.json();
      token = verifyData.accessToken;
      console.log('   2FA Success! Access Token received.');
    } else if (!token) {
        throw new Error('No access token received and MFA not required?');
    } else {
        console.log('   MFA not required. Token received.');
    }

    console.log('2. Creating new Staff user (SOLICITOR)...');
    const newStaffEmail = `test.solicitor.${Date.now()}@example.com`;
    const createRes = await fetch(`${API_URL}/users/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        email: newStaffEmail,
        fullName: 'Test Solicitor',
        role: 'SOLICITOR',
      }),
    });

    if (!createRes.ok) {
      const err = await createRes.text();
      throw new Error(`Create failed: ${createRes.status} ${err}`);
    }

    const createData = await createRes.json();
    console.log('   Response:', createData);
    if (!createData.id) throw new Error('No ID returned for new user');
    console.log('   Success! Staff user created.');

    console.log('3. Verifying user exists in list...');
    const listRes = await fetch(`${API_URL}/users`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!listRes.ok) {
      throw new Error(`List failed: ${listRes.status}`);
    }

    const listData = await listRes.json();
    const user = listData.find((u: any) => u.email === newStaffEmail);
    if (!user) throw new Error('New user not found in user list');
    
    console.log('   Found user:', user);
    console.log('   Success! New user verified in list.');
    console.log('\nVERIFICATION PASSED');

  } catch (error: any) {
    console.error('\nVERIFICATION FAILED');
    console.error('Error:', error.message);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyStaffCreation();
