const STORAGE_PREFIX = 'aurus:e2ee:v1';

export type ContentKind = 'TEXT' | 'ATTACHMENT';

export type RecipientKey = {
  userId: string;
  publicKey: string;
  algorithm?: string | null;
};

export type EncryptedEnvelopeRequest = {
  contentKind: ContentKind;
  cipherAlgorithm: 'AES-GCM-256';
  nonce: string;
  ciphertext: string;
  recipientEnvelopes: Array<{
    recipientUserId: string;
    encryptedKey: string;
    keyAlgorithm: 'RSA-OAEP-256';
  }>;
};

type StoredKeyPair = {
  publicKey: string;
  privateKey: string;
};

const assertCryptoAvailable = () => {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto is unavailable in this browser context.');
  }
};

const keyStorageKey = (userId: string) => `${STORAGE_PREFIX}:${userId}:keypair`;

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const fromBase64 = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const storeKeyPair = (userId: string, keyPair: StoredKeyPair) => {
  localStorage.setItem(keyStorageKey(userId), JSON.stringify(keyPair));
};

const readStoredKeyPair = (userId: string): StoredKeyPair | null => {
  const raw = localStorage.getItem(keyStorageKey(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.publicKey === 'string' &&
      typeof parsed.privateKey === 'string'
    ) {
      return {
        publicKey: parsed.publicKey,
        privateKey: parsed.privateKey,
      };
    }
  } catch {
    return null;
  }
  return null;
};

const generateKeyPair = async (): Promise<StoredKeyPair> => {
  assertCryptoAvailable();
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  );

  const [publicSpki, privatePkcs8] = await Promise.all([
    crypto.subtle.exportKey('spki', pair.publicKey),
    crypto.subtle.exportKey('pkcs8', pair.privateKey),
  ]);

  return {
    publicKey: toBase64(new Uint8Array(publicSpki)),
    privateKey: toBase64(new Uint8Array(privatePkcs8)),
  };
};

const importPublicKey = async (publicKeyB64: string) => {
  assertCryptoAvailable();
  return crypto.subtle.importKey(
    'spki',
    fromBase64(publicKeyB64),
    {
      name: 'RSA-OAEP',
      hash: 'SHA-256',
    },
    false,
    ['encrypt'],
  );
};

const importPrivateKey = async (privateKeyB64: string) => {
  assertCryptoAvailable();
  return crypto.subtle.importKey(
    'pkcs8',
    fromBase64(privateKeyB64),
    {
      name: 'RSA-OAEP',
      hash: 'SHA-256',
    },
    false,
    ['decrypt'],
  );
};

const createMessageCipher = async (payload: unknown) => {
  assertCryptoAvailable();
  const aesKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );

  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    aesKey,
    plaintext,
  );
  const rawKey = await crypto.subtle.exportKey('raw', aesKey);

  return {
    aesRawKey: new Uint8Array(rawKey),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
    nonce: toBase64(nonce),
  };
};

export const ensureUserEncryptionKeyPair = async (userId: string) => {
  const cached = readStoredKeyPair(userId);
  if (cached) {
    return cached;
  }

  const generated = await generateKeyPair();
  storeKeyPair(userId, generated);
  return generated;
};

export const getStoredUserEncryptionKeyPair = (userId: string) => {
  return readStoredKeyPair(userId);
};

export const setStoredUserEncryptionKeyPair = (
  userId: string,
  keyPair: { publicKey: string; privateKey: string },
) => {
  storeKeyPair(userId, keyPair);
};

export const getUserPublicKey = async (userId: string) => {
  const pair = await ensureUserEncryptionKeyPair(userId);
  return pair.publicKey;
};

export const encryptPayloadForRecipients = async (
  payload: unknown,
  recipients: RecipientKey[],
  contentKind: ContentKind,
): Promise<EncryptedEnvelopeRequest> => {
  if (!recipients.length) {
    throw new Error('No recipients were provided for encryption.');
  }

  const uniqueRecipients = new Map<string, RecipientKey>();
  recipients.forEach((recipient) => {
    if (!recipient.userId || !recipient.publicKey) return;
    uniqueRecipients.set(recipient.userId, recipient);
  });

  if (!uniqueRecipients.size) {
    throw new Error('No valid recipient public keys were found.');
  }

  const { aesRawKey, ciphertext, nonce } = await createMessageCipher(payload);

  const recipientEnvelopes = await Promise.all(
    Array.from(uniqueRecipients.values()).map(async (recipient) => {
      const publicKey = await importPublicKey(recipient.publicKey);
      const encryptedKey = await crypto.subtle.encrypt(
        { name: 'RSA-OAEP' },
        publicKey,
        aesRawKey,
      );

      return {
        recipientUserId: recipient.userId,
        encryptedKey: toBase64(new Uint8Array(encryptedKey)),
        keyAlgorithm: 'RSA-OAEP-256' as const,
      };
    }),
  );

  return {
    contentKind,
    cipherAlgorithm: 'AES-GCM-256',
    nonce,
    ciphertext,
    recipientEnvelopes,
  };
};

export const decryptMessageEnvelope = async <T>(
  userId: string,
  encrypted: {
    ciphertext?: string | null;
    nonce?: string | null;
    recipientEnvelope?: {
      encryptedKey?: string | null;
      keyAlgorithm?: string | null;
    } | null;
  },
): Promise<T> => {
  const stored = await ensureUserEncryptionKeyPair(userId);
  if (!encrypted.ciphertext || !encrypted.nonce) {
    throw new Error('Encrypted payload is incomplete.');
  }
  if (!encrypted.recipientEnvelope?.encryptedKey) {
    throw new Error('Encrypted key envelope is missing for this user.');
  }

  const privateKey = await importPrivateKey(stored.privateKey);
  const rawAesKey = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    fromBase64(encrypted.recipientEnvelope.encryptedKey),
  );

  const aesKey = await crypto.subtle.importKey(
    'raw',
    rawAesKey,
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );

  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(encrypted.nonce) },
    aesKey,
    fromBase64(encrypted.ciphertext),
  );

  return JSON.parse(new TextDecoder().decode(new Uint8Array(plaintext))) as T;
};

export const encryptAttachmentBinary = async (file: File) => {
  assertCryptoAvailable();
  const rawBytes = await file.arrayBuffer();

  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    rawBytes,
  );
  const rawKey = await crypto.subtle.exportKey('raw', key);

  const encryptedBlob = new Blob([ciphertext], {
    type: 'application/octet-stream',
  });
  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120);
  const encryptedFile = new File(
    [encryptedBlob],
    `${Date.now()}-${sanitizedName || 'attachment'}.enc`,
    { type: 'application/octet-stream' },
  );

  return {
    encryptedFile,
    fileKey: toBase64(new Uint8Array(rawKey)),
    fileNonce: toBase64(nonce),
  };
};

export const decryptAttachmentBinary = async (
  encryptedBuffer: ArrayBuffer,
  fileKey: string,
  fileNonce: string,
  outputMimeType: string,
) => {
  assertCryptoAvailable();
  const key = await crypto.subtle.importKey(
    'raw',
    fromBase64(fileKey),
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );

  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(fileNonce) },
    key,
    encryptedBuffer,
  );

  return new Blob([plaintext], {
    type: outputMimeType || 'application/octet-stream',
  });
};

export const triggerFileDownload = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};
