import { ArgumentsHost, Catch, HttpException, Logger, type ExceptionFilter } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@finora/contracts';
import type { Request, Response } from 'express';
import type { ZodError } from 'zod';

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400, UNAUTHENTICATED: 401, INVALID_CREDENTIALS: 401, FORBIDDEN: 403, PASSWORD_INCORRECT: 403, NOT_FOUND: 404, RATE_LIMITED: 429,
  TOKEN_INVALID: 400, CURRENCY_MISMATCH: 422, SAME_ACCOUNT: 422, REFUND_EXCEEDS_ORIGINAL: 422, NOT_REFUNDABLE: 422, WITHDRAWAL_EXCEEDS_SAVED: 422,
};

export class AppError extends HttpException {
  constructor(readonly code: ErrorCode, message?: string, readonly fields?: Record<string, string>) {
    super(message ?? code, STATUS[code] ?? 409);
  }
}
export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} not found`);
export const invalidField = (field: string, reason: string) => new AppError('VALIDATION_FAILED', 'Validation failed', { [field]: reason });
export const fromZod = (error: ZodError) => new AppError(
  'VALIDATION_FAILED', 'Validation failed', Object.fromEntries(error.issues.map((issue) => [issue.path.join('.') || '_', issue.message])),
);

const CODE_BY_STATUS: Record<number, ErrorCode> = { 400: 'VALIDATION_FAILED', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'VALIDATION_FAILED', 429: 'RATE_LIMITED' };

/** Every failure leaves the API in one shape, and unexpected ones never reveal internals. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: string }>();
    const response = http.getResponse<Response>();
    const requestId = request.id === undefined ? undefined : String(request.id);
    // body-parser reports malformed or oversized bodies with a plain error that carries a status.
    const rawStatus = exception instanceof HttpException ? exception.getStatus()
      : exception instanceof Error && 'status' in exception && typeof exception.status === 'number' ? exception.status : 500;
    const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    if (status >= 500) this.logger.error({ err: exception, requestId }, 'Unhandled error');
    const body: ApiError = exception instanceof AppError
      ? { code: exception.code, message: exception.message, ...(exception.fields ? { fields: exception.fields } : {}) }
      : { code: CODE_BY_STATUS[status] ?? 'INTERNAL', message: status >= 500 ? 'Something went wrong' : (exception as Error).message };
    response.status(status).json({ ...body, ...(requestId ? { requestId } : {}) });
  }
}
