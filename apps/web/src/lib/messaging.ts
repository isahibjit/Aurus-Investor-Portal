import { 
  RawThreadMessage, 
  ThreadMessage, 
  DecryptedMessagePayload 
} from '../types/messaging';

export const formatRelativeTime = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const deltaSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (deltaSeconds < 60) return 'just now';
  if (deltaSeconds < 3600) return `${Math.floor(deltaSeconds / 60)}m ago`;
  if (deltaSeconds < 86400) return `${Math.floor(deltaSeconds / 3600)}h ago`;
  if (deltaSeconds < 604800) return `${Math.floor(deltaSeconds / 86400)}d ago`;
  return new Date(value).toLocaleDateString();
};

export const formatAttachmentSize = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return 'Attachment';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
};

export const getDisplayName = (name?: string | null, email?: string | null, fallback = 'User') => {
  const cleanedName = typeof name === 'string' ? name.trim() : '';
  if (cleanedName) return cleanedName;

  const cleanedEmail = typeof email === 'string' ? email.trim() : '';
  if (!cleanedEmail) return fallback;

  const local = cleanedEmail.split('@')[0]?.trim();
  if (!local) return cleanedEmail;
  return local.replace(/[._-]+/g, ' ');
};

export const getNameInitial = (name?: string | null, email?: string | null) => {
  const label = getDisplayName(name, email);
  const first = label.trim().charAt(0);
  return first ? first.toUpperCase() : 'U';
};

export const getSenderInitial = (email?: string | null) => {
  return getNameInitial(undefined, email);
};

export const resolveDeliveryState = (message: ThreadMessage) => {
  if (message.seenAt || message.deliveryState === 'SEEN') return 'SEEN' as const;
  if (message.notifiedAt || message.deliveryState === 'NOTIFIED') return 'NOTIFIED' as const;
  return 'SENT' as const;
};

export const formatDeliveryLabel = (message: ThreadMessage) => {
  const state = resolveDeliveryState(message);
  if (state === 'SEEN') return 'Seen';
  if (state === 'NOTIFIED') return 'Delivered';
  return 'Sent';
};

export const normalizePlainMessage = (message: RawThreadMessage): ThreadMessage => {
  const legacyAttachment = message.attachment || null;
  return {
    id: message.id,
    body: typeof message.body === 'string' ? message.body : '',
    createdAt: message.createdAt,
    sentAt: message.sentAt,
    notifiedAt: message.notifiedAt,
    seenAt: message.seenAt,
    deliveryState: message.deliveryState,
    senderUserId: message.senderUserId,
    kind: legacyAttachment ? 'ATTACHMENT' : 'TEXT',
    attachment: legacyAttachment ? {
        ...legacyAttachment,
        caption: legacyAttachment.caption || null
    } : null,
    senderUser: message.senderUser,
  };
};

export const normalizeDecryptedMessage = (
  message: RawThreadMessage,
  payload: DecryptedMessagePayload,
): ThreadMessage => {
  if (payload.kind === 'TEXT') {
    return {
      id: message.id,
      body: typeof payload.text === 'string' ? payload.text : '',
      createdAt: message.createdAt,
      sentAt: message.sentAt,
      notifiedAt: message.notifiedAt,
      seenAt: message.seenAt,
      deliveryState: message.deliveryState,
      senderUserId: message.senderUserId,
      kind: 'TEXT',
      attachment: null,
      senderUser: message.senderUser,
    };
  }

  const caption =
    typeof payload.caption === 'string' && payload.caption.trim().length > 0
      ? payload.caption.trim()
      : null;

  return {
    id: message.id,
    body: caption || `[Attachment] ${payload.attachment.originalFileName}`,
    createdAt: message.createdAt,
    sentAt: message.sentAt,
    notifiedAt: message.notifiedAt,
    seenAt: message.seenAt,
    deliveryState: message.deliveryState,
    senderUserId: message.senderUserId,
    kind: 'ATTACHMENT',
    attachment: {
      documentId: payload.attachment.documentId,
      fileName: payload.attachment.originalFileName,
      mimeType: payload.attachment.originalMimeType,
      sizeBytes: payload.attachment.originalSizeBytes,
      caption,
      fileKey: payload.attachment.fileKey,
      fileNonce: payload.attachment.fileNonce,
    },
    senderUser: message.senderUser,
  };
};
