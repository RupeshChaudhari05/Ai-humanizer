import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { CurrentUser, Tenant, Scopes } from '../../common/decorators/public.decorator';
import type { JwtPayload } from '@aiwp/shared';

@Controller('projects')
@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get() list(@Tenant() tid: string, @Query('limit') limit = 20, @Query('cursor') cursor?: string) {
    return this.service.list(tid, limit, cursor);
  }

  @Get(':id') findOne(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.findById(id, tid);
  }

  @Post()
  @Scopes('articles:write')
  create(@Tenant() tid: string, @CurrentUser() user: JwtPayload, @Body() body: { name: string; description?: string }) {
    return this.service.create(tid, user.orgId, user.sub, body);
  }

  @Patch(':id')
  @Scopes('articles:write')
  update(@Param('id') id: string, @Tenant() tid: string, @Body() body: { name?: string; description?: string }) {
    return this.service.update(id, tid, body);
  }

  @Delete(':id')
  @Scopes('articles:write')
  remove(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.remove(id, tid);
  }
}
