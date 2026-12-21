import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { createCustomer, getCustomer, listCustomers, summarizeCustomers, updateCustomer } from './service.ts';

export const customersResolvers: Resolvers = {
  Query: {
    customers: (_parent, args, ctx) => {
      requirePermission(ctx, 'customers');
      return listCustomers(args);
    },
    customerSummary: (_parent, _args, ctx) => {
      requirePermission(ctx, 'customers');
      return summarizeCustomers();
    },
    customer: (_parent, { id }, ctx) => {
      requirePermission(ctx, 'customer');
      return getCustomer(id);
    },
  },
  Mutation: {
    createCustomer: (_parent, { input }, ctx) => {
      requirePermission(ctx, 'createCustomer');
      return createCustomer(input);
    },
    updateCustomer: (_parent, { id, input }, ctx) => {
      requirePermission(ctx, 'updateCustomer');
      return updateCustomer(id, input);
    },
  },
};
