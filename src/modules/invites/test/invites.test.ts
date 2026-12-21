import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute, send, sessionTokenFrom } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { loginByPhone } from '../../../test/login.ts';
import { UserModel } from '../../users/model.ts';
import { InviteModel } from '../model.ts';
import { INVITE_LIFETIME_MS, LINK_GONE } from '../service.ts';

useTestDb();

const INVITE_STAFF = /* GraphQL */ `
  mutation ($input: InviteStaffInput!) {
    inviteStaff(input: $input) { token invite { id kind name role expiresAt } }
  }
`;
const RESET_LINK = /* GraphQL */ `
  mutation ($userId: ID!) { pinResetLink(userId: $userId) { token invite { id kind name userId } } }
`;
const CANCEL = /* GraphQL */ `
  mutation ($id: ID!) { cancelInvite(id: $id) { id } }
`;
const INVITES = /* GraphQL */ `
  query { invites { id kind name } }
`;
const INVITE = /* GraphQL */ `
  query ($token: String!) { invite(token: $token) { kind name role } }
`;
const ACCEPT = /* GraphQL */ `
  mutation ($input: AcceptInviteInput!) { acceptInvite(input: $input) { expiresAt user { id name phone role } } }
`;

interface LinkData {
  token: string;
  invite: { id: string; kind: string; name: string; role?: string; userId?: string; expiresAt?: string };
}

let owner: TestUser;
beforeEach(async () => {
  owner = await createTestUser('OWNER');
});

async function inviteStaff(name: string, role: string): Promise<LinkData> {
  const result = await execute<{ inviteStaff: LinkData }>(INVITE_STAFF, { token: owner.token, variables: { input: { name, role } } });
  if (!result.data) throw new Error(JSON.stringify(result.errors));
  return result.data.inviteStaff;
}

async function resetLink(userId: string): Promise<LinkData> {
  const result = await execute<{ pinResetLink: LinkData }>(RESET_LINK, { token: owner.token, variables: { userId } });
  if (!result.data) throw new Error(JSON.stringify(result.errors));
  return result.data.pinResetLink;
}

function accept(token: string, pin: string, phone?: string, clientAddress?: string) {
  return execute<{ acceptInvite: { user: { id: string; name: string; phone: string; role: string } } }>(ACCEPT, {
    variables: { input: { token, pin, phone } },
    clientAddress,
  });
}

describe('join links', () => {
  it('lets someone join with their own phone and PIN, logged in, with the name and role the Owner chose', async () => {
    const link = await inviteStaff('Asha Juma', 'CASHIER');
    expect(link.token).toMatch(/^[\w-]{43}$/);
    const hoursLeft = (Date.parse(link.invite.expiresAt ?? '') - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeCloseTo(48, 1);

    const shown = await execute(INVITE, { variables: { token: link.token } });
    expect(shown.data).toEqual({ invite: { kind: 'JOIN', name: 'Asha Juma', role: 'CASHIER' } });

    const response = await send(ACCEPT, { variables: { input: { token: link.token, phone: '0712 345 678', pin: '2468' } } });
    const result = (await response.json()) as { data?: { acceptInvite: { user: object } }; errors?: unknown };
    expect(result.errors).toBeUndefined();
    expect(result.data?.acceptInvite.user).toMatchObject({ name: 'Asha Juma', phone: '+255712345678', role: 'CASHIER' });
    expect((await execute('{ me { name } }', { token: sessionTokenFrom(response) })).data).toEqual({ me: { name: 'Asha Juma' } });
    await expect(loginByPhone('0712345678', '2468')).resolves.toBeDefined();

    // The audit log shows the Owner as the one who added them, and the link stored only as a hash.
    const created = await AuditLogModel.findOne({ action: 'USER_CREATED', actorId: owner.user._id }).lean();
    expect(created?.changes).toContainEqual({ field: 'name', from: null, to: 'Asha Juma' });
    expect(await InviteModel.countDocuments({ tokenHash: link.token })).toBe(0);
  });

  it('works once only, even when used twice at the same moment', async () => {
    const link = await inviteStaff('Asha', 'CASHIER');
    const [first, second] = await Promise.all([accept(link.token, '2468', '0712345678'), accept(link.token, '1357', '0712345679')]);
    const answers = [first, second].map((result) => (result.errors ? result.errors[0]?.message : 'joined')).sort();
    expect(answers).toEqual([LINK_GONE, 'joined']);
    expect(await UserModel.countDocuments({ role: 'CASHIER' })).toBe(1);

    expect((await execute(INVITE, { variables: { token: link.token } })).errors?.[0]?.message).toBe(LINK_GONE);
  });

  it('stops working after 48 hours, and once cancelled', async () => {
    const old = await inviteStaff('Asha', 'CASHIER');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + INVITE_LIFETIME_MS + 1000);
    expect(errorCode(await accept(old.token, '2468', '0712345678'))).toBe('NOT_FOUND');
    vi.useRealTimers();

    const cancelled = await inviteStaff('Baraka', 'CASHIER');
    expect((await execute(CANCEL, { token: owner.token, variables: { id: cancelled.invite.id } })).errors).toBeUndefined();
    expect((await accept(cancelled.token, '2468', '0712345678')).errors?.[0]?.message).toBe(LINK_GONE);
    expect(await AuditLogModel.countDocuments({ action: 'LINK_CANCELLED' })).toBe(1);
  });

  it('needs a free phone number if one is given, and 6 digits for a Manager; a failed try leaves the link usable', async () => {
    await createTestUser('CASHIER', { phone: '0712345678' });
    const link = await inviteStaff('Rehema', 'MANAGER');

    expect((await accept(link.token, '1357', '0754111222')).errors?.[0]?.extensions?.issues).toEqual([
      { path: 'pin', message: 'Owners and Managers need a 6-digit PIN' },
    ]);
    expect((await accept(link.token, '135790', '+255 712 345 678')).errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'A user with this phone number already exists.' },
    ]);
    expect((await accept(link.token, '135790', '0754111222')).data?.acceptInvite.user.role).toBe('MANAGER');
  });

  it('lets staff join with no phone number, but not an Owner, and keeps names apart', async () => {
    const cashier = await inviteStaff('Juma', 'CASHIER');
    const joined = await accept(cashier.token, '2468');
    expect(joined.errors).toBeUndefined();
    expect(joined.data?.acceptInvite.user).toMatchObject({ name: 'Juma', phone: null });

    const ownerLink = await inviteStaff('Neema', 'OWNER');
    expect((await accept(ownerLink.token, '135790')).errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'An Owner needs a phone number: their recovery code goes with it.' },
    ]);
    expect((await accept(ownerLink.token, '135790', '0754111222')).errors).toBeUndefined();

    const clash = await execute(INVITE_STAFF, { token: owner.token, variables: { input: { name: 'juma', role: 'CASHIER' } } });
    expect(clash.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'name', message: 'juma is already on the team: add something to tell them apart, like a surname.' },
    ]);
  });

  it('lists only links still waiting, newest first', async () => {
    const used = await inviteStaff('Used', 'CASHIER');
    await accept(used.token, '2468', '0712345678');
    await inviteStaff('First', 'CASHIER');
    await inviteStaff('Second', 'PRINT_OPERATOR');

    const result = await execute<{ invites: { name: string }[] }>(INVITES, { token: owner.token });
    expect(result.data?.invites.map((invite) => invite.name)).toEqual(['Second', 'First']);
  });

  it('counts wrong links towards the login limit for that address', async () => {
    for (let i = 0; i < 10; i += 1) await execute(INVITE, { variables: { token: 'nope' }, clientAddress: '10.0.0.5' });
    expect(errorCode(await execute(INVITE, { variables: { token: 'nope' }, clientAddress: '10.0.0.5' }))).toBe('RATE_LIMITED');
  });
});

