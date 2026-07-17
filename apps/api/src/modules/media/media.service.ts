import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class MediaService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, articleId?: string) {
    return this.prisma.media.findMany({ where: { tenantId, articleId }, orderBy: { createdAt: 'desc' } });
  }

  async findById(id: string, tenantId: string) {
    return this.prisma.media.findFirst({ where: { id, tenantId } });
  }

  async upload(tenantId: string, articleId: string | null, file: { filename: string; mimetype: string; size: number; buffer: Buffer }) {
    const storageKey = `tenants/${tenantId}/${Date.now()}-${file.filename}`;
    const url = `${process.env.MINIO_ENDPOINT ?? 'localhost'}:${process.env.MINIO_PORT ?? 9000}/${process.env.MINIO_BUCKET ?? 'ai-writer-media'}/${storageKey}`;
    const record = await this.prisma.media.create({
      data: { id: require('uuid').v4(), tenantId, articleId: articleId as any, kind: file.mimetype.startsWith('image/') ? 'IMAGE' : 'OTHER', filename: file.filename, storageKey, bucket: process.env.MINIO_BUCKET ?? 'ai-writer-media', mimeType: file.mimetype, sizeBytes: BigInt(file.size), url },
    });
    // In production: actually upload to MinIO via S3 SDK
    return record;
  }
}
