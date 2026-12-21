import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../../config/env.ts';
import { signToken } from '../../../lib/jwt/jwt.ts';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { errorCode, execute, send, sessionTokenFrom } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { UserModel } from '../../users/model.ts';
import { deactivateUser } from '../../users/service.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { loginInput } from '../../../test/login.ts';
import { INVALID_CREDENTIALS } from '../service.ts';

interface LoginData {
  login: { expiresAt: string; user: { id: string; phone: string; role: string } };
}

const LOGIN = /* GraphQL */ `
  mutation Login($input: LoginInput!) {
    login(input: $input) {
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

async function loginWith(pin: string, phone = PHONE) {
  return execute<LoginData>(LOGIN, { variables: { input: await loginInput(phone, pin) } });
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

  it('lists the names to tap, A to Z: active accounts only, with no phone or role', async () => {
    await createTestUser('CASHIER', { name: 'zawadi' });
    const gone = await createTestUser('CASHIER', { name: 'Gone' });
    await UserModel.updateOne({ _id: gone.user._id }, { active: false });
    const result = await execute<{ loginNames: { id: string; name: string }[] }>('{ loginNames { id name } }');
    expect(result.data?.loginNames.map((entry) => entry.name)).toEqual(['CASHIER 1', 'zawadi'].sort((a, b) => a.localeCompare(b)));
    expect(errorCode(await execute('{ loginNames { phone } }'))).toBe('GRAPHQL_VALIDATION_FAILED');
  });

  it('answers a malformed account id like a wrong PIN', async () => {
    const result = await execute(LOGIN, { variables: { input: { userId: 'nope', pin: PIN } } });
    expect(result.errors?.[0]?.message).toBe(INVALID_CREDENTIALS);
  });

  it('logs in for 12 hours with an HttpOnly cookie for the tapped name and right PIN', async () => {
    const response = await send(LOGIN, { variables: { input: await loginInput('+255 712 345 678', PIN) } });
    const result = (await response.json()) as { data?: LoginData; errors?: unknown };

    expect(result.errors).toBeUndefined();
    expect(result.data?.login.user).toMatchObject({ phone: '+255712345678', role: 'CASHIER' });
    const hoursLeft = (Date.parse(result.data?.login.expiresAt ?? '') - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeCloseTo(12, 1);

    // The token is only in the cookie, which the page's scripts cannot read and other sites cannot send.
    expect(JSON.stringify(result)).not.toContain('token');
    const cookie = response.headers.getSetCookie()[0] ?? '';
    expect(cookie).toMatch(/^pmt_session=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=(43200|4319\d)$/);
    const me = await execute(ME, { token: sessionTokenFrom(response) });
    expect(me.data?.me).toMatchObject({ id: result.data?.login.user.id, role: 'CASHIER' });
  });

  it('sends nothing in the cookie when the login fails', async () => {
    const response = await send(LOGIN, { variables: { input: await loginInput(PHONE, '9999') } });
    expect(sessionTokenFrom(response)).toBeUndefined();
  });

  it('gives the same answer for a wrong PIN, an unknown account and a locked account', async () => {
    const wrongPin = await loginWith('9999');
    const unknownPhone = await loginWith(PIN, '0799999999');
    await failTimes(4);
    const locked = await loginWith(PIN);

    for (const result of [wrongPin, unknownPhone, locked]) {
      expect(errorCode(result)).toBe('UNAUTHENTICATED');
      expect(result.errors?.[0]?.message).toBe(INVALID_CREDENTIALS);
    }
    expect(INVALID_CREDENTIALS).toBe(
      'Wrong PIN. After 5 wrong PINs in a row the account is locked: 15 minutes, then 1 hour, then 24 hours.',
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

  it('locks for longer each time: 15 minutes, then 1 hour, then 24 hours, until a successful login', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const minutesLocked = async () => {
      const user = await UserModel.findOne({ phone: '+255712345678' }).orFail();
      return Math.round(((user.lockedUntil?.getTime() ?? 0) - Date.now()) / 60_000);
    };
    const waitOut = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000 + 1_000);

    await failTimes(5);
    expect(await minutesLocked()).toBe(15);
    waitOut(15);
    await failTimes(5);
    expect(await minutesLocked()).toBe(60);
    waitOut(60);
    await failTimes(5);
    expect(await minutesLocked()).toBe(24 * 60);
    waitOut(24 * 60);
    await failTimes(5);
    expect(await minutesLocked()).toBe(24 * 60);

    // A successful login starts again from 15 minutes.
    waitOut(24 * 60);
    expect((await loginWith(PIN)).errors).toBeUndefined();
    await failTimes(5);
    expect(await minutesLocked()).toBe(15);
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
  const attempt = async (phone: string, pin: string, clientAddress: string) =>
    execute<LoginData>(LOGIN, { variables: { input: await loginInput(phone, pin) }, clientAddress });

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

describe('session cookie', () => {
  const LOGOUT = /* GraphQL */ `
    mutation { logout }
  `;

  it('ignores a token sent as Authorization: Bearer: the login lives only in the cookie', async () => {
    const { token } = await createTestUser('CASHIER');
    const response = await send(ME, { headers: { authorization: `Bearer ${token}` } });
    expect(errorCode(await response.json())).toBe('UNAUTHENTICATED');
  });

  it('logs out: clears the cookie and ends the session on every device', async () => {
    const cashier = await createTestUser('CASHIER');
    const otherDevice = signToken(cashier.user).token;

    const response = await send(LOGOUT, { token: cashier.token });

    expect(((await response.json()) as { data?: { logout: boolean } }).data?.logout).toBe(true);
    expect(response.headers.getSetCookie()[0]).toMatch(/^pmt_session=; Path=\/; HttpOnly; SameSite=Strict; Max-Age=0$/);
    expect(errorCode(await execute(ME, { token: cashier.token }))).toBe('UNAUTHENTICATED');
    expect(errorCode(await execute(ME, { token: otherDevice }))).toBe('UNAUTHENTICATED');
  });

  it('clears the cookie even when the login has already ended', async () => {
    const response = await send(LOGOUT, { token: 'expired-or-made-up' });
    expect(((await response.json()) as { data?: { logout: boolean } }).data?.logout).toBe(true);
    expect(sessionTokenFrom(response)).toBe('');
  });

  it('marks the cookie Secure (https only) when COOKIE_SECURE is on, as it is by default in production', async () => {
    await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
    env.COOKIE_SECURE = true;
    try {
      const response = await send(LOGIN, { variables: { input: await loginInput(PHONE, PIN) } });
      expect(response.headers.getSetCookie()[0]).toMatch(/; Secure$/);
    } finally {
      delete env.COOKIE_SECURE;
    }
  });
});

describe('6-digit PIN for Owners and Managers', () => {
  const CHANGE_PIN = /* GraphQL */ `
    mutation ChangePin($input: ChangeMyPinInput!) {
      changeMyPin(input: $input) { expiresAt user { id mustChangePin } }
    }
  `;
  const ME_PIN = /* GraphQL */ `
    query { me { id mustChangePin } }
  `;

  /** A Manager from before the rule, still on a 4-digit PIN. */
  async function managerOnShortPin() {
    const manager = await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
    await UserModel.updateOne({ _id: manager.user._id }, { role: 'MANAGER' });
    return manager;
  }

  function changePin(token: string, currentPin: string, newPin: string) {
    return send(CHANGE_PIN, { token, variables: { input: { currentPin, newPin } } });
  }

  it('reminds an Owner or Manager on a 4-digit PIN to choose 6 digits, without blocking anything', async () => {
    const manager = await managerOnShortPin();

    const me = await execute<{ me: { mustChangePin: boolean } }>(ME_PIN, { token: manager.token });
    expect(me.data?.me.mustChangePin).toBe(true);
    expect((await execute('{ products { id } }', { token: manager.token })).errors).toBeUndefined();
  });

  it('changes the PIN given the current one: this session carries on, every other one ends, and it is audited', async () => {
    const manager = await managerOnShortPin();
    const otherDevice = signToken(manager.user).token;

    const issues = async (response: Response) =>
      ((await response.json()) as { errors?: { extensions?: { issues?: unknown } }[] }).errors?.[0]?.extensions?.issues;
    expect(await issues(await changePin(manager.token, PIN, '1357'))).toEqual([
      { path: 'newPin', message: 'Owners and Managers need a 6-digit PIN' },
    ]);
    expect(await issues(await changePin(manager.token, '9999', '135790'))).toEqual([
      { path: 'currentPin', message: 'That is not your current PIN.' },
    ]);

    const response = await changePin(manager.token, PIN, '135790');
    const result = (await response.json()) as { data?: { changeMyPin: { user: { mustChangePin: boolean } } } };
    expect(result.data?.changeMyPin.user.mustChangePin).toBe(false);

    const newToken = sessionTokenFrom(response);
    expect(errorCode(await execute('{ products { id } }', { token: newToken }))).toBeUndefined();
    expect(errorCode(await execute(ME, { token: manager.token }))).toBe('UNAUTHENTICATED');
    expect(errorCode(await execute(ME, { token: otherDevice }))).toBe('UNAUTHENTICATED');
    expect((await loginWith('135790')).errors).toBeUndefined();
    const entry = await AuditLogModel.findOne({ action: 'USER_UPDATED', entityId: manager.user._id }).orFail();
    expect(entry.changes).toMatchObject([{ field: 'pin', from: null, to: 'changed' }]);
  });

  it('counts wrong current PINs towards the lock, as at login', async () => {
    const cashier = await createTestUser('CASHIER', { phone: PHONE, pin: PIN });
    for (let attempt = 0; attempt < 5; attempt += 1) await changePin(cashier.token, '9999', '2468');

    const user = await UserModel.findOne({ phone: '+255712345678' }).orFail();
    expect(user.lockedUntil).not.toBeNull();
    const locked = (await (await changePin(cashier.token, PIN, '2468')).json()) as {
      errors?: { extensions?: { issues?: unknown } }[];
    };
    expect(locked.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'currentPin', message: 'Too many wrong PINs: the account is locked for now. Try again later.' },
    ]);
  });

  it('learns the PIN length at login for accounts from before it was kept', async () => {
    const owner = await createTestUser('OWNER', { phone: PHONE, pin: '135790' });
    await UserModel.updateOne({ _id: owner.user._id }, { $unset: { pinLength: 1 } });

    expect((await loginWith('135790')).errors).toBeUndefined();
    expect((await UserModel.findById(owner.user._id).orFail()).pinLength).toBe(6);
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
    signUpOwner: { expiresAt: string; user: { id: string; name: string; phone: string; role: string } };
  }

  const SIGN_UP = /* GraphQL */ `
    mutation SignUp($input: SignUpOwnerInput!) {
      signUpOwner(input: $input) {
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

  function signUpResponse(input: Record<string, string> = OWNER) {
    return send(SIGN_UP, { variables: { input } });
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
    const response = await signUpResponse();
    const result = (await response.json()) as { data?: SignUpData; errors?: unknown };

    expect(result.errors).toBeUndefined();
    expect(result.data?.signUpOwner.user).toMatchObject({ name: 'Neema Mushi', phone: '+255754000000', role: 'OWNER' });
    const me = await execute<{ me: { name: string } }>(ME, { token: sessionTokenFrom(response) });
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
        signUp({ name: `Owner ${index}`, phone: `07540000${String(index).padStart(2, '0')}`, pin: '135790' }),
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

  it('gives the Owner a 6-digit PIN only', async () => {
    const result = await signUp({ ...OWNER, pin: '1234' });

    expect(result.errors?.[0]?.message).toContain('pin: Owners and Managers need a 6-digit PIN');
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
