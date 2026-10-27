import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { MailModule } from '../mail/mail.module';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { SignatureAliasController, SignatureController } from './signature.controller';
import { SignatureQueueService } from './signature-queue.service';
import { SignatureService } from './signature.service';

@Module({
  imports: [DocumentsModule, OnboardingModule, MailModule],
  providers: [SignatureService, SignatureQueueService],
  controllers: [SignatureController, SignatureAliasController],
  exports: [SignatureService, SignatureQueueService],
})
export class SignatureModule {}
