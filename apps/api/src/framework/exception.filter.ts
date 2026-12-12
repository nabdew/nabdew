import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client';
import logger from '../../shared/logger';
import { AdminAuthError } from '../modules/admin-auth/core/errors';

/**
 * One JSON error shape for the whole API. Prisma constraint failures become
 * meaningful HTTP responses instead of leaking database internals.
 *
 * Admin authentication errors add a stable machine-readable `code` (and a
 * `Retry-After` header when rate limited) so clients never parse messages.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Something went wrong';
    let code: string | undefined;
    let retryAfter: number | undefined;
    let details: Record<string, string | null> | undefined;

    if (exception instanceof AdminAuthError) {
      status = exception.status;
      message = exception.message;
      code = exception.code;
      retryAfter = exception.retryAfterSeconds;
      details = exception.details;
      if (retryAfter) response.setHeader('Retry-After', String(retryAfter));
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const detail = (body as { message?: unknown }).message;
        message = Array.isArray(detail) ? detail.join('. ') : String(detail || exception.message);
        const detailCode = (body as { code?: unknown }).code;
        if (typeof detailCode === 'string') code = detailCode;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        message = 'That value is already in use';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        message = 'Resource not found';
      }
    } else if (exception instanceof Error) {
      logger.error('Unhandled API exception', {
        message: exception.message,
        path: request.originalUrl
      });
    }

    response.status(status).json({
      statusCode: status,
      error: HttpStatus[status] || 'Error',
      message,
      ...(code ? { code } : {}),
      ...(retryAfter ? { retryAfter } : {}),
      ...(details ? { details } : {}),
      path: request.originalUrl
    });
  }
}
