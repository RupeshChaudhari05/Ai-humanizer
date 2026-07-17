import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiError } from '@aiwp/shared';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error: ApiError = {
      type: 'internal',
      title: 'Internal Server Error',
      status,
      instance: request.url,
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'object' && res !== null) {
        const r = res as any;
        error = {
          type: r.error?.toLowerCase().replace(/\s+/g, '-') ?? 'error',
          title: r.message ?? exception.message,
          status,
          detail: r.detail,
          instance: request.url,
          errors: r.errors,
        };
      } else {
        error.title = String(res);
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
      error.detail = process.env.NODE_ENV === 'development' ? exception.message : undefined;
    }

    response.status(status).json(error);
  }
}
