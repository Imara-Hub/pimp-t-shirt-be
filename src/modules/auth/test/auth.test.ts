import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signToken } from '../../../lib/jwt/jwt.ts';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { UserModel } from '../../users/model.ts';
import { deactivateUser } from '../../users/service.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { INVALID_CREDENTIALS } from '../service.ts';

interface LoginData {
  login: { token: string; expiresAt: string; user: { id: string; phone: string; role: string } };
}

const LOGIN = /* GraphQL */ `
  mutation Login($input: LoginInput!) {
    login(input: $input) {
      token
      expiresAt
      user { id phone role }
    }
  }
`;

const ME = /* GraphQL */ `
  query { me { id name role } }
`;

const PHONE = '0712345678';
const PIN = '4321';

function loginWith(pin: string, phone = PHONE) {
  return execute<LoginData>(LOGIN, { variables: { input: { phone, pin } } });
}

async function failTimes(times: number): Promise<void> {
  for (let attempt = 0; attempt < times; attempt += 1) {
    await loginWith('0000');
  }
}

useTestDb();
afterEach(() => {
  vi.useRealTimers();
});

describe('login', () => {
  beforeEach(async () => {
    await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
  });

  it('returns a 12-hour token for the right phone and PIN, in any phone format', async () => {
    const result = await loginWith(PIN, '+255 712 345 678');

    expect(result.errors).toBeUndefined();
    expect(result.data?.login.user).toMatchObject({ phone: '+255712345678', role: 'CASHIER' });
    const hoursLeft = (Date.parse(result.data?.login.expiresAt ?? '') - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeCloseTo(12, 1);

    const me = await execute(ME, { token: result.data?.login.token });
    expect(me.data?.me).toMatchObject({ id: result.data?.login.user.id, role: 'CASHIER' });
  });

  it('gives the same answer for a wrong PIN, an unknown phone and a locked account, so numbers cannot be probed', async () => {
    const wrongPin = await loginWith('9999');
    const unknownPhone = await loginWith(PIN, '0799999999');
    await failTimes(4);
    const locked = await loginWith(PIN);

    for (const result of [wrongPin, unknownPhone, locked]) {
      expect(errorCode(result)).toBe('UNAUTHENTICATED');
      expect(result.errors?.[0]?.message).toBe(INVALID_CREDENTIALS);
    }
    expect(INVALID_CREDENTIALS).toBe(
      'Invalid phone number or PIN. After 5 wrong PINs in a row the account is locked for 15 minutes.',
    );
  });

  it('rejects a badly formatted PIN as BAD_USER_INPUT without counting it', async () => {
    const result = await loginWith('12ab');

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect((await UserModel.findOne({ phone: '+255712345678' }))?.failedPinAttempts).toBe(0);
  });

  it('locks the account for 15 minutes on the 5th wrong PIN, even against the right PIN', async () => {
    await failTimes(4);
    const fifth = await loginWith('0000');
    const rightPinWhileLocked = await loginWith(PIN);

    expect(fifth.errors?.[0]?.message).toBe(INVALID_CREDENTIALS);
    expect(errorCode(rightPinWhileLocked)).toBe('UNAUTHENTICATED');
    const user = await UserModel.findOne({ phone: '+255712345678' });
    const minutesLeft = ((user?.lockedUntil?.getTime() ?? 0) - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(14);
    expect(minutesLeft).toBeLessThanOrEqual(15);
  });

  it('never checks more than 5 PINs, even when guesses arrive in parallel', { timeout: 30_000 }, async () => {
    const guesses = Array.from({ length: 20 }, (_, index) => String(1000 + index));
    guesses[15] = PIN; // the right PIN, hidden among parallel wrong guesses

    const results = await Promise.all(guesses.map((pin) => loginWith(pin)));
    expect(results.filter((result) => !result.errors).length).toBeLessThanOrEqual(1);
  });

  it('counts at most 5 wrong PINs and locks once, even when 20 arrive in parallel', { timeout: 30_000 }, async () => {
    const guesses = Array.from({ length: 20 }, (_, index) => String(1000 + index));

    await Promise.all(guesses.map((pin) => loginWith(pin)));

    const user = await UserModel.findOne({ phone: '+255712345678' }).orFail();
    expect(user.failedPinAttempts).toBe(5);
    expect(user.lockedUntil).not.toBeNull();
    expect(await AuditLogModel.countDocuments({ action: 'USER_LOCKED', entityId: user._id })).toBe(1);
  });

  it('unlocks after 15 minutes and starts counting from zero again', async () => {
    await failTimes(5);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 15 * 60_000 + 1_000);

    const result = await loginWith(PIN);

    expect(result.errors).toBeUndefined();
    const user = await UserModel.findOne({ phone: '+255712345678' });
    expect(user?.failedPinAttempts).toBe(0);
    expect(user?.lockedUntil).toBeNull();
  });

  it('stores an end time with every lock, so a lock always expires', async () => {
    await failTimes(5);

    const user = await UserModel.findOne({ phone: '+255712345678' });
    expect(user?.lockedUntil?.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
  });

  it('resets the wrong-PIN count after a successful login', async () => {
    await failTimes(4);
    await loginWith(PIN);
    await failTimes(4);

    const result = await loginWith(PIN);
    expect(result.errors).toBeUndefined();
  });

  it('refuses a deactivated user, and their existing token stops working at once', async () => {
    const owner = await createTestUser('OWNER');
    const cashier = await createTestUser('CASHIER', { phone: '0687654321', pin: '1111' });

    await deactivateUser(owner.user, cashier.user.id);

    const login = await loginWith('1111', '0687654321');
    expect(login.errors?.[0]?.message).toBe(INVALID_CREDENTIALS);
    expect(errorCode(await execute(ME, { token: cashier.token }))).toBe('UNAUTHENTICATED');
  });
});

describe('login rate limit', () => {
  const attempt = (phone: string, pin: string, clientAddress: string) =>
    execute<LoginData>(LOGIN, { variables: { input: { phone, pin } }, clientAddress });

  it('never counts right PINs, so staff sharing one address keep getting in', async () => {
    await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
    for (let i = 0; i < 15; i += 1) {
      expect((await attempt(PHONE, PIN, '10.0.0.5')).data?.login.user.phone).toBe('+255712345678');
    }
  });

  it('refuses an address after 10 wrong logins in a minute, while other addresses still get in', async () => {
    await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
    // An unknown number, so the cashier's own account is not locked by the wrong tries.
    const wrong = [];
    for (let i = 0; i < 10; i += 1) wrong.push(await attempt('0754999000', '0000', '10.0.0.7'));
    expect(wrong.every((result) => errorCode(result) === 'UNAUTHENTICATED')).toBe(true);

    const blocked = await attempt(PHONE, PIN, '10.0.0.7');
    expect(errorCode(blocked)).toBe('RATE_LIMITED');
    expect(blocked.errors?.[0]?.message).toBe('Too many attempts, try again in a minute.');
    expect((await attempt(PHONE, PIN, '10.0.0.8')).data?.login.user.phone).toBe('+255712345678');
  });
});

describe('me', () => {
  itEnforcesPermissions([{ permission: 'me', query: ME }]);

  it('rejects a tampered token', async () => {
    const { token } = await createTestUser('MANAGER');
    const tampered = `${token.slice(0, -2)}xx`;
    expect(errorCode(await execute(ME, { token: tampered }))).toBe('UNAUTHENTICATED');
  });

  it('rejects a token after 12 hours', async () => {
    const { user } = await createTestUser('MANAGER');
    vi.useFakeTimers({ toFake: ['Date'] });
    const { token } = signToken(user);
    vi.setSystemTime(Date.now() + 12 * 3_600_000 + 1_000);

    expect(errorCode(await execute(ME, { token }))).toBe('UNAUTHENTICATED');
  });
});

describe('sign-up of the first Owner', () => {
  interface SignUpData {
    signUpOwner: { token: string; expiresAt: string; user: { id: string; name: string; phone: string; role: string } };
  }

  const SIGN_UP = /* GraphQL */ `
    mutation SignUp($input: SignUpOwnerInput!) {
      signUpOwner(input: $input) {
        token
        expiresAt
        user { id name phone role }
      }
    }
  `;
  const SETUP_STATUS = /* GraphQL */ `
    query { setupStatus { needsSetup } }
  `;
  const OWNER = { name: 'Neema Mushi', phone: '0754 000 000', pin: '135790' };

  function signUp(input: Record<string, string> = OWNER) {
    return execute<SignUpData>(SIGN_UP, { variables: { input } });
  }

  async function needsSetup(): Promise<boolean | undefined> {
    const result = await execute<{ setupStatus: { needsSetup: boolean } }>(SETUP_STATUS);
    return result.data?.setupStatus.needsSetup;
  }

  it('says setup is needed while there are no accounts, and not after', async () => {
    expect(await needsSetup()).toBe(true);
    await signUp();
    expect(await needsSetup()).toBe(false);
  });

  it('creates an Owner and logs them in', async () => {
    const result = await signUp();

    expect(result.errors).toBeUndefined();
    expect(result.data?.signUpOwner.user).toMatchObject({ name: 'Neema Mushi', phone: '+255754000000', role: 'OWNER' });
    const me = await execute<{ me: { name: string } }>(ME, { token: result.data?.signUpOwner.token ?? '' });
    expect(me.data?.me.name).toBe('Neema Mushi');

    const login = await loginWith('135790', '0754000000');
    expect(login.errors).toBeUndefined();
  });

  it('refuses once any account exists', async () => {
    await createTestUser('CASHIER');

    const result = await signUp();

    expect(errorCode(result)).toBe('FORBIDDEN');
    expect(result.errors?.[0]?.message).toBe('The shop is already set up. Log in instead.');
    expect(await UserModel.countDocuments({ role: 'OWNER' })).toBe(0);
  });

  it('creates exactly one Owner when many sign-ups arrive at once', { timeout: 30_000 }, async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        signUp({ name: `Owner ${index}`, phone: `07540000${String(index).padStart(2, '0')}`, pin: '1234' }),
      ),
    );

    expect(results.filter((result) => result.data?.signUpOwner)).toHaveLength(1);
    expect(results.filter((result) => errorCode(result) === 'FORBIDDEN')).toHaveLength(9);
    expect(await UserModel.countDocuments()).toBe(1);
  });

  it('only accepts a PIN of 4 or 6 digits', async () => {
    const result = await signUp({ ...OWNER, pin: '12345' });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain('pin: must be 4 or 6 digits');
    expect(await needsSetup()).toBe(true);
  });

  it('rejects a 5-digit PIN at login without counting it', async () => {
    await createTestUser('CASHIER', { phone: PHONE });
    const result = await loginWith('12345');

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain('pin: must be 4 or 6 digits');
    expect((await UserModel.findOne({ phone: '+255712345678' }))?.failedPinAttempts).toBe(0);
  });
});
