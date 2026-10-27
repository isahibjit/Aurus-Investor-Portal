import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class BigIntSerializationInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<any> {
    return next
      .handle()
      .pipe(map((value) => this.serializeBigInt(value, new WeakSet<object>())));
  }

  private serializeBigInt(value: any, seen: WeakSet<object>): any {
    if (typeof value === 'bigint') {
      return value.toString();
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.serializeBigInt(item, seen));
    }

    if (value && typeof value === 'object') {
      if (value instanceof Date) {
        return value;
      }

      if (Buffer.isBuffer(value)) {
        return value;
      }

      if (!this.isPlainObject(value)) {
        return value;
      }

      if (seen.has(value)) {
        return value;
      }
      seen.add(value);

      const output: Record<string, any> = {};
      for (const [key, nested] of Object.entries(value)) {
        output[key] = this.serializeBigInt(nested, seen);
      }
      return output;
    }

    return value;
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object') {
      return false;
    }

    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }
}
