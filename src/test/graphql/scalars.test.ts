import { Kind } from 'graphql';
import { describe, expect, it } from 'vitest';
import { DateTimeScalar } from '../../graphql/scalars.ts';

describe('DateTime scalar', () => {
  it('serializes a Date to ISO-8601', () => {
    expect(DateTimeScalar.serialize(new Date('2026-12-15T09:30:00Z'))).toBe('2026-12-15T09:30:00.000Z');
  });

  it('treats a non-Date or invalid Date output as a server bug', () => {
    expect(() => DateTimeScalar.serialize(new Date('nope'))).toThrow(TypeError);
    expect(() => DateTimeScalar.serialize('2026-12-15')).toThrow(TypeError);
  });

  it('parses an ISO string from variables and literals', () => {
    const expected = new Date('2026-12-15T09:30:00Z');
    expect(DateTimeScalar.parseValue('2026-12-15T09:30:00Z')).toEqual(expected);
    expect(DateTimeScalar.parseLiteral({ kind: Kind.STRING, value: '2026-12-15T09:30:00Z' })).toEqual(expected);
  });

  it('rejects invalid input with BAD_USER_INPUT', () => {
    expect(() => DateTimeScalar.parseValue('not-a-date')).toThrow(/Invalid DateTime/);
    expect(() => DateTimeScalar.parseValue(123)).toThrow(/ISO-8601/);
    expect(() => DateTimeScalar.parseLiteral({ kind: Kind.INT, value: '1' })).toThrow(/ISO-8601/);
  });
});
