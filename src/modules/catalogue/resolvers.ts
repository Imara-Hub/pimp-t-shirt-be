import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { createCategory, listCategories, updateCategory } from './categories.ts';
import {
  createProduct,
  importProducts,
  getPricingSettings,
  getProduct,
  listProducts,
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
    categories: (_parent, args, ctx) => {
      requirePermission(ctx, 'categories');
      return listCategories(args);
    },
    pricingSettings: (_parent, _args, ctx) => {
      requirePermission(ctx, 'pricingSettings');
      return getPricingSettings();
    },
  },
  // Costs reveal the shop's margins: only roles with viewCost see them.
  Product: {
    cost: (product, _args, ctx) => (hasPermission(ctx, 'viewCost') ? product.cost : null),
    category: async (product, _args, ctx) => {
      const category = await ctx.loaders.category.load(String(product.categoryId));
      if (!category) throw new Error(`Category ${String(product.categoryId)} of product ${product.id} is missing.`);
      return category;
    },
  },
  Mutation: {
    createProduct: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'createProduct');
      return createProduct(actor, input);
    },
    importProducts: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'importProducts');
      return importProducts(actor, input);
    },
    updateProduct: (_parent, { id, input }, ctx) => {
      const actor = requirePermission(ctx, 'updateProduct');
      return updateProduct(actor, id, input);
    },
    createCategory: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'createCategory');
      return createCategory(actor, input);
    },
    updateCategory: (_parent, { id, input }, ctx) => {
      const actor = requirePermission(ctx, 'updateCategory');
      return updateCategory(actor, id, input);
    },
    updatePricingSettings: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'updatePricingSettings');
      return updatePricingSettings(actor, input);
    },
  },
};
