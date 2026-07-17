import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';

@Module({ imports: [PrismaModule], controllers: [MediaController], providers: [MediaService], exports: [MediaService] })
export class MediaModule {}
