import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma';
import { PromptsService } from './prompts.service';
import { PromptsController } from './prompts.controller';

@Module({ imports: [PrismaModule], controllers: [PromptsController], providers: [PromptsService], exports: [PromptsService] })
export class PromptsModule {}
