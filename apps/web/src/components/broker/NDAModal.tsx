import React, { useCallback, useState } from 'react';
import { ShieldCheck, Lock } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogFooter } from '../ui/Dialog';
import { Button } from '../ui/Button';
import api from '../../lib/api';
import toast from 'react-hot-toast';

interface NDAModalProps {
  isOpen: boolean;
  onAccept: () => void;
}

export function NDAModal({ isOpen, onAccept }: NDAModalProps) {
  const [isAccepting, setIsAccepting] = useState(false);
  const [isOpeningSignature, setIsOpeningSignature] = useState(false);
  const [isSigning, setIsSigning] = useState(() => {
    return sessionStorage.getItem('broker_nda_is_signing') === 'true';
  });

  const handleVerify = useCallback(async (silent = false) => {
    if (!silent) setIsAccepting(true);
    try {
      const response = await api.post('/users/me/nda/verify');
      if (response.data.success) {
        if (!silent) toast.success('Signature verified!');
        sessionStorage.removeItem('broker_nda_is_signing');
        setIsOpeningSignature(false);
        onAccept();
        return true;
      }

      if (response.data.missingEnvelope) {
        sessionStorage.removeItem('broker_nda_is_signing');
        setIsSigning(false);
        setIsOpeningSignature(false);
        if (!silent) {
          toast('No active Zoho Sign link was found. Please generate a new signing link.');
        }
        return false;
      }

      if (!silent) {
        toast.error('Signature not yet completed in Zoho Sign.');
      }
    } catch (err: any) {
      if (!silent) toast.error('Failed to verify signature status.');
    } finally {
      if (!silent) setIsAccepting(false);
    }
    return false;
  }, [onAccept]);

  // Initial check on mount if signing was in progress
  React.useEffect(() => {
    if (isSigning && isOpen) {
      handleVerify(true);
    }
  }, [handleVerify, isOpen, isSigning]);

  // Auto-verify when window regains focus
  React.useEffect(() => {
    const onFocus = () => {
      if (isSigning && isOpen) {
        handleVerify(true);
      }
    };

    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [handleVerify, isOpen, isSigning]);

  const handleSign = async (isRetry = false) => {
    setIsAccepting(true);
    try {
      const response = await api.post('/users/me/nda/signature');
      const { signingUrl } = response.data;
      
      if (signingUrl) {
        sessionStorage.setItem('broker_nda_is_signing', 'true');
        setIsSigning(true);
        setIsOpeningSignature(true);
        window.location.assign(signingUrl);
        if (!isRetry) {
          toast.success('Redirecting you to Zoho Sign.');
        }
      } else {
        setIsOpeningSignature(false);
        throw new Error('No signing URL returned');
      }
    } catch (err: any) {
      setIsOpeningSignature(false);
      toast.error(err.response?.data?.message || 'Failed to initiate signature.');
    } finally {
      setIsAccepting(false);
    }
  };

  return (
    <Dialog open={isOpen}>
      <DialogContent className="sm:max-w-[640px] flex flex-col p-0 overflow-hidden border-border/40 shadow-2xl bg-background rounded-2xl">
        <div className="relative shrink-0 overflow-hidden border-b border-border bg-surface px-6 py-6 sm:px-8">
           <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                 <Lock size={22} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                 <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 text-xs font-semibold text-text-secondary">
                    <ShieldCheck size={14} className="text-primary" aria-hidden="true" />
                    Broker compliance
                 </div>
                 <div className="space-y-2">
                    <DialogTitle className="text-2xl font-bold leading-tight tracking-tight text-text-primary sm:text-3xl">
                       Non-Disclosure Agreement
                    </DialogTitle>
                    <p className="max-w-xl text-sm font-medium leading-6 text-text-secondary">
                       Sign the agreement in Zoho to access broker documents.
                    </p>
                 </div>
              </div>
           </div>
        </div>

        <DialogFooter className="p-6 bg-surface sm:justify-end items-center gap-3 shrink-0">
          {isSigning ? (
            <div className="flex items-center gap-3">
               <p className="text-[10px] font-bold text-text-secondary italic">
                 Signature pending...
               </p>
               <Button 
                 onClick={() => handleSign(true)}
                 disabled={isAccepting || isOpeningSignature}
                 variant="ghost"
                 size="sm"
                 className="h-10 px-4 font-bold uppercase tracking-wider text-[10px]"
               >
                 {isAccepting || isOpeningSignature ? 'Opening...' : 'Generate New Link'}
               </Button>
               <Button 
                 onClick={() => handleVerify(false)}
                 disabled={isAccepting}
                 variant="outline"
                 size="sm"
                 className="h-10 px-6 font-bold uppercase tracking-wider text-[10px]"
               >
                 Verify Now
               </Button>
            </div>
          ) : (
            <Button 
              onClick={() => handleSign()} 
              disabled={isAccepting || isOpeningSignature}
              size="lg"
              className="min-w-[180px] h-12 font-semibold"
            >
               {isAccepting || isOpeningSignature ? (
                 <div className="flex items-center gap-2">
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Opening
                 </div>
               ) : (
                 <span>Sign via Zoho</span>
               )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
