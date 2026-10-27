import {
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  Request,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard } from '../auth/guards/auth.guard';

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  private isSolicitorFeeRestrictedNotification(
    notification: { type: string; payload: unknown },
    role: string | undefined,
  ) {
    if (role !== 'ADMIN') {
      return false;
    }

    const payload =
      notification.payload && typeof notification.payload === 'object'
        ? (notification.payload as Record<string, unknown>)
        : {};
    const event = String(payload.event || '').toUpperCase();
    const type = notification.type.toUpperCase();

    return (
      type.includes('SOLICITOR_FEE') ||
      event.includes('SOLICITOR_FEE') ||
      event === 'PAYMENT_CONFIRMED'
    );
  }

  @Get('me')
  async getMyNotifications(@Request() req: any) {
    const notifications = await this.prisma.notification.findMany({
      where: { userId: req.user.sub },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        type: true,
        channel: true,
        payload: true,
        createdAt: true,
        readAt: true,
      },
    });

    return notifications
      .filter(
        (notification) =>
          !this.isSolicitorFeeRestrictedNotification(
            notification,
            req.user?.role,
          ),
      )
      .map((notification) => ({
        id: notification.id,
        type: notification.type,
        channel: notification.channel,
        payload: notification.payload,
        createdAt: notification.createdAt,
        readAt: notification.readAt,
        isRead: !!notification.readAt,
      }));
  }

  @Patch(':id/read')
  async markAsRead(@Request() req: any, @Param('id') id: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId: req.user.sub },
      select: { id: true, readAt: true },
    });

    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    if (existing.readAt) {
      return { id: existing.id, readAt: existing.readAt, isRead: true };
    }

    const updated = await this.prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
      select: { id: true, readAt: true },
    });

    return { id: updated.id, readAt: updated.readAt, isRead: true };
  }

  @Patch('me/read-all')
  async markAllAsRead(@Request() req: any) {
    const readAt = new Date();
    const result = await this.prisma.notification.updateMany({
      where: {
        userId: req.user.sub,
        readAt: null,
      },
      data: { readAt },
    });

    return { updatedCount: result.count, readAt, isRead: true };
  }

  @Delete('me/clear-all')
  async clearAll(@Request() req: any) {
    const result = await this.prisma.notification.deleteMany({
      where: { userId: req.user.sub },
    });

    return { deletedCount: result.count };
  }
}
