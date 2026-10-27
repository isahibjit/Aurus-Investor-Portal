import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmailService {
  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {
    // Adapter logic (SMTP / SendGrid)
  }

  async sendNotification(userId: string, type: string, payload: any) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    // Log notification in DB
    await this.prisma.notification.create({
      data: {
        userId,
        type: type as any,
        payload,
      },
    });

    // Actually send email via MailHog (local) or SendGrid (prod)
    console.log(`Sending email to ${user.email}: ${type}`, payload);
  }
}
