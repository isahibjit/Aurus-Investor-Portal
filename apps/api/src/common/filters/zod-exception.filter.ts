import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { ZodError } from 'zod';

@Catch(ZodError)
export class ZodFilter implements ExceptionFilter {
  catch(exception: ZodError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const status = HttpStatus.BAD_REQUEST;

    // Get the first error message or join them
    const message = exception.errors[0]?.message || 'Validation failed';

    response.status(status).json({
      statusCode: status,
      message: message,
      error: 'Bad Request',
    });
  }
}
