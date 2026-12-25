import { requireOnlineShop, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { VariantModel } from '../stock/model.ts';
import { available } from '../stock/service.ts';
import {
  confirmOnlineHold,
  holdForOnlineOrder,
  listOnlineHolds,
  onlineCatalogue,
  releaseOnlineHold,
  returnOnlineSale,
  sellOnlineHold,
} from './service.ts';

export const onlineResolvers: Resolvers = {
  Query: {
    onlineCatalogue: (_parent, args, ctx) => {
      requireOnlineShop(ctx);
      return onlineCatalogue(args);
    },
    onlineHolds: (_parent, args, ctx) => {
      requirePermission(ctx, 'onlineHolds');
      return listOnlineHolds(args);
    },
  },
  Mutation: {
    onlineHold: (_parent, { input }, ctx) => {
      requireOnlineShop(ctx);
      return holdForOnlineOrder(input);
    },
    onlineConfirm: (_parent, { requestId }, ctx) => {
      requireOnlineShop(ctx);
      return confirmOnlineHold(requestId);
    },
    onlineSell: (_parent, { requestId }, ctx) => {
      requireOnlineShop(ctx);
      return sellOnlineHold(requestId);
    },
    onlineRelease: (_parent, { requestId }, ctx) => {
      requireOnlineShop(ctx);
      return releaseOnlineHold(requestId);
    },
    onlineReturn: (_parent, { input }, ctx) => {
      requireOnlineShop(ctx);
      return returnOnlineSale(input);
    },
  },
  OnlineHold: {
    variants: (hold) => VariantModel.find({ _id: { $in: hold.lines.map((l) => l.variantId) } }).sort({ sku: 1 }).exec(),
  },
  OnlineVariant: {
    productId: (variant) => variant.productId.toString(),
    available: (variant) => available(variant),
    stockVersion: (variant) => variant.stockVersion ?? 0,
  },
};
