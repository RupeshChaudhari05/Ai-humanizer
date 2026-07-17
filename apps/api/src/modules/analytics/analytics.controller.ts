import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { Tenant } from '../../common/decorators/public.decorator';

@Controller('analytics')
@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('overview')
  overview(@Tenant() tid: string) {
    return this.service.overview(tid);
  }

  @Get('articles-by-day')
  articlesByDay(@Tenant() tid: string, @Query('days') days = '30') {
    return this.service.articlesByDay(tid, Number(days));
  }

  @Get('cost-by-agent')
  costByAgent(@Tenant() tid: string) {
    return this.service.costByAgent(tid);
  }

  @Get('quality-trend')
  qualityTrend(@Tenant() tid: string, @Query('days') days = '30') {
    return this.service.qualityTrend(tid, Number(days));
  }
}
