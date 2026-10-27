import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Building2, Check, User } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { normalizeEmailForSubmit, normalizeEmailInput } from '../../lib/email';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/Select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/Dialog';

const createInvestorSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(100, 'Full name must be 100 characters or fewer.')
    .refine((value) => /[a-zA-Z]/.test(value), 'Full name must include letters.'),
  email: z
    .string()
    .trim()
    .min(1, 'Email is required.')
    .email('Please enter a valid email address.')
    .max(254, 'Email address is too long.'),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required.')
    .max(30, 'Phone number must be 30 characters or fewer.')
    .refine((value) => /\d/.test(value), 'Phone number must include at least one digit.'),
  investmentVehicle: z.enum(['INDIVIDUAL', 'CORPORATE']).default('INDIVIDUAL'),
  totalInvestment: z.string().optional(),
  currency: z.enum(['GBP', 'USD', 'EUR']).default('GBP'),
  solicitorFeeAmountPounds: z
    .string()
    .trim()
    .optional()
    .refine((value) => {
      if (!value) return true;
      const amount = Number(value);
      return Number.isFinite(amount) && amount > 0;
    }, 'Solicitor fee must be greater than zero.'),
  investorName: z.string().optional(),
  addressLine1: z.string().optional(),
  addressLine2: z.string().optional(),
  city: z.string().optional(),
  postcode: z.string().optional(),
  country: z.string().optional(),
  taxResidency: z.string().optional(),
  companyName: z.string().optional(),
  companyTaxResidency: z.string().optional(),
  uboName: z.string().optional(),
  uboTaxResidency: z.string().optional(),
  directorName: z.string().optional(),
});

type CreateInvestorForm = z.infer<typeof createInvestorSchema>;

type SolicitorOption = {
  id: string;
  email: string;
  fullName?: string;
};

type EditableInvestor = {
  id: string;
  fullName: string;
  phone?: string | null;
  assignedSolicitorId?: string | null;
  solicitorFeeAmountPence?: number | null;
  solicitorFeeCurrency?: string | null;
  user?: { email?: string | null } | null;
  metadata?: Record<string, unknown> | null;
};

type CreateInvestorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  solicitors?: SolicitorOption[];
  mode?: 'create' | 'edit';
  investor?: EditableInvestor | null;
};

function getEmptyForm(): CreateInvestorForm {
  return {
    fullName: '',
    email: '',
    phone: '',
    investmentVehicle: 'INDIVIDUAL',
    totalInvestment: '',
    currency: 'GBP',
    solicitorFeeAmountPounds: '',
    investorName: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    postcode: '',
    country: '',
    taxResidency: '',
    companyName: '',
    companyTaxResidency: '',
    uboName: '',
    uboTaxResidency: '',
    directorName: '',
  };
}

function getInitialForm(investor?: EditableInvestor | null): CreateInvestorForm {
  if (!investor) {
    return getEmptyForm();
  }

  const metadata = (investor.metadata || {}) as Record<string, unknown>;
  const investmentVehicle =
    metadata.investmentVehicle === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';

  return {
    fullName: investor.fullName || '',
    email: String(investor.user?.email || ''),
    phone: investor.phone || '',
    investmentVehicle,
    totalInvestment: String(metadata.totalInvestment || ''),
    currency: metadata.currency === 'USD' || metadata.currency === 'EUR' ? (metadata.currency as 'USD' | 'EUR') : 'GBP',
    solicitorFeeAmountPounds: investor.solicitorFeeAmountPence
      ? (investor.solicitorFeeAmountPence / 100).toFixed(2)
      : '',
    investorName: String(metadata.investorName || ''),
    addressLine1: String(metadata.addressLine1 || ''),
    addressLine2: String(metadata.addressLine2 || ''),
    city: String(metadata.city || ''),
    postcode: String(metadata.postcode || ''),
    country: String(metadata.country || ''),
    taxResidency: String(metadata.taxResidency || metadata.taxResidence || ''),
    companyName: String(metadata.companyName || ''),
    companyTaxResidency: String(metadata.companyTaxResidency || ''),
    uboName: String(metadata.uboName || ''),
    uboTaxResidency: String(metadata.uboTaxResidency || ''),
    directorName: String(metadata.directorName || ''),
  };
}

