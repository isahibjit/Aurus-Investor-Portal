import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { 
  ShieldCheck, 
  Users, 
  Briefcase, 
  Search, 
  Settings, 
  ClipboardCheck, 
  TrendingUp, 
  CheckCircle2,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';

interface StaffWelcomeKitProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}

interface WelcomeKitTemplate {
  title: string;
  focus: string;
  iconName: string;
  tasks: string[];
}

const sanitizeWelcomeKitCopy = (value: string) =>
  value
    .replace(/\bstaff member\b/gi, 'team member')
    .replace(/\bstaff\b/gi, 'team')
    .replace(/\bfund compliance\b/gi, 'compliance workflows');

export function StaffWelcomeKit({ open, onOpenChange, onComplete }: StaffWelcomeKitProps) {
  const [step, setStep] = useState(1);
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [template, setTemplate] = useState<WelcomeKitTemplate | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  React.useEffect(() => {
    if (open && user?.role) {
      fetchTemplate();
    }
  }, [open, user?.role]);

  const fetchTemplate = async () => {
    setIsLoading(true);
    try {
      const res = await api.get(`/welcome-kit/templates/${user?.role}`);
      setTemplate(res.data);
    } catch (err) {
      console.error('Failed to fetch welcome kit template:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const IconMap: Record<string, React.ReactNode> = {
    'Search': <Search className="text-primary" />,
    'ClipboardCheck': <ClipboardCheck className="text-secondary" />,
    'TrendingUp': <TrendingUp className="text-success" />,
    'Settings': <Settings className="text-warning" />,
    'Briefcase': <Briefcase className="text-primary" />,
    'Users': <Users className="text-primary" />,
  };

  const handleNext = () => setStep(step + 1);
  
  const handleGetStarted = async () => {
    setIsSubmitting(true);
    try {
      await api.post('/users/me/welcome-kit/acknowledge');
      onComplete();
    } catch (err) {
      console.error('Failed to acknowledge welcome kit:', err);
      onComplete();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading && open) {
     return null; // Or a smaller loading state if preferred
  }

  const roleContent = template || {
    title: 'Team member',
    focus: 'Portal Operations',
    iconName: 'Briefcase',
    tasks: [
      'Manage investor data and documentation.',
      'Coordinate with other team members on the platform.',
      'Maintain strict compliance and security standards.',
    ]
  };
  const displayRoleContent: WelcomeKitTemplate = {
    ...roleContent,
    title: sanitizeWelcomeKitCopy(roleContent.title),
    focus: sanitizeWelcomeKitCopy(roleContent.focus),
    tasks: roleContent.tasks.map(sanitizeWelcomeKitCopy),
  };

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent className="sm:max-w-lg p-0 overflow-hidden border-none shadow-2xl">
        <div className="relative">
          {/* Header/Banner Area */}
          <div className="h-32 bg-gradient-to-br from-primary via-primary-dark to-surface-muted flex items-center justify-center relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <ShieldCheck size={120} />
            </div>
            <div className="z-10 text-center text-white">
              <div className="flex items-center justify-center gap-2 mb-1">
                <Sparkles size={20} className="text-warning" />
                <span className="text-xs font-bold tracking-widest uppercase opacity-80">Welcome Aboard</span>
              </div>
              <h2 className="text-2xl font-bold">Hello, {user?.fullName?.split(' ')[0]}!</h2>
            </div>
          </div>

          <div className="p-8">
            {step === 1 && (
              <div className="space-y-6 animate-in slide-in-from-right duration-300">
                <div className="flex flex-col items-center text-center space-y-4">
                  <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                    <Users size={32} />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xl font-bold text-text-primary">Welcome to the AURUS Team</h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      You've been successfully onboarded to the Aurus portal. This workspace is our central hub for managing investor relations and compliance workflows.
                    </p>
                  </div>
                </div>

                <div className="bg-surface-muted/50 rounded-xl p-5 border border-border">
                  <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-4">Your Security Baseline</h4>
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 size={16} className="text-success mt-0.5" />
                      <p className="text-xs text-text-primary">Two-Factor Authentication is active via Email.</p>
                    </div>
                    <div className="flex items-start gap-3">
                      <CheckCircle2 size={16} className="text-success mt-0.5" />
                      <p className="text-xs text-text-primary">All actions are recorded in the system audit log.</p>
                    </div>
                    <div className="flex items-start gap-3">
                      <CheckCircle2 size={16} className="text-success mt-0.5" />
                      <p className="text-xs text-text-primary">Confidential documents are handled via secure S3 storage.</p>
                    </div>
                  </div>
                </div>

                <Button onClick={handleNext} className="w-full gap-2" size="lg">
                  Next: My Responsibilities
                  <ChevronRight size={18} />
                </Button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6 animate-in slide-in-from-right duration-300">
                <div className="flex items-center gap-4 py-2">
                  <div className="h-14 w-14 rounded-xl bg-surface-muted flex items-center justify-center border border-border">
                    {IconMap[displayRoleContent.iconName] || <Briefcase size={24} className="text-primary" />}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-text-primary">{displayRoleContent.title}</h3>
                    <p className="text-xs font-medium text-primary uppercase tracking-wide">Focus: {displayRoleContent.focus}</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-sm text-text-secondary">Your core responsibilities include:</p>
                  <div className="grid gap-3">
                    {displayRoleContent.tasks.map((task, i) => (
                      <div key={i} className="group p-4 rounded-xl border border-border bg-surface hover:border-primary/50 transition-colors">
                        <div className="flex items-start gap-3">
                          <div className="h-6 w-6 rounded-full bg-primary/5 flex items-center justify-center text-primary text-xs font-bold shrink-0 mt-0.5">
                            {i + 1}
                          </div>
                          <p className="text-sm text-text-primary leading-tight font-medium">{task}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex gap-3">
                  <Button variant="ghost" onClick={() => setStep(1)} className="flex-1">Back</Button>
                  <Button onClick={handleGetStarted} className="flex-[2]" disabled={isSubmitting}>
                    {isSubmitting ? 'Finalizing...' : 'Get Started'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
