import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PromptsService } from './prompts.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { Tenant, Scopes } from '../../common/decorators/public.decorator';

@Controller('prompts')
@ApiTags('Prompts')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class PromptsController {
  constructor(private readonly service: PromptsService) {}

  @Get() list(@Tenant() tid: string, @Query('agentName') agent?: string, @Query('status') status?: string) {
    return this.service.list(tid, agent, status);
  }

  @Get(':id') findOne(@Param('id') id: string) { return this.service.findById(id); }

  @Post() @Scopes('prompts:write') create(@Tenant() tid: string, @Body() body: any) {
    return this.service.create({ ...body, tenantId: tid });
  }
}
