import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, {
  resetTokenRefreshState,
  SESSION_INVALIDATED_EVENT_NAME,
} from '../lib/api';
import { normalizeEmailForSubmit } from '../lib/email';
import type { Socket } from 'socket.io-client';

interface User {
  id: string;
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
  encryptionKeyReady?: boolean;
  hasSeenWelcomeKit?: boolean;
  brokerNdaSigned?: boolean;
  brokerNdaSignedAt?: string | null;
  metadata?: any;
  role:
    | 'INVESTOR'
    | 'SOLICITOR'
    | 'ADMIN'
    | 'SUPER_ADMIN'
    | 'FUND_MANAGER'
    | 'MARKETING'
    | 'BROKER';
  investorProfile?: {
    id: string;
    fullName: string;
    status: string;
    metadata?: any;
    solicitorFeeAmountPence?: number;
    solicitorFeeCurrency?: string;
    solicitorFeePayment?: any;
    hasSubscriptionPack?: boolean;
    assignedSolicitorId?: string | null;
    assignedSolicitor?: {
      id: string;
      email: string;
      role: string;
      bankDetails?: any;
    } | null;
    signatureEnvelopes?: Array<{
      id: string;
      envelopeId: string;
      status: string;
      docType: string;
      createdAt: string;
    }>;
  } | null;
}

