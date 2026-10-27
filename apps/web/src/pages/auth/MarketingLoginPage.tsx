import GenericLoginPage from './GenericLoginPage';

export default function MarketingLoginPage() {
  return (
    <GenericLoginPage
      role="MARKETING"
      brandText="Marketing Desk"
      title="Investor Onboarding Intake."
      subtitle="Create and invite new investor accounts, track initial progress, and coordinate onboarding handoff."
      accentColor="bg-[#182851]"
      stats={[
        { label: 'Campaigns', value: 'Active' },
        { label: 'Leads', value: 'Qualified' },
        { label: 'Onboarding', value: 'Live' },
      ]}
    />
  );
}

