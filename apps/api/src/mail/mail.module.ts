import { Module, Global } from '@nestjs/common';
import { MailService } from './mail.service';
import { MailAssetsService } from './mail-assets.service';
import { ConfigModule } from '@nestjs/config';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [MailService, MailAssetsService],
  exports: [MailService, MailAssetsService],
})
export class MailModule {}
