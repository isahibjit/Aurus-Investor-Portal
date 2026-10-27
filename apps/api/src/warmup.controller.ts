import { Controller, Get } from '@nestjs/common';
import { WarmupService } from './warmup.service';

@Controller()
export class WarmupController {
  constructor(private readonly warmupService: WarmupService) {}

  @Get('warmup')
  warmup() {
    return this.warmupService.run('external');
  }
}
