import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { login } from './service.ts';

export const authResolvers: Resolvers = {
  Query: {
    me: (_parent, _args, ctx) => requirePermission(ctx, 'me'),
  },
  Mutation: {
    // Public on purpose: this is how a user gets a token.
    login: (_parent, { input }) => login(input),
  },
};
