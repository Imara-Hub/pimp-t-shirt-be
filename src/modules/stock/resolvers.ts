import { requirePermission } from '../../graphql/guards.ts';
import type { GraphQLContext } from '../../graphql/context.ts';
import type { Resolvers } from '../../types/graphql.ts';
import type { ProductDoc } from '../catalogue/model.ts';
import type { VariantDoc } from './model.ts';
import {
  adjustStock,
  available,
  listLowStock,
  listStock,
  listStockMovements,
  receiveDeliveries,
  receiveDelivery,
  receiveStock,
} from './service.ts';

async function productOf(variant: VariantDoc, ctx: GraphQLContext): Promise<ProductDoc> {
  const product = await ctx.loaders.product.load(variant.productId.toString());
  if (!product) throw new Error(`Product of ${variant.sku} is missing.`);
  return product;
}

export const stockResolvers: Resolvers = {
  Query: {
    stock: (_parent, args, ctx) => {
      requirePermission(ctx, 'stock');
      return listStock(args);
    },
    lowStock: (_parent, _args, ctx) => {
      requirePermission(ctx, 'lowStock');
      return listLowStock();
    },
    stockMovements: (_parent, args, ctx) => {
      requirePermission(ctx, 'stockMovements');
      return listStockMovements(args);
    },
  },
  Mutation: {
    receiveStock: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'receiveStock');
      return receiveStock(actor, input);
    },
    receiveDelivery: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'receiveDelivery');
      return receiveDelivery(actor, input);
    },
    receiveDeliveries: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'receiveDeliveries');
      return receiveDeliveries(actor, input);
    },
    adjustStock: (_parent, { input }, ctx) => {
      const actor = requirePermission(ctx, 'adjustStock');
      return adjustStock(actor, input);
    },
  },
  Variant: {
    product: (variant, _args, ctx) => productOf(variant, ctx),
    available: (variant) => available(variant),
    low: async (variant, _args, ctx) => available(variant) <= (await productOf(variant, ctx)).lowStockLevel,
  },
  StockMovement: {
    variant: async (movement, _args, ctx) => {
      const variant = await ctx.loaders.variant.load(movement.variantId.toString());
      if (!variant) throw new Error(`Variant ${movement.sku} is missing.`);
      return variant;
    },
  },
};
