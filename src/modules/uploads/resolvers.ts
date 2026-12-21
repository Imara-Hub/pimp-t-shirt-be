import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { cloudinaryConfig, signUpload } from './service.ts';

export const uploadsResolvers: Resolvers = {
  Query: {
    uploadsEnabled: (_parent, _args, ctx) => {
      requirePermission(ctx, 'signUpload');
      return cloudinaryConfig() !== null;
    },
  },
  Mutation: {
    signUpload: (_parent, _args, ctx) => {
      requirePermission(ctx, 'signUpload');
      return signUpload();
    },
  },
};
