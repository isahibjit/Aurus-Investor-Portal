import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { DocumentsModule } from './documents/documents.module';
import { MessagingModule } from './messaging/messaging.module';
import { SignatureModule } from './signature/signature.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MailModule } from './mail/mail.module';
import { MailAdminModule } from './mail/mail-admin.module';
import { UsersModule } from './users/users.module';
import { InvestorsModule } from './investors/investors.module';
import { WelcomeKitModule } from './welcome-kit/welcome-kit.module';
import { PlatformSettingsModule } from './platform-settings/platform-settings.module';
import { PaymentsModule } from './payments/payments.module';
import { WarmupController } from './warmup.controller';
import { WarmupService } from './warmup.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.CI === 'true',
      envFilePath: [join(__dirname, '..', '.env'), '.env'],
    }),
    PrismaModule,
    AuthModule,
    OnboardingModule,
    DocumentsModule,
    MessagingModule,
    SignatureModule,
    NotificationsModule,
    MailModule,
    MailAdminModule,
    UsersModule,
    InvestorsModule,
    WelcomeKitModule,
    PlatformSettingsModule,
    PaymentsModule,
  ],
  controllers: [AppController, WarmupController],
  providers: [AppService, WarmupService],
})
export class AppModule {}
