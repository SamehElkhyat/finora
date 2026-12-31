import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { LoginInput, RegisterInput, SessionDto } from '@finora/contracts';
import type { Locale } from '@finora/financial-domain';
import { hash, verify } from 'argon2';
import { AppError, notFound } from '../../common/errors.js';
import type { AuthUser } from '../../common/http.js';
import { AuditService } from '../../core/audit.service.js';
import { isUniqueViolation, PrismaService } from '../../core/prisma.service.js';
import { DEFAULT_CATEGORIES } from './default-categories.js';
import { MailService } from './mail.service.js';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Two tabs may refresh at once. The slower one still holds the previous token for a moment. */
const ROTATION_GRACE_MS = 30_000;
const VERIFY_TTL_MS = 24 * 60 * 60_000;
const RESET_TTL_MS = 30 * 60_000;

const newToken = () => randomBytes(32).toString('base64url');
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const inMs = (ms: number) => new Date(Date.now() + ms);

/** `refreshToken` is null when the browser already holds the current one. */
export interface IssuedTokens { accessToken: string; refreshToken: string | null }

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Verified for unknown emails so that response time does not reveal which accounts exist. */
  private readonly decoyHash = hash(randomUUID());

  constructor(
    private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly mail: MailService, private readonly audit: AuditService,
  ) {}

  async register(input: RegisterInput, userAgent: string | null): Promise<IssuedTokens> {
    const passwordHash = await hash(input.password);
    const user = await this.prisma.user.create({
      data: {
        email: input.email, passwordHash,
        profile: { create: { fullName: input.fullName } }, preference: { create: { locale: input.locale } }, financialProfile: { create: {} },
        categories: { create: DEFAULT_CATEGORIES.map((category) => ({ ...category })) },
      },
    }).catch((error: unknown) => { throw isUniqueViolation(error) ? new AppError('EMAIL_TAKEN') : error; });
    this.inBackground(this.sendVerification(user.id));
    return this.openSession(user.id, userAgent);
  }

  async login(input: LoginInput, userAgent: string | null): Promise<IssuedTokens> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const matches = await verify(user?.passwordHash ?? (await this.decoyHash), input.password);
    if (!user || !matches) throw new AppError('INVALID_CREDENTIALS');
    await this.audit.log(user.id, 'auth.login');
    return this.openSession(user.id, userAgent);
  }

  private async openSession(userId: string, userAgent: string | null): Promise<IssuedTokens> {
    const refreshToken = newToken();
    const session = await this.prisma.session.create({
      data: { userId, tokenHash: digest(refreshToken), userAgent: userAgent?.slice(0, 300) ?? null, expiresAt: inMs(REFRESH_TTL_SECONDS * 1000) },
    });
    return { accessToken: await this.accessToken(userId, session.id), refreshToken };
  }
  private accessToken(userId: string, sessionId: string) {
    return this.jwt.signAsync({ sub: userId, sid: sessionId }, { expiresIn: ACCESS_TTL_SECONDS });
  }

  async refresh(token: string | undefined): Promise<IssuedTokens> {
    if (!token) throw new AppError('UNAUTHENTICATED');
    const tokenHash = digest(token);
    const active = { revokedAt: null, expiresAt: { gt: new Date() } };
    const refreshToken = newToken();
    // The condition on tokenHash makes rotation atomic: only one of two parallel requests can win.
    const rotated = await this.prisma.session.updateMany({
      where: { tokenHash, ...active }, data: { tokenHash: digest(refreshToken), previousTokenHash: tokenHash, rotatedAt: new Date(), expiresAt: inMs(REFRESH_TTL_SECONDS * 1000) },
    });
    if (rotated.count === 1) {
      const session = await this.prisma.session.findUniqueOrThrow({ where: { tokenHash: digest(refreshToken) } });
      return { accessToken: await this.accessToken(session.userId, session.id), refreshToken };
    }
    const reused = await this.prisma.session.findFirst({ where: { previousTokenHash: tokenHash, ...active } });
    if (!reused) throw new AppError('UNAUTHENTICATED');
    if (Date.now() - reused.rotatedAt.getTime() <= ROTATION_GRACE_MS) {
      return { accessToken: await this.accessToken(reused.userId, reused.id), refreshToken: null };
    }
    await this.prisma.session.update({ where: { id: reused.id }, data: { revokedAt: new Date() } });
    await this.audit.log(reused.userId, 'auth.refresh_token_reuse', 'Session', reused.id);
    throw new AppError('UNAUTHENTICATED');
  }

  /** Checked on every request, so revoking a session takes effect immediately. */
  async authenticate(token: string | undefined): Promise<AuthUser> {
    if (!token) throw new AppError('UNAUTHENTICATED');
    const claims = await this.jwt.verifyAsync<{ sub: string; sid: string }>(token).catch(() => { throw new AppError('UNAUTHENTICATED'); });
    const session = await this.prisma.session.findFirst({ where: { id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } });
    if (!session) throw new AppError('UNAUTHENTICATED');
    return { id: claims.sub, sessionId: session.id };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.prisma.session.updateMany({ where: { tokenHash: digest(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async sessions(user: AuthUser): Promise<SessionDto[]> {
    const sessions = await this.prisma.session.findMany({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { rotatedAt: 'desc' } });
    return sessions.map((s) => ({ id: s.id, userAgent: s.userAgent, createdAt: s.createdAt.toISOString(), lastUsedAt: s.rotatedAt.toISOString(), isCurrent: s.id === user.sessionId }));
  }
  async revokeSession(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.session.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count === 0) throw notFound('Session');
    await this.audit.log(userId, 'auth.session_revoked', 'Session', id);
  }

  async verifyPassword(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verify(user.passwordHash, password))) throw new AppError('PASSWORD_INCORRECT');
  }
  async changePassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<void> {
    await this.verifyPassword(user.id, currentPassword);
    const passwordHash = await hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.session.updateMany({ where: { userId: user.id, id: { not: user.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(user.id, 'auth.password_changed', undefined, undefined, tx);
    });
  }

  /** Always succeeds from the caller's point of view, whether or not the address has an account. */
  forgotPassword(email: string): void {
    this.inBackground((async () => {
      const user = await this.prisma.user.findUnique({ where: { email }, include: { preference: true } });
      if (!user) return;
      const token = newToken();
      await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: digest(token), expiresAt: inMs(RESET_TTL_MS) } });
      await this.mail.send('reset', user.email, localeOf(user.preference?.locale), token);
    })());
  }
  async resetPassword(token: string, password: string): Promise<void> {
    const passwordHash = await hash(password);
    await this.prisma.$transaction(async (tx) => {
      const tokenHash = digest(token);
      const { count } = await tx.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (count === 0) throw new AppError('TOKEN_INVALID');
      const { userId } = await tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash } });
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(userId, 'auth.password_reset', undefined, undefined, tx);
    });
  }

  async sendVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { preference: true } });
    if (user.emailVerifiedAt) return;
    const token = newToken();
    await this.prisma.emailVerificationToken.create({ data: { userId, tokenHash: digest(token), expiresAt: inMs(VERIFY_TTL_MS) } });
    await this.mail.send('verify', user.email, localeOf(user.preference?.locale), token);
  }
  async verifyEmail(token: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const tokenHash = digest(token);
      const { count } = await tx.emailVerificationToken.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (count === 0) throw new AppError('TOKEN_INVALID');
      const { userId } = await tx.emailVerificationToken.findUniqueOrThrow({ where: { tokenHash } });
      await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    });
  }

  private inBackground(work: Promise<void>): void {
    work.catch((error: unknown) => this.logger.error({ err: error }, 'Background email failed'));
  }
}
const localeOf = (value: string | undefined): Locale => (value === 'ar' ? 'ar' : 'en');
