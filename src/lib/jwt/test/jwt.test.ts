import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signToken, TOKEN_LIFETIME_SECONDS, verifyToken } from '../jwt.ts';

const USER_ID = '0123456789abcdef01234567';

describe('jwt', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('round-trips the user id', () => {
    expect(verifyToken(signToken(USER_ID).token)).toBe(USER_ID);
  });

  it('expires after 12 hours', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { token, expiresAt } = signToken(USER_ID);
    const decoded = jwt.decode(token);
    expect(typeof decoded === 'object' && decoded?.exp).toBe(expiresAt.getTime() / 1000);
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan((TOKEN_LIFETIME_SECONDS - 1) * 1000);

    vi.setSystemTime(expiresAt.getTime() - 1_000);
    expect(verifyToken(token)).toBe(USER_ID);
    vi.setSystemTime(expiresAt.getTime() + 1_000);
    expect(verifyToken(token)).toBeNull();
  });

  it('rejects tokens signed with another secret or with no signature', () => {
    const otherSecret = jwt.sign({}, 'another-secret-that-is-32-characters!!', { subject: USER_ID });
    const unsigned = jwt.sign({}, '', { subject: USER_ID, algorithm: 'none' });

    expect(verifyToken(otherSecret)).toBeNull();
    expect(verifyToken(unsigned)).toBeNull();
    expect(verifyToken('not-a-token')).toBeNull();
  });
});
