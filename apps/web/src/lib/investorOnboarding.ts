export function getInvestorOnboardingDisplayStatus(status: string): string {
  if (['KYC_REQUESTED', 'KYC_SUBMITTED', 'KYC_APPROVED_BY_SOLICITOR'].includes(status)) {
    return 'KYC_PENDING';
  }

  if (['ENGAGEMENT_SIGNED'].includes(status)) {
    return 'AWAITING_PAYMENT_CONFIRMATION';
  }

  return status;
}

export function getInvestorPhaseProgress(
  status: string,
  metadata?: Record<string, any> | null,
) {
  const kycMeta = metadata && typeof metadata === 'object' ? metadata : {};

  const isEngagementSigned = [
    'ENGAGEMENT_SIGNED',
    'AWAITING_PAYMENT_CONFIRMATION',
    'KYC_PENDING',
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ].includes(status);

  const isSolicitorFeesPaid = [
    'KYC_PENDING',
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ].includes(status);

  const hasReachedDueDiligence = [
    'KYC_PENDING',
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ].includes(status);

  const isKycApproved = [
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ].includes(status);

  const isSubscriptionSigned = [
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ].includes(status);

  const phase1 = isSolicitorFeesPaid ? 100 : isEngagementSigned ? 50 : 0;

  const phase2 = isKycApproved
    ? 100
    : kycMeta.kycSolicitorApprovedAt
      ? 67
      : hasReachedDueDiligence || kycMeta.kycReceivedAt
        ? 33
        : 0;

  const phase3 =
    status === 'COMPLETED'
      ? 100
      : status === 'ADMIN_FUNDS_CONFIRMED'
        ? 90
        : status === 'SOLICITOR_FUNDS_TRANSFERRED'
          ? 75
          : status === 'SOLICITOR_FUNDS_RECEIVED'
            ? 60
            : isSubscriptionSigned
              ? 40
              : status === 'KYC_APPROVED'
                ? 10
                : 0;

  return { phase1, phase2, phase3 };
}
