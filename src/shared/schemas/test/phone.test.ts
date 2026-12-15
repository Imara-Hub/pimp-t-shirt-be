import { describe, expect, it } from 'vitest';
import { tzPhoneSchema } from '../phone.ts';

describe('tzPhoneSchema', () => {
  it.each(['0712345678', '712345678', '255712345678', '+255712345678', '+255 712-345 678', '+255 0712 345 678', '0687654321'])(
    'normalises %s to +255',
    (input) => {
      expect(tzPhoneSchema.parse(input)).toMatch(/^\+255[67]\d{8}$/);
    },
  );

  it('keeps the same number whatever the format', () => {
    expect(tzPhoneSchema.parse('0712 345 678')).toBe(tzPhoneSchema.parse('+255712345678'));
  });

  it.each(['', '12345', '0812345678', '07123456789', '+254712345678', 'abc'])('rejects %j', (input) => {
    expect(tzPhoneSchema.safeParse(input).success).toBe(false);
  });
});
