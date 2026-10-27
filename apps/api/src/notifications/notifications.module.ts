import { Module, Global } from '@nestjs/common';
import { EmailService } from './email.service';
import { RealtimeGateway } from './realtime.gateway';
import { AuthModule } from '../auth/auth.module';
import { NotificationsController } from './notifications.controller';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [EmailService, RealtimeGateway],
  exports: [EmailService, RealtimeGateway],
})
export class NotificationsModule {}
