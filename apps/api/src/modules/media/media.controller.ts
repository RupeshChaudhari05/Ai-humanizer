import { Controller, Get, Post, Param, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { MediaService } from './media.service';
import { ScopesGuard, TenantGuard } from '../../common/guards';
import { Tenant, Scopes } from '../../common/decorators/public.decorator';

@Controller('media')
@ApiTags('Media')
@ApiBearerAuth()
@UseGuards(ScopesGuard, TenantGuard)
export class MediaController {
  constructor(private readonly service: MediaService) { }

  @Get() list(@Tenant() tid: string, @Query('articleId') aid?: string) { return this.service.list(tid, aid); }
  @Get(':id') findOne(@Param('id') id: string, @Tenant() tid: string) { return this.service.findById(id, tid); }

  @Post('upload')
  @Scopes('articles:write')
  @UseInterceptors(FileInterceptor('file'))
  async upload(@Tenant() tid: string, @Query('articleId') aid: string, @UploadedFile() file: any) {
    return this.service.upload(tid, aid ?? null, { filename: file.originalname, mimetype: file.mimetype, size: file.size, buffer: file.buffer });
  }
}
