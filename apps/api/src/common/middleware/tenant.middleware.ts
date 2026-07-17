import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { nanoid } from 'nanoid';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, _res: Response, next: NextFunction) {
    const reqAny = req as any;
    reqAny['requestId'] = req.headers['x-request-id'] ?? nanoid(16);
    next();
  }
}

@Injectable()
export class TenantResolverMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantResolverMiddleware.name);

  use(req: Request, _res: Response, next: NextFunction) {
    const reqAny = req as any;
    const user = reqAny['user'];
    if (user?.tenantId) {
      reqAny['tenantId'] = user.tenantId;
    }
    next();
  }
}
