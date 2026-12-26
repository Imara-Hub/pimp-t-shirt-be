import { existsSync } from 'node:fs';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  // Set only behind proxies that write the device's address into X-Forwarded-For themselves: the login limit then tells
  // devices apart. Without them a browser could send any address it likes. `true`: one proxy on this computer (Caddy,
  // nginx). A number: that many proxies in front, wherever they are (2 for Vercel in front of Render).
  TRUST_PROXY: z
    .union([z.enum(['true', 'false']).transform((value) => value === 'true'), z.coerce.number().int().min(1).max(5)])
    .default(false),
  // The login cookie is sent over https only; on by default in production. Set false only for a shop server reached
  // over plain http on the local network (http://localhost works either way).
  COOKIE_SECURE: z.stringbool().optional(),
  // Design uploads go straight from the browser to Cloudinary; leave these out to turn uploads off.
  CLOUDINARY_CLOUD_NAME: z.string().regex(/^[\w-]+$/, 'letters, digits, - and _ only').optional(),
  CLOUDINARY_API_KEY: z.string().regex(/^\d+$/, 'digits only').optional(),
  CLOUDINARY_API_SECRET: z.string().min(10, 'looks too short').optional(),
  // The online shop sends this in the X-Online-Shop-Key header to read products and stock and to hold and sell
  // shirts for online orders. Leave it out to keep the online shop disconnected.
  ONLINE_SHOP_API_KEY: z.string().min(32, 'must be at least 32 characters').optional(),
});

type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // An empty value (e.g. `PORT=` in .env) means "not set", so defaults apply.
  const defined = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

if (process.env.NODE_ENV !== 'test' && existsSync('.env')) {
  process.loadEnvFile('.env');
}

export const env: Env = parseEnv(process.env);
