import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';
import axios from 'axios';
const FormData = require('form-data');

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3000/api/v1';
const ADMIN_EMAIL = 'admin@aurus.com';
const ADMIN_PASSWORD = 'Password123!';

async function verifyStaffOnboarding() {
  console.log('--- STARTING VERIFICATION ---');

  let adminToken = '';
  try {
    console.log('1. Admin Login...');
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD
    });
    
    const loginData = loginRes.data;
    if (loginData.mfaRequired) {
      console.log('   MFA Required for Admin. Fetching OTP...');
      const adminUser = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
      
      const verifyRes = await axios.post(`${API_URL}/auth/2fa/verify`, {
        token: loginData.tempToken,
        code: adminUser?.otpCode
      });
      adminToken = verifyRes.data.accessToken;
    } else {
      adminToken = loginData.accessToken;
    }
    
    if (!adminToken) throw new Error('Failed to get adminToken');
    console.log('   Admin Token obtained.');

    const testStaffEmail = `staff-${crypto.randomBytes(4).toString('hex')}@aurus.com`;
    console.log('2. Creating Staff:', testStaffEmail);
    const createRes = await axios.post(`${API_URL}/users/staff`, {
      email: testStaffEmail,
      fullName: 'Onboarding Test',
      role: 'MARKETING'
    }, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });

    const tempPassword = createRes.data.tempPassword;
    console.log('   Temp Password:', tempPassword);

    console.log('3. Staff First Login...');
    const staffLoginRes = await axios.post(`${API_URL}/auth/login`, {
      email: testStaffEmail,
      password: tempPassword
    });

    if (!staffLoginRes.data.passwordSetupRequired) {
      throw new Error('Expected passwordSetupRequired: true');
    }
    const setupToken = staffLoginRes.data.tempToken;
    console.log('   Correctly redirected to Password Setup.');

    console.log('4. Completing Onboarding...');
    const formData = new FormData();
    formData.append('token', setupToken);
    formData.append('newPassword', 'NewPassword123!');
    formData.append('avatar', Buffer.from('dummy'), { filename: 'a.png', contentType: 'image/png' });

    const setupRes = await axios.post(`${API_URL}/auth/first-login/password`, formData, {
      headers: formData.getHeaders()
    });

    if (!setupRes.data.mfaRequired) throw new Error('Expected mfaRequired: true');
    const mfaToken = setupRes.data.tempToken;
    console.log('   Password setup successful. Moved to MFA.');

    console.log('5. Final 2FA...');
    const staffUser = await prisma.user.findUnique({ where: { email: testStaffEmail } });
    const finalVerifyRes = await axios.post(`${API_URL}/auth/2fa/verify`, {
      token: mfaToken,
      code: staffUser?.otpCode
    });

    console.log('   User role in response:', finalVerifyRes.data.user.role);
    console.log('--- VERIFICATION SUCCESSFUL ---');

  } catch (err: any) {
    console.error('--- VERIFICATION FAILED ---');
    if (err.response) {
      console.error('Status:', err.response.status);
      console.error('Data:', JSON.stringify(err.response.data, null, 2));
    } else {
      console.error('Message:', err.message);
      console.error('Stack:', err.stack);
    }
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyStaffOnboarding();
