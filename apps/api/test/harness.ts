import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AccountDto, CategoryDto } from '@finora/contracts';
import { todayIn } from '@finora/financial-domain';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { LlmProvider, type LlmRequest } from '../src/modules/ai-advisor/llm-provider.js';
import { MailService } from '../src/modules/auth/mail.service.js';

export const today = todayIn('Africa/Cairo');
export const PASSWORD = 'correct-horse-1';

/** Scripted stand-in for the model. Unconfigured by default, like an installation without a key. */
export class FakeLlm extends LlmProvider {
  isConfigured = false;
  script: (request: LlmRequest) => Promise<unknown> = () => Promise.reject(new Error('no script'));
  answer(llmRequest: LlmRequest) { return this.script(llmRequest); }
}
export class FakeMail {
  sent: { kind: string; to: string; token: string }[] = [];
  send(kind: string, to: string, _locale: string, token: string) { this.sent.push({ kind, to, token }); return Promise.resolve(); }
}

export async function startApp() {
  const llm = new FakeLlm();
  const mail = new FakeMail();
  const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(LlmProvider).useValue(llm).overrideProvider(MailService).useValue(mail).compile();
  const app = configureApp(module.createNestApplication<NestExpressApplication>());
  await app.init();
  return { app, llm, mail, client: () => new Client(app) };
}

export class Client {
  readonly agent;
  constructor(app: NestExpressApplication) { this.agent = request.agent(app.getHttpServer()); }
  private call(method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, body?: object, headers: Record<string, string> = {}) {
    const pending = this.agent[method](`/api/v1${path}`).set({ 'x-finora-client': 'test', ...headers });
    return body ? pending.send(body) : pending;
  }
  get = (path: string) => this.call('get', path);
  post = (path: string, body: object = {}, headers?: Record<string, string>) => this.call('post', path, body, headers);
  patch = (path: string, body: object) => this.call('patch', path, body);
  put = (path: string, body: object) => this.call('put', path, body);
  del = (path: string, body?: object) => this.call('delete', path, body);

  async register(email = `${randomUUID()}@example.com`) {
    await this.post('/auth/register', { fullName: 'Test User', email, password: PASSWORD }).expect(204);
    return email;
  }
  /** Registers and onboards: 15,000 in the bank, nothing owed unless given. */
  async onboarded(input: object = {}) {
    const email = await this.register();
    await this.post('/financial-profile/onboarding', { bankBalance: '15000', allocationPercent: 100, ...input }).expect(204);
    return email;
  }
  async account(type = 'BANK'): Promise<AccountDto> { return ((await this.get('/accounts')).body as AccountDto[]).find((a) => a.type === type) as AccountDto; }
  async category(key: string): Promise<CategoryDto> { return ((await this.get('/categories')).body as CategoryDto[]).find((c) => c.key === key) as CategoryDto; }
  async safe(): Promise<string> { return ((await this.get('/financial-overview/safe-to-spend').expect(200)).body as { amount: string }).amount; }
  async spend(amount: string, key = 'dining', headers?: Record<string, string>) {
    return this.post('/transactions', { type: 'EXPENSE', amount, categoryId: (await this.category(key)).id, accountId: (await this.account()).id, date: today }, headers);
  }
}