interface AuthContextType {
  user: User | null;
  login: (data: any) => Promise<any>;
  completeFirstLoginPassword: (
    newPassword: string,
    tempToken: string,
    avatar?: File | null,
  ) => Promise<any>;
  completeAccountSetupPassword: (
    token: string,
    newPassword: string,
  ) => Promise<{ mfaRequired: boolean; tempToken: string; email?: string; mfaMethod?: string }>;
  requestPasswordReset: (
    email: string,
  ) => Promise<{ success: boolean; message: string }>;
  resetPassword: (
    token: string,
    newPassword: string,
  ) => Promise<{ success: boolean }>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  verify2fa: (code: string, tempToken: string) => Promise<void>;
  resend2fa: (
    tempToken: string,
  ) => Promise<{ tempToken: string; email?: string; mfaMethod?: string }>;
  setActiveMessagingThread: (threadId: string | null) => void;
  isLoading: boolean;
  isMessagingKeyReady: boolean;
  isMessagingKeyProvisioning: boolean;
  socket: Socket | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMessagingKeyReady, setIsMessagingKeyReady] = useState(false);
  const [isMessagingKeyProvisioning, setIsMessagingKeyProvisioning] =
    useState(false);
  const keySetupCompletedForUser = useRef<string | null>(null);
  const messageAudioContextRef = useRef<AudioContext | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeMessagingThreadIdRef = useRef<string | null>(null);
  const canUseSecureMessaging =
    user?.role === 'INVESTOR' ||
    user?.role === 'SOLICITOR' ||
    user?.role === 'ADMIN';

  const playIncomingMessageSound = useCallback(async () => {
    try {
      const AudioContextCtor =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextCtor) return;

      if (
        !messageAudioContextRef.current ||
        messageAudioContextRef.current.state === 'closed'
      ) {
        messageAudioContextRef.current = new AudioContextCtor();
      }

      const audioContext = messageAudioContextRef.current;
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      if (audioContext.state !== 'running') return;

      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const startAt = audioContext.currentTime;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(980, startAt);
      oscillator.frequency.exponentialRampToValueAtTime(740, startAt + 0.12);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.09, startAt + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.16);

      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.18);
    } catch {
      // Ignore playback failures (for example browser autoplay policy).
    }
  }, []);

  const setActiveMessagingThread = useCallback((threadId: string | null) => {
    const normalizedThreadId =
      typeof threadId === 'string' && threadId.trim().length > 0
        ? threadId.trim()
        : null;
    activeMessagingThreadIdRef.current = normalizedThreadId;

    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return;
    }

    if (normalizedThreadId) {
      socket.emit('messaging:thread-focus', { threadId: normalizedThreadId });
      return;
    }

    socket.emit('messaging:thread-blur');
  }, []);

  const initAuth = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    try {
      const res = await api.get('/users/me');
      setUser(res.data);
    } catch {
      setUser(null);
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleInvalidSession = () => {
      resetTokenRefreshState();
      setUser(null);
      setIsLoading(false);
    };

    window.addEventListener(
      SESSION_INVALIDATED_EVENT_NAME,
      handleInvalidSession,
    );

    return () => {
      window.removeEventListener(
        SESSION_INVALIDATED_EVENT_NAME,
        handleInvalidSession,
      );
    };
  }, []);

  useEffect(() => {
    if (!user?.id || !canUseSecureMessaging) {
      setIsMessagingKeyReady(false);
      setIsMessagingKeyProvisioning(false);
      return;
    }

    if (keySetupCompletedForUser.current === user.id) {
      setIsMessagingKeyReady(true);
      return;
    }

    setIsMessagingKeyProvisioning(true);
    let disposed = false;

    (async () => {
      try {
        const {
          ensureUserEncryptionKeyPair,
          setStoredUserEncryptionKeyPair,
        } = await import('../lib/e2ee');

        const escrowResponse = await api.get('/messaging/keys/me/private');
        const escrowKey = escrowResponse.data as
          | {
              publicKey?: string;
              privateKey?: string;
            }
          | null;

        if (!disposed && escrowKey?.publicKey && escrowKey?.privateKey) {
          setStoredUserEncryptionKeyPair(user.id, {
            publicKey: escrowKey.publicKey,
            privateKey: escrowKey.privateKey,
          });
          keySetupCompletedForUser.current = user.id;
          setIsMessagingKeyReady(true);
          await initAuth({ silent: true });
          return;
        }

        const keyPair = await ensureUserEncryptionKeyPair(user.id);
        if (disposed) return;

        await api.post('/messaging/keys/me', {
          publicKey: keyPair.publicKey,
          algorithm: 'RSA-OAEP-256',
          privateKey: keyPair.privateKey,
        });

        keySetupCompletedForUser.current = user.id;
        setIsMessagingKeyReady(true);
        await initAuth({ silent: true });
      } catch {
        if (!disposed) {
          setIsMessagingKeyReady(false);
          toast.error(
            'Secure messaging key setup failed. Please refresh and try again.',
          );
        }
      } finally {
        if (!disposed) {
          setIsMessagingKeyProvisioning(false);
        }
      }
    })();

    return () => {
      disposed = true;
    };
  }, [canUseSecureMessaging, initAuth, user?.id]);

  useEffect(() => {
    if (!user || !canUseSecureMessaging) {
      keySetupCompletedForUser.current = null;
      setIsMessagingKeyReady(false);
      setIsMessagingKeyProvisioning(false);
    }
  }, [canUseSecureMessaging, user]);

  useEffect(() => {
    return () => {
      const audioContext = messageAudioContextRef.current;
      if (audioContext && audioContext.state !== 'closed') {
        void audioContext.close();
      }
      messageAudioContextRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;

    let isDisposed = false;
    let isRecoveringSession = false;
    let socket: Socket | null = null;

    const recoverSocketSession = async () => {
      if (isDisposed || isRecoveringSession) return;
      isRecoveringSession = true;
      try {
        await api.post('/auth/refresh');
        if (socket && !socket.connected && !isDisposed) {
          socket.connect();
        }
      } catch {
        // Silent: axios interceptor already handles redirect on invalid session.
      } finally {
        isRecoveringSession = false;
      }
    };

    (async () => {
      const { io } = await import('socket.io-client');
      if (isDisposed) return;

      const apiBase =
        (import.meta.env.VITE_API_URL as string | undefined) || '/api/v1';
      const realtimeBaseUrl = apiBase.replace(/\/api\/v1\/?$/, '');

      socket = io(`${realtimeBaseUrl}/ws`, {
        path: '/ws/socket.io',
        withCredentials: true,
        transports: ['polling', 'websocket'],
        timeout: 8000,
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        const focusedThreadId = activeMessagingThreadIdRef.current;
        if (focusedThreadId) {
          socket?.emit('messaging:thread-focus', { threadId: focusedThreadId });
        } else {
          socket?.emit('messaging:thread-blur');
        }
      });

      socket.on('payment:notification', (payload: any) => {
        const isAdminEscalation =
          user.role === 'ADMIN' && payload?.noSolicitorAssigned;
        if (user.role !== 'SOLICITOR' && !isAdminEscalation) return;
        const rawMessage =
          typeof payload?.message === 'string' ? payload.message : payload?.note;
        const note =
          typeof rawMessage === 'string' && rawMessage.trim().length > 0
            ? ` Note: ${rawMessage.trim()}`
            : '';
        if (isAdminEscalation) {
          toast.success(
            `Investor ${payload?.investorName || 'Unknown'} sent a payment message with no assigned solicitor.${note}`,
          );
        } else {
          toast.success(
            `Payment alert from ${payload?.investorName || 'an investor'}.${note}`,
          );
        }
        void queryClient.invalidateQueries({
          queryKey: ['notifications', user.id],
        });
      });

      socket.on('investor:assigned', (payload: any) => {
        if (user.role !== 'SOLICITOR') return;
        toast.success(
          `New investor assigned: ${payload?.investorName || 'Investor'}.`,
        );
        void queryClient.invalidateQueries({
          queryKey: ['notifications', user.id],
        });
      });

      socket.on('solicitor:reminder', (payload: any) => {
        if (user.role !== 'SOLICITOR') return;
        const investorName = payload?.investorName || 'An investor';
        const count = Number(payload?.reminderCount || 0);
        toast.success(
          `${investorName} sent a reminder${count > 0 ? ` (${count}/5)` : ''}.`,
        );
        void queryClient.invalidateQueries({
          queryKey: ['notifications', user.id],
        });
      });

      socket.on('report:request', (payload: any) => {
        if (user.role !== 'FUND_MANAGER') return;
        const reportType =
          typeof payload?.reportType === 'string' &&
          payload.reportType.trim().length > 0
            ? payload.reportType.trim().toLowerCase()
            : 'report';
        const investorName = payload?.investorName || 'An investor';
        toast.success(`${investorName} requested a ${reportType} upload.`);
        void queryClient.invalidateQueries({
          queryKey: ['notifications', user.id],
        });
      });

      socket.on('notification', (payload: any) => {
        const event = typeof payload?.event === 'string' ? payload.event : '';
        const type = typeof payload?.type === 'string' ? payload.type : '';

        if (
          (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') &&
          event === 'ADMIN_FINAL_APPROVAL_REQUIRED'
        ) {
          toast.success(
            `Final approval required for ${payload?.investorName || 'an investor'}.`,
          );
          void queryClient.invalidateQueries({
            queryKey: ['notifications', user.id],
          });
          void queryClient.invalidateQueries({ queryKey: ['investors-all'] });
          return;
        }

        if (
          (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') &&
          type === 'FUNDS_TRANSFER_ACTION_REQUIRED'
        ) {
          toast.success(
            `Funds receipt verification required for ${payload?.investorName || 'an investor'}.`,
          );
          void queryClient.invalidateQueries({
            queryKey: ['notifications', user.id],
          });
        }

        if (
          (user.role === 'ADMIN' ||
            user.role === 'SUPER_ADMIN' ||
            user.role === 'SOLICITOR') &&
          event === 'SOLICITOR_FEE_PAYMENT_SUCCEEDED'
        ) {
          toast.success(
            payload?.message ||
              `Solicitor fee payment received from ${payload?.investorName || 'an investor'}.`,
          );
          void queryClient.invalidateQueries({
            queryKey: ['notifications', user.id],
          });
          void queryClient.invalidateQueries({ queryKey: ['investors-all'] });
        }
      });

      socket.on('messaging:message', (payload: any) => {
        const incomingThreadId =
          typeof payload?.threadId === 'string' ? payload.threadId.trim() : '';
        const isViewingIncomingThread =
          window.location.pathname.startsWith('/app/messages') &&
          !!incomingThreadId &&
          incomingThreadId === activeMessagingThreadIdRef.current;

        if (payload?.senderUserId !== user.id) {
          void playIncomingMessageSound();
        }
        void queryClient.invalidateQueries({ queryKey: ['messaging'] });
        if (!isViewingIncomingThread) {
          void queryClient.invalidateQueries({
            queryKey: ['notifications', user.id],
          });
        }
      });

      socket.on('messaging:message-status', () => {
        void queryClient.invalidateQueries({ queryKey: ['messaging'] });
      });

      socket.on('connect_error', () => {
        void recoverSocketSession();
      });

      socket.on('disconnect', (reason) => {
        if (reason === 'io server disconnect') {
          void recoverSocketSession();
        }
      });

      socket.on('onboarding:status-changed', async (payload: any) => {
        const investorName =
          typeof payload?.investorName === 'string' &&
          payload.investorName.trim().length > 0
            ? payload.investorName.trim()
            : 'Investor';
        const fromStatus =
          typeof payload?.fromStatus === 'string' ? payload.fromStatus : '';
        const toStatus =
          typeof payload?.toStatus === 'string' ? payload.toStatus : '';

        const INVESTOR_TOAST_MAP: Record<string, string> = {
          ENGAGEMENT_SIGNED:
            'Phase 1 complete. Your engagement letter has been signed.',
          AWAITING_PAYMENT_CONFIRMATION:
            'Next step: please pay your solicitor retainer to proceed.',
          KYC_PENDING: 'Due diligence checks are now in progress.',
          KYC_APPROVED:
            'Due diligence approved. Your subscription documents will be prepared.',
          SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION:
            'Subscription documents signed. Awaiting administrator review.',
          SUBSCRIPTION_CONFIRMED_BY_SOLICITOR:
            'Subscription confirmed. Please transfer your investment funds.',
          SOLICITOR_FUNDS_RECEIVED:
            'Your solicitor has received and confirmed your funds.',
          SOLICITOR_FUNDS_TRANSFERRED:
            'Your solicitor has transferred your funds to the administrator.',
          ADMIN_FUNDS_CONFIRMED:
            'Your fund transfer has been verified by the admin team.',
          COMPLETED: 'Your onboarding is complete. Welcome to the fund.',
        };

        const SOLICITOR_TOAST_MAP: Record<string, string> = {
          AWAITING_PAYMENT_CONFIRMATION:
            `${investorName} has signed their engagement letter. Awaiting retainer payment.`,
          KYC_PENDING: `${investorName} is ready for due diligence checks.`,
          KYC_APPROVED: `${investorName}'s due diligence has been approved.`,
          SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION:
            `${investorName} signed the subscription pack. Please review and confirm.`,
          SUBSCRIPTION_CONFIRMED_BY_SOLICITOR:
            `${investorName}'s subscription is confirmed. Awaiting fund transfer.`,
          SOLICITOR_FUNDS_RECEIVED:
            `${investorName}'s funds have been received by the solicitor.`,
          SOLICITOR_FUNDS_TRANSFERRED:
            `${investorName}'s funds have been transferred to the administrator.`,
          ADMIN_FUNDS_CONFIRMED:
            `${investorName}'s investment funds have been confirmed.`,
          COMPLETED:
            `${investorName} has successfully completed onboarding.`,
        };

        if (user.role === 'INVESTOR') {
          if (fromStatus !== toStatus && toStatus && INVESTOR_TOAST_MAP[toStatus]) {
            toast.success(INVESTOR_TOAST_MAP[toStatus]);
          } else if (fromStatus !== toStatus && toStatus) {
            toast.success('Your onboarding status was updated.');
          }
        }

        if (user.role === 'SOLICITOR' || user.role === 'ADMIN') {
          if (fromStatus !== toStatus && toStatus && SOLICITOR_TOAST_MAP[toStatus]) {
            toast.success(SOLICITOR_TOAST_MAP[toStatus]);
          } else if (fromStatus !== toStatus && toStatus) {
            toast.success(`${investorName}'s onboarding status was updated.`);
          }
        }

        void queryClient.invalidateQueries({
          queryKey: ['notifications', user.id],
        });
        void queryClient.invalidateQueries({ queryKey: ['investors-all'] });
        await initAuth({ silent: true });
      });
    })();

    return () => {
      isDisposed = true;
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      socket?.disconnect();
    };
  }, [initAuth, playIncomingMessageSound, queryClient, user?.id, user?.role]);

  const login = async (data: any) => {
    const res = await api.post('/auth/login', {
      ...data,
      email:
        typeof data?.email === 'string'
          ? normalizeEmailForSubmit(data.email)
          : data?.email,
    });
    if (!res.data.mfaRequired) {
      resetTokenRefreshState();
      setUser(res.data.user);
    }
    return res.data;
  };

  const verify2fa = async (code: string, tempToken: string) => {
    setIsLoading(true);
    try {
      await api.post('/auth/2fa/verify', { code, token: tempToken });
      resetTokenRefreshState();
      await initAuth({ silent: true });
    } finally {
      setIsLoading(false);
    }
  };

  const resend2fa = async (tempToken: string) => {
    const res = await api.post('/auth/2fa/resend', { token: tempToken });
    return res.data;
  };

  const completeFirstLoginPassword = async (
    newPassword: string,
    tempToken: string,
    avatar?: File | null,
  ) => {
    const formData = new FormData();
    formData.append('newPassword', newPassword);
    formData.append('token', tempToken);
    if (avatar) {
      formData.append('avatar', avatar);
    }
    const res = await api.post('/auth/first-login/password', formData);
    return res.data;
  };

  const completeAccountSetupPassword = async (
    token: string,
    newPassword: string,
  ) => {
    const res = await api.post('/auth/account-setup/password', {
      token,
      newPassword,
    });
    return res.data;
  };

  const requestPasswordReset = async (email: string) => {
    const res = await api.post('/auth/forgot-password', {
      email: normalizeEmailForSubmit(email),
    });
    return res.data;
  };

  const resetPassword = async (token: string, newPassword: string) => {
    const res = await api.post('/auth/reset-password', {
      token,
      newPassword,
    });
    return res.data;
  };

  const logout = () => {
    setUser(null);
    resetTokenRefreshState();
    api.post('/auth/logout').finally(() => {
      // Optional: hard reload or navigate to login.
    });
  };

  const refreshUser = useCallback(async () => {
    await initAuth({ silent: true });
  }, [initAuth]);

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        completeFirstLoginPassword,
        completeAccountSetupPassword,
        requestPasswordReset,
        resetPassword,
        logout,
        refreshUser,
        verify2fa,
        resend2fa,
        setActiveMessagingThread,
        isLoading,
        isMessagingKeyReady,
        isMessagingKeyProvisioning,
        socket: socketRef.current,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
