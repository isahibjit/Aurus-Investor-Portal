import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { AuthModule } from '../auth/auth.module';
import { AvatarModule } from '../avatar/avatar.module';
import { SignatureModule } from '../signature/signature.module';

@Module({
  imports: [AuthModule, AvatarModule, SignatureModule],
  controllers: [UsersController],
})
export class UsersModule {}
