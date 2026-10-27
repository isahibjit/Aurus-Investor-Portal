export type MessagingThread = {
  id: string;
  subject: string;
  status: string;
  createdAt: string;
  investor: {
    id: string;
    fullName: string;
    email?: string | null;
    avatarUrl?: string | null;
  };
  assignedSolicitor?: {
    id: string;
    email: string;
    avatarUrl?: string | null;
  } | null;
  createdBy: {
    id: string;
    email: string;
    role: string;
    avatarUrl?: string | null;
  };
  messageCount: number;
  lastMessage?: {
    id: string;
    body: string;
    createdAt: string;
    sentAt?: string;
    notifiedAt?: string | null;
    seenAt?: string | null;
    deliveryState?: 'SENT' | 'NOTIFIED' | 'SEEN';
    senderUserId: string;
    senderUser: {
      id: string;
      email: string;
      role: string;
      avatarUrl?: string | null;
    };
  } | null;
};

export type ThreadMessage = {
  id: string;
  body: string;
  createdAt: string;
  sentAt?: string;
  notifiedAt?: string | null;
  seenAt?: string | null;
  deliveryState?: 'SENT' | 'NOTIFIED' | 'SEEN';
  senderUserId: string;
  kind: 'TEXT' | 'ATTACHMENT';
  attachment?: {
    documentId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: string;
    caption?: string | null;
    fileKey?: string;
    fileNonce?: string;
  } | null;
  senderUser: {
    id: string;
    email: string;
    role: string;
    avatarUrl?: string | null;
  };
  decryptionFailed?: boolean;
};

export type RawThreadMessage = {
  id: string;
  body?: string | null;
  createdAt: string;
  sentAt?: string;
  notifiedAt?: string | null;
  seenAt?: string | null;
  deliveryState?: 'SENT' | 'NOTIFIED' | 'SEEN';
  senderUserId: string;
  encryptionVersion?: number;
  contentKind?: 'TEXT' | 'ATTACHMENT';
  ciphertext?: string | null;
  nonce?: string | null;
  recipientEnvelope?: {
    recipientUserId: string;
    encryptedKey: string;
    keyAlgorithm: string;
  } | null;
  attachment?: {
    documentId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: string;
    caption?: string | null;
  } | null;
  senderUser: {
    id: string;
    email: string;
    role: string;
    avatarUrl?: string | null;
  };
};

export type DecryptedMessagePayload =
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

export type ThreadKeyBundleEntry = {
  userId: string;
  email: string;
  role: string;
  hasKey: boolean;
  algorithm?: string | null;
  publicKey?: string | null;
};

export type UserEncryptionKeyMeta = {
  updatedAt?: string | null;
};

export type InvestorOption = {
  id: string;
  fullName: string;
  user?: {
    email?: string;
  };
};
