import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    await this.warmup();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async warmup(): Promise<void> {
    await this.$connect();
    await this.$queryRawUnsafe('SELECT 1');
  }
}
