import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../../components/layout/PageHeader';
import { JourneyPhaseContainer } from '../../components/onboarding/JourneyPhaseContainer';
import { JourneyStepRow } from '../../components/onboarding/JourneyStepRow';
import { JourneyProgressHeader } from '../../components/onboarding/JourneyProgressHeader';
import { Card } from '../../components/ui/Card';
import { useAuth } from '../../contexts/AuthContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api, { buildApiUrl } from '../../lib/api';
import { AlertTriangle, CheckCircle2, ExternalLink, Eye, FileText, Files, ShieldCheck, Clock, AlertCircle, ArrowRight, Info, Globe, Download, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { cn } from '../../lib/utils';
import { getInvestorOnboardingDisplayStatus } from '../../lib/investorOnboarding';
import {
  encryptAttachmentBinary,
  encryptPayloadForRecipients,
  getUserPublicKey,
  type RecipientKey,
} from '../../lib/e2ee';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '../../components/ui/Tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';

type OnboardingStep = {
  key: string;
  label: string;
  description: string;
  whoActs: string;
  checklist: string[];
  ctaLabel: string;
};

type PaymentModalMode = 'WITH_RECEIPT' | 'MESSAGE_ONLY';
type ThreadKeyBundleEntry = {
  userId: string;
  email: string;
  role: string;
  hasKey: boolean;
  algorithm?: string | null;
  publicKey?: string | null;
};
type PaymentMessagePayload =
  | {
      kind: 'TEXT';
      text: string;
    }
  | {
      kind: 'ATTACHMENT';
      caption?: string | null;
      attachment: {
        documentId: string;
        originalFileName: string;
        originalMimeType: string;
        originalSizeBytes: string;
        fileKey: string;
        fileNonce: string;
      };
    };

type PaymentNotifyResponse = {
  message: string;
  recipientType?: 'SOLICITOR' | 'ADMIN';
  solicitorId?: string | null;
  adminNotifiedCount?: number;
  notifiedAt?: string;
};

type SolicitorReminderResponse = {
  message: string;
  reminderCount: number;
  reminderLimit: number;
  remainingReminders: number;
  remindedAt?: string;
};

type EnvelopeSyncResponse = {
  envelopeId: string;
  status: string;
  investorStatus?: string;
};

type SolicitorFeePaymentResponse = {
  amountPence: number;
  currency: string;
  payment?: {
    id: string;
    status: string;
    provider: string;
    paidAt?: string | null;
  } | null;
};

type SolicitorFeeInvoiceResponse = {
  available: boolean;
  paymentId?: string;
  provider?: string;
  invoiceId?: string | null;
  invoiceStatus?: string | null;
  invoicePaid?: boolean | null;
  invoiceAmountRemaining?: number | null;
  invoicePdfUrl?: string | null;
  hostedInvoiceUrl?: string | null;
  receiptUrl?: string | null;
  url?: string | null;
  fileName?: string;
  amountPence?: number;
  currency?: string;
  paidAt?: string | null;
  reason?: string | null;
};

const PAYMENT_THREAD_SUBJECT = 'Payment Verification';

const formatMoney = (amountPence?: number | null, currency = 'gbp') =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format((Number(amountPence || 0) || 0) / 100);

const hasPaidInvoicePdf = (invoice?: SolicitorFeeInvoiceResponse | null) =>
  Boolean(
    invoice?.invoicePdfUrl || invoice?.url?.toLowerCase().includes('.pdf'),
  ) &&
  (invoice?.invoicePaid === true || invoice?.invoiceAmountRemaining === 0);

export default function InvestorOnboardingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isLoading, refreshUser, isMessagingKeyReady } = useAuth();
  const activeStatus = user?.investorProfile?.status || 'ONBOARDING_INITIATED';
  const investorUniqueId = user?.investorProfile?.id?.split('-')[0] || '-';
  const solicitorBankDetails = user?.investorProfile?.assignedSolicitor?.bankDetails;
  const displayStatus = getInvestorOnboardingDisplayStatus(activeStatus);
  const [isSyncingAfterSigning, setIsSyncingAfterSigning] = useState(false);
  const [isEngagementSyncPending, setIsEngagementSyncPending] = useState(false);
  const [isSubscriptionSyncPending, setIsSubscriptionSyncPending] = useState(false);
  const [isOpeningSignature, setIsOpeningSignature] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSolicitorFeeInvoiceOpen, setIsSolicitorFeeInvoiceOpen] = useState(false);
  const [solicitorFeeInvoicePreviewUrl, setSolicitorFeeInvoicePreviewUrl] = useState<string | null>(null);
  const [isLoadingSolicitorFeeInvoicePreview, setIsLoadingSolicitorFeeInvoicePreview] = useState(false);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const [isAwaitingActionModalOpen, setIsAwaitingActionModalOpen] = useState(false);
  const [kycReviewIndex, setKycReviewIndex] = useState(0);
  const [paymentModalMode, setPaymentModalMode] = useState<PaymentModalMode>('WITH_RECEIPT');
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentReceipt, setPaymentReceipt] = useState<File | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<any>(null);
  const signingSyncAttempts = useRef(0);
  const isSyncRequestInFlight = useRef(false);
  const paymentReceiptInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedStepInfo, setSelectedStepInfo] = useState<{
    title: string;
    description: string;
    owner: string;
    expectedTime: string;
    requirements?: string;
    paymentDetails?: Array<{ label: string; value: string }>;
  } | null>(null);

  const { data: kycFiles = [] } = useQuery({
    queryKey: ['documents', 'KYC_DOCUMENTS', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const res = await api.get('documents', {
        params: {
          folderKey: 'KYC_DOCUMENTS',
          investorId: user?.investorProfile?.id,
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const { data: shareCertFiles = [] } = useQuery({
    queryKey: ['documents', 'SHARE_CERTIFICATE', user?.id],
    enabled: !!user?.id && activeStatus === 'COMPLETED',
    queryFn: async () => {
      const res = await api.get('documents', {
        params: {
          folderKey: 'SHARE_CERTIFICATE',
          investorId: user?.investorProfile?.id,
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });
  
  const shareCertificate = shareCertFiles[0];
  const [isShareCertModalOpen, setIsShareCertModalOpen] = useState(false);

  const { data: subscriptionDocs = [] } = useQuery({
    queryKey: ['documents', 'SUBSCRIPTION_DOCUMENTS', user?.id],
    enabled:
      !!user?.id &&
      [
        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
        'SOLICITOR_FUNDS_RECEIVED',
        'SOLICITOR_FUNDS_TRANSFERRED',
        'ADMIN_FUNDS_CONFIRMED',
        'COMPLETED',
      ].includes(activeStatus),
    queryFn: async () => {
      const res = await api.get('documents', {
        params: {
          folderKey: 'SUBSCRIPTION_DOCUMENTS',
          investorId: user?.investorProfile?.id,
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const latestPaymentProof = useMemo(() => {
    return subscriptionDocs
      .filter((doc: any) => doc.docType === 'PAYMENT_PROOF')
      .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  }, [subscriptionDocs]);

  const { data: shareCertificateUrl, isLoading: isLoadingShareCertUrl } = useQuery({
    queryKey: ['document-url', shareCertificate?.id],
    enabled: !!shareCertificate?.id && isShareCertModalOpen,
    queryFn: async () => {
      const res = await api.get(`documents/${shareCertificate.id}/download-url`);
      return res.data?.url as string;
    },
  });

  const kycDocCount = kycFiles.length;

  const { mutate: submitKyc, isPending: isSubmittingKyc } = useMutation({
    mutationFn: async () => {
      await api.post('investors/me/kyc/submit');
    },
    onSuccess: () => {
      toast.success('KYC documents submitted for review.');
      setIsKycModalOpen(false);
      refreshUser();
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Failed to submit KYC documents.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const res = await api.get(`documents/${documentId}/download-url`);
      return res.data?.url as string;
    },
    onSuccess: (url) => {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to open document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const { data: currentKycUrl, isLoading: isLoadingKycUrl } = useQuery({
    queryKey: ['document-url', kycFiles[kycReviewIndex]?.id],
    enabled: !!kycFiles[kycReviewIndex]?.id && isKycModalOpen,
    queryFn: async () => {
      const res = await api.get(`documents/${kycFiles[kycReviewIndex].id}/download-url`);
      return res.data?.url as string;
    },
  });

  const { mutate: startSigning, isPending: isLaunching } = useMutation({
    mutationFn: async () => {
      const res = await api.post('investors/me/engagement/envelope');
      return res.data;
    },
    onSuccess: (data) => {
      if (data.signingUrl) {
        setIsOpeningSignature(true);
        window.location.assign(data.signingUrl);
        return;
      }
      setIsOpeningSignature(false);
      toast.error('Unable to open Zoho Sign right now.');
    },
    onError: (error: any) => {
      setIsOpeningSignature(false);
      const message = error?.response?.data?.message || 'Unable to launch engagement signing right now.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const { mutate: startSubscriptionSigning, isPending: isOpeningSubscription } = useMutation({
    mutationFn: async () => {
      const res = await api.post('investors/me/subscription/envelope');
      return res.data;
    },
    onSuccess: (data) => {
      if (data.signingUrl) {
        setIsOpeningSignature(true);
        window.location.assign(data.signingUrl);
        return;
      }
      setIsOpeningSignature(false);
      toast.error('Unable to open Zoho Sign right now.');
    },
    onError: (error: any) => {
      setIsOpeningSignature(false);
      const message = error?.response?.data?.message || 'Unable to launch subscription signing right now.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const {
    data: solicitorFeePayment,
    refetch: refetchSolicitorFeePayment,
  } = useQuery({
    queryKey: ['investors', 'me', 'solicitor-fee-payment', user?.investorProfile?.id],
    queryFn: async () => {
      const res = await api.get('/investors/me/solicitor-fee/payment');
      return res.data as SolicitorFeePaymentResponse;
    },
    enabled: Boolean(user?.investorProfile?.id),
    staleTime: 1000 * 30,
  });

  const {
    data: solicitorFeeInvoice,
    isLoading: isLoadingSolicitorFeeInvoice,
    error: solicitorFeeInvoiceError,
    refetch: refetchSolicitorFeeInvoice,
  } = useQuery({
    queryKey: ['investors', 'me', 'solicitor-fee-invoice', user?.investorProfile?.id],
    queryFn: async () => {
      const res = await api.get('/investors/me/solicitor-fee/invoice');
      return res.data as SolicitorFeeInvoiceResponse;
    },
    enabled: Boolean(user?.investorProfile?.id && isSolicitorFeeInvoiceOpen),
    staleTime: 1000 * 60,
    retry: false,
  });

  const { mutate: startSolicitorFeeCheckout, isPending: isStartingSolicitorFeeCheckout } =
    useMutation({
      mutationFn: async () => {
        const res = await api.post('/investors/me/solicitor-fee/checkout-session');
        return res.data as { checkoutUrl?: string; paid?: boolean };
      },
      onSuccess: async (data) => {
        if (data.paid) {
          await Promise.all([refreshUser(), refetchSolicitorFeePayment()]);
          toast.success('Solicitor fee is already marked as paid.');
          return;
        }

        if (data.checkoutUrl) {
          window.location.assign(data.checkoutUrl);
          return;
        }

        toast.error('Unable to open Stripe Checkout right now.');
      },
      onError: (error: any) => {
        toast.error(extractErrorMessage(error, 'Unable to start solicitor fee payment.'));
      },
    });

  const openSolicitorFeeInvoice = useCallback(() => {
    setIsSolicitorFeeInvoiceOpen(true);
    void refetchSolicitorFeeInvoice();
  }, [refetchSolicitorFeeInvoice]);

  const downloadSolicitorFeeInvoice = useCallback(() => {
    const url =
      hasPaidInvoicePdf(solicitorFeeInvoice)
        ? buildApiUrl('/investors/me/solicitor-fee/invoice/pdf')
        : solicitorFeeInvoice?.url ||
          solicitorFeeInvoice?.receiptUrl ||
          solicitorFeeInvoice?.hostedInvoiceUrl;
    if (!url) {
      toast.error('Invoice is not available yet.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [solicitorFeeInvoice]);

  const resetPaymentVerificationForm = useCallback(() => {
    setPaymentModalMode('WITH_RECEIPT');
    setPaymentMessage('');
    setPaymentReceipt(null);
    if (paymentReceiptInputRef.current) {
      paymentReceiptInputRef.current.value = '';
    }
  }, []);

  const extractErrorMessage = (error: any, fallback: string) => {
    const message = error?.response?.data?.message || error?.message || fallback;
    return Array.isArray(message) ? message.join(', ') : message;
  };

  const getOrCreatePaymentThreadId = useCallback(async () => {
    const listRes = await api.get('/messaging/threads');
    const threads = Array.isArray(listRes.data) ? listRes.data : [];

    const existing = threads.find((thread: any) => {
      const subject = typeof thread?.subject === 'string' ? thread.subject.trim().toLowerCase() : '';
      return subject === PAYMENT_THREAD_SUBJECT.toLowerCase();
    });

    if (existing?.id) {
      return String(existing.id);
    }

    const createRes = await api.post('/messaging/threads', { subject: PAYMENT_THREAD_SUBJECT });
    const threadId = createRes?.data?.id;
    if (!threadId) {
      throw new Error('Unable to create a secure payment messaging thread.');
    }

    return String(threadId);
  }, []);

  const resolvePaymentRecipients = useCallback(async (threadId: string) => {
    if (!user?.id) {
      throw new Error('You must be logged in to send secure messages.');
    }

    const keyBundleRes = await api.get(`/messaging/threads/${threadId}/key-bundle`);
    const bundle = Array.isArray(keyBundleRes.data)
      ? (keyBundleRes.data as ThreadKeyBundleEntry[])
      : [];

    const missing = bundle.filter((entry) => !entry.publicKey);
    if (missing.length) {
      const labels = missing.map((entry) => entry.email || entry.userId);
      throw new Error(
        `Missing encryption keys for: ${labels.join(', ')}. Ask them to sign in once to complete secure messaging setup.`,
      );
    }

    const recipients = new Map<string, RecipientKey>();
    bundle.forEach((entry) => {
      if (!entry.publicKey) return;
      recipients.set(entry.userId, {
        userId: entry.userId,
        publicKey: entry.publicKey,
        algorithm: entry.algorithm,
      });
    });

    const myPublicKey = await getUserPublicKey(user.id);
    recipients.set(user.id, {
      userId: user.id,
      publicKey: myPublicKey,
      algorithm: 'RSA-OAEP-256',
    });

    return Array.from(recipients.values());
  }, [user?.id]);

  const { mutate: submitPaymentVerification, isPending: isSubmittingPaymentVerification } = useMutation({
    mutationFn: async () => {
      const cleanMessage = paymentMessage.trim();
      if (paymentModalMode === 'MESSAGE_ONLY' && !cleanMessage) {
        throw new Error('Please enter a message.');
      }
      if (paymentModalMode === 'WITH_RECEIPT' && !paymentReceipt) {
        throw new Error('Please upload a receipt before sending.');
      }

      if (activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR') {
        // Direct upload to subscription documents, skip secure messaging thread
        if (paymentModalMode === 'WITH_RECEIPT' && paymentReceipt) {
          const formData = new FormData();
          formData.append('file', paymentReceipt);
          formData.append('investorId', String(user?.investorProfile?.id));
          formData.append('folderKey', 'SUBSCRIPTION_DOCUMENTS');
          formData.append('docType', 'PAYMENT_PROOF');
          await api.post('documents/upload', formData);
        }
        
        // Notify admin
        const notifyNote = cleanMessage || (paymentModalMode === 'WITH_RECEIPT' ? 'Uploaded payment proof.' : 'Investor sent a payment verification alert.');
        await api.post('/investors/me/payment/notify', { note: notifyNote });
        
        return { recipientType: 'ADMIN' as const };
      }

      // Legacy Solicitor Flow (KYC Phase)
      const defaultMessage =
        paymentModalMode === 'WITH_RECEIPT'
          ? 'I have sent the transfer. Receipt attached for verification.'
          : 'I have sent the transfer. Please verify when possible.';
      const chatMessage = cleanMessage || defaultMessage;
      const notifyNote =
        cleanMessage ||
        (paymentModalMode === 'WITH_RECEIPT'
          ? 'Receipt shared in secure messages.'
          : 'Investor sent a payment verification message in secure chat.');

      const notifyResponse = await api.post('/investors/me/payment/notify', { note: notifyNote });
      const notifyResult = (notifyResponse?.data || {}) as PaymentNotifyResponse;
      
      if (notifyResult.recipientType === 'ADMIN') {
         // Fallback if no solicitor assigned during earlier stages
         return { recipientType: 'ADMIN' as const, adminNotifiedCount: Number(notifyResult.adminNotifiedCount || 0) };
      }

      const threadId = await getOrCreatePaymentThreadId();
      try {
        if (paymentModalMode === 'WITH_RECEIPT') {
            const formData = new FormData();
            formData.append('file', paymentReceipt!);
            formData.append('fileName', paymentReceipt!.name);
            formData.append('mimeType', paymentReceipt!.type || 'application/octet-stream');
            
            const uploadedRes = await api.post(`/messaging/threads/${threadId}/attachments`, formData);
            const uploaded = uploadedRes.data as { id: string };
            
            const legacyAttachmentPayload = {
              documentId: uploaded.id,
              fileName: paymentReceipt!.name,
              mimeType: paymentReceipt!.type || 'application/octet-stream',
              sizeBytes: String(paymentReceipt!.size),
              caption: chatMessage,
            };
            
            await api.post(`/messaging/threads/${threadId}/messages`, {
              contentKind: 'ATTACHMENT',
              body: `__ATTACHMENT__:${JSON.stringify(legacyAttachmentPayload)}`,
            });
        } else {
          await api.post(`/messaging/threads/${threadId}/messages`, {
            contentKind: 'TEXT',
            body: chatMessage,
          });
        }
      } catch {
        throw new Error(
          'Alert was sent, but file/message delivery failed. Please try again or contact support.',
        );
      }

      return {
        recipientType: 'SOLICITOR' as const,
      };
    },
    onSuccess: async (result) => {
      if (result?.recipientType === 'ADMIN') {
        toast.success('No solicitor is assigned yet. Admin has been alerted with your message.');
      } else {
        toast.success('Solicitor notified. Verification request sent in chat.');
      }
      setIsPaymentModalOpen(false);
      resetPaymentVerificationForm();
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ['documents', 'SUBSCRIPTION_DOCUMENTS', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['messaging', 'threads'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
      ]);
    },
    onError: (error: any) => {
      toast.error(extractErrorMessage(error, 'Unable to contact your solicitor right now.'));
    },
  });

  const syncEngagementStatus = useCallback(async () => {
    if (isSyncRequestInFlight.current) {
      return;
    }
    isSyncRequestInFlight.current = true;
    try {
      const response = await api.post<EnvelopeSyncResponse>(
        '/investors/me/engagement/sync',
      );
      const awaitingStatusRefresh =
        response.data?.investorStatus === 'ONBOARDING_INITIATED' &&
        (response.data?.status === 'COMPLETED' ||
          sessionStorage.getItem('engagement_signing_complete') === 'true');
      setIsEngagementSyncPending(awaitingStatusRefresh);
      if (awaitingStatusRefresh) {
        sessionStorage.setItem('engagement_signing_complete', 'true');
      } else {
        sessionStorage.removeItem('engagement_signing_complete');
      }
    } catch {
      // Ignore sync errors here; next manual sync/poll will retry.
    } finally {
      isSyncRequestInFlight.current = false;
    }
  }, []);

  const syncSubscriptionStatus = useCallback(async () => {
    if (isSyncRequestInFlight.current) {
      return;
    }
    isSyncRequestInFlight.current = true;
    try {
      const response = await api.post<EnvelopeSyncResponse>(
        '/investors/me/subscription/sync',
      );
      const awaitingStatusRefresh =
        response.data?.investorStatus === 'KYC_APPROVED' &&
        (response.data?.status === 'COMPLETED' ||
          sessionStorage.getItem('subscription_signing_complete') === 'true' ||
          Boolean(
            (user?.investorProfile?.metadata as any)?.investorSubscriptionSignedAt,
          ));
      setIsSubscriptionSyncPending(awaitingStatusRefresh);
      if (awaitingStatusRefresh) {
        sessionStorage.setItem('subscription_signing_complete', 'true');
      } else {
        sessionStorage.removeItem('subscription_signing_complete');
      }
    } catch {
      // Ignore sync errors here; next manual sync/poll will retry.
    } finally {
      isSyncRequestInFlight.current = false;
    }
  }, [user?.investorProfile?.metadata]);

  const { mutate: refreshOnboardingStatus, isPending: isRefreshingOnboardingStatus } =
    useMutation({
      mutationFn: async () => {
        if (activeStatus === 'ONBOARDING_INITIATED') {
          await syncEngagementStatus();
        } else if (
          activeStatus === 'KYC_APPROVED' ||
          activeStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'
        ) {
          await syncSubscriptionStatus();
        }

        await Promise.all([
          refreshUser(),
          queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
        ]);
      },
      onSuccess: () => {
        toast.success('Latest onboarding status checked.');
      },
      onError: (error: any) => {
        toast.error(
          extractErrorMessage(
            error,
            'Unable to refresh onboarding status right now.',
          ),
        );
      },
    });

  useEffect(() => {
    if (activeStatus !== 'ONBOARDING_INITIATED' && activeStatus !== 'KYC_APPROVED') return;
    (async () => {
      if (activeStatus === 'ONBOARDING_INITIATED') {
        await syncEngagementStatus();
      } else if (activeStatus === 'KYC_APPROVED') {
        await syncSubscriptionStatus();
      }
      await refreshUser();
    })();
  }, [activeStatus, refreshUser, syncEngagementStatus, syncSubscriptionStatus]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const event = (params.get('event') || '').toLowerCase();
    const shouldSyncEngagement = params.get('engagementSync') === '1';
    const shouldSyncSubscription = params.get('subscriptionSync') === '1';
    const solicitorFeePaymentResult = params.get('solicitorFeePayment');

    if (solicitorFeePaymentResult === 'success') {
      toast.success('Payment submitted. Verifying solicitor fee status...');
      void Promise.all([refreshUser(), refetchSolicitorFeePayment()]);
      navigate(location.pathname, { replace: true });
      return;
    }

    if (solicitorFeePaymentResult === 'cancel') {
      toast.error('Payment was cancelled.');
      navigate(location.pathname, { replace: true });
      return;
    }

    if (!event && !shouldSyncEngagement && !shouldSyncSubscription) return;

    if (event === 'signing_complete') {
      toast.success('Signing completed. Verifying status...');
      signingSyncAttempts.current = 0;
      setIsSyncingAfterSigning(true);
      if (shouldSyncSubscription || activeStatus === 'KYC_APPROVED') {
        setIsSubscriptionSyncPending(true);
        setIsEngagementSyncPending(false);
        sessionStorage.setItem('subscription_signing_complete', 'true');
        sessionStorage.removeItem('engagement_signing_complete');
      } else {
        setIsEngagementSyncPending(true);
        setIsSubscriptionSyncPending(false);
        sessionStorage.setItem('engagement_signing_complete', 'true');
        sessionStorage.removeItem('subscription_signing_complete');
      }
    } else if (event === 'cancel') {
      toast.error('Signing was cancelled.');
    } else if (event === 'decline') {
      toast.error('The document was declined.');
    } else if (shouldSyncSubscription || shouldSyncEngagement) {
      signingSyncAttempts.current = 0;
      setIsSyncingAfterSigning(true);
      if (shouldSyncSubscription) {
        setIsSubscriptionSyncPending(true);
        sessionStorage.setItem('subscription_signing_complete', 'true');
      } else {
        setIsEngagementSyncPending(true);
        sessionStorage.setItem('engagement_signing_complete', 'true');
      }
    }

    navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate, activeStatus, refreshUser, refetchSolicitorFeePayment]);

  useEffect(() => {
    if (activeStatus !== 'ONBOARDING_INITIATED' && activeStatus !== 'KYC_APPROVED') {
      setIsEngagementSyncPending(false);
      setIsSubscriptionSyncPending(false);
      sessionStorage.removeItem('engagement_signing_complete');
      sessionStorage.removeItem('subscription_signing_complete');
      return;
    }
    const engagementFromSession = sessionStorage.getItem('engagement_signing_complete') === 'true';
    const subscriptionFromSession = sessionStorage.getItem('subscription_signing_complete') === 'true';

    setIsEngagementSyncPending(
      activeStatus === 'ONBOARDING_INITIATED' && engagementFromSession,
    );
    setIsSubscriptionSyncPending(
      activeStatus === 'KYC_APPROVED' && subscriptionFromSession,
    );
  }, [activeStatus]);

  useEffect(() => {
    if (!isSyncingAfterSigning) return;

    if (activeStatus !== 'ONBOARDING_INITIATED' && activeStatus !== 'KYC_APPROVED') {
      toast.success('Document signed successfully. Moving you to the next stage.');
      setIsSyncingAfterSigning(false);
      setIsEngagementSyncPending(false);
      setIsSubscriptionSyncPending(false);
      sessionStorage.removeItem('engagement_signing_complete');
      sessionStorage.removeItem('subscription_signing_complete');
      return;
    }

    if (signingSyncAttempts.current >= 12) {
      toast('Signature submitted. Waiting for Zoho Sign confirmation to finalize status.', { icon: 'i' });
      setIsSyncingAfterSigning(false);
      return;
    }

    const timer = setTimeout(async () => {
      signingSyncAttempts.current += 1;
      try {
        if (activeStatus === 'ONBOARDING_INITIATED') {
          await syncEngagementStatus();
        } else if (activeStatus === 'KYC_APPROVED') {
          await syncSubscriptionStatus();
        }
      } catch {
        // Keep polling to tolerate transient webhook or network delays.
      }
      await refreshUser();
    }, 2500);

    return () => clearTimeout(timer);
  }, [activeStatus, isSyncingAfterSigning, refreshUser, syncEngagementStatus, syncSubscriptionStatus]);

  useEffect(() => {
    if (
      !isEngagementSyncPending &&
      !isSubscriptionSyncPending &&
      activeStatus !== 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'
    ) {
      return;
    }

    const runStatusRefresh = async () => {
      if (activeStatus === 'ONBOARDING_INITIATED') {
        await syncEngagementStatus();
      } else if (activeStatus === 'KYC_APPROVED') {
        await syncSubscriptionStatus();
      }
      await refreshUser();
    };

    const interval = window.setInterval(() => {
      void runStatusRefresh();
    }, 15000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void runStatusRefresh();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    void runStatusRefresh();

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [
    activeStatus,
    isEngagementSyncPending,
    isSubscriptionSyncPending,
    refreshUser,
    syncEngagementStatus,
    syncSubscriptionStatus,
  ]);

  const isEngagementAwaitingStatusRefresh =
    activeStatus === 'ONBOARDING_INITIATED' && isEngagementSyncPending;
  const isSubscriptionAwaitingReview =
    (activeStatus === 'KYC_APPROVED' &&
      (isSubscriptionSyncPending ||
        Boolean(
          (user?.investorProfile?.metadata as any)?.investorSubscriptionSignedAt,
        ))) ||
    activeStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION';
  const hasAssignedSolicitor = Boolean(user?.investorProfile?.assignedSolicitorId);
  const solicitorReminderMeta =
    ((user?.investorProfile?.metadata as Record<string, any> | undefined)?.solicitorReminder as
      | { count?: number; lastSentAt?: string }
      | undefined) || {};
  const solicitorReminderCount = Math.min(
    5,
    Math.max(0, Number(solicitorReminderMeta.count || 0) || 0),
  );
  const solicitorReminderLimit = 5;
  const remainingSolicitorReminders = Math.max(
    0,
    solicitorReminderLimit - solicitorReminderCount,
  );

  const latestSubscriptionEnvelope = useMemo(() => {
    return (user?.investorProfile?.signatureEnvelopes || []).find(
      (e: any) => e.docType === 'SUBSCRIPTION' && e.status !== 'VOIDED'
    );
  }, [user?.investorProfile?.signatureEnvelopes]);

  const hasSubscriptionPack = !!(user?.investorProfile as any)?.hasSubscriptionPack || !!latestSubscriptionEnvelope;
  const canSubmitPaymentModal =
    paymentModalMode === 'MESSAGE_ONLY' ? paymentMessage.trim().length > 0 : Boolean(paymentReceipt);

  const openPaymentVerificationModal = useCallback(() => {
    setIsPaymentModalOpen(true);
  }, []);

  const closePaymentVerificationModal = useCallback(() => {
    if (isSubmittingPaymentVerification) {
      return;
    }
    setIsPaymentModalOpen(false);
    resetPaymentVerificationForm();
  }, [isSubmittingPaymentVerification, resetPaymentVerificationForm]);

  const kycMetadata = (user?.investorProfile?.metadata as any) || {};
  const kycSubmitted = !!kycMetadata.kycSubmitted;
  const solicitorFeeAmountPence =
    solicitorFeePayment?.amountPence ??
    (user?.investorProfile as any)?.solicitorFeeAmountPence ??
    60000;
  const solicitorFeeCurrency =
    solicitorFeePayment?.currency ??
    (user?.investorProfile as any)?.solicitorFeeCurrency ??
    'gbp';
  const solicitorFeeLabel = formatMoney(
    solicitorFeeAmountPence,
    solicitorFeeCurrency,
  );
  const latestSolicitorFeePayment =
    solicitorFeePayment?.payment ??
    (user?.investorProfile as any)?.solicitorFeePayment ??
    null;
  const solicitorFeePaidAt = latestSolicitorFeePayment?.paidAt
    ? new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(latestSolicitorFeePayment.paidAt))
    : 'Confirmed';
  const solicitorFeeInvoiceHasPaidPdf = hasPaidInvoicePdf(solicitorFeeInvoice);
  const solicitorFeeInvoiceUrl =
    solicitorFeeInvoiceHasPaidPdf
      ? buildApiUrl('/investors/me/solicitor-fee/invoice/pdf')
      : solicitorFeeInvoice?.url ||
        solicitorFeeInvoice?.receiptUrl ||
        solicitorFeeInvoice?.hostedInvoiceUrl ||
        null;
  const shouldPreviewSolicitorFeeInvoiceInline = solicitorFeeInvoiceHasPaidPdf;
  const solicitorFeeInvoiceCtaLabel = solicitorFeeInvoice?.receiptUrl
    ? 'Open receipt'
    : 'Open invoice';

  useEffect(() => {
    if (!isSolicitorFeeInvoiceOpen || !shouldPreviewSolicitorFeeInvoiceInline || !solicitorFeeInvoiceUrl) {
      setSolicitorFeeInvoicePreviewUrl((currentUrl) => {
        if (currentUrl) {
          URL.revokeObjectURL(currentUrl);
        }
        return null;
      });
      setIsLoadingSolicitorFeeInvoicePreview(false);
      return;
    }

    let isDisposed = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    setIsLoadingSolicitorFeeInvoicePreview(true);

    api.get('/investors/me/solicitor-fee/invoice/pdf', {
      responseType: 'blob',
      signal: controller.signal,
    })
      .then((response) => {
        const blob = response.data as Blob;
        objectUrl = URL.createObjectURL(blob);
        if (isDisposed) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setSolicitorFeeInvoicePreviewUrl((currentUrl) => {
          if (currentUrl) {
            URL.revokeObjectURL(currentUrl);
          }
          return objectUrl;
        });
      })
      .catch((error) => {
        if (controller.signal.aborted || isDisposed) {
          return;
        }
        console.error('Unable to load solicitor fee invoice preview.', error);
        setSolicitorFeeInvoicePreviewUrl((currentUrl) => {
          if (currentUrl) {
            URL.revokeObjectURL(currentUrl);
          }
          return null;
        });
      })
      .finally(() => {
        if (!isDisposed) {
          setIsLoadingSolicitorFeeInvoicePreview(false);
        }
      });

    return () => {
      isDisposed = true;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    isSolicitorFeeInvoiceOpen,
    shouldPreviewSolicitorFeeInvoiceInline,
    solicitorFeeInvoiceUrl,
  ]);
  
  // Phase Derived States
  const isEngagementSigned = ['ENGAGEMENT_SIGNED', 'AWAITING_PAYMENT_CONFIRMATION', 'KYC_PENDING', 'KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);
  const isEngagementRecorded = isEngagementSigned || isEngagementAwaitingStatusRefresh;
  const isSolicitorFeesPaid = ['KYC_PENDING', 'KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);
  const isSubscriptionSigned = ['SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus) || isSubscriptionSyncPending;
  const isSubscriptionConfirmed = ['SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);
  const isFundsConfirmed = ['ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);
  const isShareCertIssued = activeStatus === 'COMPLETED';

  // Due Diligence Internal States
  const hasReachedDD = ['KYC_PENDING', 'KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);
  const isKycApproved = ['KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus);

  const kycMeta = (user?.investorProfile?.metadata ?? {}) as Record<string, any>;
  const ddReportDocumentId =
    typeof kycMeta.ddReportDocumentId === 'string' && kycMeta.ddReportDocumentId.trim()
      ? kycMeta.ddReportDocumentId.trim()
      : null;
  const ddReportDocument = useMemo(() => {
    if (!ddReportDocumentId) {
      return null;
    }

    return kycFiles.find((doc: any) => doc.id === ddReportDocumentId) ?? null;
  }, [ddReportDocumentId, kycFiles]);
  const ddReportUploaded = isKycApproved || !!kycMeta.ddReportUploadedAt;
  const ddKycSolicitorApproved = isKycApproved || !!kycMeta.kycSolicitorApprovedAt;
  const ddKycAdminApproved = isKycApproved;
  const ddComplete = isKycApproved;

  const isDueDiligenceActive = activeStatus === 'KYC_PENDING';

  const { mutate: sendSolicitorReminder, isPending: isSendingSolicitorReminder } =
    useMutation({
      mutationFn: async () => {
        const response = await api.post('/investors/me/solicitor-reminder');
        return response.data as SolicitorReminderResponse;
      },
      onSuccess: async (result) => {
        const remaining = Number(result?.remainingReminders || 0);
        toast.success(
          remaining > 0
            ? `Reminder sent to solicitor. ${remaining} reminder${remaining === 1 ? '' : 's'} remaining.`
            : 'Reminder sent to solicitor. You have reached the 5 reminder limit.',
        );
        await Promise.all([
          refreshUser(),
          queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
        ]);
      },
      onError: (error: any) => {
        const message =
          error?.response?.data?.message || 'Unable to send a reminder to your solicitor.';
        toast.error(Array.isArray(message) ? message.join(', ') : message);
      },
    });

  const canRefreshOnboardingStatus =
    isEngagementAwaitingStatusRefresh ||
    isSubscriptionAwaitingReview ||
    activeStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION';

  // Deterministic Action + Owner Resolution
  const getJourneyAction = () => {
    switch (activeStatus) {
      case 'ONBOARDING_INITIATED':
        if (isEngagementAwaitingStatusRefresh) {
          return {
            title: 'Finalizing Engagement Signature',
            desc: 'Your engagement signature is recorded. We are syncing the completed document and moving you to the next onboarding step.',
            owner: 'System' as const,
            buttonLabel: isRefreshingOnboardingStatus
              ? 'Checking Status...'
              : 'Refresh Status',
            onClick: refreshOnboardingStatus,
          };
        }
        return { title: 'Sign Engagement Letter', desc: 'Review and sign your legal engagement terms to begin the onboarding process.', owner: 'Investor' as const, buttonLabel: 'Review & Sign', onClick: startSigning };
      case 'ENGAGEMENT_SIGNED':
        if (isSolicitorFeesPaid) return { title: 'Fees Verified', desc: 'Proceeding to Due Diligence.', owner: 'System' as const };
        return {
          title: 'Pay Solicitor Fees',
          desc: `Pay ${solicitorFeeLabel} to unlock the due diligence phase.`,
          owner: 'Investor' as const,
          buttonLabel: isStartingSolicitorFeeCheckout ? 'Opening Stripe...' : 'Pay with Stripe',
          onClick: () => startSolicitorFeeCheckout(),
        };
      case 'AWAITING_PAYMENT_CONFIRMATION':
        return {
          title: 'Pay Solicitor Fees',
          desc: latestSolicitorFeePayment?.status === 'PENDING'
            ? `Your ${solicitorFeeLabel} payment is waiting for Stripe confirmation.`
            : `Pay ${solicitorFeeLabel} to unlock the due diligence phase.`,
          owner: latestSolicitorFeePayment?.status === 'PENDING' ? 'System' as const : 'Investor' as const,
          buttonLabel: isStartingSolicitorFeeCheckout ? 'Opening Stripe...' : 'Pay with Stripe',
          onClick: () => startSolicitorFeeCheckout(),
        };
      case 'KYC_PENDING':
        return { title: 'Due Diligence Checks', desc: 'The solicitor is currently running background and identity checks. No action is required from you at this time.', owner: 'Solicitor' as const, buttonLabel: 'Under Review' };
      case 'KYC_APPROVED':
        if (isSubscriptionAwaitingReview) {
          return {
            title: 'Waiting for Administrator Signature',
            desc: 'You have successfully signed the subscription documents. We are now waiting for the administrator to countersign the document for final approval.',
            owner: 'Administrator' as const,
            buttonLabel: isRefreshingOnboardingStatus
              ? 'Checking Status...'
              : 'Refresh Status',
            onClick: refreshOnboardingStatus,
          };
        }
        if (!hasSubscriptionPack) {
          return {
            title: 'Awaiting Subscription Document',
            desc: 'Your KYC has been approved. The administrator is preparing your subscription pack. You will be notified by email once it is ready to sign.',
            owner: 'Administrator' as const,
            buttonLabel: 'Pending Upload',
          };
        }
        return {
          title: 'Sign Subscription Documents',
          desc: 'Due diligence is complete. Please review and sign your fund subscription documents via Zoho Sign.',
          owner: 'Investor' as const,
          buttonLabel: 'Review & Sign',
          onClick: startSubscriptionSigning,
        };
      case 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION':
        return { 
          title: 'Waiting for Administrator Review', 
          desc: 'You have signed the subscription documents. We are now waiting for the administrator to countersign and perform a final review.', 
          owner: 'Administrator' as const, 
          buttonLabel: isRefreshingOnboardingStatus
            ? 'Checking Status...'
            : 'Refresh Status',
          onClick: refreshOnboardingStatus,
        };
      case 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR':
        if (latestPaymentProof) return { 
          title: 'Payment Verification', 
          desc: 'Awaiting solicitor confirmation of your transfer.', 
          owner: 'Solicitor' as const, 
          buttonLabel: 'View Receipt', 
          onClick: () => {
            setPreviewDocument(latestPaymentProof);
            setIsPreviewModalOpen(true);
          } 
        };
        return { title: 'Transfer funds to solicitor.', desc: 'Please wire your investment funds to finalize your subscription.', owner: 'Investor' as const, buttonLabel: 'Wire Funds', onClick: () => setIsPaymentModalOpen(true) };
      case 'SOLICITOR_FUNDS_RECEIVED':
        return { title: 'Funds Received by Solicitor', desc: 'Your solicitor has received the funds and is transferring them to the administrator.', owner: 'Solicitor' as const };
      case 'SOLICITOR_FUNDS_TRANSFERRED':
        return { title: 'Funds Transferred to Administrator', desc: 'Awaiting administrator confirmation of the final transfer.', owner: 'Administrator' as const };
      case 'ADMIN_FUNDS_CONFIRMED':
        return { title: 'Awaiting Share Certificate', desc: 'Your funds are confirmed. The administrator is preparing your final share certificate.', owner: 'Administrator' as const, buttonLabel: 'Pending Issuance' };
      case 'COMPLETED':
        return { title: 'Investment Active', desc: 'Your onboarding is complete and shares have been issued.', owner: 'System' as const, buttonLabel: 'View Certificate', onClick: () => setIsShareCertModalOpen(true) };
      default:
        return { title: 'Awaiting Action', desc: 'Please wait for the next step.', owner: 'System' as const };
    }
  };

  const actionDetails = getJourneyAction();

  const openSolicitorFeeDetails = () => {
    if (isSolicitorFeesPaid || latestSolicitorFeePayment?.status === 'SUCCEEDED') {
      setSelectedStepInfo({
        title: 'Solicitor fee received',
        description:
          'Your solicitor fee payment has been received and recorded. Due diligence is now unlocked, and your solicitor can continue the review.',
        owner: 'System',
        expectedTime: solicitorFeePaidAt,
        requirements: 'No further payment action is required for this step.',
        paymentDetails: [
          { label: 'Amount received', value: solicitorFeeLabel },
          {
            label: 'Payment provider',
            value:
              latestSolicitorFeePayment?.provider === 'MANUAL'
                ? 'Manual verification'
                : 'Stripe',
          },
          {
            label: 'Payment status',
            value: 'Received',
          },
        ],
      });
      return;
    }

    setSelectedStepInfo(STEP_DETAILS_MAP['payment']);
  };

  // Progress Bar Calcs
  const getPhase1Progress = () => {
    if (isSolicitorFeesPaid) return 100;
    if (isEngagementRecorded) return 50;
    return 0;
  };
  const getPhase2Progress = () => {
    if (!hasReachedDD) return 0;
    if (isKycApproved) return 100;
    if (ddKycSolicitorApproved) return 75;
    if (ddReportUploaded) return 40;
    return 10;
  };
  const getPhase3Progress = () => {
    if (!isKycApproved) return 0;
    if (isShareCertIssued) return 100;
    if (isFundsConfirmed) return 90;
    if (activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED') return 75;
    if (activeStatus === 'SOLICITOR_FUNDS_RECEIVED') return 60;
    if (isSubscriptionSigned) return 40;
    return 10;
  };

  const STEP_DETAILS_MAP: Record<string, any> = {
    'engagement': {
      title: 'Sign Engagement Letter',
      description: 'This is the formal legal agreement between you and the assigned solicitor. It outlines the terms of business, regulatory obligations, and the scope of work for handling your investment compliance.',
      owner: 'Investor',
      expectedTime: '10-15 minutes',
      requirements: 'Valid digital signature via the platform.'
    },
    'retainer': {
      title: 'Pay Solicitor Retainer',
      description: 'A retainer fee is required by the solicitor to commence the Due Diligence process. This fee is held securely in the solicitor’s client account.',
      owner: 'Investor',
      expectedTime: '1-3 business days to clear',
      requirements: 'Bank wire transfer per the provided instructions.'
    },
    'dd_report': {
      title: 'Client Due Diligence Report',
      description: 'Your assigned solicitor will verify your identity and source of funds, then upload a comprehensive due diligence report for final compliance checks.',
      owner: 'Solicitor',
      expectedTime: '2-4 business days',
      requirements: 'Solicitor retainer must be paid first.'
    },
    'kyc_solicitor': {
      title: 'KYC Pack Approved by Solicitor',
      description: 'The compliance solicitor is conducting a deep background check. This includes verifying your identity against global Anti-Money Laundering (AML) databases, checking sanctions lists, and validating your source of wealth and funds.',
      owner: 'Solicitor',
      expectedTime: '2-5 business days',
      requirements: 'Additional documentation may be requested directly by the solicitor.'
    },
    'kyc_admin': {
      title: 'KYC Approved by Administrator',
      description: 'Once the solicitor signs off on the legal and regulatory KYC, the platform administrator performs a final review to ensure all platform-specific compliance rules are met before clearing you for investment.',
      owner: 'Administrator',
      expectedTime: '1-2 business days',
      requirements: 'Solicitor approval must be completed first.'
    },
    'kyc_complete': {
      title: 'Due Diligence Complete',
      description: 'All background and compliance checks have been successfully completed. You are now legally cleared to proceed with the investment subscription.',
      owner: 'System',
      expectedTime: 'Automated',
      requirements: 'Administrator verification sign-off.'
    },
    'subscription': {
      title: 'Subscription Letter',
      description: 'This is the core investment contract. By signing this document, you are formally subscribing to the fund or investment vehicle. It details your commitment amount, share class, and investor rights.',
      owner: 'Investor',
      expectedTime: '15-20 minutes',
      requirements: 'Valid digital signature via the platform.'
    },
    'funds_solicitor': {
      title: 'Transfer funds to solicitor.',
      description: 'You must wire the agreed investment capital to the solicitor\'s designated holding account. These funds will remain in escrow.',
      owner: 'Investor',
      expectedTime: '1-3 business days to clear',
      requirements: 'Bank wire transfer matching the exact subscription amount.'
    },
    'funds_admin': {
      title: 'Solicitor Transfer to Administrator',
      description: 'Your solicitor will transfer the received funds to the platform administrator.',
      owner: 'Solicitor',
      expectedTime: '1-2 business days',
      requirements: 'Clearance of funds in the solicitor account.'
    },
    'shares': {
      title: 'Issue Share Certificate',
      description: 'Upon confirmation of cleared funds, the administrator will register your equity on the capitalization table and issue your formal share certificate, legally confirming your ownership.',
      owner: 'Administrator',
      expectedTime: '2-3 business days',
      requirements: 'Cleared investment funds in the holding account.'
    }
  };

  // Scrolling
  const phase1Ref = useRef<HTMLDivElement>(null);
  const phase2Ref = useRef<HTMLDivElement>(null);
  const phase3Ref = useRef<HTMLDivElement>(null);
  
  const scrollToPhase = (index: number) => {
    const refs = [phase1Ref, phase2Ref, phase3Ref];
    refs[index]?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500 pb-24 max-w-8xl mx-auto">
      <PageHeader title="Investor Onboarding" breadcrumbs={[{ label: 'Journey' }]} />
      {/* Restructured Layout: Grid with Phases on Left, Sticky Status on Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start mt-4">
         
         {/* Left Column: Phase Accordions (8-span) */}
         <div className="lg:col-span-12 xl:col-span-8 flex flex-col gap-6 order-2 xl:order-1">
        
        {/* Phase 1: Solicitor Engagement */}
        <div ref={phase1Ref} className="scroll-mt-60">
           <JourneyPhaseContainer
             phaseNumber={1}
             title="Solicitor Engagement"
             description="Initial legal engagement and retention of your assigned solicitor."
             status={isSolicitorFeesPaid ? 'Complete' : 'In Progress'}
             progressText={
              isSolicitorFeesPaid
                ? '2/2 Steps'
                : isEngagementRecorded
                ? '1/2 Steps'
                : '0/2 Steps'
             }
             defaultExpanded={!isSolicitorFeesPaid}
           >
              <JourneyStepRow 
                title="Sign Engagement Letter"
                description={
                  isEngagementSigned
                    ? 'Your signed engagement letter is on file.'
                    : isEngagementAwaitingStatusRefresh
                    ? 'Your signature has been recorded. We are syncing the completed engagement letter and updating your onboarding status.'
                    : 'Review and sign the terms of business with the solicitor.'
                }
                status={isEngagementSigned ? 'Complete' : 'Current'}
                owner={isEngagementAwaitingStatusRefresh ? 'System' : 'Investor'}
                buttonLabel={
                  isEngagementSigned
                    ? 'View Signed Document'
                    : isEngagementAwaitingStatusRefresh
                    ? 'Refreshing Status'
                    : isOpeningSignature
                    ? 'Opening Zoho Sign...'
                    : 'Review & Sign'
                }
                buttonDisabled={
                  isLaunching ||
                  isOpeningSignature ||
                  isEngagementAwaitingStatusRefresh
                }
                onButtonClick={() => {
                   if (isEngagementSigned) navigate('/app/documents?folder=01_Engagement_Letter');
                   else if (!isEngagementAwaitingStatusRefresh) startSigning();
                }}
                onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['engagement'])}
              />
              <JourneyStepRow
                title="Pay Solicitor Fees"
                description={
                  isSolicitorFeesPaid
                    ? `Your ${solicitorFeeLabel} solicitor fee is paid.`
                    : isEngagementRecorded
                    ? `Pay ${solicitorFeeLabel} securely with Stripe.`
                    : 'This step unlocks after the engagement letter is signed.'
                }
                status={isSolicitorFeesPaid ? 'Complete' : isEngagementRecorded ? 'Current' : 'Locked'}
                owner={isSolicitorFeesPaid ? 'System' : 'Investor'}
                buttonLabel={
                  isSolicitorFeesPaid
                    ? 'View Invoice'
                    : isStartingSolicitorFeeCheckout
                    ? 'Opening Stripe...'
                    : 'Pay with Stripe'
                }
                buttonDisabled={!isEngagementRecorded || (!isSolicitorFeesPaid && isStartingSolicitorFeeCheckout)}
                onButtonClick={() => {
                  if (isSolicitorFeesPaid) {
                    openSolicitorFeeInvoice();
                    return;
                  }
                  startSolicitorFeeCheckout();
                }}
                isLast
              />
           </JourneyPhaseContainer>
        </div>

        {/* Phase 2: Due Diligence */}
        <div ref={phase2Ref} className="scroll-mt-60">
           <JourneyPhaseContainer
             phaseNumber={2}
             title="Due Diligence"
             description="Regulatory KYC, AML, and Source of Funds checks performed by the solicitor."
             status={!hasReachedDD ? 'Locked' : isKycApproved ? 'Complete' : 'In Progress'}
             progressText={isKycApproved ? '3/3 Checks Complete' : !hasReachedDD ? 'Locked' : ddKycSolicitorApproved ? '2/3 Checks Complete' : ddReportUploaded ? '1/3 Checks Complete' : 'Checks Starting...'}
             defaultExpanded={hasReachedDD && !isKycApproved}
           >
              <TooltipProvider>
                <JourneyStepRow 
                   title="Client Due Diligence Report"
                   description={ddReportUploaded ? "Solicitor has completed and uploaded your comprehensive verification report." : "Your assigned solicitor will verify your documents and upload a detailed Due Diligence report."}
                   status={!hasReachedDD ? 'Locked' : ddReportUploaded ? 'Complete' : 'Current'}
                   owner="Solicitor"
                   buttonLabel={ddReportUploaded && ddReportDocumentId ? 'View Report' : undefined}
                   onButtonClick={() => {
                     if (ddReportDocument) {
                       setPreviewDocument(ddReportDocument);
                       setIsPreviewModalOpen(true);
                       return;
                     }

                     if (ddReportDocumentId) {
                       downloadMutation.mutate(ddReportDocumentId);
                     }
                   }}
                   lockedReason="Retainer Payment"
                   onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['dd_report'])}
                />
                <JourneyStepRow 
                  title="KYC Approved by Solicitor"
                  description="Secondary review and sign-off by the compliance solicitor."
                  status={!hasReachedDD ? 'Locked' : ddKycSolicitorApproved ? 'Complete' : ddReportUploaded ? 'Current' : 'Pending'}
                  owner="Solicitor"
                  onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['kyc_solicitor'])}
                  customButton={
                    <Tooltip>
                      <TooltipTrigger asChild>
                         <span className="text-[10px] text-primary underline cursor-help">What is this?</span>
                      </TooltipTrigger>
                      <TooltipContent>The solicitor is verifying your identity and source of funds against global AML databases.</TooltipContent>
                    </Tooltip>
                  }
                />
                <JourneyStepRow 
                  title="KYC Approved by Administrator"
                  description="Final compliance sign-off by the platform administrator."
                  status={!hasReachedDD ? 'Locked' : ddKycAdminApproved ? 'Complete' : ddKycSolicitorApproved ? 'Current' : 'Pending'}
                  owner="Administrator"
                  onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['kyc_admin'])}
                />
                <JourneyStepRow 
                  title="Complete"
                  status={!hasReachedDD ? 'Locked' : ddComplete ? 'Complete' : ddKycAdminApproved ? 'Current' : 'Pending'}
                  owner="System"
                  onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['kyc_complete'])}
                  isLast
                />
              </TooltipProvider>
           </JourneyPhaseContainer>
        </div>

        {/* Phase 3: Subscription & Investment Funds */}
        <div ref={phase3Ref} className="scroll-mt-60">
           <JourneyPhaseContainer
             phaseNumber={3}
             title="Subscription & Investment Funds"
             description="Finalize your fund subscription and transfer capital."
             status={!isKycApproved ? 'Locked' : isShareCertIssued ? 'Complete' : 'In Progress'}
             progressText={isShareCertIssued ? '4/4 Steps' : isKycApproved ? 'Processing...' : 'Locked'}
             defaultExpanded={isKycApproved && !isShareCertIssued}
           >
               <JourneyStepRow 
                 title="Subscription Agreement"
                 description={
                   isSubscriptionConfirmed
                     ? 'Signed & Verified'
                     : isSubscriptionAwaitingReview
                     ? 'Awaiting admin review'
                     : !hasSubscriptionPack
                     ? 'Awaiting admin upload'
                     : 'Ready to sign'
                 }
                 status={!isKycApproved ? 'Locked' : isSubscriptionConfirmed ? 'Complete' : 'Current'}
                 owner={isSubscriptionConfirmed ? 'System' : (isSubscriptionAwaitingReview || !hasSubscriptionPack) ? 'Administrator' : 'Investor'}
                 lockedReason="Due Diligence Clearance"
                 buttonLabel={
                   isSubscriptionConfirmed
                     ? 'View Document'
                     : isSubscriptionAwaitingReview
                     ? 'Pending Review'
                     : !hasSubscriptionPack
                     ? 'Awaiting Upload'
                     : isOpeningSignature
                     ? 'Opening Zoho Sign...'
                     : 'Review & Sign'
                 }
                 buttonDisabled={
                   !isKycApproved ||
                   isOpeningSubscription ||
                   isOpeningSignature ||
                   (!isSubscriptionConfirmed &&
                     (isSubscriptionAwaitingReview || !hasSubscriptionPack))
                 }
                 onButtonClick={() => {
                    if (isSubscriptionConfirmed) navigate('/app/documents?folder=03_Subscription_Documents');
                    else if (hasSubscriptionPack && !isSubscriptionSigned) startSubscriptionSigning();
                 }}
                 onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['subscription'])}
               />
              <JourneyStepRow 
                title="Transfer funds to Solicitor"
                description={
                  (activeStatus === 'SOLICITOR_FUNDS_RECEIVED' || activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' || isFundsConfirmed) 
                    ? "Received by Solicitor" 
                    : latestPaymentProof 
                    ? "Verification Pending" 
                    : "Awaiting Transfer"
                }
                status={!isSubscriptionConfirmed ? 'Locked' : (activeStatus === 'SOLICITOR_FUNDS_RECEIVED' || activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' || isFundsConfirmed) ? 'Complete' : 'Current'}
                owner={(activeStatus === 'SOLICITOR_FUNDS_RECEIVED' || activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' || isFundsConfirmed) ? 'System' : latestPaymentProof ? 'Solicitor' : 'Investor'}
                lockedReason="Subscription Letter Review"
                buttonLabel={(activeStatus === 'SOLICITOR_FUNDS_RECEIVED' || activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' || isFundsConfirmed || latestPaymentProof) ? 'View Receipt' : 'Wire Instructions'}
                onButtonClick={() => {
                   if (activeStatus === 'SOLICITOR_FUNDS_RECEIVED' || activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' || isFundsConfirmed || latestPaymentProof) {
                        if (latestPaymentProof) {
                          setPreviewDocument(latestPaymentProof);
                          setIsPreviewModalOpen(true);
                        } else {
                          toast.error('No receipt found.');
                        }
                   } else {
                     setIsPaymentModalOpen(true);
                   }
                }}
                onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['funds_solicitor'])}
              />
              <JourneyStepRow 
                title="Solicitor Transfer Fund to Administrator"
                description={
                  isFundsConfirmed 
                    ? "Received by Administrator" 
                    : activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' 
                    ? "Transfer Initiated" 
                    : activeStatus === 'SOLICITOR_FUNDS_RECEIVED'
                    ? "Solicitor Preparing Transfer"
                    : "Awaiting Solicitor Receipt"
                }
                status={
                  (!['SOLICITOR_FUNDS_RECEIVED', 'SOLICITOR_FUNDS_TRANSFERRED', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(activeStatus))
                    ? 'Locked' 
                    : isFundsConfirmed 
                    ? 'Complete' 
                    : 'Current'
                }
                owner={
                  isFundsConfirmed 
                    ? 'System' 
                    : activeStatus === 'SOLICITOR_FUNDS_TRANSFERRED' 
                    ? 'Administrator'
                    : 'Solicitor'
                }
                lockedReason="Solicitor Funds Receipt"
                onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['funds_admin'])}
              />
              <JourneyStepRow 
                title="Share Certificate"
                description={isShareCertIssued ? "Issued" : "Pending Issuance"}
                status={!isKycApproved ? 'Locked' : isShareCertIssued ? 'Complete' : isFundsConfirmed ? 'Current' : 'Pending'}
                owner="Administrator"
                buttonLabel={isShareCertIssued ? 'View Certificate' : undefined}
                onButtonClick={() => {
                   if (isShareCertIssued) setIsShareCertModalOpen(true);
                }}
                onViewDetails={() => setSelectedStepInfo(STEP_DETAILS_MAP['shares'])}
                isLast
              />
           </JourneyPhaseContainer>
        </div>
        </div>

        {/* Right Column: Sticky Status & Next Action Widget (4-span) */}
        <div className="lg:col-span-12 xl:col-span-4 xl:sticky top-[100px] flex flex-col gap-6 order-1 xl:order-2">
           <JourneyProgressHeader 
              globalStatus={activeStatus}
              actionTitle={actionDetails.title}
              actionDescription={actionDetails.desc}
              actionOwner={actionDetails.owner}
              actionButtonLabel={actionDetails.buttonLabel}
              onActionClick={actionDetails.onClick}
              actionDisabled={
                isLaunching ||
                isOpeningSubscription ||
                isOpeningSignature ||
                isRefreshingOnboardingStatus ||
                isStartingSolicitorFeeCheckout
              }
              phase1Progress={getPhase1Progress()}
              phase2Progress={getPhase2Progress()}
              phase3Progress={getPhase3Progress()}
              onScrollToPhase={scrollToPhase}
              onReminderClick={
                actionDetails.owner === 'Solicitor' &&
                hasAssignedSolicitor &&
                remainingSolicitorReminders > 0
                  ? () => sendSolicitorReminder()
                  : undefined
              }
              reminderDisabled={
                !hasAssignedSolicitor ||
                remainingSolicitorReminders === 0 ||
                isSendingSolicitorReminder
              }
              reminderLabel={
                actionDetails.owner === 'Solicitor'
                  ? isSendingSolicitorReminder
                    ? 'Sending Reminder...'
                    : remainingSolicitorReminders > 0
                      ? `Send Reminder to Solicitor (${remainingSolicitorReminders} left)`
                      : 'Reminder Limit Reached'
                  : undefined
              }
           />
        </div>

      </div>

      <Dialog open={isAwaitingActionModalOpen} onOpenChange={setIsAwaitingActionModalOpen}>
        <DialogContent className="sm:max-w-md">
           <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                 <Clock size={20} className="text-secondary" />
                  {activeStatus === 'KYC_PENDING' ? 'Awaiting Review' : 'Awaiting Action'}
               </DialogTitle>
               <DialogDescription>
                  {activeStatus === 'KYC_PENDING' && kycSubmitted
                     ? 'Your solicitor is currently reviewing your uploaded KYC documents. They will approve them or request additional information if needed.'
                     : activeStatus === 'ONBOARDING_INITIATED' && isEngagementSyncPending
                     ? 'Your engagement signature has been recorded. We are syncing the signed document and moving your onboarding forward automatically.'
                     : activeStatus === 'KYC_APPROVED' && isSubscriptionSyncPending
                     ? 'Your subscription signature is completed. We are syncing the latest signature status and waiting for the administrator to countersign.'
                     : activeStatus === 'AWAITING_PAYMENT_CONFIRMATION'
                     ? 'The admin team is verifying your funds transfer. Once received and cleared, they will issue your shares.'
                     : 'The team is currently reviewing your application in this step. You will be notified once they have completed their portion.'}
               </DialogDescription>
           </DialogHeader>
           
           <div className="bg-surface-muted/50 p-4 rounded-lg border border-border mt-2 space-y-3">
              <div className="flex gap-3">
                 <AlertCircle size={18} className="text-primary mt-0.5 shrink-0" />
                 <div>
                    <p className="text-sm font-bold text-text-primary">What happens next?</p>
                    <p className="text-xs text-text-secondary mt-1">
                       There is no further action required from you at this time. We will automatically email you when the status changes.
                    </p>
                 </div>
              </div>
           </div>

           <DialogFooter className="mt-4">
              {canRefreshOnboardingStatus && (
                <Button
                  onClick={() => refreshOnboardingStatus()}
                  disabled={isRefreshingOnboardingStatus}
                >
                  {isRefreshingOnboardingStatus
                    ? 'Checking Status...'
                    : 'Refresh Status'}
                </Button>
              )}
              <Button variant="outline" onClick={() => setIsAwaitingActionModalOpen(false)}>
                 Close
              </Button>
           </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isPaymentModalOpen}
        onOpenChange={(open) => {
          if (!open) {
            closePaymentVerificationModal();
            return;
          }
          setIsPaymentModalOpen(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' 
                ? 'Confirm Funds Transfer' 
                : 'Pay Solicitor Fees'}
            </DialogTitle>
            <DialogDescription>
              {activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'
                ? 'Share your transfer receipt or send a message. This alerts the Admin team to verify your funds.'
                : 'Share your transfer receipt or send a message now. This alerts your assigned solicitor and logs it in secure chat.'}
            </DialogDescription>
          </DialogHeader>

          {activeStatus !== 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-text-primary">Solicitor fee</p>
                  <p className="text-2xl font-bold text-text-primary mt-1">{solicitorFeeLabel}</p>
                  <p className="text-xs text-text-secondary mt-1">
                    Stripe confirms this payment automatically and unlocks due diligence.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => startSolicitorFeeCheckout()}
                  disabled={isStartingSolicitorFeeCheckout}
                  className="shrink-0"
                >
                  {isStartingSolicitorFeeCheckout ? 'Opening Stripe...' : 'Pay with Stripe'}
                </Button>
              </div>
            </div>
          )}
          
          {solicitorBankDetails && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 mb-4">
              <div className="flex items-center gap-2 mb-3">
                <Globe size={16} className="text-primary" />
                <h4 className="text-sm font-bold text-primary">Solicitor Bank Instructions</h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">Bank Name</p>
                  <p className="text-sm font-semibold text-text-primary">{solicitorBankDetails.bankName || '-'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">Account Holder</p>
                  <p className="text-sm font-semibold text-text-primary">{solicitorBankDetails.accountName || '-'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">Sort Code</p>
                  <p className="text-sm font-mono font-semibold text-text-primary">{solicitorBankDetails.sortCode || '-'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">Account Number</p>
                  <p className="text-sm font-mono font-semibold text-text-primary">{solicitorBankDetails.accountNumber || '-'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-secondary opacity-60">Reference Number</p>
                  <p className="text-sm font-mono font-semibold text-text-primary">{investorUniqueId}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 text-[10px] text-primary/60 italic border-t border-primary/10 pt-2">
                <ShieldCheck size={10} />
                <span>Verified secure transaction details provided by your solicitor.</span>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentModalMode('WITH_RECEIPT')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  paymentModalMode === 'WITH_RECEIPT'
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-surface hover:border-primary/30'
                }`}
              >
                <p className="text-sm font-semibold text-text-primary">Upload Receipt</p>
                <p className="mt-1 text-xs text-text-secondary">Attach payment evidence and optional note.</p>
              </button>
              <button
                type="button"
                onClick={() => setPaymentModalMode('MESSAGE_ONLY')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  paymentModalMode === 'MESSAGE_ONLY'
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-surface hover:border-primary/30'
                }`}
              >
                <p className="text-sm font-semibold text-text-primary">No Receipt Yet</p>
                <p className="mt-1 text-xs text-text-secondary">
                  {activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'
                    ? 'Notify Admin that funds are sent.'
                    : 'Send an immediate message to your solicitor.'}
                </p>
              </button>
            </div>

            {paymentModalMode === 'WITH_RECEIPT' && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block">Receipt file</label>
                <input
                  ref={paymentReceiptInputRef}
                  type="file"
                  onChange={(event) => setPaymentReceipt(event.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary hover:file:bg-primary/20"
                />
                <p className="text-xs text-text-secondary">
                  {paymentReceipt
                    ? `Selected: ${paymentReceipt.name}`
                    : 'Accepted by secure messaging attachment rules (max 20MB).'}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary mb-1 block">
                {paymentModalMode === 'MESSAGE_ONLY' 
                  ? activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' ? 'Message to Admin (required)' : 'Message to solicitor (required)' 
                  : activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' ? 'Message to Admin (optional)' : 'Message to solicitor (optional)'}
              </label>
              <textarea
                value={paymentMessage}
                onChange={(event) => setPaymentMessage(event.target.value)}
                maxLength={500}
                rows={4}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary outline-none focus:border-primary"
                placeholder={
                  paymentModalMode === 'MESSAGE_ONLY'
                    ? activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' 
                      ? 'Let the admin know the transfer details and expected arrival.'
                      : 'Let your solicitor know the transfer details and expected arrival.'
                    : 'Optional note (bank reference, amount, transfer date, etc.)'
                }
              />
              <p className="text-xs text-text-secondary">{paymentMessage.length}/500</p>
            </div>

            <p className="text-xs text-text-secondary">
              {activeStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'
                ? 'Admin receives a payment alert and notification.'
                : hasAssignedSolicitor
                  ? 'Assigned solicitor receives a payment alert, in-app notification, and chat message.'
                  : 'No solicitor is assigned yet. Admin will be alerted with your message.'}
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closePaymentVerificationModal} disabled={isSubmittingPaymentVerification}>
              Cancel
            </Button>
            <Button
              onClick={() => submitPaymentVerification()}
              disabled={!canSubmitPaymentModal || isSubmittingPaymentVerification}
            >
              {isSubmittingPaymentVerification ? 'Sending...' : 'Send for Verification'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isKycModalOpen} onOpenChange={setIsKycModalOpen}>
        <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
                <div className="flex items-center justify-between gap-4">
                    <DialogTitle>Review KYC Document ({kycReviewIndex + 1} of {kycDocCount})</DialogTitle>
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="h-9 text-xs font-bold gap-2 px-4 border-primary/40 bg-primary/5 hover:bg-primary/10 text-primary shadow-sm hover:shadow-md transition-all active:scale-95 flex items-center"
                        onClick={() => {
                            setIsKycModalOpen(false);
                            navigate('/app/documents?folder=02_KYC_Documents');
                        }}
                    >
                        <ExternalLink size={14} className="shrink-0" />
                        <span>Manage Documents</span>
                    </Button>
                </div>
                <DialogDescription>
                    Please review your uploaded documents. Once submitted, they cannot be modified or deleted.
                </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4 my-4">
                {/* Progress Bar */}
                <div className="space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-widest text-text-secondary">
                        <span>Review Progress</span>
                        <span>{kycReviewIndex + 1} of {kycDocCount} Documents</span>
                    </div>
                    <div className="w-full bg-surface-muted h-1 rounded-full overflow-hidden">
                        <div 
                            className="bg-primary h-full transition-all duration-500 ease-in-out" 
                            style={{ width: `${((kycReviewIndex + 1) / kycDocCount) * 100}%` }}
                        />
                    </div>
                </div>

                <div className="bg-surface rounded-xl border border-border overflow-hidden h-[450px] flex items-center justify-center relative shadow-inner">
                    {isLoadingKycUrl ? (
                        <div className="flex flex-col items-center gap-3">
                            <div className="h-8 w-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                            <p className="text-xs font-medium text-text-secondary">Securing connection...</p>
                        </div>
                    ) : currentKycUrl ? (
                        kycFiles[kycReviewIndex]?.mimeType?.includes('pdf') || kycFiles[kycReviewIndex]?.fileName?.toLowerCase().endsWith('.pdf') ? (
                            <iframe 
                                src={currentKycUrl} 
                                className="w-full h-full border-none" 
                                title="KYC Document Preview"
                            />
                        ) : (
                            <img 
                                src={currentKycUrl} 
                                alt="KYC Document" 
                                className="max-w-full max-h-full object-contain p-4" 
                            />
                        )
                    ) : (
                        <div className="text-center p-8">
                            <AlertTriangle size={32} className="text-warning mx-auto mb-2 opacity-40" />
                            <p className="text-sm font-medium text-text-secondary">Preview Unavailable</p>
                            <Button 
                                variant="outline" 
                                size="sm" 
                                className="mt-4"
                                onClick={() => window.open(currentKycUrl, '_blank')}
                            >
                                Open in New Tab
                            </Button>
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-between p-3 bg-surface-muted/50 rounded-lg border border-border/50">
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="p-1.5 bg-primary/10 rounded-md text-primary">
                            <CheckCircle2 size={14} />
                        </div>
                        <span className="text-xs font-bold text-text-primary truncate" title={kycFiles[kycReviewIndex]?.fileName}>
                            {kycFiles[kycReviewIndex]?.fileName}
                        </span>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold text-text-secondary opacity-40 uppercase tracking-widest">
                        Verified Secure
                    </span>
                </div>
            </div>

            <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
                <Button variant="outline" onClick={() => setIsKycModalOpen(false)} disabled={isSubmittingKyc}>
                    Cancel
                </Button>
                
                <div className="flex items-center gap-2">
                    {kycReviewIndex > 0 && (
                        <Button 
                            variant="outline" 
                            onClick={() => setKycReviewIndex(prev => prev - 1)}
                            disabled={isSubmittingKyc}
                        >
                            Previous
                        </Button>
                    )}
                    
                    {kycReviewIndex < kycDocCount - 1 ? (
                        <Button onClick={() => setKycReviewIndex(prev => prev + 1)}>
                            Next Document
                        </Button>
                    ) : (
                        <Button onClick={() => submitKyc()} disabled={isSubmittingKyc}>
                            {isSubmittingKyc ? 'Submitting...' : 'Confirm & Submit'}
                        </Button>
                    )}
                </div>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isShareCertModalOpen} onOpenChange={setIsShareCertModalOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Your Share Certificate</DialogTitle>
            <DialogDescription>
              Congratulations! Your investment is complete. You can view or download your share certificate below.
            </DialogDescription>
          </DialogHeader>

          <div className="my-6 bg-surface-muted/30 rounded-xl border border-border p-4 flex flex-col items-center justify-center min-h-[400px]">
            {shareCertificate ? (
               isLoadingShareCertUrl ? (
                 <div className="flex flex-col items-center justify-center h-[500px] w-full gap-4 text-text-secondary">
                   <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                   <p className="text-sm">Loading certificate preview...</p>
                 </div>
               ) : shareCertificateUrl ? (
                 shareCertificate.mimeType?.includes('pdf') || shareCertificate.fileName?.toLowerCase().endsWith('.pdf') ? (
                    <iframe 
                        src={shareCertificateUrl} 
                        className="w-full h-[500px] border-none rounded-lg shadow-sm bg-white" 
                        title="Share Certificate Preview"
                    />
                 ) : (
                    <img 
                        src={shareCertificateUrl} 
                        alt="Share Certificate" 
                        className="max-w-full max-h-[500px] object-contain shadow-sm rounded-lg bg-surface" 
                    />
                 )
               ) : (
                 <div className="text-center p-8">
                   <p className="text-sm text-danger">Failed to load preview URL.</p>
                 </div>
               )
            ) : (
              <div className="text-center p-8">
                 <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4 text-primary">
                    <FileText size={32} />
                 </div>
                 <h3 className="text-lg font-bold text-text-primary mb-2">Certificate Not Found</h3>
                 <p className="text-sm text-text-secondary max-w-xs mx-auto">
                    We couldn't locate your share certificate. Please contact support if you believe this is an error.
                 </p>
              </div>
            )}
          </div>

          <DialogFooter className="sm:justify-between">
            <Button variant="outline" onClick={() => setIsShareCertModalOpen(false)}>
              Close
            </Button>
            {shareCertificate && (
              <Button disabled={!shareCertificateUrl} onClick={() => {
                 if (shareCertificateUrl) window.open(shareCertificateUrl, '_blank');
                 else downloadMutation.mutate(shareCertificate.id);
              }}>
                <ExternalLink size={16} className="mr-2" />
                Download / Open in New Tab
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isSolicitorFeeInvoiceOpen} onOpenChange={setIsSolicitorFeeInvoiceOpen}>
        <DialogContent hideClose className="max-w-5xl h-[92vh] flex flex-col p-0 overflow-hidden border-border/40 shadow-2xl bg-background rounded-2xl">
          <header className="p-5 border-b border-border bg-surface flex items-center justify-between shrink-0">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-11 w-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shrink-0">
                <FileText size={22} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-text-primary truncate">
                  Solicitor fee invoice
                </DialogTitle>
                <DialogDescription className="text-sm text-text-secondary">
                  {solicitorFeeInvoice?.available
                    ? `${solicitorFeeLabel} paid${solicitorFeePaidAt ? ` on ${solicitorFeePaidAt}` : ''}.`
                    : 'Invoice details will appear here when Stripe provides them.'}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={downloadSolicitorFeeInvoice}
                disabled={!solicitorFeeInvoiceUrl}
                className="h-10 rounded-xl font-semibold"
              >
                <Download size={16} className="mr-2" />
                Download
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsSolicitorFeeInvoiceOpen(false)}
                className="h-10 w-10 rounded-xl hover:bg-error/10 hover:text-error"
              >
                <X size={20} />
              </Button>
            </div>
          </header>

          <div className="flex-1 bg-surface-muted/30 overflow-hidden flex items-center justify-center">
            {isLoadingSolicitorFeeInvoice || isLoadingSolicitorFeeInvoicePreview ? (
              <div className="flex flex-col items-center gap-3">
                <div className="h-10 w-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-sm font-medium text-text-secondary">Loading invoice...</p>
              </div>
            ) : solicitorFeeInvoiceUrl ? (
              !shouldPreviewSolicitorFeeInvoiceInline || !solicitorFeeInvoicePreviewUrl ? (
                <div className="max-w-md w-full flex flex-col items-center justify-center p-12 text-center animate-in fade-in duration-500">
                  <div className="h-20 w-20 rounded-2xl bg-surface-muted border border-border text-text-secondary flex items-center justify-center mb-6">
                    <ExternalLink size={32} />
                  </div>
                  <h3 className="text-xl font-semibold text-text-primary mb-3">View Secure Invoice</h3>
                  <p className="text-sm text-text-secondary mb-8 leading-relaxed">
                    {shouldPreviewSolicitorFeeInvoiceInline
                      ? 'This PDF could not be rendered inside the portal. Open it in a separate browser window to view or download it.'
                      : 'This document is hosted securely by Stripe and cannot be previewed inside the portal. Open it in a separate browser window to view or download it.'}
                  </p>
                  <Button 
                    onClick={downloadSolicitorFeeInvoice} 
                    className="w-full gap-2"
                  >
                    <ExternalLink size={16} />
                    {solicitorFeeInvoiceCtaLabel} on Stripe
                  </Button>
                  <p className="mt-6 text-xs text-text-secondary/60">
                    Verified Secure Transaction
                  </p>
                </div>
              ) : (
                <iframe
                  src={
                    solicitorFeeInvoicePreviewUrl
                      ? `${solicitorFeeInvoicePreviewUrl}#toolbar=0&navpanes=0`
                      : undefined
                  }
                  className="w-full h-full border-none bg-white"
                  title="Solicitor fee invoice"
                />
              )
            ) : (
              <div className="max-w-md text-center p-8">
                <div className="h-14 w-14 rounded-2xl bg-warning/10 border border-warning/20 text-warning flex items-center justify-center mx-auto mb-4">
                  <AlertTriangle size={28} />
                </div>
                <h4 className="text-lg font-bold text-text-primary mb-2">Invoice not available yet</h4>
                <p className="text-sm text-text-secondary leading-relaxed">
                  {solicitorFeeInvoiceError
                    ? extractErrorMessage(solicitorFeeInvoiceError, 'Unable to load the invoice right now.')
                    : solicitorFeeInvoice?.reason ||
                      'Stripe has confirmed the payment, but the invoice link has not been returned yet.'}
                </p>
                <Button
                  variant="outline"
                  className="mt-5"
                  onClick={() => void refetchSolicitorFeeInvoice()}
                >
                  Refresh invoice
                </Button>
              </div>
            )}
          </div>

          <footer className="px-6 py-3 border-t border-border bg-surface shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-xs text-text-secondary flex items-center gap-1.5 font-medium">
              <ShieldCheck size={13} className="text-success" />
              Stripe invoice and receipt links are loaded securely for your account.
            </p>
            {solicitorFeeInvoice?.invoiceId && (
              <p className="text-xs text-text-secondary">
                Invoice reference: {solicitorFeeInvoice.invoiceId}
              </p>
            )}
          </footer>
        </DialogContent>
      </Dialog>

      <DocumentPreviewDialog
        open={isPreviewModalOpen}
        onOpenChange={setIsPreviewModalOpen}
        document={previewDocument}
        onDownload={(id) => downloadMutation.mutate(id)}
      />

      <Dialog open={!!selectedStepInfo} onOpenChange={(open) => !open && setSelectedStepInfo(null)}>
        <DialogContent className="sm:max-w-md p-0 overflow-hidden border-border bg-surface">
           {selectedStepInfo && (
             <>
                <div className="bg-surface-muted/30 px-6 py-5 border-b border-border/50">
                   <DialogTitle className="text-xl font-extrabold text-text-primary mb-1">
                     <span className="flex items-center gap-2">
                        <Info size={20} className="text-primary" />
                        {selectedStepInfo.title}
                     </span>
                   </DialogTitle>
                </div>
                
                <div className="p-6 space-y-6">
                   <div className="flex items-center justify-between border-b border-border pb-4">
                      <div className="flex flex-col gap-1">
                         <span className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">Owner</span>
                         <span className={cn(
                           "px-2 py-0.5 mt-1 rounded-md text-[10px] font-bold uppercase tracking-widest text-center",
                           selectedStepInfo.owner === 'Investor' ? "bg-primary/10 text-primary border border-primary/20" :
                           selectedStepInfo.owner === 'Solicitor' ? "bg-warning/10 text-warning border border-warning/20" :
                           "bg-surface-muted-foreground/10 text-text-secondary border border-border"
                         )}>
                           {selectedStepInfo.owner} Action
                         </span>
                      </div>
                      <div className="flex flex-col gap-1 text-right">
                         <span className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">Expected Time</span>
                         <span className="text-sm font-semibold text-text-primary flex items-center justify-end gap-1.5 mt-1">
                            <Clock size={14} className="text-text-secondary" /> {selectedStepInfo.expectedTime}
                         </span>
                      </div>
                   </div>

                   <div>
                      <h4 className="text-xs font-semibold text-text-secondary mb-2">Process description</h4>
                      <DialogDescription className="text-sm font-medium leading-relaxed text-text-primary/90">
                         {selectedStepInfo.description}
                      </DialogDescription>
                   </div>

                   {selectedStepInfo.paymentDetails && (
                     <div className="grid grid-cols-1 gap-3">
                       {selectedStepInfo.paymentDetails.map((detail) => (
                         <div
                           key={detail.label}
                           className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-muted/30 px-4 py-3"
                         >
                           <span className="text-sm text-text-secondary">{detail.label}</span>
                           <span className="text-sm font-semibold text-text-primary text-right">{detail.value}</span>
                         </div>
                       ))}
                     </div>
                   )}
                   
                   {selectedStepInfo.requirements && (
                     <div className="bg-primary/5 p-4 rounded-xl border border-primary/10">
                        <h4 className="text-xs font-semibold text-primary mb-1 flex items-center gap-1.5">
                           <AlertCircle size={14} /> Prerequisites
                        </h4>
                        <p className="text-sm font-medium text-text-secondary/90">
                           {selectedStepInfo.requirements}
                        </p>
                     </div>
                   )}
                </div>
             </>
           )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
