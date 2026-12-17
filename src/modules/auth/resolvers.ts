import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { limitLoginAttempts, login, needsSetup, signUpOwner } from './service.ts';

export const authResolvers: Resolvers = {
  Query: {
    me: (_parent, _args, ctx) => requirePermission(ctx, 'me'),
    // Public: the app asks before anyone can log in.
    setupStatus: async () => ({ needsSetup: await needsSetup() }),
  },
  Mutation: {
    // Public on purpose: this is how a user gets a token.
    login: (_parent, { input }, ctx) => {
      limitLoginAttempts(ctx.clientAddress ?? 'unknown');
      return login(input);
    },
    // Public, but only works while the shop has no accounts.
    signUpOwner: (_parent, { input }) => signUpOwner(input),
  },
};
