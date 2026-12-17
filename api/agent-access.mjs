import { accountId, headers, readCookie, SITE } from '../lib/session.js';
import { activeGrant, grantAccess, isPairingCode, revokeAccess } from '../lib/agent-grants.js';

const json = (body, status = 200) => Response.json(body, { status, headers });

export function agentAccessHandler({ active, grant, revoke }) {
  return async (request) => {
    if (new URL(request.url).origin !== SITE) return json({ error: 'not_found' }, 404);
    const method = request.method;
    if (!['GET', 'POST', 'DELETE'].includes(method)) return json({ error: 'method_not_allowed' }, 405);
    if (method !== 'GET' && request.headers.get('origin') !== SITE) return json({ error: 'forbidden' }, 403);
    const session = await readCookie(request, 'session');
    if (typeof session?.sub !== 'string' || !session.sub) return json({ error: 'sign_in_required' }, 401);
    const account = accountId(session.sub);
    if (request.headers.get('x-resume-account') !== account) return json({ error: 'account_changed' }, 409);

    try {
      if (method === 'GET') return json({ active: Boolean(await active(account)) });
      if (method === 'DELETE') {
        await revoke(account);
        return json({ active: false });
      }

      const code = await request.text();
      if (!isPairingCode(code)) return json({ error: 'invalid_pairing_code' }, 400);
      if (!await grant(account, code)) return json({ error: 'pairing_already_used' }, 409);
      return json({ active: true });
    } catch (error) {
      console.error('Resume agent access storage failed', error.name);
      return json({ error: 'storage_unavailable' }, 503);
    }
  };
}

export default { fetch: agentAccessHandler({ active: activeGrant, grant: grantAccess, revoke: revokeAccess }) };
