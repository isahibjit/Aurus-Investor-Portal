import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { MailService } from '../mail/mail.service';
import {
  ForgotPasswordSchema,
  LoginSchema,
  ResetPasswordSchema,
  Resend2faSchema,
  Verify2faSchema,
  ChangePasswordSchema,
} from '@aurus/shared';
import { z } from 'zod';
import { AvatarService } from '../avatar/avatar.service';

const CompleteFirstLoginSchema = z.object({
  token: z.string().min(1),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.')
    .regex(/[A-Za-z]/, 'Password must include at least one letter.')
    .regex(/\d/, 'Password must include at least one number.'),
});

const PASSWORD_RESET_WINDOW_MS = 30 * 60 * 1000;
const PASSWORD_RESET_GENERIC_MESSAGE =
  'If an account exists for that email, reset instructions have been sent.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private mailService: MailService,
    private configService: ConfigService,
    private avatarService: AvatarService,
  ) {}

  private getDev2faCode(): string | null {
    const environment = (
      this.configService.get<string>('NODE_ENV') ??
      process.env.NODE_ENV ??
      'development'
    )
      .trim()
      .toLowerCase();
    const configuredCode = this.configService
      .get<string>('DEV_2FA_CODE')
      ?.trim();

    if (environment === 'production' || !configuredCode) {
      return null;
    }

    if (!/^\d{6}$/.test(configuredCode)) {
      return null;
    }

    return configuredCode;
  }

  private isFirstLoginPasswordSetupRequired(user: any): boolean {
    // Admins are never forced into onboarding
    if (user.role === 'ADMIN') return false;

    // Only require setup if it's the first login AND they haven't changed their password yet
    // This allows users who failed the MFA step to skip the setup page on next login
    return !user.lastLoginAt && !user.lastPasswordChange;
  }

  private requiresAvatarOnboarding(user: {
    role: string;
    avatarStorageKey?: string | null;
  }): boolean {
    return (
      !['INVESTOR', 'SOLICITOR', 'MARKETING', 'SUPER_ADMIN', 'BROKER'].includes(
        user.role,
      ) && !user.avatarStorageKey
    );
  }

  private async signPartialToken(
    userId: string,
    stage: 'PASSWORD_SETUP' | 'MFA_REQUIRED',
  ) {
    return this.jwtService.signAsync(
      { sub: userId, partial: true, stage },
      { expiresIn: stage === 'PASSWORD_SETUP' ? '30m' : '15m' },
    );
  }

  private getRequestMetadata(request?: {
    ip?: string;
    headers?: Record<string, string | string[] | undefined>;
  }) {
    const rawUserAgent = request?.headers?.['user-agent'];
    const userAgent = Array.isArray(rawUserAgent)
      ? rawUserAgent[0]
      : rawUserAgent;

    return {
      ip: request?.ip ?? null,
      userAgent: userAgent ?? null,
    };
  }

  private hashPasswordResetToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private buildPasswordResetUrl(token: string) {
    const appUrl =
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      'http://localhost:5173';
    const normalizedAppUrl = appUrl.replace(/\/+$/, '');
    return `${normalizedAppUrl}/reset-password?token=${encodeURIComponent(token)}`;
  }

  private async createAuditEvent(input: {
    action: string;
    actorUserId?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    metadata?: Prisma.JsonValue;
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    };
  }) {
    const { ip, userAgent } = this.getRequestMetadata(input.request);

    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: input.actorUserId ?? null,
          action: input.action,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          metadata: input.metadata as any,
          ip,
          userAgent,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to write auth audit log for action=${input.action}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  private async issueMfaChallenge(user: { id: string; email: string }) {
    const dev2faCode = this.getDev2faCode();

    const otpCode =
      dev2faCode ?? Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: {
        otpCode,
        otpExpiresAt,
        mfaMethod: 'EMAIL_OTP',
        mfaEnabled: true,
      },
    });

    if (!dev2faCode) {
      await this.mailService.sendTwoFactorCode(user.email, otpCode);
    }

    const tempToken = await this.signPartialToken(user.id, 'MFA_REQUIRED');

    return {
      mfaRequired: true,
      tempToken,
      mfaMethod: 'EMAIL_OTP',
      email: user.email,
    };
  }

  async login(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { email, password, role } = LoginSchema.parse(dto);
    const normalizedEmail = email.trim().toLowerCase();

    const users = await this.prisma.user.findMany({
      where: {
        email: normalizedEmail,
        ...(role ? { role } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    let user: any = null;
    if (users.length === 1) {
      user = users[0];
    } else if (users.length > 1) {
      for (const candidate of users) {
        if (await argon2.verify(candidate.passwordHash, password)) {
          user = candidate;
          break;
        }
      }
    }

    if (!user || !(await argon2.verify(user.passwordHash, password))) {
      await this.createAuditEvent({
        action: 'LOGIN_FAILURE',
        entityType: 'USER',
        metadata: {
          email: normalizedEmail,
          role: role ?? null,
          reason: users.length > 1 && !user ? 'AMBIGUOUS_ROLE' : 'INVALID_CREDENTIALS',
        },
        request,
      });
      throw new UnauthorizedException(
        users.length > 1 && !user
          ? 'Please use the correct role-specific login page for this account.'
          : 'Invalid credentials',
      );
    }

    if (!user.isActive) {
      await this.createAuditEvent({
        action: 'LOGIN_FAILURE',
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          email: user.email,
          reason: 'ACCOUNT_DISABLED',
        },
        request,
      });
      throw new UnauthorizedException('Account is disabled');
    }

    if (this.isFirstLoginPasswordSetupRequired(user)) {
      await this.createAuditEvent({
        action: 'PASSWORD_SETUP_REQUIRED',
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          email: user.email,
          requiresAvatar: this.requiresAvatarOnboarding(user),
        },
        request,
      });
      const tempToken = await this.signPartialToken(user.id, 'PASSWORD_SETUP');
      return {
        passwordSetupRequired: true,
        requiresAvatar: this.requiresAvatarOnboarding(user),
        tempToken,
        email: user.email,
      };
    }

    await this.createAuditEvent({
      action: 'LOGIN_SUCCESS',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
        stage: 'PASSWORD_ACCEPTED',
      },
      request,
    });

    return this.issueMfaChallenge(user);
  }

  async completeFirstLoginPassword(dto: any, avatar?: Express.Multer.File) {
    const { token, newPassword } = CompleteFirstLoginSchema.parse(dto);

    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.stage !== 'PASSWORD_SETUP') {
      throw new UnauthorizedException('Invalid first-login token');
    }

    const user = await (this.prisma.user as any).findUnique({
      where: { id: payload.sub },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account not available');
    }

    if (!this.isFirstLoginPasswordSetupRequired(user)) {
      throw new BadRequestException(
        'Password setup is not required for this account',
      );
    }

    const isSameAsOldPassword = await argon2.verify(
      user.passwordHash,
      newPassword,
    );
    if (isSameAsOldPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    if (this.requiresAvatarOnboarding(user) && !avatar) {
      throw new BadRequestException(
        'Profile image is required during onboarding.',
      );
    }

    if (avatar) {
      try {
        await this.avatarService.uploadAvatarForUser(user.id, avatar);
      } catch (error) {
        this.logger.error(
          `Avatar upload failed during first-login password setup. userId=${user.id} email=${user.email}`,
          error instanceof Error ? error.stack : undefined,
        );
        throw error;
      }
    }

    const newPasswordHash = await argon2.hash(newPassword);
    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
        lastPasswordChange: new Date(),
      },
    });

    if (user.role === 'INVESTOR') {
      try {
        await this.mailService.sendInvestorOnboardingDocuments(
          user.email,
          user.fullName || user.email.split('@')[0] || 'Investor',
        );
      } catch (error) {
        this.logger.warn(
          `Failed to send onboarding documents after first-login password setup. userId=${user.id} email=${user.email}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }

    return this.issueMfaChallenge(user);
  }

  async forgotPassword(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { email } = ForgotPasswordSchema.parse(dto);
    const normalizedEmail = email.trim().toLowerCase();
    const matchingUsers = await (this.prisma.user as any).findMany({
      where: { email: normalizedEmail },
      orderBy: { createdAt: 'asc' },
    });
    const activeUsers = matchingUsers.filter((item: any) => item.isActive);
    const user = activeUsers.length === 1 ? activeUsers[0] : null;

    if (!user) {
      await this.createAuditEvent({
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'USER',
        metadata: {
          email: normalizedEmail,
          outcome: activeUsers.length > 1 ? 'AMBIGUOUS_ROLE' : 'IGNORED',
        },
        request,
      });
      return {
        success: true,
        message: PASSWORD_RESET_GENERIC_MESSAGE,
      };
    }

    const resetToken = randomBytes(32).toString('hex');
    const resetTokenHash = this.hashPasswordResetToken(resetToken);
    const passwordResetExpiresAt = new Date(
      Date.now() + PASSWORD_RESET_WINDOW_MS,
    );

    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: resetTokenHash,
        passwordResetExpiresAt,
      },
    });

    await this.mailService.sendPasswordReset(
      user.email,
      user.fullName || user.email.split('@')[0] || 'User',
      this.buildPasswordResetUrl(resetToken),
    );

    await this.createAuditEvent({
      action: 'PASSWORD_RESET_REQUESTED',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
        expiresAt: passwordResetExpiresAt.toISOString(),
      },
      request,
    });

    return {
      success: true,
      message: PASSWORD_RESET_GENERIC_MESSAGE,
    };
  }

  async resetPassword(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { token, newPassword } = ResetPasswordSchema.parse(dto);
    const passwordResetTokenHash = this.hashPasswordResetToken(token);

    const user = await (this.prisma.user as any).findFirst({
      where: {
        passwordResetTokenHash,
        passwordResetExpiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    const isSameAsOldPassword = await argon2.verify(
      user.passwordHash,
      newPassword,
    );
    if (isSameAsOldPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const passwordHash = await argon2.hash(newPassword);
    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: {
        passwordHash,
        lastPasswordChange: new Date(),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        otpCode: null,
        otpExpiresAt: null,
      },
    });

    await this.createAuditEvent({
      action: 'PASSWORD_RESET_COMPLETED',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
      },
      request,
    });

    return { success: true };
  }

  async completeAccountSetupPassword(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { token, newPassword } = ResetPasswordSchema.parse(dto);
    const passwordResetTokenHash = this.hashPasswordResetToken(token);

    const user = await (this.prisma.user as any).findFirst({
      where: {
        passwordResetTokenHash,
        passwordResetExpiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid or expired setup token');
    }

    const isSameAsOldPassword = await argon2.verify(
      user.passwordHash,
      newPassword,
    );
    if (isSameAsOldPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const passwordHash = await argon2.hash(newPassword);
    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: {
        passwordHash,
        lastPasswordChange: new Date(),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        otpCode: null,
        otpExpiresAt: null,
      },
    });

    if (user.role === 'INVESTOR') {
      try {
        await this.mailService.sendInvestorOnboardingDocuments(
          user.email,
          user.fullName || user.email.split('@')[0] || 'Investor',
        );
      } catch (error) {
        this.logger.warn(
          `Failed to send onboarding documents after account setup. userId=${user.id} email=${user.email}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }

    await this.createAuditEvent({
      action: 'ACCOUNT_SETUP_COMPLETED',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
        role: user.role,
      },
      request,
    });

    return this.issueMfaChallenge(user);
  }

  async verify2fa(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { code, token } = Verify2faSchema.parse(dto);

    let payload;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.stage && payload.stage !== 'MFA_REQUIRED') {
      throw new UnauthorizedException('Complete password setup first');
    }

    const user = await (this.prisma.user as any).findUnique({
      where: { id: payload.sub },
    });
    if (!user) throw new UnauthorizedException();

    const dev2faCode = this.getDev2faCode();
    if (dev2faCode && code === dev2faCode) {
      await (this.prisma.user as any).update({
        where: { id: user.id },
        data: { otpCode: null, otpExpiresAt: null, lastLoginAt: new Date() },
      });

      await this.createAuditEvent({
        action: 'MFA_VERIFIED',
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          email: user.email,
          method: 'DEV_OVERRIDE',
        },
        request,
      });

      return this.generateTokens(user);
    }

    // Verify OTP
    const userData = user;
    if (
      !userData.otpCode ||
      !userData.otpExpiresAt ||
      userData.otpExpiresAt < new Date()
    ) {
      await this.createAuditEvent({
        action: 'MFA_FAILURE',
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          email: user.email,
          reason: 'CODE_EXPIRED',
        },
        request,
      });
      throw new UnauthorizedException('Security code expired');
    }

    if (userData.otpCode !== code) {
      await this.createAuditEvent({
        action: 'MFA_FAILURE',
        actorUserId: user.id,
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          email: user.email,
          reason: 'INVALID_CODE',
        },
        request,
      });
      throw new UnauthorizedException('Invalid security code');
    }

    // Clear OTP after successful verification
    await (this.prisma.user as any).update({
      where: { id: user.id },
      data: { otpCode: null, otpExpiresAt: null, lastLoginAt: new Date() },
    });

    await this.createAuditEvent({
      action: 'MFA_VERIFIED',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
        method: 'EMAIL_OTP',
      },
      request,
    });

    return this.generateTokens(user);
  }

  async resend2fa(
    dto: any,
    request?: {
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const { token } = Resend2faSchema.parse(dto);

    let payload;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.stage && payload.stage !== 'MFA_REQUIRED') {
      throw new UnauthorizedException('Complete password setup first');
    }

    const user = await (this.prisma.user as any).findUnique({
      where: { id: payload.sub },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account not available');
    }

    const challenge = await this.issueMfaChallenge(user);

    await this.createAuditEvent({
      action: 'MFA_CODE_RESENT',
      actorUserId: user.id,
      entityType: 'USER',
      entityId: user.id,
      metadata: {
        email: user.email,
        method: 'EMAIL_OTP',
      },
      request,
    });

    return challenge;
  }

  async refreshTokens(refreshToken: string) {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken);
      const user = await (this.prisma.user as any).findUnique({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException();
      }

      return this.generateTokens(user);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async generateTokens(user: any) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, { expiresIn: '15m' }),
      this.jwtService.signAsync(payload, { expiresIn: '7d' }),
    ]);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }
  async changePassword(userId: string, dto: any) {
    const { currentPassword, newPassword } = ChangePasswordSchema.parse(dto);

    const user = await (this.prisma.user as any).findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Verify current password
    const isCurrentPasswordValid = await argon2.verify(
      user.passwordHash,
      currentPassword,
    );
    if (!isCurrentPasswordValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    // Verify new password is not the same as the current one
    const isSameAsOld = await argon2.verify(user.passwordHash, newPassword);
    if (isSameAsOld) {
      throw new BadRequestException(
        'New password cannot be the same as the current password',
      );
    }

    // Hash and update
    const passwordHash = await argon2.hash(newPassword);
    await (this.prisma.user as any).update({
      where: { id: userId },
      data: {
        passwordHash,
        lastPasswordChange: new Date(),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });

    return { success: true };
  }
}
