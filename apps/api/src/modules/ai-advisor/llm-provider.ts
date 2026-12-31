import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../common/config.js';

export interface LlmTool { name: string; description: string; inputSchema: Record<string, unknown> }
export interface LlmRequest {
  system: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  tools: LlmTool[];
  /** Runs one tool. Rejections are reported to the model as failed calls. */
  runTool: (name: string, input: unknown) => Promise<string>;
  /** JSON schema of the final answer. */
  answerSchema: Record<string, unknown>;
}
/** Swap this class to use another model vendor. Answers are returned unvalidated on purpose. */
export abstract class LlmProvider {
  abstract readonly isConfigured: boolean;
  abstract answer(request: LlmRequest): Promise<unknown>;
}
export class LlmError extends Error {}

const MAX_TURNS = 6;
const MAX_TOKENS = 16_000;

@Injectable()
export class AnthropicProvider extends LlmProvider {
  private readonly logger = new Logger(AnthropicProvider.name);
  private readonly client: Anthropic | null;
  private readonly model: string;

  constructor(config: AppConfig) {
    super();
    const { ANTHROPIC_API_KEY, AI_TIMEOUT_MS, AI_MODEL } = config.env;
    this.client = ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: AI_TIMEOUT_MS, maxRetries: 1 }) : null;
    this.model = AI_MODEL;
  }
  get isConfigured() { return this.client !== null; }

  async answer(request: LlmRequest): Promise<unknown> {
    if (!this.client) throw new LlmError('No AI provider is configured');
    const messages: Anthropic.Beta.BetaMessageParam[] = request.history.map(({ role, content }) => ({ role, content }));
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      const response = await this.client.beta.messages.create({
        model: this.model, max_tokens: MAX_TOKENS, system: request.system, messages,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', cache_control: { type: 'ephemeral' },
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: request.answerSchema } },
        tools: request.tools.map((tool) => ({ name: tool.name, description: tool.description, strict: true, input_schema: { ...tool.inputSchema, type: 'object' as const } })),
      }).catch((error: unknown) => { throw this.describe(error); });

      if (response.stop_reason === 'end_turn') {
        const text = response.content.filter((block) => block.type === 'text').at(-1);
        if (!text) throw new LlmError('The model returned no text');
        try { return JSON.parse(text.text) as unknown; } catch { throw new LlmError('The model returned invalid JSON'); }
      }
      // Any other stop (refusal, max_tokens, schema failure) may leave calls that must not run.
      if (response.stop_reason !== 'tool_use') throw new LlmError(`The model stopped early: ${response.stop_reason}`);
      messages.push({ role: 'assistant', content: response.content });
      const calls = response.content.filter((block) => block.type === 'tool_use');
      const results = await Promise.all(calls.map(async (call): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        try {
          return { type: 'tool_result', tool_use_id: call.id, content: await request.runTool(call.name, call.input) };
        } catch (error) {
          return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: error instanceof Error ? error.message : 'Tool failed' };
        }
      }));
      messages.push({ role: 'user', content: results });
    }
    throw new LlmError('The model did not finish within the turn limit');
  }

  private describe(error: unknown): LlmError {
    if (error instanceof Anthropic.AuthenticationError) this.logger.error('The AI provider rejected the API key');
    else if (error instanceof Anthropic.RateLimitError) this.logger.warn('The AI provider is rate limiting requests');
    else if (error instanceof Anthropic.APIConnectionError) this.logger.warn('The AI provider could not be reached');
    // Provider errors can echo parts of the prompt, so only the status is kept.
    else if (error instanceof Anthropic.APIError) this.logger.warn(`The AI provider failed with status ${error.status}`);
    else this.logger.error('The AI request failed unexpectedly');
    return new LlmError('AI provider request failed');
  }
}
