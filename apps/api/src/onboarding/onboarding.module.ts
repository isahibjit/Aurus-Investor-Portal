import { Module } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [NotificationsModule, MailModule],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
