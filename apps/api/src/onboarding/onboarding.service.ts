import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InvestorStatus } from '@aurus/shared';
import { RealtimeGateway } from '../notifications/realtime.gateway';
import { MailService } from '../mail/mail.service';

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private prisma: PrismaService,
    private realtimeGateway: RealtimeGateway,
    private mailService: MailService,
  ) {}

  private readonly StatusOrder: InvestorStatus[] = [
    'ONBOARDING_INITIATED',
    'ENGAGEMENT_SIGNED',
    'AWAITING_PAYMENT_CONFIRMATION',
    'KYC_PENDING',
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
    'COMPLETED',
  ];

  private readonly transitions: Record<
    InvestorStatus | 'KYC_REQUESTED',
    InvestorStatus[]
  > = {
    ONBOARDING_INITIATED: [
      'ENGAGEMENT_SIGNED',
      'AWAITING_PAYMENT_CONFIRMATION',
      'KYC_PENDING',
    ],
    ENGAGEMENT_SIGNED: ['AWAITING_PAYMENT_CONFIRMATION', 'KYC_PENDING'],
    AWAITING_PAYMENT_CONFIRMATION: ['KYC_PENDING'],
    KYC_REQUESTED: ['KYC_PENDING'], // Legacy status - allow transition to new status
    KYC_PENDING: [
      'KYC_APPROVED',
      'AWAITING_PAYMENT_CONFIRMATION',
      'KYC_PENDING',
    ], // Allow rollback or self-update for review update
    KYC_APPROVED: ['SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'],
    SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: [
      'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    ],
    SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: ['SOLICITOR_FUNDS_RECEIVED'],
    SOLICITOR_FUNDS_RECEIVED: ['SOLICITOR_FUNDS_TRANSFERRED'],
    SOLICITOR_FUNDS_TRANSFERRED: ['ADMIN_FUNDS_CONFIRMED'],
    ADMIN_FUNDS_CONFIRMED: ['COMPLETED'],
    COMPLETED: [],
  };

  async updateStatus(
    investorId: string,
    toStatus: InvestorStatus,
    actorUserId: string,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: {
        user: { select: { id: true, email: true } },
        assignedSolicitor: {
          select: { id: true, email: true, fullName: true },
        },
      },
    });

    if (!investor) throw new BadRequestException('Investor not found');

    const fromStatus = investor.status as InvestorStatus;

    // Validate transition
    if (!this.isValidTransition(fromStatus, toStatus)) {
      throw new ForbiddenException(
        `Invalid status transition from ${fromStatus} to ${toStatus}`,
      );
    }

    const changedAt = new Date();
    const changedAtIso = changedAt.toISOString();
    const recipientIds = [investor.userId, investor.assignedSolicitorId].filter(
      (userId): userId is string => Boolean(userId),
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      // Update investor profile
      const updatedProfile = await tx.investorProfile.update({
        where: { id: investorId },
        data: {
          status: toStatus,
          statusUpdatedAt: changedAt,
        },
      });

      // Record history
      await tx.statusHistory.create({
        data: {
          investorId,
          fromStatus,
          toStatus,
          changedByUserId: actorUserId,
          createdAt: changedAt,
        },
      });

      // Update onboarding step
      await tx.onboardingStep.upsert({
        where: { investorId_stepKey: { investorId, stepKey: toStatus } },
        create: {
          investorId,
          stepKey: toStatus,
          state: 'DONE',
          completedAt: changedAt,
        },
        update: { state: 'DONE', completedAt: changedAt },
      });

      // Log audit
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'STATUS_CHANGE',
          entityType: 'INVESTOR',
          entityId: investorId,
          metadata: { fromStatus, toStatus },
        },
      });

      // Only create notification if status actually changed
      if (fromStatus !== toStatus) {
        await tx.notification.createMany({
          data: recipientIds.map((userId) => ({
            userId,
            type: 'STATUS_CHANGED',
            channel: 'IN_APP',
            payload: {
              event: 'ONBOARDING_STATUS_ADVANCED',
              investorId,
              investorName: investor.fullName,
              investorEmail: investor.user.email,
              fromStatus,
              toStatus,
              changedByUserId: actorUserId,
              changedAt: changedAtIso,
            },
            sentAt: changedAt,
          })),
        });
      }

      return updatedProfile;
    });

    // Only emit realtime event and send emails if status actually changed
    if (fromStatus !== toStatus) {
      const realtimePayload = {
        event: 'ONBOARDING_STATUS_ADVANCED',
        investorId,
        investorName: investor.fullName,
        investorEmail: investor.user.email,
        fromStatus,
        toStatus,
        changedByUserId: actorUserId,
        changedAt: changedAtIso,
      };

      this.realtimeGateway.emitToUser(
        investor.userId,
        'onboarding:status-changed',
        realtimePayload,
      );
      if (investor.assignedSolicitorId) {
        this.realtimeGateway.emitToUser(
          investor.assignedSolicitorId,
          'onboarding:status-changed',
          realtimePayload,
        );
      }

      try {
        await this.mailService.sendOnboardingStepAdvancedEmails({
          investorEmail: investor.user.email,
          investorName: investor.fullName,
          solicitorEmail: investor.assignedSolicitor?.email,
          fromStatus,
          toStatus,
        });

        if (
          toStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' &&
          investor.assignedSolicitor?.email &&
          investor.assignedSolicitor?.fullName
        ) {
          await this.mailService.sendSubscriptionReviewRequest(
            investor.assignedSolicitor.email,
            investor.assignedSolicitor.fullName,
            investor.fullName,
          );
        }
      } catch (error: any) {
        this.logger.warn(
          `Unable to send onboarding step email alerts for investorId=${investorId}: ${error?.message || error}`,
        );
      }
    }

    return updated;
  }

  private isValidTransition(from: InvestorStatus, to: InvestorStatus): boolean {
    const allowedTargets = this.transitions[from] || [];
    return allowedTargets.includes(to);
  }
}
