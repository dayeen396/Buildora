import { type ApiErrorResponse, ErrorType } from '@buildora/shared';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';

import { DomainError } from './domain.error';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(GlobalExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const reqId = (request as { id?: unknown }).id;
    const headerRequestId = request.headers['x-request-id'];
    const requestId =
      typeof reqId === 'string' && reqId.length > 0
        ? reqId
        : typeof headerRequestId === 'string' && headerRequestId.length > 0
          ? headerRequestId
          : randomUUID();

    response.setHeader('x-request-id', requestId);

    const { status, body } = this.normalizeException(exception, requestId);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        {
          err: exception,
          request_id: requestId,
          code: body.code,
          status,
        },
        body.message,
      );
    } else {
      this.logger.warn(
        {
          request_id: requestId,
          code: body.code,
          status,
        },
        body.message,
      );
    }

    response.status(status).json(body);
  }

  private normalizeException(
    exception: unknown,
    requestId: string,
  ): { status: number; body: ApiErrorResponse } {
    if (exception instanceof DomainError) {
      return {
        status: exception.httpStatus,
        body: {
          type: exception.type,
          code: exception.code,
          message: exception.message,
          details: exception.details ?? null,
          request_id: requestId,
        },
      };
    }

    if (exception instanceof ZodError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        body: {
          type: ErrorType.VALIDATION_ERROR,
          code: 'VALIDATION_FAILED',
          message: 'Request validation failed',
          details: exception.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
          request_id: requestId,
        },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      const message =
        typeof res === 'string'
          ? res
          : typeof res === 'object' && res !== null && 'message' in res
            ? Array.isArray((res as { message: unknown }).message)
              ? (res as { message: string[] }).message.join('; ')
              : String((res as { message: unknown }).message)
            : exception.message;

      return {
        status,
        body: {
          type: this.mapHttpStatusToErrorType(status),
          code: `HTTP_${status}`,
          message,
          details: typeof res === 'object' ? res : null,
          request_id: requestId,
        },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        type: ErrorType.INTERNAL_ERROR,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
        details: null,
        request_id: requestId,
      },
    };
  }

  private mapHttpStatusToErrorType(status: number): ErrorType {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ErrorType.VALIDATION_ERROR;
      case HttpStatus.UNAUTHORIZED:
        return ErrorType.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ErrorType.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorType.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ErrorType.CONFLICT_ERROR;
      default:
        return status >= 500 ? ErrorType.INTERNAL_ERROR : ErrorType.DOMAIN_ERROR;
    }
  }
}
