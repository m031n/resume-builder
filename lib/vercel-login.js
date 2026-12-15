import * as oidc from 'openid-client';
import { CALLBACK, SITE, cookie, headers, readCookie, redirect, signCookie } from './session.js';

const LOGIN_AGE = 600;
const SESSION_AGE = 7 * 24 * 60 * 60;
let provider;

async function getProvider() {
  if (!process.env.VERCEL_APP_CLIENT_ID) throw new Error('Missing Vercel App client ID');
  provider ??= oidc.discovery(new URL('https://vercel.com'), process.env.VERCEL_APP_CLIENT_ID, undefined, oidc.None())
    .then((configuration) => {
      oidc.enableNonRepudiationChecks(configuration);
      return configuration;
    }).catch((error) => {
      provider = undefined;
      throw error;
    });
  return provider;
}

export async function login() {
  try {
    const configuration = await getProvider();
    const transaction = { verifier: oidc.randomPKCECodeVerifier(), state: oidc.randomState(), nonce: oidc.randomNonce() };
    const authorization = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: CALLBACK, scope: 'openid', state: transaction.state, nonce: transaction.nonce,
      code_challenge_method: 'S256', code_challenge: await oidc.calculatePKCECodeChallenge(transaction.verifier),
    });
    const token = await signCookie('login', transaction, LOGIN_AGE);
    return redirect(authorization, cookie('login', token, LOGIN_AGE));
  } catch (error) {
    console.error('Vercel login initialization failed', error.name);
    return new Response('Sign-in is temporarily unavailable.', { status: 503, headers });
  }
}

export async function callback(request) {
  const clearLogin = cookie('login', '', 0);
  try {
    const transaction = await readCookie(request, 'login');
    if (!transaction) return redirect(`${SITE}/?signin=expired`, clearLogin);
    const callbackUrl = new URL(CALLBACK);
    callbackUrl.search = new URL(request.url).search;
    const tokens = await oidc.authorizationCodeGrant(await getProvider(), callbackUrl, {
      pkceCodeVerifier: transaction.verifier, expectedState: transaction.state,
      expectedNonce: transaction.nonce, idTokenExpected: true,
    });
    const subject = tokens.claims()?.sub;
    if (typeof subject !== 'string' || !subject) throw new Error('Missing verified Vercel subject');
    const session = await signCookie('session', { sub: subject }, SESSION_AGE);
    return redirect(SITE, clearLogin, cookie('session', session, SESSION_AGE));
  } catch (error) {
    console.error('Vercel login callback failed', error.name);
    return redirect(`${SITE}/?signin=failed`, clearLogin);
  }
}
