import React, { useState } from 'react';
import { 
  User, 
  Building2, 
  Check
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Card } from '../ui/Card';
import api from '../../lib/api';
import toast from 'react-hot-toast';

interface BrokerOnboardingFormProps {
  onComplete: () => void;
}

export function BrokerOnboardingForm({ onComplete }: BrokerOnboardingFormProps) {
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<'individual' | 'company'>('individual');
  const [formData, setFormData] = useState({
    legalName: '',
    address: '',
    authorisedSignatory: '',
    companyRegistrationCountry: '',
    companyRegistrationNumber: '',
  });

  const handleTypeChange = (nextType: 'individual' | 'company') => {
    setType(nextType);

    if (nextType === 'individual') {
      setFormData((prev) => ({ ...prev, authorisedSignatory: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.legalName || !formData.address) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (type === 'company' && !formData.authorisedSignatory) {
      toast.error('Please provide the authorised signatory name');
      return;
    }

    if (
      type === 'company' &&
      (!formData.companyRegistrationCountry || !formData.companyRegistrationNumber)
    ) {
      toast.error('Please provide the company registration details');
      return;
    }

    setLoading(true);
    try {
      await api.patch('/users/me/metadata', {
        ...formData,
        investmentVehicle: type,
        brokerType: type === 'company' ? 'CORPORATE' : 'INDIVIDUAL',
        onboardingCompleted: true,
        companyName: type === 'company' ? formData.legalName : '',
        // If individual, authorisedSignatory is just the name
        authorisedSignatory: type === 'individual' ? formData.legalName : formData.authorisedSignatory,
        registeredAddress: formData.address,
        registeredOfficeAddress: formData.address,
        registrationCountry: formData.companyRegistrationCountry,
        companyNumber: formData.companyRegistrationNumber,
      });
      toast.success('Onboarding details saved successfully');
      onComplete();
    } catch (error: any) {
      console.error('Failed to save onboarding details:', error);
      toast.error('Failed to save details. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-12 px-4 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <Card className="p-8 border border-border shadow-md rounded-xl bg-surface">
        <div className="space-y-1 mb-8">
          <h2 className="text-2xl font-black text-text-primary tracking-tight">Onboarding Details</h2>
          <p className="text-sm text-text-secondary">
            Please provide your legal entity details. These will be used to pre-populate your Non-Disclosure Agreement (NDA).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Entity Type Selection - System Standard Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              htmlFor="brokerTypeIndividual"
              className={`flex items-center gap-3 py-3 px-4 rounded-xl border cursor-pointer transition-all ${
                type === 'individual'
                  ? 'border-primary bg-primary/10'
                  : 'border-border/50 bg-surface-muted/40 hover:bg-surface-muted/60'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  id="brokerTypeIndividual"
                  checked={type === 'individual'}
                  onChange={() => handleTypeChange('individual')}
                  className="peer h-5 w-5 cursor-pointer appearance-none rounded border border-border transition-all checked:bg-primary checked:border-primary focus:ring-2 focus:ring-primary/20"
                />
                <Check className="absolute h-3.5 w-3.5 pointer-events-none hidden peer-checked:block text-white" />
              </div>
              <User size={16} className="text-text-secondary" />
              <span className="text-sm font-bold text-text-primary select-none">Individual</span>
            </label>

            <label
              htmlFor="brokerTypeCorporate"
              className={`flex items-center gap-3 py-3 px-4 rounded-xl border cursor-pointer transition-all ${
                type === 'company'
                  ? 'border-primary bg-primary/10'
                  : 'border-border/50 bg-surface-muted/40 hover:bg-surface-muted/60'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  id="brokerTypeCorporate"
                  checked={type === 'company'}
                  onChange={() => handleTypeChange('company')}
                  className="peer h-5 w-5 cursor-pointer appearance-none rounded border border-border transition-all checked:bg-primary checked:border-primary focus:ring-2 focus:ring-primary/20"
                />
                <Check className="absolute h-3.5 w-3.5 pointer-events-none hidden peer-checked:block text-white" />
              </div>
              <Building2 size={16} className="text-text-secondary" />
              <span className="text-sm font-bold text-text-primary select-none">Corporate</span>
            </label>
          </div>

          <div className="space-y-4">
            {/* Legal Name */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary mb-1 block">
                {type === 'individual' ? 'Full Legal Name' : 'Company Name'} <span className="text-danger">*</span>
              </label>
              <Input
                required
                placeholder={type === 'company' ? "Enter company name" : "Enter your full legal name"}
                value={formData.legalName}
                onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
              />
            </div>

            {/* Authorised Signatory (Company only) */}
            {type === 'company' && (
              <div className="grid gap-4 animate-in fade-in slide-in-from-left-4 duration-300 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">
                    Authorised Signatory Name <span className="text-danger">*</span>
                  </label>
                  <Input
                    required
                    placeholder="Enter signatory name"
                    value={formData.authorisedSignatory}
                    onChange={(e) => setFormData({ ...formData, authorisedSignatory: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">
                    Registration Country <span className="text-danger">*</span>
                  </label>
                  <Input
                    required
                    placeholder="e.g. England and Wales"
                    value={formData.companyRegistrationCountry}
                    onChange={(e) =>
                      setFormData({ ...formData, companyRegistrationCountry: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">
                    Company Number <span className="text-danger">*</span>
                  </label>
                  <Input
                    required
                    placeholder="Enter company number"
                    value={formData.companyRegistrationNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, companyRegistrationNumber: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            {/* Address */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary mb-1 block">
                {type === 'company' ? 'Registered Office Address' : 'Residential Address'} <span className="text-danger">*</span>
              </label>
              <Textarea
                required
                placeholder="Enter full legal address"
                className="min-h-[100px] resize-none"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              />
            </div>
          </div>

          <div className="flex items-center justify-end pt-4 border-t border-border mt-8">
            <Button
              type="submit"
              disabled={loading}
              className="px-8"
            >
              {loading ? 'Processing...' : 'Proceed to NDA Signature'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
