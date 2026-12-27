export abstract class DomainError extends Error {
  abstract readonly statusCode: number;
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class ValidationError extends DomainError {
  readonly statusCode = 400;
  readonly code = 'VALIDATION_ERROR';
}

export class UnauthorizedError extends DomainError {
  readonly statusCode = 401;
  readonly code = 'UNAUTHORIZED';
}

export class ForbiddenError extends DomainError {
  readonly statusCode = 403;
  readonly code = 'FORBIDDEN';
}

export class NotFoundError extends DomainError {
  readonly statusCode = 404;
  readonly code = 'NOT_FOUND';
}

export class ConflictError extends DomainError {
  readonly statusCode = 409;
  readonly code = 'CONFLICT';
}

export class QuotaExceededError extends DomainError {
  readonly statusCode = 402;
  readonly code = 'QUOTA_EXCEEDED';
}

export class RateLimitError extends DomainError {
  readonly statusCode = 429;
  readonly code = 'RATE_LIMITED';
}

export class NotImplementedError extends DomainError {
  readonly statusCode = 501;
  readonly code = 'NOT_IMPLEMENTED';
}
