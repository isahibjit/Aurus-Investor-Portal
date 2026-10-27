import axios from 'axios';

const API_URL = 'http://localhost:3000/api/v1';

async function verifyWelcomeKit() {
  console.log('--- Verifying Welcome Kit API ---');

  try {
    // 1. Login as Admin
    console.log('Logging in as Admin...');
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'admin@aurus.com',
      password: 'Password123!'
    });
    
    // Check if MFA is required
    const token = loginRes.data.access_token;
    if (!token) {
        console.log('MFA might be required. Attempting to bypass or check for OTP...');
        // In a real scenario, we'd handle MFA. For this test, we assume MFA is handled or disabled.
    }

    const headers = { Authorization: `Bearer ${token}` };

    // 2. Get all templates
    console.log('Fetching all templates...');
    const templatesRes = await axios.get(`${API_URL}/welcome-kit/templates`, { headers });
    console.log(`Found ${templatesRes.data.length} templates.`);

    // 3. Update a template
    console.log('Updating MARKETING template...');
    const updateRes = await axios.patch(`${API_URL}/welcome-kit/templates/MARKETING`, {
      title: 'Growth Master',
      focus: 'User Acquisition',
      iconName: 'TrendingUp',
      tasks: ['Run ads', 'Analyze funnel', 'Optimize onboarding']
    }, { headers });
    console.log('Update successful:', updateRes.data.title === 'Growth Master');

    // 4. Verify retrieval
    console.log('Verifying MARKETING template retrieval...');
    const getRes = await axios.get(`${API_URL}/welcome-kit/templates/MARKETING`, { headers });
    console.log('Retrieved title:', getRes.data.title);
    
    if (getRes.data.title === 'Growth Master') {
      console.log('SUCCESS: API is working correctly.');
    } else {
      console.log('FAILURE: Template mismatch.');
    }

  } catch (err: any) {
    console.error('Error during verification:', err.response?.data || err.message);
  }
}

verifyWelcomeKit();
