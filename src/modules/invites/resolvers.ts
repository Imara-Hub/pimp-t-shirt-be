import { requirePermission } from '../../graphql/guards.ts';
import { setSessionCookie } from '../../lib/session/cookie.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { limitFailures } from '../auth/service.ts';
import { acceptInvite, cancelInvite, inviteStaff, listPendingInvites, pendingInvite, pinResetLink } from './service.ts';

export const invitesResolvers: Resolvers = {
  Query: {
    invites: (_parent, _args, ctx) => {
      requirePermission(ctx, 'invites');
      return listPendingInvites();
    },
    // Public: the person opening the link is not logged in. Guessing links counts like wrong logins.
    invite: (_parent, { token }, ctx) => limitFailures(ctx.clientAddress ?? 'unknown', () => pendingInvite(token)),
  },
  Invite: {
    userId: (invite) => invite.userId?.toString() ?? null,
  },
  Mutation: {
    inviteStaff: (_parent, { input }, ctx) => inviteStaff(requirePermission(ctx, 'inviteStaff'), input),
    pinResetLink: (_parent, { userId }, ctx) => pinResetLink(requirePermission(ctx, 'pinResetLink'), userId),
    cancelInvite: (_parent, { id }, ctx) => cancelInvite(requirePermission(ctx, 'cancelInvite'), id),
    // Public: this is how the person logs in for the first time.
    acceptInvite: async (_parent, { input }, ctx) => {
      const result = await limitFailures(ctx.clientAddress ?? 'unknown', () => acceptInvite(input));
      setSessionCookie(ctx.request, result);
      return result;
    },
  },
};
