import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from './prisma/prisma.service';
import { WarmupService } from './warmup.service';

describe('WarmupService', () => {
  let service: WarmupService;
  const prisma = {
    warmup: jest.fn(),
  };

  beforeEach(async () => {
    prisma.warmup.mockReset();
    prisma.warmup.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WarmupService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<WarmupService>(WarmupService);
  });

  it('warms Prisma and returns a ready payload', async () => {
    const result = await service.run('bootstrap');

    expect(prisma.warmup).toHaveBeenCalledTimes(1);
    expect(result).toEqual(
      expect.objectContaining({
        status: 'ok',
        source: 'bootstrap',
        database: 'connected',
      }),
    );
    expect(result.timestamp).toEqual(expect.any(String));
  });
});
