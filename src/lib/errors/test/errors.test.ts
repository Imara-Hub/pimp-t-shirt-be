import { GraphQLError, locatedError } from 'graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appError, ErrorCode, forbidden, maskError, notFound, unauthenticated } from '../errors.ts';

describe('maskError', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('passes errors with a public code through, keeping the resolver path', () => {
    const forbidden = appError(ErrorCode.FORBIDDEN, 'No.');
    const located = locatedError(forbidden, undefined, ['users']);
    expect(maskError(located, 'Unexpected error.')).toBe(located);
    expect(located.extensions.code).toBe('FORBIDDEN');
  });

  it('passes graphql-js errors (no original error) through', () => {
    const parseError = new GraphQLError('Syntax Error');
    expect(maskError(parseError, 'Unexpected error.')).toBe(parseError);
  });

  it('turns a variable of the wrong type into BAD_USER_INPUT with its message', () => {
    const scalarError = new GraphQLError('Int cannot represent non-integer value: 99.9');
    const wrapped = new GraphQLError('Variable "$input" got invalid value 99.9 at "input.price".', {
      originalError: scalarError,
    });
    const masked = maskError(wrapped, 'Unexpected error.') as GraphQLError;
    expect(masked.extensions.code).toBe('BAD_USER_INPUT');
    expect(masked.message).toBe(wrapped.message);
  });

  it('still masks a code-less GraphQLError raised inside a resolver', () => {
    const located = locatedError(new GraphQLError('internal detail'), undefined, ['orders']);
    expect((maskError(located, 'Unexpected error.') as GraphQLError).extensions.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('hides unexpected errors in production, keeping the path', () => {
    const located = locatedError(new Error('connection string leaked'), undefined, ['orders']);
    const masked = maskError(located, 'Unexpected error.', false) as GraphQLError;
    expect(masked.message).toBe('Unexpected error.');
    expect(masked.extensions.code).toBe('INTERNAL_SERVER_ERROR');
    expect(masked.path).toEqual(['orders']);
  });

  it('masks a GraphQLError whose code is not public', () => {
    const internal = new GraphQLError('db detail', { extensions: { code: 'SOMETHING' } });
    const masked = maskError(locatedError(internal, undefined, ['x']), 'Unexpected error.') as GraphQLError;
    expect(masked.extensions.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('keeps the original message in dev', () => {
    const masked = maskError(new Error('boom'), 'Unexpected error.', true) as GraphQLError;
    expect(masked.message).toBe('boom');
    expect(masked.extensions.code).toBe('INTERNAL_SERVER_ERROR');
  });
});

describe('appError', () => {
  it('creates a GraphQLError carrying the given code', () => {
    const error = appError(ErrorCode.NOT_FOUND, 'Order not found.');
    expect(error).toBeInstanceOf(GraphQLError);
    expect(error.message).toBe('Order not found.');
    expect(error.extensions.code).toBe('NOT_FOUND');
  });

  it('keeps extra extensions, but the code always wins', () => {
    const error = appError(ErrorCode.BAD_USER_INPUT, 'x', { extensions: { issues: [], code: 'OTHER' } });
    expect(error.extensions).toEqual({ issues: [], code: 'BAD_USER_INPUT' });
  });
});

describe('shortcuts', () => {
  it('set the expected codes and messages', () => {
    expect(unauthenticated().extensions.code).toBe('UNAUTHENTICATED');
    expect(forbidden().extensions.code).toBe('FORBIDDEN');
    expect(notFound('User').message).toBe('User not found.');
    expect(notFound('User').extensions.code).toBe('NOT_FOUND');
  });
});
