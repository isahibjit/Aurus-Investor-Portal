import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

type WarmupSource = 'bootstrap' | 'external';

@Injectable()
export class WarmupService {
  constructor(private readonly prisma: PrismaService) {}

  async run(source: WarmupSource) {
    await this.prisma.warmup();

    return {
      status: 'ok' as const,
      source,
      database: 'connected' as const,
      timestamp: new Date().toISOString(),
    };
  }
}
