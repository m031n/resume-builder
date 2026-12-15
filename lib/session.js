import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export const SITE = 'https://morabti-resume.vercel.app';
export const CALLBACK = `${SITE}/api/callback`;
export const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const cookies = { session: '__Host-resume-session', login: '__Host-resume-login' };

function key() {
  const secret = Buffer.from(process.env.RESUME_SESSION_SECRET || '', 'base64url');
  if (secret.length < 32) throw new Error('Missing session configuration');
  return secret;
}

export function cookie(kind, value, maxAge) {
  return `${cookies[kind]}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

export function signCookie(kind, claims, maxAge) {
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256' })
    .setIssuer(SITE).setAudience(kind).setIssuedAt().setExpirationTime(`${maxAge}s`).sign(key());
}

export async function readCookie(request, kind) {
  const prefix = `${cookies[kind]}=`;
  const value = request.headers.get('cookie')?.split(/;\s*/).find((part) => part.startsWith(prefix))?.slice(prefix.length);
  if (!value) return null;
  try {
    return (await jwtVerify(value, key(), { issuer: SITE, audience: kind, algorithms: ['HS256'] })).payload;
  } catch {
    return null;
  }
}

export function accountId(subject) {
  return createHash('sha256').update('https://vercel.com\0').update(subject).digest('hex');
}

export function redirect(location, ...setCookies) {
  const responseHeaders = new Headers({ ...headers, Location: location });
  for (const value of setCookies) responseHeaders.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers: responseHeaders });
}
