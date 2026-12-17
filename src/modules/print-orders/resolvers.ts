import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import {
  addPrintOrderPayment,
  cancelPrintOrder,
  createPrintOrder,
  getPrintOrder,
  listPrintOrders,
  quotePrintOrder,
} from './service.ts';

export const printOrdersResolvers: Resolvers = {
  Query: {
    quotePrintOrder: (_parent, { input }, ctx) => {
      requirePermission(ctx, 'quotePrintOrder');
      return quotePrintOrder(input, hasPermission(ctx, 'lowerDeposit'));
    },
    printOrders: (_parent, args, ctx) => {
      requirePermission(ctx, 'printOrders');
      return listPrintOrders(args);
    },
    printOrder: (_parent, { id }, ctx) => {
      requirePermission(ctx, 'printOrder');
      return getPrintOrder(id);
    },
  },
  Mutation: {
    createPrintOrder: (_parent, { input }, ctx) =>
      createPrintOrder(requirePermission(ctx, 'createPrintOrder'), input, hasPermission(ctx, 'lowerDeposit')),
    addPrintOrderPayment: (_parent, { id, input }, ctx) =>
      addPrintOrderPayment(requirePermission(ctx, 'addPrintOrderPayment'), id, input),
    cancelPrintOrder: (_parent, { id, input }, ctx) =>
      cancelPrintOrder(requirePermission(ctx, 'cancelPrintOrder'), id, input),
  },
  PrintOrder: {
    customer: async (order, _args, ctx) => {
      const customer = await ctx.loaders.customer.load(order.customerId.toString());
      if (!customer) throw new Error(`Customer of ${order.number} is missing.`);
      return customer;
    },
    shirtCount: (order) => order.lines.reduce((sum, line) => sum + (line.kind === 'SHIRT' ? line.quantity : 0), 0),
    balance: (order) => order.total - order.paid,
  },
  PrintOrderLine: {
    lineTotal: (line) => line.unitPrice * line.quantity,
    costAtSale: (line, _args, ctx) => (hasPermission(ctx, 'viewCost') ? line.costAtSale : null),
  },
  Customer: {
    balanceOwed: (customer, _args, ctx) => ctx.loaders.balanceOwed.load(customer.id),
  },
};
