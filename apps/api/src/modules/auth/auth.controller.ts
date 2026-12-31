import { Controller, Delete, Get, HttpCode, Post, Req, Res, type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, verifyEmailSchema, type LoginInput, type RegisterInput,
} from '@finora/contracts';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../../common/config.js';
import { CurrentUser, Id, IS_PUBLIC, Public, UserId, ZodBody, type AuthedRequest, type AuthUser } from '../../common/http.js';
import { ACCESS_TTL_SECONDS, AuthService, REFRESH_TTL_SECONDS, type IssuedTokens } from './auth.service.js';

const ACCESS_COOKIE = 'finora_access';
const REFRESH_COOKIE = 'finora_refresh';
/** Tells the web app a session probably exists, so it can choose a page. Grants nothing. */
const HINT_COOKIE = 'finora_session';
const REFRESH_PATH = '/api/v1/auth';
const strict = Throttle({ default: { limit: 10, ttl: 60_000 } });
const cookiesOf = (request: Request) => request.cookies as Record<string, string | undefined>;

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService, private readonly reflector: Reflector) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    request.user = await this.auth.authenticate(cookiesOf(request)[ACCESS_COOKIE]);
    return true;
  }
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: AppConfig) {}

  private options(path = '/'): CookieOptions {
    return { httpOnly: true, sameSite: 'lax', secure: this.config.env.COOKIE_SECURE, path };
  }
  private setCookies(response: Response, tokens: IssuedTokens) {
    response.cookie(ACCESS_COOKIE, tokens.accessToken, { ...this.options(), maxAge: ACCESS_TTL_SECONDS * 1000 });
    if (!tokens.refreshToken) return;
    response.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...this.options(REFRESH_PATH), maxAge: REFRESH_TTL_SECONDS * 1000 });
    response.cookie(HINT_COOKIE, '1', { ...this.options(), maxAge: REFRESH_TTL_SECONDS * 1000 });
  }
  private clearCookies(response: Response) {
    response.clearCookie(ACCESS_COOKIE, this.options());
    response.clearCookie(REFRESH_COOKIE, this.options(REFRESH_PATH));
    response.clearCookie(HINT_COOKIE, this.options());
  }

  @Public() @strict @Post('register') @HttpCode(204)
  async register(@ZodBody(registerSchema) body: RegisterInput, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.setCookies(response, await this.auth.register(body, request.header('user-agent') ?? null));
  }
  @Public() @strict @Post('login') @HttpCode(204)
  async login(@ZodBody(loginSchema) body: LoginInput, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.setCookies(response, await this.auth.login(body, request.header('user-agent') ?? null));
  }
  @Public() @Post('refresh') @HttpCode(204)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    try {
      this.setCookies(response, await this.auth.refresh(cookiesOf(request)[REFRESH_COOKIE]));
    } catch (error) {
      this.clearCookies(response);
      throw error;
    }
  }
  @Public() @Post('logout') @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(cookiesOf(request)[REFRESH_COOKIE]);
    this.clearCookies(response);
  }
  @Public() @strict @Post('forgot-password') @HttpCode(204)
  forgot(@ZodBody(forgotPasswordSchema) body: { email: string }) { this.auth.forgotPassword(body.email); }
  @Public() @strict @Post('reset-password') @HttpCode(204)
  reset(@ZodBody(resetPasswordSchema) body: { token: string; password: string }) { return this.auth.resetPassword(body.token, body.password); }
  @Public() @strict @Post('verify-email') @HttpCode(204)
  verify(@ZodBody(verifyEmailSchema) body: { token: string }) { return this.auth.verifyEmail(body.token); }
  @strict @Post('resend-verification') @HttpCode(204)
  resend(@UserId() userId: string) { return this.auth.sendVerification(userId); }
  @strict @Post('change-password') @HttpCode(204)
  change(@CurrentUser() user: AuthUser, @ZodBody(changePasswordSchema) body: { currentPassword: string; newPassword: string }) {
    return this.auth.changePassword(user, body.currentPassword, body.newPassword);
  }
  @Get('sessions') sessions(@CurrentUser() user: AuthUser) { return this.auth.sessions(user); }
  @Delete('sessions/:id') @HttpCode(204) revoke(@UserId() userId: string, @Id() id: string) { return this.auth.revokeSession(userId, id); }
}
