import type { GraphQLError } from 'graphql';
import type { z } from 'zod';
import { appError, ErrorCode } from '../errors/errors.ts';

interface FieldIssue {
  path: string;
  message: string;
}

/** Validates input with zod; throws BAD_USER_INPUT listing every failing field. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const issues: FieldIssue[] = result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  const summary = issues.map((issue) => `${issue.path || 'input'}: ${issue.message}`).join('; ');
  throw appError(ErrorCode.BAD_USER_INPUT, `Invalid input. ${summary}`, { extensions: { issues } });
}

/** BAD_USER_INPUT for a single field, in the same shape parseInput produces. */
export function fieldError(path: string, message: string): GraphQLError {
  const issues: FieldIssue[] = [{ path, message }];
  return appError(ErrorCode.BAD_USER_INPUT, message, { extensions: { issues } });
}

/** For update inputs: true when at least one field was given. Use as `.refine(hasChanges, 'nothing to update')`. */
export function hasChanges(input: Record<string, unknown>): boolean {
  return Object.values(input).some((value) => value != null);
}
