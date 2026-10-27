
const STEPS = [
  { key: 'ONBOARDING_INITIATED' },
  { key: 'ENGAGEMENT_SIGNED' },
  { key: 'AWAITING_PAYMENT_CONFIRMATION' },
  { key: 'KYC_PENDING' },
  { key: 'KYC_APPROVED' },
  { key: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' },
  { key: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' },
  { key: 'ADMIN_FUNDS_CONFIRMED' },
  { key: 'COMPLETED' }
];

function getInvestorOnboardingDisplayStatus(status) {
  if (status === 'ONBOARDING_INITIATED') return 'ENGAGEMENT_SIGNED';
  if (status === 'ENGAGEMENT_SIGNED') return 'AWAITING_PAYMENT_CONFIRMATION';
  if (['KYC_REQUESTED', 'KYC_SUBMITTED', 'KYC_APPROVED_BY_SOLICITOR'].includes(status)) return 'KYC_PENDING';
  return status;
}

const statuses = [
  'ONBOARDING_INITIATED',
  'ENGAGEMENT_SIGNED',
  'AWAITING_PAYMENT_CONFIRMATION',
  'KYC_PENDING',
  'KYC_APPROVED',
  'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
  'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
  'ADMIN_FUNDS_CONFIRMED',
  'COMPLETED'
];

console.log('Status mapping diagnosis:');
statuses.forEach(s => {
  const display = getInvestorOnboardingDisplayStatus(s);
  const idx = STEPS.findIndex(step => step.key === display);
  const currentIndex = Math.max(idx, 0);
  console.log(`DB Status: ${s.padEnd(45)} -> Display Status: ${display.padEnd(45)} -> Step: ${currentIndex + 1}`);
});
