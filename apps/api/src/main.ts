import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import cookieParser = require('cookie-parser');
import helmet from 'helmet';
import { BigIntSerializationInterceptor } from './common/interceptors/bigint-serialization.interceptor';
import { WarmupService } from './warmup.service';
import { ZodFilter } from './common/filters/zod-exception.filter';

const ensureBigIntJsonSerialization = () => {
  const proto = BigInt.prototype as any;
  if (typeof proto.toJSON === 'function') {
    return;
  }

  Object.defineProperty(proto, 'toJSON', {
    value() {
      return this.toString();
    },
    writable: true,
    configurable: true,
  });
};

async function bootstrap() {
  ensureBigIntJsonSerialization();

  const app = await NestFactory.create(AppModule, { rawBody: true });
  const expressApp = app.getHttpAdapter().getInstance();

  expressApp.set('etag', false);
  expressApp.use('/api/v1', (_req: any, res: any, next: () => void) => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate',
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'warmup', method: RequestMethod.GET }],
  });
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  app.useGlobalFilters(new ZodFilter());
  app.useGlobalInterceptors(new BigIntSerializationInterceptor());
  app.use(cookieParser());
  app.use(helmet());

  const origins = Array.from(
    new Set([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      ...(process.env.APP_URL?.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean) ?? []),
    ]),
  );

  app.enableCors({
    origin: origins,
    credentials: true,
  });

  await app.init();
  await app.get(WarmupService).run('bootstrap');

  const port = Number(process.env.PORT || 3000);
  await app.listen(port);
}
bootstrap();
