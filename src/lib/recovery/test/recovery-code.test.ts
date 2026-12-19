import { describe, expect, it } from 'vitest';
import { hashRecoveryCode, newRecoveryCode, recoveryCodeMatches } from '../recovery-code.ts';

describe('recovery codes', () => {
  it('are four groups of four letters and digits, different every time', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(newRecoveryCode()).not.toBe(code);
  });

  it('match however they are typed: case, spaces, dashes, and O, I or L for 0 and 1', () => {
    const hash = hashRecoveryCode('7K30-Q91D-2XHC-WP4R');
    expect(recoveryCodeMatches('7K30-Q91D-2XHC-WP4R', hash)).toBe(true);
    expect(recoveryCodeMatches('7k3o q9ld 2xhc wp4r', hash)).toBe(true);
    expect(recoveryCodeMatches('7K30Q9ID2XHCWP4R', hash)).toBe(true);
    expect(recoveryCodeMatches('7K30-Q91D-2XHC-WP4S', hash)).toBe(false);
    expect(recoveryCodeMatches('', hash)).toBe(false);
  });
});
