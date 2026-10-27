import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import api from '../lib/api';

/**
 * AURUS Mock System
 * Enabled via VITE_USE_MOCKS=true
 */
export const setupMocks = () => {
  if ((import.meta as any).env.VITE_USE_MOCKS !== 'true') return;

  const mock = new MockAdapter(api, { delayResponse: 500 });
  console.log('--- AURUS MOCK SYSTEM ACTIVE ---');

  const usersState = [
    { id: 'u1', email: 'admin@aurus.com', role: 'ADMIN', fullName: 'Super Admin' },
    { id: 'u2', email: 'solicitor@aurus.com', role: 'SOLICITOR', fullName: 'Sarah Solicitor' },
    { id: 'u3', email: 'investor@aurus.com', role: 'INVESTOR', fullName: 'John Investor' },
    { id: 'u4', email: 'manager@aurus.com', role: 'FUND_MANAGER', fullName: 'Mike Manager' },
  ];
  const usersById = Object.fromEntries(usersState.map((user) => [user.id, user]));
  const currentUser = {
    id: 'u3',
    email: 'investor@aurus.com',
    role: 'INVESTOR',
    fullName: 'John Investor',
    avatarUrl: null as string | null,
    encryptionKeyReady: false,
    investorProfile: {
      id: 'i1',
      fullName: 'John Investor',
      status: 'KYC_REQUESTED',
      assignedSolicitorId: 'u2',
      assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com', role: 'SOLICITOR' },
    },
  };

  const investorsState = [
    { id: 'i1', fullName: 'John Investor', status: 'KYC_REQUESTED', updatedAt: new Date().toISOString(), user: { email: 'investor@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
    { id: 'i2', fullName: 'Jane Doe', status: 'COMPLETED', updatedAt: new Date().toISOString(), user: { email: 'jane@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
    { id: 'i3', fullName: 'Bob Smith', status: 'KYC_SUBMITTED', updatedAt: new Date().toISOString(), user: { email: 'bob@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
    { id: 'i4', fullName: 'Alice Wonderland', status: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', updatedAt: new Date().toISOString(), user: { email: 'alice@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
    { id: 'i5', fullName: 'Charlie Brown', status: 'ENGAGEMENT_SIGNED', updatedAt: new Date().toISOString(), user: { email: 'charlie@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
    { id: 'i6', fullName: 'Diana Prince', status: 'AWAITING_PAYMENT_CONFIRMATION', updatedAt: new Date().toISOString(), user: { email: 'diana@aurus.com' }, assignedSolicitorId: 'u2', assignedSolicitor: { id: 'u2', email: 'solicitor@aurus.com' } },
  ];

  let documentsState = [
    {
      id: 'd1',
      investorId: 'i1',
      folderKey: 'KYC_DOCUMENTS',
      fileName: 'Passport_Copy.pdf',
      mimeType: 'application/pdf',
      sizeBytes: '1258291',
      docType: 'KYC_ID',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'd2',
      investorId: 'i1',
      folderKey: 'KYC_DOCUMENTS',
      fileName: 'Utility_Bill_Jan.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: '3670016',
      docType: 'KYC_ADDRESS',
      createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'd3',
      investorId: 'i1',
      folderKey: 'ENGAGEMENT_LETTER',
      fileName: 'Engagement_Letter_Signed.pdf',
      mimeType: 'application/pdf',
      sizeBytes: '904152',
      docType: 'ENGAGEMENT',
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'd4',
      investorId: 'i2',
      folderKey: 'REPORTS',
      fileName: 'FY2025_Investor_Report.pdf',
      mimeType: 'application/pdf',
      sizeBytes: '2516582',
      docType: 'REPORT',
      accessLevel: 'INVESTOR_VISIBLE',
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ];
  const reportDocTypes = new Set(['REPORT', 'MONTHLY', 'QUARTERLY', 'ANNUAL']);

  const mailTemplateDefaults = [
    {
      key: 'two-factor-code',
      label: 'Two-Factor Code',
      description: 'Sent during login when a one-time code is required.',
      fromName: 'Aurus Security',
      subject: 'Your Aurus Access Code',
      htmlBody: '<p>Your login code is <strong>{{code}}</strong>.</p>',
      sampleVariables: { code: '123456', year: '2026' },
    },
    {
      key: 'investor-invitation',
      label: 'Investor Invitation',
      description: 'Sent when a new investor account is created.',
      fromName: 'Aurus Impact Capital',
      subject: 'Your Aurus portal access',
      htmlBody: '<p>Hello {{fullName}}, use this secure link to set your password: {{setupUrl}}</p>',
      sampleVariables: {
        fullName: 'Investor Name',
        email: 'investor@example.com',
        setupUrl: 'http://localhost:5173/auth/setup-password?token=example-token',
        year: '2026',
      },
    },
    {
      key: 'investor-onboarding-documents',
      label: 'Investor Onboarding Documents',
      description: 'Sent after the investor sets a new password for the first time.',
      fromName: 'Aurus Investor Portal',
      subject: 'Aurus onboarding documents for your review',
      htmlBody: '<p>Dear {{fullName}}, please review the attached onboarding documents.</p>',
      sampleVariables: {
        fullName: 'Investor Name',
        year: '2026',
      },
    },
    {
      key: 'kyc-requested',
      label: 'KYC Requested',
      description: 'Notifies the investor that KYC verification is required.',
      fromName: 'Aurus Compliance',
      subject: 'KYC Verification Required - Aurus',
      htmlBody: '<p>Hello {{fullName}}, your KYC verification is required.</p>',
      sampleVariables: { fullName: 'Investor Name', year: '2026' },
    },
    {
      key: 'onboarding-step-investor',
      label: 'Onboarding Update (Investor)',
      description: 'Informs investor when onboarding stage changes.',
      fromName: 'Aurus Onboarding',
      subject: 'Onboarding update: {{toLabel}}',
      htmlBody: '<p>{{investorName}}, status moved from {{fromLabel}} to {{toLabel}}.</p>',
      sampleVariables: {
        investorName: 'Investor Name',
        fromLabel: 'KYC Requested',
        toLabel: 'KYC Submitted',
        appUrl: 'http://localhost:5173',
        year: '2026',
      },
    },
    {
      key: 'onboarding-step-solicitor',
      label: 'Onboarding Update (Solicitor)',
      description: 'Informs assigned solicitor when investor stage changes.',
      fromName: 'Aurus Onboarding',
      subject: 'Investor update: {{investorName}} -> {{toLabel}}',
      htmlBody: '<p>{{investorName}} moved from {{fromLabel}} to {{toLabel}}.</p>',
      sampleVariables: {
        investorName: 'Investor Name',
        investorEmail: 'investor@example.com',
        fromLabel: 'KYC Requested',
        toLabel: 'KYC Submitted',
        appUrl: 'http://localhost:5173',
        year: '2026',
      },
    },
    {
      key: 'subscription-signing-request',
      label: 'Subscription Signing Request',
      description: 'Sent when subscription documents are ready for signature.',
      fromName: 'Aurus Investor Portal',
      subject: 'Subscription Documents Ready for Signature',
      htmlBody: '<p>{{fullName}}, review and sign here: {{signingUrl}}</p>',
      sampleVariables: {
        fullName: 'Investor Name',
        signingUrl: 'https://example.com/sign',
        year: '2026',
      },
    },
    {
      key: 'investor-reminder',
      label: 'Investor Reminder',
      description: 'Manual reminder email sent from the investor directory.',
      fromName: 'Aurus Onboarding',
      subject: 'Reminder: action required on your investor onboarding',
      htmlBody: '<p>{{fullName}}, current stage: {{statusLabel}}.</p>',
      sampleVariables: {
        fullName: 'Investor Name',
        statusLabel: 'KYC Submitted',
        appUrl: 'http://localhost:5173',
        year: '2026',
      },
    },
  ];

  const mailTemplateOverrides: Record<
    string,
    {
      subject: string;
      htmlBody: string;
      fromName: string | null;
      isEnabled: boolean;
      updatedAt: string;
      updatedByUserId: string | null;
    }
  > = {};

  let threadSeq = 2;
  let messageSeq = 3;
  let messagingThreadsState = [
    {
      id: 't1',
      investorId: 'i1',
      createdByUserId: 'u3',
      subject: 'KYC Document Clarification',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 't2',
      investorId: 'i1',
      createdByUserId: 'u3',
      subject: 'Zoho Sign Signature Issue',
      status: 'OPEN',
      createdAt: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
    },
  ];
  let messagingMessagesState: Record<
    string,
    Array<{
      id: string;
      threadId: string;
      senderUserId: string;
      body: string;
      encryptionVersion?: number;
      contentKind?: 'TEXT' | 'ATTACHMENT';
      ciphertext?: string | null;
      nonce?: string | null;
      recipientEnvelopes?: Array<{
        recipientUserId: string;
        encryptedKey: string;
        keyAlgorithm: string;
      }>;
      kind?: 'TEXT' | 'ATTACHMENT';
      attachment?: {
        documentId: string;
        fileName: string;
        mimeType: string;
        sizeBytes: string;
        caption?: string | null;
      } | null;
      createdAt: string;
      sentAt: string;
      notifiedAt: string | null;
      seenAt: string | null;
      deliveryState: 'SENT' | 'NOTIFIED' | 'SEEN';
    }>
  > = {
    t1: [
      {
        id: 'm1',
        threadId: 't1',
        senderUserId: 'u2',
        body: 'Hello John, I noticed the utility bill for KYC is older than 6 months. Can you upload a newer copy?',
        kind: 'TEXT',
        attachment: null,
        createdAt: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
        sentAt: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
        notifiedAt: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
        seenAt: new Date(Date.now() - 68 * 60 * 1000).toISOString(),
        deliveryState: 'SEEN',
      },
      {
        id: 'm2',
        threadId: 't1',
        senderUserId: 'u3',
        body: 'Sure, I will upload a more recent bill shortly. Thank you.',
        kind: 'TEXT',
        attachment: null,
        createdAt: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
        sentAt: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
        notifiedAt: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
        seenAt: null,
        deliveryState: 'NOTIFIED',
      },
    ],
    t2: [],
  };

  const messagingKeyDirectory: Record<
    string,
    {
      algorithm: string;
      publicKey: string;
      privateKey?: string | null;
      keySource?: 'CLIENT' | 'SERVER_ESCROW';
      updatedAt: string;
    }
  > = {};

  const messagePreview = (message: any) => {
    if (!message) return '';
    if ((message.encryptionVersion || 0) > 0) {
      return message.contentKind === 'ATTACHMENT'
        ? 'Encrypted attachment'
        : 'Encrypted message';
    }
    if (message.kind === 'ATTACHMENT') {
      const caption = typeof message?.attachment?.caption === 'string' ? message.attachment.caption.trim() : '';
      return caption || `[Attachment] ${message?.attachment?.fileName || 'Attachment'}`;
    }
    return message.body || '';
  };

  const resolveDeliveryState = (message: any) => {
    if (message?.seenAt) return 'SEEN';
    if (message?.notifiedAt) return 'NOTIFIED';
    return 'SENT';
  };

  const settingsState = {
    profile: {
      fullName: 'John Investor',
      email: 'investor@aurus.com',
      avatarUrl: null as string | null,
      phone: '+44 7700 900000',
      taxResidence: 'United Kingdom',
      timezone: 'Europe/London',
      addressLine1: '1 High Street',
      addressLine2: 'Shoreditch',
      city: 'London',
      country: 'United Kingdom',
      postcode: 'E1 6AN',
      notes: 'Prefers communication via secure messaging after 5pm.',
    },
    notifications: {
      documentUpdates: true,
      onboarding: true,
      marketing: false,
      messaging: true,
    },
    security: {
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      lastPasswordChange: '28 days ago',
      devices: [
        { id: 'd1', label: 'Chrome on MacBook', lastSeen: 'Today 09:21', ip: '82.12.44.10' },
        { id: 'd2', label: 'iPhone 15', lastSeen: 'Yesterday 19:02', ip: '82.12.44.10' },
      ],
    },
  };

  const staffSettingsState = {
    profile: {
      fullName: 'Sarah Solicitor',
      email: 'solicitor@aurus.com',
      role: 'SOLICITOR',
      avatarUrl: null as string | null,
    },
    security: {
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      lastPasswordChange: null,
      devices: [],
    },
  };

  let notificationsState = [
    {
      id: 'n1',
      type: 'STATUS_CHANGED',
      channel: 'IN_APP',
      payload: {
        event: 'PAYMENT_NOTIFICATION_SENT',
        investorName: 'John Investor',
        investorEmail: 'investor@aurus.com',
        note: 'Wire transfer sent. Ref: ABC-123.',
      },
      createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      readAt: null,
      isRead: false,
    },
    {
      id: 'n2',
      type: 'SIGNATURE_READY',
      channel: 'IN_APP',
      payload: {
        docType: 'SUBSCRIPTION',
      },
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      readAt: null,
      isRead: false,
    },
  ];

  // Auth
  mock.onPost('/auth/login').reply(200, {
    user: { id: 'u1', email: 'admin@aurus.com', role: 'ADMIN', fullName: 'Super Admin' },
    accessToken: 'mock-jwt-token'
  });

  mock.onPost('/auth/first-login/password').reply((config) => {
    const formData = config.data as any;
    const token = formData?.get?.('token');
    const newPassword = formData?.get?.('newPassword');
    const avatar = formData?.get?.('avatar');
    if (!token || !newPassword) {
      return [400, { message: 'Invalid onboarding payload.' }];
    }
    if (!['INVESTOR', 'SOLICITOR', 'MARKETING', 'SUPER_ADMIN', 'BROKER'].includes(currentUser.role) && !avatar) {
      return [400, { message: 'Profile image is required during onboarding.' }];
    }
    if (avatar) {
      currentUser.avatarUrl = `https://placehold.co/160x160?text=JI&t=${Date.now()}`;
      settingsState.profile.avatarUrl = currentUser.avatarUrl;
    }
    return [200, {
      mfaRequired: true,
      tempToken: 'mock-temp-2fa-token',
      mfaMethod: 'EMAIL_OTP',
      email: currentUser.email,
    }];
  });

  mock.onPost('/auth/2fa/verify').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    if (payload?.token !== 'mock-temp-2fa-token') {
      return [401, { message: 'Invalid or expired token' }];
    }
    if (payload?.code !== '123456') {
      return [401, { message: 'Invalid security code' }];
    }
    return [200, { success: true }];
  });

  mock.onPost('/auth/2fa/resend').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    if (payload?.token !== 'mock-temp-2fa-token') {
      return [401, { message: 'Invalid or expired token' }];
    }
    return [200, {
      mfaRequired: true,
      tempToken: 'mock-temp-2fa-token',
      mfaMethod: 'EMAIL_OTP',
      email: currentUser.email,
    }];
  });

  // Users
  mock.onGet('/users').reply(() => {
    const rows = usersState.map((user) => ({
      ...user,
      status: 'ACTIVE',
      lastLogin: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      encryptionKeyReady: !!messagingKeyDirectory[user.id],
    }));
    return [200, rows];
  });

  mock.onGet('/users/solicitors').reply(() => {
    const solicitors = usersState
      .filter((user) => user.role === 'SOLICITOR')
      .map((user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName || user.email.split('@')[0],
      }));
    return [200, solicitors];
  });

  mock.onGet('/users/me').reply(() => {
    return [200, {
      ...currentUser,
      encryptionKeyReady: !!messagingKeyDirectory[currentUser.id],
    }];
  });

  mock.onGet('/users/encryption-key-gaps').reply(() => {
    const missing = usersState
      .filter((user) => !messagingKeyDirectory[user.id])
      .map((user) => ({
        ...user,
        fullName: user.fullName || user.email.split('@')[0],
        lastLogin: null,
        encryptionKeyReady: false,
      }));
    return [200, { missingCount: missing.length, users: missing }];
  });

  mock.onGet('/users/me/settings').reply(() => {
    const activeUser = usersById[currentUser.id] || currentUser;
    return [
      200,
      {
        ...staffSettingsState,
        profile: {
          ...staffSettingsState.profile,
          fullName: activeUser.fullName || activeUser.email.split('@')[0],
          email: activeUser.email,
          role: activeUser.role,
          avatarUrl: currentUser.avatarUrl ?? staffSettingsState.profile.avatarUrl,
        },
      },
    ];
  });

  mock.onPatch('/users/me/settings/security').reply(() => {
    staffSettingsState.security = {
      ...staffSettingsState.security,
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    };
    return [200, staffSettingsState.security];
  });

  mock.onPost('/users/me/avatar').reply((config) => {
    const formData = config.data as any;
    const file = formData?.get?.('avatar');
    if (!file) {
      return [400, { message: 'Profile image is required.' }];
    }

    const avatarUrl = `https://placehold.co/160x160?text=AV&t=${Date.now()}`;
    currentUser.avatarUrl = avatarUrl;
    settingsState.profile.avatarUrl = avatarUrl;
    staffSettingsState.profile.avatarUrl = avatarUrl;

    return [200, {
      avatarUrl,
      mimeType: 'image/webp',
      updatedAt: new Date().toISOString(),
    }];
  });

  // Investor Settings
  mock.onGet('/investors/me/settings').reply(200, settingsState);

  mock.onPatch('/investors/me/settings/profile').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    settingsState.profile = { ...settingsState.profile, ...payload };
    return [200, settingsState.profile];
  });

  mock.onPatch('/investors/me/settings/notifications').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    settingsState.notifications = { ...settingsState.notifications, ...payload };
    return [200, settingsState.notifications];
  });

  mock.onPatch('/investors/me/settings/security').reply(() => {
    settingsState.security = {
      ...settingsState.security,
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
    };
    return [200, settingsState.security];
  });

  mock.onGet('/notifications/me').reply(() => {
    return [200, notificationsState];
  });

  mock.onPatch('/notifications/me/read-all').reply(() => {
    const nowIso = new Date().toISOString();
    notificationsState = notificationsState.map((notification) => ({
      ...notification,
      isRead: true,
      readAt: nowIso,
    }));
    return [200, { updatedCount: notificationsState.length, readAt: nowIso, isRead: true }];
  });

  mock.onDelete('/notifications/me/clear-all').reply(() => {
    const deletedCount = notificationsState.length;
    notificationsState = [];
    return [200, { deletedCount }];
  });

  mock.onPatch(/\/notifications\/[^/]+\/read/).reply((config) => {
    const idMatch = config.url?.match(/\/notifications\/([^/]+)\/read/);
    const id = idMatch?.[1];
    if (!id) {
      return [404, { message: 'Notification not found' }];
    }

    const index = notificationsState.findIndex((notification) => notification.id === id);
    if (index === -1) {
      return [404, { message: 'Notification not found' }];
    }

    const nowIso = new Date().toISOString();
    notificationsState[index] = {
      ...notificationsState[index],
      isRead: true,
      readAt: nowIso,
    };

    return [200, { id, readAt: nowIso, isRead: true }];
  });

  mock.onGet('/messaging/threads').reply(() => {
    const threads = messagingThreadsState
      .map((thread) => {
        const investor = investorsState.find((item) => item.id === thread.investorId);
        const messages = messagingMessagesState[thread.id] || [];
        const lastMessage = messages[messages.length - 1] || null;
        const createdBy = usersById[thread.createdByUserId];
        const assignedSolicitor = investor?.assignedSolicitorId ? usersById[investor.assignedSolicitorId] : null;

        return {
          id: thread.id,
          subject: thread.subject,
          status: thread.status,
          createdAt: thread.createdAt,
          investor: {
            id: investor?.id || thread.investorId,
            fullName: investor?.fullName || 'Investor',
            email: investor?.user?.email || null,
          },
          assignedSolicitor: assignedSolicitor
            ? { id: assignedSolicitor.id, email: assignedSolicitor.email }
            : null,
          createdBy: {
            id: createdBy?.id || thread.createdByUserId,
            email: createdBy?.email || 'unknown@aurus.com',
            role: createdBy?.role || 'INVESTOR',
          },
          messageCount: messages.length,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                body: messagePreview(lastMessage),
                createdAt: lastMessage.createdAt,
                sentAt: lastMessage.sentAt || lastMessage.createdAt,
                notifiedAt: lastMessage.notifiedAt || null,
                seenAt: lastMessage.seenAt || null,
                deliveryState: resolveDeliveryState(lastMessage),
                senderUserId: lastMessage.senderUserId,
                kind: lastMessage.kind || 'TEXT',
                attachment: lastMessage.attachment || null,
                senderUser: usersById[lastMessage.senderUserId] || {
                  id: lastMessage.senderUserId,
                  email: 'unknown@aurus.com',
                  role: 'INVESTOR',
                },
              }
            : null,
        };
      })
      .sort((a, b) => {
        const aTime = new Date(a.lastMessage?.createdAt || a.createdAt).getTime();
        const bTime = new Date(b.lastMessage?.createdAt || b.createdAt).getTime();
        return bTime - aTime;
      });

    return [200, threads];
  });

  mock.onPost('/messaging/threads').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    const investorId = payload.investorId || 'i1';
    const investor = investorsState.find((item) => item.id === investorId);
    if (!investor) {
      return [400, { message: 'Investor not found' }];
    }

    const subject = typeof payload.subject === 'string' && payload.subject.trim().length > 0
      ? payload.subject.trim().slice(0, 120)
      : 'General Inquiry';
    const createdAt = new Date().toISOString();
    const id = `t${++threadSeq}`;
    const thread = {
      id,
      investorId,
      createdByUserId: currentUser.id,
      subject,
      status: 'OPEN',
      createdAt,
    };
    messagingThreadsState.unshift(thread);
    messagingMessagesState[id] = [];

    return [200, {
      id,
      subject,
      status: 'OPEN',
      createdAt,
      investor: {
        id: investor.id,
        fullName: investor.fullName,
        email: investor.user?.email || null,
      },
      assignedSolicitor: investor.assignedSolicitor
        ? { id: investor.assignedSolicitor.id, email: investor.assignedSolicitor.email }
        : null,
      createdBy: {
        id: currentUser.id,
        email: currentUser.email,
        role: currentUser.role,
      },
      messageCount: 0,
      lastMessage: null,
    }];
  });

  mock.onPost('/messaging/keys/me').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    const publicKey =
      typeof payload.publicKey === 'string' ? payload.publicKey.trim() : '';

    if (!publicKey) {
      return [400, { message: 'publicKey is required.' }];
    }

    const nowIso = new Date().toISOString();
    messagingKeyDirectory[currentUser.id] = {
      algorithm: 'RSA-OAEP-256',
      publicKey,
      privateKey: null,
      keySource: 'CLIENT',
      updatedAt: nowIso,
    };

    return [200, {
      userId: currentUser.id,
      algorithm: 'RSA-OAEP-256',
      publicKey,
      updatedAt: nowIso,
    }];
  });

  mock.onGet('/messaging/keys/me').reply(() => {
    const current = messagingKeyDirectory[currentUser.id];
    if (!current) {
      return [200, null];
    }
    return [200, {
      userId: currentUser.id,
      algorithm: current.algorithm,
      publicKey: current.publicKey,
      keySource: current.keySource || 'CLIENT',
      hasEscrowPrivateKey: !!current.privateKey,
      updatedAt: current.updatedAt,
    }];
  });

  mock.onGet('/messaging/keys/me/private').reply(() => {
    const current = messagingKeyDirectory[currentUser.id];
    if (!current?.privateKey) {
      return [200, null];
    }

    return [200, {
      userId: currentUser.id,
      algorithm: current.algorithm,
      publicKey: current.publicKey,
      privateKey: current.privateKey,
      keySource: current.keySource || 'SERVER_ESCROW',
      updatedAt: current.updatedAt,
    }];
  });

  mock.onGet(/\/messaging\/threads\/[^/]+\/key-bundle/).reply((config) => {
    const match = config.url?.match(/\/messaging\/threads\/([^/]+)\/key-bundle/);
    const threadId = match?.[1];
    const thread = messagingThreadsState.find((item) => item.id === threadId);
    if (!thread) {
      return [404, { message: 'Message thread not found' }];
    }

    const investor = investorsState.find((item) => item.id === thread.investorId);
    const participantIds = new Set<string>([
      thread.createdByUserId,
      investor?.assignedSolicitorId || '',
      usersState.find((user) => user.role === 'INVESTOR')?.id || '',
    ]);
    participantIds.delete('');

    const entries = Array.from(participantIds).map((userId) => {
      const user = usersById[userId];
      let key = messagingKeyDirectory[userId];
      if (!key) {
        const nowIso = new Date().toISOString();
        key = {
          algorithm: 'RSA-OAEP-256',
          publicKey: btoa(`${userId}-mock-public-key`),
          privateKey: btoa(`${userId}-mock-private-key`),
          keySource: 'SERVER_ESCROW',
          updatedAt: nowIso,
        };
        messagingKeyDirectory[userId] = key;
      }
      return {
        userId,
        email: user?.email || `${userId}@aurus.com`,
        role: user?.role || 'INVESTOR',
        hasKey: !!key,
        algorithm: key?.algorithm || null,
        publicKey: key?.publicKey || null,
        keySource: key?.keySource || null,
      };
    });

    return [200, entries];
  });

  mock.onGet(/\/messaging\/threads\/[^/]+\/messages/).reply((config) => {
    const match = config.url?.match(/\/messaging\/threads\/([^/]+)\/messages/);
    const threadId = match?.[1];
    if (!threadId || !messagingThreadsState.some((thread) => thread.id === threadId)) {
      return [404, { message: 'Message thread not found' }];
    }

    const messages = (messagingMessagesState[threadId] || []).map((item) => {
      const recipientEnvelope = item.recipientEnvelopes?.find(
        (envelope) => envelope.recipientUserId === currentUser.id,
      );

      if ((item.encryptionVersion || 0) > 0) {
        return {
          id: item.id,
          body: null,
          encryptionVersion: item.encryptionVersion || 1,
          contentKind: item.contentKind || 'TEXT',
          ciphertext: item.ciphertext || null,
          nonce: item.nonce || null,
          recipientEnvelope: recipientEnvelope || null,
          createdAt: item.createdAt,
          sentAt: item.sentAt || item.createdAt,
          notifiedAt: item.notifiedAt || null,
          seenAt: item.seenAt || null,
          deliveryState: resolveDeliveryState(item),
          senderUserId: item.senderUserId,
          senderUser: usersById[item.senderUserId] || {
            id: item.senderUserId,
            email: 'unknown@aurus.com',
            role: 'INVESTOR',
          },
        };
      }

      return {
        id: item.id,
        body: item.kind === 'ATTACHMENT' ? messagePreview(item) : item.body,
        encryptionVersion: 0,
        contentKind: item.kind || 'TEXT',
        createdAt: item.createdAt,
        sentAt: item.sentAt || item.createdAt,
        notifiedAt: item.notifiedAt || null,
        seenAt: item.seenAt || null,
        deliveryState: resolveDeliveryState(item),
        senderUserId: item.senderUserId,
        kind: item.kind || 'TEXT',
        attachment: item.attachment || null,
        senderUser: usersById[item.senderUserId] || {
          id: item.senderUserId,
          email: 'unknown@aurus.com',
          role: 'INVESTOR',
        },
      };
    });

    return [200, messages];
  });

  mock.onPost(/\/messaging\/threads\/[^/]+\/seen/).reply((config) => {
    const match = config.url?.match(/\/messaging\/threads\/([^/]+)\/seen/);
    const threadId = match?.[1];
    if (!threadId || !messagingThreadsState.some((thread) => thread.id === threadId)) {
      return [404, { message: 'Message thread not found' }];
    }

    const seenAt = new Date().toISOString();
    const threadMessages = messagingMessagesState[threadId] || [];
    const unreadIncoming = threadMessages.filter(
      (item) => item.senderUserId !== currentUser.id && !item.seenAt,
    );

    if (!unreadIncoming.length) {
      return [200, { updatedCount: 0, seenAt: null, messageIds: [] }];
    }

    messagingMessagesState[threadId] = threadMessages.map((item) => {
      if (item.senderUserId === currentUser.id || item.seenAt) return item;
      return {
        ...item,
        seenAt,
        deliveryState: 'SEEN' as const,
      };
    });

    return [200, {
      updatedCount: unreadIncoming.length,
      seenAt,
      messageIds: unreadIncoming.map((item) => item.id),
    }];
  });

  mock.onPost(/\/messaging\/threads\/[^/]+\/messages/).reply((config) => {
    const match = config.url?.match(/\/messaging\/threads\/([^/]+)\/messages/);
    const threadId = match?.[1];
    if (!threadId || !messagingThreadsState.some((thread) => thread.id === threadId)) {
      return [404, { message: 'Message thread not found' }];
    }

    const payload = JSON.parse(config.data || '{}');
    const ciphertext =
      typeof payload.ciphertext === 'string' ? payload.ciphertext.trim() : '';
    const nonce = typeof payload.nonce === 'string' ? payload.nonce.trim() : '';
    const contentKind: 'TEXT' | 'ATTACHMENT' =
      payload.contentKind === 'ATTACHMENT' ? 'ATTACHMENT' : 'TEXT';
    const recipientEnvelopes = Array.isArray(payload.recipientEnvelopes)
      ? payload.recipientEnvelopes
          .filter((item: any) => item && typeof item.recipientUserId === 'string')
          .map((item: any) => ({
            recipientUserId: String(item.recipientUserId),
            encryptedKey: String(item.encryptedKey || ''),
            keyAlgorithm: String(item.keyAlgorithm || 'RSA-OAEP-256'),
          }))
      : [];

    if (!ciphertext || !nonce || !recipientEnvelopes.length) {
      return [400, { message: 'Encrypted payload is required.' }];
    }

    const nowIso = new Date().toISOString();
    const message = {
      id: `m${++messageSeq}`,
      threadId,
      senderUserId: currentUser.id,
      body: '[Encrypted message]',
      encryptionVersion: 1,
      contentKind,
      ciphertext,
      nonce,
      recipientEnvelopes,
      kind: contentKind as 'TEXT' | 'ATTACHMENT',
      attachment: null,
      createdAt: nowIso,
      sentAt: nowIso,
      notifiedAt: nowIso,
      seenAt: null,
      deliveryState: 'NOTIFIED' as const,
    };
    messagingMessagesState[threadId] = [...(messagingMessagesState[threadId] || []), message];

    return [200, {
      id: message.id,
      threadId: message.threadId,
      body: null,
      encryptionVersion: message.encryptionVersion,
      contentKind: message.contentKind,
      ciphertext: message.ciphertext,
      nonce: message.nonce,
      recipientEnvelope:
        message.recipientEnvelopes.find(
          (envelope) => envelope.recipientUserId === currentUser.id,
        ) || null,
      createdAt: message.createdAt,
      sentAt: message.sentAt,
      notifiedAt: message.notifiedAt,
      seenAt: message.seenAt,
      deliveryState: message.deliveryState,
      senderUserId: message.senderUserId,
      senderUser: {
        id: currentUser.id,
        email: currentUser.email,
        role: currentUser.role,
      },
    }];
  });

  mock.onPost(/\/messaging\/threads\/[^/]+\/attachments/).reply((config) => {
    const match = config.url?.match(/\/messaging\/threads\/([^/]+)\/attachments/);
    const threadId = match?.[1];
    if (!threadId || !messagingThreadsState.some((thread) => thread.id === threadId)) {
      return [404, { message: 'Message thread not found' }];
    }

    const formData = config.data as any;
    const file = formData?.get?.('file');
    const fileNameRaw = formData?.get?.('fileName');
    const mimeTypeRaw = formData?.get?.('mimeType');
    const fileName = typeof fileNameRaw === 'string' && fileNameRaw.trim().length > 0
      ? fileNameRaw.trim()
      : file?.name || 'Attachment.enc';
    const mimeType = typeof mimeTypeRaw === 'string' && mimeTypeRaw.trim().length > 0
      ? mimeTypeRaw.trim()
      : file?.type || 'application/octet-stream';
    const size = typeof file?.size === 'number' ? file.size : 0;

    return [200, {
      id: `doc-${Date.now()}`,
      fileName,
      mimeType,
      sizeBytes: String(size),
      createdAt: new Date().toISOString(),
    }];
  });

  const ensureAdmin = (): [number, any] | null => {
    if (currentUser.role !== 'ADMIN') {
      return [403, { message: 'Insufficient permissions' }];
    }
    return null;
  };

  const buildMailTemplateResponse = (key: string) => {
    const defaults = mailTemplateDefaults.find((item) => item.key === key);
    if (!defaults) return null;
    const override = mailTemplateOverrides[key];
    const subject = override?.subject || defaults.subject;
    const htmlBody = override?.htmlBody || defaults.htmlBody;
    const fromName = override?.fromName || defaults.fromName;
    const isEnabled = override?.isEnabled ?? true;
    const isCustomized = Boolean(
      override &&
        (subject !== defaults.subject ||
          htmlBody !== defaults.htmlBody ||
          fromName !== defaults.fromName ||
          isEnabled !== true),
    );
    return {
      key: defaults.key,
      label: defaults.label,
      description: defaults.description,
      sampleVariables: defaults.sampleVariables,
      subject,
      htmlBody,
      fromName,
      isEnabled,
      defaultSubject: defaults.subject,
      defaultHtmlBody: defaults.htmlBody,
      defaultFromName: defaults.fromName,
      isCustomized,
      updatedAt: override?.updatedAt || null,
      updatedByUserId: override?.updatedByUserId || null,
    };
  };

  mock.onGet('/mail/templates').reply(() => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    return [200, mailTemplateDefaults.map((item) => buildMailTemplateResponse(item.key)!).filter(Boolean)];
  });

  mock.onPost('/mail/templates/assets/upload').reply((config) => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    const formData = config.data as any;
    const file = formData?.get?.('file');
    const kindRaw = formData?.get?.('kind');
    const kind = kindRaw === 'banner' ? 'banner' : 'logo';
    const fileName = typeof file?.name === 'string' ? file.name : `${kind}.png`;
    const safeName = encodeURIComponent(fileName.replace(/\s+/g, '-'));

    const storageKey = `mail-assets/${kind}/${safeName}`;
    const token = `mock-${Date.now()}-${kind}`;
    const s3Url = `https://mock-assets-bucket.s3.us-east-1.amazonaws.com/${storageKey}`;
    const proxyUrl = `http://localhost:3000/api/v1/mail/assets/${token}`;

    return [200, {
      kind,
      token,
      storageKey,
      url: s3Url,
      s3Url,
      proxyUrl,
      mimeType: typeof file?.type === 'string' ? file.type : 'image/png',
      sizeBytes: typeof file?.size === 'number' ? file.size : 0,
    }];
  });

  mock.onGet(/\/mail\/templates\/[^/]+$/).reply((config) => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    const key = config.url?.match(/\/mail\/templates\/([^/]+)$/)?.[1] || '';
    const template = buildMailTemplateResponse(key);
    if (!template) {
      return [400, { message: `Unsupported mail template key: ${key}` }];
    }
    return [200, template];
  });

  mock.onPatch(/\/mail\/templates\/[^/]+$/).reply((config) => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    const key = config.url?.match(/\/mail\/templates\/([^/]+)$/)?.[1] || '';
    const defaults = mailTemplateDefaults.find((item) => item.key === key);
    if (!defaults) {
      return [400, { message: `Unsupported mail template key: ${key}` }];
    }

    const payload = JSON.parse(config.data || '{}');
    if (typeof payload.subject !== 'string' || !payload.subject.trim()) {
      return [400, { message: 'subject must be a non-empty string.' }];
    }
    if (typeof payload.htmlBody !== 'string' || !payload.htmlBody.trim()) {
      return [400, { message: 'htmlBody must be a non-empty string.' }];
    }
    if (typeof payload.isEnabled !== 'boolean') {
      return [400, { message: 'isEnabled must be a boolean.' }];
    }

    const fromNameRaw = payload.fromName;
    const fromName =
      typeof fromNameRaw === 'string' && fromNameRaw.trim().length > 0
        ? fromNameRaw.trim()
        : defaults.fromName;

    mailTemplateOverrides[key] = {
      subject: payload.subject.trim(),
      htmlBody: payload.htmlBody.trim(),
      fromName,
      isEnabled: payload.isEnabled,
      updatedAt: new Date().toISOString(),
      updatedByUserId: currentUser.id,
    };

    return [200, buildMailTemplateResponse(key)!];
  });

  mock.onPost(/\/mail\/templates\/[^/]+\/reset/).reply((config) => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    const key = config.url?.match(/\/mail\/templates\/([^/]+)\/reset/)?.[1] || '';
    if (!mailTemplateDefaults.some((item) => item.key === key)) {
      return [400, { message: `Unsupported mail template key: ${key}` }];
    }

    delete mailTemplateOverrides[key];
    return [200, buildMailTemplateResponse(key)!];
  });

  mock.onPost(/\/mail\/templates\/[^/]+\/test-send/).reply((config) => {
    const adminError = ensureAdmin();
    if (adminError) return adminError;

    const key = config.url?.match(/\/mail\/templates\/([^/]+)\/test-send/)?.[1] || '';
    if (!mailTemplateDefaults.some((item) => item.key === key)) {
      return [400, { message: `Unsupported mail template key: ${key}` }];
    }

    const payload = JSON.parse(config.data || '{}');
    const toEmail = typeof payload?.toEmail === 'string' ? payload.toEmail.trim().toLowerCase() : '';
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return [400, { message: 'A valid toEmail is required.' }];
    }

    return [200, { success: true, key, toEmail, message: 'Test email queued for delivery.' }];
  });

  // Investors
  mock.onGet('/investors').reply(200, investorsState);

  mock.onPost('/investors/send-reminders').reply((config) => {
    const payload = JSON.parse(config.data || '{}');
    const investorIds = Array.isArray(payload?.investorIds)
      ? payload.investorIds.filter((id: unknown) => typeof id === 'string' && id.trim().length > 0)
      : [];

    if (!investorIds.length) {
      return [400, { message: 'At least one investor id is required.' }];
    }

    const found = investorsState.filter((investor) => investorIds.includes(investor.id));
    if (!found.length) {
      return [404, { message: 'No eligible investors found for reminders.' }];
    }

    return [200, {
      requestedCount: investorIds.length,
      eligibleCount: found.length,
      sentCount: found.length,
      failedCount: 0,
      sentInvestorIds: found.map((investor) => investor.id),
      failedInvestorIds: [],
    }];
  });

  mock.onGet(/\/documents\/[^/]+\/download-url/).reply((config) => {
    const id = config.url?.match(/\/documents\/([^/]+)\/download-url/)?.[1] || 'document';
    return [200, { url: `https://example.com/mock-download/${id}` }];
  });

  // Documents
  mock.onGet('/documents').reply((config) => {
    const folderKey =
      typeof (config.params as any)?.folderKey === 'string'
        ? (config.params as any).folderKey
        : null;
    const investorId =
      typeof (config.params as any)?.investorId === 'string'
        ? (config.params as any).investorId
        : null;
    const search =
      typeof (config.params as any)?.search === 'string'
        ? (config.params as any).search
        : null;

    const filtered = documentsState
      .filter((document) => (folderKey ? document.folderKey === folderKey : true))
      .filter((document) =>
        folderKey === 'REPORTS' ? reportDocTypes.has(document.docType) : true,
      )
      .filter((document) => (investorId ? document.investorId === investorId : true))
      .filter((document) =>
        search
          ? document.fileName.toLowerCase().includes(search.trim().toLowerCase())
          : true,
      )
      .map((document) => {
        const investor = investorsState.find((item) => item.id === document.investorId);
        return {
          ...document,
          investor: investor
            ? {
                id: investor.id,
                fullName: investor.fullName,
                email: investor.user?.email || null,
              }
            : null,
        };
      });

    return [200, filtered];
  });

  mock.onPost('/documents/upload').reply((config) => {
    const formData = config.data as any;
    const file = formData?.get?.('file');
    const investorIdRaw = formData?.get?.('investorId');
    const folderKeyRaw = formData?.get?.('folderKey');
    const docTypeRaw = formData?.get?.('docType');

    const investorId = typeof investorIdRaw === 'string' ? investorIdRaw.trim() : '';
    const folderKey = typeof folderKeyRaw === 'string' ? folderKeyRaw.trim() : '';
    if (!file || !investorId || !folderKey) {
      return [400, { message: 'file, investorId and folderKey are required.' }];
    }

    const createdAt = new Date().toISOString();
    const nextDocument = {
      id: `d${documentsState.length + 1}`,
      investorId,
      folderKey,
      fileName: typeof file?.name === 'string' ? file.name : 'upload.bin',
      mimeType: typeof file?.type === 'string' && file.type ? file.type : 'application/octet-stream',
      sizeBytes: String(typeof file?.size === 'number' ? file.size : 0),
      docType: typeof docTypeRaw === 'string' && docTypeRaw.trim().length > 0 ? docTypeRaw.trim() : 'GENERIC',
      accessLevel: folderKey === 'REPORTS' ? 'INTERNAL_REVIEW' : 'INVESTOR_VISIBLE',
      createdAt,
    };
    documentsState = [nextDocument, ...documentsState];

    return [200, nextDocument];
  });

  mock.onPost(/\/documents\/[^/]+\/reports\/send/).reply((config) => {
    const id = config.url?.match(/\/documents\/([^/]+)\/reports\/send/)?.[1] || '';
    const index = documentsState.findIndex((doc) => doc.id === id);
    if (index < 0) {
      return [404, { message: 'Document not found' }];
    }

    const doc = documentsState[index];
    if (doc.folderKey !== 'REPORTS') {
      return [400, { message: 'Only report documents can be sent.' }];
    }
    if (doc.accessLevel !== 'INTERNAL_REVIEW') {
      return [400, { message: 'This report is already sent or not pending review.' }];
    }

    const updated = { ...doc, accessLevel: 'INVESTOR_VISIBLE' };
    documentsState[index] = updated;
    return [200, { success: true, message: 'Report sent to investor successfully.', document: updated }];
  });

  // Pass through everything else to actual API if not mocked
  mock.onAny().passThrough();
};
