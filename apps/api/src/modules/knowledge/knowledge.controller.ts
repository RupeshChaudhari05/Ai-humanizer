import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { KnowledgeService } from './knowledge.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { Tenant, Scopes } from '../../common/decorators/public.decorator';

@Controller('knowledge')
@ApiTags('Knowledge Base')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class KnowledgeController {
  constructor(private readonly service: KnowledgeService) {}

  @Get() list(@Tenant() tid: string, @Query('sourceType') type?: string) { return this.service.list(tid, type); }
  @Get(':id') findOne(@Param('id') id: string, @Tenant() tid: string) { return this.service.findById(id, tid); }

  @Post() @Scopes('knowledge:write') create(@Tenant() tid: string, @Body() body: any) {
    return this.service.create(tid, body);
  }

  @Post(':id/sync-embeddings') @Scopes('knowledge:write') sync(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.syncEmbeddings(id, tid);
  }

  @Delete(':id') @Scopes('knowledge:write') remove(@Param('id') id: string, @Tenant() tid: string) {
    return this.service.delete(id, tid);
  }
}
