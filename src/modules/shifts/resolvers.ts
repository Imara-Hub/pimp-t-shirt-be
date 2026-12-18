import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { cashDifference, closeShift, expectedCash, findTodayShift, getShift, listShifts, startShift, takingsList } from './service.ts';

export const shiftsResolvers: Resolvers = {
  Query: {
    myShift: (_parent, _args, ctx) => findTodayShift(requirePermission(ctx, 'myShift')),
    shifts: (_parent, args, ctx) => listShifts(requirePermission(ctx, 'shift'), args, hasPermission(ctx, 'manageShifts')),
    shift: (_parent, { id }, ctx) => getShift(requirePermission(ctx, 'shift'), id, hasPermission(ctx, 'manageShifts')),
  },
  Mutation: {
    startShift: (_parent, _args, ctx) => startShift(requirePermission(ctx, 'startShift')),
    closeShift: (_parent, { id, input }, ctx) => closeShift(requirePermission(ctx, 'closeShift'), id, input),
  },
  Shift: {
    openedAt: (shift) => shift.createdAt,
    takings: (shift) => takingsList(shift),
    expectedCash: (shift) => expectedCash(shift),
    cashDifference: (shift) => cashDifference(shift),
  },
};
