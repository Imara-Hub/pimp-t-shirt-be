import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Loaders } from '../../graphql/loaders.ts';
import type { Resolvers } from '../../types/graphql.ts';
import {
  addPrintOrderPayment,
  collectPrintOrder,
  cancelPrintOrder,
  createPrintOrder,
  getPrintOrder,
  listPrintOrders,
  quotePrintOrder,
  summarizePrintOrders,
} from './service.ts';
import { isOverdue, isUncollected } from './flags.ts';
import { getPrintJob, listPrintJobs, logSpoilage, movePrintJob } from './production.ts';
import type { PrintOrderDoc } from './model.ts';

/** Fields a print order and its print job both show. */
const PRODUCTION_FIELDS = {
  shirtCount: (order: PrintOrderDoc) => order.lines.reduce((sum, line) => sum + (line.kind === 'SHIRT' ? line.quantity : 0), 0),
  stage: (order: PrintOrderDoc) => order.job.stage,
  overdue: (order: PrintOrderDoc) => isOverdue(order),
};

export const printOrdersResolvers: Resolvers = {
  Query: {
    quotePrintOrder: (_parent, { input }, ctx) => {
      requirePermission(ctx, 'quotePrintOrder');
      return quotePrintOrder(input);
    },
    printOrders: (_parent, args, ctx) => {
      requirePermission(ctx, 'printOrders');
      return listPrintOrders(args);
    },
    printOrderSummary: (_parent, _args, ctx) => {
      requirePermission(ctx, 'printOrders');
      return summarizePrintOrders();
    },
    printOrder: (_parent, { id }, ctx) => {
      requirePermission(ctx, 'printOrder');
      return getPrintOrder(id);
    },
    printJobs: (_parent, args, ctx) => {
      requirePermission(ctx, 'printJobs');
      return listPrintJobs(args);
    },
    printJob: (_parent, { id }, ctx) => {
      requirePermission(ctx, 'printJob');
      return getPrintJob(id);
    },
  },
  Mutation: {
    createPrintOrder: (_parent, { input }, ctx) =>
      createPrintOrder(requirePermission(ctx, 'createPrintOrder'), input),
    addPrintOrderPayment: (_parent, { id, input }, ctx) =>
      addPrintOrderPayment(requirePermission(ctx, 'addPrintOrderPayment'), id, input),
    cancelPrintOrder: (_parent, { id, input }, ctx) =>
      cancelPrintOrder(requirePermission(ctx, 'cancelPrintOrder'), id, input),
    collectPrintOrder: (_parent, { id, input }, ctx) =>
      collectPrintOrder(requirePermission(ctx, 'collectPrintOrder'), id, input ?? {}),
    movePrintJob: (_parent, { id, input }, ctx) => movePrintJob(requirePermission(ctx, 'movePrintJob'), id, input),
    logSpoilage: (_parent, { id, input }, ctx) => logSpoilage(requirePermission(ctx, 'logSpoilage'), id, input),
  },
  PrintOrder: {
    ...PRODUCTION_FIELDS,
    customer: (order, _args, ctx) => customerOf(order, ctx.loaders),
    balance: (order) => order.total - order.paid,
    uncollected: (order) => isUncollected(order),
  },
  PrintJob: {
    customerName: async (order, _args, ctx) => (await customerOf(order, ctx.loaders)).name,
    sizes: (order) => order.lines.flatMap((line) => (line.kind === 'SHIRT' && line.size ? [{ size: line.size, quantity: line.quantity }] : [])),
    ...PRODUCTION_FIELDS,
    history: (order) => order.job.history,
    misprints: (order) => order.job.misprints,
    sheets: (order) => order.lines.find((line) => line.kind === 'DTF_SHEETS')?.quantity ?? 0,
  },
  Misprint: {
    wasteCost: (misprint, _args, ctx) => (hasPermission(ctx, 'viewCost') ? misprint.wasteCost : null),
  },
  PrintOrderLine: {
    lineTotal: (line) => line.unitPrice * line.quantity,
    costAtSale: (line, _args, ctx) => (hasPermission(ctx, 'viewCost') ? line.costAtSale : null),
  },
  Customer: {
    balanceOwed: (customer, _args, ctx) => ctx.loaders.balanceOwed.load(customer.id),
  },
};

async function customerOf(order: PrintOrderDoc, loaders: Loaders) {
  const customer = await loaders.customer.load(order.customerId.toString());
  if (!customer) throw new Error(`Customer of ${order.number} is missing.`);
  return customer;
}

