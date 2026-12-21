import { GraphQLError } from 'graphql';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldError, hasChanges, parseInput } from '../validation.ts';

describe('parseInput', () => {
  const schema = z.object({ name: z.string().min(1), qty: z.number().int().positive() });

  it('returns the parsed data when valid', () => {
    expect(parseInput(schema, { name: 'Polo', qty: 2 })).toEqual({ name: 'Polo', qty: 2 });
  });

  it('throws BAD_USER_INPUT listing every failing field', () => {
    const error = captureError(() => parseInput(schema, { name: '', qty: 1.5 }));

    expect(error.extensions.code).toBe('BAD_USER_INPUT');
    const issues = error.extensions.issues as { path: string }[];
    expect(issues.map((issue) => issue.path).sort()).toEqual(['name', 'qty']);
    expect(error.message).toMatch(/^Invalid input\. .*name: .*qty: /);
  });
});

describe('fieldError', () => {
  it('has the same shape as parseInput errors', () => {
    const error = fieldError('phone', 'Taken.');
    expect(error.extensions).toEqual({ code: 'BAD_USER_INPUT', issues: [{ path: 'phone', message: 'Taken.' }] });
  });
});

function captureError(run: () => unknown): GraphQLError {
  try {
    run();
  } catch (error) {
    if (error instanceof GraphQLError) return error;
    throw error;
  }
  throw new Error('expected an error');
}

describe('hasChanges', () => {
  it('is true when any field was given, false and 0 included', () => {
    expect(hasChanges({ name: null, active: false })).toBe(true);
    expect(hasChanges({ price: 0 })).toBe(true);
  });

  it('is false when every field is null or missing', () => {
    expect(hasChanges({ name: null, price: undefined })).toBe(false);
    expect(hasChanges({})).toBe(false);
  });
});
