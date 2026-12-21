import { requirePermission } from '../../graphql/guards.ts';
import { clearSessionCookie, setSessionCookie } from '../../lib/session/cookie.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { changeMyPin, loginFrom, loginNames, logout, makeRecoveryCode, needsSetup, recoverOwnerPinFrom, signUpOwner } from './service.ts';

export const authResolvers: Resolvers = {
  Query: {
    me: (_parent, _args, ctx) => requirePermission(ctx, 'me'),
    // Public: the app asks before anyone can log in.
    setupStatus: async () => ({ needsSetup: await needsSetup() }),
    // Public: the login page lists names to tap.
    loginNames: () => loginNames(),
  },
  Mutation: {
    // Public on purpose: this is how a browser gets its login cookie.
    login: async (_parent, { input }, ctx) => {
      const result = await loginFrom(input, ctx.clientAddress ?? 'unknown');
      setSessionCookie(ctx.request, result);
      return result;
    },
    // Public, but only works while the shop has no accounts.
    signUpOwner: async (_parent, { input }, ctx) => {
      const result = await signUpOwner(input);
      setSessionCookie(ctx.request, result);
      return result;
    },
    // Public: logging out with an expired or missing login still clears the cookie.
    logout: async (_parent, _args, ctx) => {
      await logout(ctx.user);
      clearSessionCookie(ctx.request);
      return true;
    },
    // Public: the Owner cannot log in. Wrong codes count towards the same limit per address as wrong logins.
    recoverOwnerPin: async (_parent, { input }, ctx) => {
      const result = await recoverOwnerPinFrom(input, ctx.clientAddress ?? 'unknown');
      setSessionCookie(ctx.request, result);
      return result;
    },
    newRecoveryCode: (_parent, { pin }, ctx) => makeRecoveryCode(requirePermission(ctx, 'newRecoveryCode'), pin),
    changeMyPin: async (_parent, { input }, ctx) => {
      const result = await changeMyPin(requirePermission(ctx, 'changeMyPin'), input);
      setSessionCookie(ctx.request, result);
      return result;
    },
  },
};
