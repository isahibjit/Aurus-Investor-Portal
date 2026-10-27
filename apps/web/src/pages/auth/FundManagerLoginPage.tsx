import GenericLoginPage from './GenericLoginPage';
import { BarChart3, PieChart, Layers } from 'lucide-react';

export default function FundManagerLoginPage() {
  return (
    <GenericLoginPage 
      role="FUND_MANAGER"
      brandText="Oversight Console"
      title="Performance & Pipeline."
      subtitle="Strategic management for fund leads. Monitor the investment lifecycle and generate fund-wide distribution reports."
      accentColor="bg-[#182851]"
      stats={[
        { label: 'Fund Size', value: '£50M+' },
        { label: 'Pipeline', value: '38 Active' },
        { label: 'Yield', value: 'Projected' }
      ]}
    />
  );
}

