import { GraphQLError, locatedError } from 'graphql';
import { describe, expect, it, vi } from 'vitest';
import { appError, ErrorCode, maskError } from '../errors.ts';

describe('maskError', () => {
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

  it('hides unexpected errors in production, keeping the path', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const located = locatedError(new Error('connection string leaked'), undefined, ['orders']);
    const masked = maskError(located, 'Unexpected error.', false) as GraphQLError;
    expect(masked.message).toBe('Unexpected error.');
    expect(masked.extensions.code).toBe('INTERNAL_SERVER_ERROR');
    expect(masked.path).toEqual(['orders']);
  });

  it('masks a GraphQLError whose code is not public', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const internal = new GraphQLError('db detail', { extensions: { code: 'SOMETHING' } });
    const masked = maskError(locatedError(internal, undefined, ['x']), 'Unexpected error.') as GraphQLError;
    expect(masked.extensions.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('keeps the original message in dev', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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
});