describe('PIN reset links', () => {
  it('lets a locked staff member choose a new PIN: unlocked, logged in, other sessions ended, audited', async () => {
    const cashier = await createTestUser('CASHIER');
    await UserModel.updateOne({ _id: cashier.user._id }, { failedPinAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) });

    const link = await resetLink(cashier.user.id);
    expect(link.invite).toMatchObject({ kind: 'PIN_RESET', name: cashier.user.name, userId: cashier.user.id });
    expect((await accept(link.token, '9753')).data?.acceptInvite.user.id).toBe(cashier.user.id);

    await expect(loginByPhone(cashier.user.phone, cashier.pin)).rejects.toThrow();
    await expect(loginByPhone(cashier.user.phone, '9753')).resolves.toBeDefined();
    expect(errorCode(await execute('{ me { id } }', { token: cashier.token }))).toBe('UNAUTHENTICATED');
    expect(await AuditLogModel.findOne({ action: 'USER_UPDATED', entityId: cashier.user._id }).lean()).toMatchObject({
      actorName: cashier.user.name,
      reason: 'New PIN from a reset link',
      changes: [{ field: 'pin', to: 'changed' }],
    });
  });

  it('stops an earlier reset link for the same person working', async () => {
    const cashier = await createTestUser('CASHIER');
    const first = await resetLink(cashier.user.id);
    const second = await resetLink(cashier.user.id);
    expect((await accept(first.token, '9753')).errors?.[0]?.message).toBe(LINK_GONE);
    expect((await accept(second.token, '9753')).errors).toBeUndefined();
  });

  it('holds a Manager to 6 digits, and refuses a link for a deactivated account', async () => {
    const manager = await createTestUser('MANAGER');
    const link = await resetLink(manager.user.id);
    expect((await accept(link.token, '9753')).errors?.[0]?.extensions?.issues).toEqual([
      { path: 'pin', message: 'Owners and Managers need a 6-digit PIN' },
    ]);

    await UserModel.updateOne({ _id: manager.user._id }, { active: false });
    const refused = await execute(RESET_LINK, { token: owner.token, variables: { userId: manager.user.id } });
    expect(refused.errors?.[0]?.message).toBe(`${manager.user.name} is deactivated: reactivate them first.`);
  });
});

describe('link permissions', () => {
  const unknownId = '0123456789abcdef01234567';
  itEnforcesPermissions([
    { permission: 'invites', query: INVITES },
    { permission: 'inviteStaff', query: INVITE_STAFF, variables: { input: { name: 'X', role: 'CASHIER' } } },
    { permission: 'pinResetLink', query: RESET_LINK, variables: { userId: unknownId } },
    { permission: 'cancelInvite', query: CANCEL, variables: { id: unknownId } },
  ]);
});
