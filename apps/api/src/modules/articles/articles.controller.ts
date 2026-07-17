import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, HttpCode } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ArticlesService } from './articles.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { CurrentUser, Tenant, Scopes } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { generateArticleSchema } from '@aiwp/shared';
import type { JwtPayload } from '@aiwp/shared';

@Controller('articles')
@ApiTags('Articles')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class ArticlesController {
  constructor(private readonly service: ArticlesService) {}

  @Get() list(@Tenant() tid: string, @Query('projectId') pid?: string, @Query('status') status?: string, @Query('limit') limit = 20, @Query('cursor') cursor?: string) {
    return this.service.list(tid, pid, status, limit, cursor);
  }

  @Get(':id') findOne(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.findById(id, tid);
  }

  @Get(':id/versions') history(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.getHistory(id, tid);
  }

  @Get('job/:jobId') jobStatus(@Param('jobId') jobId: string, @Tenant() tid: string) {
    return this.service.getJobStatus(jobId, tid);
  }

  @Post()
  @Scopes('articles:write')
  create(@Tenant() tid: string, @CurrentUser() user: JwtPayload, @Body() body: { title: string; topic?: string; projectId: string }) {
    return this.service.create(tid, body.projectId, user.sub, body);
  }

  @Post(':id/generate')
  @Scopes('articles:write')
  async generate(@Param('id') id: string, @Tenant() tid: string, @CurrentUser() user: JwtPayload, @Body(new ZodValidationPipe(generateArticleSchema)) input: any) {
    const result = await this.service.generate(id, tid, user.sub, input);
    return { ...result, articleId: id };
  }

  @Post(':id/versions')
  @Scopes('articles:write')
  async saveVersion(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.updateVersion(id, tid);
  }

  @Post(':id/regenerate-section/:sectionId')
  @Scopes('articles:write')
  async regenSection(@Param('id') id: string, @Param('sectionId') sid: string, @Tenant() tid: string, @CurrentUser() user: JwtPayload, @Body() body?: { instruction?: string }) {
    return this.service.regenerateSection(id, sid, tid, user.sub, body?.instruction);
  }
}
