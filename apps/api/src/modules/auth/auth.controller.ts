import { Controller, Post, Body, UseGuards, Req, Res, HttpCode } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { loginSchema, registerSchema, refreshTokenSchema } from '@aiwp/shared';
import type { Request, Response } from 'express';

@Controller('auth')
@ApiTags('Authentication')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  async register(@Body(new ZodValidationPipe(registerSchema)) body: any, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.register(body.email, body.password, body.fullName, body.organizationName, body.tenantName);
    this.setRefreshCookie(res, tokens.refreshToken);
    return { ...tokens, refreshToken: undefined };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body(new ZodValidationPipe(loginSchema)) body: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.login(body.email, body.password);
    this.setRefreshCookie(res, tokens.refreshToken);
    return { ...tokens, refreshToken: undefined };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(new ZodValidationPipe(refreshTokenSchema)) body: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.refreshToken(body.refreshToken, req.headers['user-agent'] as string, req.ip);
    this.setRefreshCookie(res, tokens.refreshToken);
    return { ...tokens, refreshToken: undefined };
  }

  @Post('logout')
  @HttpCode(204)
  async logout() {
    // Token denylist handled by middleware; client clears cookie.
    return;
  }

  private setRefreshCookie(res: Response, token: string) {
    const secure = process.env.SECURE_COOKIES === 'true';
    res.cookie('refresh_token', token, {
      httpOnly: true, sameSite: 'lax', secure, path: '/api/v1/auth/refresh',
      maxAge: Number(process.env.JWT_REFRESH_TTL ?? 604800) * 1000,
    });
  }
}
