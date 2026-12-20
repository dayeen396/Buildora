import { ErrorType } from '@buildora/shared';
import { HttpStatus } from '@nestjs/common';

export interface DomainErrorOptions {
  type?: ErrorType;
  code: string;
  message: string;
  httpStatus?: number;
  details?: unknown;
  cause?: unknown;
}

export class DomainError extends Error {
  readonly type: ErrorType;
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: unknown;

  constructor(options: DomainErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = new.target.name;
    this.type = options.type ?? ErrorType.DOMAIN_ERROR;
    this.code = options.code;
    this.httpStatus = options.httpStatus ?? HttpStatus.UNPROCESSABLE_ENTITY;
    this.details = options.details;
  }
}

export class ValidationDomainError extends DomainError {
  constructor(code: string, message: string, details?: unknown) {
    super({
      type: ErrorType.VALIDATION_ERROR,
      code,
      message,
      httpStatus: HttpStatus.BAD_REQUEST,
      details,
    });
  }
}

export class NotFoundDomainError extends DomainError {
  constructor(code: string, message: string, details?: unknown) {
    super({
      type: ErrorType.NOT_FOUND,
      code,
      message,
      httpStatus: HttpStatus.NOT_FOUND,
      details,
    });
  }
}

export class ConflictDomainError extends DomainError {
  constructor(code: string, message: string, details?: unknown) {
    super({
      type: ErrorType.CONFLICT_ERROR,
      code,
      message,
      httpStatus: HttpStatus.CONFLICT,
      details,
    });
  }
}

export class ForbiddenDomainError extends DomainError {
  constructor(code: string, message: string, details?: unknown) {
    super({
      type: ErrorType.FORBIDDEN,
      code,
      message,
      httpStatus: HttpStatus.FORBIDDEN,
      details,
    });
  }
}
