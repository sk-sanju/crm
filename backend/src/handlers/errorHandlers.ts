import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const { maskDatabaseUrl } = require('@/config/database');

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{8,64}$/;

export interface RequestWithContext extends Request {
  id?: string;
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly publicMessage: string;

  constructor(statusCode: number, errorCode: string, publicMessage: string, causeMessage?: string) {
    super(causeMessage || publicMessage);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.publicMessage = publicMessage;
  }
}

export class ValidationError extends AppError {
  constructor(publicMessage = 'Invalid request input.', errorCode = 'VALIDATION_ERROR') {
    super(400, errorCode, publicMessage);
    this.name = 'ValidationError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(publicMessage = 'Authentication required.', errorCode = 'UNAUTHORIZED') {
    super(401, errorCode, publicMessage);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(publicMessage = 'Access denied.', errorCode = 'FORBIDDEN') {
    super(403, errorCode, publicMessage);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends AppError {
  constructor(publicMessage = 'Resource not found.', errorCode = 'NOT_FOUND') {
    super(404, errorCode, publicMessage);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(publicMessage = 'Resource conflict.', errorCode = 'CONFLICT') {
    super(409, errorCode, publicMessage);
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends AppError {
  constructor(publicMessage = 'Too many requests. Please try again later.', errorCode = 'RATE_LIMITED') {
    super(429, errorCode, publicMessage);
    this.name = 'RateLimitError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(publicMessage = 'Service temporarily unavailable.', errorCode = 'SERVICE_UNAVAILABLE') {
    super(503, errorCode, publicMessage);
    this.name = 'ServiceUnavailableError';
  }
}

export function getRequestId(req: Request): string {
  const ctxReq = req as RequestWithContext;
  if (ctxReq.id) return ctxReq.id;
  const headerVal = req.headers['x-request-id'];
  const candidate = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  const requestId =
    typeof candidate === 'string' && SAFE_REQUEST_ID_RE.test(candidate.trim())
      ? candidate.trim()
      : crypto.randomUUID();
  ctxReq.id = requestId;
  return requestId;
}

export const requestContext = (req: Request, res: Response, next: NextFunction) => {
  const requestId = getRequestId(req);
  res.setHeader('X-Request-Id', requestId);
  next();
};

export const catchErrors = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown
) => {
  return function (req: Request, res: Response, next: NextFunction) {
    return Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export const notFound = (req: Request, res: Response, _next: NextFunction) => {
  const requestId = getRequestId(req);
  return res.status(404).json({
    success: false,
    result: null,
    message: 'API endpoint not found.',
    errorCode: 'NOT_FOUND',
    requestId,
  });
};

type ExpressErrorLike = {
  name?: string;
  code?: string;
  type?: string;
  status?: number;
  statusCode?: number;
  message?: string;
  isJoi?: boolean;
};

function mapErrorResponse(error: unknown): {
  statusCode: number;
  errorCode: string;
  message: string;
} {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      errorCode: error.errorCode,
      message: error.publicMessage,
    };
  }

  const err = (error || {}) as ExpressErrorLike;

  if (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE') {
    return {
      statusCode: 413,
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload is too large.',
    };
  }

  if (err.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      errorCode: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
    };
  }

  if (err.name === 'MulterError') {
    return {
      statusCode: 400,
      errorCode: 'UPLOAD_ERROR',
      message: 'Invalid file upload request.',
    };
  }

  if (err.name === 'QueryValidationError') {
    return {
      statusCode: 400,
      errorCode: 'INVALID_QUERY',
      message: err.message || 'Invalid query parameter.',
    };
  }

  if (err.name === 'ValidationError' || err.isJoi) {
    return {
      statusCode: 400,
      errorCode: 'VALIDATION_ERROR',
      message: 'Required fields are invalid or missing.',
    };
  }

  if (err.code === '23505') {
    return {
      statusCode: 409,
      errorCode: 'CONFLICT',
      message: 'Duplicate record violates a uniqueness constraint.',
    };
  }

  if (err.code === '22P02' || err.code === '22007' || err.code === '22008' || err.code === '2201B') {
    return {
      statusCode: 400,
      errorCode: 'INVALID_INPUT',
      message: 'Invalid input syntax or format.',
    };
  }

  if (err.statusCode === 401 || err.status === 401) {
    return {
      statusCode: 401,
      errorCode: 'UNAUTHORIZED',
      message: 'Authentication required.',
    };
  }

  if (err.statusCode === 403 || err.status === 403) {
    return {
      statusCode: 403,
      errorCode: 'FORBIDDEN',
      message: 'Access denied.',
    };
  }

  if (err.statusCode === 404 || err.status === 404) {
    return {
      statusCode: 404,
      errorCode: 'NOT_FOUND',
      message: 'Resource not found.',
    };
  }

  return {
    statusCode: 500,
    errorCode: 'INTERNAL_ERROR',
    message: 'Internal server error.',
  };
}

export const errorHandler = (error: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    return next(error);
  }

  const requestId = getRequestId(req);
  const mapped = mapErrorResponse(error);
  const err = (error || {}) as ExpressErrorLike;

  if (mapped.statusCode >= 500) {
    console.error('[error]', {
      requestId,
      method: req.method,
      path: req.originalUrl,
      name: err.name,
      code: err.code,
      message: err.message ? maskDatabaseUrl(err.message) : undefined,
    });
  }

  return res.status(mapped.statusCode).json({
    success: false,
    result: null,
    message: mapped.message,
    errorCode: mapped.errorCode,
    requestId,
  });
};

module.exports = {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ServiceUnavailableError,
  getRequestId,
  requestContext,
  catchErrors,
  notFound,
  errorHandler,
  developmentErrors: errorHandler,
  productionErrors: errorHandler,
};
