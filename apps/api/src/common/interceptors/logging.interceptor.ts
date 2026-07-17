import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import type { Response } from 'express';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const { method, url, requestId, tenantId } = request;
    const startTime = Date.now();
    const userId = request.user?.sub;

    return next.handle().pipe(
      tap(() => {
        const response = context.switchToHttp().getResponse<Response>();
        const duration = Date.now() - startTime;
        this.logger.log(
          `${method} ${url} → ${response.statusCode} ${duration}ms [reqId=${requestId} tenant=${tenantId} user=${userId}]`,
        );
      }),
      catchError((err) => {
        const duration = Date.now() - startTime;
        this.logger.error(
          `${method} ${url} → ${err.status ?? 500} ${duration}ms [reqId=${requestId} tenant=${tenantId}]`,
          err.stack,
        );
        throw err;
      }),
    );
  }
}
