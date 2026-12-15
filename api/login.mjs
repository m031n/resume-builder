import { SITE } from '../lib/session.js';
import { login } from '../lib/vercel-login.js';

export function GET(request) {
  if (new URL(request.url).origin !== SITE) return new Response(null, { status: 404 });
  return login();
}
