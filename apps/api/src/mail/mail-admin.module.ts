import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailAdminController } from './mail-admin.controller';
import { MailAssetsController } from './mail-assets.controller';
import { MailAssetsService } from './mail-assets.service';

@Module({
  imports: [AuthModule],
  controllers: [MailAdminController, MailAssetsController],
  providers: [MailAssetsService],
})
export class MailAdminModule {}
