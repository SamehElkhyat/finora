import { config } from 'dotenv';
import { z } from 'zod';

config({ path: ['.env', '../../.env'], quiet: true });

const optional = z.string().optional().transform((value) => value || undefined);
const flag = (fallback: boolean) => z.enum(['true', 'false']).default(fallback ? 'true' : 'false').transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  API_PORT: z.coerce.number().int().default(4000),
  API_HOST: optional,
  WEB_ORIGIN: z.string().default('http://localhost:3000').transform((value) => value.split(',').map((origin) => origin.trim())),
  JWT_ACCESS_SECRET: z.string().min(32),
  REDIS_URL: optional,
  ANTHROPIC_API_KEY: optional,
  AI_MODEL: z.string().default('claude-opus-5-6'),
  AI_TIMEOUT_MS: z.coerce.number().int().default(60_000),
  SMTP_URL: optional,
  MAIL_FROM: optional.transform((value) => value ?? 'Finora <no-reply@finora.local>'),
  COOKIE_SECURE: flag(false),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
  RATE_LIMIT_ENABLED: flag(true),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  if (!env.COOKIE_SECURE) ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'must be true in production' });
  if (!env.RATE_LIMIT_ENABLED) ctx.addIssue({ code: 'custom', path: ['RATE_LIMIT_ENABLED'], message: 'must be true in production' });
});

export class AppConfig {
  readonly env: z.infer<typeof envSchema>;

  constructor(source: NodeJS.ProcessEnv = process.env) {
    const parsed = envSchema.safeParse(source);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`).join('\n');
      throw new Error(`Invalid environment configuration:\n${details}`);
    }
    this.env = parsed.data;
  }
  get isProduction() { return this.env.NODE_ENV === 'production'; }
}
