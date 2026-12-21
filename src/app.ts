import express, { type Express } from 'express';
import { isDbConnected } from './config/db.ts';
import { createYogaServer } from './graphql/yoga.ts';

export function createApp(options: { isDev: boolean; trustProxy: boolean | number }): Express {
  const yoga = createYogaServer(options);
  const app = express();
  app.disable('x-powered-by');
  // req.ip is the login limit's client address. By default it is the connecting socket's, so behind the Next.js app
  // every device shares one address (Next passes on whatever X-Forwarded-For the browser sent, so it cannot be
  // trusted on its own). With trustProxy, the server sits behind Caddy or nginx, which overwrite X-Forwarded-For
  // with the device's real address; Next passes that on over the local network, and req.ip reads it. A number trusts
  // that many proxies from the server outwards, e.g. Render's and Vercel's.
  if (options.trustProxy === true) app.set('trust proxy', 'loopback');
  else if (options.trustProxy) app.set('trust proxy', options.trustProxy);
  // For Render's health check and uptime monitors: 503 while the database is away.
  app.get('/health', (_req, res) => {
    const up = isDbConnected();
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'db down' });
  });
  app.use(yoga.graphqlEndpoint, (req, res) => yoga(req, res, { clientAddress: req.ip }));
  return app;
}
