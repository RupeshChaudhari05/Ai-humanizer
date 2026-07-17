import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';

@Module({ imports: [PrismaModule], controllers: [ProjectsController], providers: [ProjectsService], exports: [ProjectsService] })
export class ProjectsModule {}
