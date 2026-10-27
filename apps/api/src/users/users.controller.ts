import {
  Logger,
  Controller,
  Get,
  UseGuards,
  Request,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
  Body,
  BadRequestException,
  Delete,
  HttpCode,
  Query,
  ForbiddenException,
  NotFoundException,
  Param,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AvatarService } from '../avatar/avatar.service';
import { MailService } from '../mail/mail.service';
import { FileInterceptor } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { SignatureService } from '../signature/signature.service';

const ACCOUNT_SETUP_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

@Controller('users')
export class UsersController {
  private readonly logger = new Logger(UsersController.name);

  constructor(
    private prisma: PrismaService,
    private avatarService: AvatarService,
    private mailService: MailService,
    private signatureService: SignatureService,
    private configService: ConfigService,
  ) {}

  private getMetadataRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : {};
  }

  private buildQueuedInvitationDelivery(email: string) {
    return {
      status: 'QUEUED',
      email,
      attemptedAt: new Date().toISOString(),
      errorMessage: null,
    };
  }

  private buildAccountSetupUrl(token: string) {
    const appUrl =
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      'http://localhost:5173';
    return `${appUrl.replace(/\/+$/, '')}/auth/setup-password?token=${encodeURIComponent(token)}`;
  }

  private createAccountSetupChallenge() {
    const token = randomBytes(32).toString('hex');
    return {
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + ACCOUNT_SETUP_WINDOW_MS),
      setupUrl: this.buildAccountSetupUrl(token),
    };
  }

  private async reissueStaffInvitation(
    userId: string,
    actor: { sub: string; email?: string; role: string },
  ) {
    const staffUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        metadata: true,
      },
    });

    if (!staffUser) {
      throw new NotFoundException('User not found.');
    }

    if (
      !['SOLICITOR', 'FUND_MANAGER', 'MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER'].includes(
        staffUser.role,
      )
    ) {
      throw new BadRequestException('Invitations can only be resent to staff or broker users.');
    }

    if (actor.role === 'MARKETING' && staffUser.role !== 'BROKER') {
      throw new ForbiddenException('Marketing can only resend broker invitations.');
    }

    const initialPassword = randomBytes(16).toString('hex');
    const passwordHash = await argon2.hash(initialPassword);
    const setupChallenge = this.createAccountSetupChallenge();
    const fullName = staffUser.fullName || staffUser.email.split('@')[0] || 'User';

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: staffUser.id },
        data: {
          passwordHash,
          lastPasswordChange: null,
          passwordResetTokenHash: setupChallenge.tokenHash,
          passwordResetExpiresAt: setupChallenge.expiresAt,
          otpCode: null,
          otpExpiresAt: null,
          metadata: {
            ...this.getMetadataRecord(staffUser.metadata),
            latestInvitationDelivery: this.buildQueuedInvitationDelivery(
              staffUser.email,
            ),
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.sub,
          action: 'STAFF_INVITATION_REISSUED',
          entityType: 'USER',
          entityId: staffUser.id,
          metadata: {
            email: staffUser.email,
            role: staffUser.role,
            updatedBy: actor.email,
          },
        },
      });
    });

    await this.mailService.sendStaffInvitation(
      staffUser.email,
      fullName,
      staffUser.role,
      setupChallenge.setupUrl,
      {
        invitationDelivery: {
          kind: 'STAFF',
          userId: staffUser.id,
        },
      },
    );

    return {
      success: true,
      email: staffUser.email,
      message: 'Account invitation email resent.',
    };
  }

  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  @Get('audit-logs')
  async getAuditLogs(@Query('limit') limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 100, 1), 250);
    const since24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [events, last24HoursEvents] = await Promise.all([
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              fullName: true,
              investorProfile: {
                select: {
                  fullName: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.auditLog.findMany({
        where: {
          createdAt: {
            gte: since24Hours,
          },
        },
        select: {
          action: true,
          createdAt: true,
          ip: true,
        },
      }),
    ]);

    const formattedEvents = events.map((event) => {
      const actorName =
        event.actorUser?.fullName ||
        event.actorUser?.investorProfile?.fullName ||
        event.actorUser?.email ||
        (typeof (event.metadata as any)?.email === 'string'
          ? (event.metadata as any).email
          : null) ||
        'System';

      return {
        id: event.id,
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId,
        actor: actorName,
        actorEmail: event.actorUser?.email ?? null,
        ip: event.ip,
        userAgent: event.userAgent,
        metadata: event.metadata,
        createdAt: event.createdAt,
      };
    });

    const unusualLoginAttemptsLast24Hours = last24HoursEvents.filter((event) =>
      ['LOGIN_FAILURE', 'MFA_FAILURE'].includes(event.action),
    ).length;

    const loginSuccessesLast24Hours = last24HoursEvents.filter(
      (event) => event.action === 'LOGIN_SUCCESS',
    ).length;

    const actionBreakdownLast24Hours = last24HoursEvents.reduce(
      (accumulator: Record<string, number>, event: { action: string }) => {
      accumulator[event.action] = (accumulator[event.action] || 0) + 1;
      return accumulator;
      },
      {},
    );

    return {
      events: formattedEvents,
      summary: {
        totalEvents: formattedEvents.length,
        eventsLast24Hours: last24HoursEvents.length,
        unusualLoginAttemptsLast24Hours,
        loginSuccessesLast24Hours,
        actionBreakdownLast24Hours,
      },
    };
  }

  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  @Get()
  async findAll() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        fullName: true,
        lastLoginAt: true,
        avatarStorageKey: true,
        metadata: true,
        brokerNdaSigned: true,
        encryptionKey: {
          select: { id: true },
        },
        signatureEnvelopes: {
          where: { status: 'COMPLETED' },
          select: { docType: true },
        },
        investorProfile: {
          select: {
            id: true,
            fullName: true,
            signatureEnvelopes: {
              where: { status: 'COMPLETED' },
              select: { docType: true },
            },
          },
        },
      } as any,
    });

    const usersWithAvatar = await Promise.all(
      (users as any[]).map(async (user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.isActive ? 'ACTIVE' : 'INACTIVE',
        lastLogin: user.lastLoginAt,
        fullName:
          user.fullName ||
          user.investorProfile?.fullName ||
          user.email.split('@')[0],
        investorId: user.investorProfile?.id,
        hasSignedDocuments:
          (user.role === 'BROKER' && user.brokerNdaSigned) ||
          (user.role === 'BROKER' && (user.signatureEnvelopes?.length ?? 0) > 0) ||
          (user.investorProfile?.signatureEnvelopes?.length ?? 0) > 0,
        signedDocumentCount:
          user.role === 'BROKER'
            ? (user.signatureEnvelopes?.length ?? 0) || (user.brokerNdaSigned ? 1 : 0)
            : user.investorProfile?.signatureEnvelopes?.length ?? 0,
        signedDocumentTypes:
          user.role === 'BROKER'
            ? user.signatureEnvelopes?.length > 0
              ? user.signatureEnvelopes.map((item) => item.docType)
              : user.brokerNdaSigned
                ? ['BROKER_NDA']
                : []
            : user.investorProfile?.signatureEnvelopes?.map((item) => item.docType) ?? [],
        encryptionKeyReady: !!user.encryptionKey,
        metadata: user.metadata,
        avatarUrl: await this.avatarService.getSignedAvatarUrl(
          user.avatarStorageKey,
        ),
      })),
    );

    return usersWithAvatar;
  }

  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MARKETING')
  @Get('brokers')
  async findBrokers() {
    const users = await this.prisma.user.findMany({
      where: {
        role: 'BROKER',
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        fullName: true,
        lastLoginAt: true,
        avatarStorageKey: true,
        metadata: true,
        brokerNdaSigned: true,
        encryptionKey: {
          select: { id: true },
        },
        signatureEnvelopes: {
          where: {
            status: 'COMPLETED',
          },
          select: {
            docType: true,
          },
        },
        _count: {
          select: { invitedInvestors: true }
        }
      } as any,
    });

    return Promise.all(
      (users as any[]).map(async (user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.isActive ? 'ACTIVE' : 'INACTIVE',
        lastLogin: user.lastLoginAt,
        fullName: user.fullName || user.email.split('@')[0],
        encryptionKeyReady: !!user.encryptionKey,
        metadata: user.metadata,
        createdInvestorsCount: user._count?.invitedInvestors || 0,
        hasSignedDocuments:
          Boolean(user.brokerNdaSigned) || (user.signatureEnvelopes?.length ?? 0) > 0,
        signedDocumentCount:
          (user.signatureEnvelopes?.length ?? 0) || (user.brokerNdaSigned ? 1 : 0),
        signedDocumentTypes:
          user.signatureEnvelopes?.length > 0
            ? user.signatureEnvelopes.map((item) => item.docType)
            : user.brokerNdaSigned
              ? ['BROKER_NDA']
              : [],
        avatarUrl: await this.avatarService.getSignedAvatarUrl(
          user.avatarStorageKey,
        ),
      })),
    );
  }

  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  @Get('encryption-key-gaps')
  async findEncryptionKeyGaps() {
    const missing = await this.prisma.user.findMany({
      where: {
        encryptionKey: { is: null },
        isActive: true,
      },
      orderBy: { email: 'asc' },
      select: {
        id: true,
        email: true,
        role: true,
        lastLoginAt: true,
        investorProfile: {
          select: { fullName: true },
        },
      },
    });

    return {
      missingCount: missing.length,
      users: missing.map((user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        lastLogin: user.lastLoginAt,
        fullName: user.investorProfile?.fullName || user.email.split('@')[0],
        encryptionKeyReady: false,
      })),
    };
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'MARKETING', 'BROKER')
  @Get('solicitors')
  async findSolicitors() {
    const solicitors = await this.prisma.user.findMany({
      where: {
        role: 'SOLICITOR',
        isActive: true,
      },
      orderBy: { email: 'asc' },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });

    return solicitors.map((user) => {
      const emailPrefix = user.email.split('@')[0] || '';
      const fullName = emailPrefix
        .split(/[._-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');

      return {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: fullName || user.email,
      };
    });
  }

  @Post('staff')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MARKETING')
  async createStaff(
    @Body() body: { email: string; fullName: string; role: string; metadata?: any },
    @Request() req: any,
  ) {
    const { email, fullName, role, metadata } = body;
    const normalizedEmail = email?.trim().toLowerCase();
    const normalizedFullName = fullName?.trim();

    if (req.user.role === 'MARKETING' && role !== 'BROKER') {
      throw new BadRequestException(
        'Marketing can only create broker accounts.',
      );
    }

    if (!['SOLICITOR', 'FUND_MANAGER', 'MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER'].includes(role)) {
      throw new BadRequestException(
        'Invalid role. Allowed: SOLICITOR, FUND_MANAGER, MARKETING, ADMIN, SUPER_ADMIN, BROKER',
      );
    }

    if (!normalizedEmail || !normalizedFullName) {
      throw new BadRequestException('Email and full name are required.');
    }

    const existingUsers = await this.prisma.user.findMany({
      where: { email: normalizedEmail },
      select: { id: true, role: true },
    });
    const hasSameRole = existingUsers.some((user) => user.role === role);
    if (hasSameRole) {
      throw new BadRequestException(`User with role ${role} already exists for this email.`);
    }

    const initialPassword = randomBytes(16).toString('hex');
    const passwordHash = await argon2.hash(initialPassword);
    const setupChallenge = this.createAccountSetupChallenge();

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          fullName: normalizedFullName,
          passwordHash,
          role: role as any,
          isActive: true,
          mfaEnabled: true,
          mfaMethod: 'EMAIL_OTP',
          passwordResetTokenHash: setupChallenge.tokenHash,
          passwordResetExpiresAt: setupChallenge.expiresAt,
          lastPasswordChange: null,
          metadata: {
            ...this.getMetadataRecord(metadata),
            latestInvitationDelivery: this.buildQueuedInvitationDelivery(normalizedEmail),
          },
        } as any,
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'STAFF_ACCOUNT_CREATED',
          entityType: 'USER',
          entityId: user.id,
          metadata: { email: normalizedEmail, role, createdBy: req.user.email },
        },
      });

      return user;
    });

    await this.mailService.sendStaffInvitation(
      normalizedEmail,
      normalizedFullName,
      role,
      setupChallenge.setupUrl,
      {
        invitationDelivery: {
          kind: 'STAFF',
          userId: result.id,
        },
      },
    );

    return {
      id: result.id,
      email: result.email,
      role: result.role,
      message: 'Account created and invitation sent.',
    };
  }

  @Patch('staff/:id')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MARKETING')
  async updateStaff(
    @Param('id') id: string,
    @Body() body: { email?: string; fullName?: string; role?: string; metadata?: any },
    @Request() req: any,
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        metadata: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('User not found.');
    }

    const nextRole = body.role || existing.role;

    if (!['SOLICITOR', 'FUND_MANAGER', 'MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER'].includes(nextRole)) {
      throw new BadRequestException(
        'Invalid role. Allowed: SOLICITOR, FUND_MANAGER, MARKETING, ADMIN, SUPER_ADMIN, BROKER',
      );
    }

    if (req.user.role === 'MARKETING') {
      if (existing.role !== 'BROKER') {
        throw new ForbiddenException('Marketing can only edit broker accounts.');
      }

      if (nextRole !== 'BROKER') {
        throw new BadRequestException('Marketing can only keep broker accounts as BROKER.');
      }
    }

    const normalizedEmail = body.email?.trim().toLowerCase();
    const normalizedFullName = body.fullName?.trim();

    if (normalizedEmail && normalizedEmail !== existing.email) {
      const emailOwners = await this.prisma.user.findMany({
        where: { email: normalizedEmail },
        select: { id: true, role: true },
      });
      const conflictingOwners = emailOwners.filter(
        (user) => user.id !== existing.id,
      );
      const hasSameRole = conflictingOwners.some(
        (user) => user.role === nextRole,
      );

      if (hasSameRole) {
        throw new BadRequestException(`User with role ${nextRole} already exists for this email.`);
      }
    }

    const currentMetadata =
      existing.metadata && typeof existing.metadata === 'object' && !Array.isArray(existing.metadata)
        ? (existing.metadata as Record<string, unknown>)
        : {};
    const incomingMetadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : {};

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        email: normalizedEmail || undefined,
        fullName: normalizedFullName || undefined,
        role: nextRole as any,
        metadata:
          Object.keys(incomingMetadata).length > 0
            ? {
                ...currentMetadata,
                ...incomingMetadata,
              }
            : undefined,
      } as any,
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'STAFF_ACCOUNT_UPDATED',
        entityType: 'USER',
        entityId: updated.id,
        metadata: {
          previousEmail: existing.email,
          nextEmail: updated.email,
          previousRole: existing.role,
          nextRole: updated.role,
          updatedBy: req.user.email,
        },
      },
    });

    const emailChanged = normalizedEmail && normalizedEmail !== existing.email;
    let invitationResent = false;
    if (emailChanged) {
      await this.reissueStaffInvitation(updated.id, req.user);
      invitationResent = true;
    }

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      role: updated.role,
      metadata: updated.metadata,
      invitationResent,
      message: 'Account updated.',
    };
  }

  @Post('staff/:id/resend-invitation')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MARKETING')
  async resendStaffInvitation(@Param('id') id: string, @Request() req: any) {
    return this.reissueStaffInvitation(id, req.user);
  }

  @Delete('staff/:id')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MARKETING')
  async deleteStaffUser(@Param('id') id: string, @Request() req: any) {
    const staffUser = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        brokerNdaSigned: true,
        signatureEnvelopes: {
          where: { status: 'COMPLETED' },
          select: { id: true, docType: true },
        },
        _count: {
          select: { invitedInvestors: true },
        },
      },
    });

    if (!staffUser) {
      throw new NotFoundException('User not found.');
    }

    if (req.user.role === 'MARKETING' && staffUser.role !== 'BROKER') {
      throw new ForbiddenException('Marketing can only delete broker accounts.');
    }

    if (staffUser.role !== 'BROKER') {
      throw new BadRequestException('Only broker accounts can be permanently deleted from this endpoint.');
    }

    const signedDocumentTypes =
      staffUser.signatureEnvelopes?.length > 0
        ? staffUser.signatureEnvelopes.map((item) => item.docType)
        : staffUser.brokerNdaSigned
          ? ['BROKER_NDA']
          : [];

    await this.prisma.$transaction(async (tx) => {
      const createdThreads = await tx.messageThread.findMany({
        where: { createdByUserId: id },
        select: { id: true },
      });
      const createdThreadIds = createdThreads.map((thread) => thread.id);

      const uploadedDocuments = await tx.document.findMany({
        where: { uploadedByUserId: id },
        select: { id: true },
      });
      const uploadedDocumentIds = uploadedDocuments.map((document) => document.id);

      if (createdThreadIds.length > 0) {
        await tx.messageRecipientEnvelope.deleteMany({
          where: { message: { threadId: { in: createdThreadIds } } },
        });
        await tx.message.deleteMany({
          where: { threadId: { in: createdThreadIds } },
        });
        await tx.messageThread.deleteMany({
          where: { id: { in: createdThreadIds } },
        });
      }

      await tx.messageRecipientEnvelope.deleteMany({
        where: { recipientUserId: id },
      });
      await tx.message.deleteMany({
        where: { senderUserId: id },
      });

      if (uploadedDocumentIds.length > 0) {
        await tx.documentAccessLog.deleteMany({
          where: { documentId: { in: uploadedDocumentIds } },
        });
        await tx.document.deleteMany({
          where: { id: { in: uploadedDocumentIds } },
        });
      }

      await tx.documentAccessLog.deleteMany({ where: { userId: id } });
      await tx.signatureEnvelope.deleteMany({ where: { userId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.userEncryptionKey.deleteMany({ where: { userId: id } });
      await tx.auditLog.updateMany({
        where: { actorUserId: id },
        data: { actorUserId: null },
      });
      await tx.investorProfile.updateMany({
        where: { invitedByUserId: id },
        data: { invitedByUserId: null },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'BROKER_ACCOUNT_DELETED',
          entityType: 'USER',
          entityId: id,
          metadata: {
            email: staffUser.email,
            fullName: staffUser.fullName,
            signedDocumentTypes,
            createdInvestorsCount: staffUser._count?.invitedInvestors || 0,
            deletedBy: req.user.email,
          },
        },
      });

      await tx.user.delete({ where: { id } });
    });

    return {
      success: true,
      id,
      email: staffUser.email,
      message: 'Broker account permanently deleted.',
      signedDocumentCount: signedDocumentTypes.length,
      detachedInvestorCount: staffUser._count?.invitedInvestors || 0,
    };
  }

  @UseGuards(AuthGuard)
  @Get('me')
  async getMe(@Request() req: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
      include: {
        investorProfile: {
          include: {
            assignedSolicitor: {
              select: { id: true, email: true, role: true, bankDetails: true },
            },
            signatureEnvelopes: {
              where: {
                docType: 'SUBSCRIPTION',
                status: { notIn: ['COMPLETED', 'VOIDED', 'DECLINED'] },
              },
              select: { id: true },
              take: 1,
            },
            payments: {
              where: { type: 'SOLICITOR_FEE' },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
        encryptionKey: {
          select: { id: true },
        },
      },
    });

    if (!user) {
      return null;
    }

    const avatarUrl = await this.avatarService.getSignedAvatarUrl(
      user.avatarStorageKey,
    );

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName || user.investorProfile?.fullName,
      role: user.role,
      avatarUrl,
      encryptionKeyReady: !!user.encryptionKey,
      metadata: (user as any).metadata,
      hasSeenWelcomeKit: user.hasSeenWelcomeKit,
      brokerNdaSigned: user.brokerNdaSigned,
      investorProfile: user.investorProfile
        ? {
            id: user.investorProfile.id,
            fullName: user.investorProfile.fullName,
            status: user.investorProfile.status,
            metadata: user.investorProfile.metadata,
            solicitorFeeAmountPence:
              user.investorProfile.solicitorFeeAmountPence,
            solicitorFeeCurrency: user.investorProfile.solicitorFeeCurrency,
            solicitorFeePayment:
              user.investorProfile.payments?.[0] || null,
            hasSubscriptionPack:
              (user.investorProfile as any).signatureEnvelopes?.length > 0,
            assignedSolicitorId: user.investorProfile.assignedSolicitorId,
            assignedSolicitor: user.investorProfile.assignedSolicitor
              ? {
                  id: user.investorProfile.assignedSolicitor.id,
                  email: user.investorProfile.assignedSolicitor.email,
                  role: user.investorProfile.assignedSolicitor.role,
                  bankDetails:
                    user.investorProfile.assignedSolicitor.bankDetails,
                }
              : null,
          }
        : null,
    };
  }

  @UseGuards(AuthGuard)
  @Get('me/settings')
  async getMySettings(@Request() req: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
      include: {
        investorProfile: {
          select: { fullName: true },
        },
      },
    });

    if (!user) {
      return null;
    }

    const fullName = user.investorProfile?.fullName || user.email.split('@')[0];
    const avatarUrl = await this.avatarService.getSignedAvatarUrl(
      user.avatarStorageKey,
    );

    return {
      profile: {
        fullName,
        email: user.email,
        role: user.role,
        avatarUrl,
        bankDetails: user.bankDetails,
      },
      security: {
        twoFactorEnabled: true,
        mfaMethod: 'EMAIL_OTP',
        lastPasswordChange: null,
        devices: [],
      },
    };
  }

  @UseGuards(AuthGuard)
  @Patch('me/settings/bank-details')
  async updateMyBankDetails(@Request() req: any, @Body() body: any) {
    const user = await this.prisma.user.update({
      where: { id: req.user.sub },
      data: { bankDetails: body },
    });
    return { bankDetails: user.bankDetails };
  }

  @UseGuards(AuthGuard)
  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('avatar'))
  async uploadMyAvatar(
    @Request() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.avatarService.uploadAvatarForUser(req.user.sub, file);
  }

  @UseGuards(AuthGuard)
  @Patch('me/settings/security')
  async updateMySecurity(@Request() req: any) {
    await this.prisma.user.update({
      where: { id: req.user.sub },
      data: {
        mfaEnabled: true,
        mfaMethod: 'EMAIL_OTP',
      },
    });

    return {
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      lastPasswordChange: null,
      devices: [],
    };
  }

  @UseGuards(AuthGuard)
  @Post('me/welcome-kit/acknowledge')
  @HttpCode(200)
  async acknowledgeWelcomeKit(@Request() req: any) {
    await this.prisma.user.update({
      where: { id: req.user.sub },
      data: { hasSeenWelcomeKit: true },
    });
    return { success: true };
  }

  @UseGuards(AuthGuard)
  @Roles('BROKER')
  @Post('me/nda/accept')
  @HttpCode(200)
  async acceptNda(@Request() req: any) {
    await this.prisma.user.update({
      where: { id: req.user.sub },
      data: { 
        brokerNdaSigned: true,
        brokerNdaSignedAt: new Date()
      } as any,
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'BROKER_NDA_SIGNED',
        entityType: 'USER',
        entityId: req.user.sub,
        metadata: { ip: req.ip },
      },
    });

    return { success: true };
  }

  @UseGuards(AuthGuard)
  @Roles('BROKER')
  @Post('me/nda/verify')
  @HttpCode(200)
  async verifyNda(@Request() req: any) {
    try {
      const isSigned = await this.signatureService.syncBrokerNDAStatus(
        req.user.sub,
      );
      return { success: isSigned, missingEnvelope: false };
    } catch (error: any) {
      if (error instanceof BadRequestException) {
        const message = String(error.message || '');
        if (
          message.includes('No NDA envelope found') ||
          message.includes('No NDA signature request found')
        ) {
          return { success: false, missingEnvelope: true };
        }
      }
      throw error;
    }
  }

  @UseGuards(AuthGuard)
  @Roles('BROKER')
  @Post(['me/nda/signature', 'me/nda/docusign'])
  async initiateBrokerNda(@Request() req: any, @Body() body?: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (user.brokerNdaSigned) {
      throw new BadRequestException('NDA already signed');
    }

    const brokerMetadata = (user as any).metadata || {};
    const rawType = (body?.brokerType || brokerMetadata?.brokerType || brokerMetadata?.investmentVehicle || 'INDIVIDUAL').toUpperCase();
    const requestedBrokerType = rawType === 'COMPANY' ? 'CORPORATE' : rawType;
    
    this.logger.log(`Initiating Broker NDA for user ${user.id}. Raw type: ${rawType}. Final type: ${requestedBrokerType}. Metadata: ${JSON.stringify(brokerMetadata)}`);
    
    brokerMetadata.brokerType = requestedBrokerType;

    const signerName = this.signatureService.resolveInvestorName(user as any, brokerMetadata);

    const existing = await this.prisma.signatureEnvelope.findFirst({
      where: {
        userId: user.id,
        docType: 'BROKER_NDA',
        status: { in: ['CREATED', 'SENT', 'DELIVERED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Only reuse if a specific type wasn't just requested in the body, or if we're sure it matches.
    // For now, if body.brokerType is provided, we'll skip reuse to be safe.
    if (existing && !body?.brokerType) {
      try {
        const signingUrl = await this.signatureService.createRecipientViewUrl(
          existing.providerRequestId,
          user.id,
          user.email,
          signerName,
          '/app/dashboard',
        );

        return {
          signatureRequestId: existing.providerRequestId,
          envelopeId: existing.providerRequestId,
          signingUrl,
          reused: true,
        };
      } catch (error: any) {
        this.logger.warn(
          `Unable to reuse existing Broker NDA envelope ${existing.providerRequestId} for ${user.email}: ${error?.message || error}`,
        );
      }
    }

    const { envelopeId, signingUrl } =
      await this.signatureService.createBrokerNDAEnvelope(
        {
          id: user.id,
          email: user.email,
          fullName: user.fullName || user.email,
        },
        brokerMetadata,
      );

    return { signatureRequestId: envelopeId, envelopeId, signingUrl };
  }

  @UseGuards(AuthGuard)
  @Post(['me/subscription/signature', 'me/subscription/docusign'])
  async initiateSubscriptionSignature(@Request() req: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
      include: {
        investorProfile: {
          include: {
            assignedSolicitor: {
              select: { id: true, email: true, fullName: true },
            },
          },
        },
      },
    });

    if (!user || !user.investorProfile) {
      throw new BadRequestException('Investor profile not found');
    }

    const investor = user.investorProfile;

    // Must be in KYC_APPROVED to start subscription documents
    if (
      investor.status !== 'KYC_APPROVED' &&
      investor.status !== 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'
    ) {
      throw new BadRequestException(
        `Subscription documents cannot be initiated in status: ${investor.status}`,
      );
    }

    const existing = await this.prisma.signatureEnvelope.findFirst({
      where: {
        userId: user.id,
        investorId: investor.id,
        docType: 'SUBSCRIPTION',
        status: { in: ['CREATED', 'SENT', 'DELIVERED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing) {
      try {
        const signingUrl = await this.signatureService.createRecipientViewUrl(
          existing.providerRequestId,
          user.id,
          user.email,
          user.fullName || user.email,
          '/app/dashboard',
        );
        return {
          signatureRequestId: existing.providerRequestId,
          envelopeId: existing.providerRequestId,
          signingUrl,
          reused: true,
        };
      } catch (error: any) {
        if (error?.message?.toLowerCase().includes('recipient has already completed')) {
          return { 
            message: 'You have already signed your portion. Awaiting administrator review.',
            completed: true 
          };
        }
        this.logger.warn(`Unable to reuse subscription envelope: ${error?.message || error}`);
      }
    }

    // Default administrator is the assigned solicitor
    const admin = investor.assignedSolicitor
      ? {
          email: investor.assignedSolicitor.email,
          name: investor.assignedSolicitor.fullName,
          userId: investor.assignedSolicitor.id,
        }
      : {
          email:
            this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL') ||
            'admin@aurus.com',
          name: 'System Administrator',
          userId: 'admin-countersign',
        };

    return this.signatureService.createSubscriptionEnvelopeByTemplate(
      investor.id,
      { id: user.id, email: user.email, fullName: user.fullName || user.email },
      (user as any).metadata || {},
      { 
        email: admin.email, 
        name: admin.name || 'Administrator', 
        userId: admin.userId 
      },
    );
  }

  @UseGuards(AuthGuard)
  @Patch('me/metadata')
  async updateMyMetadata(@Request() req: any, @Body() body: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    const currentMetadata = (user as any).metadata || {};
    // Flatten legacy nested metadata if found
    const baseMetadata = (currentMetadata as any).metadata 
      ? { ...currentMetadata, ...(currentMetadata as any).metadata } 
      : { ...currentMetadata };
    delete (baseMetadata as any).metadata;

    // Harden against nested metadata in the request body
    const metadataToMerge = body.metadata ? { ...body.metadata } : { ...body };
    const requestedType = String(
      metadataToMerge.brokerType || metadataToMerge.investmentVehicle || '',
    ).toUpperCase();
    const normalizedBrokerType =
      requestedType === 'COMPANY' || requestedType === 'CORPORATE'
        ? 'CORPORATE'
        : requestedType === 'INDIVIDUAL'
          ? 'INDIVIDUAL'
          : undefined;

    if (normalizedBrokerType) {
      metadataToMerge.brokerType = normalizedBrokerType;
      metadataToMerge.investmentVehicle =
        normalizedBrokerType === 'CORPORATE' ? 'company' : 'individual';
    }

    if (normalizedBrokerType === 'CORPORATE') {
      metadataToMerge.companyName =
        metadataToMerge.companyName || metadataToMerge.legalName;
      metadataToMerge.registeredAddress =
        metadataToMerge.registeredAddress || metadataToMerge.address;
      metadataToMerge.registeredOfficeAddress =
        metadataToMerge.registeredOfficeAddress || metadataToMerge.address;
      metadataToMerge.registrationCountry =
        metadataToMerge.registrationCountry ||
        metadataToMerge.companyRegistrationCountry;
      metadataToMerge.companyNumber =
        metadataToMerge.companyNumber ||
        metadataToMerge.companyRegistrationNumber;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: req.user.sub },
      data: {
        metadata: {
          ...baseMetadata,
          ...metadataToMerge,
        },
      } as any,
    });

    return { metadata: (updatedUser as any).metadata };
  }
}
