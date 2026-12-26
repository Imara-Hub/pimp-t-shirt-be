import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSchema, createYoga, type Plugin } from 'graphql-yoga';
import { maskError } from '../lib/errors/errors.ts';
import { sessionCookies } from '../lib/session/cookie.ts';
import { auditResolvers } from '../modules/audit/resolvers.ts';
import { authResolvers } from '../modules/auth/resolvers.ts';
import { catalogueResolvers } from '../modules/catalogue/resolvers.ts';
import { customersResolvers } from '../modules/customers/resolvers.ts';
import { healthResolvers } from '../modules/health/resolvers.ts';
import { invitesResolvers } from '../modules/invites/resolvers.ts';
import { onlineResolvers } from '../modules/online/resolvers.ts';
import { printOrdersResolvers } from '../modules/print-orders/resolvers.ts';
import { reportsResolvers } from '../modules/reports/resolvers.ts';
import { uploadsResolvers } from '../modules/uploads/resolvers.ts';
import { salesResolvers } from '../modules/sales/resolvers.ts';
import { shiftsResolvers } from '../modules/shifts/resolvers.ts';
import { stockResolvers } from '../modules/stock/resolvers.ts';
import { usersResolvers } from '../modules/users/resolvers.ts';
import type { Resolvers } from '../types/graphql.ts';
import { buildContext, type GraphQLContext, type ServerContext } from './context.ts';
import { depthLimit } from './depth-limit.ts';
import { DateTimeScalar, MoneyScalar } from './scalars.ts';

const srcDir = join(import.meta.dirname, '..');

function loadTypeDefs(): string[] {
  return globSync(['graphql/schema.graphql', 'modules/*/schema.graphql'], { cwd: srcDir })
    .sort()
    .map((file) => readFileSync(join(srcDir, file), 'utf8'));
}

const resolvers: Resolvers[] = [
  { DateTime: DateTimeScalar, Money: MoneyScalar },
  healthResolvers,
  authResolvers,
  usersResolvers,
  invitesResolvers,
  auditResolvers,
  catalogueResolvers,
  stockResolvers,
  customersResolvers,
  shiftsResolvers,
  salesResolvers,
  printOrdersResolvers,
  uploadsResolvers,
  reportsResolvers,
  onlineResolvers,
];

/** Every operation is checked for depth along with graphql's own validation. */
const limitDepth: Plugin = {
  onValidate: ({ addValidationRule }) => addValidationRule(depthLimit()),
};

export function createYogaServer(options: { isDev: boolean }) {
  return createYoga<ServerContext>({
    schema: createSchema<GraphQLContext>({ typeDefs: loadTypeDefs(), resolvers }),
    context: buildContext,
    graphqlEndpoint: '/graphql',
    graphiql: options.isDev,
    landingPage: false,
    // Yoga logs every request at info level by default; the shop only needs warnings and errors.
    logging: 'warn',
    maskedErrors: { maskError, isDev: options.isDev },
    plugins: [limitDepth, sessionCookies],
  });
}
