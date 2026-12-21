import { describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { errorCode, execute, send, sessionTokenFrom } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { UserModel } from '../../users/model.ts';
import { loginInput } from '../../../test/login.ts';
import { RECOVERY_REFUSED } from '../service.ts';

useTestDb();

const SIGN_UP = /* GraphQL */ `
  mutation ($input: SignUpOwnerInput!) {
    signUpOwner(input: $input) { recoveryCode user { id hasRecoveryCode } }
  }
`;
const RECOVER = /* GraphQL */ `
  mutation ($input: RecoverOwnerPinInput!) {
    recoverOwnerPin(input: $input) { recoveryCode expiresAt user { id role mustChangePin } }
  }
`;
const NEW_CODE = /* GraphQL */ `
  mutation ($pin: String!) { newRecoveryCode(pin: $pin) }
`;
const LOGIN = /* GraphQL */ `
  mutation ($input: LoginInput!) { login(input: $input) { recoveryCode user { id } } }
`;
const ME = /* GraphQL */ `
  query { me { id hasRecoveryCode } }
`;

interface SignUpData {
  signUpOwner: { recoveryCode: string; user: { id: string; hasRecoveryCode: boolean } };
}
interface RecoverData {
  recoverOwnerPin: { recoveryCode: string; expiresAt: string; user: { id: string; role: string; mustChangePin: boolean } };
}

const PHONE = '0754000000';

async function signUp(): Promise<{ code: string; token: string; id: string }> {
  const response = await send(SIGN_UP, { variables: { input: { name: 'Neema Mushi', phone: PHONE, pin: '135790' } } });
  const result = (await response.json()) as { data: SignUpData };
  return { code: result.data.signUpOwner.recoveryCode, token: sessionTokenFrom(response) ?? '', id: result.data.signUpOwner.user.id };
}

function recover(recoveryCode: string, newPin = '246802', phone = PHONE, clientAddress?: string) {
  return execute<RecoverData>(RECOVER, { variables: { input: { phone, recoveryCode, newPin } }, clientAddress });
}

const loginWith = async (pin: string, phone = PHONE) =>
  execute<{ login: { recoveryCode: string | null; user: { id: string } } }>(LOGIN, { variables: { input: await loginInput(phone, pin) } });

describe('recovery code', () => {
  it('is given once at sign-up; only a hash is kept, and a login never shows it', async () => {
    const { code, token } = await signUp();
    expect(code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
    expect((await execute<{ me: { hasRecoveryCode: boolean } }>(ME, { token })).data?.me.hasRecoveryCode).toBe(true);

    const stored = await UserModel.findOne({ role: 'OWNER' }).orFail();
    expect(stored.recoveryCodeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored.toObject())).not.toContain(code);
    expect((await loginWith('135790')).data?.login.recoveryCode).toBeNull();
  });

  it('sets a new PIN for a locked Owner and logs them in; the code is used up and a new one comes back', async () => {
    const { code, token: oldToken, id } = await signUp();
    for (let i = 0; i < 5; i += 1) await loginWith('000000');
    expect((await UserModel.findById(id).orFail()).lockedUntil).not.toBeNull();

    const response = await send(RECOVER, { variables: { input: { phone: '+255 754 000 000', recoveryCode: code.toLowerCase(), newPin: '246802' } } });
    const result = (await response.json()) as { data?: RecoverData; errors?: unknown };
    expect(result.errors).toBeUndefined();
    const next = result.data?.recoverOwnerPin.recoveryCode ?? '';
    expect(next).not.toBe(code);
    expect(result.data?.recoverOwnerPin.user).toEqual({ id, role: 'OWNER', mustChangePin: false });

    // Logged in by the cookie; the old session has ended; the new PIN works, the old one and the old code do not.
    expect((await execute(ME, { token: sessionTokenFrom(response) })).errors).toBeUndefined();
    expect(errorCode(await execute(ME, { token: oldToken }))).toBe('UNAUTHENTICATED');
    expect((await loginWith('246802')).errors).toBeUndefined();
    expect(errorCode(await loginWith('135790'))).toBe('UNAUTHENTICATED');
    expect((await recover(code, '975310')).errors?.[0]?.message).toBe(RECOVERY_REFUSED);
    expect((await recover(next, '975310')).errors).toBeUndefined();

    const audit = await AuditLogModel.findOne({ entityId: id, reason: /recovery code/ }).orFail();
    expect(audit.action).toBe('USER_UPDATED');
  });

  it('gives one answer for a wrong code, an unknown phone and a staff phone', async () => {
    await signUp();
    const cashier = await createTestUser('CASHIER', { phone: '0712345678' });
    for (const [code, phone] of [
      ['AAAA-AAAA-AAAA-AAAA', PHONE],
      ['AAAA-AAAA-AAAA-AAAA', '0799999999'],
      ['AAAA-AAAA-AAAA-AAAA', cashier.user.phone ?? ''],
    ] as const) {
      const result = await recover(code, '246802', phone);
      expect(errorCode(result)).toBe('UNAUTHENTICATED');
      expect(result.errors?.[0]?.message).toBe(RECOVERY_REFUSED);
    }
  });

  it('needs a 6-digit new PIN', async () => {
    const { code } = await signUp();
    const result = await recover(code, '1234');
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([{ path: 'newPin', message: 'Owners and Managers need a 6-digit PIN' }]);
  });

  it('refuses an address after 10 wrong codes in a minute, as for logins', async () => {
    await signUp();
    for (let i = 0; i < 10; i += 1) await recover('AAAA-AAAA-AAAA-AAAA', '246802', PHONE, '10.0.0.9');
    expect(errorCode(await recover('AAAA-AAAA-AAAA-AAAA', '246802', PHONE, '10.0.0.9'))).toBe('RATE_LIMITED');
  });

  it('lets an Owner make a new code with their PIN; the old one stops working', async () => {
    const { code, token } = await signUp();
    const wrong = await execute(NEW_CODE, { token, variables: { pin: '000000' } });
    expect(wrong.errors?.[0]?.extensions?.issues).toEqual([{ path: 'pin', message: 'That is not your current PIN.' }]);

    const made = await execute<{ newRecoveryCode: string }>(NEW_CODE, { token, variables: { pin: '135790' } });
    const fresh = made.data?.newRecoveryCode ?? '';
    expect(fresh).not.toBe(code);
    expect((await recover(code)).errors?.[0]?.message).toBe(RECOVERY_REFUSED);
    expect((await recover(fresh)).errors).toBeUndefined();
  });

  it('starts without a code for an Owner added by another Owner', async () => {
    const { token } = await createTestUser('OWNER');
    expect((await execute<{ me: { hasRecoveryCode: boolean } }>(ME, { token })).data?.me.hasRecoveryCode).toBe(false);
  });

  itEnforcesPermissions([{ permission: 'newRecoveryCode', query: NEW_CODE, variables: { pin: '123456' } }]);
});
