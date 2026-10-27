import { Module } from '@nestjs/common';
import { WelcomeKitService } from './welcome-kit.service';
import { WelcomeKitController } from './welcome-kit.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [WelcomeKitController],
  providers: [WelcomeKitService],
  exports: [WelcomeKitService],
})
export class WelcomeKitModule {}
