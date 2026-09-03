import { Injectable, Logger } from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from '@aiwp/shared';

@WebSocketGateway({
  cors: { origin: process.env.CORS_ORIGIN ?? '*', credentials: true },
  namespace: '/',
  path: '/socket.io',
})
@Injectable()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwt: JwtService) { }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = (client.handshake.auth?.token ?? client.handshake.headers?.authorization?.replace('Bearer ', '')) as string;
      if (!token) throw new Error('no token');
      const payload = this.jwt.verify<JwtPayload>(token, { secret: process.env.JWT_ACCESS_SECRET });
      (client.data as any).user = payload;
      client.join(`tenant:${payload.tenantId}`);
      client.join(`user:${payload.sub}`);
      this.logger.debug(`Client connected user=${payload.sub} tenant=${payload.tenantId}`);
    } catch {
      this.logger.warn(`Socket rejected: invalid auth`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Client disconnected id=${client.id}`);
  }

  @SubscribeMessage('subscribe:job')
  handleSubscribeJob(client: Socket, @MessageBody() data: { jobId?: string } | string): void {
    const jobId = typeof data === 'string' ? data : data?.jobId;
    if (jobId) {
      client.join(`job:${jobId}`);
      this.logger.debug(`Client joined job room job:${jobId}`);
    }
  }

  emitJobProgress(articleId: string, data: unknown): void {
    this.server?.to(`job:${articleId}`).emit('generation.progress', data);
  }

  emitJobCompleted(articleId: string, data: unknown): void {
    const payload = typeof data === 'object' && data !== null ? { ...(data as Record<string, unknown>) } : {};
    this.server?.to(`job:${articleId}`).emit('generation.completed', { articleId, ...payload });
  }

  emitJobFailed(articleId: string, error: string): void {
    this.server?.to(`job:${articleId}`).emit('generation.failed', { articleId, error });
  }

  emitToUser(userId: string, event: string, data: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, data);
  }

  emitToTenant(tenantId: string, event: string, data: unknown): void {
    this.server?.to(`tenant:${tenantId}`).emit(event, data);
  }
}