function getInitialAssignedSolicitorId(
  investor: EditableInvestor | null | undefined,
  solicitors: SolicitorOption[],
  isEditMode: boolean,
) {
  if (investor?.assignedSolicitorId) {
    return investor.assignedSolicitorId;
  }

  if (!isEditMode && solicitors.length > 0) {
    return solicitors[0].id;
  }

  return 'UNASSIGNED';
}

export default function CreateInvestorDialog({
  open,
  onOpenChange,
  solicitors = [],
  mode = 'create',
  investor = null,
}: CreateInvestorDialogProps) {
  const queryClient = useQueryClient();
  const isEditMode = mode === 'edit';
  
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<CreateInvestorForm>(getInitialForm(investor));
  const [assignedSolicitorId, setAssignedSolicitorId] = useState<string>(
    getInitialAssignedSolicitorId(investor, solicitors, isEditMode),
  );
  const [assignedSolicitorError, setAssignedSolicitorError] = useState('');
  const { data: solicitorFeeDefault } = useQuery({
    queryKey: ['platform-settings', 'solicitor-fee-default'],
    queryFn: async () => {
      const res = await api.get('/platform-settings/solicitor-fee-default');
      return res.data as { amountPence: number; currency: string };
    },
    enabled: open && !isEditMode,
    staleTime: 1000 * 60 * 5,
  });

  // Ensure create mode always lands on the first available solicitor.
  useEffect(() => {
    if (!isEditMode && solicitors.length > 0 && assignedSolicitorId === 'UNASSIGNED') {
      setAssignedSolicitorId(solicitors[0].id);
    }
  }, [solicitors, assignedSolicitorId, isEditMode]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setForm(getInitialForm(investor));
    setAssignedSolicitorId(
      getInitialAssignedSolicitorId(investor, solicitors, isEditMode),
    );
    setFieldErrors({});
    setAssignedSolicitorError('');
    setStep(1);
  }, [open, investor, solicitors, isEditMode]);

  useEffect(() => {
    if (!open || isEditMode || !solicitorFeeDefault?.amountPence) {
      return;
    }

    setForm((prev) => {
      if (prev.solicitorFeeAmountPounds) {
        return prev;
      }

      return {
        ...prev,
        solicitorFeeAmountPounds: (solicitorFeeDefault.amountPence / 100).toFixed(2),
      };
    });
  }, [open, isEditMode, solicitorFeeDefault]);

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof CreateInvestorForm, string>>>({});

  const createInvestorMutation = useMutation({
    mutationFn: async (payload: FormData) => {
      const res = await api.post('/investors', payload);
      return res.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['investors'] });
      onOpenChange(false);
      resetForm();
      toast.success('Investor account created. Invitation email has been sent to the investor.');
    },
    onError: (err: any) => {
      toast.error(
        err?.response?.data?.message
          ? `Unable to create investor. ${err.response.data.message}`
          : 'Unable to create investor. Failed to create investor account.'
      );
    },
  });

  const updateInvestorMutation = useMutation({
    mutationFn: async (payload: Record<string, string>) => {
      if (!investor?.id) {
        throw new Error('Investor id is required for editing.');
      }

      const res = await api.patch(`/investors/${investor.id}`, payload);
      return res.data as { invitationResent?: boolean };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['investors'] });
      onOpenChange(false);
      resetForm();
      toast.success(
        result?.invitationResent
          ? 'Investor details updated. A fresh invitation email has been sent.'
          : 'Investor details updated.',
      );
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message || 'Unable to update investor details.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const resetForm = () => {
    setForm(getInitialForm(isEditMode ? investor : null));
    setAssignedSolicitorId(
      getInitialAssignedSolicitorId(
        isEditMode ? investor : null,
        solicitors,
        isEditMode,
      ),
    );
    setFieldErrors({});
    setAssignedSolicitorError('');
    setStep(1);
  };

  const validateStep1 = () => {
    const step1Schema = createInvestorSchema.pick({ fullName: true, email: true, phone: true });
    const parsed = step1Schema.safeParse({
      fullName: form.fullName,
      email: normalizeEmailForSubmit(form.email),
      phone: form.phone,
    });

    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const errors: Partial<Record<keyof CreateInvestorForm, string>> = {};
      Object.keys(flattened).forEach((key) => {
        errors[key as keyof CreateInvestorForm] = (flattened as any)[key]?.[0];
      });
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      return false;
    }

    if (!isEditMode && assignedSolicitorId === 'UNASSIGNED') {
      setAssignedSolicitorError(
        solicitors.length === 0
          ? 'At least one solicitor must exist before creating an investor.'
          : 'Assigned solicitor is required.',
      );
      return false;
    }
    
    setFieldErrors({});
    setAssignedSolicitorError('');
    return true;
  };

  const handleNext = (e?: React.MouseEvent | React.FormEvent) => {
    e?.preventDefault();
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleBack = () => {
    setStep(1);
  };

  const handleInvestmentVehicleChange = (investmentVehicle: 'INDIVIDUAL' | 'CORPORATE') => {
    setForm((prev) => ({
      ...prev,
      investmentVehicle,
      investorName: investmentVehicle === 'INDIVIDUAL' ? prev.investorName : '',
      taxResidency: investmentVehicle === 'INDIVIDUAL' ? prev.taxResidency : '',
      companyName: investmentVehicle === 'CORPORATE' ? prev.companyName : '',
      companyTaxResidency: investmentVehicle === 'CORPORATE' ? prev.companyTaxResidency : '',
      uboName: investmentVehicle === 'CORPORATE' ? prev.uboName : '',
      uboTaxResidency: investmentVehicle === 'CORPORATE' ? prev.uboTaxResidency : '',
      directorName: investmentVehicle === 'CORPORATE' ? prev.directorName : '',
    }));
  };

  const handleCreateInvestor = (e: React.FormEvent) => {
    e.preventDefault();

    if (step === 1) {
      handleNext(e);
      return;
    }

    // Final validation of everything
    const parsed = createInvestorSchema.safeParse({
      ...form,
      email: normalizeEmailForSubmit(form.email),
    });

    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const errors: Partial<Record<keyof CreateInvestorForm, string>> = {};
      Object.keys(flattened).forEach((key) => {
        errors[key as keyof CreateInvestorForm] = (flattened as any)[key]?.[0];
      });
      setFieldErrors(errors);
      toast.error('Validation failed. Please fix the highlighted fields.');
      return;
    }

    if (isEditMode) {
      updateInvestorMutation.mutate({
        email: parsed.data.email,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        assignedSolicitorId,
        investmentVehicle: parsed.data.investmentVehicle,
        totalInvestment: parsed.data.totalInvestment || '',
        currency: parsed.data.currency,
        solicitorFeeAmountPounds: parsed.data.solicitorFeeAmountPounds || '',
        solicitorFeeCurrency: 'gbp',
        addressLine1: parsed.data.addressLine1 || '',
        addressLine2: parsed.data.addressLine2 || '',
        city: parsed.data.city || '',
        postcode: parsed.data.postcode || '',
        country: parsed.data.country || '',
        investorName:
          parsed.data.investmentVehicle === 'INDIVIDUAL'
            ? parsed.data.investorName || ''
            : '',
        taxResidency:
          parsed.data.investmentVehicle === 'INDIVIDUAL'
            ? parsed.data.taxResidency || ''
            : '',
        companyName:
          parsed.data.investmentVehicle === 'CORPORATE'
            ? parsed.data.companyName || ''
            : '',
        companyTaxResidency:
          parsed.data.investmentVehicle === 'CORPORATE'
            ? parsed.data.companyTaxResidency || ''
            : '',
        uboName:
          parsed.data.investmentVehicle === 'CORPORATE'
            ? parsed.data.uboName || ''
            : '',
        uboTaxResidency:
          parsed.data.investmentVehicle === 'CORPORATE'
            ? parsed.data.uboTaxResidency || ''
            : '',
        directorName:
          parsed.data.investmentVehicle === 'CORPORATE'
            ? parsed.data.directorName || ''
            : '',
      });
      return;
    }

    if (assignedSolicitorId === 'UNASSIGNED') {
      setAssignedSolicitorError(
        solicitors.length === 0
          ? 'At least one solicitor must exist before creating an investor.'
          : 'Assigned solicitor is required.',
      );
      toast.error('Please assign a solicitor before creating the investor.');
      return;
    }

    const formData = new FormData();
    formData.append('email', parsed.data.email);
    formData.append('fullName', parsed.data.fullName);
    formData.append('phone', parsed.data.phone);
    formData.append('assignedSolicitorId', assignedSolicitorId);
    if (parsed.data.investmentVehicle) formData.append('investmentVehicle', parsed.data.investmentVehicle);
    if (parsed.data.totalInvestment) formData.append('totalInvestment', parsed.data.totalInvestment);
    formData.append('currency', parsed.data.currency);
    if (parsed.data.solicitorFeeAmountPounds) {
      formData.append('solicitorFeeAmountPounds', parsed.data.solicitorFeeAmountPounds);
      formData.append('solicitorFeeCurrency', 'gbp');
    }
    
    // Common address fields
    if (parsed.data.addressLine1) formData.append('addressLine1', parsed.data.addressLine1);
    if (parsed.data.addressLine2) formData.append('addressLine2', parsed.data.addressLine2);
    if (parsed.data.city) formData.append('city', parsed.data.city);
    if (parsed.data.postcode) formData.append('postcode', parsed.data.postcode);
    if (parsed.data.country) formData.append('country', parsed.data.country);

    if (parsed.data.investmentVehicle === 'INDIVIDUAL') {
      if (parsed.data.investorName) formData.append('investorName', parsed.data.investorName);
      if (parsed.data.taxResidency) formData.append('taxResidency', parsed.data.taxResidency);
    } else {
      if (parsed.data.companyName) formData.append('companyName', parsed.data.companyName);
      if (parsed.data.companyTaxResidency) formData.append('companyTaxResidency', parsed.data.companyTaxResidency);
      if (parsed.data.uboName) formData.append('uboName', parsed.data.uboName);
      if (parsed.data.uboTaxResidency) formData.append('uboTaxResidency', parsed.data.uboTaxResidency);
      if (parsed.data.directorName) formData.append('directorName', parsed.data.directorName);
    }

    createInvestorMutation.mutate(formData);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) {
          resetForm();
        }
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[95vh] overflow-y-auto w-full max-w-[95vw] sm:w-full perfect-scrollbar">
        <DialogHeader>
          <DialogTitle>
            {step === 1
              ? isEditMode
                ? 'Edit Investor Account'
                : 'Create Investor Account'
              : 'Profile & Contact Details'}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? isEditMode
                ? 'Update the essential details for this investor.'
                : 'Enter the essential details for the new investor.'
              : isEditMode
                ? 'Update profile information for this investor.'
                : 'Add profile information to complete the account setup.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreateInvestor} className="w-full space-y-6">
          
          {step === 1 && (
            <div className="space-y-4 animate-in fade-in slide-in-from-left-4 duration-300">
              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block">Full Name</label>
                <Input
                  value={form.fullName}
                  onChange={(e) => {
                    const value = e.target.value;
                    setForm((prev) => ({ ...prev, fullName: value }));
                    if (fieldErrors.fullName) {
                      setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                    }
                  }}
                  placeholder="John Investor"
                  required
                  autoFocus
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  className={fieldErrors.fullName ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}
                />
                {fieldErrors.fullName && <p className="text-xs font-medium text-danger">{fieldErrors.fullName}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block">
                  Email <span className="text-danger">*</span>
                </label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => {
                    const value = normalizeEmailInput(e.target.value);
                    setForm((prev) => ({ ...prev, email: value }));
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="john@company.com"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={fieldErrors.email ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}
                />
                {fieldErrors.email && <p className="text-xs font-medium text-danger">{fieldErrors.email}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block">
                  Phone Number <span className="text-danger">*</span>
                </label>
                <PhoneInput
                  value={form.phone}
                  onChange={(value) => {
                    setForm((prev) => ({ ...prev, phone: value }));
                    if (fieldErrors.phone) {
                      setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  placeholder="7700 900000"
                  required
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={fieldErrors.phone ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}
                />
                {fieldErrors.phone && <p className="text-xs font-medium text-danger">{fieldErrors.phone}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block">
                  Assign Solicitor <span className="text-danger">*</span>
                </label>
                <Select
                  value={assignedSolicitorId}
                  onValueChange={(value) => {
                    setAssignedSolicitorId(value);
                    if (assignedSolicitorError) {
                      setAssignedSolicitorError('');
                    }
                  }}
                >
                  <SelectTrigger className={assignedSolicitorError ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}>
                    <SelectValue placeholder="Select solicitor" />
                  </SelectTrigger>
                  <SelectContent>
                    {isEditMode ? (
                      <SelectItem value="UNASSIGNED">No solicitor assigned</SelectItem>
                    ) : null}
                    {solicitors.map((solicitor) => (
                      <SelectItem key={solicitor.id} value={solicitor.id}>
                        {solicitor.fullName || solicitor.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {assignedSolicitorError ? (
                  <p className="text-xs font-medium text-danger">{assignedSolicitorError}</p>
                ) : !isEditMode && solicitors.length === 0 ? (
                  <p className="text-xs font-medium text-danger">
                    No solicitors are available. Create or activate a solicitor before inviting an investor.
                  </p>
                ) : null}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-primary/5 p-4 rounded-xl border border-primary/10">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">Total Amount of Investment</label>
                  <Input
                    type="number"
                    min="0"
                    value={form.totalInvestment}
                    onChange={(e) => setForm((prev) => ({ ...prev, totalInvestment: e.target.value }))}
                    placeholder="e.g. 50000"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">Currency</label>
                  <Select 
                    value={form.currency} 
                    onValueChange={(val) => setForm(prev => ({ ...prev, currency: val as 'GBP' | 'USD' | 'EUR' }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select currency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GBP">GBP (£)</SelectItem>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="EUR">EUR (€)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">Solicitor fee</label>
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.solicitorFeeAmountPounds}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, solicitorFeeAmountPounds: e.target.value }));
                      if (fieldErrors.solicitorFeeAmountPounds) {
                        setFieldErrors((prev) => ({ ...prev, solicitorFeeAmountPounds: undefined }));
                      }
                    }}
                    placeholder="600.00"
                    aria-invalid={Boolean(fieldErrors.solicitorFeeAmountPounds)}
                    className={fieldErrors.solicitorFeeAmountPounds ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}
                  />
                  {fieldErrors.solicitorFeeAmountPounds && (
                    <p className="text-xs font-medium text-danger">{fieldErrors.solicitorFeeAmountPounds}</p>
                  )}
                </div>
              </div>

              <label className="text-sm font-bold text-text-primary block border-b border-border pb-2 pt-1">
                Add Investment Vehicle
              </label>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  htmlFor="investmentVehicleIndividual"
                  className={`flex items-center gap-3 py-3 px-4 rounded-xl border cursor-pointer transition-all ${
                    form.investmentVehicle === 'INDIVIDUAL'
                      ? 'border-primary bg-primary/10'
                      : 'border-border/50 bg-surface-muted/40 hover:bg-surface-muted/60'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    <input
                      type="checkbox"
                      id="investmentVehicleIndividual"
                      checked={form.investmentVehicle === 'INDIVIDUAL'}
                      onChange={() => handleInvestmentVehicleChange('INDIVIDUAL')}
                      className="peer h-5 w-5 cursor-pointer appearance-none rounded border border-border transition-all checked:bg-primary checked:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <Check className="absolute h-3.5 w-3.5 pointer-events-none hidden peer-checked:block text-white" />
                  </div>
                  <User size={16} className="text-text-secondary" />
                  <span className="text-sm font-bold text-text-primary select-none">Individual</span>
                </label>

                <label
                  htmlFor="investmentVehicleCorporate"
                  className={`flex items-center gap-3 py-3 px-4 rounded-xl border cursor-pointer transition-all ${
                    form.investmentVehicle === 'CORPORATE'
                      ? 'border-primary bg-primary/10'
                      : 'border-border/50 bg-surface-muted/40 hover:bg-surface-muted/60'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    <input
                      type="checkbox"
                      id="investmentVehicleCorporate"
                      checked={form.investmentVehicle === 'CORPORATE'}
                      onChange={() => handleInvestmentVehicleChange('CORPORATE')}
                      className="peer h-5 w-5 cursor-pointer appearance-none rounded border border-border transition-all checked:bg-primary checked:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <Check className="absolute h-3.5 w-3.5 pointer-events-none hidden peer-checked:block text-white" />
                  </div>
                  <Building2 size={16} className="text-text-secondary" />
                  <span className="text-sm font-bold text-text-primary select-none">Corporate</span>
                </label>
              </div>

              <div className="space-y-4 bg-surface-muted/30 p-4 rounded-lg border border-border pb-5">

                {form.investmentVehicle === 'INDIVIDUAL' ? (
                  <div className="space-y-4 animate-in fade-in duration-300">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Investor Name</label>
                      <Input
                        value={form.investorName}
                        onChange={(e) => setForm((prev) => ({ ...prev, investorName: e.target.value }))}
                        placeholder="John Doe"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Tax Residency</label>
                      <Input
                        value={form.taxResidency}
                        onChange={(e) => setForm((prev) => ({ ...prev, taxResidency: e.target.value }))}
                        placeholder="e.g. United Kingdom"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 animate-in fade-in duration-300">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Company Name</label>
                      <Input
                        value={form.companyName}
                        onChange={(e) => setForm((prev) => ({ ...prev, companyName: e.target.value }))}
                        placeholder="Acme Corp Ltd"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Director / Authorised Signatory Name</label>
                      <Input
                        value={form.directorName}
                        onChange={(e) => setForm((prev) => ({ ...prev, directorName: e.target.value }))}
                        placeholder="e.g. Jane Smith"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Company Tax Residency</label>
                      <Input
                        value={form.companyTaxResidency}
                        onChange={(e) => setForm((prev) => ({ ...prev, companyTaxResidency: e.target.value }))}
                        placeholder="e.g. United States"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">UBO Name</label>
                      <Input
                        value={form.uboName}
                        onChange={(e) => setForm((prev) => ({ ...prev, uboName: e.target.value }))}
                        placeholder="Ultimate Beneficial Owner Name"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">UBO Tax Residency</label>
                      <Input
                        value={form.uboTaxResidency}
                        onChange={(e) => setForm((prev) => ({ ...prev, uboTaxResidency: e.target.value }))}
                        placeholder="e.g. United Kingdom"
                      />
                    </div>
                  </div>
                )}

                {/* Common Address Fields */}
                <div className="space-y-4 pt-4 border-t border-border mt-2">
                  <label className="text-xs font-bold text-text-secondary block">Address Details</label>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-text-primary mb-1 block">Address Line 1</label>
                    <Input
                      value={form.addressLine1}
                      onChange={(e) => setForm((prev) => ({ ...prev, addressLine1: e.target.value }))}
                      placeholder="e.g. 1 High Street"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-text-primary mb-1 block">Address Line 2 (Optional)</label>
                    <Input
                      value={form.addressLine2}
                      onChange={(e) => setForm((prev) => ({ ...prev, addressLine2: e.target.value }))}
                      placeholder="e.g. Shoreditch"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">City</label>
                      <Input
                        value={form.city}
                        onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                        placeholder="London"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Postcode</label>
                      <Input
                        value={form.postcode}
                        onChange={(e) => setForm((prev) => ({ ...prev, postcode: e.target.value }))}
                        placeholder="E1 6AN"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Country</label>
                      <Input
                        value={form.country}
                        onChange={(e) => setForm((prev) => ({ ...prev, country: e.target.value }))}
                        placeholder="United Kingdom"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-border">
            {step === 1 ? (
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={handleBack}>
                Back
              </Button>
            )}

            {step === 1 ? (
              <Button key="next-step-btn" type="button" onClick={handleNext}>
                Next Step
              </Button>
            ) : (
              <Button
                key="submit-btn"
                type="submit"
                disabled={createInvestorMutation.isPending || updateInvestorMutation.isPending}
              >
                {isEditMode
                  ? updateInvestorMutation.isPending
                    ? 'Saving Changes...'
                    : 'Save Changes'
                  : createInvestorMutation.isPending
                    ? 'Creating Account...'
                    : 'Create Investor'}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
