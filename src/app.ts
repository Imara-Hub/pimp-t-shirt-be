import express, { type Express } from 'express';
import { createYogaServer } from './graphql/yoga.ts';

export function createApp(options: { isDev: boolean; trustProxy: boolean }): Express {
  const yoga = createYogaServer(options);
  const app = express();
  app.disable('x-powered-by');
  // req.ip is the login limit's client address. By default it is the connecting socket's, so behind the Next.js app
  // every device shares one address (Next passes on whatever X-Forwarded-For the browser sent, so it cannot be
  // trusted on its own). With trustProxy, the server sits behind Caddy or nginx, which overwrite X-Forwarded-For
  // with the device's real address; Next passes that on over the local network, and req.ip reads it.
  if (options.trustProxy) app.set('trust proxy', 'loopback');
  app.use(yoga.graphqlEndpoint, (req, res) => yoga(req, res, { clientAddress: req.ip }));
  return app;
}
