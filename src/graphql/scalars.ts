import { GraphQLScalarType, Kind } from 'graphql';
import { appError, ErrorCode } from '../lib/errors/errors.ts';

function parseDate(value: unknown): Date {
  if (typeof value !== 'string') {
    throw appError(ErrorCode.BAD_USER_INPUT, 'DateTime must be an ISO-8601 string.');
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw appError(ErrorCode.BAD_USER_INPUT, `Invalid DateTime: "${value}".`);
  }
  return date;
}

export const DateTimeScalar = new GraphQLScalarType<Date, string>({
  name: 'DateTime',
  description: 'ISO-8601 date-time string, e.g. 2026-12-15T09:30:00.000Z',
  serialize(value) {
    // Output comes from our own code, so a bad value is a server bug, not bad user input.
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      throw new TypeError(`DateTime cannot serialize ${String(value)}.`);
    }
    return value.toISOString();
  },
  parseValue: parseDate,
  parseLiteral(ast) {
    return parseDate(ast.kind === Kind.STRING ? ast.value : null);
  },
});

function parseMoney(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw appError(ErrorCode.BAD_USER_INPUT, 'Money must be a whole number of TZS.');
  }
  return value;
}

/** Whole TZS. Unlike Int (max about 2.1 billion), it holds any safe integer, so large report totals fit. */
export const MoneyScalar = new GraphQLScalarType<number, number>({
  name: 'Money',
  description: 'Whole TZS, e.g. 15000. Never a fraction.',
  serialize(value) {
    // Output comes from our own code, so a bad value is a server bug, not bad user input.
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw new TypeError(`Money cannot serialize ${String(value)}.`);
    }
    return value;
  },
  parseValue: parseMoney,
  parseLiteral(ast) {
    return parseMoney(ast.kind === Kind.INT ? Number(ast.value) : null);
  },
});
