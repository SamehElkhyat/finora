import { Controller, Delete, Get, HttpCode, Injectable, Module, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { simulationSchema, type AdjustmentInput, type SimulationDto, type SimulationInput } from '@finora/contracts';
import { simulate, type SimulationOutcome } from '@finora/financial-domain';
import { notFound } from '../../common/errors.js';
import { Id, UserId, ZodBody } from '../../common/http.js';
import { EngineInputService } from '../../core/engine-input.service.js';
import { json, PrismaService } from '../../core/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

const MAX_LISTED = 20;

/** Reads real records, calculates on a copy, and stores only the simulation itself. */
@Injectable()
export class SimulationsService {
  constructor(private readonly prisma: PrismaService, private readonly engine: EngineInputService) {}

  async preview(userId: string, adjustments: AdjustmentInput[]): Promise<{ currency: string; outcome: SimulationOutcome }> {
    const { input, items, decisions, context } = await this.engine.load(userId);
    for (const adjustment of adjustments) {
      const id = 'wishlistItemId' in adjustment ? adjustment.wishlistItemId : null;
      if (id && !items.some((item) => item.id === id)) throw notFound('Wishlist item');
    }
    return { currency: context.currency, outcome: simulate(input, items, decisions, adjustments, context.weights) };
  }
  async create(userId: string, input: SimulationInput): Promise<SimulationDto> {
    const { currency, outcome } = await this.preview(userId, input.adjustments);
    const row = await this.prisma.simulation.create({
      data: { userId, name: input.name, currency, adjustments: json(input.adjustments), result: { create: { outcome: json(outcome) } } }, include: { result: true },
    });
    return toDto(row);
  }
  async list(userId: string): Promise<SimulationDto[]> {
    return (await this.prisma.simulation.findMany({ where: { userId }, include: { result: true }, orderBy: { createdAt: 'desc' }, take: MAX_LISTED })).map(toDto);
  }
  async get(userId: string, id: string): Promise<SimulationDto> {
    const row = await this.prisma.simulation.findFirst({ where: { id, userId }, include: { result: true } });
    if (!row) throw notFound('Simulation');
    return toDto(row);
  }
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.simulation.deleteMany({ where: { id, userId } });
    if (count === 0) throw notFound('Simulation');
  }
}
const toDto = (row: Prisma.SimulationGetPayload<{ include: { result: true } }>): SimulationDto => ({
  id: row.id, name: row.name, createdAt: row.createdAt.toISOString(), currency: row.currency, adjustments: row.adjustments as unknown[], outcome: row.result?.outcome as unknown as SimulationOutcome,
});

@ApiTags('simulations')
@Controller('simulations')
export class SimulationsController {
  constructor(private readonly simulations: SimulationsService) {}
  @Get() list(@UserId() userId: string) { return this.simulations.list(userId); }
  @Get(':id') get(@UserId() userId: string, @Id() id: string) { return this.simulations.get(userId, id); }
  @Post() create(@UserId() userId: string, @ZodBody(simulationSchema) body: SimulationInput) { return this.simulations.create(userId, body); }
  @Delete(':id') @HttpCode(204) remove(@UserId() userId: string, @Id() id: string) { return this.simulations.remove(userId, id); }
}
@Module({ controllers: [SimulationsController], providers: [SimulationsService], exports: [SimulationsService] })
export class SimulationsModule {}
