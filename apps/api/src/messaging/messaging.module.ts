import { Module } from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { AuthModule } from '../auth/auth.module';
import { MessagingController } from './messaging.controller';
import { DocumentsModule } from '../documents/documents.module';
import { AvatarModule } from '../avatar/avatar.module';

@Module({
  imports: [AuthModule, DocumentsModule, AvatarModule],
  controllers: [MessagingController],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
