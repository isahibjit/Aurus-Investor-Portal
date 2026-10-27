import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  generateKeyPairSync,
  randomBytes,
} from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../notifications/realtime.gateway';
import { DocumentService } from '../documents/documents.service';
import { AvatarService } from '../avatar/avatar.service';

type AuthUser = {
  sub: string;
  role: string;
};

type MessageDeliveryState = 'SENT' | 'NOTIFIED' | 'SEEN';
type MessageContentKind = 'TEXT' | 'ATTACHMENT';

type RecipientEnvelopeInput = {
  recipientUserId?: string;
  encryptedKey?: string;
  keyAlgorithm?: string;
};

type EncryptedMessageInput = {
  ciphertext?: string;
  nonce?: string;
  cipherAlgorithm?: string;
  contentKind?: MessageContentKind;
  recipientEnvelopes?: RecipientEnvelopeInput[];
};

type EncryptionKeyInput = {
  publicKey?: string;
  algorithm?: string;
  privateKey?: string;
};

type LegacyAttachmentPayload = {
  documentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  caption?: string | null;
};

@Injectable()
export class MessagingService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private realtimeGateway: RealtimeGateway,
    private documentService: DocumentService,
    private avatarService: AvatarService,
    private configService: ConfigService,
  ) {}

  private readonly logger = new Logger(MessagingService.name);
  private readonly privilegedRoles = new Set(['ADMIN']);
  private readonly maxAttachmentBytes = 20 * 1024 * 1024;
  private readonly attachmentPrefix = '__ATTACHMENT__:';
  private readonly defaultKeyAlgorithm = 'RSA-OAEP-256';
  private readonly paymentVerificationSubject = 'Payment Verification';

  async onModuleInit() {
    try {
      const users = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
      });

      await this.ensureEncryptionKeysForUsers(users.map((user) => user.id));
    } catch (error) {
      this.logger.error(
        'Secure messaging key backfill failed on module init.',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private getEscrowSecretKey() {
    const configuredSecret =
      this.configService.get<string>('MESSAGING_KEY_ESCROW_SECRET')?.trim() ||
      this.configService.get<string>('JWT_SECRET')?.trim();

    if (!configuredSecret) {
      throw new BadRequestException(
        'Secure messaging key escrow secret is not configured.',
      );
    }

    return createHash('sha256').update(configuredSecret).digest();
  }

  private wrapPrivateKey(privateKey: string) {
    const key = this.getEscrowSecretKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(privateKey, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString('base64')}.${authTag.toString('base64')}.${ciphertext.toString('base64')}`;
  }

  private unwrapPrivateKey(value: string) {
    const [ivB64, authTagB64, ciphertextB64] = value.split('.');
    if (!ivB64 || !authTagB64 || !ciphertextB64) {
      throw new BadRequestException('Stored private key format is invalid.');
    }

    const key = this.getEscrowSecretKey();
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextB64, 'base64')),
      decipher.final(),
    ]);
    return plaintext.toString('utf8');
  }

  private generateEscrowKeyPair() {
    const generated = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicExponent: 0x10001,
      publicKeyEncoding: {
        type: 'spki',
        format: 'der',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'der',
      },
    });

    return {
      algorithm: this.defaultKeyAlgorithm,
      publicKey: generated.publicKey.toString('base64'),
      privateKey: generated.privateKey.toString('base64'),
    };
  }

  private async ensureEncryptionKeysForUsers(userIds: string[]) {
    const normalizedUserIds = Array.from(
      new Set(
        userIds
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      ),
    );

    if (!normalizedUserIds.length) {
      return;
    }

    const existingKeys = await this.prisma.userEncryptionKey.findMany({
      where: { userId: { in: normalizedUserIds } },
      select: { userId: true },
    });
    const existingUserIds = new Set(existingKeys.map((item) => item.userId));

    const missingUserIds = normalizedUserIds.filter(
      (userId) => !existingUserIds.has(userId),
    );

    if (!missingUserIds.length) {
      return;
    }

    await Promise.all(
      missingUserIds.map(async (userId) => {
        const generated = this.generateEscrowKeyPair();
        const privateKeyWrapped = this.wrapPrivateKey(generated.privateKey);

        await this.prisma.userEncryptionKey.upsert({
          where: { userId },
          update: {
            algorithm: generated.algorithm,
            publicKey: generated.publicKey,
            privateKeyWrapped,
            keySource: 'SERVER_ESCROW',
          },
          create: {
            userId,
            algorithm: generated.algorithm,
            publicKey: generated.publicKey,
            privateKeyWrapped,
            keySource: 'SERVER_ESCROW',
          },
        });
      }),
    );
  }

  private sanitizeThreadSubject(subject: unknown) {
    const clean = typeof subject === 'string' ? subject.trim() : '';
    return clean.length > 0 ? clean.slice(0, 120) : 'General Inquiry';
  }

  private sanitizeCipherValue(
    value: unknown,
    fieldName: string,
    options: { maxLength: number },
  ) {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (!clean.length) {
      throw new BadRequestException(`${fieldName} is required.`);
    }
    if (clean.length > options.maxLength) {
      throw new BadRequestException(`${fieldName} exceeds the allowed length.`);
    }
    return clean;
  }

  private sanitizePublicKey(value: unknown) {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (!clean.length) {
      throw new BadRequestException('publicKey is required.');
    }
    if (clean.length > 20000) {
      throw new BadRequestException('publicKey exceeds the allowed length.');
    }
    return clean;
  }

  private sanitizePrivateKey(value: unknown) {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (!clean.length) {
      throw new BadRequestException('privateKey is required.');
    }
    if (clean.length > 20000) {
      throw new BadRequestException('privateKey exceeds the allowed length.');
    }
    return clean;
  }

  private decodeLegacyMessageBody(rawBody: string) {
    if (!rawBody.startsWith(this.attachmentPrefix)) {
      return {
        kind: 'TEXT' as const,
        body: rawBody,
        preview: rawBody,
        attachment: null,
      };
    }

    const encoded = rawBody.slice(this.attachmentPrefix.length);
    try {
      const parsed = JSON.parse(encoded) as LegacyAttachmentPayload;
      const caption =
        typeof parsed.caption === 'string' ? parsed.caption.trim() : '';
      const attachment = {
        documentId: String(parsed.documentId || ''),
        fileName: String(parsed.fileName || 'Attachment'),
        mimeType: String(parsed.mimeType || 'application/octet-stream'),
        sizeBytes: String(parsed.sizeBytes || '0'),
        caption: caption || null,
      };
      return {
        kind: 'ATTACHMENT' as const,
        body: caption || `[Attachment] ${attachment.fileName}`,
        preview: caption || `[Attachment] ${attachment.fileName}`,
        attachment,
      };
    } catch {
      return {
        kind: 'TEXT' as const,
        body: rawBody,
        preview: rawBody,
        attachment: null,
      };
    }
  }

  private getDeliveryState(message: {
    seenAt?: Date | null;
    notifiedAt?: Date | null;
  }): MessageDeliveryState {
    if (message.seenAt) return 'SEEN';
    if (message.notifiedAt) return 'NOTIFIED';
    return 'SENT';
  }

  private async getThreadParticipantIds(thread: any) {
    const participantIds = new Set<string>();
    const threadSubject =
      typeof thread?.subject === 'string'
        ? thread.subject.trim().toLowerCase()
        : '';
    const isPaymentVerificationThread =
      threadSubject === this.paymentVerificationSubject.toLowerCase();

    if (thread.investor?.userId) {
      participantIds.add(thread.investor.userId);
    }

    if (thread.investor?.assignedSolicitorId) {
      participantIds.add(thread.investor.assignedSolicitorId);
    }

    if (thread.createdByUserId && !isPaymentVerificationThread) {
      participantIds.add(thread.createdByUserId);
    }

    if (thread.id && !isPaymentVerificationThread) {
      const historicalSenders = await this.prisma.message.findMany({
        where: { threadId: thread.id },
        select: { senderUserId: true },
        distinct: ['senderUserId'],
      });
      historicalSenders.forEach((entry) => {
        if (entry.senderUserId) {
          participantIds.add(entry.senderUserId);
        }
      });
    }

    return Array.from(participantIds);
  }

  private sanitizeEncryptedMessageInput(payload: EncryptedMessageInput) {
    const contentKind =
      payload?.contentKind === 'ATTACHMENT' ? 'ATTACHMENT' : 'TEXT';
    const cipherAlgorithm = this.sanitizeCipherValue(
      payload?.cipherAlgorithm,
      'cipherAlgorithm',
      { maxLength: 80 },
    );

    const ciphertext = this.sanitizeCipherValue(
      payload?.ciphertext,
      'ciphertext',
      {
        maxLength: 200000,
      },
    );

    const nonce = this.sanitizeCipherValue(payload?.nonce, 'nonce', {
      maxLength: 1000,
    });

    if (
      !Array.isArray(payload?.recipientEnvelopes) ||
      !payload.recipientEnvelopes.length
    ) {
      throw new BadRequestException('recipientEnvelopes are required.');
    }

    const recipientEnvelopes = payload.recipientEnvelopes.map(
      (envelope, index) => {
        const recipientUserId = this.sanitizeCipherValue(
          envelope?.recipientUserId,
          `recipientEnvelopes[${index}].recipientUserId`,
          { maxLength: 200 },
        );
        const encryptedKey = this.sanitizeCipherValue(
          envelope?.encryptedKey,
          `recipientEnvelopes[${index}].encryptedKey`,
          { maxLength: 20000 },
        );
        const keyAlgorithm =
          typeof envelope?.keyAlgorithm === 'string' &&
          envelope.keyAlgorithm.trim()
            ? envelope.keyAlgorithm.trim().slice(0, 80)
            : 'RSA-OAEP-256';

        return {
          recipientUserId,
          encryptedKey,
          keyAlgorithm,
        };
      },
    );

    return {
      contentKind,
      cipherAlgorithm,
      ciphertext,
      nonce,
      recipientEnvelopes,
    };
  }

  private mapMessage(message: any, recipientUserId?: string) {
    const sentAt = message.sentAt ?? message.createdAt;

    if ((message.encryptionVersion ?? 0) > 0) {
      const ownEnvelope =
        (recipientUserId
          ? message.recipientEnvelopes?.find(
              (envelope: { recipientUserId?: string }) =>
                envelope?.recipientUserId === recipientUserId,
            )
          : null) ??
        message.recipientEnvelopes?.[0] ??
        null;
      return {
        id: message.id,
        body: null,
        createdAt: message.createdAt,
        sentAt,
        notifiedAt: message.notifiedAt ?? null,
        seenAt: message.seenAt ?? null,
        deliveryState: this.getDeliveryState(message),
        senderUserId: message.senderUserId,
        senderUser: message.senderUser,
        encryptionVersion: message.encryptionVersion,
        contentKind: message.contentKind,
        ciphertext: message.ciphertext,
        nonce: message.nonce,
        cipherAlgorithm: message.cipherAlgorithm,
        recipientEnvelope: ownEnvelope
          ? {
              recipientUserId: ownEnvelope.recipientUserId,
              encryptedKey: ownEnvelope.encryptedKey,
              keyAlgorithm: ownEnvelope.keyAlgorithm,
            }
          : null,
      };
    }

    const decoded = this.decodeLegacyMessageBody(message.body);
    return {
      id: message.id,
      body: decoded.body,
      createdAt: message.createdAt,
      sentAt,
      notifiedAt: message.notifiedAt ?? null,
      seenAt: message.seenAt ?? null,
      deliveryState: this.getDeliveryState(message),
      senderUserId: message.senderUserId,
      senderUser: message.senderUser,
      encryptionVersion: 0,
      contentKind: decoded.kind,
      ciphertext: null,
      nonce: null,
      cipherAlgorithm: null,
      recipientEnvelope: null,
      attachment: decoded.attachment,
    };
  }

  private async mapMessageWithAvatar(message: any, recipientUserId?: string) {
    const mapped = this.mapMessage(message, recipientUserId);
    const avatarUrl = await this.avatarService.getSignedAvatarUrl(
      message.senderUser?.avatarStorageKey,
    );

    return {
      ...mapped,
      senderUser: {
        ...mapped.senderUser,
        avatarUrl,
      },
    };
  }

  private mapThread(
    thread: any,
    avatars?: {
      investorAvatarUrl?: string | null;
      assignedSolicitorAvatarUrl?: string | null;
      createdByAvatarUrl?: string | null;
      lastMessageSenderAvatarUrl?: string | null;
    },
  ) {
    const lastMessage = thread.messages?.[0];
    const hasEncryptedLastMessage =
      lastMessage && (lastMessage.encryptionVersion ?? 0) > 0;
    const legacyDecodedLast =
      lastMessage && !hasEncryptedLastMessage
        ? this.decodeLegacyMessageBody(lastMessage.body)
        : null;

    const preview = !lastMessage
      ? null
      : hasEncryptedLastMessage
        ? lastMessage.contentKind === 'ATTACHMENT'
          ? 'Encrypted attachment'
          : 'Encrypted message'
        : (legacyDecodedLast?.preview ?? lastMessage.body);

    return {
      id: thread.id,
      subject: thread.subject,
      status: thread.status,
      createdAt: thread.createdAt,
      investor: {
        id: thread.investor.id,
        fullName: thread.investor.fullName,
        email: thread.investor.user?.email ?? null,
        avatarUrl: avatars?.investorAvatarUrl ?? null,
      },
      assignedSolicitor: thread.investor.assignedSolicitor
        ? {
            id: thread.investor.assignedSolicitor.id,
            email: thread.investor.assignedSolicitor.email,
            avatarUrl: avatars?.assignedSolicitorAvatarUrl ?? null,
          }
        : null,
      createdBy: {
        id: thread.createdByUser.id,
        email: thread.createdByUser.email,
        role: thread.createdByUser.role,
        avatarUrl: avatars?.createdByAvatarUrl ?? null,
      },
      messageCount: thread._count?.messages ?? 0,
      lastMessage: lastMessage
        ? {
            id: lastMessage.id,
            body: preview,
            createdAt: lastMessage.createdAt,
            sentAt: lastMessage.sentAt ?? lastMessage.createdAt,
            notifiedAt: lastMessage.notifiedAt ?? null,
            seenAt: lastMessage.seenAt ?? null,
            deliveryState: this.getDeliveryState(lastMessage),
            senderUserId: lastMessage.senderUserId,
            senderUser: {
              id: lastMessage.senderUser.id,
              email: lastMessage.senderUser.email,
              role: lastMessage.senderUser.role,
              avatarUrl: avatars?.lastMessageSenderAvatarUrl ?? null,
            },
            contentKind: hasEncryptedLastMessage
              ? lastMessage.contentKind
              : (legacyDecodedLast?.kind ?? 'TEXT'),
            encryptionVersion: lastMessage.encryptionVersion ?? 0,
          }
        : null,
    };
  }

  private async getInvestorProfileForUser(userId: string) {
    return this.prisma.investorProfile.findUnique({
      where: { userId },
      select: { id: true, assignedSolicitorId: true },
    });
  }

  private async getThreadAndAssertAccess(threadId: string, user: AuthUser) {
    const thread = await this.prisma.messageThread.findUnique({
      where: { id: threadId },
      include: {
        investor: {
          include: {
            user: { select: { id: true, email: true } },
            assignedSolicitor: { select: { id: true, email: true } },
          },
        },
        createdByUser: { select: { id: true, email: true, role: true } },
      },
    });

    if (!thread) {
      throw new NotFoundException('Message thread not found.');
    }

    const canAccess =
      (user.role === 'INVESTOR' && thread.investor.userId === user.sub) ||
      (user.role === 'SOLICITOR' &&
        thread.investor.assignedSolicitorId === user.sub) ||
      this.privilegedRoles.has(user.role);

    if (!canAccess) {
      throw new ForbiddenException(
        'You do not have access to this message thread.',
      );
    }

    return thread;
  }

  private async notifyRecipients(
    thread: any,
    senderUserId: string,
    senderEmail: string | null,
    createdAt: Date,
  ): Promise<Date | null> {
    const recipientIds = new Set<string>();
    const participantIds = await this.getThreadParticipantIds(thread);
    participantIds.forEach((participantId) => {
      if (participantId && participantId !== senderUserId) {
        recipientIds.add(participantId);
      }
    });

    const senderLabel =
      typeof senderEmail === 'string' && senderEmail.trim().length > 0
        ? senderEmail.trim()
        : 'A participant';
    const preview = `${senderLabel} sent a message.`;
    const realtimePayload = {
      event: 'NEW_MESSAGE',
      threadId: thread.id,
      threadSubject: thread.subject,
      investorId: thread.investorId,
      investorName: thread.investor.fullName,
      senderUserId,
      senderEmail: senderEmail || null,
      preview,
      message: preview,
      createdAt,
    };

    if (recipientIds.size === 0) {
      return null;
    }

    const notifiedAt = new Date();
    const createdNotificationStates = await Promise.all(
      Array.from(recipientIds).map(async (recipientId) => {
        const isViewingSameThread = this.realtimeGateway.isUserViewingThread(
          recipientId,
          thread.id,
        );

        if (!isViewingSameThread) {
          await this.prisma.notification.create({
            data: {
              userId: recipientId,
              type: 'MESSAGE_REPLY',
              channel: 'IN_APP',
              payload: realtimePayload,
              sentAt: notifiedAt,
            },
          });
        }

        this.realtimeGateway.emitToUser(
          recipientId,
          'messaging:message',
          realtimePayload,
        );
        return !isViewingSameThread;
      }),
    );

    return createdNotificationStates.some(Boolean) ? notifiedAt : null;
  }

  async upsertEncryptionKeyForUser(
    user: AuthUser,
    payload: EncryptionKeyInput,
  ) {
    const publicKey = this.sanitizePublicKey(payload?.publicKey);
    const algorithm =
      typeof payload?.algorithm === 'string' &&
      payload.algorithm.trim().length > 0
        ? payload.algorithm.trim().slice(0, 80)
        : this.defaultKeyAlgorithm;
    const privateKey =
      typeof payload?.privateKey === 'string' &&
      payload.privateKey.trim().length > 0
        ? this.sanitizePrivateKey(payload.privateKey)
        : null;
    const privateKeyWrapped = privateKey
      ? this.wrapPrivateKey(privateKey)
      : undefined;

    const key = await this.prisma.userEncryptionKey.upsert({
      where: { userId: user.sub },
      update: {
        algorithm,
        publicKey,
        keySource: 'CLIENT',
        ...(privateKeyWrapped ? { privateKeyWrapped } : {}),
      },
      create: {
        userId: user.sub,
        algorithm,
        publicKey,
        privateKeyWrapped: privateKeyWrapped ?? null,
        keySource: 'CLIENT',
      },
    });

    return {
      userId: key.userId,
      algorithm: key.algorithm,
      publicKey: key.publicKey,
      keySource: key.keySource,
      hasEscrowPrivateKey: !!key.privateKeyWrapped,
      updatedAt: key.updatedAt,
    };
  }

  async getEncryptionKeyForUser(user: AuthUser) {
    const key = await this.prisma.userEncryptionKey.findUnique({
      where: { userId: user.sub },
    });

    if (!key) {
      return null;
    }

    return {
      userId: key.userId,
      algorithm: key.algorithm,
      publicKey: key.publicKey,
      keySource: key.keySource,
      hasEscrowPrivateKey: !!key.privateKeyWrapped,
      updatedAt: key.updatedAt,
    };
  }

  async getPrivateEncryptionKeyForUser(user: AuthUser) {
    const key = await this.prisma.userEncryptionKey.findUnique({
      where: { userId: user.sub },
      select: {
        userId: true,
        algorithm: true,
        publicKey: true,
        privateKeyWrapped: true,
        keySource: true,
        updatedAt: true,
      },
    });

    if (!key?.privateKeyWrapped) {
      return null;
    }

    try {
      const privateKey = this.unwrapPrivateKey(key.privateKeyWrapped);
      return {
        userId: key.userId,
        algorithm: key.algorithm,
        publicKey: key.publicKey,
        privateKey,
        keySource: key.keySource,
        updatedAt: key.updatedAt,
      };
    } catch (error) {
      this.logger.error(
        `Failed to unwrap escrow private key for userId=${user.sub}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadRequestException(
        'Secure messaging key retrieval failed. Please contact support.',
      );
    }
  }

  async getThreadKeyBundleForUser(user: AuthUser, threadId: string) {
    const thread = await this.getThreadAndAssertAccess(threadId, user);
    const participantIds = await this.getThreadParticipantIds(thread);
    await this.ensureEncryptionKeysForUsers(participantIds);

    const participants = await this.prisma.user.findMany({
      where: { id: { in: participantIds } },
      select: {
        id: true,
        email: true,
        role: true,
        encryptionKey: {
          select: {
            algorithm: true,
            publicKey: true,
            updatedAt: true,
            keySource: true,
          },
        },
      },
      orderBy: { email: 'asc' },
    });

    return participants.map((participant) => ({
      userId: participant.id,
      email: participant.email,
      role: participant.role,
      hasKey: !!participant.encryptionKey,
      algorithm: participant.encryptionKey?.algorithm ?? null,
      publicKey: participant.encryptionKey?.publicKey ?? null,
      keySource: participant.encryptionKey?.keySource ?? null,
      keyUpdatedAt: participant.encryptionKey?.updatedAt ?? null,
    }));
  }

  async getThreadsForUser(user: AuthUser) {
    const where: any = {};

    if (user.role === 'INVESTOR') {
      const investor = await this.getInvestorProfileForUser(user.sub);
      if (!investor) {
        return [];
      }
      where.investorId = investor.id;
    } else if (user.role === 'SOLICITOR') {
      where.investor = { assignedSolicitorId: user.sub };
    } else if (!this.privilegedRoles.has(user.role)) {
      throw new ForbiddenException('You do not have access to messaging.');
    }

    const threads = await this.prisma.messageThread.findMany({
      where,
      include: {
        investor: {
          include: {
            user: { select: { email: true, avatarStorageKey: true } },
            assignedSolicitor: {
              select: { id: true, email: true, avatarStorageKey: true },
            },
          },
        },
        createdByUser: {
          select: { id: true, email: true, role: true, avatarStorageKey: true },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            senderUser: {
              select: {
                id: true,
                email: true,
                role: true,
                avatarStorageKey: true,
              },
            },
          },
        },
        _count: { select: { messages: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const avatarCache = new Map<string, Promise<string | null>>();
    const getAvatarUrl = (storageKey?: string | null) => {
      if (!storageKey) {
        return Promise.resolve<string | null>(null);
      }
      const key = storageKey.trim();
      if (!key) {
        return Promise.resolve<string | null>(null);
      }
      if (!avatarCache.has(key)) {
        avatarCache.set(key, this.avatarService.getSignedAvatarUrl(key));
      }
      return avatarCache.get(key)!;
    };

    const mappedThreads = await Promise.all(
      threads.map(async (thread) => {
        const [
          investorAvatarUrl,
          assignedSolicitorAvatarUrl,
          createdByAvatarUrl,
          lastMessageSenderAvatarUrl,
        ] = await Promise.all([
          getAvatarUrl(thread.investor.user?.avatarStorageKey),
          getAvatarUrl(thread.investor.assignedSolicitor?.avatarStorageKey),
          getAvatarUrl(thread.createdByUser?.avatarStorageKey),
          getAvatarUrl(thread.messages?.[0]?.senderUser?.avatarStorageKey),
        ]);

        return this.mapThread(thread, {
          investorAvatarUrl,
          assignedSolicitorAvatarUrl,
          createdByAvatarUrl,
          lastMessageSenderAvatarUrl,
        });
      }),
    );

    return mappedThreads.sort((a, b) => {
      const aTime = new Date(a.lastMessage?.createdAt ?? a.createdAt).getTime();
      const bTime = new Date(b.lastMessage?.createdAt ?? b.createdAt).getTime();
      return bTime - aTime;
    });
  }

  async createThreadForUser(
    user: AuthUser,
    payload: { investorId?: string; subject?: string },
  ) {
    const subject = this.sanitizeThreadSubject(payload?.subject);
    let investorId = payload?.investorId?.trim() || '';

    if (user.role === 'INVESTOR') {
      const investor = await this.getInvestorProfileForUser(user.sub);
      if (!investor) {
        throw new BadRequestException('Investor profile not found.');
      }
      if (!investor.assignedSolicitorId) {
        throw new BadRequestException(
          'No solicitor is assigned to your account yet.',
        );
      }
      investorId = investor.id;
    }

    if (!investorId) {
      throw new BadRequestException('Investor is required to create a thread.');
    }

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      select: { id: true, assignedSolicitorId: true },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found.');
    }

    if (
      user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== user.sub
    ) {
      throw new ForbiddenException(
        'You can only create threads for your assigned investors.',
      );
    }

    if (
      !['INVESTOR', 'SOLICITOR'].includes(user.role) &&
      !this.privilegedRoles.has(user.role)
    ) {
      throw new ForbiddenException(
        'You do not have access to create message threads.',
      );
    }

    const thread = await this.prisma.messageThread.create({
      data: {
        investorId,
        createdByUserId: user.sub,
        subject,
      },
      include: {
        investor: {
          include: {
            user: { select: { email: true, avatarStorageKey: true } },
            assignedSolicitor: {
              select: { id: true, email: true, avatarStorageKey: true },
            },
          },
        },
        createdByUser: {
          select: { id: true, email: true, role: true, avatarStorageKey: true },
        },
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: {
            senderUser: {
              select: {
                id: true,
                email: true,
                role: true,
                avatarStorageKey: true,
              },
            },
          },
        },
        _count: { select: { messages: true } },
      },
    });

    const [
      investorAvatarUrl,
      assignedSolicitorAvatarUrl,
      createdByAvatarUrl,
      lastMessageSenderAvatarUrl,
    ] = await Promise.all([
      this.avatarService.getSignedAvatarUrl(
        thread.investor.user?.avatarStorageKey,
      ),
      this.avatarService.getSignedAvatarUrl(
        thread.investor.assignedSolicitor?.avatarStorageKey,
      ),
      this.avatarService.getSignedAvatarUrl(
        thread.createdByUser?.avatarStorageKey,
      ),
      this.avatarService.getSignedAvatarUrl(
        thread.messages?.[0]?.senderUser?.avatarStorageKey,
      ),
    ]);

    return this.mapThread(thread, {
      investorAvatarUrl,
      assignedSolicitorAvatarUrl,
      createdByAvatarUrl,
      lastMessageSenderAvatarUrl,
    });
  }

  async getMessagesForThread(user: AuthUser, threadId: string) {
    await this.getThreadAndAssertAccess(threadId, user);

    const messages = await this.prisma.message.findMany({
      where: { threadId },
      orderBy: { createdAt: 'asc' },
      include: {
        senderUser: {
          select: { id: true, email: true, role: true, avatarStorageKey: true },
        },
        recipientEnvelopes: {
          where: { recipientUserId: user.sub },
          select: {
            recipientUserId: true,
            encryptedKey: true,
            keyAlgorithm: true,
          },
        },
      },
    });

    return Promise.all(
      messages.map((message) => this.mapMessageWithAvatar(message, user.sub)),
    );
  }

  async postMessageForUser(
    user: AuthUser,
    threadId: string,
    payload: { contentKind?: string; body?: string },
  ) {
    const thread = await this.getThreadAndAssertAccess(threadId, user);
    const contentKind =
      payload?.contentKind === 'ATTACHMENT' ? 'ATTACHMENT' : 'TEXT';
    const bodyStr =
      typeof payload?.body === 'string' ? payload.body.trim() : '';

    if (!bodyStr) {
      throw new BadRequestException('Message body is required.');
    }

    if (bodyStr.length > 200000) {
      throw new BadRequestException('Message exceeds the allowed length.');
    }

    const createdMessage = await this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          threadId,
          senderUserId: user.sub,
          body: bodyStr,
          encryptionVersion: 0,
          contentKind: contentKind as any,
          ciphertext: null,
          nonce: null,
          cipherAlgorithm: null,
        },
      });
      return message;
    });

    const sender = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: { email: true },
    });

    const senderEmail = sender?.email ?? null;
    const notifiedAt = await this.notifyRecipients(
      thread,
      user.sub,
      senderEmail,
      createdMessage.createdAt,
    );

    if (notifiedAt) {
      await this.prisma.message.update({
        where: { id: createdMessage.id },
        data: { notifiedAt },
      });
    }
    const participantIds = await this.getThreadParticipantIds(thread);
    const notificationRecipients = new Set<string>(participantIds);
    notificationRecipients.add(user.sub);

    Array.from(notificationRecipients).forEach((recipientId) => {
      this.realtimeGateway.emitToUser(recipientId, 'messaging:message', {
        event: 'NEW_MESSAGE',
        message: this.mapMessage(createdMessage),
      });
    });

    return this.mapMessage(createdMessage);
  }

  async uploadAttachmentForUser(
    user: AuthUser,
    threadId: string,
    file: Express.Multer.File | undefined,
    payload: { fileName?: string; mimeType?: string } = {},
  ) {
    if (!file) {
      throw new BadRequestException('Attachment file is required.');
    }

    if (file.size <= 0) {
      throw new BadRequestException('Attachment file is empty.');
    }

    if (file.size > this.maxAttachmentBytes) {
      throw new BadRequestException('Attachment exceeds the 20MB size limit.');
    }

    const thread = await this.getThreadAndAssertAccess(threadId, user);

    const encryptedFileName =
      typeof payload.fileName === 'string' && payload.fileName.trim().length > 0
        ? payload.fileName.trim().slice(0, 180)
        : file.originalname;

    const encryptedMimeType =
      typeof payload.mimeType === 'string' && payload.mimeType.trim().length > 0
        ? payload.mimeType.trim().slice(0, 120)
        : file.mimetype || 'application/octet-stream';

    const uploaded = await this.documentService.uploadDocument(
      thread.investorId,
      'REPORTS' as any,
      {
        ...file,
        originalname: encryptedFileName,
        mimetype: encryptedMimeType,
      },
      user.sub,
      'GENERIC',
      'THREAD_ATTACHMENT',
    );

    return {
      id: uploaded.id,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      sizeBytes: String(uploaded.sizeBytes),
      createdAt: uploaded.createdAt,
    };
  }

  async markThreadMessagesSeenForUser(user: AuthUser, threadId: string) {
    await this.getThreadAndAssertAccess(threadId, user);

    const unseenIncoming = await this.prisma.message.findMany({
      where: {
        threadId,
        senderUserId: { not: user.sub },
        seenAt: null,
      },
      select: { id: true, senderUserId: true },
    });

    if (!unseenIncoming.length) {
      return { updatedCount: 0, seenAt: null };
    }

    const seenAt = new Date();
    await this.prisma.message.updateMany({
      where: {
        id: { in: unseenIncoming.map((message) => message.id) },
      },
      data: { seenAt },
    });

    const messageIds = unseenIncoming.map((message) => message.id);
    const senderIds: string[] = [];
    const seenSenderIds = new Set<string>();

    for (const message of unseenIncoming) {
      if (
        typeof message.senderUserId === 'string' &&
        !seenSenderIds.has(message.senderUserId)
      ) {
        seenSenderIds.add(message.senderUserId);
        senderIds.push(message.senderUserId);
      }
    }
    const statusPayload = {
      event: 'MESSAGES_SEEN',
      threadId,
      seenByUserId: user.sub,
      seenAt,
      messageIds,
    };
    senderIds.forEach((senderId) => {
      this.realtimeGateway.emitToUser(
        senderId,
        'messaging:message-status',
        statusPayload,
      );
    });

    return {
      updatedCount: unseenIncoming.length,
      seenAt,
      messageIds,
    };
  }
}
