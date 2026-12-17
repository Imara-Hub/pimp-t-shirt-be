import express, { type Express } from 'express';
import { createYogaServer } from './graphql/yoga.ts';

export function createApp(options: { isDev: boolean }): Express {
  const yoga = createYogaServer(options);
  const app = express();
  app.disable('x-powered-by');
  // Yoga is a Node request listener; it writes the response itself. req.ip is the connecting socket's address:
  // X-Forwarded-For is not trusted, because the Next.js rewrite passes on whatever the browser sent. Behind Next,
  // all logins therefore share one limit, which is plenty for one shop's staff.
  app.use(yoga.graphqlEndpoint, (req, res) => yoga(req, res, { clientAddress: req.ip }));
  return app;
}
