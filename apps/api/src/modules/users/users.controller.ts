import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { CurrentUser, Tenant } from '../../common/decorators/public.decorator';
import type { JwtPayload } from '@aiwp/shared';

@Controller('users')
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  list(@Tenant() tenantId: string, @Query('limit') limit = 20, @Query('cursor') cursor?: string) {
    return this.service.list(tenantId, limit, cursor);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Tenant() tenantId: string) {
    return this.service.findById(id, tenantId);
  }
}
