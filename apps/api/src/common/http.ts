import {
  Body, createParamDecorator, Injectable, ParseUUIDPipe, Param, Query, SetMetadata, type CanActivate, type ExecutionContext, type PipeTransform,
} from '@nestjs/common';
import { ApiBody, ApiHeader, ApiQuery } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { AppConfig } from './config.js';
import { AppError, fromZod, invalidField } from './errors.js';

export interface AuthUser { id: string; sessionId: string }
export interface AuthedRequest extends Request { user?: AuthUser }

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  const { user } = context.switchToHttp().getRequest<AuthedRequest>();
  if (!user) throw new AppError('UNAUTHENTICATED');
  return user;
});
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { user } = context.switchToHttp().getRequest<AuthedRequest>();
  if (!user) throw new AppError('UNAUTHENTICATED');
  return user.id;
});

class ZodPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw fromZod(result.error);
    return result.data;
  }
}
type OpenApiSchema = NonNullable<Extract<Parameters<typeof ApiBody>[0], { schema: unknown }>['schema']>;
const openApi = (schema: z.ZodType): OpenApiSchema =>
  z.toJSONSchema(schema, { io: 'input', target: 'openapi-3.0', unrepresentable: 'any' }) as OpenApiSchema;

const documented = (param: ParameterDecorator, docs: () => MethodDecorator[]): ParameterDecorator => (target, key, index) => {
  param(target, key, index);
  if (key === undefined) return;
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (descriptor) docs().forEach((decorate) => decorate(target, key, descriptor));
};
/** Validates the body with a shared contract schema and documents it from the same source. */
export const ZodBody = (schema: z.ZodType) => documented(Body(new ZodPipe(schema)), () => [ApiBody({ schema: openApi(schema) })]);
export const ZodQuery = (schema: z.ZodType) => documented(Query(new ZodPipe(schema)), () => {
  const { properties = {}, required = [] } = openApi(schema) as { properties?: Record<string, OpenApiSchema>; required?: string[] };
  return Object.entries(properties).map(([name, property]) => ApiQuery({ name, required: required.includes(name), schema: property }));
});
export const Id = (name = 'id') => Param(name, new ParseUUIDPipe());

const idempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string | null => {
  const key = context.switchToHttp().getRequest<Request>().header('idempotency-key');
  if (!key) return null;
  if (!/^[\w-]{8,100}$/.test(key)) throw invalidField('Idempotency-Key', 'invalid');
  return key;
});
/** Repeating a request with the same key returns the first result instead of recording it twice. */
export const IdempotencyKey = () => documented(idempotencyKey(), () => [ApiHeader({ name: 'Idempotency-Key', required: false })]);

export const CLIENT_HEADER = 'x-finora-client';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie authentication. A cross-site form cannot set a custom header, and a
 * cross-site script that tries triggers a CORS preflight, which only WEB_ORIGIN passes.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;
    const origin = request.header('origin');
    if (!request.header(CLIENT_HEADER) || (origin && !this.config.env.WEB_ORIGIN.includes(origin))) {
      throw new AppError('FORBIDDEN', 'Request blocked by CSRF protection');
    }
    return true;
  }
}
