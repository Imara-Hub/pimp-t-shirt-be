import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { createSale, getSale, listSales, refundSale, summarizeSales } from './service.ts';

export const salesResolvers: Resolvers = {
  Query: {
    sales: (_parent, args, ctx) => listSales(requirePermission(ctx, 'sales'), args, hasPermission(ctx, 'viewAllSales')),
    salesSummary: (_parent, args, ctx) =>
      summarizeSales(requirePermission(ctx, 'sales'), args, hasPermission(ctx, 'viewAllSales')),
    sale: (_parent, { id }, ctx) => getSale(requirePermission(ctx, 'sale'), id, hasPermission(ctx, 'viewAllSales')),
  },
  Mutation: {
    createSale: (_parent, { input }, ctx) => createSale(requirePermission(ctx, 'createSale'), input),
    refundSale: (_parent, { id, input }, ctx) => refundSale(requirePermission(ctx, 'refundSale'), id, input),
  },
  Sale: {
    customer: (sale, _args, ctx) => (sale.customerId ? ctx.loaders.customer.load(sale.customerId.toString()) : null),
  },
  SaleLine: {
    lineTotal: (line) => line.unitPrice * line.quantity,
    costAtSale: (line, _args, ctx) => (hasPermission(ctx, 'viewCost') ? line.costAtSale : null),
  },
};
