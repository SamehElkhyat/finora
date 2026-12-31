import { Controller, Delete, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { advisorMessageSchema } from '@finora/contracts';
import { Id, UserId, ZodBody } from '../../common/http.js';
import { AdvisorTools } from './advisor-tools.js';
import { AdvisorService } from './advisor.service.js';
import { AnthropicProvider, LlmProvider } from './llm-provider.js';
import { RuleAdvisor } from './rule-advisor.js';

@ApiTags('ai-advisor')
@Controller('ai-advisor')
export class AiAdvisorController {
  constructor(private readonly advisor: AdvisorService) {}
  @Get('status') status(@UserId() userId: string) { return this.advisor.status(userId); }
  @Get('conversations') list(@UserId() userId: string) { return this.advisor.list(userId); }
  @Post('conversations') create(@UserId() userId: string) { return this.advisor.create(userId); }
  @Get('conversations/:id') get(@UserId() userId: string, @Id() id: string) { return this.advisor.get(userId, id); }
  @Delete('conversations/:id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.advisor.remove(userId, id); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('conversations/:id/messages') send(@UserId() userId: string, @Id() id: string, @ZodBody(advisorMessageSchema) body: { content: string }) { return this.advisor.send(userId, id, body.content); }
  @Post('drafts/:id/confirm') confirm(@UserId() userId: string, @Id() id: string) { return this.advisor.confirmDraft(userId, id); }
  @Post('drafts/:id/dismiss') @HttpCode(204) dismiss(@UserId() userId: string, @Id() id: string) { return this.advisor.dismissDraft(userId, id); }
}
@Module({
  controllers: [AiAdvisorController], providers: [AdvisorService, AdvisorTools, RuleAdvisor, { provide: LlmProvider, useClass: AnthropicProvider }],
})
export class AiAdvisorModule {}
