import { GraphQLError, type GraphQLErrorOptions } from 'graphql';
import { reportError } from '../alerts/alerts.ts';

export const ErrorCode = {
  BAD_USER_INPUT: 'BAD_USER_INPUT',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  /** Not enough stock for a sale, reservation or reduction. */
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  /** Too many tries from one address in a short time, e.g. logging in. */
  RATE_LIMITED: 'RATE_LIMITED',
  /** An Owner or Manager still on a 4-digit PIN must choose a 6-digit one before anything else. */
  PIN_CHANGE_REQUIRED: 'PIN_CHANGE_REQUIRED',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Codes we raise on purpose; errors carrying them are safe to show to the client. */
const PUBLIC_CODES: ReadonlySet<unknown> = new Set<ErrorCode>([
  ErrorCode.BAD_USER_INPUT,
  ErrorCode.UNAUTHENTICATED,
  ErrorCode.FORBIDDEN,
  ErrorCode.NOT_FOUND,
  ErrorCode.INSUFFICIENT_STOCK,
  ErrorCode.RATE_LIMITED,
  ErrorCode.PIN_CHANGE_REQUIRED,
]);

/** The one way to create an API error: a GraphQLError carrying one of our codes. */
export function appError(
  code: ErrorCode,
  message: string,
  options: GraphQLErrorOptions = {},
): GraphQLError {
  return new GraphQLError(message, { ...options, extensions: { ...options.extensions, code } });
}

export function unauthenticated(message = 'You must be logged in.'): GraphQLError {
  return appError(ErrorCode.UNAUTHENTICATED, message);
}

export function forbidden(message = 'You do not have permission to do this.'): GraphQLError {
  return appError(ErrorCode.FORBIDDEN, message);
}

export function notFound(entity: string): GraphQLError {
  return appError(ErrorCode.NOT_FOUND, `${entity} not found.`);
}

/**
 * Yoga error mask. Errors with a public code, and errors created by graphql-js/Yoga themselves
 * (parse, validation, bad request), reach the client unchanged. A variable of the wrong type
 * (e.g. 99.9 for an Int) becomes BAD_USER_INPUT. Anything else becomes INTERNAL_SERVER_ERROR;
 * in dev the original message is kept for debugging.
 */
export function maskError(error: unknown, message: string, isDev = false): Error {
  const located = error instanceof GraphQLError ? error : null;
  const original = located?.originalError ?? error;

  const isPublic = original instanceof GraphQLError && PUBLIC_CODES.has(original.extensions.code);
  if (located && (original === located || isPublic)) return located;

  // graphql-js wraps its own scalar error when it rejects a variable, before any resolver runs
  // (so there is no path). We never throw a GraphQLError without a code ourselves.
  if (located && !located.path && original instanceof GraphQLError && original.extensions.code === undefined) {
    return appError(ErrorCode.BAD_USER_INPUT, located.message, { nodes: located.nodes ?? null });
  }

  void reportError(original);
  return appError(
    ErrorCode.INTERNAL_SERVER_ERROR,
    isDev && original instanceof Error ? original.message : message,
    { nodes: located?.nodes ?? null, ...(located?.path ? { path: located.path } : {}) },
  );
}
