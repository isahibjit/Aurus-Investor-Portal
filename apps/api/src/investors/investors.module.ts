import { Module } from '@nestjs/common';
import { InvestorController } from './investors.controller';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { SignatureModule } from '../signature/signature.module';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AvatarModule } from '../avatar/avatar.module';
import { PlatformSettingsModule } from '../platform-settings/platform-settings.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [
    OnboardingModule,
    AuthModule,
    MailModule,
    SignatureModule,
    DocumentsModule,
    NotificationsModule,
    AvatarModule,
    PlatformSettingsModule,
    PaymentsModule,
  ],
  controllers: [InvestorController],
})
export class InvestorsModule {}
