import { SITE } from '../lib/session.js';
import { callback } from '../lib/vercel-login.js';

export function GET(request) {
  if (new URL(request.url).origin !== SITE) return new Response(null, { status: 404 });
  return callback(request);
}
