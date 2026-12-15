import { GraphQLError, type GraphQLErrorOptions } from 'graphql';

export const ErrorCode = {
  BAD_USER_INPUT: 'BAD_USER_INPUT',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Codes we raise on purpose; errors carrying them are safe to show to the client. */
const PUBLIC_CODES: ReadonlySet<unknown> = new Set<ErrorCode>([
  ErrorCode.BAD_USER_INPUT,
  ErrorCode.UNAUTHENTICATED,
  ErrorCode.FORBIDDEN,
  ErrorCode.NOT_FOUND,
]);

/** The one way to create an API error: a GraphQLError carrying one of our codes. */
export function appError(
  code: ErrorCode,
  message: string,
  options: Omit<GraphQLErrorOptions, 'extensions'> = {},
): GraphQLError {
  return new GraphQLError(message, { ...options, extensions: { code } });
}

/**
 * Yoga error mask. Errors with a public code, and errors created by graphql-js/Yoga themselves
 * (parse, validation, bad request), reach the client unchanged. Anything else becomes
 * INTERNAL_SERVER_ERROR; in dev the original message is kept for debugging.
 */
export function maskError(error: unknown, message: string, isDev = false): Error {
  const located = error instanceof GraphQLError ? error : null;
  const original = located?.originalError ?? error;

  const isPublic = original instanceof GraphQLError && PUBLIC_CODES.has(original.extensions.code);
  if (located && (original === located || isPublic)) return located;

  console.error(original);
  return appError(
    ErrorCode.INTERNAL_SERVER_ERROR,
    isDev && original instanceof Error ? original.message : message,
    { nodes: located?.nodes ?? null, ...(located?.path ? { path: located.path } : {}) },
  );
}
