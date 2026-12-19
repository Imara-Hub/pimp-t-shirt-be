import type { Plugin } from 'graphql-yoga';
import { env } from '../../config/env.ts';
import type { SignedToken } from '../jwt/jwt.ts';

/**
 * The login lives only in this cookie. HttpOnly keeps it away from the page's scripts, so an injected script cannot
 * steal it; SameSite=Strict keeps other sites from sending it, so they cannot act as the logged-in user.
 */
export const SESSION_COOKIE = 'pmt_session';

/** Secure (https only) in production unless COOKIE_SECURE says otherwise; browsers allow it on http://localhost too. */
function isSecure(): boolean {
  return env.COOKIE_SECURE ?? env.NODE_ENV === 'production';
}

function cookie(value: string, maxAgeSeconds: number): string {
  const parts = [`${SESSION_COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`];
  if (isSecure()) parts.push('Secure');
  return parts.join('; ');
}

/** The session token sent with the request, or null. */
export function readSessionToken(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const pair of header.split(';')) {
    const [name, ...value] = pair.trim().split('=');
    if (name === SESSION_COOKIE) return value.join('=') || null;
  }
  return null;
}

/** Set-Cookie values waiting for each request's response. */
const pending = new WeakMap<Request, string[]>();

function queue(request: Request, value: string): void {
  pending.set(request, [...(pending.get(request) ?? []), value]);
}

/** Logs the browser in: the token goes into the cookie, expiring with it. */
export function setSessionCookie(request: Request, signed: SignedToken): void {
  const seconds = Math.max(0, Math.round((signed.expiresAt.getTime() - Date.now()) / 1000));
  queue(request, cookie(signed.token, seconds));
}

/** Logs the browser out: the cookie is replaced by an empty one that expires at once. */
export function clearSessionCookie(request: Request): void {
  queue(request, cookie('', 0));
}

/** Adds the cookies a resolver set to the response. */
export const sessionCookies: Plugin = {
  onResponse({ request, response }) {
    for (const value of pending.get(request) ?? []) response.headers.append('set-cookie', value);
    pending.delete(request);
  },
};
