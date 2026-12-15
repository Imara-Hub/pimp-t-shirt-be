import express, { type Express } from 'express';
import { createYogaServer } from './graphql/yoga.ts';

export function createApp(options: { isDev: boolean }): Express {
  const yoga = createYogaServer(options);
  const app = express();
  app.disable('x-powered-by');
  // Yoga is a Node request listener; it writes the response itself.
  app.use(yoga.graphqlEndpoint, (req, res) => yoga(req, res));
  return app;
}
