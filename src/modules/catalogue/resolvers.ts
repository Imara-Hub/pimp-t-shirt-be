import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import {
  createProduct,
  getPricingSettings,
  getProduct,
  listPrintPrices,
  listProducts,
  setPrintPrice,
  updatePricingSettings,
  updateProduct,
} from './service.ts';

export const catalogueResolvers: Resolvers = {
  Query: {
    products: (_parent, args, ctx) => {
      requirePermission(ctx, 'products');
      return listProducts(args);
    },
    product: (_parent, { id }, ctx) => {
      requirePermission(ctx, 'product');
      return getProduct(id);
    },
    printPrices: (_parent, _args, ctx) => {
      requirePermission(ctx, 'printPrices');
      return listPrintPrices();
    },
    pricingSettings: (_parent, _args, ctx) => {
      requirePermission(ctx, 'pricingSettings');
      return getPricingSettings();
    },
  },
  // Costs reveal the shop's margins: only roles with viewCost see them.
  Product: {
    cost: (product, _args, ctx) => (hasPermission(ctx, 'viewCost') ? product.cost : null),
  },
  PrintPrice: {
    cost: (price, _args, ctx) => (hasPermission(ctx, 'viewCost') ? price.cost : null),
  },
  Mutation: {
    createProduct: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'createProduct');
      return createProduct(actor, input);
    },
    updateProduct: (_parent, { id, input }, ctx) => {
      const actor = requirePermission(ctx, 'updateProduct');
      return updateProduct(actor, id, input);
    },
    setPrintPrice: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'setPrintPrice');
      return setPrintPrice(actor, input);
    },
    updatePricingSettings: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'updatePricingSettings');
      return updatePricingSettings(actor, input);
    },
  },
};
