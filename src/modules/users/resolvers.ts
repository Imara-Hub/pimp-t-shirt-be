import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import { mustChangePin } from '../../shared/schemas/pin.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { createUser, deactivateUser, listUsers, updateUser } from './service.ts';

export const usersResolvers: Resolvers = {
  Query: {
    users: (_parent, _args, ctx) => {
      requirePermission(ctx, 'users');
      return listUsers();
    },
  },
  User: {
    mustChangePin: (user) => mustChangePin(user),
    hasRecoveryCode: (user) => user.recoveryCodeHash != null,
    salesThisMonth: (user, _args, ctx) =>
      hasPermission(ctx, 'staffSales') ? ctx.loaders.salesThisMonth.load(user._id.toString()) : null,
  },
  Mutation: {
    createUser: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'createUser');
      return createUser(actor, input);
    },
    updateUser: (_parent, { id, input }, ctx) => {
      const actor = requirePermission(ctx, 'updateUser');
      return updateUser(actor, id, input);
    },
    deactivateUser: (_parent, { id }, ctx) => {
      const actor = requirePermission(ctx, 'deactivateUser');
      return deactivateUser(actor, id);
    },
  },
};
