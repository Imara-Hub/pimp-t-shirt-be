import { hasPermission, requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { closeShift, expectedCash, findOpenShift, getShift, listShifts, openShift, takingsList } from './service.ts';

export const shiftsResolvers: Resolvers = {
  Query: {
    myShift: (_parent, _args, ctx) => findOpenShift(requirePermission(ctx, 'myShift')),
    shifts: (_parent, args, ctx) => listShifts(requirePermission(ctx, 'shift'), args, hasPermission(ctx, 'manageShifts')),
    shift: (_parent, { id }, ctx) => getShift(requirePermission(ctx, 'shift'), id, hasPermission(ctx, 'manageShifts')),
  },
  Mutation: {
    openShift: (_parent, { input }, ctx) => openShift(requirePermission(ctx, 'openShift'), input),
    closeShift: (_parent, { id, input }, ctx) =>
      closeShift(requirePermission(ctx, 'closeShift'), id, input, hasPermission(ctx, 'manageShifts')),
  },
  Shift: {
    openedAt: (shift) => shift.createdAt,
    takings: (shift) => takingsList(shift),
    expectedCash: (shift) => expectedCash(shift),
    cashDifference: (shift) => (shift.countedCash === null ? null : shift.countedCash - expectedCash(shift)),
  },
};
